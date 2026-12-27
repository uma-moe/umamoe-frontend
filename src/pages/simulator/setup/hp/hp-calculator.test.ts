import { describe, expect, it } from 'vitest';
import { restoreHpCalculator } from './hp-calculator.svelte';

describe('HP calculator setups from a code or this browser', () => {
  it('keeps the skill counts and race format', () => {
    const setup = restoreHpCalculator({
      plan: {
        recovery: { gold: 1, white: 2 },
        simpleDebuffs: { gold: 1, white: 9 },
        debuffs: { 201221: 2, 200861: 9, 'fired-201161': 1, nonsense: 1 },
        detailedDebuffs: true
      },
      raceType: '14'
    });

    expect([setup.plan.recovery.gold, setup.plan.recovery.white]).toEqual([1, 2]);
    expect(setup.plan.simpleDebuffs).toEqual({ gold: 1, white: 6, unique: 0 });
    expect(setup.plan.debuffs).toEqual({ 201221: 2, 200861: 6, 'fired-201161': 1 });
    expect(setup.plan.detailedDebuffs).toBe(true);
    expect(setup.raceType).toBe('14');
  });

  it('reads debuff counts as debuffs in the race unless the setup says they hit her', () => {
    const hitHer = [{}, { debuffsHitHer: true }, { debuffsHitHer: 'yes' }].map(
      (plan) => restoreHpCalculator({ plan }).plan.debuffsHitHer
    );

    expect(hitHer).toEqual([false, true, false]);
  });

  it('restores a setup from before the simulated field without its race modes and last spurt', () => {
    const setup = restoreHpCalculator({
      plan: {
        debuffs: { gold: 2, white: 0, unique: 0 },
        positionFight: { on: true, seconds: 8.8 },
        downhill: true
      },
      raceType: '0',
      fullSpurt: 'true'
    });

    expect(setup.plan.simpleDebuffs).toEqual({ gold: 2, white: 0, unique: 0 });
    expect(setup.plan.debuffs).toEqual({});
    expect(setup.plan.detailedDebuffs).toBe(false);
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
