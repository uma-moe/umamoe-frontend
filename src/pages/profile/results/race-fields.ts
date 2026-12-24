import { trainerDisplayName } from '@/lib/profile/trainer-name';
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

export interface RaceTrainer {
  team: number;
  id: string;
  name?: string;
  hasProfile: boolean;
}

export function opponentName(trainer: RaceTrainer | undefined, team: number) {
  return trainerDisplayName(trainer?.name, trainer?.id, 'Team ' + team);
}

export interface Field {
  trainers?: RaceTrainer[];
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

function readTrainers(runners: unknown[], entrants: Entrant[]) {
  const trainers: RaceTrainer[] = [];
  const rows = runners.filter(object);
  for (const team of new Set(entrants.map((runner) => runner.team))) {
    const members = rows.filter((row) => row.team_id === team);
    const ids = new Set(members.map((row) => archiveTrainerId(row.trainer_id)).filter(Boolean));
    const [id] = ids;
    if (!id || ids.size !== 1) continue;

    const names = new Set<string>();
    for (const member of members) {
      if (archiveTrainerId(member.trainer_id) !== id || typeof member.trainer_name !== 'string')
        continue;

      const name = member.trainer_name.trim();
      if (name && name.length <= 64) names.add(name);
    }

    const [name] = names;
    const hasProfile = members.some((member) => member.has_profile === true);
    trainers.push({ team, id, name: names.size === 1 ? name : undefined, hasProfile });
  }

  return trainers.filter(
    (trainer) => !trainers.some((other) => other.team !== trainer.team && other.id === trainer.id)
  );
}

// Legacy CM group IDs 4 to 6 refer to the same final.
export function meetingRound(round: number) {
  return round === 4 || round === 5 || round === 6 ? 3 : round;
}

export function readMeetingFields(value: unknown, account?: string, fallbackRound?: number) {
  return readFields(value, account, { fallbackRound });
}

export function readFields(value: unknown, account?: string, meeting?: { fallbackRound?: number }) {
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
        ...(style && style <= 5 ? { style } : {}),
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
    const round = positive(race.round_no) ?? meeting?.fallbackRound ?? null;
    const field: Field = { number, round, entrants };
    if (meeting) {
      if (round !== null) field.round = meetingRound(round);
      if (field.round === 3) field.number = 1;

      const trainers = readTrainers(race.runners.slice(0, 9), entrants);
      if (trainers.length) field.trainers = trainers;
    }

    fields.push(field);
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

// Simulations can renumber the teams. Only carry an identity across matching three-runner lineups.
export function trainersForLineup(lineup?: Field, other?: Field) {
  if (!lineup || !other?.trainers?.length) return lineup?.trainers;

  const trainers = [...(lineup.trainers ?? [])];
  for (const trainer of other.trainers) {
    const source = other.entrants.filter((runner) => runner.team === trainer.team);
    if (source.length !== 3 || source.some((runner) => runner.own || runner.gate == null)) continue;
    if (new Set(source.map((runner) => runner.gate)).size !== 3) continue;

    const matches = lineup.entrants.filter(
      (entry) =>
        !entry.own &&
        source.some((runner) => runner.gate === entry.gate && runner.card === entry.card)
    );
    const team = matches[0]?.team;
    if (team == null || matches.length !== 3 || matches.some((runner) => runner.team !== team))
      continue;
    if (new Set(matches.map((runner) => runner.gate)).size !== 3) continue;
    if (trainers.some((known) => known.id === trainer.id || known.team === team)) continue;

    trainers.push({ ...trainer, team });
  }

  return trainers.length ? trainers : undefined;
}

export function mergeMeetingFields(groups: Field[][]) {
  const slots = new Map<string, Field>();
  const unassigned: Field[] = [];
  for (const field of mergeFields(groups)) {
    if (field.round == null) {
      unassigned.push(field);
      continue;
    }

    const slot = field.round + '/' + field.number;
    const previous = slots.get(slot);
    if (
      !previous ||
      field.replay ||
      (!previous.replay && field.entrants.length > previous.entrants.length)
    ) {
      slots.set(slot, field);
    }
  }

  return [...unassigned, ...slots.values()];
}

function historyPayload(data: unknown): { cmId: unknown; races: unknown[] } {
  const payload = object(data) && object(data.payload) ? data.payload : data;
  if (!object(payload) || !Array.isArray(payload.races)) {
    throw new Error('Choose race-history.json from Companion.');
  }

  return { cmId: payload.cm_id, races: payload.races };
}

export function readArchive(data: unknown, meeting: number, account: string) {
  const { cmId, races } = historyPayload(data);
  if (cmId !== meeting) throw new Error('Choose race-history.json for this meeting.');

  return archiveFields(races, meeting, account);
}

export function readTrainerArchive(data: unknown, account: string) {
  if (object(data) && data.type !== undefined && data.type !== 'cm.race_history') {
    throw new Error('Choose race-history.json from Companion.');
  }

  const { cmId, races } = historyPayload(data);
  const meeting = positive(cmId);
  if (cmId != null && meeting === null) {
    throw new Error('The race archive has an invalid meeting ID.');
  }

  const matches = races.filter((race) => {
    if (!object(race) || !Array.isArray(race.runners) || race.runners.length > 18) return false;

    return hasTrainerTeam(race.runners, account);
  });

  return { meeting, fields: archiveFields(matches, meeting, account) };
}

function archiveTrainerId(id: unknown) {
  if (typeof id === 'string' && /^[1-9]\d{0,19}$/.test(id)) return id;

  return positive(id)?.toString();
}

// Companion keeps one archive per cup, shared by every account on the device.
function hasTrainerTeam(runners: unknown[], account: string) {
  const entries = runners.filter(object);
  const trainer = entries.find(
    (entry) => archiveTrainerId(entry.trainer_id) === account && positive(entry.card_id)
  );
  const team = trainer?.team_id;
  if (typeof team !== 'number' || !Number.isSafeInteger(team) || team < 0) return false;

  for (const runner of entries) {
    const id = archiveTrainerId(runner.trainer_id);
    const onTeam = runner.team_id === team;
    const conflictingId = id !== undefined && (id === account) !== onTeam;
    if (conflictingId || (runner.is_self === true && !onTeam)) {
      throw new Error('The archive identifies conflicting teams for this trainer.');
    }
  }

  return true;
}

function archiveFields(races: unknown[], meeting: number | null, account: string) {
  const fields: Field[] = [];
  for (const race of races) {
    const [field] = readMeetingFields([race], account);
    if (!field || !field.entrants.some((entry) => entry.own)) continue;

    const local = object(race) && object(race.capture) ? race.capture : race;
    if (
      meeting !== null &&
      object(local) &&
      Array.isArray(local.race_horse_data_array) &&
      typeof local.race_scenario === 'string' &&
      local.race_scenario.length > 0
    ) {
      field.replay = { meeting, round: field.round ?? 0, race: field.number, localPayload: race };
    }

    fields.push(field);
  }

  if (!fields.length) throw new Error('No races for this trainer were found in the file.');

  return mergeMeetingFields([fields]);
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
    const group = roundGroup(summary.round);
    group.summary = summary;
    if (summary.round === 0 && ((summary.wins ?? 0) > 0 || (summary.losses ?? 0) > 0)) {
      group.label = 'Recorded races';
    }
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
