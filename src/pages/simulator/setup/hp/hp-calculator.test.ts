import { describe, expect, it } from 'vitest';
import { restoreHpCalculator } from './hp-calculator.svelte';

describe('HP calculator setups from a code or this browser', () => {
  it('keeps the skill counts and race format', () => {
    const setup = restoreHpCalculator({
      plan: {
        recovery: { gold: 1, white: 2 },
        debuffs: { 201221: 2, 200861: 9, 'fired-201161': 1, nonsense: 1 }
      },
      raceType: '14'
    });

    expect([setup.plan.recovery.gold, setup.plan.recovery.white]).toEqual([1, 2]);
    expect(setup.plan.debuffs).toEqual({ 201221: 2, 200861: 6, 'fired-201161': 1 });
    expect(setup.raceType).toBe('14');
  });

  it('lets rivals bring the usual debuffs unless the setup counts its own', () => {
    const modes = [
      {},
      { debuffs: { 201221: 0 } },
      { debuffs: { 201221: 2 } },
      { debuffs: { 201221: 2 }, debuffMode: 'usual' },
      { debuffs: {}, debuffMode: 'hit' },
      { debuffs: {}, debuffMode: 'other' }
    ].map((plan) => restoreHpCalculator({ plan }).plan.debuffMode);

    expect(modes).toEqual(['usual', 'usual', 'room', 'usual', 'hit', 'usual']);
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

    // Debuffs counted by tier become that tier's skill for every distance; the race uses the one that works there.
    expect(setup.plan.debuffs).toEqual({ 201021: 2, 201161: 2, 201221: 2 });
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
