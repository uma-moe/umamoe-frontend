import { describe, expect, it } from 'vitest';
import { inheritanceFactors } from '@/lib/inheritance/sparks/inheritance-factors';
import { VeteranAffinityEngine } from '@/lib/veterans/affinity/affinity-engine';
import { rankLocalLineagePairs } from '../setup/setup-parent-lineage';
import { branchAffinity, lineageSparkRows, meetsSparkTarget } from './parent-inheritance';
import { companionParents } from './parent-sources';

function rankedPair() {
  const veterans = companionParents(
    {
      veterans: [
        {
          card_id: 100201,
          trained_chara_id: 42,
          factor_info_array: Array.from({ length: 14 }, (_, index) => ({
            factor_id: 200100 + 10 * index,
            level: 2
          })),
          win_saddle_id_array: [101, 102],
          succession_chara_array: [
            {
              position_id: 10,
              card_id: 100401,
              factor_info_array: [{ factor_id: 200100, level: 1 }],
              win_saddle_id_array: [101]
            }
          ]
        },
        {
          card_id: 100301,
          trained_chara_id: 43,
          win_saddle_id_array: [102],
          succession_chara_array: [
            {
              position_id: 20,
              card_id: 100501,
              factor_info_array: [{ factor_id: 200100, level: 3 }]
            }
          ]
        }
      ]
    },
    'test'
  );
  const engine = new VeteranAffinityEngine({
    chars: [1001, 1002, 1003, 1004, 1005],
    aff2: Array(25).fill(10),
    aff3: Array(125).fill(15)
  });
  const { candidates } = rankLocalLineagePairs({
    traineeCardId: 100101,
    veterans,
    lockedParentOneId: veterans[0]?.pickerId,
    targets: { blue: [], pink: [], white: [], priority: 'balanced' },
    affinity: {
      engine,
      g1SaddleGroups: new Map([
        [101, 1],
        [102, 2]
      ])
    }
  });
  const pair = candidates[0];
  if (!pair?.parentTwo || !pair.affinityBreakdown) throw new Error('Expected both branches');

  return { pair, second: pair.parentTwo, tree: pair.affinityBreakdown };
}

describe('parent details in the inheritance database format', () => {
  it('distinguishes grandparent-only targets from a direct roll', () => {
    const ancestor = {
      factorId: 10,
      name: 'Speed',
      stars: 3,
      carriers: 1,
      directStars: 0,
      directCarriers: 0,
      chancePct: 0,
      wanted: true
    };

    for (const tone of ['blue', 'pink'] as const) {
      expect(meetsSparkTarget({ ...ancestor, tone }, 'run')).toBe(true);
      expect(meetsSparkTarget({ ...ancestor, tone }, 'loop')).toBe(false);
    }

    for (const goal of ['run', 'loop'] as const) {
      expect(meetsSparkTarget({ ...ancestor, tone: 'green' }, goal)).toBe(false);
      expect(meetsSparkTarget({ ...ancestor, tone: 'white' }, goal)).toBe(true);
    }
  });

  it('keeps all white sparks, including repeated sources from both sides', () => {
    const { pair } = rankedPair();

    const rows = lineageSparkRows({ ...pair, goal: 'loop' });

    expect(rows).toHaveLength(14);
    expect(rows[0]).toMatchObject({ id: 200100, stars: 6, matched: false });
    expect(rows[0]?.chance).toBeUndefined();
    expect(rows[0]?.sources).toEqual([
      { side: 'p1', owner: 'main', level: 2 },
      { side: 'p1', owner: 'left', level: 1 },
      { side: 'p2', owner: 'right', level: 3 }
    ]);
  });

  it('isolates a single grandparent even when both branches carry the same spark', () => {
    const { pair, second } = rankedPair();

    const focused = inheritanceFactors(pair.parentOne.record, false, 'left', second.record);

    expect(focused).toHaveLength(1);
    expect(focused[0]?.sources).toEqual([{ side: 'p1', owner: 'left', level: 1 }]);
  });

  it('uses the same shared wins and affinity when focusing a P2 portrait', () => {
    const { pair, tree } = rankedPair();

    const combined = branchAffinity(pair, 'p1');
    const focused = branchAffinity(pair, 'p2');
    const right = focused.detail('main');

    expect(combined.total).toBe(pair.affinityTotal);
    expect(right?.base).toBe(tree.parentTwo.total);
    expect(right?.cross).toBe(tree.shared);
    expect(right?.race).toBe(tree.race.parentPair);
    expect(right?.total).toBe(combined.source({ side: 'p2', owner: 'main', level: 1 }));
    expect(combined.detail('left')?.race).toBe(tree.race.p1Left);
  });
});
