import {
  calculatePlannerAffinity,
  emptyPlannerNodes,
  plannerNodeAffinity,
  type PlannerAffinity,
  type PlannerNode,
  type PlannerPosition
} from '@/lib/lineage/planner';
import {
  rankVeteranPairs,
  veteranBaseCharacterId,
  type VeteranAffinityEngine
} from '@/lib/veterans/affinity/affinity-engine';
import type { VeteranRecord } from '@/lib/veterans/generated/veteran-record';
import { normalizeVeteranRecord } from '@/lib/veterans/records/veteran-normalizer';
import { calculateFactorProcs, type VeteranBranchAffinity } from '@/lib/veterans/sparks/spark-proc';
import type { ProfileVeteran } from '@/pages/profile/profile-repository';

export interface ParentAffinitySource {
  engine: VeteranAffinityEngine;
  g1SaddleGroups: ReadonlyMap<number, number>;
}

export interface WantedSparkFit {
  factorId: number;
  /** Percent chance that at least one copy procs across the run's two inheritance events. */
  chance: number;
  copies: number;
}

export interface RankedParentPair {
  parentOne: ProfileVeteran;
  parentTwo: ProfileVeteran;
  /** Affinity with the trainee, shared G1 wins included. */
  affinity: number;
  sparkFit: WantedSparkFit[];
  /** How many wanted factors are expected to proc at least once. */
  expectedWantedSparks: number;
}

export type ParentRanking =
  | { kind: 'no-trainee' }
  | { kind: 'no-veterans' }
  | { kind: 'no-pairs' }
  | { kind: 'by-spark-fit'; pairs: RankedParentPair[]; uncarriedFactorIds: number[] }
  | {
      kind: 'by-affinity';
      reason: 'no-wanted-factors' | 'no-carriers';
      pairs: RankedParentPair[];
    };

export interface RankParentsInput {
  traineeCardId: number | null;
  wantedBlue: readonly number[];
  wantedPink: readonly number[];
  wantedWhite?: readonly number[];
  veterans: readonly ProfileVeteran[];
  affinity: ParentAffinitySource;
  limit?: number;
}

type ParentSide = 'p1' | 'p2';

/** The game's succession position ids for a parent's two grandparents, and their planner slots. */
const GRANDPARENT_SLOTS = {
  p1: [
    { positionId: 10, position: 'p1-1' },
    { positionId: 20, position: 'p1-2' }
  ],
  p2: [
    { positionId: 10, position: 'p2-1' },
    { positionId: 20, position: 'p2-2' }
  ]
} as const satisfies Record<
  ParentSide,
  readonly [
    { positionId: number; position: PlannerPosition },
    { positionId: number; position: PlannerPosition }
  ]
>;

/**
 * The veteran as the scoring functions read it: only the two grandparents that pass sparks on,
 * and only the factors the plan wants, so proc odds are computed for nothing else.
 */
function rankingRecord(veteran: ProfileVeteran, wanted: ReadonlySet<number>): VeteranRecord | null {
  let record: VeteranRecord;
  try {
    record = normalizeVeteranRecord(veteran);
  } catch {
    return null;
  }

  return {
    ...record,
    factors: record.factors.filter((factor) => wanted.has(factor.id)),
    parents: record.parents
      .filter((parent) => parent.positionId === 10 || parent.positionId === 20)
      .map((parent) => ({
        ...parent,
        factors: parent.factors.filter((factor) => wanted.has(factor.id))
      }))
  };
}

function carriedFactorIds(records: readonly VeteranRecord[]): Set<number> {
  const carried = new Set<number>();
  for (const record of records) {
    for (const factor of record.factors) carried.add(factor.id);
    for (const parent of record.parents) {
      for (const factor of parent.factors) carried.add(factor.id);
    }
  }

  return carried;
}

function placeParent(
  nodes: Record<PlannerPosition, PlannerNode>,
  side: ParentSide,
  parent: ProfileVeteran
): void {
  nodes[side].characterId = parent.card_id;
  nodes[side].winSaddleIds = parent.win_saddle_id_array ?? [];

  for (const slot of GRANDPARENT_SLOTS[side]) {
    const grandparent = parent.succession_chara_array?.find(
      (node) => node.position_id === slot.positionId
    );

    nodes[slot.position].characterId = grandparent?.card_id ?? null;
    nodes[slot.position].winSaddleIds = grandparent?.win_saddle_id_array ?? [];
  }
}

function pairAffinity(
  traineeCardId: number,
  parentOne: ProfileVeteran,
  parentTwo: ProfileVeteran,
  affinity: ParentAffinitySource
): PlannerAffinity | null {
  const nodes = emptyPlannerNodes();
  nodes.target.characterId = traineeCardId;
  placeParent(nodes, 'p1', parentOne);
  placeParent(nodes, 'p2', parentTwo);

  return calculatePlannerAffinity(affinity.engine, nodes, affinity.g1SaddleGroups);
}

function branchAffinity(affinity: PlannerAffinity | null, side: ParentSide): VeteranBranchAffinity {
  const [grandparentOne, grandparentTwo] = GRANDPARENT_SLOTS[side];
  return {
    self: plannerNodeAffinity(affinity, side),
    grandparentOne: plannerNodeAffinity(affinity, grandparentOne.position),
    grandparentTwo: plannerNodeAffinity(affinity, grandparentTwo.position)
  };
}

function wantedSparkFit(
  parentOne: VeteranRecord,
  parentTwo: VeteranRecord,
  affinity: PlannerAffinity | null,
  wantedIds: readonly number[]
): WantedSparkFit[] {
  if (wantedIds.length === 0) return [];

  const procs = calculateFactorProcs(
    parentOne,
    parentTwo,
    branchAffinity(affinity, 'p1'),
    branchAffinity(affinity, 'p2')
  );
  const procsByFactor = new Map(procs.map((proc) => [proc.factorId, proc]));

  return wantedIds.map((factorId) => {
    const proc = procsByFactor.get(factorId);
    return { factorId, chance: proc?.atLeastOne ?? 0, copies: proc?.copies ?? 0 };
  });
}

function compareByAffinity(left: RankedParentPair, right: RankedParentPair): number {
  return right.affinity - left.affinity;
}

function compareBySparkFit(left: RankedParentPair, right: RankedParentPair): number {
  return right.expectedWantedSparks - left.expectedWantedSparks || compareByAffinity(left, right);
}

/**
 * Ranks pairs of the player's veterans as parents for the trainee. Pairs are ranked by how many
 * wanted sparks are expected to proc when the plan names any, and by affinity otherwise.
 */
export function rankParents({
  traineeCardId,
  wantedBlue,
  wantedPink,
  wantedWhite = [],
  veterans,
  affinity,
  limit = 5
}: RankParentsInput): ParentRanking {
  if (traineeCardId === null || traineeCardId <= 0) return { kind: 'no-trainee' };

  const wantedIds = [...new Set([...wantedBlue, ...wantedPink, ...wantedWhite])];
  const wanted = new Set(wantedIds);
  const profiles = new Map<VeteranRecord, ProfileVeteran>();
  for (const veteran of veterans) {
    const record = rankingRecord(veteran, wanted);
    if (record) profiles.set(record, veteran);
  }

  if (profiles.size === 0) return { kind: 'no-veterans' };

  const records = [...profiles.keys()];
  const traineeCharacterId = Math.floor(traineeCardId / 100);
  const candidatePairs = rankVeteranPairs(affinity.engine, traineeCharacterId, records, 0).filter(
    (pair) => veteranBaseCharacterId(pair.parentOne) !== veteranBaseCharacterId(pair.parentTwo)
  );

  if (candidatePairs.length === 0) return { kind: 'no-pairs' };

  const carried = carriedFactorIds(records);
  const rankBySparkFit = carried.size > 0;
  const pairs = candidatePairs.flatMap((pair) => {
    const parentOne = profiles.get(pair.parentOne);
    const parentTwo = profiles.get(pair.parentTwo);
    if (!parentOne || !parentTwo) return [];

    const scores = pairAffinity(traineeCardId, parentOne, parentTwo, affinity);
    const sparkFit = wantedSparkFit(pair.parentOne, pair.parentTwo, scores, wantedIds);
    const expectedWantedSparks = sparkFit.reduce((sum, fit) => sum + fit.chance / 100, 0);
    const ranked: RankedParentPair = {
      parentOne,
      parentTwo,
      affinity: scores?.total ?? 0,
      sparkFit,
      expectedWantedSparks
    };

    return [ranked];
  });

  pairs.sort(rankBySparkFit ? compareBySparkFit : compareByAffinity);

  const best = pairs.slice(0, limit);
  if (wantedIds.length === 0)
    return { kind: 'by-affinity', reason: 'no-wanted-factors', pairs: best };
  if (!rankBySparkFit) return { kind: 'by-affinity', reason: 'no-carriers', pairs: best };

  return {
    kind: 'by-spark-fit',
    pairs: best,
    uncarriedFactorIds: wantedIds.filter((factorId) => !carried.has(factorId))
  };
}
