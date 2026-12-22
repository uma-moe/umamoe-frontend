import { fields } from '@/pages/profile/records/records-data';
import { statNames } from '../../logs/compare';
import { factorArrays } from '../inheritance/factor-arrays';
import { scenarioDatasets } from '../scenario/snapshot';

type Packet = Record<string, unknown>;
export type GainMetric = (typeof statNames)[number] | 'SP' | 'Fans' | 'Energy';
export type GainValues = Partial<Record<GainMetric, number>>;

interface Signals {
  inheritance: boolean;
  pendingStory?: number;
  race?: GainValues;
}

export interface GainFrame extends Signals {
  time: number;
  values: GainValues;
}

export interface GainRecord {
  time?: number;
  home: Signals;
  events: GainFrame[];
  untimedRace?: GainValues;
}

function timeOf(value: unknown) {
  if (typeof value !== 'string') return undefined;

  const time = Date.parse(value);
  return Number.isFinite(time) ? time : undefined;
}

function integer(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined;
}

function parameters(data: Packet): GainValues {
  return {
    Speed: integer(data.speed),
    Stamina: integer(data.stamina),
    Power: integer(data.power),
    Guts: integer(data.guts),
    Wit: integer(data.wiz ?? data.wit),
    SP: integer(data.skill_point),
    Energy: integer(data.vital)
  };
}

function add(target: GainValues, key: GainMetric, amount?: number) {
  if (amount) target[key] = (target[key] ?? 0) + amount;
}

function readReward(target: GainValues, source: Packet) {
  const values = parameters(source);

  if (Array.isArray(source.params_inc_dec_info_array)) {
    for (const param of source.params_inc_dec_info_array) {
      if (!fields(param)) continue;

      const id = integer(param.target_type);
      if (id == null) continue;

      const key = statNames[id - 1];
      if (key) add(values, key, integer(param.value));
      if (id === 30) add(values, 'SP', integer(param.value));
      if (id === 10) add(values, 'Energy', integer(param.value));
    }
  }

  for (const key of statNames) add(target, key, values[key]);
  add(target, 'SP', values.SP);
  add(target, 'Energy', values.Energy);
  const fans = integer(source.add_fans ?? source.fans);
  if (fans && target.Fans == null) target.Fans = fans;
}

function raceReward(data: Packet, common: Packet) {
  let reward =
    common.race_reward_info ??
    data.race_reward_info ??
    common.race_result_info ??
    data.race_result_info;
  if (!fields(reward)) {
    for (const key of scenarioDatasets) {
      const dataset = common[key] ?? data[key];
      if (!fields(dataset)) continue;

      reward = dataset.race_reward_info ?? dataset.race_result_info;
      if (fields(reward)) break;
    }
  }

  const extra = common.race_add_reward_info ?? data.race_add_reward_info;
  if (!fields(reward) && !fields(extra)) return undefined;

  const gains: GainValues = {};
  if (fields(reward)) readReward(gains, reward);
  if (fields(extra)) readReward(gains, extra);

  return Object.keys(gains).length ? gains : undefined;
}

function commonData(data: Packet) {
  if (fields(data.single_mode_load_common)) return data.single_mode_load_common;
  if (fields(data.end_info) && !fields(data.chara_info)) return data.end_info;

  return data;
}

function signals(data: Packet): Signals {
  const common = commonData(data);
  const pending = common.unchecked_event_array ?? data.unchecked_event_array;
  const story = Array.isArray(pending) ? pending.find(fields) : undefined;
  const storyId = integer(story?.story_id);
  const eventId = integer(story?.event_id);
  const pendingStory = storyId && storyId > 0 ? storyId : eventId;
  const inheritance = factorArrays(data).some((values) =>
    values.some((factor) => {
      const id = fields(factor) ? (factor.factor_id ?? factor.id) : factor;
      return (integer(id) ?? 0) > 0;
    })
  );

  return { inheritance, pendingStory, race: raceReward(data, common) };
}

export function readGainRecord(record: Packet, payload: Packet): GainRecord {
  const events: GainFrame[] = [];
  const home = signals(fields(payload.home) ? payload.home : payload);
  const time = timeOf(record.captured_at);
  const result: GainRecord = { time, home, events };
  // Compact logs attach payouts to the action, not the preceding home interval.
  if (!fields(payload.home) && home.race) {
    result.untimedRace = home.race;
    delete home.race;
  }

  if (!Array.isArray(payload.events)) return result;

  const seen = new Set<string>();
  for (const packet of payload.events) {
    if (!fields(packet)) continue;

    if (typeof packet.capture_id === 'string' && packet.capture_id) {
      if (seen.has(packet.capture_id)) continue;
      seen.add(packet.capture_id);
    }

    const response = fields(packet.response) ? packet.response : packet;
    const data = fields(response.data) ? response.data : response;
    const captured = timeOf(packet.captured_at);
    const markers = signals(data);
    if (captured == null || time == null) {
      result.untimedRace ??= markers.race;
      continue;
    }

    const chara = commonData(data).chara_info;
    const values: GainValues = fields(chara) ? parameters(chara) : {};
    if (fields(chara)) values.Fans = integer(chara.fans);

    events.push({ time: captured, values, ...markers });
  }

  return result;
}
