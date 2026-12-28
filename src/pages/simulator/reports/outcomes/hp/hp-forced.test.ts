import { describe, expect, it } from 'vitest';
import type { StaminaResult } from '../../../simulator-repository';
import { decidingMode, forcedLabel, forcedList, isForceable, nextForced } from './hp-forced';

describe('forcing a mode', () => {
  it('goes from up to the race to never, to always and back', () => {
    const never = nextForced({ rushed: true }, 'spot_struggle');
    const always = nextForced(never, 'spot_struggle');
    const free = nextForced(always, 'spot_struggle');

    expect([never, always, free]).toEqual([
      { rushed: true, spot_struggle: false },
      { rushed: true, spot_struggle: true },
      { rushed: true }
    ]);
  });

  it('lists what is forced by name', () => {
    const labels = forcedList({ rushed: true, spot_struggle: false }).map(({ mode, happens }) =>
      forcedLabel(mode, happens)
    );

    expect(labels).toEqual(['Without position fight', 'Always rushed']);
    expect(isForceable('duel')).toBe(false);
  });
});

describe('the mode that decides her race', () => {
  /** 100 races: she spurts fully in all but those with a fight, and in some she is rushed. */
  const result = (fights: number, rushed: number) =>
    ({
      distribution: {
        full_spurt_margin_hp: Array.from({ length: 100 }, (_, race) => (race < fights ? -50 : 50)),
        spot_struggle: Array.from({ length: 100 }, (_, race) => race < fights),
        rushed: Array.from({ length: 100 }, (_, race) => race >= 100 - rushed)
      }
    }) as unknown as StaminaResult;

  it('tells her full spurts without and with it', () => {
    expect(decidingMode(result(40, 0))).toBe('100% without position fight, 0% with');
  });

  it('says nothing about small differences or too few races', () => {
    expect(decidingMode(result(20, 0))).toBe('');
    expect(decidingMode(result(0, 40))).toBe('');
    expect(decidingMode(undefined)).toBe('');
  });
});
