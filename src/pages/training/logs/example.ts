import { exampleTrees } from './example-grandmasters';
import {
  placementProfile,
  placementOdds,
  type RegionData,
  type PlacementProfile
} from '@/lib/game-data/support-cards/specialty';
import type { TrainingRunDetail } from '@/pages/companion/companion-repository';

const lineage = [
  { position_id: 10, card_id: 106701, factor_id_array: [103, 1103, 2000102, 2001302] },
  { position_id: 20, card_id: 106801, factor_id_array: [203, 3202, 2003601] },
  { position_id: 11, card_id: 100201, factor_id_array: [303, 1102, 1000103] },
  { position_id: 12, card_id: 100501, factor_id_array: [103, 3201, 3000101] },
  { position_id: 21, card_id: 100301, factor_id_array: [203, 1102, 2000103] },
  { position_id: 22, card_id: 100401, factor_id_array: [303, 3203, 2003601] }
];

const inspirations = new Map([
  [31, [103, 203, 303, 103, 203, 303, 3202, 2000102, 1000103]],
  [55, [103, 203, 303, 103, 203, 303, 2001302]]
]);

const racePrograms = new Map([
  [12, 1068],
  [24, 625],
  [30, 163],
  [40, 168],
  [48, 81],
  [54, 4],
  [60, 74],
  [66, 79],
  [72, 81]
]);
const choices = ['speed', 'stamina', 'power', 'guts', 'wit'];

function capturedAt(turn: number, seconds = 0) {
  return new Date(Date.UTC(2026, 0, 1, 0, turn, seconds)).toISOString();
}

function reading(stats: number[], skill_point: number) {
  const [speed, stamina, power, guts, wiz] = stats;
  return { speed, stamina, power, guts, wiz, skill_point };
}

// Keep the same rolls up to the first decision split.
function placement(turn: number, slot: number, isA: boolean, profile: PlacementProfile | null) {
  const key = turn * 7 + slot + (isA || turn < 9 ? 0 : 1000);
  let seed = Math.imul(key, 0x45d9f3b);
  seed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
  const roll = ((seed ^ (seed >>> 16)) >>> 0) / 2 ** 32;
  const odds = profile ? placementOdds(profile, 100) : null;
  if (roll < (odds?.absent ?? 50 / 550)) return -1;
  let limit = odds?.absent ?? 50 / 550;
  for (let stat = 0; stat < 5; stat++) {
    const other = odds ? odds.off / 4 : 100 / 550;
    limit += odds && stat === profile?.facility ? odds.on : other;
    if (roll < limit) return stat;
  }
  return -1;
}

function trainingChoices(turn: number, isA: boolean, energy: number, positions: number[]) {
  return [101, 105, 102, 103, 106].map((command_id, index) => {
    const gains = [0, 0, 0, 0, 0];
    gains[index] =
      17 + Math.floor(turn / 5) + ((turn * 3 + index * 11 + (isA || turn < 9 ? 0 : 3)) % 9);
    gains[(index + 2) % 5] = 7 + (turn % 4);
    if (turn === 37 && isA && index === 0) gains.splice(0, 5, 50, 2, 23, 2, 2);

    return {
      command_id,
      training_partner_array: [1, 2, 3, 4, 5, 6].filter((slot) => positions[slot - 1] === index),
      tips_event_partner_array: turn % 4 === 0 && positions[0] === index ? [1] : [],
      failure_rate: Math.max(0, 46 - energy + index),
      params_inc_dec_info_array: [
        ...gains.map((value, i) => ({ target_type: i + 1, value })),
        { target_type: 30, value: 10 },
        { target_type: 10, value: index === 4 ? 5 : -17 }
      ]
    };
  });
}

export function exampleRun(variant: 'a' | 'b' | 'gm', data?: RegionData): TrainingRunDetail {
  const isA = variant !== 'b';
  const gm = variant === 'gm';
  const tree = exampleTrees();
  const deck = [30028, 30010, 30016, isA ? 30004 : 30021, 30014, gm ? 30137 : 30011].map(
    (card_id) => ({
      card_id,
      limit_break: 4,
      level: 50
    })
  );
  const profiles = deck.map((slot) => (data ? placementProfile(slot, data) : null));
  const stats: [number, number, number, number, number] = [96, 83, 91, 77, 93];
  let energy = 100;
  let sp = 0;
  let fans = 0;
  let hadFailure = false;
  const turns = [];
  const skills = [200012, 200132, 200362, isA ? 200352 : 201202];
  for (let turn = 1; turn <= 72; turn++) {
    const race = [12, 24, 30, 34, 40, 48, 54, 60, 66, 72].includes(turn);
    const spike = turn === 37;
    const pattern = isA || turn < 9 ? [0, 2, 4, 0, 1, 3, 4, 0] : [0, 4, 1, 2, 3, 4, 0, 2];
    const facility = pattern[(turn - 1) % pattern.length] ?? 0;
    let action = choices[facility] ?? 'speed';
    if (race) action = 'race';
    else if (energy < 28 || (turn === 9 && !isA)) action = 'rest';
    if (!gm && isA && turn === 17) action = 'wit';
    if (!gm && isA && turn === 45) action = 'power';
    if (spike) action = isA ? 'speed' : 'rest';
    const [speed, stamina, power, guts, wiz] = stats;
    const positions = profiles.map((profile, i) => placement(turn, i + 1, isA, profile));
    const options = race ? [] : trainingChoices(turn, isA, energy, positions);
    const training = options[choices.indexOf(action)];
    const failed: boolean = Boolean(
      training && training.failure_rate > 0 && !isA && turn > 16 && !hadFailure
    );
    hadFailure ||= failed;
    const passion = gm && turn % 16 >= 9 && turn % 16 <= 13;
    const friendships = options.map((option, i) =>
      option.training_partner_array.some((n) => {
        if (n === 6) return passion;
        return profiles[n - 1]?.facility === i && 16 + (n - 1) * 4 + turn * 2 >= 80;
      })
    );
    const events: { captured_at: string; data: Record<string, unknown> }[] = [];
    const program = racePrograms.get(turn);
    if (program) {
      events.push({
        captured_at: capturedAt(turn, 10),
        data: {
          race_reward_info: {
            program_id: program,
            speed: 5,
            stamina: 5,
            power: 5,
            guts: 5,
            wiz: 5,
            skill_point: 38,
            add_fans: Math.floor(turn * 85),
            result_rank: turn === 54 ? 2 : 1,
            campaign_id_array: [],
            race_reward: [
              { item_id: 59, item_num: turn === 12 ? 200 : 400 },
              ...(turn === 12 && gm ? [{ item_id: 110, item_num: 20 }] : [])
            ]
          }
        }
      });
    }

    turns.push({
      turn,
      captured_at: capturedAt(turn),
      events,
      action,
      training_failed: training ? failed : undefined,
      home: {
        effected_factor_array: variant === 'a' ? undefined : inspirations.get(turn),
        home_info: { command_info_array: options },
        venus_data_set: gm
          ? tree(
              turn,
              choices.indexOf(action),
              friendships,
              passion && Boolean(training?.training_partner_array.includes(6))
            )
          : undefined,
        chara_info: {
          turn,
          speed,
          stamina,
          power,
          guts,
          wiz,
          vital: energy,
          motivation: turn < 8 ? 3 : 4 + Number(turn >= 25 && turn <= 43),
          chara_effect_id_array: passion ? [102] : [],
          evaluation_info_array: Array.from({ length: 6 }, (_, i) => ({
            training_partner_id: i + 1,
            evaluation: Math.min(100, 16 + i * 4 + turn * 2)
          })),
          skill_tips_array: skills
            .slice(0, Math.floor(turn / 12))
            .map((skill_id, i) => ({ skill_id, level: 1 + Number(turn >= 42 && i === 0) })),
          skill_point: sp,
          fans,
          skill_array: skills
            .slice(0, Math.floor(turn / 17))
            .map((skill_id) => ({ skill_id, level: 1 }))
        }
      }
    });

    if (race) {
      fans += Math.floor(turn * 85);
      sp += 38;
    }
    if (training && !failed) sp += 10;
    if (gm && passion && training && turn !== 37) sp += 4;
    if (action === 'rest') energy = Math.min(100, energy + 55);
    else energy = Math.max(0, Math.min(100, energy + (action === 'wit' ? 5 : -17)));
    for (const [index, value] of stats.entries()) {
      let gain = race ? 5 : 0;
      if (training) gain = training.params_inc_dec_info_array[index]?.value ?? 0;
      if (failed) gain = index === facility ? -5 : 0;
      stats[index] = value + gain;
    }

    if (inspirations.has(turn + 1)) {
      // Example A only captured the next turn, so the bonus must remain unattributed.
      if (variant !== 'a') {
        events.push({
          captured_at: capturedAt(turn, 20),
          data: { chara_info: reading(stats, sp) }
        });
      }

      const bonus = isA ? 10 : 8;
      stats[0] += bonus;
      stats[1] += bonus;
      stats[2] += bonus;
    }

    if ([45, 59, 65].includes(turn)) {
      events.push({
        captured_at: capturedAt(turn, 20),
        data: {
          chara_info: reading(stats, sp),
          unchecked_event_array: [{ story_id: 1000 + turn }]
        }
      });

      const bonus = isA ? 10 : 8;
      stats[2] += bonus;
      sp += bonus;
    }
  }

  const [speed, stamina, power, guts, wit] = stats;
  return {
    run_id: 'example-' + variant,
    account_id: '',
    region: 'global',
    card_id: 101101,
    scenario_id: gm ? 5 : 2,
    run_mode: 'manual',
    trained_chara_id: null,
    status: 'completed',
    turn_count: 72,
    last_turn: 72,
    has_turn_log: true,
    visibility: 'private',
    share_scope: 'summary_only',
    redact_trainer: true,
    share_id: null,
    rank_score: { gm: 13860, a: 13715, b: 13452 }[variant],
    luck_score: null,
    final_stats: { speed, stamina, power, guts, wit },
    deck,
    parents:
      variant === 'a'
        ? [106701, 106801].map((card_id) => ({ card_id }))
        : lineage.map((parent) =>
            parent.position_id === 20 && !gm ? { ...parent, card_id: 100101 } : parent
          ),
    sparks: {
      blue_stars: isA ? 3 : 2,
      blue_stat: 'Speed',
      pink_stars: 2,
      pink_type: 'Mile',
      green_stars: 2,
      white_count: isA ? 7 : 5,
      factors: [
        isA ? 103 : 102,
        3202,
        10110102,
        2000103,
        2001302,
        2003601,
        1000102,
        gm ? 3000502 : 3000202,
        ...(isA ? [2003503, 1002801] : [])
      ]
    },
    summary_metrics: { fans, unspent_sp: sp, races_run: 10, final_skill_ids: skills },
    turn_log: { turns },
    r2_key: null,
    r2_prefix: null,
    r2_turns_prefix: null,
    r2_archived_key: null,
    r2_size_bytes: null,
    started_at: null,
    completed_at: null,
    created_at: '',
    updated_at: ''
  };
}
