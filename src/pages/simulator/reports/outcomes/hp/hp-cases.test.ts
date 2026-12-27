import { describe, expect, it } from 'vitest';
import type { StaminaDistribution, StaminaResult } from '../../../simulator-repository';
import { debufferCases, leadCases } from './hp-cases';

const runner = { stamina: 900, style: 'Nige', motivation: 3, distance: 2500 };

/** A race for every count: with none she needs 2,640 max HP and has 180 to spare, with any 3,020 and is 200 short. */
function raced(rivals: number[], kind: 'lead_rivals' | 'debuffers'): StaminaResult {
  const distribution: Partial<StaminaDistribution> = {
    full_spurt_margin_hp: rivals.map((count) => (count ? -200 : 180)),
    needed_max_hp: rivals.map((count) => (count ? 3020 : 2640)),
    [kind]: rivals
  };

  return { max_hp: 2820, distribution } as StaminaResult;
}

const races = (...counts: number[]) =>
  counts.flatMap((amount, rivals) => Array.from({ length: amount }, () => rivals));

describe('HP odds by who else races', () => {
  it('tells the races with a rival for the lead from those without', () => {
    // One and two such rivals are one case.
    expect(leadCases(raced(races(60, 25, 15), 'lead_rivals'), runner)).toEqual([
      { rivals: 0, races: 0.6, enough: 1, stamina: 185 },
      { rivals: 1, races: 0.4, enough: 0, stamina: 685 }
    ]);
  });

  it('lists every number of debuffers that came up often enough', () => {
    const cases = debufferCases(raced(races(40, 30, 21, 9), 'debuffers'), runner);

    expect(cases.map(({ rivals, enough }) => [rivals, enough])).toEqual([
      [0, 1],
      [1, 0]
    ]);
  });

  it('can leave out the races with a rival for the lead', () => {
    const result = raced(races(60, 60), 'debuffers');
    result.distribution!.lead_rivals = Array.from({ length: 120 }, (_, race) => race % 2);

    const cases = debufferCases(result, runner, true);

    expect(cases.map(({ rivals, races }) => [rivals, races])).toEqual([
      [0, 0.5],
      [1, 0.5]
    ]);
    result.distribution!.lead_rivals = result.distribution!.debuffers;
    expect(debufferCases(result, runner, true)).toEqual([]);
  });

  it('says nothing when all races are alike or the simulator did not count', () => {
    expect(leadCases(raced(races(90, 10), 'lead_rivals'), runner)).toEqual([]);
    expect(leadCases(raced(races(50, 50), 'debuffers'), runner)).toEqual([]);
    expect(debufferCases(raced(races(50, 50), 'lead_rivals'), runner)).toEqual([]);
  });
});
