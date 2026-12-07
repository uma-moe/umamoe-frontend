import type { AptitudeGradeValue } from '@/components/game/AptitudeGrade.svelte';
import { CAREER_STAT_LABELS } from '@/components/game/career-types';
import { scenarioLogo, skillIcon } from '@/lib/game-assets/art-links';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type { LiveCareerFactorsPayload } from '../companion-live-state';
import type { RawAptitudeValues } from './career-planner';
import type { MasterFactorEntry } from './local-master';

export type SparkPriorityMode = 'balanced' | 'blue' | 'pink' | 'whites';

export type PinkAptitudeKey =
  'turf' | 'dirt' | 'sprint' | 'mile' | 'medium' | 'long' | 'front' | 'pace' | 'late' | 'end';

export const PINK_APTITUDE_LABELS: Record<PinkAptitudeKey, string> = {
  turf: 'Turf',
  dirt: 'Dirt',
  sprint: 'Sprint',
  mile: 'Mile',
  medium: 'Medium',
  long: 'Long',
  front: 'Front',
  pace: 'Pace',
  late: 'Late',
  end: 'End'
};

const PINK_BASE_TO_KEY: Record<number, PinkAptitudeKey> = {
  11: 'turf',
  12: 'dirt',
  21: 'front',
  22: 'pace',
  23: 'late',
  24: 'end',
  31: 'sprint',
  32: 'mile',
  33: 'medium',
  34: 'long'
};

const BLUE_STAT_NAMES = ['Speed', 'Stamina', 'Power', 'Guts', 'Wit'] as const;

export interface DecodedSparkFactor {
  id: number;
  name: string;
  color: 'blue' | 'pink' | 'green' | 'white';
  stars: 1 | 2 | 3;
  statIndex?: 0 | 1 | 2 | 3 | 4;
  aptitudeKey?: PinkAptitudeKey;
  whiteKind?: 'skill' | 'race' | 'scenario';
  icon?: string;
}

export interface DecodedSparkRoll {
  blue: DecodedSparkFactor | null;
  pink: DecodedSparkFactor | null;
  green: DecodedSparkFactor | null;
  whites: DecodedSparkFactor[];
  whiteCount: number;
  whiteStarTotal: number;
}

export interface LiveSparkStatTier {
  statIndex: 0 | 1 | 2 | 3 | 4;
  shortLabel: string;
  value: number;
  tier: 'low' | 'mid' | 'high';
  threeStarChancePct: number;
  nextThreshold: 600 | 1100 | null;
  deficit: number;
}

export interface LiveSparkReadiness {
  any3StarBluePct: number;
  any2PlusBluePct: number;
  perStatTiers: LiveSparkStatTier[];
  closestNudge: {
    shortLabel: string;
    target: 600 | 1100;
    deficit: number;
    gainPct: number;
  } | null;
  eligiblePinkKeys: PinkAptitudeKey[];
  pinkPerAptPct: number;
  expectedWhites: number;
  whiteCandidateCount: number;
}

export interface SparkRerollTargets {
  priority: SparkPriorityMode;
  wantedBlueStats: ReadonlySet<number>;
  wantedPinkKeys: ReadonlySet<PinkAptitudeKey>;
}

export interface SparkWhiteCountBucket {
  count: number;
  label: string;
  pct: number;
  isOriginal: boolean;
}

export interface SparkRerollOddsResult {
  current: DecodedSparkRoll;
  eligiblePinkKeys: PinkAptitudeKey[];
  betterOverallPct: number;
  betterBluePct: number;
  any3StarBluePct: number;
  wanted3StarBluePct: number;
  betterPinkPct: number;
  targetPinkHitPct: number;
  moreWhitesPct: number;
  moreWhiteStarsPct: number;
  expectedWhites: number;
  whiteCandidateCount: number;
  whiteCountBuckets: SparkWhiteCountBucket[];
  verdict: 'reroll' | 'borderline' | 'keep';
  verdictLabel: string;
  summary: string;
  currentCompositeScore: number;
  expectedCompositeScore: number;
}

export interface SparkRollComparison {
  original: DecodedSparkRoll;
  reroll: DecodedSparkRoll;
  originalScore: number;
  rerollScore: number;
  winner: 'original' | 'reroll' | 'tie';
  blueDeltaStars: number;
  whiteDeltaCount: number;
  whiteDeltaStars: number;
  summary: string;
}

function clampStars(raw: number): 1 | 2 | 3 {
  if (raw >= 3) return 3;
  if (raw === 2) return 2;
  return 1;
}

function findCatalogSkill(
  factorId: number,
  name: string | undefined,
  skillsCatalog?: ReadonlyMap<number, SkillData>
): SkillData | undefined {
  if (!skillsCatalog || skillsCatalog.size === 0) return undefined;
  const base = Math.floor(factorId / 100);
  const direct =
    skillsCatalog.get(base) ?? skillsCatalog.get(base * 10 + 2) ?? skillsCatalog.get(base * 10 + 1);
  if (direct) return direct;
  if (!name) return undefined;
  const target = name.trim().toLowerCase();
  for (const skill of skillsCatalog.values()) {
    if (skill.name.trim().toLowerCase() === target) return skill;
  }
  return undefined;
}

function scenarioIconForSpark(factorId: number, name: string | undefined): string | undefined {
  const lower = (name ?? '').toLowerCase();
  if (lower.includes('ura')) return scenarioLogo(1);
  if (lower.includes('unity') || lower.includes('aoharu')) return scenarioLogo(2);
  if (lower.includes('grand live')) return scenarioLogo(3);
  if (lower.includes('trackblazer') || lower.includes('new track') || lower.includes('climax')) {
    return scenarioLogo(4);
  }
  if (lower.includes('grandmasters') || lower.includes('grand masters')) return scenarioLogo(5);
  if (lower.includes("l'arc") || lower.includes('larc')) return scenarioLogo(6);
  if (lower.includes('u.a.f') || lower.includes('uaf')) return scenarioLogo(7);
  if (factorId >= 3_000_000 && factorId < 3_001_000) {
    const inferredId = Math.floor((factorId - 3_000_000) / 100);
    if (inferredId >= 1 && inferredId <= 9) return scenarioLogo(inferredId);
  }
  return undefined;
}

export function decodeFactorId(
  factorId: number,
  factorsCatalog?: ReadonlyMap<number, MasterFactorEntry>,
  skillsCatalog?: ReadonlyMap<number, SkillData>
): DecodedSparkFactor {
  const meta = factorsCatalog?.get(factorId);
  const rawStars =
    meta && meta.rarity >= 1 && meta.rarity <= 3 ? meta.rarity : factorId % 100 || factorId % 10;
  const stars = clampStars(rawStars);

  const isBlue = meta ? meta.factorType === 1 : factorId >= 100 && factorId < 600;
  if (isBlue) {
    const statIdx = Math.max(0, Math.min(4, Math.floor(factorId / 100) - 1)) as 0 | 1 | 2 | 3 | 4;
    return {
      id: factorId,
      name: meta?.name || BLUE_STAT_NAMES[statIdx] || `Stat ${statIdx + 1}`,
      color: 'blue',
      stars,
      statIndex: statIdx
    };
  }

  const pinkBase = Math.floor(factorId / 100);
  const isPink = meta ? meta.factorType === 2 : pinkBase in PINK_BASE_TO_KEY;
  if (isPink) {
    const aptKey = PINK_BASE_TO_KEY[pinkBase];
    return {
      id: factorId,
      name: meta?.name || (aptKey ? PINK_APTITUDE_LABELS[aptKey] : `Aptitude ${factorId}`),
      color: 'pink',
      stars,
      aptitudeKey: aptKey
    };
  }

  const isGreen = meta ? meta.factorType === 3 : factorId >= 10_000_000 && factorId < 20_000_000;
  if (isGreen) {
    const matched = findCatalogSkill(factorId, meta?.name, skillsCatalog);
    return {
      id: factorId,
      name: meta?.name || matched?.name || 'Unique Skill',
      color: 'green',
      stars,
      icon: skillIcon(matched?.icon)
    };
  }

  let whiteKind: DecodedSparkFactor['whiteKind'] = 'skill';
  if (meta?.factorType === 5 || (factorId >= 1_000_000 && factorId < 2_000_000)) {
    whiteKind = 'race';
  } else if (
    meta?.factorType === 6 ||
    meta?.factorType === 7 ||
    (factorId >= 3_000_000 && factorId < 5_000_000)
  ) {
    whiteKind = 'scenario';
  }

  const matchedSkill =
    whiteKind === 'skill' ? findCatalogSkill(factorId, meta?.name, skillsCatalog) : undefined;
  const resolvedIcon =
    whiteKind === 'skill'
      ? skillIcon(matchedSkill?.icon)
      : whiteKind === 'scenario'
        ? scenarioIconForSpark(factorId, meta?.name)
        : undefined;

  return {
    id: factorId,
    name: meta?.name || matchedSkill?.name || `Spark #${factorId}`,
    color: 'white',
    stars,
    whiteKind,
    icon: resolvedIcon
  };
}

export function decodeFactorRoll(
  factorIds: readonly number[],
  factorsCatalog?: ReadonlyMap<number, MasterFactorEntry>,
  skillsCatalog?: ReadonlyMap<number, SkillData>
): DecodedSparkRoll {
  let blue: DecodedSparkFactor | null = null;
  let pink: DecodedSparkFactor | null = null;
  let green: DecodedSparkFactor | null = null;
  const whites: DecodedSparkFactor[] = [];

  for (const id of factorIds) {
    if (!Number.isFinite(id) || id <= 0) continue;
    const decoded = decodeFactorId(Math.trunc(id), factorsCatalog, skillsCatalog);
    if (decoded.color === 'blue' && !blue) {
      blue = decoded;
    } else if (decoded.color === 'pink' && !pink) {
      pink = decoded;
    } else if (decoded.color === 'green' && !green) {
      green = decoded;
    } else if (decoded.color === 'white') {
      whites.push(decoded);
    }
  }

  whites.sort((a, b) => b.stars - a.stars || a.name.localeCompare(b.name));
  const whiteStarTotal = whites.reduce((sum, w) => sum + w.stars, 0);

  return {
    blue,
    pink,
    green,
    whites,
    whiteCount: whites.length,
    whiteStarTotal
  };
}

export function blueStarDistribution(statValue: number): readonly [number, number, number] {
  if (statValue >= 1100) return [0.2, 0.7, 0.1];
  if (statValue >= 600) return [0.5, 0.45, 0.05];
  return [0.9, 0.1, 0.0];
}

export function countDistinctG1SparkWins(
  winSaddleIds: readonly number[] | null | undefined,
  g1SaddleGroups?: ReadonlyMap<number, number>
): number {
  if (!winSaddleIds || winSaddleIds.length === 0) return 0;
  if (g1SaddleGroups && g1SaddleGroups.size > 0) {
    const groups = new Set<number>();
    for (const id of winSaddleIds) {
      const groupId = g1SaddleGroups.get(id);
      if (groupId !== undefined && groupId > 0) {
        groups.add(groupId);
      }
    }
    return groups.size;
  }
  const unique = new Set<number>();
  for (const id of winSaddleIds) {
    if (Number.isFinite(id) && id > 0) unique.add(Math.trunc(id));
  }
  return unique.size;
}

export function rankStarDistribution(rankScore: number): readonly [number, number, number] {
  if (rankScore >= 28800) return [0.175, 0.7, 0.125];
  if (rankScore >= 17500) return [0.2, 0.7, 0.1];
  return [0.5, 0.45, 0.05];
}

function isGradeAOrS(grade: AptitudeGradeValue | number): boolean {
  if (typeof grade === 'number') return grade >= 7;
  return grade === 'A' || grade === 'S';
}

export function extractEligiblePinkKeys(
  aptitudes:
    | RawAptitudeValues
    | {
        ground: readonly [number, number];
        distance: readonly [number, number, number, number];
        style: readonly [number, number, number, number];
      }
    | null
): PinkAptitudeKey[] {
  if (!aptitudes) return ['turf', 'medium', 'pace'];
  const out: PinkAptitudeKey[] = [];
  if (isGradeAOrS(aptitudes.ground[0])) out.push('turf');
  if (isGradeAOrS(aptitudes.ground[1])) out.push('dirt');
  const distKeys: readonly PinkAptitudeKey[] = ['sprint', 'mile', 'medium', 'long'];
  for (let i = 0; i < 4; i += 1) {
    if (isGradeAOrS(aptitudes.distance[i]!)) out.push(distKeys[i]!);
  }
  const styleKeys: readonly PinkAptitudeKey[] = ['front', 'pace', 'late', 'end'];
  for (let i = 0; i < 4; i += 1) {
    if (isGradeAOrS(aptitudes.style[i]!)) out.push(styleKeys[i]!);
  }
  return out.length > 0 ? out : ['turf'];
}

export function collectWhiteCandidateProbs(params: {
  skillIds: readonly number[];
  skillsCatalog?: ReadonlyMap<number, SkillData>;
  g1WinCount: number;
  includeScenario?: boolean;
}): number[] {
  const probs: number[] = [];
  const seenSkills = new Set<number>();

  for (const id of params.skillIds) {
    if (id <= 0 || seenSkills.has(id)) continue;
    seenSkills.add(id);
    // Inherited uniques (900xxx) and trainee main uniques (100xxx/110xxx) do not roll as white sparks.
    if (id >= 900000 || (id >= 100000 && id < 200000)) continue;
    const sk = params.skillsCatalog?.get(id);
    if (sk) {
      if (sk.unique || sk.inherited) continue;
      if (sk.gradeValue !== undefined && sk.gradeValue < 0) continue;
      if (sk.name.endsWith('×')) continue;
      if (sk.rarity === 2 || sk.rarity === 6) {
        probs.push(0.4);
      } else if (sk.name.endsWith('◎')) {
        probs.push(0.25);
      } else {
        probs.push(0.2);
      }
    } else {
      probs.push(0.2);
    }
  }

  const safeG1 = Math.max(0, Math.min(25, Math.trunc(params.g1WinCount)));
  for (let i = 0; i < safeG1; i += 1) {
    probs.push(0.2);
  }

  if (params.includeScenario !== false) {
    probs.push(0.2);
  }

  return probs;
}

/** Exact Poisson-binomial distribution over count of acquired white sparks. */
function whiteCountDistribution(probs: readonly number[]): Float64Array {
  let dp = new Float64Array(1);
  dp[0] = 1;
  for (const p of probs) {
    const next = new Float64Array(dp.length + 1);
    const q = 1 - p;
    for (let k = 0; k < dp.length; k += 1) {
      const v = dp[k]!;
      if (v === 0) continue;
      next[k] = next[k]! + v * q;
      next[k + 1] = next[k + 1]! + v * p;
    }
    dp = next;
  }
  return dp;
}

/** Exact discrete distribution over total white spark stars (0..3*N). */
function whiteStarTotalDistribution(
  probs: readonly number[],
  starDist: readonly [number, number, number]
): Float64Array {
  let dp = new Float64Array(1);
  dp[0] = 1;
  const [s1, s2, s3] = starDist;
  for (const p of probs) {
    const next = new Float64Array(dp.length + 3);
    const p0 = 1 - p;
    const p1 = p * s1;
    const p2 = p * s2;
    const p3 = p * s3;
    for (let s = 0; s < dp.length; s += 1) {
      const v = dp[s]!;
      if (v === 0) continue;
      next[s] = next[s]! + v * p0;
      next[s + 1] = next[s + 1]! + v * p1;
      next[s + 2] = next[s + 2]! + v * p2;
      next[s + 3] = next[s + 3]! + v * p3;
    }
    dp = next;
  }
  return dp;
}

function blueQualityScore(
  statIndex: number,
  stars: 1 | 2 | 3,
  targets: SparkRerollTargets
): number {
  const wanted = targets.wantedBlueStats.size === 0 || targets.wantedBlueStats.has(statIndex);
  if (targets.priority === 'blue') {
    if (wanted) return stars === 3 ? 140 : stars === 2 ? 52 : 14;
    return stars === 3 ? 28 : stars === 2 ? 10 : 3;
  }
  if (targets.priority === 'pink') {
    if (wanted) return stars === 3 ? 48 : stars === 2 ? 22 : 6;
    return stars === 3 ? 14 : stars === 2 ? 6 : 2;
  }
  if (targets.priority === 'whites') {
    if (wanted) return stars === 3 ? 44 : stars === 2 ? 20 : 6;
    return stars === 3 ? 14 : stars === 2 ? 6 : 2;
  }
  // Balanced parent farming
  if (wanted) return stars === 3 ? 100 : stars === 2 ? 44 : 14;
  return stars === 3 ? 30 : stars === 2 ? 12 : 4;
}

function pinkQualityScore(
  aptitudeKey: PinkAptitudeKey | undefined,
  stars: 1 | 2 | 3,
  targets: SparkRerollTargets
): number {
  const wanted =
    targets.wantedPinkKeys.size === 0 ||
    (aptitudeKey !== undefined && targets.wantedPinkKeys.has(aptitudeKey));
  if (targets.priority === 'pink') {
    if (wanted) return stars === 3 ? 140 : stars === 2 ? 96 : 56;
    return stars === 3 ? 14 : stars === 2 ? 8 : 3;
  }
  if (targets.priority === 'blue') {
    if (wanted) return stars === 3 ? 24 : stars === 2 ? 14 : 6;
    return stars === 3 ? 6 : stars === 2 ? 3 : 1;
  }
  if (targets.priority === 'whites') {
    if (wanted) return stars === 3 ? 26 : stars === 2 ? 16 : 7;
    return stars === 3 ? 6 : stars === 2 ? 3 : 1;
  }
  // Balanced
  if (wanted) return stars === 3 ? 44 : stars === 2 ? 26 : 12;
  return stars === 3 ? 10 : stars === 2 ? 5 : 2;
}

function whiteStarWeight(priority: SparkPriorityMode): number {
  if (priority === 'whites') return 10;
  if (priority === 'balanced') return 4.5;
  return 2.0;
}

export function scoreDecodedSparkRoll(roll: DecodedSparkRoll, targets: SparkRerollTargets): number {
  const bScore = roll.blue
    ? blueQualityScore(roll.blue.statIndex ?? 0, roll.blue.stars, targets)
    : 0;
  const pScore = roll.pink ? pinkQualityScore(roll.pink.aptitudeKey, roll.pink.stars, targets) : 0;
  const wScore = Math.min(24, roll.whiteStarTotal) * whiteStarWeight(targets.priority);
  return Math.round((bScore + pScore + wScore) * 10) / 10;
}

export function computeLiveSparkReadiness(params: {
  stats: readonly [number, number, number, number, number];
  rawAptitudes: RawAptitudeValues | null;
  learnedSkillIds: readonly number[];
  skillsCatalog?: ReadonlyMap<number, SkillData>;
  g1WinCount?: number;
  winSaddleIds?: readonly number[];
  g1SaddleGroups?: ReadonlyMap<number, number>;
}): LiveSparkReadiness {
  const keys = ['SPD', 'STA', 'PWR', 'GUT', 'WIT'] as const;
  let sum3Star = 0;
  let sum2Plus = 0;
  const perStatTiers: LiveSparkStatTier[] = [];
  let closestNudge: LiveSparkReadiness['closestNudge'] = null;

  for (let i = 0; i < 5; i += 1) {
    const val = Math.max(0, Math.trunc(params.stats[i] ?? 0));
    const [, p2, p3] = blueStarDistribution(val);
    sum3Star += 0.2 * p3;
    sum2Plus += 0.2 * (p2 + p3);

    const tier: LiveSparkStatTier['tier'] = val >= 1100 ? 'high' : val >= 600 ? 'mid' : 'low';
    const nextThreshold: 600 | 1100 | null = val < 600 ? 600 : val < 1100 ? 1100 : null;
    const deficit = nextThreshold !== null ? nextThreshold - val : 0;

    perStatTiers.push({
      statIndex: i as 0 | 1 | 2 | 3 | 4,
      shortLabel: keys[i]!,
      value: val,
      tier,
      threeStarChancePct: Math.round(p3 * 100),
      nextThreshold,
      deficit
    });

    if (nextThreshold !== null && deficit > 0 && deficit <= 140) {
      if (!closestNudge || deficit < closestNudge.deficit) {
        closestNudge = {
          shortLabel: keys[i]!,
          target: nextThreshold,
          deficit,
          gainPct: 1.0
        };
      }
    }
  }

  const eligiblePinkKeys = extractEligiblePinkKeys(params.rawAptitudes);
  const pinkPerAptPct = Math.round((100 / Math.max(1, eligiblePinkKeys.length)) * 10) / 10;
  const effectiveG1Wins =
    params.winSaddleIds !== undefined
      ? countDistinctG1SparkWins(params.winSaddleIds, params.g1SaddleGroups)
      : (params.g1WinCount ?? 0);
  const whiteProbs = collectWhiteCandidateProbs({
    skillIds: params.learnedSkillIds,
    skillsCatalog: params.skillsCatalog,
    g1WinCount: effectiveG1Wins,
    includeScenario: true
  });
  const expectedWhites = Math.round(whiteProbs.reduce((s, p) => s + p, 0) * 10) / 10;

  return {
    any3StarBluePct: Math.round(sum3Star * 1000) / 10,
    any2PlusBluePct: Math.round(sum2Plus * 1000) / 10,
    perStatTiers,
    closestNudge,
    eligiblePinkKeys,
    pinkPerAptPct,
    expectedWhites,
    whiteCandidateCount: whiteProbs.length
  };
}

export function computeSparkRerollOdds(params: {
  factors: LiveCareerFactorsPayload;
  targets: SparkRerollTargets;
  factorsCatalog?: ReadonlyMap<number, MasterFactorEntry>;
  skillsCatalog?: ReadonlyMap<number, SkillData>;
  g1SaddleGroups?: ReadonlyMap<number, number>;
}): SparkRerollOddsResult {
  const { factors, targets } = params;
  const current = decodeFactorRoll(factors.factors, params.factorsCatalog, params.skillsCatalog);
  const eligiblePinkKeys = extractEligiblePinkKeys(factors.aptitudes);
  const starDist = rankStarDistribution(factors.rank_score);

  const whiteProbs = collectWhiteCandidateProbs({
    skillIds: factors.skill_ids,
    skillsCatalog: params.skillsCatalog,
    g1WinCount: countDistinctG1SparkWins(factors.win_saddle_ids, params.g1SaddleGroups),
    includeScenario: true
  });
  const countDist = whiteCountDistribution(whiteProbs);
  const starTotalDist = whiteStarTotalDistribution(whiteProbs, starDist);

  // Suffix probability tables for O(1) tail lookup
  const moreWhitesProb = (() => {
    let p = 0;
    for (let k = current.whiteCount + 1; k < countDist.length; k += 1) {
      p += countDist[k]!;
    }
    return p;
  })();

  const moreWhiteStarsProb = (() => {
    let p = 0;
    for (let s = current.whiteStarTotal + 1; s < starTotalDist.length; s += 1) {
      p += starTotalDist[s]!;
    }
    return p;
  })();

  // White star tail table capped at 24 white stars for composite scoring
  const maxScoredWhiteStars = Math.min(24, starTotalDist.length - 1);
  const cappedWhiteDist = new Float64Array(maxScoredWhiteStars + 1);
  for (let s = 0; s < starTotalDist.length; s += 1) {
    const bucket = Math.min(maxScoredWhiteStars, s);
    cappedWhiteDist[bucket] = cappedWhiteDist[bucket]! + starTotalDist[s]!;
  }
  // suffixGreater[s] = P(cappedWhiteStars >= s)
  const suffixAtLeast = new Float64Array(maxScoredWhiteStars + 2);
  for (let s = maxScoredWhiteStars; s >= 0; s -= 1) {
    suffixAtLeast[s] = suffixAtLeast[s + 1]! + cappedWhiteDist[s]!;
  }

  let expectedWhiteStarsCapped = 0;
  for (let s = 0; s <= maxScoredWhiteStars; s += 1) {
    expectedWhiteStarsCapped += s * cappedWhiteDist[s]!;
  }

  const currentBlueScore = current.blue
    ? blueQualityScore(current.blue.statIndex ?? 0, current.blue.stars, targets)
    : 0;
  const currentPinkScore = current.pink
    ? pinkQualityScore(current.pink.aptitudeKey, current.pink.stars, targets)
    : 0;
  const wWeight = whiteStarWeight(targets.priority);
  const currentCompositeScore =
    currentBlueScore + currentPinkScore + Math.min(24, current.whiteStarTotal) * wWeight;

  // Build exact discrete Blue & Pink outcomes
  const blueOutcomes: Array<{ prob: number; score: number; stars: 1 | 2 | 3; statIndex: number }> =
    [];
  let any3StarBlueProb = 0;
  let wanted3StarBlueProb = 0;
  let betterBlueProb = 0;
  let expectedBlueScore = 0;

  for (let statIdx = 0; statIdx < 5; statIdx += 1) {
    const dist = blueStarDistribution(factors.stats[statIdx] ?? 0);
    const isWanted = targets.wantedBlueStats.size === 0 || targets.wantedBlueStats.has(statIdx);
    for (let sIdx = 0; sIdx < 3; sIdx += 1) {
      const stars = (sIdx + 1) as 1 | 2 | 3;
      const prob = 0.2 * dist[sIdx]!;
      if (prob <= 0) continue;
      const score = blueQualityScore(statIdx, stars, targets);
      blueOutcomes.push({ prob, score, stars, statIndex: statIdx });
      expectedBlueScore += prob * score;
      if (stars === 3) {
        any3StarBlueProb += prob;
        if (isWanted) wanted3StarBlueProb += prob;
      }
      if (score > currentBlueScore) {
        betterBlueProb += prob;
      }
    }
  }

  const pinkOutcomes: Array<{
    prob: number;
    score: number;
    key: PinkAptitudeKey;
    stars: 1 | 2 | 3;
  }> = [];
  let betterPinkProb = 0;
  let targetPinkHitProb = 0;
  let expectedPinkScore = 0;
  const pinkKeyProb = 1 / Math.max(1, eligiblePinkKeys.length);

  for (const key of eligiblePinkKeys) {
    const isWanted = targets.wantedPinkKeys.size === 0 || targets.wantedPinkKeys.has(key);
    if (isWanted) targetPinkHitProb += pinkKeyProb;
    for (let sIdx = 0; sIdx < 3; sIdx += 1) {
      const stars = (sIdx + 1) as 1 | 2 | 3;
      const prob = pinkKeyProb * starDist[sIdx]!;
      if (prob <= 0) continue;
      const score = pinkQualityScore(key, stars, targets);
      pinkOutcomes.push({ prob, score, key, stars });
      expectedPinkScore += prob * score;
      if (score > currentPinkScore) {
        betterPinkProb += prob;
      }
    }
  }

  // Exact 3-way convolution for P(Score(Reroll) > Score(Current))
  let betterOverallProb = 0;
  for (const b of blueOutcomes) {
    for (const p of pinkOutcomes) {
      const pairProb = b.prob * p.prob;
      const neededWhiteScore = currentCompositeScore - b.score - p.score;
      if (neededWhiteScore < 0) {
        betterOverallProb += pairProb;
      } else {
        // Strict inequality: s * wWeight > neededWhiteScore
        const minStars = Math.floor(neededWhiteScore / wWeight + 1e-9) + 1;
        if (minStars <= maxScoredWhiteStars) {
          betterOverallProb += pairProb * suffixAtLeast[Math.max(0, minStars)]!;
        }
      }
    }
  }

  const betterOverallPct = Math.round(Math.max(0, Math.min(1, betterOverallProb)) * 1000) / 10;
  const betterBluePct = Math.round(Math.max(0, Math.min(1, betterBlueProb)) * 1000) / 10;
  const any3StarBluePct = Math.round(Math.max(0, Math.min(1, any3StarBlueProb)) * 1000) / 10;
  const wanted3StarBluePct = Math.round(Math.max(0, Math.min(1, wanted3StarBlueProb)) * 1000) / 10;
  const betterPinkPct = Math.round(Math.max(0, Math.min(1, betterPinkProb)) * 1000) / 10;
  const targetPinkHitPct = Math.round(Math.max(0, Math.min(1, targetPinkHitProb)) * 1000) / 10;
  const moreWhitesPct = Math.round(Math.max(0, Math.min(1, moreWhitesProb)) * 1000) / 10;
  const moreWhiteStarsPct = Math.round(Math.max(0, Math.min(1, moreWhiteStarsProb)) * 1000) / 10;
  const expectedWhites = Math.round(whiteProbs.reduce((s, p) => s + p, 0) * 10) / 10;
  const expectedCompositeScore =
    Math.round((expectedBlueScore + expectedPinkScore + expectedWhiteStarsCapped * wWeight) * 10) /
    10;

  let verdict: SparkRerollOddsResult['verdict'];
  let verdictLabel: string;
  if (betterOverallPct >= 58) {
    verdict = 'reroll';
    verdictLabel = 'REROLL';
  } else if (betterOverallPct >= 38) {
    verdict = 'borderline';
    verdictLabel = 'BORDERLINE';
  } else {
    verdict = 'keep';
    verdictLabel = 'KEEP';
  }

  const blueText = current.blue
    ? `${current.blue.stars}★ ${CAREER_STAT_LABELS[(['speed', 'stamina', 'power', 'guts', 'wit'] as const)[current.blue.statIndex ?? 0]!].short}`
    : 'Blue';
  const summary =
    verdict === 'reroll'
      ? `${betterOverallPct.toFixed(1)}% odds to upgrade over ${blueText} + ${current.whiteCount} whites (avg ${expectedWhites} whites).`
      : verdict === 'keep'
        ? `Only ${betterOverallPct.toFixed(1)}% chance to beat ${blueText} + ${current.whiteCount} whites, strong roll to keep.`
        : `${betterOverallPct.toFixed(1)}% chance to beat ${blueText} + ${current.whiteCount} whites, close call based on TP.`;

  const whiteCountBuckets: SparkWhiteCountBucket[] = (() => {
    if (countDist.length === 0) return [];
    const maxNonTrivial = (() => {
      let hi = Math.min(countDist.length - 1, Math.max(current.whiteCount, 5));
      for (let k = countDist.length - 1; k >= 0; k -= 1) {
        if ((countDist[k] ?? 0) >= 0.0015) {
          hi = Math.max(hi, k);
          break;
        }
      }
      return Math.min(countDist.length - 1, Math.min(hi, 9));
    })();
    const buckets: SparkWhiteCountBucket[] = [];
    for (let k = 0; k <= maxNonTrivial; k += 1) {
      let prob = countDist[k] ?? 0;
      const isTailBucket = k === maxNonTrivial && maxNonTrivial < countDist.length - 1;
      if (isTailBucket) {
        for (let j = k + 1; j < countDist.length; j += 1) {
          prob += countDist[j] ?? 0;
        }
      }
      buckets.push({
        count: k,
        label: isTailBucket ? `${k}+` : String(k),
        pct: Math.round(prob * 1000) / 10,
        isOriginal: isTailBucket ? current.whiteCount >= k : current.whiteCount === k
      });
    }
    return buckets;
  })();

  return {
    current,
    eligiblePinkKeys,
    betterOverallPct,
    betterBluePct,
    any3StarBluePct,
    wanted3StarBluePct,
    betterPinkPct,
    targetPinkHitPct,
    moreWhitesPct,
    moreWhiteStarsPct,
    expectedWhites,
    whiteCandidateCount: whiteProbs.length,
    whiteCountBuckets,
    verdict,
    verdictLabel,
    summary,
    currentCompositeScore: Math.round(currentCompositeScore * 10) / 10,
    expectedCompositeScore
  };
}

export function compareFactorRolls(params: {
  originalIds: readonly number[];
  rerollIds: readonly number[];
  targets: SparkRerollTargets;
  factorsCatalog?: ReadonlyMap<number, MasterFactorEntry>;
  skillsCatalog?: ReadonlyMap<number, SkillData>;
}): SparkRollComparison {
  const original = decodeFactorRoll(
    params.originalIds,
    params.factorsCatalog,
    params.skillsCatalog
  );
  const reroll = decodeFactorRoll(params.rerollIds, params.factorsCatalog, params.skillsCatalog);
  const originalScore = scoreDecodedSparkRoll(original, params.targets);
  const rerollScore = scoreDecodedSparkRoll(reroll, params.targets);

  const diff = rerollScore - originalScore;
  const winner: SparkRollComparison['winner'] =
    Math.abs(diff) < 1 ? 'tie' : diff > 0 ? 'reroll' : 'original';

  const blueDeltaStars = (reroll.blue?.stars ?? 0) - (original.blue?.stars ?? 0);
  const whiteDeltaCount = reroll.whiteCount - original.whiteCount;
  const whiteDeltaStars = reroll.whiteStarTotal - original.whiteStarTotal;

  const summary =
    winner === 'reroll'
      ? `Pick Reroll (+${Math.round(diff)} pts, ${whiteDeltaCount >= 0 ? `+${whiteDeltaCount}` : whiteDeltaCount} whites)`
      : winner === 'original'
        ? `Keep Original (+${Math.round(-diff)} pts over reroll)`
        : 'Original and Reroll are roughly tied, pick preferred Pink/Whites';

  return {
    original,
    reroll,
    originalScore,
    rerollScore,
    winner,
    blueDeltaStars,
    whiteDeltaCount,
    whiteDeltaStars,
    summary
  };
}

export const SAMPLE_CAREER_FACTORS: LiveCareerFactorsPayload = {
  capture_id: 'sample-factors-oguri',
  trained_chara_id: 999001,
  card_id: 100601,
  scenario_id: 5,
  rank_score: 18420,
  rarity: 4,
  stats: [1180, 640, 1120, 480, 760],
  aptitudes: {
    ground: [7, 6],
    distance: [3, 7, 7, 6],
    style: [3, 7, 7, 4]
  },
  factors: [401, 2201, 10060102, 2003302, 1000101],
  candidate_factors: [],
  reroll_count: 0,
  max_reroll_count: 1,
  skill_ids: [100061, 200331, 200532, 200132, 200352, 200462, 200652, 201042, 201112],
  win_saddle_ids: [10, 11, 14, 15, 27],
  stage: 'finish'
};

export const SAMPLE_CAREER_FACTORS_REROLL_CANDIDATES: readonly number[] = [
  103, 3202, 10060102, 2003302, 2001302, 1001202, 1002301, 3000102
];

export const SAMPLE_FACTORS_CATALOG: ReadonlyMap<number, MasterFactorEntry> = new Map([
  [103, { id: 103, name: 'Speed', factorType: 1, rarity: 3 }],
  [401, { id: 401, name: 'Guts', factorType: 1, rarity: 1 }],
  [2201, { id: 2201, name: 'Pace Chaser', factorType: 2, rarity: 1 }],
  [3202, { id: 3202, name: 'Mile', factorType: 2, rarity: 2 }],
  [10060102, { id: 10060102, name: 'Triumphant Pulse', factorType: 3, rarity: 2 }],
  [2003302, { id: 2003302, name: 'Corner Adept ○', factorType: 4, rarity: 2 }],
  [2001302, { id: 2001302, name: 'Corner Recovery ○', factorType: 4, rarity: 2 }],
  [1000101, { id: 1000101, name: 'February S.', factorType: 5, rarity: 1 }],
  [1001202, { id: 1001202, name: 'Takarazuka Kinen', factorType: 5, rarity: 2 }],
  [1002301, { id: 1002301, name: 'Arima Kinen', factorType: 5, rarity: 1 }],
  [3000102, { id: 3000102, name: 'URA Finale', factorType: 6, rarity: 2 }]
]);
