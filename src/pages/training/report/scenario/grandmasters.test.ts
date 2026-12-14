import fixture from '../../../../../tests/fixtures/resources/training_catalog.json';
import { readTrainingCatalog } from '@/lib/game-data/training-catalog';
import { describe, it, expect } from 'vitest';
import { analyzeTrainingRun } from '../../training-analysis';
import { exampleRun } from '../../logs/example';
import { careerSteps } from '../turns';
import { statSupports, placementLuck } from '../placement-luck';
import { contenders, grandmasters } from './grandmasters';
import { readScenario, type Color } from './snapshot';

const catalog = readTrainingCatalog(fixture);
const tree = (...colors: Color[]) => colors.map((color) => ({ color, stat: 1 }));
function slots(ids: number[]) {
  return ids.map((spirit_id, i) => ({ spirit_id, spirit_num: i + 1 }));
}

function run(turns: unknown[]) {
  const deck = [30028, 30137].map((card_id) => ({ card_id, limit_break: 4 }));
  const report = analyzeTrainingRun(
    { ...exampleRun('a', catalog.global), scenario_id: 5, deck, turn_log: { turns } },
    null,
    undefined,
    catalog
  );
  const steps = careerSteps(report.turns);
  return { steps, analytics: grandmasters(steps), deck: report.deck };
}

function training(turn: number, active: number | null) {
  return {
    turn,
    action: 'power',
    conditions: [],
    evaluations: [
      { chara_id: 1, bond: 10 },
      { chara_id: 2, bond: 85 }
    ],
    facilities: Array.from({ length: 5 }, (_, facility) => ({
      facility,
      partners: facility === 2 ? [{ chara_id: 1 }, { chara_id: 2 }] : []
    })),
    venus_data_set: {
      venus_spirit_active_effect_info_array: active
        ? [{ chara_id: active }, { chara_id: active }]
        : []
    }
  };
}

describe('Grandmasters', () => {
  it('ignores a third color even when it outnumbers both contenders', () => {
    const tie = tree('blue', 'yellow', 'yellow', 'red', 'red', 'yellow', 'yellow', 'blue');
    const lead = tree('red', 'red', 'yellow', 'yellow', 'blue', 'yellow', 'yellow', 'yellow');

    expect(contenders(tie)?.options).toEqual(['blue', 'red']);
    expect(contenders(lead)?.options).toEqual(['red']);
    expect(contenders(lead.slice(0, 7))).toBeNull();
  });
  it('counts held boards once, with ties scoped to the two eligible goddesses', () => {
    const spirit_info_array = slots([9, 17, 17, 1, 1, 17, 17, 9]);
    const { analytics } = run([
      { turn: 9, venus_data_set: { spirit_info_array } },
      { turn: 10, venus_data_set: { spirit_info_array } },
      {
        turn: 11,
        venus_data_set: {
          spirit_info_array,
          venus_spirit_active_effect_info_array: [{ chara_id: 9041 }]
        }
      },
      { turn: 12, venus_data_set: { spirit_info_array: [] } }
    ]);

    expect(analytics.history).toHaveLength(1);
    expect(analytics.history[0]).toMatchObject({ ready: 9, outcome: 'blue' });
    expect(analytics.summary[0]).toMatchObject({ ties: 1, wins: 0 });
    expect(analytics.summary[1]).toMatchObject({ ties: 1, wins: 1, roll: { tail: 0.5 } });
    expect(analytics.summary[2]?.ties).toBe(0);
  });
  it('recovers a Wisdom from adjacent level changes without bridging missing turns', () => {
    const state = (turn: number, level: number, ids: number[]) => ({
      turn,
      venus_data_set: {
        spirit_info_array: slots(ids),
        venus_chara_info_array: [{ chara_id: 9042, venus_level: level }]
      }
    });
    const { analytics } = run([
      state(12, 0, [17, 1, 1, 1, 18, 1, 1, 1]),
      state(13, 1, []),
      state(22, 2, [17, 17])
    ]);

    expect(analytics.summary[2]).toMatchObject({ level: 2, uses: 1, caused: 1, ties: 0 });
    expect(analytics.additions).toBe(0);
  });
  it('separates forced friendship, group Passion and blue hints from natural placements', () => {
    const { steps, deck } = run([
      training(3, 9042),
      training(4, 9041),
      { ...training(5, null), conditions: [102] }
    ]);
    const luck = placementLuck({ steps, cards: statSupports(deck, catalog.global), preferred: 0 });

    expect(steps[0]?.chosen?.partners.map((p) => p.isRainbow)).toEqual([true, true]);
    expect(steps[1]?.chosen?.partners.map((p) => p.hasHint)).toEqual([true, true]);
    expect(steps[1]?.chosen?.isRainbow).toBe(false);
    expect(steps[2]?.chosen?.partners.map((p) => p.isRainbow)).toEqual([false, true]);
    expect(luck.forced).toBe(1);
    expect(luck.measured).toBe(3);
    expect(luck.rows.find((r) => r.metric === 'friendship')?.trials).toHaveLength(0);
  });
  it('measures a double once and records both new shards on the next board', () => {
    const { analytics } = run([
      {
        action: 'speed',
        home: {
          single_mode_load_common: {
            chara_info: { turn: 3 },
            home_info: { command_info_array: [{ command_id: 101 }] },
            venus_data_set: {
              spirit_info_array: [],
              venus_chara_command_info_array: [
                { command_id: 101, spirit_id: 22, is_boost: 1 },
                { command_id: 102, spirit_id: 0 }
              ]
            }
          }
        }
      },
      { turn: 4, venus_data_set: { spirit_info_array: slots([22, 22]) } }
    ]);

    expect(analytics.offers[2]).toMatchObject({ total: 1, picked: 1, collected: 2, doubles: 1 });
    expect(analytics.offers[2]?.expected).toBeCloseTo(114 / 324);
    expect(analytics.offers.at(-1)).toMatchObject({ name: 'SP', picked: 1, collected: 2 });
  });
  it('skips blocked offers, malformed slots and unknown stats', () => {
    const state = (turn: number, count: number) => ({
      turn,
      venus_data_set: {
        spirit_info_array: slots(Array(count).fill(1)),
        command_info_array: [{ command_id: 105, color: 'yellow', is_double: 1 }]
      }
    });
    const { analytics } = run([state(1, 0), state(7, 7), state(8, 8), state(9, 8)]);

    expect(analytics.offers[2]).toMatchObject({ total: 1, doubles: 0 });
    expect(analytics.offers.at(-1)?.total).toBe(0);
    expect(analytics.history).toHaveLength(0);
    expect(
      readScenario(5, [], {
        venus_data_set: { spirit_info_array: [null, { spirit_num: 2, spirit_id: -4 }] }
      })?.tree?.slots?.filter(Boolean)
    ).toHaveLength(0);
  });
});

it('reads each scenario from its own fields and preserves zero counts', () => {
  const packet = {
    team_data_set: {
      team_rank: 7,
      command_info_array: [{ command_id: 101, soul_event_partner_array: [1] }]
    },
    live_data_set: {
      master_live_id_array: [1, 3],
      live_performance_info: { dance: 0, mental: 37 }
    },
    free_data_set: { coin_num: 0, win_points: 190 },
    arc_data_set: { arc_info: { approval_rate: 457 } },
    sport_data_set: {
      training_array: [
        { command_id: 2101, sport_rank: 3 },
        { command_id: 2102, sport_rank: 4 }
      ]
    }
  };

  expect(readScenario(1, [{ facility: 4, partners: [2001] }], packet)?.facilities.get(4)).toBe(
    'Happy Meek'
  );
  expect(readScenario(2, [], packet)?.facilities.get(0)).toBe('Burst ×1');
  expect(readScenario(3, [], packet)?.values).toEqual({ Songs: 2, Dance: 0, Mental: 37 });
  expect(readScenario(4, [], packet)?.values).toEqual({ 'Shop coins': 0, 'Win points': 190 });
  expect(readScenario(5, [], packet)).toBeNull();
  expect(readScenario(6, [], packet)?.values).toEqual({ 'Approval %': 45.7 });
  expect(readScenario(7, [], packet)?.values).toEqual({ 'Blue ranks': 7 });
});
it('measures Wit doubles only on recorded friendship options with room for two', () => {
  const turns = [0, 7, 3].map((n, i) => ({
    turn: i + 3,
    conditions: [102],
    facilities: [{ facility: 4, partners: [{ chara_id: 2 }] }],
    venus_data_set: {
      spirit_info_array: slots(Array(n).fill(1)),
      command_info_array: [{ command_id: 106, spirit_id: 10, is_double: i === 2 ? undefined : 1 }]
    }
  }));

  const { analytics } = run(turns);

  expect(analytics.wit.rolls).toEqual([{ turn: 3, doubled: true }]);
  expect(analytics.wit.expected).toBeCloseTo(32 / 68);
});

it('reports training extras for later scenarios without assuming their currency', () => {
  const packet = {
    cook_data_set: {
      command_info_array: [
        {
          command_id: 105,
          params_inc_dec_info_array: [
            { target_type: 1, value: 8 },
            { target_type: 30, value: 3 }
          ]
        }
      ]
    }
  };
  expect(readScenario(8, [], packet)?.facilities.get(1)).toBe('Scenario bonus 8 stats / 3 SP');
  expect(readScenario(9, [], packet)).toBeNull();
});
