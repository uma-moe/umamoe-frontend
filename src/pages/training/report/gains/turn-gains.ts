import { statNames } from '../../logs/compare';
import type { AnalyzedTurnRow } from '../../training-analysis';
import type { GainFrame, GainMetric, GainValues } from './gain-records';

const metrics: GainMetric[] = [...statNames, 'SP', 'Energy', 'Fans'];
export const gainSources = ['Training', 'Race', 'Events', 'Inheritance', 'Unattributed'] as const;
export type GainSource = (typeof gainSources)[number];

function snapshot(row: AnalyzedTurnRow): GainValues {
  const values: GainValues = {};
  if (row.recorded.stats) {
    for (const [i, stat] of statNames.entries()) values[stat] = row.stats[i];
  }

  if (row.recorded.sp) values.SP = row.skillPoints;
  if (row.recorded.energy) values.Energy = row.energy;
  if (row.recorded.fans) values.Fans = row.fans;
  return values;
}

function interval(row: AnalyzedTurnRow, next: AnalyzedTurnRow, final: GainValues) {
  const start = row.gainRecord;
  const end = next.gainRecord;
  const from = start.time;
  const to = end.time;
  if (from == null || to == null || from >= to) return [];

  // Packets are grouped by the game's turn number. Some precede that turn's home screen.
  const frames = [...start.events, ...end.events]
    .filter((frame) => frame.time > from && frame.time <= to)
    .sort((a, b) => a.time - b.time);
  frames.push({ time: to, values: final, ...end.home });
  return frames;
}

function trainingOffer(row: AnalyzedTurnRow): GainValues | undefined {
  if (row.action !== 'training' || row.failed || row.outcome === true) return undefined;

  const offer = row.offeredFacilities.find((facility) => facility.isChosen);
  if (!offer) return undefined;

  const values: GainValues = { SP: offer.spGain, Energy: offer.energyDelta ?? undefined };
  for (const [i, stat] of statNames.entries()) values[stat] = offer.gains[i];
  return values;
}

function matchedOffer(offer: number, observed: number) {
  if (Math.sign(offer) !== Math.sign(observed)) return 0;

  return Math.sign(offer) * Math.min(Math.abs(offer), Math.abs(observed));
}

function eventSource(before: GainFrame, after: GainFrame) {
  if (before.time >= after.time || after.race || before.inheritance) return undefined;

  if (after.inheritance) {
    return before.pendingStory ? undefined : 'Inheritance';
  }

  if (before.pendingStory && before.pendingStory !== after.pendingStory) return 'Events';

  return undefined;
}

function racePayout(row: AnalyzedTurnRow, frames: GainFrame[]) {
  // A result can be repeated after reconnecting. Use one receipt per race.
  const receipt = frames.findLast((frame) => frame.race)?.race;
  if (receipt) return receipt;
  if (row.action !== 'race') return undefined;

  return row.gainRecord.untimedRace;
}

export function turnGains(row: AnalyzedTurnRow, next?: AnalyzedTurnRow) {
  const part = turnGainTotals(row, next);
  if (!part) return null;

  const inheritanceStatsKnown = statNames.some((key) => part.totals.Inheritance[key] != null);
  return {
    rows: changedSources(part.totals),
    inheritance: part.inheritance,
    inheritanceStatsKnown
  };
}

export function turnGainTotals(row: AnalyzedTurnRow, next?: AnalyzedTurnRow) {
  if (!next || next.turn !== row.turn + 1) return null;

  const start = snapshot(row);
  const end = snapshot(next);
  const frames = interval(row, next, end);
  const totals = splitGains({ row, start, end, frames });
  const inheritance =
    !row.gainRecord.home.inheritance &&
    (next.gainRecord.home.inheritance || frames.some((frame) => frame.inheritance));
  return { totals, inheritance };
}

export function finalActionGains(row: AnalyzedTurnRow, end: GainValues) {
  const { time, events } = row.gainRecord;
  const frames = events
    .filter((frame) => time != null && frame.time > time)
    .sort((a, b) => a.time - b.time);
  return splitGains({ row, start: snapshot(row), end, frames });
}

function splitGains({
  row,
  start,
  end,
  frames
}: {
  row: AnalyzedTurnRow;
  start: GainValues;
  end: GainValues;
  frames: GainFrame[];
}) {
  const race = racePayout(row, frames);
  const offer = race ? undefined : trainingOffer(row);
  const totals: Record<GainSource, GainValues> = {
    Training: {},
    Race: {},
    Events: {},
    Inheritance: {},
    Unattributed: {}
  };

  for (const metric of metrics) {
    const initial = start[metric];
    const final = end[metric];
    if (initial == null || final == null) continue;

    const first = frames.find((frame) => frame.values[metric] != null)?.values[metric] ?? final;
    const training = matchedOffer(offer?.[metric] ?? 0, first - initial);
    const payout = race?.[metric] ?? 0;
    if (training !== 0) totals.Training[metric] = training;
    if (payout !== 0) totals.Race[metric] = payout;

    let remainder = final - initial - training - payout;

    for (let index = 1; index < frames.length; index++) {
      const before = frames[index - 1];
      const after = frames[index];
      if (!before || !after) continue;

      const source = eventSource(before, after);
      const a = before.values[metric];
      const b = after.values[metric];
      if (!source || a == null || b == null) continue;

      const change = b - a;
      if (source === 'Inheritance' && (change < 0 || metric === 'Fans' || metric === 'Energy'))
        continue;
      if (metric === 'SP' && change < 0) continue;

      totals[source][metric] = (totals[source][metric] ?? 0) + change;
      remainder -= change;
    }

    if (remainder !== 0) totals.Unattributed[metric] = remainder;
  }

  return totals;
}

function changedSources(totals: Record<GainSource, GainValues>) {
  return gainSources.flatMap((source) => {
    const values = totals[source];
    if (!metrics.some((key) => values[key])) return [];

    const stats = statNames.some((key) => values[key])
      ? statNames.reduce((sum, key) => sum + (values[key] ?? 0), 0)
      : null;
    const estimated = source === 'Training' || source === 'Events' || source === 'Inheritance';
    return [{ source, estimated, values, stats }];
  });
}
