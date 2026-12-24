import { readFields, type Field } from '../race-fields';

function object(row: unknown): row is Record<string, unknown> {
  return typeof row === 'object' && row !== null && !Array.isArray(row);
}

function positive(value: unknown) {
  const num = typeof value === 'string' && /^[1-9]\d*$/.test(value) ? Number(value) : value;
  return typeof num === 'number' && Number.isSafeInteger(num) && num > 0 ? num : undefined;
}

function accountKey(value: unknown) {
  if (typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value)) return value;

  return positive(value)?.toString();
}

function place(value: unknown) {
  const n = positive(value);
  return n && n <= 12 ? n : undefined;
}

function membersOf(team: unknown) {
  const cards = new Map<number, number>();
  if (!object(team) || !Array.isArray(team.member_array)) return cards;

  for (const row of team.member_array) {
    if (!object(row) || !object(row.trained_chara)) continue;

    const id = positive(row.trained_chara.trained_chara_id);
    const card = positive(row.trained_chara.card_id);
    if (id && card) cards.set(id, card);
  }

  return cards;
}

export interface ExtraStage {
  group?: string;
  number?: number;
  place?: number;
  lineup?: Field;
  finishes: number[];
  featured: number[];
}

function featuredCards(info: Record<string, unknown>, group?: number, number?: number) {
  if (!group || !number || !Array.isArray(info.index_chara_array)) return [];

  // The event index identifies featured characters, not their Extra Stage finishes.
  return info.index_chara_array.flatMap((row) => {
    if (!object(row) || positive(row.group_id) !== group || positive(row.race_num) !== number)
      return [];

    const card = positive(row.card_id);
    return card ? [card] : [];
  });
}

function readFinalRace(info: Record<string, unknown>, owner: string | undefined) {
  const race = object(info.race_info) ? info.race_info : info;
  const number = positive(race.race_num);
  const finishes: number[] = [];
  if (race.is_played === 0 || !Array.isArray(race.chara_result_array)) return { finishes };

  const teams = new Map<string, { team: number; cards: Map<number, number> }>();
  if (Array.isArray(race.team_info_array)) {
    for (const team of race.team_info_array) {
      if (!object(team)) continue;

      const viewer = accountKey(team.viewer_id);
      if (viewer) teams.set(viewer, { team: teams.size + 1, cards: membersOf(team) });
    }
  }

  const entrants: Field['entrants'] = [];
  for (const row of race.chara_result_array) {
    if (!object(row)) continue;

    const viewer = accountKey(row.viewer_id);
    const rank = place(row.rank);
    if (!viewer || !rank) continue;

    const own = viewer === owner;
    if (own) finishes.push(rank);

    const team = teams.get(viewer);
    const veteran = positive(row.trained_chara_id);
    const card = veteran && team?.cards.get(veteran);
    if (team && veteran && card) {
      entrants.push({ own, card, veteran, rank, team: team.team, gate: place(row.frame_order) });
    }
  }

  finishes.sort((a, b) => a - b);
  const complete =
    entrants.length === 12 && new Set(entrants.map((entry) => entry.rank)).size === 12;
  if (!complete || !number || teams.size !== 4) return { finishes };

  entrants.sort((a, b) => Number(b.own) - Number(a.own) || a.team - b.team);
  return { finishes, lineup: { number, round: null, entrants } };
}

function readExtraStage(
  row: Record<string, unknown>,
  info: Record<string, unknown>,
  fields: Field[]
): ExtraStage | undefined {
  const groupId = positive(info.race_group_id);
  const number =
    positive(info.race_num) ??
    (object(info.race_info) ? positive(info.race_info.race_num) : undefined);
  const group = groupId ? ['A', 'B'][groupId - 1] : undefined;
  const team = row.own_team_json;
  const owner = accountKey(object(team) ? team.viewer_id : undefined) ?? accountKey(row.account_id);
  const final = positive(info.final_rank);
  const result = readFinalRace(info, owner);
  const assigned = Boolean(group && number);
  const recorded = final != null || result.finishes.length > 0;
  if (!assigned && !recorded && !result.lineup && row.is_finalist !== true) return;

  const matches = fields.filter((field) => field.number === number);
  const [race] = matches;
  const selected = assigned && matches.length === 1 && race?.entrants.some((entry) => entry.own);
  const lineup = result.lineup ?? (selected ? race : undefined);
  const featured = featuredCards(info, groupId, number);

  return { group, number, place: final, lineup, finishes: result.finishes, featured };
}

export function leagueDetails(row: Record<string, unknown>) {
  const info = object(row.final_info_json) ? row.final_info_json : {};
  const fields = readFields(row.final_info_json, accountKey(row.account_id));
  const extra = readExtraStage(row, info, fields);
  return {
    extra,
    cards: membersOf(row.own_team_json),
    rank: positive(info.stage1_rank) ?? positive(row.ranking) ?? null,
    finalRank: extra?.place ?? null,
    fields: fields.filter((field) => field !== extra?.lineup)
  };
}

export interface LeagueStart {
  number: number;
  tier?: number;
  rank: number;
  gate?: number;
}

export function leagueStarts(raw: unknown) {
  const starts: LeagueStart[] = [];
  if (!Array.isArray(raw)) return starts;

  for (const row of raw) {
    if (!object(row) || Array.isArray(row.runners)) continue;

    const number = positive(row.race_num);
    const rank = place(row.rank ?? row.finish_order ?? row.result_rank);
    if (number && rank)
      starts.push({ number, tier: positive(row.league_rank), rank, gate: place(row.frame_order) });
  }

  return starts;
}
