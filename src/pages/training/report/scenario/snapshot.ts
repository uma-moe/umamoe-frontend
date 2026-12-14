import { facilityCommands } from './commands';

export const colors = ['red', 'blue', 'yellow'] as const;
export type Color = (typeof colors)[number];
export const goddess = { red: 'Darley Arabian', blue: 'Godolphin Barb', yellow: 'Byerley Turk' };
export interface Shard {
  color: Color;
  stat: number | null;
}
export interface Offer extends Shard {
  doubled: boolean;
  quantityKnown: boolean;
}
export interface InsightTree {
  slots: (Shard | null)[] | null;
  levels: Partial<Record<Color, number>>;
  active: Color | null;
  offers: Map<number, Offer>;
}
export interface ScenarioSnapshot {
  tree: InsightTree | null;
  values: Record<string, number>;
  facilities: Map<number, string>;
  offersRecorded?: boolean;
  unity?: { burst: boolean; spirit: boolean };
}

type Data = Record<string, unknown>;
function object(value: unknown): value is Data {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function rows(value: unknown): Data[] {
  return Array.isArray(value) ? value.filter(object) : [];
}

function integer(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function readColor(value: unknown): Color | null {
  switch (value) {
    case 'red':
    case 9040:
    case 1:
      return 'red';
    case 'blue':
    case 9041:
    case 2:
      return 'blue';
    case 'yellow':
    case 9042:
    case 3:
      return 'yellow';
    default:
      return null;
  }
}

function readShard(row: Data): Shard | null {
  const id = integer(row.spirit_id);
  if (id !== null && id > 0) {
    const color = colors[Math.floor((id - 1) / 8)];
    const stat = (id - 1) % 8;
    if (color && stat < 6) return { color, stat };
  }

  const color = readColor(row.venus_chara_id ?? row.chara_id ?? row.color);
  return color ? { color, stat: null } : null;
}

function slotsFor(value: unknown) {
  if (!Array.isArray(value)) return null;

  const slots = Array<Shard | null>(8).fill(null);
  const entries = rows(value);
  const start = entries.some((row) => row.spirit_num === 0) ? 0 : 1;
  for (const entry of entries) {
    const n = integer(entry.spirit_num);
    if (n === null || n < start || n >= start + 8) continue;

    slots[n - start] = readShard(entry);
  }
  return slots;
}

function treeFor(data: Data): InsightTree {
  const offers = new Map<number, Offer>();
  const commands = [
    data.venus_chara_command_info_array,
    data.venus_spirit_info_array,
    data.command_info_array
  ];
  for (const source of commands) {
    for (const row of rows(source)) {
      const facility = facilityCommands[integer(row.command_id) ?? -1];
      const shard = readShard(row);
      if (facility == null || !shard || offers.has(facility)) continue;

      const doubled =
        (integer(row.is_boost) ?? 0) > 0 ||
        (integer(row.is_double) ?? 0) > 0 ||
        (integer(row.spirit_num) ?? 0) >= 2;
      const quantityKnown = [row.is_double, row.is_boost, row.spirit_num].some(
        (value) => integer(value) != null
      );
      offers.set(facility, { ...shard, doubled, quantityKnown });
    }
  }

  const levels: InsightTree['levels'] = {};
  for (const row of rows(data.venus_chara_info_array)) {
    const color = readColor(row.chara_id);
    const level = integer(row.venus_level);
    if (color && level !== null && level <= 5) levels[color] = level;
  }

  const active = new Set(
    rows(data.venus_spirit_active_effect_info_array)
      .map((row) => readColor(row.chara_id))
      .filter((color) => color !== null)
  );
  return {
    slots: slotsFor(data.spirit_info_array),
    offers,
    levels,
    active: active.size === 1 ? ([...active][0] ?? null) : null
  };
}

function unityOptions(data: Data, facilities: Map<number, string>) {
  const opportunities = { burst: false, spirit: false };
  let recorded = false;
  for (const cmd of rows(data.command_info_array)) {
    const facility = facilityCommands[integer(cmd.command_id) ?? -1];
    if (facility == null) continue;

    recorded = true;
    const burst = Array.isArray(cmd.soul_event_partner_array)
      ? cmd.soul_event_partner_array.length
      : integer(cmd.soul_event_state);
    const guide = cmd.guide_event_partner_array ?? cmd.guide_chara_id_array;
    const labels = [];
    if (burst) {
      opportunities.burst = true;
      labels.push('Burst ×' + burst);
    }
    if (Array.isArray(guide) && guide.length) {
      opportunities.spirit = true;
      labels.push('Spirit training ×' + guide.length);
    }
    if (labels.length) facilities.set(facility, labels.join(' / '));
  }
  return recorded ? opportunities : undefined;
}

function sports(data: Data, values: Record<string, number>) {
  const ranks = new Map<number, number>();
  for (const row of rows(data.training_array)) {
    const id = integer(row.command_id);
    const rank = integer(row.sport_rank);
    if (id === null || rank === null || facilityCommands[id] == null) continue;

    ranks.set(id, Math.max(rank, ranks.get(id) ?? 0));
  }
  for (const [id, level] of ranks) {
    const color = ['Blue ranks', 'Red ranks', 'Yellow ranks'][Math.floor(id / 100) - 21];
    if (color) values[color] = (values[color] ?? 0) + level;
  }
  if (Array.isArray(data.effected_stance_array))
    values['Active heats'] = rows(data.effected_stance_array).filter(
      (row) => row.remain_count !== 0
    ).length;
}

const laterScenarios: Partial<Record<number, string>> = {
  8: 'cook_data_set',
  9: 'mecha_data_set',
  10: 'legend_data_set',
  11: 'pioneer_data_set',
  12: 'onsen_data_set',
  13: 'breeders_data_set'
};

export const scenarioDatasets = [
  'venus_data_set',
  'sport_data_set',
  'arc_data_set',
  'live_data_set',
  'team_data_set',
  'free_data_set',
  ...Object.values(laterScenarios).filter((name) => name !== undefined)
];

function extraGains(data: Data, facilities: Map<number, string>) {
  for (const cmd of rows(data.command_info_array)) {
    const facility = facilityCommands[integer(cmd.command_id) ?? -1];
    if (facility == null) continue;

    let stats = 0;
    let sp = 0;
    for (const param of rows(cmd.params_inc_dec_info_array)) {
      const target = integer(param.target_type);
      const value = param.value;
      if (target == null || typeof value !== 'number' || !Number.isFinite(value)) continue;

      if (target >= 1 && target <= 5) stats += value;
      if (target === 30) sp += value;
    }
    if (stats || sp) facilities.set(facility, 'Scenario bonus ' + stats + ' stats / ' + sp + ' SP');
  }
}

export function readScenario(
  scenario: number,
  training: { facility: number; partners: number[] }[],
  ...sources: Data[]
): ScenarioSnapshot | null {
  const get = (key: string) => sources.map((s) => s[key]).find(object);
  const values: Record<string, number> = {};
  let offersRecorded = false;
  const facilities = new Map<number, string>();
  const add = (name: string, value: unknown) => {
    const n = integer(value);
    if (n !== null) values[name] = n;
  };

  switch (scenario) {
    case 1: {
      for (const offer of training) {
        if (offer.partners.includes(2001)) facilities.set(offer.facility, 'Happy Meek');
      }
      break;
    }
    case 2: {
      const data = get('team_data_set');
      if (!data) return null;

      const team = object(data.team_data) ? data.team_data : data;
      add('Team rank', team.team_rank);
      const unity = unityOptions(data, facilities);
      if (unity) return { tree: null, values, facilities, unity };
      break;
    }
    case 3: {
      const data = get('live_data_set');
      if (!data) return null;

      if (Array.isArray(data.master_live_id_array)) values.Songs = data.master_live_id_array.length;
      const tokens = data.live_performance_info;
      if (object(tokens)) {
        for (const name of ['Dance', 'Passion', 'Vocal', 'Visual', 'Mental'])
          add(name, tokens[name.toLowerCase()]);
      }
      break;
    }
    case 4: {
      const data = get('free_data_set');
      add('Shop coins', data?.coin_num);
      add('Win points', data?.win_points);

      break;
    }
    case 5: {
      const data = get('venus_data_set');
      if (!data) return null;

      const tree = treeFor(data);
      return { tree, values, facilities };
    }
    case 6: {
      const data = get('arc_data_set');
      const rate = object(data?.arc_info) ? integer(data.arc_info.approval_rate) : null;
      if (rate !== null) values['Approval %'] = rate / 10;

      const selection = data?.selection_info;
      if (object(selection) && Array.isArray(selection.selection_rival_info_array))
        values['SS rivals'] = selection.selection_rival_info_array.length;
      break;
    }
    case 7: {
      const data = get('sport_data_set');
      if (data) sports(data, values);
      break;
    }
    default: {
      const key = laterScenarios[scenario];
      if (!key) return null;

      const data = get(key);
      if (data) {
        offersRecorded =
          Array.isArray(data.command_info_array) && data.command_info_array.length > 0;
        extraGains(data, facilities);
      }
    }
  }

  if (offersRecorded) return { tree: null, values, facilities, offersRecorded };
  return Object.keys(values).length || facilities.size ? { tree: null, values, facilities } : null;
}

const passionEffects = new Map([
  [30081, 100],
  [30067, 101],
  [30137, 102]
]);
export function friendship(
  turn: { conditions: number[]; scenario: ScenarioSnapshot | null },
  card: { id: number; bond: number; specialty: number | undefined; facility: number }
) {
  if (turn.scenario?.tree?.active === 'yellow') return true;

  const effect = passionEffects.get(card.id);
  if (effect !== undefined) return turn.conditions.includes(effect);

  return card.bond >= 80 && card.specialty === card.facility;
}
