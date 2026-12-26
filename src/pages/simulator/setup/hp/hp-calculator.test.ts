import { describe, expect, it } from 'vitest';
import { restoreHpCalculator } from './hp-calculator.svelte';

describe('HP calculator setups from a code or this browser', () => {
  it('keeps the skill counts and race format', () => {
    const setup = restoreHpCalculator({
      plan: { recovery: { gold: 1, white: 2 }, lateDebuffs: { gold: 1 } },
      raceType: '14'
    });

    expect([setup.plan.recovery.gold, setup.plan.recovery.white]).toEqual([1, 2]);
    expect(setup.plan.lateDebuffs).toEqual({ gold: 1, white: 0, unique: 0 });
    expect(setup.raceType).toBe('14');
  });

  it('restores a setup from before the simulated field without its race modes and last spurt', () => {
    const setup = restoreHpCalculator({
      plan: {
        debuffs: { gold: 2 },
        positionFight: { on: true, seconds: 8.8 },
        downhill: true
      },
      raceType: '0',
      fullSpurt: 'true'
    });

    expect(setup.plan.debuffs).toEqual({ gold: 2, white: 0, unique: 0 });
    expect(setup.plan.lateDebuffs).toEqual({ gold: 0, white: 0, unique: 0 });
    expect(setup.plan).not.toHaveProperty('positionFight');
    expect(setup).not.toHaveProperty('fullSpurt');
  });

  it('starts from the defaults for options it can’t read', () => {
    expect(restoreHpCalculator({ raceType: 5 }).raceType).toBe('0');
  });

  it('reads retired race formats as the format that simulates the same race', () => {
    const restored = ['5', '7', '8', '99'].map(
      (raceType) => restoreHpCalculator({ raceType }).raceType
    );

    expect(restored).toEqual(['0', '6', '0', '0']);
  });
});
