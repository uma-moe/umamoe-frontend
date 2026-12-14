import fixture from '../../../../tests/fixtures/resources/training_catalog.json';
import { readTrainingCatalog } from '@/lib/game-data/training-catalog';
import { describe, it, expect } from 'vitest';
import { placementProfile, placementOdds } from '@/lib/game-data/support-cards/specialty';
import { analyzeTrainingRun } from '../training-analysis';
import { exampleRun } from '../logs/example';
import { careerSteps } from './turns';
import { placementLuck, statSupports, defaultPreference } from './placement-luck';

const training = readTrainingCatalog(fixture);
const { global, jp } = training;

function turn(turn: number, positions: number[][], bonds: number[], action = 'speed') {
  return {
    turn,
    action,
    evaluations: bonds.map((bond, i) => ({ chara_id: i + 1, bond })),
    facilities: positions.map((slots, facility) => ({
      facility,
      partners: slots.map((chara_id) => ({ chara_id }))
    }))
  };
}

function measure(ids: number[], turns: unknown[], preferred = 0) {
  const deck = ids.map((card_id) => ({ card_id, limit_break: 4 }));
  const report = analyzeTrainingRun(
    { ...exampleRun('a', global), deck, turn_log: { turns } },
    null,
    undefined,
    training
  );
  const cards = statSupports(report.deck, global);
  return placementLuck({ steps: careerSteps(report.turns), cards, preferred });
}

describe('specialty priority', () => {
  it('multiplies regular and unique priority at the recorded level', () => {
    const profile = placementProfile({ card_id: 30028, limit_break: 4, exp: 118185 }, global);
    if (!profile) throw new Error('Missing Kitasan Black');
    const odds = placementOdds(profile, 80);
    expect(profile.level).toBe(50);
    expect(profile.estimated).toBe(false);
    expect(odds?.on).toBeCloseTo(216 / 666);
    expect(odds?.off).toBeCloseTo(400 / 666);
    expect(odds?.absent).toBeCloseTo(50 / 666);
  });

  it('uses the game level curve and flags a limit break estimate', () => {
    const slot = { card_id: 30028, limit_break: 4 };
    const leveling = placementProfile({ ...slot, level: 47 }, global);
    const assumed = placementProfile({ ...slot, limit_break: 3 }, global);
    const beforeUnlock = placementProfile({ ...slot, exp: 0 }, global);

    expect(leveling?.priority).toBe(56);
    expect(assumed).toMatchObject({ level: 45, priority: 40, estimated: true });
    expect(beforeUnlock).toMatchObject({ level: 1, priority: 0, unique: null });
    if (!jp) throw new Error('Missing JP test data');
    expect(placementProfile({ ...slot, exp: 0 }, jp)?.unique?.priority).toBe(20);
  });

  it('activates a conditional specialty bonus only at the bond threshold', () => {
    const card = placementProfile({ card_id: 30128, limit_break: 4 }, global);
    if (!card) throw new Error('Missing bond-gated support');
    expect(placementOdds(card, undefined)).toBeNull();
    expect(placementOdds(card, 79)?.on).toBeCloseTo(135 / 585);
    expect(placementOdds(card, 80)?.on).toBeCloseTo(189 / 639);
  });

  it('keeps the recorded slot order, exp and limit break together', () => {
    const run = {
      ...exampleRun('a', global),
      deck: [30028, 30010],
      summary_metrics: {
        career_static: {
          chara_info: {
            support_card_array: [
              { position: 2, support_card_id: 30028, exp: 82935, limit_break_count: 3 },
              { position: 1, support_card_id: 30010, exp: 0, limit_break_count: 0 }
            ]
          }
        }
      }
    };
    const report = analyzeTrainingRun(run, null, undefined, training);
    const cards = statSupports(report.deck, global);
    expect(cards[0]).toMatchObject({ id: 30010, level: 1, position: 1 });
    expect(cards[1]).toMatchObject({ id: 30028, level: 45, position: 2, estimated: false });
  });
});

describe('placement luck', () => {
  it('separates cards from turns and qualified offers from choices', () => {
    const result = measure(
      [30028, 30021],
      [
        turn(1, [[1], [2], [], [], []], [79, 100]),
        turn(2, [[1], [], [], [], []], [80, 100], 'rest'),
        turn(3, [[], [1], [], [], []], [90, 100]),
        turn(4, [[], [], [], [], []], [90, 100])
      ]
    );
    const row = (metric: string) => result.rows.find((r) => r.metric === metric);

    expect(result.boards.get(2)).toMatchObject({ hits: 1, ready: 1, taken: 0, percentile: 84 });
    expect(result.boards.get(3)).toMatchObject({ hits: 0, percentile: 34 });
    expect(row('friendship')?.trials).toHaveLength(3);
    expect(row('friendship')?.hits).toHaveLength(1);
    expect(row('friendship')?.taken).toBe(0);
    expect(row('on')?.taken).toBe(1);
    expect(row('on')?.hits).toHaveLength(2);
    expect(row('off')?.hits).toHaveLength(1);
    expect(row('absent')?.hits).toHaveLength(1);
    expect(row('on')?.expected).toBeCloseTo((4 * 216) / 666);
  });

  it('combines multiple chances without double counting simultaneous friendship offers', () => {
    const result = measure(
      [30028, 30014, 30010],
      [
        turn(1, [[1, 2], [], [], [], [3]], [95, 98, 80]),
        turn(2, [[1], [], [], [2], [3]], [95, 98, 80], 'wit')
      ],
      4
    );
    const anyRoom = result.rows.find((r) => r.metric === 'friendship');
    const sameRoom = result.rows.find((r) => r.metric === 'stack');
    const preferred = result.rows.find((r) => r.metric === 'preferred');
    const second = measure([30014], [turn(1, [[1], [], [], [], []], [98])]);
    const secondChance = second.rows[0]?.expected ?? 0;

    expect(sameRoom?.hits).toHaveLength(1);
    expect(sameRoom?.expected).toBeCloseTo(((2 * 216) / 666) * secondChance);
    expect(anyRoom?.hits).toHaveLength(2);
    expect(preferred?.hits).toHaveLength(2);
    expect(preferred?.taken).toBe(1);
    const witChance = (preferred?.expected ?? 0) / 2;
    expect(anyRoom?.expected).toBeCloseTo(
      2 * (1 - (1 - 216 / 666) * (1 - secondChance) * (1 - witChance))
    );
  });

  it('splits ties for percentiles and includes ties for the tail probability', () => {
    const hit = measure([30028], [turn(1, [[1], [], [], [], []], [80])]).rows[0];
    const miss = measure([30028], [turn(1, [[], [], [], [], []], [80])]).rows[0];
    const p = 216 / 666;

    expect(hit?.percentile).toBeCloseTo(1 - p / 2);
    expect(hit?.tail).toBeCloseTo(p);
    expect(miss?.percentile).toBeCloseTo((1 - p) / 2);
    expect(miss?.tail).toBeCloseTo(1 - p);
  });

  it('excludes missing lists, incomplete facilities and ambiguous placements', () => {
    const unrecorded = turn(1, [[], [], [], [], []], [80]);
    const result = measure(
      [30028],
      [
        { ...unrecorded, facilities: unrecorded.facilities.map(({ facility }) => ({ facility })) },
        turn(2, [[1], []], [80]),
        turn(3, [[1], [1], [], [], []], [80]),
        turn(4, [[1], [], [], [], []], [])
      ]
    );
    expect(result.boards.size).toBe(0);
    expect(result.incomplete).toBe(3);
    expect(result.measured).toBe(1);
    expect(result.unknownBonds).toBe(1);
    expect(result.rows[0]?.trials).toHaveLength(0);
    expect(result.rows.find((row) => row.metric === 'on')?.hits).toHaveLength(1);
  });

  it('uses the most represented specialty and preserves slot numbers after a pal', () => {
    const cards = statSupports(
      [30021, 30010, 30028, 30014].map((card_id) => ({ card_id, limit_break: 4 })),
      global
    );
    expect(cards[0]?.position).toBe(2);
    expect(defaultPreference(cards)).toBe(0);
  });
});
