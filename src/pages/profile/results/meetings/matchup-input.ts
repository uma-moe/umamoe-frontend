import { parseRaceCapture, type RaceRunner } from '@/lib/race/capture/race-capture-parser';
import { readJsonResponse } from '@/services/resources/json-response';
import { fields } from '../../records/records-data';

interface Cup {
  meeting: number;
  account?: string;
  courseId?: number;
  courseIdsByInstance?: ReadonlyMap<number, number>;
}

interface Conditions {
  courseId: number;
  raceInstanceId?: number;
  season: number;
  weather: number;
  ground_condition: number;
  grade?: number;
  time?: number;
  is_dirt_grade?: number;
}

export type MatchupRunner = ReturnType<typeof readRunner>;

export interface MatchupInput extends Conditions {
  meeting: number;
  round?: number;
  race?: number;
  runners: MatchupRunner[];
  teams: { id: number; runners: MatchupRunner[] }[];
  ownTeam?: number;
}

export interface MatchupUpload extends Conditions {
  cm_id: number;
  round_no: number;
  race_num: number;
  runners: MatchupRunner[];
  own_gates: number[];
}

type Row = Record<string, unknown>;
const maxId = 4294967295;

function integer(value: unknown, label: string, max: number, min = 1): number {
  const number = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  if (typeof number !== 'number' || !Number.isInteger(number) || number < min || number > max) {
    throw new Error('Missing or invalid ' + label + '.');
  }

  return number;
}

function optional(value: unknown, label: string, max: number, min = 0) {
  return value == null ? undefined : integer(value, label, max, min);
}

function normalized(row: Row): Row {
  return Object.fromEntries(
    Object.entries(row).map(([field, value]) => {
      const name = field.replace(/^<(.+)>k__BackingField$/, '$1');
      return [name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase(), value];
    })
  );
}

const resultFields = [
  'race_scenario',
  'sim_data_base64',
  'frames',
  'resimulation',
  'race_result',
  'race_results',
  'result',
  'results',
  'race_result_array',
  'winner_gate',
  'won',
  'team_wins',
  'ranks',
  'finish_order',
  'finish_time',
  'final_rank',
  'rank',
  'result_rank',
  'winner',
  'winner_team_id',
  'race_history_info_array',
  'own_race_history_chara_array',
  'recorded_seed',
  'random_seed',
  'seed'
];

function requirePreRace(row: Row) {
  for (const key of resultFields) {
    const value = row[key];
    if (value == null || value === '' || (Array.isArray(value) && !value.length)) continue;

    throw new Error('Choose a pre-race lineup without results, a replay or a recorded seed.');
  }
}

function conditions(row: Row, cup: Cup): Conditions {
  const course = fields(row.race_course_set) ? normalized(row.race_course_set) : {};
  const raceInstanceId = optional(row.race_instance_id, 'race instance', maxId, 1);
  const mapped = raceInstanceId == null ? undefined : cup.courseIdsByInstance?.get(raceInstanceId);
  const courseId = integer(row.course_id ?? course.id ?? mapped ?? cup.courseId, 'course', maxId);
  if (
    (mapped != null && mapped !== courseId) ||
    (cup.courseId != null && cup.courseId !== courseId)
  ) {
    throw new Error('The race course does not match this cup.');
  }

  function condition(key: string, names: string[]) {
    const value = row[key];
    if (typeof value === 'string') {
      const index = names.indexOf(value.toLowerCase());
      if (index >= 0) return index + 1;
    }

    return integer(value, key.replaceAll('_', ' '), names.length);
  }

  return {
    courseId,
    raceInstanceId,
    season: condition('season', ['spring', 'summer', 'fall', 'winter', 'cherryblossom']),
    weather: condition('weather', ['sunny', 'cloudy', 'rainy', 'snow']),
    ground_condition: condition('ground_condition', ['good', 'soft', 'hard', 'bad']),
    grade: optional(row.grade ?? row.race_grade, 'grade', maxId),
    time: optional(row.race_time ?? row.time, 'race time', 255),
    is_dirt_grade: optional(row.is_dirt_grade, 'dirt grade', 1)
  };
}

function skills(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > 256 || !value.every(fields)) {
    throw new Error('Each runner needs a complete list of skills and levels.');
  }

  return value.map((skill) => ({
    skill_id: integer(skill.skill_id ?? skill.skillId ?? skill.id, 'skill ID', maxId),
    level: integer(skill.level, 'skill level', 255)
  }));
}

// Only simulation inputs cross the network. The capture can also contain names and trainer IDs.
function readRunner(row: Row, team: number) {
  const aptitude = (value: unknown) => integer(value, 'runner aptitude', 8);
  return {
    frame_order: integer(row.frame_order, 'gate', 9),
    card_id: integer(row.card_id, 'runner card', maxId),
    team_id: team,
    team_member_id: optional(row.team_member_id, 'team member', 3),
    speed: integer(row.speed ?? row.speed_value, 'speed', 65535),
    stamina: integer(row.stamina ?? row.stamina_value, 'stamina', 65535),
    pow: integer(row.pow ?? row.power ?? row.power_value, 'power', 65535),
    guts: integer(row.guts ?? row.guts_value, 'guts', 65535),
    wiz: integer(row.wiz ?? row.wisdom ?? row.intelligence ?? row.wiz_value, 'wit', 65535),
    running_style: integer(row.running_style, 'running style', 4),
    motivation: integer(row.motivation, 'mood', 5),
    proper_distance_short: aptitude(row.proper_distance_short),
    proper_distance_mile: aptitude(row.proper_distance_mile),
    proper_distance_middle: aptitude(row.proper_distance_middle),
    proper_distance_long: aptitude(row.proper_distance_long),
    proper_running_style_nige: aptitude(row.proper_running_style_nige),
    proper_running_style_senko: aptitude(row.proper_running_style_senko),
    proper_running_style_sashi: aptitude(row.proper_running_style_sashi),
    proper_running_style_oikomi: aptitude(row.proper_running_style_oikomi),
    proper_ground_turf: aptitude(row.proper_ground_turf),
    proper_ground_dirt: aptitude(row.proper_ground_dirt),
    single_mode_win_count: optional(row.single_mode_win_count, 'career wins', 65535),
    team_rank: optional(row.team_rank, 'team rank', 255),
    fan_count: optional(row.fan_count, 'fan count', maxId),
    skill_array: skills(row.skill_array ?? row.skill_data_array ?? row.skills)
  };
}

function teamIds(roster: Row[]) {
  const groups = roster.map((row) => row.team_id);
  const useTeamIds = new Set(groups.filter((value) => value != null).map(String)).size > 1;
  const ids = roster.map((row) => {
    if (useTeamIds) return integer(row.team_id, 'team', Number.MAX_SAFE_INTEGER, 0);

    const owner = row.viewer_id ?? row.trainer_id ?? row.owner_viewer_id;
    return integer(owner, 'team', Number.MAX_SAFE_INTEGER);
  });

  const keys = [...new Set(ids)].sort((a, b) => a - b);
  if (keys.length !== 3 || keys.some((key) => ids.filter((id) => id === key).length !== 3)) {
    throw new Error('Choose three teams with three runners each.');
  }

  return ids.map((id) => keys.indexOf(id) + 1);
}

function playerTeam(row: Row, roster: RaceRunner[], runners: MatchupRunner[], account?: string) {
  const ownGates = new Set<number>();
  if (Array.isArray(row.own_gates)) {
    for (const gate of row.own_gates) ownGates.add(integer(gate, 'team gate', 9));
  }

  const users = Array.isArray(row.room_user_array)
    ? row.room_user_array.filter(fields).map(normalized)
    : [];
  const roomTeam = users.find((user) => account && String(user.viewer_id) === account)?.team_id;
  for (const runner of roster) {
    const raw = runner.raw;
    const viewer = raw.viewer_id ?? raw.trainer_id ?? raw.owner_viewer_id;
    const matches = account && viewer != null && String(viewer) === account;
    const inRoomTeam = roomTeam != null && String(raw.team_id) === String(roomTeam);
    if (runner.isPlayer || raw.is_self === true || matches || inRoomTeam)
      ownGates.add(runner.index + 1);
  }

  const teams = new Set(
    runners.filter((runner) => ownGates.has(runner.frame_order)).map((runner) => runner.team_id)
  );
  return teams.size === 1 ? teams.values().next().value : undefined;
}

const meetingTypes = new Set(['5', 'cm', 'champions', 'championsmeeting']);

function raceData(value: unknown, meeting: number) {
  integer(meeting, 'meeting', 2147483647);
  if (!fields(value)) throw new Error('Choose a CM lineup in JSON format.');

  const payload = fields(value.payload) ? value.payload : value;
  const parts = [value, payload.data, payload.capture, payload.race, payload.replay];
  if (payload !== value) parts.push(payload);

  const containers = parts.filter(fields).map(normalized);
  const rooms: Row[] = [];
  for (const part of containers) {
    if (!fields(part.room_info)) continue;

    const room = normalized(part.room_info);
    // Game start packets contain a scenario before the player sees the race. Never decode it.
    const hasTeams = Array.isArray(part.room_user_array) && part.room_user_array.length === 3;
    if (hasTeams && Array.isArray(part.race_horse_data_array)) {
      delete room.random_seed;
      delete room.race_scenario;
    }

    rooms.push(room);
  }

  const sources = [...rooms, ...containers];
  for (const part of sources) {
    requirePreRace(part);
    if (part.cm_id != null && integer(part.cm_id, 'meeting', 2147483647) !== meeting) {
      throw new Error('This lineup belongs to a different cup.');
    }

    for (const kind of [part.race_kind, part.race_type]) {
      if (kind != null && !meetingTypes.has(String(kind).toLowerCase().replace(/[_ ]/g, ''))) {
        throw new Error('Choose a Champions Meeting lineup.');
      }
    }
  }

  return Object.fromEntries(
    sources.flatMap((part) => Object.entries(part).filter(([, value]) => value != null))
  );
}

function captureRunners(row: Row) {
  const members = row.race_horse_data_array ?? row.race_horse ?? row.runners;
  if (!Array.isArray(members) || members.length !== 9 || !members.every(fields)) {
    throw new Error('Choose a lineup with all nine CM runners.');
  }

  const horses = members.map((member) => {
    const wrapper = normalized(member);
    const horse = wrapper._response_horse_data ?? wrapper.response_horse_data;
    if (fields(horse)) requirePreRace(wrapper);

    const runner = fields(horse) ? normalized(horse) : wrapper;
    // The game includes the veteran's past career races with each build.
    const history = runner.race_result_array;
    if (
      Array.isArray(history) &&
      history.every((entry) => fields(entry) && entry.turn != null && entry.program_id != null)
    ) {
      delete runner.race_result_array;
    }

    requirePreRace(runner);
    return runner;
  });

  // Let the replay reader join trained characters and resolve player indices in gate order.
  const capture = parseRaceCapture(
    {
      race_horse_data_array: horses,
      player_team_member_array: row.player_team_member_array,
      trained_chara_array: row.trained_chara_array
    },
    'lineup.json',
    { allowUndecodableScenario: true }
  );
  return capture.runners;
}

function lineup(row: Row, cup: Cup): MatchupInput {
  const { meeting, account } = cup;
  const round = optional(row.round_no, 'round', 3, 1);
  const race = optional(row.race_num, 'race', round === 3 ? 1 : 40, 1);
  const roster = captureRunners(row);
  const raw = roster.map((runner) => runner.raw);
  const ids = teamIds(raw);
  const runners = raw.map((entry, index) => {
    const runner = readRunner(entry, integer(ids[index], 'team', 3));
    if (runner.frame_order !== index + 1)
      throw new Error('Each gate from 1 to 9 must appear once.');

    return runner;
  });

  return {
    meeting,
    round,
    race,
    ...conditions(row, cup),
    runners,
    teams: [1, 2, 3].map((id) => ({
      id,
      runners: runners.filter((runner) => runner.team_id === id)
    })),
    ownTeam: playerTeam(row, roster, runners, account)
  };
}

export function parseMatchup(value: unknown, options: Cup): MatchupInput {
  return lineup(raceData(value, options.meeting), options);
}

interface FileOptions extends Cup {
  resolveRaceCourseIds?: (instances: number[]) => Promise<ReadonlyMap<number, number>>;
}

export async function readMatchupFile(file: File, options: FileOptions) {
  if (file.size > 8 * 1024 * 1024) throw new Error('Choose a lineup file up to 8 MB.');

  let value: unknown;
  try {
    value = await readJsonResponse<unknown>(new Response(await file.arrayBuffer()));
  } catch {
    throw new Error('Choose a valid JSON or gzip-compressed JSON lineup.');
  }

  return resolveMatchup(value, options);
}

async function resolveMatchup(value: unknown, options: FileOptions) {
  const row = raceData(value, options.meeting);
  const instance = optional(row.race_instance_id, 'race instance', maxId, 1);
  if (instance == null || !options.resolveRaceCourseIds) return lineup(row, options);

  const courseIdsByInstance = await options.resolveRaceCourseIds([instance]);
  return lineup(row, { ...options, courseIdsByInstance });
}

export function matchupUpload(
  input: MatchupInput,
  { round, race, team }: { round: number; race: number; team: number }
): MatchupUpload {
  const round_no = integer(round, 'round', 3);
  const race_num = integer(race, 'race', round_no === 3 ? 1 : 40);

  if (
    (input.round != null && round_no !== input.round) ||
    (input.race != null && race_num !== input.race)
  ) {
    throw new Error('Choose the round and race recorded in this lineup.');
  }

  const selected = input.teams.find((group) => group.id === team);
  if (!selected) throw new Error('Choose your team.');

  return {
    cm_id: input.meeting,
    round_no,
    race_num,
    courseId: input.courseId,
    raceInstanceId: input.raceInstanceId,
    season: input.season,
    weather: input.weather,
    ground_condition: input.ground_condition,
    grade: input.grade,
    time: input.time,
    is_dirt_grade: input.is_dirt_grade,
    runners: input.runners,
    own_gates: selected.runners.map((runner) => runner.frame_order)
  };
}
export async function companionMatchup(
  value: unknown,
  options: FileOptions & { round: number; race: number }
) {
  const input = await resolveMatchup(value, options);
  if (input.ownTeam == null) throw new Error('Companion could not identify your team.');

  return matchupUpload(input, { round: options.round, race: options.race, team: input.ownTeam });
}
