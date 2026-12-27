import { describe, expect, it } from 'vitest';
import type { StaminaDistribution, StaminaResult } from '../../../simulator-repository';
import { leadCases } from './hp-lead';

const runner = { stamina: 900, style: 'Nige', motivation: 3, distance: 2500 };

/** 100 races: a rival for the lead in `contested` of them, in which she needs 3,020 max HP instead of 2,640. */
function raced(contested: number, leadRivals = true): StaminaResult {
  const rivals = Array.from({ length: 100 }, (_, race) => (race < contested ? 1 + (race % 2) : 0));
  const distribution: Partial<StaminaDistribution> = {
    full_spurt_margin_hp: rivals.map((count) => (count ? -200 : 180)),
    needed_max_hp: rivals.map((count) => (count ? 3020 : 2640)),
    ...(leadRivals ? { lead_rivals: rivals } : {})
  };

  return { max_hp: 2820, distribution } as StaminaResult;
}

describe('HP odds by rivals for the lead', () => {
  it('tells the races with a rival of her front style from those without', () => {
    expect(leadCases(raced(40), runner)).toEqual([
      { contested: false, races: 0.6, enough: 1, stamina: 185 },
      { contested: true, races: 0.4, enough: 0, stamina: 685 }
    ]);
  });

  it('says nothing about a kind of race that hardly came up', () => {
    expect(leadCases(raced(29), runner)).toEqual([]);
    expect(leadCases(raced(71), runner)).toEqual([]);
  });

  it('says nothing about styles that never fight for the lead', () => {
    expect(leadCases(raced(40, false), runner)).toEqual([]);
  });
});
