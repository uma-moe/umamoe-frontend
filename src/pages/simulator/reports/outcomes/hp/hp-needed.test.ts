import { describe, expect, it } from 'vitest';
import type { StaminaDistribution, StaminaResult } from '../../../simulator-repository';
import {
  estimatedSpurtSpeed,
  exhaustionLengthLoss,
  formatRecoveriesNeeded,
  fullSpurtSpeeds,
  hpBill,
  hpPhaseBudget,
  hpRaces,
  hpSpread,
  hpVerdict,
  quantile
} from './hp-needed';
import { hpTargets, staminaForRate } from './hp-targets';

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
      decision: 8,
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
        first: 1,
        decision: 1,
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

describe('HP spread, verdict, and targets', () => {
  it('counts how she spurted and how her HP held across the races', () => {
    const spread = hpSpread(sampled(), runner);
    expect(spread).toMatchObject({ races: 10, full: 8, reduced: 1, none: 1, out: 1, rushed: 2 });
    expect(spread.finish.p10).toBeCloseTo(-13);
    expect(spread.time).toBeCloseTo(150.45);
  });

  it('counts a full spurt that only came with recovery after the check as a later one', () => {
    const result = sampled();
    result.distribution!.first_spurt_result[9] = 2;

    expect(hpSpread(result, runner)).toMatchObject({ full: 7, reduced: 2, none: 1 });
  });

  it('answers concisely with full spurt and survival percentages', () => {
    const spread = hpSpread(sampled(), runner);
    expect(hpVerdict(spread)).toEqual({
      tone: 'warn',
      title: 'Full spurt 80%',
      detail: 'Survival 90%'
    });

    expect(hpVerdict({ ...spread, full: 10, reduced: 0, none: 0, out: 0 })).toEqual({
      tone: 'good',
      title: 'Full spurt 100%',
      detail: 'Survival 100%'
    });

    expect(hpVerdict({ ...spread, full: 0, reduced: 3, none: 7 })).toEqual({
      tone: 'bad',
      title: 'Full spurt 0%',
      detail: 'Survival 90%'
    });

    expect(hpVerdict({ ...spread, full: 3 }).tone).toBe('bad');
  });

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

  it('says so when it would take more stamina than counts', () => {
    // 2,000 points after halving and mood is the most a race counts: 4,020 max HP here.
    const result = sampled();
    result.distribution!.needed_max_hp = result.distribution!.seeds.map(() => 4021);

    expect(staminaForRate(result, runner, 0.5)).toBeUndefined();

    result.distribution!.needed_max_hp = result.distribution!.seeds.map(() => 4020);

    expect(staminaForRate(result, runner, 0.5)).toBe(2800);
  });

  it('lists what the shares of races she does not reach yet would take', () => {
    const targets = hpTargets(sampled(), runner);

    expect(targets?.passRate).toBe(0.8);
    expect(targets?.targets.map((target) => [target.rate, target.extraHp])).toEqual([
      [0.9, 30],
      [0.95, 90],
      [0.99, 90]
    ]);
    expect(targets?.targets[0]?.recoveries).toBe('1 white');
    expect(hpTargets(single, runner)).toBeUndefined();
  });

  it('turns HP short into gold and white recovery combinations', () => {
    expect(formatRecoveriesNeeded(0, 2400)).toBeUndefined();
    expect(formatRecoveriesNeeded(27, 2400)).toBe('1 white');
    expect(formatRecoveriesNeeded(53, 2400)).toBe('2 whites');
    expect(formatRecoveriesNeeded(100, 2400)).toBe('1 gold');
    expect(formatRecoveriesNeeded(160, 2400)).toBe('1 gold + 1 white');
    expect(formatRecoveriesNeeded(230, 2400)).toBe('2 golds');
  });

  it('estimates spurt speed scaling and milestone target spurt speeds', () => {
    const speeds = fullSpurtSpeeds({
      distance: 2000,
      speed: 1200,
      guts: 650,
      style: 'Senko',
      motivation: 5,
      distanceAptitude: 'A'
    });
    expect(speeds.baseSpeed).toBe(20);
    expect(speeds.lateSpeed).toBeLessThan(speeds.fullSpurtSpeed);
    expect(speeds.fullSpurtSpeed).toBeGreaterThan(23);
    expect(speeds.minSpeed).toBeLessThan(18);

    const full = estimatedSpurtSpeed({
      checkHp: 1200,
      needHp: 1200,
      baseSpeed: speeds.baseSpeed,
      lateSpeed: speeds.lateSpeed,
      fullSpurtSpeed: speeds.fullSpurtSpeed
    });
    const reduced = estimatedSpurtSpeed({
      checkHp: 1120,
      needHp: 1200,
      baseSpeed: speeds.baseSpeed,
      lateSpeed: speeds.lateSpeed,
      fullSpurtSpeed: speeds.fullSpurtSpeed
    });
    expect(full).toBe(speeds.fullSpurtSpeed);
    expect(reduced).toBeGreaterThan(speeds.lateSpeed);
    expect(reduced).toBeLessThan(speeds.fullSpurtSpeed);

    const targets = hpTargets(sampled(), {
      ...runner,
      speed: 1200,
      guts: 650,
      distance: 2500
    })?.targets;
    expect(targets?.at(-1)?.recoveries).toBe('1 gold');
    expect(targets?.at(-1)?.spurtSpeed).toBeCloseTo(
      fullSpurtSpeeds({
        distance: 2500,
        speed: 1200,
        guts: 650,
        style: runner.style,
        motivation: runner.motivation
      }).fullSpurtSpeed
    );

    // Dying 1 m before finish loses virtually nothing; dying 150 m early loses multiple lengths.
    const nearFinish = exhaustionLengthLoss({
      remainingDistanceM: 1,
      spurtSpeedMps: speeds.fullSpurtSpeed,
      minSpeedMps: speeds.minSpeed
    });
    const earlyDeath = exhaustionLengthLoss({
      remainingDistanceM: 150,
      spurtSpeedMps: speeds.fullSpurtSpeed,
      minSpeedMps: speeds.minSpeed
    });

    expect(nearFinish.lengthsLost).toBeLessThan(0.01);
    expect(earlyDeath.lengthsLost).toBeGreaterThan(3);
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
