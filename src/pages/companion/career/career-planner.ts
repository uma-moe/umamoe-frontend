import type { AptitudeGradeValue } from '@/components/game/AptitudeGrade.svelte';
import type {
  CareerDeckPartner,
  CareerLivePaceJudge,
  ScenarioTrackerData
} from '@/components/game/career-types';
import {
  activeGoddessColorFromLabelOrIds,
  isAncestorsDeckPartner,
  planGrandMastersStrategy
} from './career-gm';
import { getParseTier, interpolatePercentile } from '@/pages/training/training-analysis';
import type { PercentileBand, ScenarioBenchmarks } from '@/pages/training/training-types';
import { parseConditions } from '@/lib/game-data/skills/skill-conditions';
import { getRankInfo, getRankInfoFromScore, getStatRankInfo, type RankInfo } from '@/lib/rank';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type { SkillPoint } from '@/pages/tools/skill-explorer/skill-explorer-data';

export type SpPlannerStrategy = 'rating' | 'race' | 'gold';
export type SpPlannerSort = 'explorer' | 'efficiency' | 'cost' | 'spark';

export interface NextRankProgress {
  currentRank: RankInfo;
  nextRankLabel: string | null;
  nextRankScore: number | null;
  pointsToNext: number;
  progressPct: number;
}

export interface CareerAdvisory {
  tone: 'info' | 'warning' | 'success';
  text: string;
}

export interface PlannedSkillHintInput {
  skillId: number;
  name: string;
  icon?: string;
  hintLevel: number;
  rarity: 'normal' | 'gold' | 'evolved' | 'special' | 'unique-inherited' | 'unique-main';
  skillData?: SkillData;
}

export interface PlannedSkillRow {
  skillId: number;
  name: string;
  icon?: string;
  hintLevel: number;
  rarity: PlannedSkillHintInput['rarity'];
  baseCost: number;
  spCost: number;
  ratingPoints: number;
  ptsPerSp: number;
  explorerWinPts?: number | null;
  explorerWinPer100Sp?: number | null;
  sparkChancePct: number | null;
  aptitudeMatch: 'match' | 'neutral' | 'mismatch';
  recommended: boolean;
  locked: boolean;
  avoided: boolean;
}

export interface SpPlannerResult {
  strategy: SpPlannerStrategy;
  budget: number;
  spentSp: number;
  remainingSp: number;
  floorScore: number;
  ceilingScore: number;
  gainedRating: number;
  estimatedFromBank: boolean;
  floorRank: RankInfo;
  ceilingRank: RankInfo;
  nextRank: NextRankProgress;
  pickedCount: number;
  rows: PlannedSkillRow[];
}

export interface CareerEndingBonusBreakdownItem {
  label: string;
  rawGain: number;
}

export interface CareerEndingBonusEstimate {
  rawPerStat: number;
  remainingFinaleRaces: number;
  raceBonusPct: number;
  breakdown: CareerEndingBonusBreakdownItem[];
}

export interface CareerStatBarData {
  key: 'speed' | 'stamina' | 'power' | 'guts' | 'wit';
  shortLabel: string;
  value: number;
  cap: number;
  delta: number | null;
  rank: RankInfo;
  ratingPoints: number;
  baseFillPct: number;
  overcapFillPct: number;
  overcapRatioPct: number;
  fillPct: number;
  endingBonusRaw: number;
  endingBonusEffective: number;
  safeCap: number;
  safeCapPct: number;
  wastedEndingStats: number;
  nearOvercap: boolean;
}

export interface RawAptitudeValues {
  distance: [AptitudeGradeValue, AptitudeGradeValue, AptitudeGradeValue, AptitudeGradeValue];
  style: [AptitudeGradeValue, AptitudeGradeValue, AptitudeGradeValue, AptitudeGradeValue];
  ground: [AptitudeGradeValue, AptitudeGradeValue];
}

const MAX_STAT = 2500;
const HINT_DISCOUNT_PCT = [0, 10, 20, 30, 35, 40] as const;

const ULTRA_SCORE_THRESHOLDS = [
  19600, 20000, 20400, 20800, 21200, 21600, 22100, 22500, 23000, 23400, 23900, 24300, 24800, 25300,
  25800, 26300, 26800, 27300, 27800, 28300, 28800, 29400, 29900, 30400, 31000, 31500, 32100, 32700,
  33200, 33800, 34400, 35000, 35600, 36200, 36800, 37500, 38100, 38700, 39400, 40000, 40700, 41300,
  42000, 42700, 43400, 44000, 44700, 45400, 46200, 46900, 47600, 48300, 49000, 49800, 50500, 51300,
  52000, 52800, 53600, 54400, 55200, 55900, 56700, 57500, 58400, 59200, 60000, 60800, 61700, 62500,
  63400, 64200, 65100, 66400, 67700, 69000, 70300, 71600, 72900, 74400
] as const;

const SCORE_THRESHOLDS: ReadonlyArray<[number, number]> = [
  [0, 1],
  [600, 3],
  [900, 4],
  [1300, 5],
  [1800, 6],
  [2300, 7],
  [2900, 8],
  [3500, 9],
  [4900, 10],
  [6500, 11],
  [8200, 12],
  [10000, 13],
  [12100, 14],
  [14500, 15],
  [15900, 16],
  [17500, 17],
  [19200, 18],
  ...ULTRA_SCORE_THRESHOLDS.map((threshold, idx): [number, number] => [threshold, 19 + idx])
];

let cachedStatTable: Int32Array | null = null;

function buildStatTable(): Int32Array {
  const r1 = [
    5, 8, 10, 13, 16, 18, 21, 24, 26, 28, 29, 30, 31, 33, 34, 35, 39, 41, 42, 43, 52, 55, 66, 68, 68
  ];
  const r2 = [
    79, 80, 81, 83, 84, 85, 86, 88, 89, 90, 92, 93, 94, 96, 97, 98, 100, 101, 102, 103, 105, 106,
    107, 109, 110, 111, 113, 114, 115, 117, 118, 119, 121, 122, 123, 124, 126, 127, 128, 130, 131,
    132, 134, 135, 136, 138, 139, 140, 141, 143, 144, 145, 147, 148, 149, 151, 152, 153, 155, 156,
    157, 159, 160, 161, 162, 164, 165, 166, 168, 169, 170, 172, 173, 174, 176, 177, 178, 179, 181,
    182, 182
  ];
  const round10 = (raw: number) => Math.floor(raw / 10 + 0.5);
  const table = new Int32Array(MAX_STAT + 1);

  let raw = 0;
  let idx = 0;
  for (let c = 1; c <= 1200; c += 1) {
    if (c <= 49) idx = 0;
    else if (c <= 99) idx = 1;
    else if (c % 50 === 0) idx += 1;
    raw += r1[idx] ?? 68;
    table[c] = round10(raw);
  }

  raw = 38413;
  idx = 0;
  for (let c = 1201; c <= 2000; c += 1) {
    if (c <= 1209) idx = 0;
    else if (c <= 1219) idx = 1;
    else if (c % 10 === 0) idx += 1;
    raw += r2[idx] ?? 182;
    table[c] = round10(raw);
  }

  raw = 142796;
  idx = 0;
  let rate = 183;
  for (let c = 2001; c <= MAX_STAT; c += 1) {
    if (idx >= 25) {
      rate += 1;
      idx = 0;
    }
    raw += rate;
    idx += 1;
    table[c] = round10(raw);
  }

  return table;
}

export function statRatingScore(stat: number): number {
  cachedStatTable ??= buildStatTable();
  const clamped = Math.max(0, Math.min(MAX_STAT, Math.trunc(stat)));
  return cachedStatTable[clamped] ?? 0;
}

export function computeBaseStatRating(
  stats: readonly [number, number, number, number, number]
): number {
  return (
    statRatingScore(stats[0]) +
    statRatingScore(stats[1]) +
    statRatingScore(stats[2]) +
    statRatingScore(stats[3]) +
    statRatingScore(stats[4])
  );
}

export function nextRankProgress(score: number): NextRankProgress {
  const safeScore = Math.max(0, Math.round(score));
  const currentRank = getRankInfoFromScore(safeScore);

  let currentMin = 0;
  let nextEntry: readonly [number, number] | null = null;
  for (const entry of SCORE_THRESHOLDS) {
    if (entry[0] <= safeScore) {
      currentMin = entry[0];
    } else {
      nextEntry = entry;
      break;
    }
  }

  if (!nextEntry) {
    return {
      currentRank,
      nextRankLabel: null,
      nextRankScore: null,
      pointsToNext: 0,
      progressPct: 100
    };
  }

  const nextRankInfo = getRankInfo(nextEntry[1]);
  const span = Math.max(1, nextEntry[0] - currentMin);
  const progressPct = Math.max(
    0,
    Math.min(100, Math.round(((safeScore - currentMin) / span) * 100))
  );
  return {
    currentRank,
    nextRankLabel: nextRankInfo.label,
    nextRankScore: nextEntry[0],
    pointsToNext: Math.max(0, nextEntry[0] - safeScore),
    progressPct
  };
}

function scaleEndingGain(base: number, raceBonusPct: number): number {
  const safeBonus = Math.max(0, Math.trunc(raceBonusPct));
  return Math.floor((base * (100 + safeBonus)) / 100);
}

export function applyOvercapStatGain(currentStat: number, rawGain: number): number {
  const cur = Math.max(0, Math.trunc(currentStat));
  const gain = Math.trunc(rawGain);
  if (gain <= 0) return Math.max(0, cur + gain);
  if (cur >= 1200) return cur + Math.floor(gain / 2);
  if (cur + gain <= 1200) return cur + gain;
  const until1200 = 1200 - cur;
  return 1200 + Math.floor((gain - until1200) / 2);
}

export function safeStatCeiling(cap: number, rawEndingBonus: number): number {
  const safeCapLimit = Math.max(1200, Math.trunc(cap));
  const bonus = Math.max(0, Math.trunc(rawEndingBonus));
  if (bonus <= 0) return safeCapLimit;
  const above1200 = safeCapLimit - 1200;
  if (above1200 <= 0) {
    return Math.max(0, safeCapLimit - bonus);
  }
  const halved = Math.floor(bonus / 2);
  if (halved <= above1200) {
    return safeCapLimit - halved;
  }
  const consumedAbove = above1200 * 2;
  return Math.max(0, 1200 - (bonus - consumedAbove));
}

export function computeEndingOvercapWaste(
  currentStat: number,
  cap: number,
  rawEndingBonus: number
): number {
  const cur = Math.max(0, Math.trunc(currentStat));
  const safeCapLimit = Math.max(1200, Math.trunc(cap));
  const bonus = Math.max(0, Math.trunc(rawEndingBonus));
  if (bonus <= 0) return 0;
  if (safeCapLimit <= 1200) {
    return Math.max(0, cur + bonus - safeCapLimit);
  }
  return Math.max(0, applyOvercapStatGain(cur, bonus) - safeCapLimit);
}

export function computeCareerEndingBonusEstimate(params: {
  scenarioId: number;
  turn: number;
  maxTurns: number;
  raceBonusPct: number;
  akikawaBond: number;
  otonashiBond?: number | null;
}): CareerEndingBonusEstimate {
  const raceBonusPct = Math.max(0, Math.trunc(params.raceBonusPct));
  const turn = Math.max(1, Math.trunc(params.turn));
  const breakdown: CareerEndingBonusBreakdownItem[] = [];
  let remainingFinaleRaces = 0;

  if (params.scenarioId === 6) {
    if (turn <= 66) {
      remainingFinaleRaces = 1;
      breakdown.push({
        label: "Senior L'Arc",
        rawGain: scaleEndingGain(15, raceBonusPct)
      });
    }
  } else if (params.scenarioId === 5) {
    if (turn <= 78 && 78 <= params.maxTurns) {
      remainingFinaleRaces = 1;
      breakdown.push({
        label: 'GM Finals',
        rawGain: scaleEndingGain(20, raceBonusPct)
      });
    }
  } else {
    const stages: ReadonlyArray<{ turn: number; base: number }> =
      params.scenarioId === 4
        ? [
            { turn: 74, base: 10 },
            { turn: 76, base: 15 },
            { turn: 78, base: 20 }
          ]
        : [
            { turn: 74, base: 10 },
            { turn: 76, base: 10 },
            { turn: 78, base: 10 }
          ];
    let finaleRaw = 0;
    for (const stage of stages) {
      if (turn <= stage.turn && stage.turn <= params.maxTurns) {
        remainingFinaleRaces += 1;
        finaleRaw += scaleEndingGain(stage.base, raceBonusPct);
      }
    }
    if (finaleRaw > 0) {
      breakdown.push({
        label:
          remainingFinaleRaces === 1 ? '1 Finale race' : `${remainingFinaleRaces} Finale races`,
        rawGain: finaleRaw
      });
    }
  }

  const scenarioEndingBase =
    params.scenarioId === 5 || params.scenarioId === 6 || params.scenarioId === 7 ? 20 : 15;
  breakdown.push({
    label: 'Scenario ending',
    rawGain: scaleEndingGain(scenarioEndingBase, raceBonusPct)
  });

  if (params.scenarioId !== 6) {
    const akikawaBase =
      params.akikawaBond >= 100
        ? 15
        : params.akikawaBond >= 80
          ? 10
          : params.akikawaBond >= 60
            ? 5
            : turn < 60
              ? 10
              : 0;
    if (akikawaBase > 0) {
      breakdown.push({
        label: 'Director Akikawa',
        rawGain: scaleEndingGain(akikawaBase, raceBonusPct)
      });
    }
    const otonashiBond = params.otonashiBond ?? null;
    if (otonashiBond !== null && otonashiBond > 0) {
      const otonashiBase = otonashiBond >= 90 ? 5 : otonashiBond >= 70 ? 3 : 0;
      if (otonashiBase > 0) {
        breakdown.push({
          label: 'Reporter Otonashi',
          rawGain: scaleEndingGain(otonashiBase, raceBonusPct)
        });
      }
    }
  }

  const rawPerStat = breakdown.reduce((sum, item) => sum + item.rawGain, 0);
  return {
    rawPerStat,
    remainingFinaleRaces,
    raceBonusPct,
    breakdown
  };
}

export function buildStatBars(params: {
  stats: readonly [number, number, number, number, number];
  statCaps: readonly [number, number, number, number, number];
  deltas?: readonly [number, number, number, number, number] | null;
  endingBonusRaw?: number;
  turn?: number;
  maxTurns?: number;
}): CareerStatBarData[] {
  const meta: ReadonlyArray<{ key: CareerStatBarData['key']; shortLabel: string }> = [
    { key: 'speed', shortLabel: 'SPD' },
    { key: 'stamina', shortLabel: 'STA' },
    { key: 'power', shortLabel: 'PWR' },
    { key: 'guts', shortLabel: 'GUT' },
    { key: 'wit', shortLabel: 'WIT' }
  ];

  const endingRaw = Math.max(0, Math.trunc(params.endingBonusRaw ?? 0));
  const isLateCareer =
    params.turn !== undefined &&
    params.maxTurns !== undefined &&
    params.maxTurns - params.turn <= 24;

  return meta.map((item, idx) => {
    const value = Math.max(0, Math.trunc(params.stats[idx] ?? 0));
    const cap = Math.max(1200, Math.trunc(params.statCaps[idx] ?? 1200));
    const baseCap = 1200;
    const overcapSpan = Math.max(0, cap - baseCap);
    const overcapRatioPct = overcapSpan > 0 ? Math.round((overcapSpan / cap) * 100) : 0;
    const baseFillPct = Math.min(100, Math.round((Math.min(value, baseCap) / baseCap) * 100));
    const overcapFillPct =
      overcapSpan > 0 && value > baseCap
        ? Math.min(100, Math.round(((value - baseCap) / overcapSpan) * 100))
        : 0;
    const fillPct = Math.min(100, Math.round((value / cap) * 100));
    const safeCap = safeStatCeiling(cap, endingRaw);
    const safeCapPct = Math.min(100, Math.max(0, Math.round((safeCap / cap) * 100)));
    const endingBonusEffective = Math.max(0, cap - safeCap);
    const wastedEndingStats = computeEndingOvercapWaste(value, cap, endingRaw);
    const nearOvercap =
      endingRaw > 0 &&
      (wastedEndingStats > 0 || (isLateCareer && value >= Math.max(0, safeCap - 35)));
    return {
      key: item.key,
      shortLabel: item.shortLabel,
      value,
      cap,
      delta: params.deltas ? (params.deltas[idx] ?? null) : null,
      rank: getStatRankInfo(value),
      ratingPoints: statRatingScore(value),
      baseFillPct,
      overcapFillPct,
      overcapRatioPct,
      fillPct,
      endingBonusRaw: endingRaw,
      endingBonusEffective,
      safeCap,
      safeCapPct,
      wastedEndingStats,
      nearOvercap
    };
  });
}

function aptitudeMultiplierForGrade(grade: AptitudeGradeValue): number {
  if (grade === 'S' || grade === 'A') return 1.1;
  if (grade === 'B' || grade === 'C') return 0.9;
  if (grade === 'G') return 0.7;
  return 0.8;
}

function pushBest(current: number | null, grade: AptitudeGradeValue): number {
  const m = aptitudeMultiplierForGrade(grade);
  return current === null ? m : Math.max(current, m);
}

export function skillAptitudeAssessment(
  skill: SkillData | undefined,
  aptitudes: RawAptitudeValues | null
): { multiplier: number; match: 'match' | 'neutral' | 'mismatch' } {
  if (!skill || !aptitudes) return { multiplier: 1.0, match: 'neutral' };

  const matches: number[] = [];
  let bestGround: number | null = null;
  let bestDist: number | null = null;
  let bestStyle: number | null = null;

  if (skill.conditions !== undefined) {
    const cond = skill.conditions.trim();
    if (cond.length > 0) {
      if (/[=<>!]/.test(cond)) {
        for (const alt of parseConditions(cond)) {
          for (const term of alt) {
            if (term.op !== '==') continue;
            if (term.key === 'ground_type') {
              if (term.value === 1) bestGround = pushBest(bestGround, aptitudes.ground[0]);
              else if (term.value === 2) bestGround = pushBest(bestGround, aptitudes.ground[1]);
            } else if (term.key === 'distance_type') {
              const g = aptitudes.distance[term.value - 1];
              if (g) bestDist = pushBest(bestDist, g);
            } else if (term.key === 'running_style') {
              const g = aptitudes.style[term.value - 1];
              if (g) bestStyle = pushBest(bestStyle, g);
            }
          }
        }
      } else {
        const lower = cond.toLowerCase();
        if (/\bturf\b/.test(lower)) bestGround = pushBest(bestGround, aptitudes.ground[0]);
        if (/\bdirt\b/.test(lower)) bestGround = pushBest(bestGround, aptitudes.ground[1]);
        if (/\b(sprint|short)\b/.test(lower)) bestDist = pushBest(bestDist, aptitudes.distance[0]);
        if (/\bmile\b/.test(lower)) bestDist = pushBest(bestDist, aptitudes.distance[1]);
        if (/\b(medium|middle)\b/.test(lower)) bestDist = pushBest(bestDist, aptitudes.distance[2]);
        if (/\blong\b/.test(lower)) bestDist = pushBest(bestDist, aptitudes.distance[3]);
        if (/\b(front runner|front)\b/.test(lower)) {
          bestStyle = pushBest(bestStyle, aptitudes.style[0]);
        }
        if (/\b(pace chaser|pace)\b/.test(lower)) {
          bestStyle = pushBest(bestStyle, aptitudes.style[1]);
        }
        if (/\b(late surger|late)\b/.test(lower)) {
          bestStyle = pushBest(bestStyle, aptitudes.style[2]);
        }
        if (/\b(end closer|end)\b/.test(lower)) {
          bestStyle = pushBest(bestStyle, aptitudes.style[3]);
        }
      }
    }
  } else if (skill.description) {
    // Fallback when master.mdb condition_1/condition_2 are unavailable: parse explicit parenthesized
    // English aptitude tags like "(Front Runner)" or "(Mile)" so prose like "late-race" never false-matches.
    const tags = [...skill.description.matchAll(/\(([^)]+)\)/g)]
      .map((m) => m[1]!.toLowerCase())
      .join(' ');
    if (tags.length > 0) {
      if (/\bturf\b/.test(tags)) bestGround = pushBest(bestGround, aptitudes.ground[0]);
      if (/\bdirt\b/.test(tags)) bestGround = pushBest(bestGround, aptitudes.ground[1]);
      if (/\bsprint\b/.test(tags)) bestDist = pushBest(bestDist, aptitudes.distance[0]);
      if (/\bmile\b/.test(tags)) bestDist = pushBest(bestDist, aptitudes.distance[1]);
      if (/\bmedium\b/.test(tags)) bestDist = pushBest(bestDist, aptitudes.distance[2]);
      if (/\blong\b/.test(tags)) bestDist = pushBest(bestDist, aptitudes.distance[3]);
      if (/\bfront runner\b/.test(tags)) bestStyle = pushBest(bestStyle, aptitudes.style[0]);
      if (/\bpace chaser\b/.test(tags)) bestStyle = pushBest(bestStyle, aptitudes.style[1]);
      if (/\blate surger\b/.test(tags)) bestStyle = pushBest(bestStyle, aptitudes.style[2]);
      if (/\bend closer\b/.test(tags)) bestStyle = pushBest(bestStyle, aptitudes.style[3]);
    }
  }

  if (bestGround !== null) matches.push(bestGround);
  if (bestDist !== null) matches.push(bestDist);
  if (bestStyle !== null) matches.push(bestStyle);

  if (matches.length === 0) return { multiplier: 1.0, match: 'neutral' };
  const product = matches.reduce((acc, m) => acc * m, 1.0);
  return {
    multiplier: product,
    match: product >= 1.05 ? 'match' : product <= 0.9 ? 'mismatch' : 'neutral'
  };
}

export function estimateBaseSkillRating(
  rarity: PlannedSkillHintInput['rarity'],
  name: string
): number {
  if (name.endsWith('×')) return -129;
  if (rarity === 'evolved') return 550;
  if (rarity === 'gold') return 508;
  if (rarity === 'unique-inherited') return 180;
  if (rarity === 'unique-main') return 340;
  if (name.endsWith('◎')) return 262;
  return 217;
}

export function discountedSkillCost(
  baseCost: number,
  hintLevel: number,
  hasFastLearner: boolean
): number {
  const safeBase = Math.max(0, Math.round(baseCost));
  const clampedHint = Math.max(0, Math.min(5, Math.trunc(hintLevel)));
  const discountPct = (HINT_DISCOUNT_PCT[clampedHint] ?? 0) + (hasFastLearner ? 10 : 0);
  return Math.max(10, Math.floor((safeBase * (100 - Math.min(50, discountPct))) / 100));
}

function estimateBaseCost(rarity: PlannedSkillHintInput['rarity'], skillData?: SkillData): number {
  if (skillData?.baseCost != null && skillData.baseCost > 0) return skillData.baseCost;
  if (rarity === 'unique-inherited') return 200;
  if (rarity === 'gold' || rarity === 'evolved') return 180;
  return 120;
}

export function estimateSparkChance(
  rarity: PlannedSkillHintInput['rarity'],
  name: string
): number | null {
  if (name.endsWith('×')) return null;
  if (rarity === 'unique-main' || rarity === 'unique-inherited') return null;
  if (rarity === 'gold' || rarity === 'evolved') return 40;
  if (name.endsWith('◎')) return 25;
  return 20;
}

export function solveSpKnapsack(params: {
  budget: number;
  floorScore: number;
  hasFastLearner: boolean;
  aptitudes: RawAptitudeValues | null;
  hints: readonly PlannedSkillHintInput[];
  strategy: SpPlannerStrategy;
  sortBy: SpPlannerSort;
  lockedIds?: ReadonlySet<number>;
  avoidedIds?: ReadonlySet<number>;
  explorerPointsBySkillId?: ReadonlyMap<number, SkillPoint> | null;
}): SpPlannerResult {
  const budget = Math.max(0, Math.trunc(params.budget));
  const floorScore = Math.max(0, Math.round(params.floorScore));
  const lockedIds = params.lockedIds ?? new Set<number>();
  const avoidedIds = params.avoidedIds ?? new Set<number>();

  const evaluated = params.hints.map((hint) => {
    const baseCost = estimateBaseCost(hint.rarity, hint.skillData);
    const spCost = discountedSkillCost(baseCost, hint.hintLevel, params.hasFastLearner);
    const { multiplier, match } = skillAptitudeAssessment(hint.skillData, params.aptitudes);
    const baseRating =
      hint.skillData?.gradeValue !== undefined && hint.skillData.gradeValue !== 0
        ? hint.skillData.gradeValue
        : estimateBaseSkillRating(hint.rarity, hint.name);
    const ratingPoints = Math.round(baseRating * multiplier);
    const ptsPerSp = spCost > 0 ? Math.round((ratingPoints / spCost) * 100) / 100 : 0;
    const sparkChancePct = ratingPoints <= 0 ? null : estimateSparkChance(hint.rarity, hint.name);
    const explorerPoint =
      ratingPoints > 0 && params.explorerPointsBySkillId
        ? params.explorerPointsBySkillId.get(hint.skillId)
        : undefined;
    const explorerWinPts = explorerPoint ? explorerPoint.expected : null;
    const explorerWinPer100Sp =
      explorerPoint && spCost > 0 ? explorerPoint.expected * (100 / spCost) : null;
    const scaledExplorer =
      explorerPoint && explorerPoint.expected > 0
        ? Math.max(1, Math.round(explorerPoint.expected * 10_000))
        : 0;

    let objective = ratingPoints * 100;
    if (ratingPoints > 0) {
      if (params.strategy === 'race') {
        if (explorerPoint !== undefined) {
          const aptFactor = match === 'match' ? 1.15 : match === 'mismatch' ? 0.45 : 1.0;
          objective = Math.max(
            1,
            Math.round(scaledExplorer * 2 * aptFactor + ratingPoints * 100 * 0.15)
          );
        } else {
          objective = Math.round(
            ratingPoints * 100 * (match === 'match' ? 1.3 : match === 'mismatch' ? 0.35 : 0.9)
          );
        }
      } else if (params.strategy === 'gold') {
        const goldMult = hint.rarity === 'gold' || hint.rarity === 'evolved' ? 1.4 : 1.0;
        objective = Math.round((ratingPoints * 100 + scaledExplorer * 0.2) * goldMult);
      } else {
        objective = ratingPoints * 100 + Math.round(scaledExplorer * 0.25);
      }
    }

    return {
      hint,
      baseCost,
      spCost,
      ratingPoints,
      objective: ratingPoints > 0 ? Math.max(1, objective) : 0,
      ptsPerSp,
      explorerWinPts,
      explorerWinPer100Sp,
      sparkChancePct,
      match,
      locked: lockedIds.has(hint.skillId),
      avoided: avoidedIds.has(hint.skillId) && !lockedIds.has(hint.skillId)
    };
  });

  if (evaluated.length === 0) {
    const estGain = Math.round(budget * (params.hasFastLearner ? 2.45 : 2.2));
    const ceilingScore = floorScore + estGain;
    return {
      strategy: params.strategy,
      budget,
      spentSp: 0,
      remainingSp: budget,
      floorScore,
      ceilingScore,
      gainedRating: estGain,
      estimatedFromBank: budget > 0,
      floorRank: getRankInfoFromScore(floorScore),
      ceilingRank: getRankInfoFromScore(ceilingScore),
      nextRank: nextRankProgress(ceilingScore),
      pickedCount: 0,
      rows: []
    };
  }

  const pickedIds = new Set<number>();
  let remainingBudget = budget;
  let spentSp = 0;
  let gainedRating = 0;

  for (const item of evaluated) {
    if (item.locked && item.spCost <= remainingBudget) {
      pickedIds.add(item.hint.skillId);
      remainingBudget -= item.spCost;
      spentSp += item.spCost;
      gainedRating += item.ratingPoints;
    }
  }

  const freeItems = evaluated.filter(
    (item) => !item.locked && !item.avoided && item.objective > 0 && item.spCost <= remainingBudget
  );
  const dpCap = Math.min(remainingBudget, 4000);
  const n = freeItems.length;

  if (n > 0 && dpCap > 0) {
    const val = Array.from({ length: n + 1 }, () => new Int32Array(dpCap + 1));
    const cost = Array.from({ length: n + 1 }, () => new Int32Array(dpCap + 1));
    const take = Array.from({ length: n + 1 }, () => new Uint8Array(dpCap + 1));

    for (let i = 1; i <= n; i += 1) {
      const item = freeItems[i - 1]!;
      const prevVal = val[i - 1]!;
      const prevCost = cost[i - 1]!;
      const curVal = val[i]!;
      const curCost = cost[i]!;
      const curTake = take[i]!;

      for (let w = 0; w <= dpCap; w += 1) {
        let bestV = prevVal[w]!;
        let bestC = prevCost[w]!;
        let picked = 0;

        if (item.spCost <= w) {
          const candV = prevVal[w - item.spCost]! + item.objective;
          const candC = prevCost[w - item.spCost]! + item.spCost;
          if (candV > bestV || (candV === bestV && candC < bestC)) {
            bestV = candV;
            bestC = candC;
            picked = 1;
          }
        }
        curVal[w] = bestV;
        curCost[w] = bestC;
        curTake[w] = picked;
      }
    }

    let w = dpCap;
    for (let i = n; i >= 1; i -= 1) {
      if (take[i]![w] === 1) {
        const item = freeItems[i - 1]!;
        pickedIds.add(item.hint.skillId);
        spentSp += item.spCost;
        gainedRating += item.ratingPoints;
        w -= item.spCost;
      }
    }
  }

  const ceilingScore = floorScore + gainedRating;
  const rows: PlannedSkillRow[] = evaluated
    .map((item) => ({
      skillId: item.hint.skillId,
      name: item.hint.name,
      icon: item.hint.icon,
      hintLevel: item.hint.hintLevel,
      rarity: item.hint.rarity,
      baseCost: item.baseCost,
      spCost: item.spCost,
      ratingPoints: item.ratingPoints,
      ptsPerSp: item.ptsPerSp,
      explorerWinPts: item.explorerWinPts,
      explorerWinPer100Sp: item.explorerWinPer100Sp,
      sparkChancePct: item.sparkChancePct,
      aptitudeMatch: item.match,
      recommended: pickedIds.has(item.hint.skillId),
      locked: item.locked,
      avoided: item.avoided
    }))
    .sort((a, b) => {
      if (a.locked !== b.locked) return a.locked ? -1 : 1;
      if (a.avoided !== b.avoided) return a.avoided ? 1 : -1;
      if (params.sortBy === 'cost') return a.spCost - b.spCost || b.ratingPoints - a.ratingPoints;
      if (params.sortBy === 'spark') {
        return (b.sparkChancePct ?? -1) - (a.sparkChancePct ?? -1) || b.ptsPerSp - a.ptsPerSp;
      }
      if (params.sortBy === 'explorer') {
        return (
          (b.explorerWinPer100Sp ?? -1) - (a.explorerWinPer100Sp ?? -1) ||
          (b.explorerWinPts ?? -1) - (a.explorerWinPts ?? -1) ||
          b.ptsPerSp - a.ptsPerSp ||
          b.ratingPoints - a.ratingPoints
        );
      }
      if (a.recommended !== b.recommended) return a.recommended ? -1 : 1;
      if (params.strategy === 'race' && params.explorerPointsBySkillId) {
        return (
          (b.explorerWinPer100Sp ?? -1) - (a.explorerWinPer100Sp ?? -1) ||
          b.ptsPerSp - a.ptsPerSp ||
          b.ratingPoints - a.ratingPoints
        );
      }
      return (
        b.ptsPerSp - a.ptsPerSp ||
        (b.explorerWinPer100Sp ?? -1) - (a.explorerWinPer100Sp ?? -1) ||
        b.ratingPoints - a.ratingPoints
      );
    });

  return {
    strategy: params.strategy,
    budget,
    spentSp,
    remainingSp: Math.max(0, budget - spentSp),
    floorScore,
    ceilingScore,
    gainedRating,
    estimatedFromBank: false,
    floorRank: getRankInfoFromScore(floorScore),
    ceilingRank: getRankInfoFromScore(ceilingScore),
    nextRank: nextRankProgress(ceilingScore),
    pickedCount: pickedIds.size,
    rows
  };
}

export function computeScenarioAdvisories(params: {
  turn: number;
  energy: number;
  maxEnergy: number;
  mood: number;
  scenarioTracker: ScenarioTrackerData | null;
  nextRaceFanDeficit: number;
  nextRaceTurnsUntil: number | null;
  hasFastLearner: boolean;
  hasCharming: boolean;
  raceBonusPct?: number;
  deckPartners?: readonly CareerDeckPartner[];
  hasNegativeCondition?: boolean;
}): CareerAdvisory[] {
  const out: CareerAdvisory[] = [];

  if (
    params.nextRaceFanDeficit > 0 &&
    params.nextRaceTurnsUntil !== null &&
    params.nextRaceTurnsUntil <= 6
  ) {
    out.push({
      tone: 'warning',
      text: `Fan gate in ${params.nextRaceTurnsUntil}t: need +${params.nextRaceFanDeficit.toLocaleString('en-US')} fans.`
    });
  }

  const tracker = params.scenarioTracker;
  if (tracker?.kind === 'grand_masters') {
    const ancestorsPartner = (params.deckPartners ?? []).find((p) => isAncestorsDeckPartner(p));
    const ancestorsDatesDone = ancestorsPartner?.groupOutingSteps
      ? ancestorsPartner.groupOutingSteps.reduce((sum, step) => sum + step, 0)
      : 0;
    const plan = planGrandMastersStrategy({
      turn: params.turn,
      energy: params.energy,
      maxEnergy: params.maxEnergy,
      mood: params.mood,
      goddessLevels: tracker.goddessLevels,
      fragments: tracker.fragments,
      readyToAbsorb: tracker.readyToAbsorb,
      activeGoddessColor: activeGoddessColorFromLabelOrIds({
        activeEffectLabel: tracker.activeEffectLabel
      }),
      raceBonusPct: params.raceBonusPct ?? 0,
      hasAncestors: Boolean(ancestorsPartner),
      ancestorsDatesDone,
      hasNegativeCondition: Boolean(params.hasNegativeCondition),
      actionShards: tracker.duel?.actionShards
    });
    for (const adv of plan.advisories) {
      out.push({ tone: adv.tone, text: adv.text });
    }
  } else if (tracker?.kind === 'trackblazer') {
    const mustBuys = tracker.items.filter(
      (item) =>
        item.bought < item.limit &&
        item.worth &&
        /^(S|MUSTBUY|HIGH)/i.test(item.worth) &&
        item.coins <= tracker.coins
    );
    if (mustBuys.length > 0) {
      const names = [...new Set(mustBuys.map((i) => i.name))].slice(0, 2);
      out.push({
        tone: 'success',
        text: `Affordable top shop pick${names.length > 1 ? 's' : ''}: ${names.join(', ')}.`
      });
    }
  } else if (tracker?.kind === 'project_larc' && tracker.ssMatchReady) {
    out.push({
      tone: 'success',
      text: 'SS Match ready. Compare SS Match column EV and energy recovery before standard training.'
    });
  } else if (tracker?.kind === 'uaf') {
    const lowest = [
      { label: 'Sphere (Blue)', lv: tracker.blueLevel },
      { label: 'Fight (Red)', lv: tracker.redLevel },
      { label: 'Field (Yellow)', lv: tracker.yellowLevel }
    ].sort((a, b) => a.lv - b.lv)[0];
    if (
      lowest &&
      Math.max(tracker.blueLevel, tracker.redLevel, tracker.yellowLevel) - lowest.lv >= 15
    ) {
      out.push({
        tone: 'info',
        text: `${lowest.label} lags behind at Lv.${lowest.lv}. Watch sport bonus thresholds.`
      });
    }
  }

  if (params.energy <= 30) {
    out.push({
      tone: 'warning',
      text: `Low energy (${params.energy}/${params.maxEnergy}). Check Wit recovery or Rest before risking high fail %.`
    });
  } else if (params.mood <= 2) {
    out.push({
      tone: 'warning',
      text: 'Mood is below Normal. Recreation or mood event restores training efficiency.'
    });
  }

  return out.slice(0, 3);
}

const SCENARIO_FINAL_STAT_MEDIAN: Record<number, number> = {
  1: 3350,
  2: 3600,
  3: 4350,
  4: 4150,
  5: 4650,
  6: 4700,
  7: 5100
};

function syntheticTurnStatBand(turn: number, maxTurns: number, scenarioId: number): PercentileBand {
  const safeMax = Math.max(1, maxTurns);
  const progress = Math.max(0, Math.min(1, (turn - 1) / Math.max(1, safeMax - 1)));
  const finalMedian = SCENARIO_FINAL_STAT_MEDIAN[scenarioId] ?? 3700;
  // Realistic Turn 1 total including base 3-star trainee (~480-520) plus legacy parent stats (~200-240).
  const startStats = 740;
  // Junior year trains steadily before races; Classic/Senior accelerate as rainbows unlock.
  const curve = 0.62 * progress + 0.38 * Math.pow(progress, 1.65);
  const p50 = Math.round(startStats + (finalMedian - startStats) * curve);
  const spread = 0.12 + 0.06 * Math.sqrt(progress);
  return {
    p10: Math.round(p50 * (1 - spread * 1.45)),
    p25: Math.round(p50 * (1 - spread * 0.72)),
    p50,
    p75: Math.round(p50 * (1 + spread * 0.68)),
    p90: Math.round(p50 * (1 + spread * 1.32)),
    p95: Math.round(p50 * (1 + spread * 1.65)),
    p99: Math.round(p50 * (1 + spread * 2.1))
  };
}

/**
 * Evaluates live mid-run luck/pace against empirical scenario turn percentiles (or a scenario-calibrated
 * baseline when live R2 curves are not yet published for the scenario), producing an FFLogs-style
 * "Better than X% of runs at Turn T" verdict.
 */
export function judgeLiveRunPace(params: {
  turn: number;
  maxTurns: number;
  totalStats: number;
  scenarioId: number;
  scenarioBenchmark?: ScenarioBenchmarks | null;
}): CareerLivePaceJudge | null {
  if (params.turn < 1 || params.totalStats <= 0) return null;

  const curves = params.scenarioBenchmark?.turn_curves ?? [];
  let band: PercentileBand | null = null;
  let sampleRuns = 0;

  if (curves.length > 0) {
    let best = curves[0]!;
    let bestDist = Math.abs(best.turn - params.turn);
    for (const pt of curves) {
      const dist = Math.abs(pt.turn - params.turn);
      if (dist < bestDist) {
        best = pt;
        bestDist = dist;
      }
    }
    if (bestDist <= 3 && best.stat_sum.p50 > 0) {
      band = best.stat_sum;
      sampleRuns = best.sample_count || params.scenarioBenchmark?.sample_runs || 0;
    }
  }

  if (!band) {
    band = syntheticTurnStatBand(params.turn, params.maxTurns, params.scenarioId);
  }

  const rawPct = interpolatePercentile(params.totalStats, band);
  const parsePct = Math.max(1, Math.min(99, Math.round(rawPct)));
  const tierInfo = getParseTier(parsePct);
  const verdict =
    parsePct >= 99
      ? 'God Roll'
      : parsePct >= 90
        ? 'Highroll'
        : parsePct >= 75
          ? 'Strong Pace'
          : parsePct >= 45
            ? 'On Pace'
            : parsePct >= 25
              ? 'Behind'
              : 'Lowroll';

  const medianStatsAtTurn = Math.round(band.p50);
  const p90StatsAtTurn = Math.round(band.p90);
  const deltaVsMedian = Math.round(params.totalStats - medianStatsAtTurn);
  const signedDelta = deltaVsMedian >= 0 ? `+${deltaVsMedian}` : `${deltaVsMedian}`;
  const detail = `Turn ${params.turn}: ${params.totalStats.toLocaleString('en-US')} total stats (${signedDelta} vs ${medianStatsAtTurn.toLocaleString('en-US')} median, Top 10%: ${p90StatsAtTurn.toLocaleString('en-US')}), better than ${parsePct}% of runs at this turn.`;

  return {
    parsePct,
    tier: tierInfo.tier,
    verdict,
    detail,
    medianStatsAtTurn,
    p90StatsAtTurn,
    deltaVsMedian,
    sampleRuns
  };
}
