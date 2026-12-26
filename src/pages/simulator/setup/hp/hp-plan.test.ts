import { describe, expect, it } from 'vitest';
import { createHpPlan, planEvents, planStats, uniqueRecovery } from './hp-plan';
import { NO_DEBUFFS, type CourseDebuffs } from './hp-debuffs';
import {
  effectiveStamina,
  hpPerStamina,
  neededStamina
} from '../../reports/outcomes/stamina-report';

const course = {
  distance: 2400,
  straights: [
    { start: 0, end: 600 },
    { start: 900, end: 1500 },
    { start: 1950, end: 2400 }
  ]
};

const debuffs: CourseDebuffs = {
  mid: {
    gold: { name: 'Stamina Siphon', percent: 1 },
    white: { name: 'Stamina Eater', percent: 0.5 }
  },
  late: { gold: { name: 'All-Seeing Eyes', percent: 3 } }
};

describe('HP calculator plan', () => {
  it('needs less stamina when HP is spare at the spurt check and more when it is short', () => {
    const perPoint = hpPerStamina('Nige', 3),
      stamina = effectiveStamina(544);

    expect(perPoint).toBeCloseTo(0.76);
    expect(neededStamina({ check: 912, need: 771, finalHp: 146 }, stamina, perPoint)).toBeCloseTo(
      544 - 141 / 0.76,
      0
    );

    expect(
      neededStamina({ check: 520, need: 771, finalHp: 0, deficit: 212 }, stamina, perPoint)! > 544
    ).toBe(true);

    expect(neededStamina({ check: 912, need: 771 }, stamina, 0)).toBeUndefined();
  });

  it('lets recovery land anywhere in mid race, before the spurt decision', () => {
    const plan = createHpPlan();
    Object.assign(plan.recovery, {
      gold: 2,
      white: 1,
      unique: 1,
      uniquePercent: 5.5,
      uniqueLevel: 3
    });

    const { effects, markers } = planEvents(plan, course, NO_DEBUFFS);

    expect(effects).toEqual([
      { count: 2, hpPercent: 5.5, startDistanceM: 400, endDistanceM: 1600 },
      { count: 1, hpPercent: 1.5, startDistanceM: 400, endDistanceM: 1600 },
      { count: 1, hpPercent: 5.72, startDistanceM: 400, endDistanceM: 1600 }
    ]);
    expect(markers).toEqual([
      {
        kind: 'recovery',
        at: 400,
        length: 1200,
        label: 'Recovery (2 gold, 1 white, 1 unique) in mid race'
      }
    ]);
    expect(uniqueRecovery(plan)).toBe(5.72);
  });

  it('takes what HP debuffs take on this course, late ones after the spurt decision', () => {
    const plan = createHpPlan();
    plan.debuffs = { gold: 3, white: 4, unique: 0 };
    plan.lateDebuffs = { gold: 1, white: 0, unique: 0 };

    const { effects, markers } = planEvents(plan, course, debuffs);

    expect(effects).toEqual([
      { count: 3, hpPercent: -1, startDistanceM: 400, endDistanceM: 1600 },
      { count: 4, hpPercent: -0.5, startDistanceM: 400, endDistanceM: 1600 },
      { count: 1, hpPercent: -3, startDistanceM: 1600, endDistanceM: 2000 }
    ]);
    expect(markers.map((marker) => marker.label)).toEqual([
      'HP debuffs (3 gold, 4 white) in mid race',
      'Late HP debuffs (1 gold) after the spurt check'
    ]);
  });

  it('leaves out debuffs no skill gives on this course', () => {
    const plan = createHpPlan();
    plan.debuffs = { gold: 0, white: 0, unique: 2 };

    const { effects, markers } = planEvents(plan, course, debuffs);

    expect(effects).toEqual([]);
    expect(markers).toEqual([]);
  });

  it('fires speed skills in the spurt, the unique on the final straight and acceleration as it starts', () => {
    const plan = createHpPlan();
    plan.speed = { gold: 0, white: 2, unique: 1 };
    plan.accel = { gold: 1, white: 0, unique: 0 };

    const { extraSkills, markers } = planEvents(plan, course, NO_DEBUFFS);

    expect(extraSkills).toEqual([
      { count: 1, stretch: 'spurt_start', baseDurationSeconds: 3, accelerationAddMps2: 0.4 },
      { count: 2, stretch: 'spurt', baseDurationSeconds: 2.4, targetSpeedAddMps: 0.15 },
      { count: 1, stretch: 'final_straight', baseDurationSeconds: 5, targetSpeedAddMps: 0.35 }
    ]);
    expect(markers).toEqual([
      { kind: 'speed', at: 1600, length: 800, label: 'Speed (2 white, 1 unique) in the spurt' },
      {
        kind: 'accel',
        at: 1600,
        length: 400,
        label: 'Acceleration (1 gold) as the spurt starts'
      }
    ]);
  });

  it('adds green skills to the stats', () => {
    const plan = createHpPlan();
    plan.green.stamina = { gold: 1, white: 2 };

    expect(
      planStats({ speed: 1200, stamina: 900, power: 1000, guts: 600, wisdom: 800 }, plan).stamina
    ).toBe(1040);

    // Above 1,200 raw points count half, and the bonus comes on top of that.
    expect(
      planStats({ speed: 1200, stamina: 1400, power: 1000, guts: 600, wisdom: 800 }, plan).stamina
    ).toBe(1680);
  });
});
