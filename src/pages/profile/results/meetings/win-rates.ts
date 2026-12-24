import { validShareId } from '../../collection/replays/replay-sharing';
import { readMeetingFields, trainersForLineup, type Field } from '../race-fields';
import type { MeetingReplayRef } from './meeting-replay';
import { chanceLabel, trialDistribution } from '@/pages/training/report/rolls';
import { fields, percent } from '../../records/records-data';
import type { SessionKpi } from '@/pages/competitive/sessions/session-kpis';

export const drawsPerRace = 1000;

export interface Lobby {
  meeting: number;
  round: number;
  race: number;
}
export interface LobbyOutcome extends Lobby {
  replayId?: string;
  shareId?: string;
  canReconstruct?: boolean;
  detailsVisible: boolean;
  field?: Field;
  teamWins: number;
  dealtTeamWins?: number;
  canDrawMoods: boolean;
  won: boolean;
}

export function sameLobby(a: Lobby, b: Lobby) {
  return a.meeting === b.meeting && a.round === b.round && a.race === b.race;
}

function integer(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

export function readSimulation(value: unknown) {
  if (!fields(value)) throw new Error('Invalid simulation result.');

  const { cm_id, round_no, race_num, team_wins, runs } = value;
  if (
    !integer(cm_id, 1) ||
    !integer(round_no, 1, 3) ||
    !integer(race_num, 1, round_no === 3 ? 1 : 40)
  ) {
    throw new Error('Invalid Champions Meeting race.');
  }

  if (runs !== drawsPerRace || !integer(team_wins, 0, drawsPerRace)) {
    throw new Error('Incomplete simulation result.');
  }

  return { meeting: cm_id, round: round_no, race: race_num, teamWins: team_wins };
}

export function readOutcome(value: unknown): LobbyOutcome {
  const simulation = readSimulation(value);
  if (!fields(value) || typeof value.won !== 'boolean') {
    throw new Error('Incomplete simulation result.');
  }

  const dealtWins = value.dealt_team_wins;
  if (dealtWins != null && !integer(dealtWins, 0, drawsPerRace)) {
    throw new Error('Invalid CM mood simulation result.');
  }

  const replayId = value.replay_id;
  if (replayId != null && (typeof replayId !== 'string' || !replayId)) {
    throw new Error('Invalid recording reference.');
  }

  const detailsVisible = value.race_details_visible !== false;

  return {
    ...simulation,
    dealtTeamWins: dealtWins ?? undefined,
    canDrawMoods: simulation.round !== 3 && dealtWins == null && value.can_draw_moods === true,
    won: value.won,
    detailsVisible,
    replayId: detailsVisible ? (replayId ?? undefined) : undefined,
    shareId:
      detailsVisible && !replayId && validShareId(value.replay_share_id)
        ? value.replay_share_id
        : undefined,
    canReconstruct: detailsVisible && value.replay_available === true,
    field: detailsVisible ? readMeetingFields([value])[0] : undefined
  };
}

export type MoodMode = 'dealt' | 'captured';
export type MoodView = MoodMode | 'all';

function hasMoodComparison(row: LobbyOutcome) {
  return row.round === 3 || row.dealtTeamWins != null;
}

export function simulatedWins(row: LobbyOutcome, mode: MoodMode) {
  if (mode === 'captured' || row.round === 3) return row.teamWins;
  if (row.dealtTeamWins == null) throw new Error('Missing CM mood draws.');

  return row.dealtTeamWins;
}

export function mostUnexpected(rows: LobbyOutcome[], mode: MoodMode) {
  function surprise(row: LobbyOutcome) {
    const wins = simulatedWins(row, mode);
    return row.won ? drawsPerRace - wins : wins;
  }

  return rows.reduce<LobbyOutcome | undefined>(
    (best, current) => (!best || surprise(current) > surprise(best) ? current : best),
    undefined
  );
}

// Keep the same matched races under both models, including any fixed final.
export function cupMoods(outcomes: LobbyOutcome[], preferred: MoodView) {
  let difference = 0;
  let missing = 0;
  let qualifying = 0;
  const pending: LobbyOutcome[] = [];

  for (const row of outcomes) {
    if (row.round === 3) continue;

    qualifying++;
    if (row.dealtTeamWins == null) {
      missing++;
      if (row.canDrawMoods) pending.push(row);
      continue;
    }

    difference += row.teamWins - row.dealtTeamWins;
  }

  const paired = qualifying > missing;
  const partial = paired && missing > 0;
  let view = preferred;
  if (!paired || (view === 'all' && !partial)) view = 'captured';

  const mode: MoodMode = view === 'dealt' ? 'dealt' : 'captured';
  const sample = partial && view !== 'all' ? outcomes.filter(hasMoodComparison) : outcomes;
  const moodGap =
    paired && view !== 'all' ? (100 * difference) / (sample.length * drawsPerRace) : null;

  return { view, mode, sample, paired, partial, missing, qualifying, pending, moodGap };
}

export type CupMoods = ReturnType<typeof cupMoods>;

export function replayFor(row: LobbyOutcome): MeetingReplayRef | undefined {
  if (!row.detailsVisible || (!row.canReconstruct && !row.replayId && !row.shareId))
    return undefined;

  const { meeting, round, race, canReconstruct, replayId, shareId } = row;
  return { meeting, round, race, canReconstruct, replayId, shareId };
}

// Prefer recorded finishes when the seed only identifies the winner.
function combinedField(recorded: Field | undefined, row: LobbyOutcome, mode: MoodMode): Field {
  const entrants = row.field?.entrants ?? [];
  const original = recorded?.entrants ?? [];
  const moreResults =
    original.filter((e) => e.rank != null).length > entrants.filter((e) => e.rank != null).length;
  const useOriginal =
    original.length > entrants.length || (original.length === entrants.length && moreResults);
  const runners = useOriginal
    ? original.map((entry) => {
        const matched = entrants.find((runner) => {
          if (runner.card !== entry.card) return false;
          if (entry.gate != null && runner.gate != null) return runner.gate === entry.gate;

          return runner.team === entry.team;
        });
        if (!matched) return entry;

        return {
          ...matched,
          ...entry,
          own: entry.own || matched.own,
          rank: entry.rank ?? matched.rank
        };
      })
    : entrants.map((entry) => {
        if (!entry.own || entry.veteran != null) return entry;
        const [match, duplicate] = original.filter((r) => r.own && r.card === entry.card);
        if (!match?.veteran || duplicate) return entry;

        return { ...entry, veteran: match.veteran };
      });

  return {
    round: row.round,
    number: row.race,
    entrants: runners,
    trainers: useOriginal
      ? trainersForLineup(recorded, row.field)
      : trainersForLineup(row.field, recorded),
    teamWon: row.won,
    winChance:
      mode === 'dealt' && !hasMoodComparison(row)
        ? undefined
        : simulatedWins(row, mode) / drawsPerRace,
    replay: replayFor(row)
  };
}

export function meetingFields(
  fields: Field[],
  outcomes: LobbyOutcome[],
  mode: MoodMode = 'captured'
) {
  if (!outcomes.length) return fields;

  const result = fields.slice();
  for (const row of outcomes) {
    const index = result.findIndex(
      (field) => field.round === row.round && field.number === row.race
    );
    if (!row.detailsVisible) {
      if (index >= 0) result.splice(index, 1);
      continue;
    }

    const field = combinedField(result[index], row, mode);
    if (index >= 0) result[index] = field;
    else if (field.entrants.length || field.replay) result.push(field);
  }

  return result.sort(
    (a, b) => (a.round ?? Infinity) - (b.round ?? Infinity) || a.number - b.number
  );
}

export function readOutcomes(value: unknown): LobbyOutcome[] {
  if (!Array.isArray(value)) throw new Error('Invalid simulation response.');

  const seen = new Set<string>();
  const outcomes = value.map(readOutcome);
  for (const result of outcomes) {
    const key = [result.meeting, result.round, result.race].join('/');
    if (seen.has(key)) throw new Error('Duplicate simulation result.');

    seen.add(key);
  }

  return outcomes.sort((a, b) => a.round - b.round || a.race - b.race);
}

export interface WinTotal {
  wins: number;
  chance: number;
  atMost: number;
  atLeast: number;
}

function winTotals(chances: number[]) {
  const { probabilities } = trialDistribution(chances);
  const totals: WinTotal[] = [];
  let atMost = 0;

  // A 0% race still contributes to the number of possible win totals on the axis.
  for (let wins = 0; wins <= chances.length; wins++) {
    const chance = probabilities[wins] ?? 0;
    atMost += chance;
    totals.push({ wins, chance, atMost, atLeast: 0 });
  }

  // Sum each tail directly to preserve rare outcomes near either end.
  let atLeast = 0;
  for (let index = totals.length - 1; index >= 0; index--) {
    const row = totals[index];
    if (!row) continue;

    atLeast += row.chance;
    row.atLeast = atLeast;
  }

  return totals;
}

export function visibleWinTotals(totals: WinTotal[], actual: number) {
  // Retain at least 99.9% of the probability, even when the observed result is an outlier.
  const first = totals.findIndex((row) => row.atMost >= 0.0005);
  const last = totals.findLastIndex((row) => row.atLeast >= 0.0005);
  const start = Math.max(0, Math.min(first, actual) - 1);
  const end = Math.max(last, actual) + 2;
  return totals.slice(start, end);
}

export function compareWins(outcomes: LobbyOutcome[], mode: MoodMode = 'captured') {
  if (!outcomes.length) return null;

  const races = outcomes.length;
  const chances: number[] = [];
  let wins = 0;
  let total = 0;
  let variance = 0;

  for (const outcome of outcomes) {
    if (outcome.won) wins++;
    const count = simulatedWins(outcome, mode);
    const chance = count / drawsPerRace;
    total += count;
    variance += chance * (1 - chance);
    chances.push(chance);
  }

  const simulations = races * drawsPerRace;
  const expected = total / drawsPerRace;
  const delta = wins - expected;
  const difference = (100 * (wins * drawsPerRace - total)) / simulations;
  const totals = winTotals(chances);
  const observed = totals[wins];
  if (!observed) return null;

  const high = wins >= expected;
  return {
    races,
    wins,
    expected,
    deviation: Math.sqrt(variance),
    actual: percent(wins, races),
    calculated: percent(total, simulations),
    delta,
    difference,
    totals,
    observed,
    tail: high ? observed.atLeast : observed.atMost,
    high
  };
}

export function signed(value: number, digits = 1) {
  if (value === 0) return '0';
  if (Math.abs(value) < 10 ** -digits)
    return (value > 0 ? '+' : '-') + '<' + (10 ** -digits).toFixed(digits);
  return (value > 0 ? '+' : '') + value.toFixed(digits);
}

export function comparisonKpis(summary: NonNullable<ReturnType<typeof compareWins>>): SessionKpi[] {
  const { wins, races, expected, actual, calculated, delta, difference } = summary;
  let tone: 'over' | 'under' | 'even' = 'even';
  if (delta !== 0) tone = delta > 0 ? 'over' : 'under';

  return [
    { id: 'actual', label: 'Actual WR', value: actual, detail: wins + ' of ' + races + ' won' },
    {
      id: 'calculated',
      label: 'Calculated WR',
      value: calculated,
      detail: expected.toFixed(2) + ' expected wins'
    },
    {
      id: 'difference',
      label: 'WR gap',
      value: signed(difference) + ' pp',
      tone,
      detail: signed(delta, 2) + ' wins'
    },
    {
      id: 'chance',
      label: (summary.high ? 'At least ' : 'At most ') + wins + (wins === 1 ? ' win' : ' wins'),
      value: chanceLabel(summary.tail),
      detail: races === 1 ? '1 race' : races + ' races combined'
    }
  ];
}
