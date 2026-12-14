import { describe, expect, it } from 'vitest';
import { applyGrandMastersEv, preferredHintBond, scoreFacilityEv } from './training-ev';

const offer = {
  totalCompensatedGain: 50,
  skillPointGain: 6,
  usefulBondGain: 14,
  breakpoints: 0,
  rainbowCount: 1,
  hintCount: 0,
  energyDelta: -20,
  failRate: 0,
  turn: 15
};

describe('training offer EV', () => {
  it.each([
    { turn: 24, bond: 14.5, breakpoint: 6 },
    { turn: 25, bond: 9, breakpoint: 4 },
    { turn: 48, bond: 9, breakpoint: 4 },
    { turn: 49, bond: 3.5, breakpoint: 2 }
  ])(
    'weights bond progress and a new breakpoint separately on turn $turn',
    ({ turn, bond, breakpoint }) => {
      const result = scoreFacilityEv({ ...offer, turn, usefulBondGain: 10, breakpoints: 1 });

      expect(result.evBreakdown.bond).toBe(bond);
      expect(result.evBreakdown.breakpoints).toBe(breakpoint);
    }
  );

  it('uses the progress and breakpoint from the same hint regardless of partner order', () => {
    const progress = { total: 5, useful: 5, breakpoints: 0 };
    const unlock = { total: 5, useful: 1, breakpoints: 1 };

    expect(preferredHintBond(progress, unlock, 15)).toEqual(unlock);
    expect(preferredHintBond(unlock, progress, 15)).toEqual(unlock);
  });

  it('subtracts the expected loss and failure penalty and floors the score at zero', () => {
    const safe = scoreFacilityEv(offer);
    const risky = scoreFacilityEv({ ...offer, failRate: 35 });
    const certainFailure = scoreFacilityEv({ ...offer, failRate: 100 });

    expect(safe.evScore).toBeCloseTo(78.6);
    expect(risky.evBreakdown.risk).toBeCloseTo(-46.76);
    expect(risky.evScore).toBeCloseTo(31.84);
    expect(certainFailure.evScore).toBe(0);
    expect(certainFailure.evBreakdown.floor).toBeCloseTo(55);
  });

  it('accounts for the floor when a Wisdom penalty exceeds the training value', () => {
    const result = scoreFacilityEv({ ...offer, failRate: 50 });

    applyGrandMastersEv(result, {
      evDelta: -13,
      evParts: { blueBurst: 0, doubleShard: 0, wisdomTarget: -13, ancestors: 0 }
    });

    expect(result.evBreakdown.wisdomTarget).toBe(-13);
    expect(result.evBreakdown.floor).toBeCloseTo(1.2);
    expect(result.evScore).toBe(0);
  });
});
