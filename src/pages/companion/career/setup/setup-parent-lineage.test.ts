import { assert, describe, expect, it } from 'vitest';
import { setupResourceFixtures } from '../../../../../tests/fixtures/resource-setup';
import { inheritanceSearchQuery } from '@/lib/inheritance/search/inheritance-search';
import { VeteranAffinityEngine } from '@/lib/veterans/affinity/affinity-engine';
import type { SelectableParent } from '@/lib/veterans/parents/parent-picker';
import { parentSearch } from '../parents/parent-candidates';
import {
  buildBorrowSearchFilters,
  buildLineagePlannerUrl,
  rankFollowedFriendPairs,
  rankLocalLineagePairs,
  rankSingleParentBranches,
  sortLineageCandidates,
  whiteTargetIds,
  type LineageTargets,
  type FollowedFriendRental
} from './setup-parent-lineage';

function makeParent(
  id: string,
  cardId: number,
  ownFactors: number[],
  gp1Card: number,
  gp2Card: number,
  gpFactors: number[]
): SelectableParent {
  return {
    id,
    pickerId: `veteran:acc:${id}`,
    share_source: 'veteran',
    member_id: null,
    card_id: cardId,
    distance_type: 3,
    running_style: 2,
    speed: 1200,
    stamina: 900,
    power: 1000,
    guts: 600,
    wiz: 900,
    rank_score: 18000,
    factor_info_array: ownFactors.map((factor_id) => ({
      factor_id,
      level: factor_id % 10 || 3
    })),
    win_saddle_id_array: [101, 102],
    succession_chara_array: [
      {
        position_id: 10,
        card_id: gp1Card,
        rank: 1,
        rarity: 3,
        talent_level: 5,
        factor_id_array: gpFactors,
        win_saddle_id_array: [101]
      },
      {
        position_id: 20,
        card_id: gp2Card,
        rank: 1,
        rarity: 3,
        talent_level: 5,
        factor_id_array: gpFactors,
        win_saddle_id_array: [102]
      }
    ]
  };
}

const engine = new VeteranAffinityEngine({
  chars: [1001, 1002, 1003, 1004, 1005],
  aff2: [
    0, 40, 35, 30, 25, 40, 0, 45, 25, 20, 35, 45, 0, 30, 25, 30, 25, 30, 0, 35, 25, 20, 25, 35, 0
  ],
  aff3: Array(125).fill(15)
});

const g1SaddleGroups = new Map<number, number>([
  [101, 1],
  [102, 2]
]);

describe('wanted lineage sparks', () => {
  setupResourceFixtures();
  const targets: LineageTargets = {
    blue: [],
    pink: [],
    priority: 'balanced',
    white: [200010, 200020],
    skillWhite: [200020, 200030, 200010, 200030],
    green: [1002010, 1002010, 1003010]
  };
  const search = { traineeCardId: 100101, targets, affinity: { engine, g1SaddleGroups } };

  it('counts each chosen white and actual unique once across direct parents and grandparents', () => {
    const first = makeParent(
      'first',
      100201,
      [10020102, 2000101],
      100301,
      100401,
      [2000302, 10030101]
    );
    const second = makeParent('second', 100501, [2000103, 2000201], 100301, 100401, [2000301]);

    const [pair] = rankLocalLineagePairs({ ...search, veterans: [first, second] }).candidates;

    expect(whiteTargetIds(targets)).toEqual([200010, 200020, 200030]);
    expect(pair).toMatchObject({
      goodWhiteCount: 3,
      whiteMatchedCount: 3,
      sharedWhiteCount: 2,
      whiteCopies: 7,
      directGoodWhiteCount: 2,
      greenMatchedCount: 2,
      directGreenMatchedCount: 1
    });
    expect(pair?.parentOne.ownGreenByFactor.get(1002010)).toBe(2);
    expect(pair?.parentOne.greenByFactor.get(1003010)).toBe(2);
    expect(pair?.targetBreakdown).toHaveLength(5);
    const green = pair?.targetBreakdown.find((row) => row.factorId === 1003010);
    expect(green).toMatchObject({ tone: 'green', carriers: 2, stars: 2, directStars: 0 });
    expect(green?.chancePct).toBeGreaterThan(0);
    const white = pair?.targetBreakdown.find((row) => row.factorId === 200010);
    expect(white).toMatchObject({ tone: 'white', carriers: 2, stars: 4, directStars: 4 });
    const sharedByGrandparents = pair?.targetBreakdown.find((row) => row.factorId === 200030);
    expect(sharedByGrandparents).toMatchObject({ carriers: 4, directCarriers: 0 });
  });

  it('ranks the selected outfit with its green over a grandparent, another outfit, or no roll', () => {
    const direct = makeParent('direct', 100301, [10030101], 100401, 100501, []);
    const ancestor = makeParent('ancestor', 100501, [103, 1103], 100301, 100401, [10030103]);
    const other = makeParent('other', 100302, [10030203, 103, 1103], 100501, 100401, [103, 1103]);
    const missing = makeParent('missing', 100301, [103, 1103], 100501, 100401, [103, 1103]);

    const candidates = rankSingleParentBranches({
      ...search,
      veterans: [other, missing, ancestor, direct]
    });
    const greens = sortLineageCandidates(candidates, 'green', 'descending');

    expect(candidates[0]?.parentOne.parent.id).toBe('direct');
    expect(greens.map((candidate) => candidate.greenMatchedCount)).toEqual([1, 1, 0, 0]);
    expect(greens[1]?.parentOne.parent.id).toBe('ancestor');
    const directPoints = greens[0]?.scoreParts.find((part) => part.category === 'green');
    const grandparentPoints = greens[1]?.scoreParts.find((part) => part.category === 'green');
    expect(directPoints?.points).toBeGreaterThan(0);
    expect(grandparentPoints?.points).toBe(0);
  });

  it.each(['run', 'loop'] as const)(
    'scores only the selected spark categories and affinity for %s',
    (goal) => {
      const skill = makeParent('skill', 100201, [2000101], 100501, 100401, []);
      const extras = makeParent(
        'extras',
        100201,
        [2000101, 103, 1103, 10020102],
        100501,
        100401,
        [103, 1103]
      );

      const candidates = rankSingleParentBranches({
        ...search,
        targets: { priority: 'balanced', blue: [], pink: [], white: [200010] },
        veterans: [skill, extras],
        goal
      });

      expect(candidates).toHaveLength(2);
      expect(candidates[0]?.score).toBe(candidates[1]?.score);
      for (const candidate of candidates) {
        expect(candidate.scoreParts.map((part) => part.category)).toEqual(['affinity', 'white']);
        const possible = candidate.scoreParts.reduce((sum, part) => sum + part.maximum, 0);
        const earned = candidate.scoreParts.reduce((sum, part) => sum + part.points, 0);
        expect(possible).toBeCloseTo(100);
        expect(earned).toBeCloseTo(candidate.score, 1);
      }
    }
  );

  it('does not score grandparent blue or pink stars as direct targets for loops', () => {
    const veteran = makeParent('veteran', 100201, [203, 1203], 100501, 100401, [103, 1103]);
    const [branch] = rankSingleParentBranches({
      ...search,
      goal: 'loop',
      veterans: [veteran],
      targets: { priority: 'balanced', blue: [10], pink: [110], white: [] }
    });

    expect(branch?.scoreParts.find((part) => part.category === 'blue')?.points).toBe(0);
    expect(branch?.scoreParts.find((part) => part.category === 'pink')?.points).toBe(0);
  });

  it('keeps both requested parents in a large pool and finds an eligible partner with P1 locked', () => {
    const first = makeParent('first', 100201, [10020103, 2000103], 100401, 100501, []);
    const copies = Array.from({ length: 60 }, (_, i) =>
      makeParent(String(i), 100201, [10020103, 2000103], 100401, 100501, [])
    );
    const second = makeParent('second', 100301, [10030101], 100401, 100501, []);
    const input = { ...search, veterans: [first, ...copies, second], limit: 1 };

    const [pair] = rankLocalLineagePairs(input).candidates;
    const [locked] = rankLocalLineagePairs({
      ...input,
      lockedParentOneId: first.pickerId
    }).candidates;

    expect(pair?.directGreenMatchedCount).toBe(2);
    expect(locked?.parentOne.parent.id).toBe('first');
    expect(locked?.parentTwo?.parent.id).toBe('second');
  });

  it('prefers higher per-run odds for Ace and more carriers for Parent Loop at equal coverage', () => {
    const direct = makeParent('direct', 100201, [2000103], 100501, 100401, []);
    const ancestors = makeParent('ancestors', 100201, [], 100501, 100401, [2000101]);
    const input = { ...search, veterans: [direct, ancestors] };

    const ace = rankSingleParentBranches({ ...input, goal: 'run' });
    const loop = rankSingleParentBranches({ ...input, goal: 'loop' });
    const aceWhites = sortLineageCandidates(ace.toReversed(), 'whites', 'descending');
    const loopWhites = sortLineageCandidates(loop.toReversed(), 'whites', 'descending');

    assert.isDefined(ace[0]);
    assert.isDefined(ace[1]);
    expect(ace.map((row) => row.goodWhiteCount)).toEqual([1, 1]);
    expect(ace[0].parentOne.parent.id).toBe('direct');
    expect(ace[0].expectedWhiteProcs).toBeGreaterThan(ace[1].expectedWhiteProcs);
    expect(aceWhites[0]?.parentOne.parent.id).toBe('direct');
    expect(loop[0]?.parentOne.parent.id).toBe('ancestors');
    expect(loop[0]?.whiteCopies).toBe(2);
    expect(loopWhites[0]?.parentOne.parent.id).toBe('ancestors');
  });

  it('rewards broader Ace coverage at the same per-spark odds', () => {
    const narrow = makeParent('narrow', 100201, [2000102, 2000402], 100501, 100401, []);
    const broad = makeParent('broad', 100201, [2000102, 2000202], 100501, 100401, []);

    const ace = rankSingleParentBranches({ ...search, veterans: [narrow, broad], goal: 'run' });
    const ranked = sortLineageCandidates(ace.toReversed(), 'whites', 'descending');

    expect(ace[0]?.parentOne.parent.id).toBe('broad');
    expect(ranked.map((row) => row.goodWhiteCount)).toEqual([2, 1]);
  });

  it('sorts shared whites by distinct sparks on two or more veterans before total depth', () => {
    const shared = makeParent('shared', 100201, [], 100501, 100401, [2000101, 2000201]);
    const deep = makeParent('deep', 100201, [2000103, 2000203, 2000303], 100501, 100401, [2000103]);
    const branches = rankSingleParentBranches({
      ...search,
      veterans: [deep, shared],
      goal: 'loop'
    });

    const sorted = sortLineageCandidates(branches, 'whites', 'descending');

    expect(sorted[0]).toMatchObject({ sharedWhiteCount: 2, whiteCopies: 4 });
    expect(sorted[1]).toMatchObject({ sharedWhiteCount: 1, whiteCopies: 5 });
  });

  it('counts a repeated white once per lineage slot and excludes unrelated whites', () => {
    const veteran = makeParent(
      'duplicate',
      100201,
      [2000101, 2000101, 2000403],
      100501,
      100401,
      []
    );

    const [result] = rankSingleParentBranches({ ...search, veterans: [veteran], goal: 'loop' });
    const skill = result?.targetBreakdown.find((row) => row.factorId === 200010);

    expect(result).toMatchObject({ whiteMatchedCount: 1, whiteCopies: 1 });
    expect(skill).toMatchObject({ carriers: 1, directCarriers: 1 });
  });

  it('counts all distinct whites and their copies when no targets are selected', () => {
    const veteran = makeParent('all', 100201, [2000101], 100501, 100401, [2000102, 2000203]);

    const [result] = rankSingleParentBranches({
      ...search,
      veterans: [veteran],
      targets: { blue: [], pink: [], white: [], priority: 'balanced' }
    });

    expect(result).toMatchObject({
      goodWhiteCount: 0,
      directGoodWhiteCount: 0,
      whiteMatchedCount: 2,
      sharedWhiteCount: 2,
      whiteCopies: 5
    });
  });

  it('retains the deepest match in a large loop pool even if P1 has the same spark', () => {
    const first = makeParent('first', 100201, [2000101], 100401, 100501, []);
    const shallow = Array.from({ length: 60 }, (_, i) =>
      makeParent(String(i), 100301, [2000103], 100401, 100501, [])
    );
    const deep = makeParent('deep', 100301, [], 100401, 100501, [2000101]);

    const [best] = rankLocalLineagePairs({
      ...search,
      veterans: [first, ...shallow, deep],
      lockedParentOneId: first.pickerId,
      goal: 'loop',
      limit: 1
    }).candidates;

    expect(best?.parentTwo?.parent.id).toBe('deep');
    expect(best).toMatchObject({ whiteMatchedCount: 1, whiteCopies: 3 });
  });

  it('keeps already matched white targets in a Parent Loop rental search', () => {
    const first = makeParent('first', 100201, [2000101], 100501, 100401, [2000201]);

    const filters = buildBorrowSearchFilters({ ...search, goal: 'loop', lockedParentOne: first });

    expect(filters.optionalWhite.map((row) => row.factorId)).toEqual([200010, 200020, 200030]);
  });

  it('searches beyond the shortlist for skill copies without changing the saved targets', () => {
    const first = makeParent('first', 100201, [2000101], 100401, 100501, []);
    const others = Array.from({ length: 50 }, (_, i) =>
      makeParent(String(i), 100301, [2000103, 2016001], 100401, 100501, [])
    );
    const bestOdds = makeParent('high chance', 100301, [2016003], 100401, 100501, []);
    const deepest = makeParent('deep', 100301, [], 100401, 100501, [2016001]);
    const input = {
      ...search,
      search: parentSearch('groundWORK', String),
      veterans: [first, ...others, bestOdds, deepest],
      lockedParentOneId: first.pickerId,
      limit: 1
    };

    const [ace] = rankLocalLineagePairs({ ...input, goal: 'run' }).candidates;
    const [loop] = rankLocalLineagePairs({ ...input, goal: 'loop' }).candidates;

    expect(ace?.parentTwo?.parent.id).toBe('high chance');
    expect(loop?.parentTwo?.parent.id).toBe('deep');
    expect(loop?.searchedWhite).toMatchObject({ name: 'Groundwork', carriers: 2, wanted: false });
    expect(loop?.goodWhiteCount).toBe(1);
    expect(loop?.whiteCopies).toBe(1);
  });

  it('only filters on the changeable parent and keeps valid pair partners', () => {
    const first = makeParent('first', 100201, [2016001], 100401, 100501, []);
    const other = makeParent('other', 100301, [], 100401, 100501, []);
    const input = {
      ...search,
      search: parentSearch('Groundwork', String),
      veterans: [first, other]
    };

    const pairs = rankLocalLineagePairs(input);
    const replacements = rankLocalLineagePairs({ ...input, lockedParentOneId: first.pickerId });

    expect(pairs.candidates).toHaveLength(1);
    expect(replacements.candidates).toHaveLength(0);
  });

  it('sorts by actual direct green sparks when no unique is selected', () => {
    const missing = makeParent('missing', 100201, [103], 100501, 100401, []);
    const green = makeParent('green', 100301, [10030101], 100501, 100401, []);
    const candidates = rankSingleParentBranches({
      ...search,
      targets: { ...targets, green: [] },
      veterans: [missing, green]
    });

    expect(sortLineageCandidates(candidates, 'green', 'descending')[0]?.parentOne.parent.id).toBe(
      'green'
    );
    expect(sortLineageCandidates(candidates, 'green', 'ascending')[0]?.parentOne.parent.id).toBe(
      'missing'
    );
  });

  it('requests either green from the database, then only missing targets after locking P1', () => {
    const first = makeParent('first', 100201, [10020101, 2000101], 100501, 100401, []);
    const filters = buildBorrowSearchFilters(search);
    const locked = buildBorrowSearchFilters({ ...search, lockedParentOne: first });
    const relaxed = buildBorrowSearchFilters({ ...search, lockedParentOne: first, relaxed: true });

    expect(inheritanceSearchQuery(filters, 0, 24).get('uql')).toContain(' or ');
    expect(locked.mainGreen).toEqual([{ factorId: 1003010, minimumStars: 1 }]);
    expect(locked.optionalWhite.map((row) => row.factorId)).toEqual([200020, 200030]);
    expect(relaxed.mainGreen).toEqual([]);
    expect(relaxed.p2MainCharaId).toBe(first.card_id);
    expect(relaxed.optionalWhite).toEqual(locked.optionalWhite);
  });
});

describe('setup-parent-lineage', () => {
  it('ranks local pairs with affinity, blue star sums, and supports locking parent 1', () => {
    const pA = makeParent('a', 100201, [103, 1103], 100401, 100501, [103, 1103]);
    const pB = makeParent('b', 100301, [103, 1103], 100401, 100501, [103, 1103]);
    const pC = makeParent('c', 100401, [201, 1201], 100501, 100201, [201, 1201]);

    const result = rankLocalLineagePairs({
      traineeCardId: 100101,
      veterans: [pA, pB, pC],
      targets: { blue: [10], pink: [110], white: [], priority: 'balanced' },
      affinity: { engine, g1SaddleGroups }
    });

    expect(result.evaluatedPairs).toBe(3);
    expect(result.candidates.length).toBe(3);
    expect(result.candidates[0]!.affinityTotal).toBeGreaterThan(0);
    expect(result.candidates[0]!.parentOne.parent.id).toBe('a');
    expect(result.candidates[0]!.parentTwo?.parent.id).toBe('b');

    const locked = rankLocalLineagePairs({
      traineeCardId: 100101,
      veterans: [pA, pB, pC],
      targets: { blue: [10], pink: [110], white: [], priority: 'balanced' },
      affinity: { engine, g1SaddleGroups },
      lockedParentOneId: pC.pickerId
    });
    expect(locked.candidates.every((c) => c.parentOne.parent.id === 'c')).toBe(true);

    const plannerUrl = buildLineagePlannerUrl(100101, result.candidates[0]!);
    expect(plannerUrl.startsWith('/lineage-planner?tree=')).toBe(true);
  });

  it('ranks single parent branches and constructs borrow search filters', () => {
    const pA = makeParent('a', 100201, [103, 1103], 100401, 100501, [103, 1103]);
    const pSelf = makeParent('self', 100102, [103, 1103], 100401, 100501, [103, 1103]);

    const singles = rankSingleParentBranches({
      traineeCardId: 100101,
      veterans: [pA, pSelf],
      targets: { blue: [10], pink: [110], white: [], priority: 'pink' },
      affinity: { engine, g1SaddleGroups }
    });
    expect(singles).toHaveLength(1);
    expect(singles[0]!.parentOne.parent.id).toBe('a');

    const filters = buildBorrowSearchFilters({
      traineeCardId: 100101,
      targets: { blue: [10], pink: [110], white: [200101], priority: 'pink' },
      lockedParentOne: pA
    });
    expect(filters.playerCharaId).toBe(100101);
    expect(filters.p2MainCharaId).toBe(100201);
    expect(filters.sortBy).toBe('pink_stars_sum');
    expect(filters.blue).toEqual([{ factorId: 10, minimumStars: 6 }]);
    expect(filters.pink).toEqual([{ factorId: 110, minimumStars: 3 }]);
  });

  it('ignores great-grandparents in proc counts and keeps local veterans unlabeled as borrows', () => {
    const pA = makeParent('a', 100201, [103, 1103], 100401, 100501, [103, 1103]);
    pA.trainer_id = '932765582751';
    pA.succession_chara_array!.push(
      {
        position_id: 11,
        card_id: 100501,
        rank: 1,
        rarity: 3,
        talent_level: 5,
        factor_id_array: [103, 1103],
        win_saddle_id_array: []
      },
      {
        position_id: 21,
        card_id: 100401,
        rank: 1,
        rarity: 3,
        talent_level: 5,
        factor_id_array: [103, 1103],
        win_saddle_id_array: []
      }
    );
    const pB = makeParent('b', 100301, [103, 1103], 100401, 100501, [103, 1103]);
    pB.trainer_id = '932765582751';

    const result = rankLocalLineagePairs({
      traineeCardId: 100101,
      veterans: [pA, pB],
      targets: { blue: [10], pink: [110], white: [], priority: 'balanced' },
      affinity: { engine, g1SaddleGroups }
    });

    const top = result.candidates[0]!;
    expect(top.borrowTrainerId).toBeUndefined();
    expect(top.parentOne.borrowTrainerId).toBeUndefined();
    expect(top.parentTwo?.borrowTrainerId).toBeUndefined();
    expect(top.parentOne.record.parents.map((p) => p.positionId)).toEqual([10, 20]);
    for (const row of top.targetBreakdown) {
      expect(row.carriers).toBeLessThanOrEqual(6);
    }
  });

  it('retains the direct blue and pink preference for Parent Loop', () => {
    const ownStrong = makeParent('own-strong', 100201, [103, 1103], 100401, 100501, [201, 1201]);
    const gpStrong = makeParent('gp-strong', 100301, [201, 1201], 100401, 100501, [103, 1103]);
    const partner = makeParent('partner', 100501, [103, 1103], 100401, 100201, [103, 1103]);

    const runRanked = rankLocalLineagePairs({
      traineeCardId: 100101,
      veterans: [ownStrong, gpStrong, partner],
      targets: { blue: [10], pink: [110], white: [], priority: 'balanced' },
      affinity: { engine, g1SaddleGroups },
      goal: 'run'
    });
    const loopRanked = rankLocalLineagePairs({
      traineeCardId: 100101,
      veterans: [ownStrong, gpStrong, partner],
      targets: { blue: [10], pink: [110], white: [], priority: 'balanced' },
      affinity: { engine, g1SaddleGroups },
      goal: 'loop'
    });

    expect(runRanked.candidates[0]!.goal).toBe('run');
    expect(loopRanked.candidates[0]!.goal).toBe('loop');
    expect(loopRanked.candidates[0]!.directTargetBlueStars).toBe(6);
    expect(loopRanked.candidates[0]!.directTargetPinkStars).toBe(6);
    expect(
      [
        loopRanked.candidates[0]!.parentOne.parent.id,
        loopRanked.candidates[0]!.parentTwo?.parent.id
      ].sort()
    ).toEqual(['own-strong', 'partner']);
    const blueBreakdown = loopRanked.candidates[0]!.targetBreakdown.find((t) => t.factorId === 10);
    expect(blueBreakdown?.directCarriers).toBe(2);
    expect(blueBreakdown?.directStars).toBe(6);
  });

  it('ranks followed friend rentals paired with local veterans and filters unfollowed entries', () => {
    const pA = makeParent('a', 100201, [103, 1103], 100401, 100501, [103, 1103]);
    (pA as unknown as Record<string, unknown>).icon_type = 2;
    (pA as unknown as Record<string, unknown>).memo = 'Mile Ace';
    pA.trained_chara_id = 777;

    const rentals: FollowedFriendRental[] = [
      {
        trainerViewerId: '999000111',
        trainerName: 'HinaneFriend',
        isFollowed: true,
        trainedCharaId: 888,
        cardId: 100301,
        rankScore: 22000,
        factors: [103, 1103],
        winSaddleIds: [101, 102],
        grandparents: [
          { positionId: 10, cardId: 100401, factors: [103, 1103], winSaddleIds: [101] },
          { positionId: 20, cardId: 100501, factors: [103, 1103], winSaddleIds: [102] }
        ]
      },
      {
        trainerViewerId: '555000222',
        trainerName: 'NotFollowed',
        isFollowed: false,
        trainedCharaId: 889,
        cardId: 100501,
        factors: [103, 1103]
      }
    ];

    const result = rankFollowedFriendPairs({
      traineeCardId: 100101,
      localVeterans: [pA],
      followedRentals: rentals,
      targets: { blue: [10], pink: [110], white: [], priority: 'balanced' },
      affinity: { engine, g1SaddleGroups },
      goal: 'loop'
    });

    expect(result.evaluatedPairs).toBe(1);
    expect(result.candidates).toHaveLength(1);
    const best = result.candidates[0]!;
    expect(best.mode).toBe('followed-friends');
    expect(best.isFollowedFriend).toBe(true);
    expect(best.borrowTrainerName).toBe('HinaneFriend');
    expect(best.borrowTrainerId).toBe('999000111');
    expect(best.parentOne.trainedCharaId).toBe(777);
    expect(best.parentOne.favoriteIconType).toBe(2);
    expect(best.parentOne.memo).toBe('Mile Ace');
    expect(best.parentTwo?.trainedCharaId).toBe(888);
    expect(best.parentTwo?.isFollowedFriend).toBe(true);
  });
});
