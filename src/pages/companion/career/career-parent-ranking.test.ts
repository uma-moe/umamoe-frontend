import { setupResourceFixtures } from '../../../../tests/fixtures/resource-setup';

import { describe, expect, it } from 'vitest';
import { VeteranAffinityEngine } from '@/lib/veterans/affinity/affinity-engine';
import type { ProfileVeteran } from '@/pages/profile/profile-repository';
import { rankParents, type ParentAffinitySource } from './career-parent-ranking';

setupResourceFixtures();

const TRAINEE_CARD_ID = 100101;
const MILE_FACTOR_ID = 320;
const SKILL_FACTOR_ID = 200330;
const CHARACTER_IDS = [1001, 1002, 1003, 1004, 1005];

/** An affinity table where every listed character pair scores the given value both ways. */
function affinityFixture(pairScores: Array<[number, number, number]>): ParentAffinitySource {
  const size = CHARACTER_IDS.length;
  const aff2 = new Array<number>(size * size).fill(0);
  for (const [first, second, score] of pairScores) {
    const left = CHARACTER_IDS.indexOf(first);
    const right = CHARACTER_IDS.indexOf(second);
    aff2[left * size + right] = score;
    aff2[right * size + left] = score;
  }

  return {
    engine: new VeteranAffinityEngine({
      chars: CHARACTER_IDS,
      aff2,
      aff3: new Array<number>(size ** 3).fill(0)
    }),
    g1SaddleGroups: new Map()
  };
}

function veteran(id: number, cardId: number, encodedFactors: number[] = []): ProfileVeteran {
  return {
    id,
    member_id: id,
    card_id: cardId,
    distance_type: null,
    running_style: null,
    speed: null,
    stamina: null,
    power: null,
    guts: null,
    wiz: null,
    rank_score: null,
    factors: encodedFactors,
    succession_chara_array: []
  };
}

const affinity = affinityFixture([
  [1001, 1002, 20],
  [1001, 1003, 20],
  [1002, 1003, 20],
  [1001, 1004, 5],
  [1001, 1005, 10]
]);

const closeFriend = veteran(1, 100201);
const otherCloseFriend = veteran(2, 100301);
const mileCarrier = veteran(3, 100401, [MILE_FACTOR_ID * 10 + 3]);
const skillSparkCarrier = veteran(4, 100501, [SKILL_FACTOR_ID * 10 + 2]);

describe('rankParents', () => {
  it('ranks a pair that carries the wanted spark above a pair with better affinity', () => {
    const ranking = rankParents({
      traineeCardId: TRAINEE_CARD_ID,
      wantedBlue: [],
      wantedPink: [MILE_FACTOR_ID],
      veterans: [closeFriend, otherCloseFriend, mileCarrier],
      affinity
    });

    expect(ranking.kind).toBe('by-spark-fit');
    if (ranking.kind !== 'by-spark-fit') return;

    const [best, ...rest] = ranking.pairs;
    const bestAffinityPair = rest.find(
      (pair) => pair.parentOne === closeFriend && pair.parentTwo === otherCloseFriend
    );

    expect([best?.parentOne, best?.parentTwo]).toContain(mileCarrier);
    expect(best?.sparkFit).toEqual([
      { factorId: MILE_FACTOR_ID, chance: expect.any(Number), copies: 1 }
    ]);
    expect(best?.sparkFit[0]?.chance).toBeGreaterThan(0);
    expect(bestAffinityPair?.affinity).toBeGreaterThan(best?.affinity ?? Infinity);
    expect(ranking.uncarriedFactorIds).toEqual([]);
  });

  it('ranks a white spark carrier when the plan names one', () => {
    const ranking = rankParents({
      traineeCardId: TRAINEE_CARD_ID,
      wantedBlue: [],
      wantedPink: [],
      wantedWhite: [SKILL_FACTOR_ID],
      veterans: [closeFriend, otherCloseFriend, skillSparkCarrier],
      affinity
    });

    expect(ranking.kind).toBe('by-spark-fit');
    if (ranking.kind !== 'by-spark-fit') return;

    const [best] = ranking.pairs;
    expect([best?.parentOne, best?.parentTwo]).toContain(skillSparkCarrier);
    expect(best?.sparkFit).toEqual([
      { factorId: SKILL_FACTOR_ID, chance: expect.any(Number), copies: 1 }
    ]);
    expect(ranking.uncarriedFactorIds).toEqual([]);
  });

  it('ranks by affinity when the plan wants no sparks', () => {
    const ranking = rankParents({
      traineeCardId: TRAINEE_CARD_ID,
      wantedBlue: [],
      wantedPink: [],
      veterans: [closeFriend, otherCloseFriend, mileCarrier],
      affinity
    });

    expect(ranking).toMatchObject({ kind: 'by-affinity', reason: 'no-wanted-factors' });
    if (ranking.kind !== 'by-affinity') return;

    const [best] = ranking.pairs;
    expect(best).toMatchObject({
      parentOne: closeFriend,
      parentTwo: otherCloseFriend,
      affinity: 60,
      sparkFit: []
    });
  });

  it('falls back to affinity when no veteran carries a wanted spark', () => {
    const ranking = rankParents({
      traineeCardId: TRAINEE_CARD_ID,
      wantedBlue: [],
      wantedPink: [MILE_FACTOR_ID],
      veterans: [closeFriend, otherCloseFriend],
      affinity
    });

    expect(ranking).toMatchObject({ kind: 'by-affinity', reason: 'no-carriers' });
    if (ranking.kind !== 'by-affinity') return;

    expect(ranking.pairs[0]?.sparkFit).toEqual([
      { factorId: MILE_FACTOR_ID, chance: 0, copies: 0 }
    ]);
  });

  it('reports an empty veteran set instead of an empty ranking', () => {
    const ranking = rankParents({
      traineeCardId: TRAINEE_CARD_ID,
      wantedBlue: [],
      wantedPink: [MILE_FACTOR_ID],
      veterans: [],
      affinity
    });

    expect(ranking).toEqual({ kind: 'no-veterans' });
  });
});
