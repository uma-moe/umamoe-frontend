import { isEvoSkill, type SkillData } from '@/lib/game-data/skills/skills';
import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
import {
  buildTeamTrialLeaderboard,
  effectiveTeamTrialStats,
  SCORE_SLICES,
  type ScoreSliceId,
  type TeamTrialDistanceCategory,
  type TeamTrialLeaderboard,
  type TeamTrialUmaEntry
} from '../tracker/team-trial-leaderboard';
import {
  findCharaConflict,
  slotEffectiveCandidate,
  slotEffectiveRunningStyle,
  type TtLineupState,
  type TtSlotIndex
} from './tt-lineup-inference';
import type { TtCandidateCategoryMetrics, TtMetricsMatrix } from './tt-optimizer-client';
import { getCandidateMetrics } from './tt-optimizer-solver';
import {
  aptitudeGradeForCategory,
  statTotal,
  styleAptitudeForStyle,
  TT_CATEGORIES,
  TT_ELIGIBLE_MIN_APTITUDE,
  type RunningStyleCode,
  type TtCategory,
  type TtVeteranCandidate
} from './tt-veterans';

export interface TtSkillSummary {
  total: number;
  gold: number;
  unique: number;
  white: number;
  recovery: number;
  passive: number;
}

export interface TtActualPerformance {
  avgScore: number;
  races: number;
  winRate: number;
  top1Rate: number;
  top3Rate: number;
  fullSpurtRate: number | null;
  procRate: number | null;
  staminaCollapses: number;
  avgFinishOrder: number;
  matchedCategory: boolean;
  scoreSlices: Partial<Record<ScoreSliceId, number>>;
}

export interface TtStyleFixSuggestion {
  slotIndex: TtSlotIndex;
  candidateName: string;
  fromStyle: RunningStyleCode;
  toStyle: RunningStyleCode;
  aptitudeValue: number;
  aptitudeGrade: string;
}

export interface TtAceSwapSuggestion {
  slotIndex: TtSlotIndex;
  candidateName: string;
  scoreDiff: number;
  bonusGain: number;
  basis: 'sim' | 'actual';
}

export interface TtBenchCandidateInsight {
  candidate: TtVeteranCandidate;
  simMetrics: TtCandidateCategoryMetrics | null;
  actualPerf: TtActualPerformance | null;
  distanceGrade: string;
  groundGrade: string;
  styleGrade: string;
  skills: TtSkillSummary;
  resolvesCollision: boolean;
  matchesExistingStyle: boolean;
  weakestSlotIndex: TtSlotIndex;
  weakestSlotDelta: number | null;
}

export interface TtCategoryAudit {
  category: TtCategory;
  styles: RunningStyleCode[];
  usedStyleSet: Set<RunningStyleCode>;
  styleCounts: Map<RunningStyleCode, number>;
  uniqueStyleCount: number;
  filledSlots: number;
  hasStyleCollision: boolean;
  collisionStyles: RunningStyleCode[];
  styleFixSuggestion: TtStyleFixSuggestion | null;
  aceSuggestion: TtAceSwapSuggestion | null;
  actualTotal: number | null;
  actualMatchedCount: number;
  projectedTotal: number | null;
  evaluatedCount: number;
  benchCandidates: TtBenchCandidateInsight[];
}

const TRACKER_CATEGORY_BY_TT: Readonly<Record<TtCategory, TeamTrialDistanceCategory>> = {
  sprint: 'Sprint',
  mile: 'Mile',
  medium: 'Medium',
  long: 'Long',
  dirt: 'Dirt'
};

const CORE_STYLE_CODES: readonly RunningStyleCode[] = [1, 2, 3, 4];

function isRecoverySkill(skill: SkillData | undefined): boolean {
  if (!skill) return false;
  if (/2002\d/.test(skill.icon)) return true;
  const text = `${skill.effect ?? ''} ${skill.description ?? ''}`;
  return /recover|restore stamina|endurance/i.test(text);
}

function isPassiveGreenSkill(skill: SkillData | undefined): boolean {
  if (!skill) return false;
  if (/100[1-6]\d/.test(skill.icon)) return true;
  return /passive/i.test(skill.description ?? '');
}

export function summarizeCandidateSkills(
  candidate: Pick<TtVeteranCandidate, 'skills'>,
  skillCatalog?: ReadonlyMap<number, SkillData>
): TtSkillSummary {
  let gold = 0;
  let unique = 0;
  let white = 0;
  let recovery = 0;
  let passive = 0;

  for (const item of candidate.skills) {
    const skill = skillCatalog?.get(item.skill_id);
    if (skill) {
      if (isEvoSkill(skill)) {
        gold += 1;
      } else if (skill.unique || skill.rarity >= 3) {
        unique += 1;
      } else if (skill.rarity === 2) {
        gold += 1;
      } else if (skill.rarity === 1) {
        white += 1;
      }
      if (isRecoverySkill(skill)) recovery += 1;
      if (isPassiveGreenSkill(skill)) passive += 1;
    } else if (item.skill_id >= 100_000 && item.skill_id < 200_000) {
      unique += 1;
    } else if (item.skill_id >= 100_000_000) {
      gold += 1;
    } else {
      white += 1;
    }
  }

  return {
    total: candidate.skills.length,
    gold,
    unique,
    white,
    recovery,
    passive
  };
}

export function formatSkillSummaryCompact(summary: TtSkillSummary): string {
  const parts: string[] = [];
  if (summary.gold > 0) parts.push(`${summary.gold}G`);
  if (summary.unique > 0) parts.push(`${summary.unique}U`);
  if (summary.white > 0) parts.push(`${summary.white}W`);
  if (summary.recovery > 0) parts.push(`${summary.recovery} Rec`);
  return parts.length > 0 ? parts.join(' · ') : `${summary.total} skills`;
}

export interface ActualPerformanceIndex {
  leaderboard: TeamTrialLeaderboard | undefined;
  byTrainedId: Map<number, TeamTrialUmaEntry>;
  byCardStats: Map<string, TeamTrialUmaEntry>;
}

function cardStatsKey(
  cardId: number,
  speed: number,
  stamina: number,
  power: number,
  guts: number,
  wit: number
): string {
  return `${cardId}:${speed}:${stamina}:${power}:${guts}:${wit}`;
}

export function buildActualPerformanceIndex(
  captures: readonly ParsedRaceCapture[],
  options?: {
    skillNames?: ReadonlyMap<number, string>;
    skillCatalog?: ReadonlyMap<number, SkillData>;
  }
): ActualPerformanceIndex {
  const leaderboard = buildTeamTrialLeaderboard(captures, options);
  const byTrainedId = new Map<number, TeamTrialUmaEntry>();
  const byCardStats = new Map<string, TeamTrialUmaEntry>();

  if (leaderboard) {
    for (const uma of leaderboard.umas) {
      if (uma.trainedCharaId && uma.trainedCharaId > 0) {
        byTrainedId.set(uma.trainedCharaId, uma);
      }
      const rs = uma.runner.stats;
      if (
        uma.cardId &&
        rs.speed !== undefined &&
        rs.stamina !== undefined &&
        rs.power !== undefined &&
        rs.guts !== undefined &&
        rs.wit !== undefined
      ) {
        byCardStats.set(
          cardStatsKey(uma.cardId, rs.speed, rs.stamina, rs.power, rs.guts, rs.wit),
          uma
        );
      }
    }
  }

  return { leaderboard, byTrainedId, byCardStats };
}

export function lookupActualPerformance(
  index: ActualPerformanceIndex,
  candidate: TtVeteranCandidate | null | undefined,
  category: TtCategory
): TtActualPerformance | null {
  if (!candidate || !index.leaderboard) return null;
  let entry: TeamTrialUmaEntry | undefined;
  if (candidate.trainedCharaId !== null && candidate.trainedCharaId > 0) {
    entry = index.byTrainedId.get(candidate.trainedCharaId);
  }
  if (!entry && candidate.cardId > 0) {
    entry = index.byCardStats.get(
      cardStatsKey(
        candidate.cardId,
        candidate.stats.speed,
        candidate.stats.stamina,
        candidate.stats.power,
        candidate.stats.guts,
        candidate.stats.wisdom
      )
    );
  }
  if (!entry) return null;

  const trackerCategory = TRACKER_CATEGORY_BY_TT[category];
  const catStats = entry.distanceStats[trackerCategory];
  const stats = catStats ?? effectiveTeamTrialStats(entry).stats;
  if (!stats || stats.races <= 0) return null;

  const scoreSlices: Partial<Record<ScoreSliceId, number>> = {};
  for (const slice of SCORE_SLICES) {
    const mean = entry.scoreComponents[slice.id]?.mean;
    if (mean !== undefined && mean !== 0) scoreSlices[slice.id] = mean;
  }

  return {
    avgScore: stats.avgScore,
    races: stats.races,
    winRate: stats.winRate,
    top1Rate: stats.top1Rate,
    top3Rate: stats.top3Rate,
    fullSpurtRate: stats.fullSpurtRate,
    procRate: entry.skillProc?.all?.rate ?? null,
    staminaCollapses: entry.staminaCollapses,
    avgFinishOrder: stats.avgFinishOrder,
    matchedCategory: Boolean(catStats),
    scoreSlices
  };
}

function heuristicRankScore(
  candidate: TtVeteranCandidate,
  category: TtCategory,
  skillSummary: TtSkillSummary
): number {
  const apt = aptitudeGradeForCategory(candidate, category);
  const styleApt = styleAptitudeForStyle(candidate, candidate.runningStyle).value;
  const ratingPart = candidate.rankScore ?? statTotal(candidate) * 2.2;
  return (
    ratingPart +
    apt.distance * 550 +
    apt.ground * 550 +
    styleApt * 150 +
    skillSummary.gold * 140 +
    skillSummary.unique * 120 +
    skillSummary.white * 45
  );
}

export function auditCategoryLineup(options: {
  category: TtCategory;
  lineup: TtLineupState;
  metrics: TtMetricsMatrix;
  actualIndex: ActualPerformanceIndex;
  eligibleCandidates: readonly TtVeteranCandidate[];
  skillCatalog?: ReadonlyMap<number, SkillData>;
}): TtCategoryAudit {
  const { category, lineup, metrics, actualIndex, eligibleCandidates, skillCatalog } = options;
  const slots = lineup.slots[category];

  const styles: RunningStyleCode[] = [];
  const styleCounts = new Map<RunningStyleCode, number>();
  let filledSlots = 0;

  let actualSum = 0;
  let actualMatchedCount = 0;
  let projectedSum = 0;
  let evaluatedCount = 0;

  const slotEffectiveScores: Array<{
    slotIndex: TtSlotIndex;
    name: string;
    simScore: number | null;
    actualScore: number | null;
    locked: boolean;
  }> = [];

  for (let i = 0; i < 3; i += 1) {
    const slotIndex = i as TtSlotIndex;
    const slot = slots[slotIndex]!;
    const effective = slotEffectiveCandidate(slot);
    if (!effective) {
      slotEffectiveScores.push({
        slotIndex,
        name: '',
        simScore: null,
        actualScore: null,
        locked: slot.locked
      });
      continue;
    }

    filledSlots += 1;
    const style = slotEffectiveRunningStyle(slot);
    styles.push(style);
    styleCounts.set(style, (styleCounts.get(style) ?? 0) + 1);

    const sim = getCandidateMetrics(metrics, effective, category);
    const actual = lookupActualPerformance(actualIndex, effective, category);

    if (sim) {
      projectedSum += sim.mean_score;
      evaluatedCount += 1;
    }
    if (actual) {
      actualSum += actual.avgScore;
      actualMatchedCount += 1;
    }

    slotEffectiveScores.push({
      slotIndex,
      name: effective.name,
      simScore: sim?.mean_score ?? null,
      actualScore: actual?.avgScore ?? null,
      locked: slot.locked
    });
  }

  const usedStyleSet = new Set<RunningStyleCode>(styles);
  const collisionStyles = [...styleCounts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .map(([code]) => code);
  const hasStyleCollision = collisionStyles.length > 0;

  let styleFixSuggestion: TtStyleFixSuggestion | null = null;
  if (hasStyleCollision) {
    const collidedSet = new Set<RunningStyleCode>(collisionStyles);
    for (let i = 2; i >= 0; i -= 1) {
      const slotIndex = i as TtSlotIndex;
      const slot = slots[slotIndex]!;
      const effective = slotEffectiveCandidate(slot);
      if (!effective || slot.locked) continue;
      const currentStyle = slotEffectiveRunningStyle(slot);
      if (!collidedSet.has(currentStyle)) continue;

      for (const targetStyle of CORE_STYLE_CODES) {
        if (usedStyleSet.has(targetStyle)) continue;
        const apt = styleAptitudeForStyle(effective, targetStyle);
        if (apt.value < TT_ELIGIBLE_MIN_APTITUDE) continue;
        if (
          !styleFixSuggestion ||
          apt.value > styleFixSuggestion.aptitudeValue ||
          (apt.value === styleFixSuggestion.aptitudeValue &&
            slotIndex > styleFixSuggestion.slotIndex)
        ) {
          styleFixSuggestion = {
            slotIndex,
            candidateName: effective.name,
            fromStyle: currentStyle,
            toStyle: targetStyle,
            aptitudeValue: apt.value,
            aptitudeGrade: apt.grade
          };
        }
      }
    }
  }

  let aceSuggestion: TtAceSwapSuggestion | null = null;
  const aceSlot = slotEffectiveScores[0]!;
  if (aceSlot.simScore !== null && !aceSlot.locked) {
    let bestChallenger: { slotIndex: TtSlotIndex; name: string; diff: number } | null = null;
    for (let i = 1; i < 3; i += 1) {
      const challenger = slotEffectiveScores[i]!;
      if (challenger.locked || challenger.simScore === null) continue;
      const diff = challenger.simScore - aceSlot.simScore;
      if (diff >= 200 && (!bestChallenger || diff > bestChallenger.diff)) {
        bestChallenger = { slotIndex: challenger.slotIndex, name: challenger.name, diff };
      }
    }
    if (bestChallenger) {
      aceSuggestion = {
        slotIndex: bestChallenger.slotIndex,
        candidateName: bestChallenger.name,
        scoreDiff: bestChallenger.diff,
        bonusGain: Math.round(bestChallenger.diff * 0.1),
        basis: 'sim'
      };
    }
  } else if (aceSlot.actualScore !== null && !aceSlot.locked) {
    let bestChallenger: { slotIndex: TtSlotIndex; name: string; diff: number } | null = null;
    for (let i = 1; i < 3; i += 1) {
      const challenger = slotEffectiveScores[i]!;
      if (challenger.locked || challenger.actualScore === null) continue;
      const diff = challenger.actualScore - aceSlot.actualScore;
      if (diff >= 500 && (!bestChallenger || diff > bestChallenger.diff)) {
        bestChallenger = { slotIndex: challenger.slotIndex, name: challenger.name, diff };
      }
    }
    if (bestChallenger) {
      aceSuggestion = {
        slotIndex: bestChallenger.slotIndex,
        candidateName: bestChallenger.name,
        scoreDiff: bestChallenger.diff,
        bonusGain: Math.round(bestChallenger.diff * 0.1),
        basis: 'actual'
      };
    }
  }

  let weakestSlotIndex: TtSlotIndex = 2;
  let weakestSlotScore: number | null = null;
  let foundEmpty = false;
  for (let i = 2; i >= 0; i -= 1) {
    const idx = i as TtSlotIndex;
    const slot = slots[idx]!;
    if (slot.locked) continue;
    if (!slot.candidate) {
      weakestSlotIndex = idx;
      weakestSlotScore = 0;
      foundEmpty = true;
      break;
    }
  }
  if (!foundEmpty) {
    let bestWeakRank = Number.POSITIVE_INFINITY;
    for (let i = 2; i >= 0; i -= 1) {
      const idx = i as TtSlotIndex;
      const entry = slotEffectiveScores[idx]!;
      if (entry.locked) continue;
      const rankMetric = entry.simScore ?? entry.actualScore ?? Number.POSITIVE_INFINITY;
      if (rankMetric < bestWeakRank) {
        bestWeakRank = rankMetric;
        weakestSlotIndex = idx;
        weakestSlotScore = entry.simScore;
      }
    }
  }

  const bestBenchByChara = new Map<
    number | string,
    { insight: TtBenchCandidateInsight; sortValue: number }
  >();

  for (const candidate of eligibleCandidates) {
    if (findCharaConflict(lineup, candidate.charaId)) continue;
    const simMetrics = getCandidateMetrics(metrics, candidate, category);
    const actualPerf = lookupActualPerformance(actualIndex, candidate, category);
    const catApt = aptitudeGradeForCategory(candidate, category);
    const styleApt = styleAptitudeForStyle(candidate, candidate.runningStyle);
    const skills = summarizeCandidateSkills(candidate, skillCatalog);
    const matchesExistingStyle = usedStyleSet.has(candidate.runningStyle);
    const resolvesCollision = hasStyleCollision && !matchesExistingStyle;
    const weakestSlotDelta =
      simMetrics && weakestSlotScore !== null ? simMetrics.mean_score - weakestSlotScore : null;

    const insight: TtBenchCandidateInsight = {
      candidate,
      simMetrics,
      actualPerf,
      distanceGrade: catApt.distanceGrade,
      groundGrade: catApt.groundGrade,
      styleGrade: styleApt.grade,
      skills,
      resolvesCollision,
      matchesExistingStyle,
      weakestSlotIndex,
      weakestSlotDelta
    };

    const sortValue = simMetrics
      ? simMetrics.mean_score + 1_000_000
      : heuristicRankScore(candidate, category, skills);
    const charaKey = candidate.charaId > 0 ? candidate.charaId : candidate.buildSignature;
    const existing = bestBenchByChara.get(charaKey);
    if (!existing || sortValue > existing.sortValue) {
      bestBenchByChara.set(charaKey, { insight, sortValue });
    }
  }

  const benchCandidates = [...bestBenchByChara.values()]
    .sort(
      (a, b) =>
        b.sortValue - a.sortValue ||
        a.insight.candidate.name.localeCompare(b.insight.candidate.name)
    )
    .map((item) => item.insight);

  return {
    category,
    styles,
    usedStyleSet,
    styleCounts,
    uniqueStyleCount: usedStyleSet.size,
    filledSlots,
    hasStyleCollision,
    collisionStyles,
    styleFixSuggestion,
    aceSuggestion,
    actualTotal: actualMatchedCount > 0 ? actualSum : null,
    actualMatchedCount,
    projectedTotal: evaluatedCount > 0 ? projectedSum : null,
    evaluatedCount,
    benchCandidates
  };
}

export function auditAllCategories(options: {
  lineup: TtLineupState;
  metrics: TtMetricsMatrix;
  actualIndex: ActualPerformanceIndex;
  eligibleByCategory: Record<TtCategory, readonly TtVeteranCandidate[]>;
  skillCatalog?: ReadonlyMap<number, SkillData>;
}): Record<TtCategory, TtCategoryAudit> {
  const out = {} as Record<TtCategory, TtCategoryAudit>;
  for (const category of TT_CATEGORIES) {
    out[category] = auditCategoryLineup({
      category,
      lineup: options.lineup,
      metrics: options.metrics,
      actualIndex: options.actualIndex,
      eligibleCandidates: options.eligibleByCategory[category],
      skillCatalog: options.skillCatalog
    });
  }
  return out;
}
