import { describe, expect, it } from 'vitest';
import type { StaminaResult } from '../../../simulator-repository';
import { decidingMode, howOften, withForced } from './hp-forced';

describe('forcing a mode', () => {
  it('sets one mode and leaves the other alone', () => {
    const never = withForced({ rushed: true }, 'spot_struggle', 'never');
    const random = withForced(never, 'rushed', 'random');

    expect(never).toEqual({ rushed: true, spot_struggle: false });
    expect(random).toEqual({ spot_struggle: false });
    expect(howOften(never, 'rushed')).toBe('always');
    expect(howOften(never, 'spot_struggle')).toBe('never');
    expect(howOften(random, 'rushed')).toBe('random');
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
