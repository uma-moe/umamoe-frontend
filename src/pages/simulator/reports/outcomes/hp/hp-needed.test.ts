import { describe, expect, it } from 'vitest';
import type { StaminaDistribution, StaminaResult } from '../../../simulator-repository';
import {
  fullSpurtSpeeds,
  hpBill,
  hpPhaseBudget,
  hpRaces,
  hpSpread,
  hpVerdict,
  quantile
} from './hp-needed';
import { enoughHpShare, hpOptions, staminaForRate } from './hp-targets';

const runner = { stamina: 900, style: 'Nige', motivation: 3 };

const single: StaminaResult = {
  model: 'fixture',
  course_id: 10506,
  seed: 1,
  survived: true,
  full_spurt: true,
  max_hp: 2000,
  remaining_hp: 150,
  hp_deficit: 0,
  minimum_hp: 150,
  consumed_hp: 2050,
  recovered_hp: 300,
  debuff_hp_loss: 100,
  wasted_recovery_hp: 0,
  effects_applied: 3,
  exhausted_at: null,
  finish_time_seconds: 150,
  last_spurt_start_distance_m: 1668,
  last_spurt_decision: 1,
  spurt_calculation_times: [97],
  spurt_calculation_distances: [1668],
  check_hp: [900],
  full_spurt_need_hp: [760],
  spurt_calculation_results: [1]
};

/** Ten races: spare HP at the decision from -90 to +180, one ran out, two rushed; race 5 is the median. */
function sampled(): StaminaResult {
  const spare = [-90, -30, 0, 30, 60, 90, 120, 150, 180, 140];
  const n = spare.length;
  const distribution: StaminaDistribution = {
    seeds: spare.map((_, index) => 1 + index),
    check_hp: spare.map((value) => 760 + value),
    full_spurt_need_hp: spare.map(() => 760),
    check_distance_m: spare.map(() => 1668),
    first_spurt_result: spare.map((value) => (value >= 0 ? 1 : 8)),
    last_spurt_decision: spare.map((value) => (value >= 0 ? 1 : value > -50 ? 2 : 8)),
    remaining_hp: spare.map((value, index) => (index === 0 ? 0 : 20 + value)),
    hp_deficit: spare.map((_, index) => (index === 0 ? 40 : 0)),
    exhausted_distance_m: spare.map((_, index) => (index === 0 ? 2460 : null)),
    finish_time_seconds: spare.map((_, index) => 150 + index / 10),
    recovered_hp: spare.map(() => 300),
    debuff_hp_loss: spare.map(() => 100),
    wasted_recovery_hp: spare.map(() => 25),
    consumed_before_check_hp: spare.map(() => 1300),
    recovered_before_check_hp: spare.map(() => 200),
    debuff_before_check_hp: spare.map(() => 100),
    effect_rate_before_check: spare.map(() => 0.05),
    effect_rate: spare.map(() => 0.1),
    full_spurt_margin_hp: spare,
    needed_max_hp: spare.map((value) => 2000 - value),
    hp_loss_seconds: spare.map((value) => Math.max(0, -value) / 300),
    rushed: spare.map((_, index) => index === 2 || index === 7),
    hp_band: { distance_m: [0, 2500], p10: [2000, 0], p50: [2000, 100], p90: [2000, 190] },
    median: 5
  };

  expect(distribution.seeds).toHaveLength(n);
  return { ...single, check_hp: [850], remaining_hp: 110, wasted_recovery_hp: 25, distribution };
}

describe('HP races', () => {
  it('reads each sampled race, and a single race from the result itself', () => {
    const races = hpRaces(sampled());
    expect(races).toHaveLength(10);
    expect(races[0]).toMatchObject({
      check: 670,
      need: 760,
      finish: -40,
      exhaustedAt: 2460,
      rushed: false
    });

    expect(races[2]).toMatchObject({ finish: 20, rushed: true });
    expect(hpRaces(single)).toEqual([
      {
        check: 900,
        need: 760,
        at: 1668,
        finish: 150,
        exhaustedAt: undefined,
        time: 150,
        rushed: false
      }
    ]);
  });

  it('interpolates quantiles between neighbours', () => {
    expect(quantile([0, 10, 20, 30, 40], 0.1)).toBe(4);
    expect(quantile([0, 10, 20, 30, 40], 0.5)).toBe(20);
    expect(quantile([], 0.5)).toBeUndefined();
  });
});

describe('HP spread and verdict', () => {
  it('sorts races by whether she had the HP and what being short cost', () => {
    // Short by 90 and 30 HP: 0.3 s and 0.1 s at 23 m/s are 2.8 and 0.9 lengths.
    const spread = hpSpread(sampled(), runner);

    expect(spread).toMatchObject({ races: 10, enough: 8, close: 1, short: 1, out: 1, rushed: 2 });
    expect(spread.lengthsLost!.p50).toBeCloseTo(1.84);
    expect(spread.finish.p10).toBeCloseTo(-13);
    expect(spread.time).toBeCloseTo(150.45);
  });

  it('measures lengths at her own spurt speed when her stats are known', () => {
    const known = { ...runner, speed: 1200, guts: 650, distance: 2500 };
    const { fullSpurtSpeed } = fullSpurtSpeeds(known);

    const spread = hpSpread(sampled(), known);

    expect(spread.fullSpurtSpeed).toBe(fullSpurtSpeed);
    expect(spread.lengthsLost!.p50).toBeCloseTo((0.2 * fullSpurtSpeed) / 2.5);
  });

  it('answers with the share of races and what being short costs', () => {
    const spread = hpSpread(sampled(), runner);

    expect(hpVerdict(spread)).toEqual({
      tone: 'good',
      title: 'Enough HP in 80% of races',
      detail: 'Loses 1.8 lengths when short'
    });
    expect(hpVerdict({ ...spread, enough: 10, lengthsLost: undefined }).detail).toBe('Never short');
    expect(hpVerdict({ ...spread, enough: 5 }).tone).toBe('warn');
    expect(hpVerdict({ ...spread, enough: 4 }).tone).toBe('bad');
  });
});

describe('stamina and options', () => {
  it('reads the stamina a share of races needs from their own HP paths', () => {
    // 2,500 m and 0.76 HP a point for a Front Runner: 2,640 and 3,020 max HP take 185 and 685 stamina.
    const result = sampled();
    result.distribution!.needed_max_hp = [
      2640,
      2640,
      2640,
      2640,
      2640,
      3020,
      3020,
      3020,
      3020,
      null
    ];

    expect(staminaForRate(result, runner, 0.5)).toBe(185);
    expect(staminaForRate(result, runner, 0.9)).toBe(685);
    expect(staminaForRate(result, runner, 0.95)).toBeUndefined();
  });

  it('has no answer when it would take more stamina than counts', () => {
    // 2,000 points after halving and mood is the most a race counts: 4,020 max HP here.
    const result = sampled();
    result.distribution!.needed_max_hp = result.distribution!.seeds.map(() => 4021);

    expect(staminaForRate(result, runner, 0.5)).toBeUndefined();

    result.distribution!.needed_max_hp = result.distribution!.seeds.map(() => 4020);

    expect(staminaForRate(result, runner, 0.5)).toBe(2800);
  });

  it('tells how far more recovery or stamina would get her', () => {
    // 900 stamina gives 3,184 max HP; 100 more give 76, and a white recovery gives 30 at the check.
    const result = sampled();
    result.max_hp = 2000;
    result.distribution!.needed_max_hp = [3300, 3250, ...Array.from({ length: 8 }, () => 3000)];

    expect(enoughHpShare(result.distribution!)).toBe(0.8);
    expect(hpOptions(result, runner)).toEqual([
      { label: '1 more white recovery', share: 0.9 },
      { label: '1 more gold recovery', share: 1 },
      { label: '+100 stamina', share: 0.9 },
      { label: '+200 stamina', share: 1 },
      { label: '+400 stamina', share: 1 }
    ]);
    expect(hpOptions(single, runner)).toEqual([]);
  });
});

describe('HP bill', () => {
  it('adds up the median race to the spurt check, then to the finish, and preserves overheal', () => {
    const bill = hpBill(sampled());
    expect(bill.before).toEqual([
      { label: 'Max HP', hp: 2000, start: true },
      { label: 'Running', hp: -1250 },
      { label: 'Recovery', hp: 200 },
      { label: 'HP debuffs', hp: -100 },
      { label: 'At spurt check', hp: 850, total: true }
    ]);

    expect(bill.after).toEqual([
      { label: 'At spurt check', hp: 850, start: true },
      { label: 'Running', hp: -840 },
      { label: 'Recovery', hp: 100 },
      { label: 'Finish HP', hp: 110, total: true }
    ]);

    expect(bill.decision).toEqual({ at: 1668, need: 760 });
    expect(bill.wastedRecoveryHp).toBe(25);
  });

  it('is one part when the result has no split at the decision', () => {
    const bill = hpBill(single);
    expect(bill.after).toEqual([]);
    expect(bill.before.at(-1)).toEqual({ label: 'Finish HP', hp: 150, total: true });
    expect(bill.before[1]).toEqual({ label: 'Running', hp: -2050 });
    expect(bill.wastedRecoveryHp).toBe(0);
  });

  it('splits HP usage into four race phases reconciled against exact running totals', () => {
    const budget = hpPhaseBudget(sampled(), 2500);
    expect(budget.maxHp).toBe(2000);
    expect(budget.recovered).toBe(300);
    expect(budget.debuffs).toBe(100);
    expect(budget.left).toBe(110);
    expect(budget.short).toBe(0);
    expect(budget.phases).toHaveLength(4);
    expect(budget.phases[0]!.value + budget.phases[1]!.value).toBeCloseTo(1250);
    expect(budget.phases[2]!.value + budget.phases[3]!.value).toBeCloseTo(840);
  });
});
