import { describe, expect, it } from 'vitest';
import { veteranFactorTotals } from '@/lib/profile/veterans/profile-veterans';
import { VeteranAffinityEngine } from '@/lib/veterans/affinity/affinity-engine';
import type { ProfileVeteran, SuccessionChara } from '@/pages/profile/profile-repository';
import { trainingAffinity } from './ranked-uma-affinity';

const characterIds = [1001, 1002, 1003, 1004, 1005, 1006, 1007];
const size = characterIds.length;
const engine = new VeteranAffinityEngine({
  chars: characterIds,
  aff2: Array(size ** 2).fill(10),
  aff3: Array(size ** 3).fill(4)
});
const g1Groups = new Map([
  [1, 1],
  [2, 2],
  [3, 1]
]);

function ancestor(position_id: number, card_id: number, saddles: number[], factor_id: number) {
  return {
    position_id,
    card_id,
    win_saddle_id_array: saddles,
    factor_info_array: [{ factor_id }]
  } as SuccessionChara;
}

const parents = [ancestor(10, 100201, [1, 2], 103), ancestor(20, 100301, [3], 102)];
const grandparents = [
  ancestor(11, 100401, [1], 101),
  ancestor(12, 100501, [], 203),
  ancestor(21, 100601, [2], 101),
  ancestor(22, 100701, [1], 303)
];

function uma(ancestors: SuccessionChara[]) {
  return {
    card_id: 100101,
    factor_info_array: [{ factor_id: 103 }],
    succession_chara_array: ancestors
  } as ProfileVeteran;
}

describe('trainingAffinity', () => {
  it('adds up all ancestors and the G1 wins they share', () => {
    const affinity = trainingAffinity(uma([...parents, ...grandparents]), engine, g1Groups);

    // Three pairs of 10 and four grandparent triples of 4.
    expect(affinity?.relationTotal).toBe(46);
    // P1 with P2, P1 with her first and P2 with her second parent, 3 points each.
    expect(affinity?.race.total).toBe(9);
    expect(affinity?.total).toBe(55);
  });

  it('stays unknown without grandparents', () => {
    expect(trainingAffinity(uma(parents), engine, g1Groups)).toBeUndefined();
  });
});

it('totals inherited sparks over all six ancestors without her own', () => {
  const totals = veteranFactorTotals(uma([...parents, ...grandparents]), 'ancestry');

  expect(totals.map(({ id, level }) => [id, level])).toEqual([
    [10, 7],
    [20, 3],
    [30, 3]
  ]);
});
