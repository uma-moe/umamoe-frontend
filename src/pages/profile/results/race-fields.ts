import { moodName, type MoodName } from '@/lib/race/replay/race-display';
import type { MatchupUpload } from './meetings/matchup-input';
import type { Round } from '../records/records-data';
import type { MeetingReplayRef } from './meetings/meeting-replay';

export interface Entrant {
  veteran?: number;
  gate?: number;
  style?: number;
  mood?: MoodName;
  card: number;
  rank: number | null;
  team: number;
  own: boolean;
}

export interface Field {
  number: number;
  round: number | null;
  entrants: Entrant[];
  replay?: MeetingReplayRef;
  matchup?: MatchupUpload;
  winChance?: number;
  teamWon?: boolean;
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function positive(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function readFields(value: unknown, account?: string) {
  const races = object(value) ? value.races : value;
  const fields: Field[] = [];
  if (!Array.isArray(races)) return fields;

  for (const race of races) {
    if (!object(race) || !Array.isArray(race.runners)) continue;
    const number = positive(race.race_num);
    if (!number) continue;
    const entrants: Entrant[] = [];
    for (const entry of race.runners.slice(0, 18)) {
      if (!object(entry)) continue;
      const card = positive(entry.card_id);
      const team = entry.team_id;
      if (!card || typeof team !== 'number' || !Number.isSafeInteger(team) || team < 0) continue;
      const trainerId = entry.trainer_id;
      const hasTrainer =
        positive(trainerId) != null ||
        (typeof trainerId === 'string' && trainerId !== '' && trainerId !== '0');
      const own = account && hasTrainer ? String(trainerId) === account : entry.is_self === true;
      const rank = positive(entry.rank ?? entry.finish_order);
      const veteran = positive(entry.trained_chara_id);
      const gate = positive(entry.frame_order);
      const style = positive(entry.running_style);
      const mood = moodName(entry.motivation);
      entrants.push({
        ...(veteran ? { veteran } : {}),
        ...(mood ? { mood } : {}),
        ...(gate && gate <= 18 ? { gate } : {}),
        ...(style && style <= 4 ? { style } : {}),
        card,
        rank: rank !== null && rank <= 18 ? rank : null,
        team,
        own
      });
    }
    if (!entrants.length) continue;
    const ownTeam = entrants.find((e) => e.own)?.team;
    for (const entrant of entrants) entrant.own = entrant.team === ownTeam;
    entrants.sort(
      (a, b) => Number(b.own) - Number(a.own) || a.team - b.team || (a.rank ?? 99) - (b.rank ?? 99)
    );
    fields.push({ number, round: positive(race.round_no), entrants });
  }
  return fields;
}

export function mergeFields(groups: Field[][]) {
  const seen = new Set<string>();
  const result: Field[] = [];
  for (const group of groups) {
    for (const field of group) {
      const fingerprint = JSON.stringify(field);
      if (seen.has(fingerprint)) continue;
      seen.add(fingerprint);
      result.push(field);
    }
  }
  return result.sort((a, b) => (a.round ?? 0) - (b.round ?? 0) || a.number - b.number);
}

export function readArchive(data: unknown, meeting: number, account: string) {
  const payload = object(data) && object(data.payload) ? data.payload : data;
  if (!object(payload) || payload.cm_id !== meeting)
    throw new Error('Choose race-history.json for this meeting.');
  const fields: Field[] = [];
  if (Array.isArray(payload.races)) {
    for (const race of payload.races) {
      const [field] = readFields([race], account);
      if (!field || !field.entrants.some((entry) => entry.own)) continue;

      const local = object(race) && object(race.capture) ? race.capture : race;
      if (
        object(local) &&
        Array.isArray(local.race_horse_data_array) &&
        typeof local.race_scenario === 'string' &&
        local.race_scenario.length > 0
      ) {
        field.replay = { meeting, round: field.round ?? 0, race: field.number, localPayload: race };
      }

      fields.push(field);
    }
  }
  if (!fields.length) throw new Error('No races for this trainer were found in the file.');
  return fields;
}

interface Opponent {
  card: number;
  faced: number;
  wins: number[];
}

export function raceWinner(race: Field) {
  const [winner, duplicate] = race.entrants.filter((runner) => runner.rank === 1);
  return duplicate ? undefined : winner;
}

function trainerOutcome(race: Field) {
  if (!race.entrants.some((runner) => runner.own)) return null;

  return raceWinner(race) ?? null;
}

export function opponentResults(races: Field[]) {
  const opponents = new Map<number, Opponent>();
  let recorded = 0;
  let losses = 0;

  for (const [index, race] of races.entries()) {
    const winner = trainerOutcome(race);
    if (!winner) continue;

    const rivals = new Set<number>();

    for (const runner of race.entrants) {
      if (!runner.own) rivals.add(runner.card);
    }

    if (!rivals.size) continue;
    recorded++;

    if (!winner.own) losses++;

    // The same outfit can race for both opposing teams in a single lobby.
    for (const card of rivals) {
      const row = opponents.get(card) ?? { card, faced: 0, wins: [] };
      row.faced++;
      if (!winner.own && winner.card === card) row.wins.push(index);

      opponents.set(card, row);
    }
  }

  const rows = [...opponents.values()].sort(
    (a, b) => b.wins.length - a.wins.length || b.faced - a.faced
  );
  return { recorded, losses, rows };
}

interface RoundGroup {
  round: number | null;
  label: string;
  summary?: Round;
  entries: { index: number; number: number; best: number | null; won: boolean | null }[];
}

export function fieldRounds(
  races: Field[],
  finalRound: number | undefined,
  summaries: Round[] = []
) {
  const groups = new Map<number | null, RoundGroup>();

  function roundGroup(number: number | null) {
    const existing = groups.get(number);
    if (existing) return existing;

    let label = 'Races';
    if (number !== null) label = number === finalRound ? 'Final' : 'Round ' + number;
    if (number === 0) label = 'Registration';

    const group: RoundGroup = { round: number, label, entries: [] };
    groups.set(number, group);

    return group;
  }

  for (const summary of summaries) {
    roundGroup(summary.round).summary = summary;
  }

  for (const [index, race] of races.entries()) {
    const group = roundGroup(race.round);
    const best = race.entrants.reduce<number | null>((best, runner) => {
      if (!runner.own || runner.rank === null) return best;

      return best === null ? runner.rank : Math.min(best, runner.rank);
    }, null);

    const won = trainerOutcome(race)?.own ?? race.teamWon ?? null;
    group.entries.push({ index, number: race.number, best, won });
  }

  return [...groups.entries()]
    .sort(([left], [right]) => (left ?? Infinity) - (right ?? Infinity))
    .map(([, group]) => group);
}
