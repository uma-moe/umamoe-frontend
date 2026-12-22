import type { AnalyzedTurnRow, RunAnalysisReport } from '../training-analysis';

export const statNames = ['Speed', 'Stamina', 'Power', 'Guts', 'Wit'] as const;
export type Metric = 'Stats' | 'SP' | 'Energy' | (typeof statNames)[number];
export const metrics: Metric[] = ['Stats', ...statNames, 'SP', 'Energy'];

type Support = { id: number; lb: number | null };

export function alignDecks(a: readonly Support[], b: readonly Support[]) {
  const pairedA: Support[] = [];
  const pairedB: Support[] = [];
  const uniqueA: Support[] = [];
  const remaining = [...b];

  for (const card of a) {
    const index = remaining.findIndex((other) => other.id === card.id);
    const match = remaining[index];
    if (!match) {
      uniqueA.push(card);
      continue;
    }

    pairedA.push(card);
    pairedB.push(match);
    remaining.splice(index, 1);
  }

  return { a: [...pairedA, ...uniqueA], b: [...pairedB, ...remaining], shared: pairedA.length };
}

export function signed(value: number | null) {
  if (value === null) return '-';
  return (value > 0 ? '+' : '') + value.toLocaleString('en-US');
}

export function decision(turn?: AnalyzedTurnRow) {
  if (!turn || turn.action === 'unknown') return null;
  if (turn.action === 'training') return statNames[turn.facility ?? -1] ?? 'Training';
  if (turn.action === 'race') return turn.raceName || 'Race';
  return turn.action.charAt(0).toUpperCase() + turn.action.slice(1);
}

export function valueAt(row: AnalyzedTurnRow | undefined, metric: Metric) {
  if (!row) return null;
  if (metric === 'Energy') return row.recorded.energy ? row.energy : null;
  if (metric === 'SP') return row.recorded.sp ? row.skillPoints : null;
  if (!row.recorded.stats) return null;
  if (metric === 'Stats') return row.statSum;
  return row.stats[statNames.indexOf(metric)] ?? null;
}

export function difference(a: number | null, b: number | null) {
  return a === null || b === null ? null : a - b;
}

function changes(row: AnalyzedTurnRow | undefined, next: AnalyzedTurnRow | undefined) {
  const gain = (metric: Metric) => difference(valueAt(next, metric), valueAt(row, metric));
  return { row, next, gain, action: decision(row) };
}

export type Outcome = ReturnType<typeof changes>;

function different(a: Outcome, b: Outcome) {
  if (!a.action || !b.action) return false;
  if (
    a.row?.action === 'training' &&
    b.row?.action === 'training' &&
    (a.row.facility == null || b.row.facility == null)
  )
    return false;
  if (a.row?.action === 'race' && b.row?.action === 'race' && (!a.row.raceName || !b.row.raceName))
    return false;
  return a.action !== b.action;
}

export function compareTurns(left: RunAnalysisReport, right: RunAnalysisReport) {
  const aRows = new Map(left.turns.map((row) => [row.turn, row]));
  const bRows = new Map(right.turns.map((row) => [row.turn, row]));
  const turnNumbers = Array.from(new Set([...aRows.keys(), ...bRows.keys()])).sort((x, y) => x - y);

  // The game snapshots the state before an action. A missing next turn has no measurable gain.
  return turnNumbers.map((turn) => {
    const a = changes(aRows.get(turn), aRows.get(turn + 1));
    const b = changes(bRows.get(turn), bRows.get(turn + 1));
    const swing = difference(a.gain('Stats'), b.gain('Stats'));
    const lead = difference(valueAt(a.row, 'Stats'), valueAt(b.row, 'Stats'));
    const after = lead !== null && swing !== null ? lead + swing : null;
    return {
      lead,
      after,
      turn,
      a,
      b,
      swing,
      different: different(a, b),
      calendar: a.row?.calendarLabel ?? b.row?.calendarLabel
    };
  });
}

export type ComparedTurn = ReturnType<typeof compareTurns>[number];

export function biggestSwing(rows: ComparedTurn[]) {
  let best: ComparedTurn | undefined;
  for (const row of rows) {
    if (row.swing !== null && Math.abs(row.swing) > Math.abs(best?.swing ?? 0)) best = row;
  }
  return best;
}

interface MeasuredGains {
  count: number;
  total: number | null;
  values: Map<Metric, number>;
}

export type Grouping = 'phase' | 'choice' | 'support';

function groupsFor(entry: Outcome, group: Grouping): (string | number)[] {
  if (!entry.row) return [];
  if (group === 'phase') return [entry.row.phase];
  if (group === 'choice') {
    if (entry.row.action === 'race') return ['Races'];

    return [entry.action ?? 'Unknown'];
  }

  const chosen = entry.row.offeredFacilities.find((f) => f.isChosen);
  if (!chosen) return [];

  const ids = new Set<number>();
  for (const partner of chosen.partners) {
    if (partner.cardId !== null) ids.add(partner.cardId);
  }
  return [...ids];
}

export function groupGains(rows: ComparedTurn[], group: Grouping) {
  const groups = new Map<string | number, MeasuredGains[]>();
  for (const row of rows) {
    for (const [index, entry] of [row.a, row.b].entries()) {
      const gain = entry.gain('Stats');
      if (gain === null) continue;

      for (const name of groupsFor(entry, group)) {
        let pair = groups.get(name);
        if (!pair) {
          pair = Array.from({ length: 2 }, () => ({
            count: 0,
            total: null,
            values: new Map<Metric, number>()
          }));
          groups.set(name, pair);
        }

        const target = pair[index];
        if (!target) continue;

        target.count++;
        target.total = (target.total ?? 0) + gain;
        for (const stat of statNames) {
          const value = entry.gain(stat);
          if (value !== null) target.values.set(stat, (target.values.get(stat) ?? 0) + value);
        }
      }
    }
  }

  return Array.from(groups, ([name, runs]) => ({ name, runs }));
}

export function leadChanges(rows: ComparedTurn[]) {
  return rows.filter(
    ({ lead, after }) =>
      lead !== null && after !== null && after !== 0 && Math.sign(after) !== Math.sign(lead)
  );
}
export function biggestOffers(row: AnalyzedTurnRow | undefined) {
  const offers = row?.offeredFacilities ?? [];
  const ranked = offers
    .map((option) => ({ option, total: option.gains.reduce((sum, n) => sum + n, 0) }))
    .sort((a, b) => b.total - a.total);
  const chosen = ranked.find((r) => r.option.isChosen);
  const alternative = ranked.find((r) => !r.option.isChosen);
  return {
    chosen,
    alternative,
    difference: chosen && alternative ? alternative.total - chosen.total : null
  };
}
