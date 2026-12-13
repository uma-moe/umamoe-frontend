import { factorMetadata } from '@/lib/game-data/factors/factors';
import {
  emptyInheritanceFilters,
  type InheritanceRecord,
  type InheritanceSearchFilters
} from '@/lib/inheritance/search/inheritance-search';
import {
  buildShareState,
  calculatePlannerAffinity,
  emptyPlannerNodes,
  encodeShareState,
  plannerNodeAffinity,
  type PlannerAffinity,
  type PlannerNode,
  type PlannerPosition,
  type PlannerSpark
} from '@/lib/lineage/planner';
import {
  veteranBaseCharacterId,
  type VeteranAffinityEngine
} from '@/lib/veterans/affinity/affinity-engine';
import type { VeteranRecord } from '@/lib/veterans/generated/veteran-record';
import { inheritanceParent, type SelectableParent } from '@/lib/veterans/parents/parent-picker';
import { normalizeVeteranRecord } from '@/lib/veterans/records/veteran-normalizer';
import {
  calculateFactorProcs,
  type SparkProcResult,
  type VeteranBranchAffinity
} from '@/lib/veterans/sparks/spark-proc';
import { BLUE_FACTOR_TEXT, PINK_FACTOR_TEXT } from '../career-plan-factors';
import { CANONICAL_BLUE_FACTOR_IDS, CANONICAL_PINK_FACTOR_IDS } from './career-setup-state';
import type { SparkPriorityMode } from '../career-sparks';

export type LineageSearchMode =
  'local-pairs' | 'followed-friends' | 'remote-borrow' | 'single-parents';
export type LineageGoal = 'run' | 'loop';
export type LineageSortKey = 'score' | 'pink' | 'affinity' | 'blue' | 'whites' | 'green';
export type LineageFactorTone = 'blue' | 'pink' | 'green' | 'white';

export interface FollowedFriendGrandparent {
  positionId: number;
  cardId: number;
  factors: number[];
  winSaddleIds?: number[];
}

export interface FollowedFriendRental {
  trainerViewerId: string;
  trainerName: string;
  isFollowed: boolean;
  supportCardId?: number | null;
  supportCardLb?: number | null;
  followerCount?: number | null;
  lastLoginTime?: string | null;
  capturedAtMs?: number | null;
  trainedCharaId?: number | null;
  cardId: number;
  rankScore?: number | null;
  rarity?: number | null;
  scenarioId?: number | null;
  factors: number[];
  winSaddleIds?: number[];
  grandparents?: FollowedFriendGrandparent[];
}

export interface LineageTargets {
  blue: readonly number[];
  pink: readonly number[];
  white: readonly number[];
  skillWhite?: readonly number[];
  green?: readonly number[];
  priority: SparkPriorityMode;
}

export function whiteTargetIds(targets: Pick<LineageTargets, 'white' | 'skillWhite'>): number[] {
  return [...new Set([...targets.white, ...(targets.skillWhite ?? [])])];
}

export interface LineageSearch {
  whiteIds: ReadonlySet<number>;
  matches: (branch: LineageBranchSummary) => boolean;
}

function prepareTargets(targets: LineageTargets, search?: LineageSearch) {
  const white = whiteTargetIds(targets);
  const green = [...new Set(targets.green)];
  return {
    ...targets,
    blue: [...new Set(targets.blue)],
    pink: [...new Set(targets.pink)],
    white,
    whiteIds: new Set(white),
    green,
    untargeted: !white.length && !green.length && !targets.blue.length && !targets.pink.length,
    search
  };
}

type PreparedTargets = ReturnType<typeof prepareTargets>;

export interface LineageAffinityContext {
  engine: VeteranAffinityEngine;
  g1SaddleGroups: ReadonlyMap<number, number>;
}

export interface LineageFactorChip {
  id: number;
  name: string;
  stars: number;
}

export interface LineageMemberSummary {
  cardId: number | null;
  ownBlue: LineageFactorChip | null;
  ownPink: LineageFactorChip | null;
  whiteCount: number;
  whiteStars: number;
  winSaddleIds: number[];
}

export interface LineageBranchSummary {
  parent: SelectableParent;
  record: VeteranRecord;
  baseCharaId: number | null;
  trainedCharaId: number | null;
  rankScore: number | null;
  favoriteIconType: number | null;
  memo: string | null;
  createdAt: string | null;
  isFollowedFriend: boolean;
  self: LineageMemberSummary;
  gp1: LineageMemberSummary | null;
  gp2: LineageMemberSummary | null;
  blueStarsTotal: number;
  pinkStarsTotal: number;
  whiteStarsTotal: number;
  whiteCountTotal: number;
  blueByFactor: Map<number, number>;
  pinkByFactor: Map<number, number>;
  greenByFactor: Map<number, number>;
  whiteByFactor: Map<number, number>;
  whiteCopiesByFactor: Map<number, number>;
  ownBlueByFactor: Map<number, number>;
  ownPinkByFactor: Map<number, number>;
  ownGreenByFactor: Map<number, number>;
  ownWhiteByFactor: Map<number, number>;
  ownWhiteStars: number;
  borrowTrainerName?: string;
  borrowTrainerId?: string;
  borrowFollowers?: number;
  borrowSupportCardId?: number;
}

export interface LineageTargetBreakdown {
  factorId: number;
  name: string;
  tone: LineageFactorTone;
  stars: number;
  carriers: number;
  directStars: number;
  directCarriers: number;
  chancePct: number;
  wanted: boolean;
}

export interface LineageScorePart {
  category: 'affinity' | LineageFactorTone;
  points: number;
  maximum: number;
}

export interface LineageCandidate {
  id: string;
  mode: LineageSearchMode;
  goal: LineageGoal;
  parentOne: LineageBranchSummary;
  parentTwo: LineageBranchSummary | null;
  score: number;
  scoreParts: LineageScorePart[];
  affinityTotal: number;
  affinityBase: number;
  affinityG1: number;
  affinityLink: number;
  affinityBreakdown: PlannerAffinity | null;
  pinkOddsPct: number;
  pinkHeadlineLabel: string;
  blueStarsTotal: number;
  targetBlueStars: number;
  blueBreakdown: LineageFactorChip[];
  whiteMatchedCount: number;
  sharedWhiteCount: number;
  goodWhiteCount: number;
  directGoodWhiteCount: number;
  greenMatchedCount: number;
  directGreenMatchedCount: number;
  directGreenStars: number;
  whiteTotalStars: number;
  whiteCopies: number;
  expectedWhiteProcs: number;
  directBlueStars: number;
  directTargetBlueStars: number;
  directPinkStars: number;
  directTargetPinkStars: number;
  directWhiteStars: number;
  directWhiteMatchedCount: number;
  targetBreakdown: LineageTargetBreakdown[];
  topWhiteProcs: LineageTargetBreakdown[];
  searchedWhite?: LineageTargetBreakdown;
  borrowTrainerName?: string;
  borrowTrainerId?: string;
  borrowFollowers?: number;
  isFollowedFriend?: boolean;
}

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
  'p1' | 'p2',
  readonly [
    { positionId: number; position: PlannerPosition },
    { positionId: number; position: PlannerPosition }
  ]
>;

const PRIORITY_WEIGHTS: Record<
  SparkPriorityMode,
  { affinity: number; blue: number; pink: number; white: number }
> = {
  balanced: { affinity: 0.25, blue: 0.25, pink: 0.28, white: 0.22 },
  blue: { affinity: 0.18, blue: 0.52, pink: 0.16, white: 0.14 },
  pink: { affinity: 0.2, blue: 0.14, pink: 0.52, white: 0.14 },
  whites: { affinity: 0.22, blue: 0.12, pink: 0.16, white: 0.5 }
};

const CANONICAL_FACTOR_LABELS = new Map<number, string>([
  ...(Object.entries(CANONICAL_BLUE_FACTOR_IDS).map(([key, id]) => [
    id,
    BLUE_FACTOR_TEXT[key as keyof typeof BLUE_FACTOR_TEXT] ?? key
  ]) as Array<[number, string]>),
  ...(Object.entries(CANONICAL_PINK_FACTOR_IDS).map(([key, id]) => [
    id,
    PINK_FACTOR_TEXT[key as keyof typeof PINK_FACTOR_TEXT] ?? key
  ]) as Array<[number, string]>)
]);

function factorName(factorId: number): string {
  return (
    factorMetadata(factorId)?.text ?? CANONICAL_FACTOR_LABELS.get(factorId) ?? `Factor ${factorId}`
  );
}

const FALLBACK_BLUE_IDS = new Set<number>(Object.values(CANONICAL_BLUE_FACTOR_IDS));
const FALLBACK_PINK_IDS = new Set<number>(Object.values(CANONICAL_PINK_FACTOR_IDS));

export function factorTone(factorId: number): LineageFactorTone {
  const type = factorMetadata(factorId)?.type;
  if (type === 0) return 'blue';
  if (type === 1) return 'pink';
  if (type === 5) return 'green';
  if (type !== undefined) return 'white';
  if (FALLBACK_BLUE_IDS.has(factorId)) return 'blue';
  if (FALLBACK_PINK_IDS.has(factorId)) return 'pink';
  return 'white';
}

function summarizeFactors(
  cardId: number | null,
  factors: ReadonlyArray<{ id: number; level: number }>,
  winSaddleIds: number[]
): LineageMemberSummary {
  let ownBlue: LineageFactorChip | null = null;
  let ownPink: LineageFactorChip | null = null;
  let whiteCount = 0;
  let whiteStars = 0;

  for (const factor of factors) {
    const tone = factorTone(factor.id);
    if (tone === 'blue' && !ownBlue) {
      ownBlue = { id: factor.id, name: factorName(factor.id), stars: factor.level };
    } else if (tone === 'pink' && !ownPink) {
      ownPink = { id: factor.id, name: factorName(factor.id), stars: factor.level };
    } else if (tone === 'white') {
      whiteCount += 1;
      whiteStars += factor.level;
    }
  }

  return { cardId, ownBlue, ownPink, whiteCount, whiteStars, winSaddleIds };
}

function addMap(map: Map<number, number>, key: number, delta: number): void {
  map.set(key, (map.get(key) ?? 0) + delta);
}

function readOptionalFavoriteIcon(parent: SelectableParent): number | null {
  const raw = 'icon_type' in parent ? parent.icon_type : null;
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.trunc(raw) : null;
}

export function veteranMemo(parent: SelectableParent): string | null {
  const raw = 'memo' in parent ? parent.memo : null;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function followedFriendToParent(rental: FollowedFriendRental): SelectableParent {
  const gps = (rental.grandparents ?? [])
    .filter((node) => node.positionId === 10 || node.positionId === 20)
    .map((node) => ({
      position_id: node.positionId,
      card_id: node.cardId,
      rank: 0,
      rarity: null,
      talent_level: null,
      factor_id_array: [...node.factors],
      win_saddle_id_array: [...(node.winSaddleIds ?? [])]
    }));

  return {
    id: rental.trainedCharaId ?? `${rental.trainerViewerId}-${rental.cardId}`,
    trained_chara_id: rental.trainedCharaId ?? null,
    member_id: null,
    card_id: rental.cardId,
    distance_type: null,
    running_style: null,
    speed: null,
    stamina: null,
    power: null,
    guts: null,
    wiz: null,
    rank_score: rental.rankScore ?? null,
    rarity: rental.rarity ?? null,
    scenario_id: rental.scenarioId ?? null,
    trainer_id: rental.trainerViewerId,
    trainerName: rental.trainerName,
    pickerId: `followed:${rental.trainerViewerId}:${rental.trainedCharaId ?? rental.cardId}`,
    share_source: 'partner',
    factors: [...rental.factors],
    win_saddle_id_array: [...(rental.winSaddleIds ?? [])],
    succession_chara_array: gps
  };
}

function uniqueFactors(factors: VeteranRecord['factors']) {
  const strongest = new Map<number, VeteranRecord['factors'][number]>();
  for (const factor of factors) {
    if (factor.level > (strongest.get(factor.id)?.level ?? 0)) strongest.set(factor.id, factor);
  }

  return strongest.size === factors.length ? factors : [...strongest.values()];
}

export function summarizeParentBranch(
  parent: SelectableParent,
  borrowMeta?: {
    trainerName?: string;
    trainerId?: string;
    followers?: number;
    supportCardId?: number;
    isFollowed?: boolean;
  }
): LineageBranchSummary | null {
  let record: VeteranRecord;
  try {
    const normalized = normalizeVeteranRecord(parent);
    const parents = [];
    for (const position of [10, 20]) {
      const node = normalized.parents.find((parent) => parent.positionId === position);
      if (node) parents.push({ ...node, factors: uniqueFactors(node.factors) });
    }

    record = { ...normalized, factors: uniqueFactors(normalized.factors), parents };
  } catch {
    return null;
  }

  const rawGp1 = parent.succession_chara_array?.find((node) => node.position_id === 10);
  const rawGp2 = parent.succession_chara_array?.find((node) => node.position_id === 20);
  const gp1Rec = record.parents.find((node) => node.positionId === 10);
  const gp2Rec = record.parents.find((node) => node.positionId === 20);

  const self = summarizeFactors(
    parent.card_id ?? record.cardId ?? null,
    record.factors,
    parent.win_saddle_id_array ?? []
  );
  const gp1 = gp1Rec
    ? summarizeFactors(
        rawGp1?.card_id ?? gp1Rec.cardId ?? null,
        gp1Rec.factors,
        rawGp1?.win_saddle_id_array ?? []
      )
    : null;
  const gp2 = gp2Rec
    ? summarizeFactors(
        rawGp2?.card_id ?? gp2Rec.cardId ?? null,
        gp2Rec.factors,
        rawGp2?.win_saddle_id_array ?? []
      )
    : null;

  const blueByFactor = new Map<number, number>();
  const pinkByFactor = new Map<number, number>();
  const greenByFactor = new Map<number, number>();
  const whiteByFactor = new Map<number, number>();
  const whiteCopiesByFactor = new Map<number, number>();
  const ownBlueByFactor = new Map<number, number>();
  const ownPinkByFactor = new Map<number, number>();
  const ownGreenByFactor = new Map<number, number>();
  const ownWhiteByFactor = new Map<number, number>();
  let blueStarsTotal = 0;
  let pinkStarsTotal = 0;
  let whiteStarsTotal = 0;
  let whiteCountTotal = 0;
  let ownWhiteStars = 0;

  const allFactorLists = [record.factors, gp1Rec?.factors ?? [], gp2Rec?.factors ?? []];
  for (const [idx, list] of allFactorLists.entries()) {
    const isOwn = idx === 0;
    for (const factor of list) {
      const tone = factorTone(factor.id);
      if (tone === 'blue') {
        blueStarsTotal += factor.level;
        addMap(blueByFactor, factor.id, factor.level);
        if (isOwn) addMap(ownBlueByFactor, factor.id, factor.level);
      } else if (tone === 'pink') {
        pinkStarsTotal += factor.level;
        addMap(pinkByFactor, factor.id, factor.level);
        if (isOwn) addMap(ownPinkByFactor, factor.id, factor.level);
      } else if (tone === 'green' && factor.level > 0) {
        addMap(greenByFactor, factor.id, factor.level);
        if (isOwn) addMap(ownGreenByFactor, factor.id, factor.level);
      } else if (tone === 'white') {
        whiteStarsTotal += factor.level;
        whiteCountTotal += 1;
        addMap(whiteByFactor, factor.id, factor.level);
        addMap(whiteCopiesByFactor, factor.id, 1);
        if (isOwn) {
          ownWhiteStars += factor.level;
          addMap(ownWhiteByFactor, factor.id, factor.level);
        }
      }
    }
  }

  const isBorrow = Boolean(borrowMeta) || parent.share_source === 'partner';
  const trainedCharaId =
    typeof parent.trained_chara_id === 'number' && parent.trained_chara_id > 0
      ? parent.trained_chara_id
      : typeof record.trainedCharaId === 'number' && record.trainedCharaId > 0
        ? record.trainedCharaId
        : null;
  const rankScore =
    typeof parent.rank_score === 'number' && parent.rank_score > 0
      ? parent.rank_score
      : typeof record.rankScore === 'number' && record.rankScore > 0
        ? record.rankScore
        : null;
  const createdAt =
    parent.create_time ?? parent.creation_time ?? parent.retired_at ?? record.createdAt ?? null;

  return {
    parent,
    record,
    baseCharaId: veteranBaseCharacterId(record),
    trainedCharaId,
    rankScore,
    favoriteIconType: readOptionalFavoriteIcon(parent),
    memo: veteranMemo(parent),
    createdAt,
    isFollowedFriend: Boolean(borrowMeta?.isFollowed),
    self,
    gp1,
    gp2,
    blueStarsTotal,
    pinkStarsTotal,
    whiteStarsTotal,
    whiteCountTotal,
    blueByFactor,
    pinkByFactor,
    greenByFactor,
    whiteByFactor,
    whiteCopiesByFactor,
    ownBlueByFactor,
    ownPinkByFactor,
    ownGreenByFactor,
    ownWhiteByFactor,
    ownWhiteStars,
    borrowTrainerName: isBorrow ? (borrowMeta?.trainerName ?? parent.trainerName) : undefined,
    borrowTrainerId: isBorrow
      ? (borrowMeta?.trainerId ?? parent.trainer_id ?? undefined)
      : undefined,
    borrowFollowers: isBorrow ? borrowMeta?.followers : undefined,
    borrowSupportCardId: isBorrow ? borrowMeta?.supportCardId : undefined
  };
}

function placeBranchInNodes(
  nodes: Record<PlannerPosition, PlannerNode>,
  side: 'p1' | 'p2',
  branch: LineageBranchSummary
): void {
  nodes[side].characterId = branch.self.cardId;
  nodes[side].winSaddleIds = branch.self.winSaddleIds;
  const [slot1, slot2] = GRANDPARENT_SLOTS[side];
  nodes[slot1.position].characterId = branch.gp1?.cardId ?? null;
  nodes[slot1.position].winSaddleIds = branch.gp1?.winSaddleIds ?? [];
  nodes[slot2.position].characterId = branch.gp2?.cardId ?? null;
  nodes[slot2.position].winSaddleIds = branch.gp2?.winSaddleIds ?? [];
}

function branchAffinityFor(
  affinity: PlannerAffinity | null,
  side: 'p1' | 'p2'
): VeteranBranchAffinity {
  const [slot1, slot2] = GRANDPARENT_SLOTS[side];
  return {
    self: plannerNodeAffinity(affinity, side),
    grandparentOne: plannerNodeAffinity(affinity, slot1.position),
    grandparentTwo: plannerNodeAffinity(affinity, slot2.position)
  };
}

function emptyVeteranRecord(): VeteranRecord {
  return {
    schemaVersion: 1,
    recordId: 'empty',
    trainedCharaId: null,
    cardId: 0,
    name: null,
    createdAt: null,
    scenarioId: null,
    rankScore: null,
    source: 'unknown',
    stats: { speed: 0, stamina: 0, power: 0, guts: 0, wisdom: 0 },
    aptitudes: {},
    skills: [],
    factors: [],
    parents: []
  };
}

function sumMaps(
  first: ReadonlyMap<number, number>,
  second?: ReadonlyMap<number, number>
): Map<number, number> {
  const out = new Map(first);
  if (second) {
    for (const [key, value] of second.entries()) {
      out.set(key, (out.get(key) ?? 0) + value);
    }
  }
  return out;
}

function directCarriersFor(
  factorId: number,
  first: ReadonlyMap<number, number>,
  second?: ReadonlyMap<number, number>
): number {
  return ((first.get(factorId) ?? 0) > 0 ? 1 : 0) + ((second?.get(factorId) ?? 0) > 0 ? 1 : 0);
}

const TARGET_MAPS = [
  { tone: 'blue', all: 'blueByFactor', own: 'ownBlueByFactor' },
  { tone: 'pink', all: 'pinkByFactor', own: 'ownPinkByFactor' },
  { tone: 'green', all: 'greenByFactor', own: 'ownGreenByFactor' },
  { tone: 'white', all: 'whiteByFactor', own: 'ownWhiteByFactor' }
] as const;

function lineageScore({
  targets,
  parents,
  affinity,
  blue,
  pink,
  white,
  directGreenMatches
}: {
  targets: PreparedTargets;
  parents: number;
  affinity: number;
  blue: number;
  pink: number;
  white: number;
  directGreenMatches: number;
}) {
  const weights = PRIORITY_WEIGHTS[targets.priority] ?? PRIORITY_WEIGHTS.balanced;
  const blueWeight = targets.untargeted || targets.blue.length ? weights.blue : 0;
  const pinkWeight = targets.untargeted || targets.pink.length ? weights.pink : 0;
  const whitesOnly = targets.white.length && !targets.blue.length && !targets.pink.length;
  const whiteWeight = targets.untargeted || targets.white.length ? weights.white : 0;
  const skillWeight = whitesOnly ? whiteWeight * 2.1 : whiteWeight;

  // Each attainable direct unique carries as much weight as the other categories combined.
  const greenSlots = Math.min(targets.green.length, parents);
  const baseWeight = weights.affinity + blueWeight + pinkWeight + skillWeight;
  const pointsPerWeight = 100 / (baseWeight * (1 + greenSlots));
  const scoreParts: LineageScorePart[] = [];

  function add(category: LineageScorePart['category'], weight: number, percent: number) {
    if (!weight) return;

    const maximum = weight * pointsPerWeight;
    const points = (maximum * Math.max(0, Math.min(percent, 100))) / 100;
    scoreParts.push({ category, points, maximum });
  }

  add('affinity', weights.affinity, affinity);
  add('white', skillWeight, white);
  add('blue', blueWeight, blue);
  add('pink', pinkWeight, pink);
  if (greenSlots) add('green', baseWeight * greenSlots, (100 * directGreenMatches) / greenSlots);

  const total = scoreParts.reduce((sum, part) => sum + part.points, 0);
  return { score: Math.round(total * 10) / 10, scoreParts };
}

function whiteFit({
  goal,
  matches,
  copies,
  expected,
  slots,
  targets
}: {
  goal: LineageGoal;
  matches: number;
  copies: number;
  expected: number;
  slots: number;
  targets: number;
}): number {
  // Extra copies deepen a loop. Ace values each distinct spark and its chance to proc at least once.
  const repeats = copies - matches;
  const value = goal === 'loop' ? copies + repeats : matches + expected;
  if (!targets) return (100 * value) / (value + slots);

  if (goal === 'loop') {
    const fullDepth = targets * (2 * slots - 1);
    return 100 * Math.sqrt(value / fullDepth);
  }

  return (100 * value) / (2 * targets);
}

export function evaluateCandidate(params: {
  mode: LineageSearchMode;
  goal: LineageGoal;
  traineeCardId: number;
  parentOne: LineageBranchSummary;
  parentTwo: LineageBranchSummary | null;
  targets: PreparedTargets | LineageTargets;
  affinity: LineageAffinityContext;
}): LineageCandidate {
  const { mode, goal, traineeCardId, parentOne, parentTwo, affinity } = params;
  const targets = 'whiteIds' in params.targets ? params.targets : prepareTargets(params.targets);
  const nodes = emptyPlannerNodes();
  nodes.target.characterId = traineeCardId;
  placeBranchInNodes(nodes, 'p1', parentOne);
  if (parentTwo) placeBranchInNodes(nodes, 'p2', parentTwo);

  const plannerAffinity = calculatePlannerAffinity(affinity.engine, nodes, affinity.g1SaddleGroups);

  const affinityTotal = plannerAffinity?.total ?? 0;
  const affinityBase = plannerAffinity?.relationTotal ?? 0;
  const affinityG1 = plannerAffinity?.race.total ?? 0;
  const affinityLink = plannerAffinity
    ? plannerAffinity.shared + plannerAffinity.race.parentPair
    : 0;

  const p1Aff = branchAffinityFor(plannerAffinity, 'p1');
  const p2Aff = parentTwo
    ? branchAffinityFor(plannerAffinity, 'p2')
    : { self: 0, grandparentOne: 0, grandparentTwo: 0 };

  const procs = calculateFactorProcs(
    parentOne.record,
    parentTwo ? parentTwo.record : emptyVeteranRecord(),
    p1Aff,
    p2Aff,
    true
  );
  const procByFactor = new Map<number, SparkProcResult>(procs.map((p) => [p.factorId, p]));

  const blueStarsMap = sumMaps(parentOne.blueByFactor, parentTwo?.blueByFactor);
  const whiteStarsMap = sumMaps(parentOne.whiteByFactor, parentTwo?.whiteByFactor);
  const directBlueMap = sumMaps(parentOne.ownBlueByFactor, parentTwo?.ownBlueByFactor);
  const directPinkMap = sumMaps(parentOne.ownPinkByFactor, parentTwo?.ownPinkByFactor);
  const directWhiteMap = sumMaps(parentOne.ownWhiteByFactor, parentTwo?.ownWhiteByFactor);

  const blueStarsTotal = parentOne.blueStarsTotal + (parentTwo?.blueStarsTotal ?? 0);
  const whiteTotalStars = parentOne.whiteStarsTotal + (parentTwo?.whiteStarsTotal ?? 0);
  const directBlueStars =
    (parentOne.self.ownBlue?.stars ?? 0) + (parentTwo?.self.ownBlue?.stars ?? 0);
  const directPinkStars =
    (parentOne.self.ownPink?.stars ?? 0) + (parentTwo?.self.ownPink?.stars ?? 0);
  const directWhiteStars = parentOne.ownWhiteStars + (parentTwo?.ownWhiteStars ?? 0);
  let directGreenStars = 0;
  for (const stars of parentOne.ownGreenByFactor.values()) directGreenStars += stars;
  if (parentTwo) {
    for (const stars of parentTwo.ownGreenByFactor.values()) directGreenStars += stars;
  }

  const blueBreakdown: LineageFactorChip[] = [...blueStarsMap.entries()]
    .map(([id, stars]) => ({ id, name: factorName(id), stars }))
    .sort((a, b) => b.stars - a.stars);

  const maxBlueStars = parentTwo ? 18 : 9;
  const maxDirectStars = parentTwo ? 6 : 3;
  const targetBlueStars =
    targets.blue.length > 0
      ? targets.blue.reduce((sum, id) => sum + (blueStarsMap.get(id) ?? 0), 0)
      : blueStarsTotal;
  const directTargetBlueStars =
    targets.blue.length > 0
      ? targets.blue.reduce((sum, id) => sum + (directBlueMap.get(id) ?? 0), 0)
      : directBlueStars;
  const directTargetPinkStars =
    targets.pink.length > 0
      ? targets.pink.reduce((sum, id) => sum + (directPinkMap.get(id) ?? 0), 0)
      : directPinkStars;

  const targetBreakdown: LineageTargetBreakdown[] = [];
  for (const { tone, all, own } of TARGET_MAPS) {
    for (const id of targets[tone]) {
      const proc = procByFactor.get(id);
      targetBreakdown.push({
        factorId: id,
        name: factorName(id),
        tone,
        stars: (parentOne[all].get(id) ?? 0) + (parentTwo?.[all].get(id) ?? 0),
        carriers:
          tone === 'white'
            ? (parentOne.whiteCopiesByFactor.get(id) ?? 0) +
              (parentTwo?.whiteCopiesByFactor.get(id) ?? 0)
            : (proc?.copies ?? 0),
        directStars: (parentOne[own].get(id) ?? 0) + (parentTwo?.[own].get(id) ?? 0),
        directCarriers: directCarriersFor(id, parentOne[own], parentTwo?.[own]),
        chancePct: proc?.atLeastOne ?? 0,
        wanted: true
      });
    }
  }

  let pinkOddsPct = 0;
  let pinkHeadlineLabel = '';
  if (targets.pink.length > 0) {
    const pinkTargets = targetBreakdown.filter((item) => item.tone === 'pink');
    pinkOddsPct =
      pinkTargets.reduce((sum, item) => sum + item.chancePct, 0) / Math.max(1, pinkTargets.length);
    const primary = [...pinkTargets].sort((a, b) => b.chancePct - a.chancePct)[0];
    pinkHeadlineLabel =
      pinkTargets.length > 1 ? `Avg (${pinkTargets.length} pink)` : (primary?.name ?? '');
  } else {
    const bestPink = procs
      .filter((p) => p.type === 1)
      .sort((a, b) => b.atLeastOne - a.atLeastOne)[0];
    if (bestPink) {
      pinkOddsPct = bestPink.atLeastOne;
      pinkHeadlineLabel = bestPink.name;
    }
  }

  let greenMatchedCount = 0;
  let directGreenMatchedCount = 0;
  let goodWhiteCount = 0;
  let sharedWhiteCount = 0;
  let whiteCopies = 0;
  let directGoodWhiteCount = 0;
  let expectedWhiteProcs = 0;
  for (const item of targetBreakdown) {
    if (item.stars <= 0) continue;

    if (item.tone === 'green') {
      greenMatchedCount++;
      if (item.directStars > 0) directGreenMatchedCount++;
    } else if (item.tone === 'white') {
      goodWhiteCount++;
      if (item.carriers >= 2) sharedWhiteCount++;
      whiteCopies += item.carriers;
      if (item.directStars > 0) directGoodWhiteCount++;
      expectedWhiteProcs += item.chancePct / 100;
    }
  }

  const allWhiteProcs = procs.filter((p) => p.type !== 0 && p.type !== 1 && p.type !== 5);
  const hasWhite = targets.white.length > 0;
  const whiteMatchedCount = hasWhite ? goodWhiteCount : allWhiteProcs.length;
  const directWhiteMatchedCount = hasWhite ? directGoodWhiteCount : directWhiteMap.size;
  if (!hasWhite) {
    for (const item of allWhiteProcs) {
      if (item.copies >= 2) sharedWhiteCount++;
      whiteCopies += item.copies;
      expectedWhiteProcs += item.atLeastOne / 100;
    }
  }

  allWhiteProcs.sort((a, b) =>
    goal === 'loop'
      ? b.copies - a.copies || b.atLeastOne - a.atLeastOne
      : b.atLeastOne - a.atLeastOne
  );
  const whiteBreakdown = (proc: SparkProcResult): LineageTargetBreakdown => ({
    factorId: proc.factorId,
    name: proc.name,
    tone: 'white',
    stars: whiteStarsMap.get(proc.factorId) ?? 0,
    carriers: proc.copies,
    directStars: directWhiteMap.get(proc.factorId) ?? 0,
    directCarriers: directCarriersFor(
      proc.factorId,
      parentOne.ownWhiteByFactor,
      parentTwo?.ownWhiteByFactor
    ),
    chancePct: proc.atLeastOne,
    wanted: targets.whiteIds.has(proc.factorId)
  });
  const topWhiteProcs = allWhiteProcs.slice(0, 12).map(whiteBreakdown);
  const searchIds = targets.search?.whiteIds;
  const found = searchIds?.size
    ? allWhiteProcs.find((proc) => searchIds.has(proc.factorId))
    : undefined;

  const toneOrder: Record<LineageTargetBreakdown['tone'], number> = {
    blue: 0,
    pink: 1,
    green: 2,
    white: 3
  };
  targetBreakdown.sort((a, b) => {
    if (a.tone !== b.tone) return toneOrder[a.tone] - toneOrder[b.tone];
    if (goal === 'loop') {
      const depth =
        a.tone === 'white' ? b.carriers - a.carriers : b.directCarriers - a.directCarriers;
      if (depth) return depth;
    }

    return b.chancePct - a.chancePct || b.stars - a.stars;
  });

  const affinityCap = parentTwo ? 320 : 150;
  const loop = goal === 'loop';
  const whiteNorm = whiteFit({
    goal,
    matches: whiteMatchedCount,
    copies: whiteCopies,
    expected: expectedWhiteProcs,
    slots: parentTwo ? 6 : 3,
    targets: targets.white.length
  });

  const fit = lineageScore({
    targets,
    parents: parentTwo ? 2 : 1,
    affinity: (100 * affinityTotal) / affinityCap,
    blue: 100 * (loop ? directTargetBlueStars / maxDirectStars : targetBlueStars / maxBlueStars),
    pink: loop ? (100 * directTargetPinkStars) / maxDirectStars : pinkOddsPct,
    white: whiteNorm,
    directGreenMatches: directGreenMatchedCount
  });

  return {
    id: parentTwo
      ? `${parentOne.parent.pickerId}::${parentTwo.parent.pickerId}`
      : parentOne.parent.pickerId,
    mode,
    goal,
    parentOne,
    parentTwo,
    ...fit,
    affinityTotal,
    affinityBase,
    affinityG1,
    affinityLink,
    affinityBreakdown: plannerAffinity,
    pinkOddsPct,
    pinkHeadlineLabel,
    blueStarsTotal,
    targetBlueStars,
    blueBreakdown,
    whiteMatchedCount,
    sharedWhiteCount,
    goodWhiteCount,
    directGoodWhiteCount,
    greenMatchedCount,
    directGreenMatchedCount,
    directGreenStars,
    whiteTotalStars,
    whiteCopies,
    expectedWhiteProcs,
    directBlueStars,
    directTargetBlueStars,
    directPinkStars,
    directTargetPinkStars,
    directWhiteStars,
    directWhiteMatchedCount,
    targetBreakdown,
    topWhiteProcs,
    searchedWhite: found ? whiteBreakdown(found) : undefined,
    borrowTrainerName: parentTwo?.borrowTrainerName ?? parentOne.borrowTrainerName,
    borrowTrainerId: parentTwo?.borrowTrainerId ?? parentOne.borrowTrainerId,
    borrowFollowers: parentTwo?.borrowFollowers ?? parentOne.borrowFollowers,
    isFollowedFriend: Boolean(parentTwo?.isFollowedFriend || parentOne.isFollowedFriend)
  };
}

function quickBranchHeuristic(
  branch: LineageBranchSummary,
  traineeBaseId: number,
  targets: PreparedTargets,
  engine: VeteranAffinityEngine,
  goal: LineageGoal
): number {
  const baseAff = engine.pair(traineeBaseId, branch.baseCharaId);
  if (goal === 'loop') {
    const ownBlueHit = targets.untargeted
      ? (branch.self.ownBlue?.stars ?? 0) * 0.6
      : targets.blue.reduce((sum, id) => sum + (branch.ownBlueByFactor.get(id) ?? 0), 0);
    const ownPinkHit = targets.untargeted
      ? (branch.self.ownPink?.stars ?? 0) * 0.5
      : targets.pink.reduce((sum, id) => sum + (branch.ownPinkByFactor.get(id) ?? 0), 0);
    return baseAff * 0.7 + ownBlueHit * 9 + ownPinkHit * 10;
  }

  const blueHit = targets.untargeted
    ? branch.blueStarsTotal * 0.35
    : targets.blue.reduce((sum, id) => sum + (branch.blueByFactor.get(id) ?? 0), 0);
  const pinkHit = targets.untargeted
    ? branch.pinkStarsTotal * 0.3
    : targets.pink.reduce((sum, id) => sum + (branch.pinkByFactor.get(id) ?? 0), 0);
  const whiteHit = targets.untargeted
    ? Math.min(24, branch.whiteStarsTotal) * 0.35
    : targets.white.reduce((sum, id) => sum + (branch.whiteByFactor.get(id) ?? 0), 0);
  return (
    baseAff * 0.8 + blueHit * 4 + pinkHit * 6 + whiteHit * (targets.white.length > 0 ? 7.5 : 2.5)
  );
}

function prepareBranches({
  parents,
  traineeCardId,
  targets,
  engine,
  maxPool,
  goal,
  locked
}: {
  parents: readonly SelectableParent[];
  traineeCardId: number;
  targets: PreparedTargets;
  engine: VeteranAffinityEngine;
  maxPool: number;
  goal: LineageGoal;
  locked?: LineageBranchSummary | null;
}): LineageBranchSummary[] {
  const traineeBaseId = Math.floor(traineeCardId / 100);
  const branches: LineageBranchSummary[] = [];
  for (const parent of parents) {
    if (parent.pickerId === locked?.parent.pickerId) continue;

    const summary = summarizeParentBranch(parent);
    if (!summary || summary.baseCharaId === traineeBaseId) continue;
    if (locked?.baseCharaId != null && summary.baseCharaId === locked.baseCharaId) continue;

    branches.push(summary);
  }

  if (branches.length <= maxPool) return branches;

  const ranked = branches.map((branch) => {
    const directGreen = targets.green.find((id) => branch.ownGreenByFactor.has(id));
    let greens = 0;
    for (const id of targets.green) {
      if (branch.greenByFactor.has(id)) greens++;
    }

    let searchStrength = 0;
    let distinct = 0;
    let copies = 0;
    for (const [id, count] of branch.whiteCopiesByFactor) {
      if (targets.search?.whiteIds.has(id)) {
        // Pair affinity is unknown until both branches are scored.
        const strength = goal === 'loop' ? count : (branch.whiteByFactor.get(id) ?? 0);
        searchStrength = Math.max(searchStrength, strength);
      }

      if (!targets.untargeted && !targets.whiteIds.has(id)) continue;
      if (!locked?.whiteByFactor.has(id)) distinct++;
      copies += count;
    }

    return {
      branch,
      searchStrength,
      searchMatch: targets.search?.matches(branch) ?? false,
      directGreen,
      greens,
      whiteFit: goal === 'loop' ? copies + (copies - distinct) : distinct,
      score: quickBranchHeuristic(branch, traineeBaseId, targets, engine, goal)
    };
  });

  ranked.sort(
    (a, b) =>
      b.searchStrength - a.searchStrength ||
      Number(b.searchMatch) - Number(a.searchMatch) ||
      Number(b.directGreen !== undefined) - Number(a.directGreen !== undefined) ||
      b.whiteFit - a.whiteFit ||
      b.greens - a.greens ||
      b.score - a.score
  );

  // Many copies of one outfit must not crowd out the other wanted unique or its eligible partner.
  const shortlist = new Set<LineageBranchSummary>();
  const missing = new Set(targets.green);
  for (const { branch, directGreen } of ranked) {
    if (directGreen !== undefined && missing.delete(directGreen)) shortlist.add(branch);
    if (!missing.size || shortlist.size === maxPool) break;
  }

  const first = ranked[0]?.branch;
  if (first && shortlist.size < maxPool) {
    shortlist.add(first);
    const partner = ranked.find((entry) => entry.branch.baseCharaId !== first.baseCharaId);
    if (partner && shortlist.size < maxPool) shortlist.add(partner.branch);
  }

  for (const { branch } of ranked) {
    if (shortlist.size === maxPool) break;
    shortlist.add(branch);
  }

  return [...shortlist];
}

function lockedBranch(parents: readonly SelectableParent[], id?: string | null) {
  if (!id) return null;
  const parent = parents.find((entry) => entry.pickerId === id);
  return parent ? summarizeParentBranch(parent) : null;
}

function searchStrength(candidate: LineageCandidate) {
  const match = candidate.searchedWhite;
  if (!match) return 0;
  return candidate.goal === 'loop' ? match.carriers : match.chancePct;
}

function fitDifference(a: LineageCandidate, b: LineageCandidate) {
  return searchStrength(a) - searchStrength(b) || a.score - b.score;
}

function collectCandidates(input: {
  mode: LineageSearchMode;
  targets: PreparedTargets;
  traineeCardId: number;
  goal: LineageGoal;
  affinity: LineageAffinityContext;
  locked?: LineageBranchSummary | null;
  limit: number;
}) {
  const { locked, limit, ...context } = input;
  const { search } = context.targets;
  const scored: LineageCandidate[] = [];

  function consider(parentOne: LineageBranchSummary, parentTwo: LineageBranchSummary | null) {
    if (parentOne.baseCharaId != null && parentOne.baseCharaId === parentTwo?.baseCharaId) return;

    if (search) {
      const firstMatches = parentOne !== locked && search.matches(parentOne);
      const secondMatches = parentTwo && parentTwo !== locked && search.matches(parentTwo);
      if (!firstMatches && !secondMatches) return;
    }

    scored.push(evaluateCandidate({ ...context, parentOne, parentTwo }));
  }

  function results() {
    scored.sort((a, b) => fitDifference(b, a) || b.affinityTotal - a.affinityTotal);
    return { candidates: scored.slice(0, limit), evaluatedPairs: scored.length };
  }

  return { consider, results };
}

export function rankLocalLineagePairs(params: {
  traineeCardId: number;
  veterans: readonly SelectableParent[];
  targets: LineageTargets;
  affinity: LineageAffinityContext;
  goal?: LineageGoal;
  search?: LineageSearch;
  lockedParentOneId?: string | null;
  lockedParentTwo?: LineageBranchSummary | null;
  limit?: number;
}): { candidates: LineageCandidate[]; evaluatedPairs: number } {
  const { traineeCardId, veterans, affinity, goal = 'run', lockedParentOneId, limit = 50 } = params;
  const targets = prepareTargets(params.targets, params.search);
  const locked = params.lockedParentTwo ?? lockedBranch(veterans, lockedParentOneId);
  const pool = prepareBranches({
    parents: veterans,
    traineeCardId,
    targets,
    engine: affinity.engine,
    maxPool: 42,
    goal,
    locked
  });

  const ranking = collectCandidates({
    mode: 'local-pairs',
    traineeCardId,
    targets,
    goal,
    affinity,
    locked,
    limit
  });
  for (const [index, branch] of pool.entries()) {
    if (params.lockedParentTwo) {
      ranking.consider(branch, params.lockedParentTwo);
    } else if (locked) {
      ranking.consider(locked, branch);
    } else {
      for (let other = index + 1; other < pool.length; other++) {
        const partner = pool[other];
        if (partner) ranking.consider(branch, partner);
      }
    }
  }

  return ranking.results();
}

export function rankFollowedFriendPairs(params: {
  traineeCardId: number;
  localVeterans: readonly SelectableParent[];
  followedRentals: readonly FollowedFriendRental[];
  targets: LineageTargets;
  affinity: LineageAffinityContext;
  goal?: LineageGoal;
  search?: LineageSearch;
  lockedParentOneId?: string | null;
  limit?: number;
}): { candidates: LineageCandidate[]; evaluatedPairs: number } {
  const {
    traineeCardId,
    localVeterans,
    followedRentals,
    affinity,
    goal = 'run',
    lockedParentOneId,
    limit = 60
  } = params;
  const targets = prepareTargets(params.targets, params.search);
  const traineeBaseId = Math.floor(traineeCardId / 100);
  const locked = lockedBranch(localVeterans, lockedParentOneId);
  const leftPool = locked
    ? [locked]
    : prepareBranches({
        parents: localVeterans,
        traineeCardId,
        targets,
        engine: affinity.engine,
        maxPool: 18,
        goal
      });

  const friendBranches: LineageBranchSummary[] = [];
  for (const rental of followedRentals) {
    if (!rental.isFollowed) continue;
    const parent = followedFriendToParent(rental);
    const summary = summarizeParentBranch(parent, {
      trainerName: rental.trainerName,
      trainerId: rental.trainerViewerId,
      followers: rental.followerCount ?? undefined,
      supportCardId: rental.supportCardId ?? undefined,
      isFollowed: true
    });
    if (!summary) continue;
    if (summary.baseCharaId !== null && summary.baseCharaId === traineeBaseId) continue;
    friendBranches.push(summary);
  }

  const ranking = collectCandidates({
    mode: 'followed-friends',
    traineeCardId,
    targets,
    goal,
    affinity,
    locked,
    limit
  });
  for (const rental of friendBranches) {
    if (!leftPool.length) ranking.consider(rental, null);
    for (const parent of leftPool) ranking.consider(parent, rental);
  }

  return ranking.results();
}

export function rankRemoteBorrowPairs(params: {
  traineeCardId: number;
  localVeterans: readonly SelectableParent[];
  borrowRecords: readonly InheritanceRecord[];
  targets: LineageTargets;
  affinity: LineageAffinityContext;
  goal?: LineageGoal;
  search?: LineageSearch;
  lockedParentOneId?: string | null;
  limit?: number;
}): { candidates: LineageCandidate[]; evaluatedPairs: number } {
  const {
    traineeCardId,
    localVeterans,
    borrowRecords,
    affinity,
    goal = 'run',
    lockedParentOneId,
    limit = 60
  } = params;
  const targets = prepareTargets(params.targets, params.search);
  const traineeBaseId = Math.floor(traineeCardId / 100);
  const locked = lockedBranch(localVeterans, lockedParentOneId);
  const leftPool = locked
    ? [locked]
    : prepareBranches({
        parents: localVeterans,
        traineeCardId,
        targets,
        engine: affinity.engine,
        maxPool: 16,
        goal
      });

  const borrowBranches: LineageBranchSummary[] = [];
  for (const record of borrowRecords) {
    const parent = inheritanceParent(record, 'partner');
    const summary = summarizeParentBranch(parent, {
      trainerName: record.trainerName,
      trainerId: record.accountId,
      followers: record.followerCount,
      supportCardId: record.supportCardId
    });
    if (!summary) continue;
    if (summary.baseCharaId !== null && summary.baseCharaId === traineeBaseId) continue;
    borrowBranches.push(summary);
  }

  const ranking = collectCandidates({
    mode: 'remote-borrow',
    traineeCardId,
    targets,
    goal,
    affinity,
    locked,
    limit
  });
  for (const rental of borrowBranches) {
    if (!leftPool.length) ranking.consider(rental, null);
    for (const parent of leftPool) ranking.consider(parent, rental);
  }

  return ranking.results();
}

export function rankSingleParentBranches(params: {
  traineeCardId: number;
  veterans: readonly SelectableParent[];
  targets: LineageTargets;
  affinity: LineageAffinityContext;
  goal?: LineageGoal;
  search?: LineageSearch;
  limit?: number;
}): LineageCandidate[] {
  const { traineeCardId, veterans, affinity, goal = 'run', limit = 60 } = params;
  const targets = prepareTargets(params.targets, params.search);
  const pool = prepareBranches({
    parents: veterans,
    traineeCardId,
    targets,
    engine: affinity.engine,
    maxPool: 120,
    goal
  });
  const ranking = collectCandidates({
    mode: 'single-parents',
    traineeCardId,
    targets,
    goal,
    affinity,
    limit
  });
  for (const branch of pool) ranking.consider(branch, null);

  return ranking.results().candidates;
}

export function sortLineageCandidates(
  candidates: readonly LineageCandidate[],
  sortKey: LineageSortKey,
  direction: 'ascending' | 'descending'
): LineageCandidate[] {
  const dir = direction === 'ascending' ? 1 : -1;
  const wantedGreens =
    sortKey === 'green' && candidates[0]?.targetBreakdown.some((row) => row.tone === 'green');
  const greenCount = (candidate: LineageCandidate) =>
    wantedGreens ? candidate.directGreenMatchedCount : candidate.directGreenStars;

  return [...candidates].sort((a, b) => {
    const isLoop = a.goal === 'loop';
    let diff = 0;
    if (sortKey === 'pink') {
      diff = isLoop
        ? a.directTargetPinkStars - b.directTargetPinkStars || a.directPinkStars - b.directPinkStars
        : a.pinkOddsPct - b.pinkOddsPct;
    } else if (sortKey === 'affinity') {
      diff = a.affinityTotal - b.affinityTotal;
    } else if (sortKey === 'blue') {
      diff = isLoop
        ? a.directTargetBlueStars - b.directTargetBlueStars || a.directBlueStars - b.directBlueStars
        : a.targetBlueStars - b.targetBlueStars || a.blueStarsTotal - b.blueStarsTotal;
    } else if (sortKey === 'green') {
      diff = greenCount(a) - greenCount(b) || a.greenMatchedCount - b.greenMatchedCount;
    } else if (sortKey === 'whites') {
      diff = isLoop
        ? a.sharedWhiteCount - b.sharedWhiteCount ||
          a.whiteCopies - b.whiteCopies ||
          b.whiteMatchedCount - a.whiteMatchedCount
        : a.whiteMatchedCount - b.whiteMatchedCount || a.expectedWhiteProcs - b.expectedWhiteProcs;
    } else {
      diff = fitDifference(a, b);
    }
    return diff * dir || b.score - a.score;
  });
}

export function buildBorrowSearchFilters(params: {
  traineeCardId: number;
  targets: LineageTargets;
  goal?: LineageGoal;
  lockedParentOne?: SelectableParent | null;
  relaxed?: boolean;
}): InheritanceSearchFilters {
  const { traineeCardId, targets, lockedParentOne, relaxed = false } = params;
  const filters = emptyInheritanceFilters();
  filters.playerCharaId = traineeCardId;
  filters.sortBy =
    targets.priority === 'whites'
      ? 'white_stars_sum'
      : targets.priority === 'blue'
        ? 'blue_stars_sum'
        : targets.priority === 'pink'
          ? 'pink_stars_sum'
          : 'affinity_score';
  filters.sortOrder = 'desc';

  if (lockedParentOne?.card_id) {
    filters.p2MainCharaId = lockedParentOne.card_id;
    filters.p2WinSaddle = lockedParentOne.win_saddle_id_array ?? [];
  }

  const locked = lockedParentOne ? summarizeParentBranch(lockedParentOne) : null;
  const white = whiteTargetIds(targets);
  filters.optionalWhite = white
    .filter((id) => params.goal === 'loop' || !locked?.whiteByFactor.has(id))
    .map((factorId) => ({ factorId, minimumStars: 1 }));

  if (relaxed) return filters;

  // An outfit's green factor is its card ID followed by a zero. The same character cannot fill two slots.
  const availableGreens = [...new Set(targets.green)].filter((id) => {
    const character = Math.floor(id / 1000);
    if (character === Math.floor(traineeCardId / 100) || character === locked?.baseCharaId)
      return false;
    return !locked?.ownGreenByFactor.has(id);
  });

  if (availableGreens.length) {
    filters.mainGreen = availableGreens.map((factorId, index) => ({
      factorId,
      minimumStars: 1,
      ...(index ? { operator: 'or' as const } : {})
    }));
    return filters;
  }

  const [blue] = targets.blue;
  const [pink] = targets.pink;
  if (blue !== undefined && targets.blue.length === 1)
    filters.blue = [{ factorId: blue, minimumStars: 6 }];
  if (pink !== undefined && targets.pink.length === 1)
    filters.pink = [{ factorId: pink, minimumStars: 3 }];

  return filters;
}

function recordSparks(factors: ReadonlyArray<{ id: number; level: number }>): PlannerSpark[] {
  return factors.map((factor) => {
    const meta = factorMetadata(factor.id);
    return {
      factorId: factor.id,
      name: meta?.text ?? `Factor ${factor.id}`,
      type: meta?.type ?? 3,
      level: factor.level
    };
  });
}

export function buildLineagePlannerUrl(
  traineeCardId: number,
  candidate: LineageCandidate,
  singleSlot: 'p1' | 'p2' = 'p1'
): string {
  const nodes = emptyPlannerNodes();
  nodes.target.characterId = traineeCardId;

  const populate = (side: 'p1' | 'p2', branch: LineageBranchSummary) => {
    nodes[side].characterId = branch.self.cardId;
    nodes[side].sparks = recordSparks(branch.record.factors);
    nodes[side].winSaddleIds = branch.self.winSaddleIds;
    const [slot1, slot2] = GRANDPARENT_SLOTS[side];
    const gp1Rec = branch.record.parents.find((p) => p.positionId === 10);
    const gp2Rec = branch.record.parents.find((p) => p.positionId === 20);
    if (gp1Rec) {
      nodes[slot1.position].characterId = branch.gp1?.cardId ?? gp1Rec.cardId ?? null;
      nodes[slot1.position].sparks = recordSparks(gp1Rec.factors);
      nodes[slot1.position].winSaddleIds = branch.gp1?.winSaddleIds ?? [];
    }
    if (gp2Rec) {
      nodes[slot2.position].characterId = branch.gp2?.cardId ?? gp2Rec.cardId ?? null;
      nodes[slot2.position].sparks = recordSparks(gp2Rec.factors);
      nodes[slot2.position].winSaddleIds = branch.gp2?.winSaddleIds ?? [];
    }
  };

  if (candidate.parentTwo) {
    populate('p1', candidate.parentOne);
    populate('p2', candidate.parentTwo);
  } else {
    populate(singleSlot, candidate.parentOne);
  }

  const share = buildShareState(nodes);
  if (!share) return '/lineage-planner';
  return `/lineage-planner?tree=${encodeURIComponent(encodeShareState(share))}`;
}
