import { describe, expect, it } from 'vitest';
import { restoreHpCalculator } from './hp-calculator.svelte';

describe('HP calculator setups from a code or this browser', () => {
  it('fills missing or invalid modes from the defaults without changing a saved duration', () => {
    const setup = restoreHpCalculator({
      plan: { positionFight: { seconds: 4.5 }, rushed: { on: 'no' }, downhill: null }
    });

    expect(setup.plan.positionFight).toEqual({ on: true, seconds: 4.5 });
    expect(setup.plan.rushed.on).toBe(true);
    expect(setup.plan.paceDown.on).toBe(false);
    expect(setup.plan.duel.on).toBe(true);
    expect(setup.plan.downhill).toBe(true);
  });

  it('honours explicit mode settings even when they differ from the defaults', () => {
    const setup = restoreHpCalculator({
      plan: {
        positionFight: { on: false, seconds: 3.2 },
        rushed: { on: false },
        paceDown: { on: true },
        duel: { on: false },
        downhill: false
      }
    });

    expect(setup.plan.positionFight).toEqual({ on: false, seconds: 3.2 });
    expect(setup.plan.rushed.on).toBe(false);
    expect(setup.plan.paceDown.on).toBe(true);
    expect(setup.plan.duel.on).toBe(false);
    expect(setup.plan.downhill).toBe(false);
  });

  it('keeps the HP plan and its race options', () => {
    const saved = {
      plan: {
        recovery: { gold: 1, white: 2 },
        positionFight: { on: true, seconds: 8.8 },
        downhill: true
      },
      raceType: '14',
      fullSpurt: 'true'
    };

    const setup = restoreHpCalculator(saved);

    expect([setup.plan.recovery.gold, setup.plan.recovery.white]).toEqual([1, 2]);
    expect(setup.plan.positionFight).toEqual({ on: true, seconds: 8.8 });
    expect(setup.plan.downhill).toBe(true);
    expect([setup.raceType, setup.fullSpurt]).toEqual(['14', 'true']);
  });

  it('starts from the defaults for options it can’t read', () => {
    const setup = restoreHpCalculator({ fullSpurt: 'maybe', raceType: 5 });

    expect([setup.raceType, setup.fullSpurt]).toEqual(['0', 'false']);
  });

  it('reads retired race formats as the format that simulates the same race', () => {
    const restored = ['5', '7', '8', '99'].map(
      (raceType) => restoreHpCalculator({ raceType }).raceType
    );

    expect(restored).toEqual(['0', '6', '0', '0']);
  });
});
