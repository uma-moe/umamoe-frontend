import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeShareState } from '@/lib/lineage/planner';
import { VeteranAffinityEngine } from '@/lib/veterans/affinity/affinity-engine';
import { inheritanceRepository } from '@/pages/database/inheritance-repository';
import type { PreCareerPinState } from '../setup/setup-library';
import {
  buildLineagePlannerUrl,
  rankSingleParentBranches,
  type LineageTargets
} from '../setup/setup-parent-lineage';
import { parentSearch, parentOptions, pinnedPartner, whiteSparkMatches } from './parent-candidates';
import { chooseParents, isPinned, parentPin, pinnedSparkMatches } from './parent-pins';
import { borrowParents, companionParents, mergedParents } from './parent-sources';

const targets: LineageTargets = { blue: [], pink: [], white: [], priority: 'balanced' };
const traineeCardId = 100101;
const engine = new VeteranAffinityEngine({
  chars: [1001, 1002, 1003],
  aff2: Array(9).fill(10),
  aff3: Array(27).fill(10)
});
const empty: PreCareerPinState = {
  umaId: null,
  traineeCardId,
  slot1: null,
  slot2: null,
  highlightEnabled: false,
  updatedAt: ''
};

function localCandidate(cardId: number) {
  const veterans = companionParents(
    {
      veterans: [{ card_id: cardId, trained_chara_id: cardId + 1, memo: 'Sprint' }]
    },
    'test'
  );
  const [candidate] = rankSingleParentBranches({
    traineeCardId,
    targets,
    veterans,
    affinity: { engine, g1SaddleGroups: new Map() }
  });

  if (!candidate) throw new Error('Expected an eligible parent');
  return candidate;
}

describe('pinned spark matches', () => {
  const targets = {
    white: [200010, 200020, 200030, 200010],
    green: [1002010, 1004010, 1002010]
  };

  it('counts shared whites once across slots and excludes grandparent-only unique sparks', () => {
    const first = {
      ...parentPin(localCandidate(100201).parentOne, String),
      ancestorWhiteFactorIds: [200010, 200020],
      ownGreenFactorIds: [1002010],
      ancestorGreenFactorIds: [1002010, 1004010]
    };
    const second = {
      ...parentPin(localCandidate(100301).parentOne, String),
      ancestorWhiteFactorIds: [200020, 200040],
      ownGreenFactorIds: [1003010]
    };

    expect(pinnedSparkMatches([first, second], targets)).toBe(
      'Target whites 2/3 / Direct uniques 1/2'
    );
  });

  it('distinguishes a legacy pin with missing spark lists from a recorded zero', () => {
    const known = parentPin(localCandidate(100201).parentOne, String);
    const legacy = {
      ...parentPin(localCandidate(100301).parentOne, String),
      ownGreenFactorIds: undefined,
      ancestorWhiteFactorIds: undefined
    };

    expect(pinnedSparkMatches([known, legacy], targets)).toBe('Target whites - / Direct uniques -');
    expect(pinnedSparkMatches([known, null], targets)).toBe(
      'Target whites 0/3 / Direct uniques 0/2'
    );
    expect(pinnedSparkMatches([null, null], targets)).toBe('');
  });
});

describe('parent selection', () => {
  it('leads with shared loop copies and new Ace targets when replacing a parent', () => {
    const veterans = companionParents(
      {
        veterans: [
          {
            card_id: 100201,
            trained_chara_id: 1,
            factor_info_array: [
              { factor_id: 2000103, level: 3 },
              { factor_id: 2000201, level: 1 }
            ]
          },
          {
            card_id: 100301,
            trained_chara_id: 2,
            factor_info_array: [{ factor_id: 2000103, level: 3 }]
          }
        ]
      },
      'test'
    );
    const [pair] = parentOptions({
      traineeCardId,
      targets: { ...targets, white: [200010, 200020] },
      goal: 'loop',
      affinity: { engine, g1SaddleGroups: new Map() },
      mode: 'pairs',
      pool: 'veterans',
      pins: empty,
      locked: null,
      veterans,
      borrowRecords: [],
      followedRentals: []
    });
    if (!pair) throw new Error('Expected the two veterans to form a pair');

    const changes = whiteSparkMatches(pair, 'slot1');

    expect(changes.added).toBe(1);
    expect(changes.whites.map((item) => item.factorId)).toEqual([200010, 200020]);
    const aceChanges = whiteSparkMatches({ ...pair, goal: 'run' }, 'slot1');
    expect(aceChanges.whites.map((item) => item.factorId)).toEqual([200020, 200010]);
    expect(whiteSparkMatches(pair, 'slot2').added).toBe(0);
    expect(whiteSparkMatches(pair, 'pairs').added).toBeNull();
  });

  it('scores P1 replacements together with a locked P2 and skips matching outfits', () => {
    const partner = localCandidate(100201).parentOne;
    const veterans = [
      localCandidate(100202).parentOne.parent,
      localCandidate(100301).parentOne.parent
    ];
    const [pair, duplicate] = parentOptions({
      traineeCardId,
      targets,
      goal: 'loop',
      affinity: { engine, g1SaddleGroups: new Map() },
      mode: 'slot1',
      pool: 'veterans',
      pins: { ...empty, slot2: parentPin(partner, String) },
      locked: null,
      lockedParentTwo: partner,
      veterans,
      borrowRecords: [],
      followedRentals: []
    });

    expect(duplicate).toBeUndefined();
    expect(pair?.parentOne.self.cardId).toBe(100301);
    expect(pair?.parentTwo).toBe(partner);
  });

  it('keeps the selected rental for P1 comparisons even when a local ID is identical', () => {
    const local = localCandidate(100201).parentOne;
    const rental = { ...local, borrowTrainerId: '4', borrowTrainerName: 'Trainer' };
    const pin = parentPin(rental, String);
    const second = pinnedPartner({ pin, veterans: [local.parent], followedRentals: [], rental });

    expect(second).toBe(rental);
    expect(
      pinnedPartner({ pin, veterans: [local.parent], followedRentals: [], rental: null })
    ).toBeNull();
  });

  it('uses the locked first parent when a search has filtered it out of the roster', () => {
    const locked = localCandidate(100201).parentOne.parent;

    const [pair] = parentOptions({
      traineeCardId,
      targets,
      goal: 'run',
      affinity: { engine, g1SaddleGroups: new Map() },
      mode: 'slot2',
      pool: 'followed',
      pins: empty,
      locked,
      veterans: [],
      borrowRecords: [],
      followedRentals: [
        {
          trainerViewerId: '4',
          trainerName: 'Trainer',
          isFollowed: true,
          cardId: 100301,
          factors: []
        }
      ]
    });

    expect(pair?.parentOne.parent).toBe(locked);
    expect(pair?.parentTwo?.self.cardId).toBe(100301);
  });

  it('excludes unavailable P1 outfits before taking the top sixty friend options', () => {
    const pins = chooseParents({
      current: empty,
      candidate: localCandidate(100201),
      mode: 'slot1',
      traineeCardId,
      name: String
    });
    const followedRentals = Array.from({ length: 61 }, (_, index) => ({
      trainerViewerId: String(index),
      trainerName: 'Trainer ' + index,
      isFollowed: true,
      cardId: index === 60 ? 100301 : 100202,
      factors: index === 60 ? [] : [103]
    }));

    const candidates = parentOptions({
      traineeCardId,
      targets,
      goal: 'run',
      affinity: { engine, g1SaddleGroups: new Map() },
      mode: 'slot2',
      pool: 'followed',
      pins,
      locked: null,
      veterans: [],
      borrowRecords: [],
      followedRentals
    });

    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.parentOne.self.cardId).toBe(100301);
  });

  it('exports a standalone P2 into the correct lineage planner slot', () => {
    const candidate = localCandidate(100201);

    const url = buildLineagePlannerUrl(traineeCardId, candidate, 'p2');
    const tree = new URL(url, 'http://localhost').searchParams.get('tree');
    const nodes = decodeShareState(tree ?? '');

    expect(nodes?.find((node) => node.position === 'p2')?.characterId).toBe(100201);
    expect(nodes?.some((node) => node.position === 'p1')).toBe(false);
  });

  it('pins a standalone P2 and preserves it when adding a different P1', () => {
    const candidate = localCandidate(100201);
    const current = chooseParents({
      current: empty,
      candidate,
      mode: 'slot2',
      traineeCardId,
      name: String
    });

    const pair = chooseParents({
      current,
      candidate: localCandidate(100301),
      mode: 'slot1',
      traineeCardId,
      name: String
    });

    expect(current.slot1).toBeNull();
    expect(isPinned(candidate, 'slot2', pair)).toBe(true);
    expect(pair.slot2?.memo).toBe('Sprint');
    expect(pair.slot1?.cardId).toBe(100301);
  });

  it('clears a conflicting P2 when keeping another outfit of the same character as P1', () => {
    const current = chooseParents({
      current: empty,
      candidate: localCandidate(100201),
      mode: 'slot2',
      traineeCardId,
      name: String
    });

    const next = chooseParents({
      current,
      candidate: localCandidate(100202),
      mode: 'slot1',
      traineeCardId,
      name: String
    });

    expect(next.slot1?.cardId).toBe(100202);
    expect(next.slot2).toBeNull();
  });
});

describe('parent sources', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('finds a veteran by memo beyond the first sixty recommendations', () => {
    const veterans = Array.from({ length: 70 }, (_, index) => ({
      card_id: 100201,
      trained_chara_id: index + 1,
      memo: index === 69 ? 'Sprint loop' : 'Mile'
    }));
    const roster = companionParents({ veterans }, 'test');

    const result = rankSingleParentBranches({
      traineeCardId,
      veterans: roster,
      targets,
      affinity: { engine, g1SaddleGroups: new Map() },
      search: parentSearch('sprint', String)
    });

    expect(result).toHaveLength(1);
    expect(result[0]?.parentOne.trainedCharaId).toBe(70);
  });

  it('keeps the profile identity and local memo for a shared veteran and skips invalid rows', () => {
    const shared = { card_id: 100201, trained_chara_id: 42 };
    const profile = companionParents({ veterans: [{ ...shared, member_id: 256 }] }, 'test');
    const local = companionParents(
      {
        veterans: [
          null,
          { card_id: 'invalid' },
          { ...shared, memo: 'Sprint' },
          { card_id: 100301, trained_chara_id: 7 }
        ]
      },
      'test'
    );

    const merged = mergedParents(profile, local);

    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({ pickerId: 'veteran:test:256', memo: 'Sprint' });
    expect(merged[1]?.card_id).toBe(100301);
  });

  it('leaves borrowed parents out of the own veterans', () => {
    const roster = companionParents(
      {
        veterans: [
          { card_id: 100201, trained_chara_id: 1, use_type: 0 },
          { card_id: 100301, trained_chara_id: 2, use_type: 1 }
        ]
      },
      'test'
    );

    expect(roster.map((parent) => parent.trained_chara_id)).toEqual([1]);
  });

  it('avoids the relaxed rental lookup if the picker has closed', async () => {
    const controller = new AbortController();
    const request = vi.spyOn(inheritanceRepository, 'search').mockResolvedValue({
      total: 0,
      page: 0,
      pageSize: 24,
      totalPages: 0,
      records: []
    });

    const results = borrowParents({
      traineeCardId,
      targets,
      lockedParentOne: null,
      signal: controller.signal
    });
    controller.abort();
    await results;

    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]?.[1]).toBe(controller.signal);
  });
});
