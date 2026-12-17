import { skillIcon } from '@/lib/game-assets/art-links';
import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
import type { SkillData } from '@/lib/game-data/skills/skills';
import {
  buildMonteCarloRequest,
  MAX_TIER_FAN_COUNT,
  type MonteCarloBody,
  type MonteCarloRunnerInput,
  type MonteCarloSkill
} from '@/pages/simulator/requests/race-sim-request';
import { APTITUDE_GRADES, type AptitudeGrade } from '@/pages/simulator/requests/stamina-request';
import type { SimulatorHandoff } from '@/pages/simulator/simulator-handoff';
import type {
  CareerPreRaceApiResult,
  CareerPreRaceOddsSummaryResult,
  MonteCarloResult,
  RunningStyleSimName,
  SimulatorRun,
  SimulatorRunRequest
} from '@/pages/simulator/simulator-repository';
import type { SimulatorUma } from '@/pages/simulator/simulator-uma';
import type {
  LiveCareerRacePreviewPayload,
  LiveCareerRaceRunnerPayload,
  LiveSkillPayload
} from '../companion-live-state';
import { classifySkillSparkTier, sparkKeyForSkill, type ParentBuyTier } from './career-end-planner';
import type { CareerSkillBadgeData, CareerSkillHintData } from './career-helper';
import { discountedSkillCost } from './career-planner';

export const CAREER_PRE_RACE_RUNS = 100;
export const CAREER_GOAL_PROTECTION_MAX_REROLLS = 2;
export const SAFE_WIN_TARGET_PCT = 85;
export const SAFE_GOAL_TARGET_PCT = 92;
export const MIN_MEANINGFUL_GAIN_PCT = 5;
const MAX_SINGLE_CANDIDATES = 8;
const MAX_COMBO_CANDIDATES = 4;
const MAX_CANDIDATE_PAYLOAD = 64;

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function careerRacePreviewFingerprint(preview: LiveCareerRacePreviewPayload): string {
  const runnersKey = preview.runners
    .map((r, idx) => {
      const isPlayer = idx === preview.player_index;
      const skills = [...r.skills]
        .sort((a, b) => a.skill_id - b.skill_id || a.level - b.level)
        .map((s) => `${s.skill_id}:${s.level}`)
        .join(',');
      const stylePart = isPlayer ? 0 : r.running_style;
      return `${isPlayer ? 1 : 0}:${r.frame_order}:${r.card_id}:${r.chara_id}:${r.mob_id}:${stylePart}:${r.motivation}:${r.team_id}:${r.team_rank}:${r.single_mode_win_count}:${r.fan_count ?? ''}:${r.stats.join('.')}:${r.aptitudes.distance.join('.')}:${r.aptitudes.style.join('.')}:${r.aptitudes.ground.join('.')}:${skills}`;
    })
    .join(';');
  const raw = `${preview.turn}|${preview.program_id}|${preview.race_instance_id}|${preview.course_id}|${preview.season}|${preview.weather}|${preview.ground_condition}|${preview.start_time}|${preview.player_index}|${runnersKey}`;
  return `${preview.turn}:${preview.program_id}:${fnv1a32(raw).toString(16)}`;
}

export function deterministicCareerRaceSeed(
  preview: LiveCareerRacePreviewPayload,
  courseId: number,
  runningStyle: number,
  livePlayerSkills?: readonly LiveSkillPayload[]
): number {
  const skillKey = [...(livePlayerSkills ?? [])]
    .sort((a, b) => a.skill_id - b.skill_id || a.level - b.level)
    .map((s) => `${s.skill_id}:${s.level}`)
    .join(',');
  const hash = fnv1a32(
    `${careerRacePreviewFingerprint(preview)}|${courseId}|${runningStyle}|${skillKey}`
  );
  const positive = hash & 0x7fffffff;
  return positive > 0 ? positive : 1;
}

export type { RunningStyleSimName };
export type RunningStyleShortLabel = 'Front' | 'Pace' | 'Late' | 'End' | 'Runaway';

export interface CareerRaceThreat {
  index: number;
  name: string;
  frameOrder: number;
  popularity: number;
  runningStyle: number;
  cardId: number;
  charaId: number;
  mobId: number;
  stats: [number, number, number, number, number];
  winPct: number;
  avgPlace: number;
}

export interface CareerRaceOddsSummary {
  runs: number;
  targetRank: number;
  goalProtectionRank: number | null;
  winCount: number;
  winPct: number;
  targetPassCount: number;
  targetPassPct: number;
  failCount: number;
  failPct: number;
  rawTargetPassPct: number;
  rawFailPct: number;
  rerollCount: number;
  rerollPct: number;
  top3Pct: number;
  top5Pct: number;
  avgPlace: number;
  bestPlace: number;
  worstPlace: number;
  finishHistogram: [number, number, number, number, number];
  fullSpurtPct: number | null;
  survivedPct: number | null;
  avgHpDeficit: number | null;
  hpShortage: boolean;
  topThreats: CareerRaceThreat[];
}

export interface PreRaceBuyableSkill {
  id: string;
  skillId: number;
  name: string;
  icon?: string;
  tier: ParentBuyTier;
  tierLabel: '○' | '◎' | 'Gold';
  hintLevel: number;
  spCost: number;
  requiresSkillId: number | null;
  requiresSkillName: string | null;
  skillIdsToAdd: number[];
  sparkKey: string;
  isRecovery: boolean;
  isSpeedOrAccel: boolean;
}

export interface PreRaceStyleOption {
  runningStyle: number;
  label: RunningStyleShortLabel;
  aptitudeGrade: AptitudeGrade;
  isCurrent: boolean;
  summary: CareerRaceOddsSummary;
  targetGainPct: number;
  winGainPct: number;
}

export interface PreRaceSkillOption {
  id: string;
  skills: PreRaceBuyableSkill[];
  label: string;
  totalSpCost: number;
  spRemainingAfter: number;
  summary: CareerRaceOddsSummary;
  targetGainPct: number;
  winGainPct: number;
  failDropPct: number;
  gainPer100Sp: number;
  meetsSafeTarget: boolean;
}

export type PreRaceRecommendationKind =
  'save_already_safe' | 'switch_style_free' | 'buy_min_sp_safe' | 'buy_best_boost' | 'save_no_fix';

export interface PreRaceRecommendation {
  kind: PreRaceRecommendationKind;
  tone: 'success' | 'info' | 'warning' | 'danger';
  headline: string;
  detail: string;
  spToSpend: number;
  spSaved: number;
  recommendedStyle: PreRaceStyleOption | null;
  recommendedBuy: PreRaceSkillOption | null;
}

export interface PreRaceAnalysisResult {
  courseId: number;
  runningStyle: number;
  targetRank: number;
  safeTargetPct: number;
  spBudget: number;
  baseline: CareerRaceOddsSummary;
  seeds: number[];
  styleOptions: PreRaceStyleOption[];
  skillOptions: PreRaceSkillOption[];
  recommendation: PreRaceRecommendation;
  checkedSkillCount: number;
  checkedComboCount: number;
  rawBaselineResult?: MonteCarloResult;
  isSampleFallback?: boolean;
}

export interface PreRaceSimulatorClient {
  careerPreRace: (run: SimulatorRunRequest) => Promise<SimulatorRun<CareerPreRaceApiResult>>;
}

export function runningStyleCodeToName(style: number): RunningStyleSimName {
  if (style === 1) return 'Nige';
  if (style === 3) return 'Sashi';
  if (style === 4) return 'Oikomi';
  if (style === 5) return 'Oonige';
  return 'Senko';
}

export function runningStyleLabel(style: number): RunningStyleShortLabel {
  if (style === 1) return 'Front';
  if (style === 3) return 'Late';
  if (style === 4) return 'End';
  if (style === 5) return 'Runaway';
  return 'Pace';
}

export function aptitudeNumberToGrade(value: number): AptitudeGrade {
  const clamped = Math.max(1, Math.min(8, Math.round(value)));
  return APTITUDE_GRADES[8 - clamped] ?? 'G';
}

export function parseGoalRankTarget(goalRequirement?: string | null): number | null {
  if (!goalRequirement) return null;
  const trimmed = goalRequirement.trim();
  if (/^1st$/i.test(trimmed)) return 1;
  const topMatch = /^top\s+(\d+)$/i.exec(trimmed);
  if (topMatch) {
    const rank = Number(topMatch[1]);
    if (Number.isInteger(rank) && rank >= 1 && rank <= 18) return rank;
  }
  return null;
}

export function safeThresholdForTarget(targetRank: number): number {
  return targetRank <= 1 ? SAFE_WIN_TARGET_PCT : SAFE_GOAL_TARGET_PCT;
}

export function randomPositiveSeed(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const masked = (buf[0] ?? 1) & 0x7fffffff;
    return masked > 0 ? masked : 1;
  }
  return Math.max(1, Math.floor(Math.random() * 0x7ffffffe) + 1);
}

function crc32Continue(seed: number, bytes: readonly number[]): number {
  let crc = ~seed >>> 0;
  for (const byte of bytes) {
    crc = (crc ^ (byte & 0xff)) >>> 0;
    for (let bit = 0; bit < 8; bit += 1) {
      const mask = crc & 1 ? 0xedb88320 : 0;
      crc = ((crc >>> 1) ^ mask) >>> 0;
    }
  }
  return ~crc >>> 0;
}

export function careerGoalRerollSeedCandidates(originalSeed: number, attempt: 1 | 2): number[] {
  const normalized = Math.trunc(originalSeed) & 0x7fffffff;
  if (normalized <= 0) return [];
  const u = (normalized - 1) >>> 0;
  const suffix = [0x3a, 0x30 + attempt];
  const preimages: number[] = [u];
  const high = u + 0x7fffffff;
  if (high <= 0xffffffff) {
    preimages.push(high >>> 0);
    const top = high + 0x7fffffff;
    if (top <= 0xffffffff) preimages.push(top >>> 0);
  }
  const out: number[] = [];
  for (const crc0 of preimages) {
    const crcK = crc32Continue(crc0, suffix);
    const seed = ((crcK % 0x7fffffff) + 1) | 0;
    if (!out.includes(seed)) out.push(seed);
  }
  return out;
}

export function deriveCareerGoalRerollSeed(originalSeed: number, attempt: 1 | 2): number {
  const candidates = careerGoalRerollSeedCandidates(originalSeed > 0 ? originalSeed : 1, attempt);
  return candidates[0] ?? 1;
}

function playerPlaceInOrder(order: readonly number[] | undefined, playerIdx: number): number {
  if (!order || order.length === 0) return 99;
  const pos = order.indexOf(playerIdx);
  return pos >= 0 ? pos + 1 : order.length + 1;
}

export function ownUniqueSkillIdForCard(cardId: number): number | null {
  if (!Number.isInteger(cardId) || cardId < 100000 || cardId >= 200000) return null;
  const variant = cardId % 100;
  if (variant <= 0) return null;
  const charaNum = Math.floor(cardId / 100) % 1000;
  const uniqueId = 100000 + 10000 * (variant - 1) + charaNum * 10 + 1;
  return uniqueId < 200000 ? uniqueId : null;
}

export function normalizeRunnerSkillsForSim(params: {
  runner: LiveCareerRaceRunnerPayload;
  livePlayerSkills?: readonly LiveSkillPayload[];
  extraSkillIds?: readonly number[];
}): MonteCarloSkill[] {
  const { runner, livePlayerSkills, extraSkillIds } = params;
  const ownUnique = runner.is_player ? ownUniqueSkillIdForCard(runner.card_id) : null;
  const byId = new Map<number, number>();

  const pushSkill = (rawId: number, rawLevel: number) => {
    let skillId = Math.trunc(rawId);
    if (!Number.isInteger(skillId) || skillId <= 0) return;
    if (
      runner.is_player &&
      ownUnique !== null &&
      skillId >= 100000 &&
      skillId < 200000 &&
      skillId !== ownUnique
    ) {
      skillId += 800000;
    }
    const level = Math.max(1, Math.min(6, Math.trunc(rawLevel || 1)));
    const prev = byId.get(skillId) ?? 0;
    if (level > prev) byId.set(skillId, level);
  };

  for (const sk of runner.skills) {
    pushSkill(sk.skill_id, sk.level);
  }
  if (runner.is_player && livePlayerSkills) {
    for (const sk of livePlayerSkills) {
      pushSkill(sk.skill_id, sk.level);
    }
  }
  if (runner.is_player && extraSkillIds) {
    for (const sid of extraSkillIds) {
      pushSkill(sid, 1);
    }
  }

  return Array.from(byId.entries())
    .slice(0, 256)
    .map(([skill_id, level]) => ({ skill_id, level }));
}

function hasMultipleTeams(runners: readonly LiveCareerRaceRunnerPayload[]): boolean {
  const teams = new Set<number>();
  for (const r of runners) {
    if (r.team_id > 0) teams.add(r.team_id);
  }
  return teams.size >= 2;
}

export function resolveCourseIdForPreview(
  preview: LiveCareerRacePreviewPayload,
  racePrograms?: ReadonlyMap<number, RaceProgramEntry>
): number {
  if (preview.course_id > 0) return preview.course_id;
  const fromCatalog = racePrograms?.get(preview.program_id)?.courseId;
  return fromCatalog && fromCatalog > 0 ? fromCatalog : 0;
}

export function buildCareerRaceMonteCarloBody(
  preview: LiveCareerRacePreviewPayload,
  options: {
    courseId?: number;
    runningStyleOverride?: number;
    livePlayerSkills?: readonly LiveSkillPayload[];
    extraPlayerSkillIds?: readonly number[];
    runs?: number;
    seed?: number;
    seeds?: number[];
  } = {}
): MonteCarloBody {
  const courseId = options.courseId && options.courseId > 0 ? options.courseId : preview.course_id;
  const preserveTeams = hasMultipleTeams(preview.runners);

  const runnerInputs: MonteCarloRunnerInput[] = preview.runners.map((runner, idx) => {
    const isPlayer = idx === preview.player_index;
    const style =
      isPlayer && options.runningStyleOverride && options.runningStyleOverride >= 1
        ? options.runningStyleOverride
        : runner.running_style;
    const skills = normalizeRunnerSkillsForSim({
      runner,
      livePlayerSkills: isPlayer ? options.livePlayerSkills : undefined,
      extraSkillIds: isPlayer ? options.extraPlayerSkillIds : undefined
    });
    return {
      trainee: {
        speed: String(Math.max(1, Math.min(3000, runner.stats[0]))),
        stamina: String(Math.max(1, Math.min(3000, runner.stats[1]))),
        power: String(Math.max(1, Math.min(3000, runner.stats[2]))),
        guts: String(Math.max(1, Math.min(3000, runner.stats[3]))),
        wisdom: String(Math.max(1, Math.min(3000, runner.stats[4]))),
        runningStyle: runningStyleCodeToName(style),
        motivation: String(Math.max(1, Math.min(5, runner.motivation))),
        distanceAptitudes: [
          aptitudeNumberToGrade(runner.aptitudes.distance[0]),
          aptitudeNumberToGrade(runner.aptitudes.distance[1]),
          aptitudeNumberToGrade(runner.aptitudes.distance[2]),
          aptitudeNumberToGrade(runner.aptitudes.distance[3])
        ],
        styleAptitudes: [
          aptitudeNumberToGrade(runner.aptitudes.style[0]),
          aptitudeNumberToGrade(runner.aptitudes.style[1]),
          aptitudeNumberToGrade(runner.aptitudes.style[2]),
          aptitudeNumberToGrade(runner.aptitudes.style[3])
        ],
        groundAptitudes: [
          aptitudeNumberToGrade(runner.aptitudes.ground[0]),
          aptitudeNumberToGrade(runner.aptitudes.ground[1])
        ]
      },
      frameOrder: runner.frame_order,
      teamId: preserveTeams ? runner.team_id : 0,
      hasViewerId: isPlayer,
      fanCount: runner.fan_count ?? MAX_TIER_FAN_COUNT,
      singleModeWinCount: runner.single_mode_win_count,
      skills: skills.map((s) => ({ skillId: s.skill_id, level: s.level }))
    };
  });

  const body = buildMonteCarloRequest({
    isCareer: true,
    courseId,
    seed: options.seed ?? randomPositiveSeed(),
    setup: {
      raceInstanceId: preview.race_instance_id,
      raceType: 6,
      season: preview.season,
      weather: preview.weather,
      ground: preview.ground_condition,
      startTimeType: preview.start_time
    },
    runners: runnerInputs,
    runs: options.runs ?? CAREER_PRE_RACE_RUNS,
    seeds: options.seeds,
    outputMode: 'results',
    gateOrder: 'sent'
  });

  for (let idx = 0; idx < body.input.runners.length; idx += 1) {
    const rawRunner = preview.runners[idx];
    const builtRunner = body.input.runners[idx];
    if (rawRunner && builtRunner) {
      builtRunner.single_mode_team_rank = Math.max(0, Math.min(255, rawRunner.team_rank));
    }
  }

  if (preserveTeams) {
    const memberCounters = new Map<number, number>();
    for (const r of body.input.runners) {
      if (r.team_id > 0) {
        const next = (memberCounters.get(r.team_id) ?? 0) + 1;
        memberCounters.set(r.team_id, next);
        r.team_member_id = next;
      }
    }
  }

  return body;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function summarizeCareerRaceOdds(
  preview: LiveCareerRacePreviewPayload,
  result: MonteCarloResult,
  options: {
    targetRank?: number;
    goalProtectionRank?: number | null;
    rawAttempt0Result?: MonteCarloResult | null;
    rerollCount?: number;
  } = {}
): CareerRaceOddsSummary {
  const playerIdx = preview.player_index;
  const targetRank = Math.max(1, Math.min(preview.runners.length, options.targetRank ?? 1));
  const goalProtectionRank =
    options.goalProtectionRank && options.goalProtectionRank >= 1
      ? Math.min(preview.runners.length, options.goalProtectionRank)
      : null;
  const runs = result.finish_order.length;
  const runnerCount = preview.runners.length;

  const useAnalyticalGoalProtection =
    goalProtectionRank !== null && !options.rawAttempt0Result && runs > 0;

  let rawTargetPassCount = 0;
  let rawGoalFailCount = 0;
  const playerPlaces = new Array<number>(runs);
  for (let r = 0; r < runs; r += 1) {
    const place = playerPlaceInOrder(result.finish_order[r], playerIdx);
    playerPlaces[r] = place;
    if (place <= targetRank) rawTargetPassCount += 1;
    if (goalProtectionRank !== null && place > goalProtectionRank) {
      rawGoalFailCount += 1;
    }
  }

  let passWeight = 1;
  let failWeight = 1;
  if (useAnalyticalGoalProtection && rawGoalFailCount > 0 && rawGoalFailCount < runs) {
    const q = rawGoalFailCount / runs;
    passWeight = 1 + q + q * q;
    failWeight = q * q;
  }

  let winWeight = 0;
  let targetPassWeight = 0;
  let top3Weight = 0;
  let top5Weight = 0;
  let totalPlaceWeight = 0;
  let bestPlace = runnerCount;
  let worstPlace = 1;
  const histWeights: [number, number, number, number, number] = [0, 0, 0, 0, 0];

  const runnerWinWeights = new Array<number>(runnerCount).fill(0);
  const runnerPlaceWeights = new Array<number>(runnerCount).fill(0);

  for (let r = 0; r < runs; r += 1) {
    const order = result.finish_order[r] ?? [];
    const weight =
      useAnalyticalGoalProtection && goalProtectionRank !== null
        ? (playerPlaces[r] ?? runnerCount) <= goalProtectionRank
          ? passWeight
          : failWeight
        : 1;
    for (let pos = 0; pos < order.length; pos += 1) {
      const source = order[pos];
      if (source === undefined || source < 0 || source >= runnerCount) continue;
      const place = pos + 1;
      runnerPlaceWeights[source] = (runnerPlaceWeights[source] ?? 0) + place * weight;
      if (place === 1) runnerWinWeights[source] = (runnerWinWeights[source] ?? 0) + weight;

      if (source === playerIdx) {
        totalPlaceWeight += place * weight;
        if (place < bestPlace) bestPlace = place;
        if (place > worstPlace) worstPlace = place;
        if (place === 1) {
          winWeight += weight;
          histWeights[0] += weight;
        } else if (place === 2) {
          histWeights[1] += weight;
        } else if (place === 3) {
          histWeights[2] += weight;
        } else if (place <= 5) {
          histWeights[3] += weight;
        } else {
          histWeights[4] += weight;
        }
        if (place <= targetRank) targetPassWeight += weight;
        if (place <= 3) top3Weight += weight;
        if (place <= 5) top5Weight += weight;
      }
    }
  }

  const histogram: [number, number, number, number, number] = [
    Math.round(histWeights[0]),
    Math.round(histWeights[1]),
    Math.round(histWeights[2]),
    Math.round(histWeights[3]),
    Math.round(histWeights[4])
  ];
  if (runs > 0) {
    const histSum = histogram[0] + histogram[1] + histogram[2] + histogram[3] + histogram[4];
    if (histSum !== runs) {
      let maxIdx = 0;
      for (let i = 1; i < 5; i += 1) {
        if (histWeights[i]! > histWeights[maxIdx]!) maxIdx = i;
      }
      histogram[maxIdx] = Math.max(0, histogram[maxIdx]! + (runs - histSum));
    }
  }

  let fullSpurtPct: number | null = null;
  if (result.last_spurt_decisions && result.last_spurt_decisions.length === runs && runs > 0) {
    let fullWeight = 0;
    for (let r = 0; r < runs; r += 1) {
      const weight =
        useAnalyticalGoalProtection && goalProtectionRank !== null
          ? (playerPlaces[r] ?? runnerCount) <= goalProtectionRank
            ? passWeight
            : failWeight
          : 1;
      if (result.last_spurt_decisions[r]?.[playerIdx] === 1) fullWeight += weight;
    }
    fullSpurtPct = round1((fullWeight / runs) * 100);
  }

  let survivedPct: number | null = null;
  if (result.final_hp && result.final_hp.length === runs && runs > 0) {
    let survivedWeight = 0;
    for (let r = 0; r < runs; r += 1) {
      const weight =
        useAnalyticalGoalProtection && goalProtectionRank !== null
          ? (playerPlaces[r] ?? runnerCount) <= goalProtectionRank
            ? passWeight
            : failWeight
          : 1;
      const hp = result.final_hp[r]?.[playerIdx];
      if (typeof hp === 'number' && hp > 0) survivedWeight += weight;
    }
    survivedPct = round1((survivedWeight / runs) * 100);
  }

  let avgHpDeficit: number | null = null;
  if (result.hp_deficit && result.hp_deficit.length === runs && runs > 0) {
    let deficitSum = 0;
    for (let r = 0; r < runs; r += 1) {
      const weight =
        useAnalyticalGoalProtection && goalProtectionRank !== null
          ? (playerPlaces[r] ?? runnerCount) <= goalProtectionRank
            ? passWeight
            : failWeight
          : 1;
      const d = result.hp_deficit[r]?.[playerIdx];
      if (typeof d === 'number' && d > 0) deficitSum += d * weight;
    }
    avgHpDeficit = Math.round(deficitSum / runs);
  }

  const denom = Math.max(1, runs);
  const winCount = Math.max(0, Math.min(runs, Math.round(winWeight)));
  const targetPassCount = Math.max(0, Math.min(runs, Math.round(targetPassWeight)));
  const winPct = round1((winWeight / denom) * 100);
  const targetPassPct = round1((targetPassWeight / denom) * 100);
  const failCount = Math.max(0, runs - targetPassCount);
  const failPct = round1(((denom - targetPassWeight) / denom) * 100);

  let rawTargetPassPct = round1((rawTargetPassCount / denom) * 100);
  let rawFailPct = round1(((denom - rawTargetPassCount) / denom) * 100);
  if (options.rawAttempt0Result && options.rawAttempt0Result.finish_order.length > 0) {
    const rawRuns = options.rawAttempt0Result.finish_order.length;
    let rawPass = 0;
    for (let r = 0; r < rawRuns; r += 1) {
      if (playerPlaceInOrder(options.rawAttempt0Result.finish_order[r], playerIdx) <= targetRank) {
        rawPass += 1;
      }
    }
    rawTargetPassPct = round1((rawPass / rawRuns) * 100);
    rawFailPct = round1(((rawRuns - rawPass) / rawRuns) * 100);
  }
  const rerollCount = Math.max(
    0,
    Math.min(runs, options.rerollCount ?? (useAnalyticalGoalProtection ? rawGoalFailCount : 0))
  );
  const rerollPct = round1((rerollCount / denom) * 100);
  const top3Pct = round1((top3Weight / denom) * 100);
  const top5Pct = round1((top5Weight / denom) * 100);
  const avgPlace = runs > 0 ? round1(totalPlaceWeight / runs) : 0;

  const hpShortage =
    (fullSpurtPct !== null && fullSpurtPct < 85) || (survivedPct !== null && survivedPct < 95);

  const topThreats: CareerRaceThreat[] = preview.runners
    .map((runner, idx): CareerRaceThreat | null => {
      if (idx === playerIdx) return null;
      return {
        index: idx,
        name: runner.name,
        frameOrder: runner.frame_order,
        popularity: runner.popularity,
        runningStyle: runner.running_style,
        cardId: runner.card_id,
        charaId: runner.chara_id,
        mobId: runner.mob_id,
        stats: runner.stats,
        winPct: round1(((runnerWinWeights[idx] ?? 0) / denom) * 100),
        avgPlace: runs > 0 ? round1((runnerPlaceWeights[idx] ?? 0) / runs) : runnerCount
      };
    })
    .filter((item): item is CareerRaceThreat => item !== null)
    .sort((a, b) => b.winPct - a.winPct || a.avgPlace - b.avgPlace || a.frameOrder - b.frameOrder)
    .slice(0, 3);

  return {
    runs,
    targetRank,
    goalProtectionRank,
    winCount,
    winPct,
    targetPassCount,
    targetPassPct,
    failCount,
    failPct,
    rawTargetPassPct,
    rawFailPct,
    rerollCount,
    rerollPct,
    top3Pct,
    top5Pct,
    avgPlace,
    bestPlace: runs > 0 ? bestPlace : 0,
    worstPlace: runs > 0 ? worstPlace : 0,
    finishHistogram: histogram,
    fullSpurtPct,
    survivedPct,
    avgHpDeficit,
    hpShortage,
    topThreats
  };
}

function distanceBandFromMeters(distance: number): 'sprint' | 'mile' | 'medium' | 'long' | null {
  if (!Number.isFinite(distance) || distance <= 0) return null;
  if (distance <= 1400) return 'sprint';
  if (distance <= 1800) return 'mile';
  if (distance <= 2400) return 'medium';
  return 'long';
}

function groundTagFromCode(ground: number): 'turf' | 'dirt' | null {
  if (ground === 1) return 'turf';
  if (ground === 2) return 'dirt';
  return null;
}

function styleTagFromCode(style: number): 'front' | 'pace' | 'late' | 'end' {
  if (style === 1 || style === 5) return 'front';
  if (style === 3) return 'late';
  if (style === 4) return 'end';
  return 'pace';
}

function isSkillConditionCompatible(
  skillData: SkillData | undefined,
  distance: number,
  ground: number,
  runningStyle: number
): boolean {
  const raw = (skillData?.conditions ?? '').toLowerCase();
  if (!raw) return true;
  const tokens = new Set(raw.split(/\s+/).filter(Boolean));

  const distTokens = ['sprint', 'mile', 'medium', 'long'].filter((t) => tokens.has(t));
  const raceDist = distanceBandFromMeters(distance);
  if (raceDist && distTokens.length > 0 && !distTokens.includes(raceDist)) return false;

  const groundTokens = ['turf', 'dirt'].filter((t) => tokens.has(t));
  const raceGround = groundTagFromCode(ground);
  if (raceGround && groundTokens.length > 0 && !groundTokens.includes(raceGround)) return false;

  const styleTokens = ['front', 'pace', 'late', 'end'].filter((t) => tokens.has(t));
  const runnerStyle = styleTagFromCode(runningStyle);
  if (styleTokens.length > 0 && !styleTokens.includes(runnerStyle)) return false;

  return true;
}

function isRecoverySkill(skillData: SkillData | undefined, name: string): boolean {
  const icon = skillData?.icon ?? '';
  if (icon.startsWith('utx_ico_skill_300')) return false;
  if (/utx_ico_skill_2002[1-9]/.test(icon)) return true;
  const text = `${name} ${skillData?.description ?? ''}`.toLowerCase();
  if (/(drain|fluster|decrease|fatigue|lower.*endurance)/i.test(text)) return false;
  return /(recover|restore|endurance|stamina|breath|hydration|maestro|gourmand)/i.test(text);
}

function isSpeedOrAccelSkill(skillData: SkillData | undefined): boolean {
  const icon = skillData?.icon ?? '';
  return /utx_ico_skill_200[145]/.test(icon) || /utx_ico_skill_100/.test(icon);
}

function defaultBaseCost(tier: ParentBuyTier, skillData?: SkillData): number {
  if (skillData?.baseCost && skillData.baseCost > 0) return skillData.baseCost;
  if (tier === 'gold') return 180;
  if (tier === 'double-circle') return 130;
  return 160;
}

function tierRank(tier: ParentBuyTier): number {
  if (tier === 'gold') return 3;
  if (tier === 'double-circle') return 2;
  return 1;
}

export function buildBuyablePreRaceCandidates(params: {
  preview: LiveCareerRacePreviewPayload;
  runningStyle: number;
  spBudget: number;
  hasFastLearner: boolean;
  learnedSkills: readonly CareerSkillBadgeData[];
  skillHints: readonly CareerSkillHintData[];
  skillsCatalog?: ReadonlyMap<number, SkillData>;
  hpShortage?: boolean;
  limit?: number;
}): PreRaceBuyableSkill[] {
  const {
    preview,
    runningStyle,
    spBudget,
    hasFastLearner,
    learnedSkills,
    skillHints,
    skillsCatalog
  } = params;
  const hpShortage = Boolean(params.hpShortage);
  const limit = Math.max(
    1,
    Math.min(MAX_CANDIDATE_PAYLOAD, Math.trunc(params.limit ?? MAX_CANDIDATE_PAYLOAD))
  );
  const budget = Math.max(0, Math.trunc(spBudget));
  if (budget <= 0 || skillHints.length === 0) return [];

  const ownedIds = new Set<number>();
  const ownedBestByKey = new Map<string, ParentBuyTier>();
  const playerRunner = preview.runners[preview.player_index];

  for (const sk of learnedSkills) {
    ownedIds.add(sk.skillId);
    const cat = skillsCatalog?.get(sk.skillId);
    const { tier } = classifySkillSparkTier({
      skillId: sk.skillId,
      name: sk.name,
      rarity: sk.rarity,
      skillData: cat
    });
    const key = sparkKeyForSkill(sk.skillId, sk.name, skillsCatalog);
    const prev = ownedBestByKey.get(key);
    if (!prev || tierRank(tier) > tierRank(prev)) ownedBestByKey.set(key, tier);
  }
  if (playerRunner) {
    for (const sk of playerRunner.skills) {
      ownedIds.add(sk.skill_id);
      const cat = skillsCatalog?.get(sk.skill_id);
      if (cat) {
        const { tier } = classifySkillSparkTier({
          skillId: sk.skill_id,
          name: cat.name,
          rarity: cat.rarity,
          skillData: cat
        });
        const key = sparkKeyForSkill(sk.skill_id, cat.name, skillsCatalog);
        const prev = ownedBestByKey.get(key);
        if (!prev || tierRank(tier) > tierRank(prev)) ownedBestByKey.set(key, tier);
      }
    }
  }

  const lowerWhiteHintByKey = new Map<string, CareerSkillHintData>();
  for (const hint of skillHints) {
    if (ownedIds.has(hint.skillId)) continue;
    const cat = hint.skillData ?? skillsCatalog?.get(hint.skillId);
    const { tier } = classifySkillSparkTier({
      skillId: hint.skillId,
      name: hint.name,
      rarity: hint.rarity,
      skillData: cat
    });
    if (tier === 'white') {
      lowerWhiteHintByKey.set(sparkKeyForSkill(hint.skillId, hint.name, skillsCatalog), hint);
    }
  }

  const eligible: PreRaceBuyableSkill[] = [];
  const seenSkillIds = new Set<number>();

  for (const hint of skillHints) {
    if (ownedIds.has(hint.skillId) || seenSkillIds.has(hint.skillId)) continue;
    const cat = hint.skillData ?? skillsCatalog?.get(hint.skillId);
    if (!isSkillConditionCompatible(cat, preview.distance, preview.ground, runningStyle)) {
      continue;
    }

    const { tier, tierLabel } = classifySkillSparkTier({
      skillId: hint.skillId,
      name: hint.name,
      rarity: hint.rarity,
      skillData: cat
    });
    const sparkKey = sparkKeyForSkill(hint.skillId, hint.name, skillsCatalog);
    const ownedTier = ownedBestByKey.get(sparkKey);
    if (ownedTier && tierRank(tier) <= tierRank(ownedTier)) continue;

    let totalCost = discountedSkillCost(defaultBaseCost(tier, cat), hint.hintLevel, hasFastLearner);
    let requiresSkillId: number | null = null;
    let requiresSkillName: string | null = null;
    const skillIdsToAdd: number[] = [];

    if (tier !== 'white' && !ownedTier) {
      const lowerHint = lowerWhiteHintByKey.get(sparkKey);
      if (lowerHint && lowerHint.skillId !== hint.skillId) {
        const lowerCat = lowerHint.skillData ?? skillsCatalog?.get(lowerHint.skillId);
        totalCost += discountedSkillCost(
          defaultBaseCost('white', lowerCat),
          lowerHint.hintLevel,
          hasFastLearner
        );
        requiresSkillId = lowerHint.skillId;
        requiresSkillName = lowerHint.name;
        skillIdsToAdd.push(lowerHint.skillId);
      } else {
        totalCost += discountedSkillCost(160, 0, hasFastLearner);
      }
    }
    skillIdsToAdd.push(hint.skillId);

    if (totalCost <= 0 || totalCost > budget) continue;
    seenSkillIds.add(hint.skillId);

    const resolvedIcon = hint.icon ?? (cat?.icon ? skillIcon(cat.icon) : undefined);

    eligible.push({
      id: `skill:${hint.skillId}`,
      skillId: hint.skillId,
      name: hint.name,
      icon: resolvedIcon,
      tier,
      tierLabel,
      hintLevel: hint.hintLevel,
      spCost: totalCost,
      requiresSkillId,
      requiresSkillName,
      skillIdsToAdd,
      sparkKey,
      isRecovery: isRecoverySkill(cat, hint.name),
      isSpeedOrAccel: isSpeedOrAccelSkill(cat)
    });
  }

  if (eligible.length <= limit) {
    return eligible.sort((a, b) => a.spCost - b.spCost || a.skillId - b.skillId);
  }

  const picked = new Map<number, PreRaceBuyableSkill>();
  const addFrom = (list: PreRaceBuyableSkill[], addLimit: number) => {
    let added = 0;
    for (const item of list) {
      if (picked.size >= limit || added >= addLimit) break;
      if (picked.has(item.skillId)) continue;
      picked.set(item.skillId, item);
      added += 1;
    }
  };

  if (hpShortage) {
    const cheapRecoveries = eligible
      .filter((s) => s.isRecovery)
      .sort((a, b) => a.spCost - b.spCost);
    addFrom(cheapRecoveries, 3);
    const goldRecoveries = eligible
      .filter((s) => s.isRecovery && s.tier === 'gold')
      .sort((a, b) => a.spCost - b.spCost);
    addFrom(goldRecoveries, 1);
  }

  const cheapestSpeedAccel = eligible
    .filter((s) => s.isSpeedOrAccel)
    .sort((a, b) => a.spCost - b.spCost);
  addFrom(cheapestSpeedAccel, 4);

  const cheapestAny = [...eligible].sort((a, b) => a.spCost - b.spCost);
  addFrom(cheapestAny, 3);

  const strongestGold = eligible
    .filter((s) => s.tier === 'gold')
    .sort((a, b) => a.spCost - b.spCost);
  addFrom(strongestGold, 2);

  addFrom(cheapestAny, limit);

  return Array.from(picked.values()).sort((a, b) => a.spCost - b.spCost || a.skillId - b.skillId);
}

export function recommendMinimumSpAction(params: {
  baseline: CareerRaceOddsSummary;
  spBudget: number;
  safeTargetPct: number;
  styleOptions: PreRaceStyleOption[];
  skillOptions: PreRaceSkillOption[];
}): {
  recommendation: PreRaceRecommendation;
  rankedSkillOptions: PreRaceSkillOption[];
} {
  const { baseline, spBudget, safeTargetPct, styleOptions, skillOptions } = params;
  const budget = Math.max(0, Math.trunc(spBudget));
  const targetLabel = baseline.targetRank <= 1 ? 'win' : `Top ${baseline.targetRank}`;

  const rankedSkillOptions = [...skillOptions].sort((a, b) => {
    if (a.meetsSafeTarget !== b.meetsSafeTarget) return a.meetsSafeTarget ? -1 : 1;
    if (a.meetsSafeTarget && b.meetsSafeTarget) {
      return (
        a.totalSpCost - b.totalSpCost ||
        b.summary.targetPassPct - a.summary.targetPassPct ||
        b.summary.winPct - a.summary.winPct ||
        a.summary.avgPlace - b.summary.avgPlace
      );
    }
    return (
      b.targetGainPct - a.targetGainPct ||
      a.totalSpCost - b.totalSpCost ||
      b.summary.winPct - a.summary.winPct
    );
  });

  if (baseline.targetPassPct >= safeTargetPct) {
    return {
      rankedSkillOptions,
      recommendation: {
        kind: 'save_already_safe',
        tone: 'success',
        headline: 'Save your SP',
        detail: `${baseline.targetPassPct.toFixed(0)}% ${targetLabel} (${baseline.failPct.toFixed(0)}% fail). No skill purchase needed.`,
        spToSpend: 0,
        spSaved: budget,
        recommendedStyle: null,
        recommendedBuy: null
      }
    };
  }

  const alternateStyles = styleOptions
    .filter((s) => !s.isCurrent)
    .sort(
      (a, b) =>
        b.summary.targetPassPct - a.summary.targetPassPct ||
        b.summary.winPct - a.summary.winPct ||
        a.summary.avgPlace - b.summary.avgPlace
    );
  const bestFreeStyle = alternateStyles[0] ?? null;

  if (bestFreeStyle && bestFreeStyle.summary.targetPassPct >= safeTargetPct) {
    return {
      rankedSkillOptions,
      recommendation: {
        kind: 'switch_style_free',
        tone: 'success',
        headline: `Switch to ${bestFreeStyle.label} (0 SP)`,
        detail: `Raises ${targetLabel} from ${baseline.targetPassPct.toFixed(0)}% to ${bestFreeStyle.summary.targetPassPct.toFixed(0)}% (${bestFreeStyle.summary.failPct.toFixed(0)}% fail) without spending SP.`,
        spToSpend: 0,
        spSaved: budget,
        recommendedStyle: bestFreeStyle,
        recommendedBuy: null
      }
    };
  }

  const cheapestSafeBuy = rankedSkillOptions.find((opt) => opt.meetsSafeTarget) ?? null;
  if (cheapestSafeBuy) {
    return {
      rankedSkillOptions,
      recommendation: {
        kind: 'buy_min_sp_safe',
        tone: 'info',
        headline: `Buy ${cheapestSafeBuy.label} (${cheapestSafeBuy.totalSpCost} SP)`,
        detail: `Least SP to reach ${cheapestSafeBuy.summary.targetPassPct.toFixed(0)}% ${targetLabel} (${cheapestSafeBuy.summary.failPct.toFixed(0)}% fail). Keeps ${cheapestSafeBuy.spRemainingAfter} SP for later.`,
        spToSpend: cheapestSafeBuy.totalSpCost,
        spSaved: cheapestSafeBuy.spRemainingAfter,
        recommendedStyle: null,
        recommendedBuy: cheapestSafeBuy
      }
    };
  }

  const meaningful = rankedSkillOptions.filter(
    (opt) =>
      opt.targetGainPct >= MIN_MEANINGFUL_GAIN_PCT || opt.winGainPct >= MIN_MEANINGFUL_GAIN_PCT
  );
  const maxPaidGain =
    meaningful.length > 0 ? Math.max(...meaningful.map((opt) => opt.targetGainPct)) : 0;

  if (
    bestFreeStyle &&
    bestFreeStyle.targetGainPct >= MIN_MEANINGFUL_GAIN_PCT &&
    bestFreeStyle.targetGainPct >= maxPaidGain - 3
  ) {
    return {
      rankedSkillOptions,
      recommendation: {
        kind: 'switch_style_free',
        tone: 'info',
        headline: `Switch to ${bestFreeStyle.label} (0 SP)`,
        detail: `Raises ${targetLabel} from ${baseline.targetPassPct.toFixed(0)}% to ${bestFreeStyle.summary.targetPassPct.toFixed(0)}% (${bestFreeStyle.summary.failPct.toFixed(0)}% fail) without spending SP.`,
        spToSpend: 0,
        spSaved: budget,
        recommendedStyle: bestFreeStyle,
        recommendedBuy: null
      }
    };
  }

  if (meaningful.length > 0) {
    const nearBest = meaningful
      .filter((opt) => opt.targetGainPct >= maxPaidGain - 3)
      .sort(
        (a, b) =>
          a.totalSpCost - b.totalSpCost ||
          b.targetGainPct - a.targetGainPct ||
          b.summary.winPct - a.summary.winPct
      );
    const pick = nearBest[0] ?? meaningful[0]!;
    return {
      rankedSkillOptions,
      recommendation: {
        kind: 'buy_best_boost',
        tone: 'warning',
        headline: `Buy ${pick.label} (${pick.totalSpCost} SP)`,
        detail: `Lifts ${targetLabel} to ${pick.summary.targetPassPct.toFixed(0)}% (+${pick.targetGainPct.toFixed(0)}%, ${pick.summary.failPct.toFixed(0)}% fail) while keeping ${pick.spRemainingAfter} SP.`,
        spToSpend: pick.totalSpCost,
        spSaved: pick.spRemainingAfter,
        recommendedStyle: null,
        recommendedBuy: pick
      }
    };
  }

  return {
    rankedSkillOptions,
    recommendation: {
      kind: 'save_no_fix',
      tone: 'warning',
      headline: 'Hold your SP',
      detail:
        budget <= 0
          ? `No SP available to buy skills (${baseline.failPct.toFixed(0)}% fail risk).`
          : `No affordable hint adds at least +${MIN_MEANINGFUL_GAIN_PCT}% ${targetLabel}. Keep your ${budget} SP.`,
      spToSpend: 0,
      spSaved: budget,
      recommendedStyle: null,
      recommendedBuy: null
    }
  };
}

function makeSkillOption(params: {
  id: string;
  skills: PreRaceBuyableSkill[];
  spBudget: number;
  safeTargetPct: number;
  baseline: CareerRaceOddsSummary;
  summary: CareerRaceOddsSummary;
}): PreRaceSkillOption {
  const { id, skills, spBudget, safeTargetPct, baseline, summary } = params;
  const totalSpCost = skills.reduce((acc, s) => acc + s.spCost, 0);
  const targetGainPct = round1(summary.targetPassPct - baseline.targetPassPct);
  const winGainPct = round1(summary.winPct - baseline.winPct);
  const failDropPct = round1(baseline.failPct - summary.failPct);
  return {
    id,
    skills,
    label: skills.map((s) => s.name).join(' + '),
    totalSpCost,
    spRemainingAfter: Math.max(0, Math.trunc(spBudget) - totalSpCost),
    summary,
    targetGainPct,
    winGainPct,
    failDropPct,
    gainPer100Sp: totalSpCost > 0 ? round1((targetGainPct / totalSpCost) * 100) : 0,
    meetsSafeTarget: summary.targetPassPct >= safeTargetPct
  };
}

function runningStyleNameToCode(name: RunningStyleSimName): number {
  if (name === 'Nige') return 1;
  if (name === 'Sashi') return 3;
  if (name === 'Oikomi') return 4;
  if (name === 'Oonige') return 5;
  return 2;
}

function normalizeCandidateSkillIds(
  ownUnique: number | null,
  skillIds: readonly number[]
): number[] {
  const seen = new Set<number>();
  for (const rawId of skillIds) {
    let skillId = Math.trunc(rawId);
    if (!Number.isInteger(skillId) || skillId <= 0) continue;
    if (ownUnique !== null && skillId >= 100000 && skillId < 200000 && skillId !== ownUnique) {
      skillId += 800000;
    }
    seen.add(skillId);
  }
  return Array.from(seen);
}

function mapCareerPreRaceThreats(
  preview: LiveCareerRacePreviewPayload,
  threats: CareerPreRaceOddsSummaryResult['top_threats']
): CareerRaceThreat[] {
  const mapped: CareerRaceThreat[] = [];
  for (const threat of threats) {
    const runner = preview.runners[threat.source_input_index];
    if (!runner) continue;
    mapped.push({
      index: threat.source_input_index,
      name: runner.name,
      frameOrder: runner.frame_order,
      popularity: runner.popularity,
      runningStyle: runner.running_style,
      cardId: runner.card_id,
      charaId: runner.chara_id,
      mobId: runner.mob_id,
      stats: runner.stats,
      winPct: threat.win_pct,
      avgPlace: threat.avg_place
    });
  }
  return mapped;
}

function mapCareerPreRaceSummary(
  preview: LiveCareerRacePreviewPayload,
  summary: CareerPreRaceOddsSummaryResult
): CareerRaceOddsSummary {
  return {
    runs: summary.runs,
    targetRank: summary.target_rank,
    goalProtectionRank: summary.goal_protection_rank,
    winCount: summary.win_count,
    winPct: summary.win_pct,
    targetPassCount: summary.target_pass_count,
    targetPassPct: summary.target_pass_pct,
    failCount: summary.fail_count,
    failPct: summary.fail_pct,
    rawTargetPassPct: summary.raw_target_pass_pct,
    rawFailPct: summary.raw_fail_pct,
    rerollCount: summary.reroll_count,
    rerollPct: summary.reroll_pct,
    top3Pct: summary.top3_pct,
    top5Pct: summary.top5_pct,
    avgPlace: summary.avg_place,
    bestPlace: summary.best_place,
    worstPlace: summary.worst_place,
    finishHistogram: summary.finish_histogram,
    fullSpurtPct: summary.full_spurt_pct ?? null,
    survivedPct: summary.survived_pct ?? null,
    avgHpDeficit: summary.avg_hp_deficit ?? null,
    hpShortage: summary.hp_shortage,
    topThreats: mapCareerPreRaceThreats(preview, summary.top_threats)
  };
}

function playerStyleAptitudeGrade(
  playerRunner: LiveCareerRaceRunnerPayload,
  runningStyle: number
): AptitudeGrade {
  const index = Math.min(3, Math.max(0, (runningStyle === 5 ? 1 : runningStyle) - 1));
  return aptitudeNumberToGrade(playerRunner.aptitudes.style[index] ?? 1);
}

function buildPreRaceSkillCandidatesPayload(
  playerRunner: LiveCareerRaceRunnerPayload,
  candidates: readonly PreRaceBuyableSkill[]
): Array<Record<string, unknown>> {
  const ownUnique = ownUniqueSkillIdForCard(playerRunner.card_id);
  const payloads: Array<Record<string, unknown>> = [];
  for (const cand of candidates) {
    const skillIds = normalizeCandidateSkillIds(ownUnique, cand.skillIdsToAdd).slice(0, 8);
    if (skillIds.length === 0) continue;
    payloads.push({
      id: cand.id,
      skill_ids: skillIds,
      sp_cost: cand.spCost,
      spark_key: cand.sparkKey,
      is_recovery: cand.isRecovery,
      is_speed_or_accel: cand.isSpeedOrAccel,
      is_gold: cand.tier === 'gold'
    });
  }
  return payloads;
}

export async function runPreRaceAnalysis(params: {
  preview: LiveCareerRacePreviewPayload;
  simulator: PreRaceSimulatorClient;
  courseId?: number;
  runningStyleOverride?: number;
  targetRank?: number;
  goalRankTarget?: number | null;
  spBudget: number;
  hasFastLearner: boolean;
  learnedSkills: readonly CareerSkillBadgeData[];
  skillHints: readonly CareerSkillHintData[];
  livePlayerSkills?: readonly LiveSkillPayload[];
  skillsCatalog?: ReadonlyMap<number, SkillData>;
  runs?: number;
  seed?: number;
  forceSkillScan?: boolean;
  signal?: AbortSignal;
}): Promise<PreRaceAnalysisResult> {
  const {
    preview,
    simulator,
    spBudget,
    hasFastLearner,
    learnedSkills,
    skillHints,
    livePlayerSkills,
    skillsCatalog,
    signal
  } = params;
  const courseId = params.courseId && params.courseId > 0 ? params.courseId : preview.course_id;
  if (!courseId) {
    throw new Error('Could not resolve the course ID for this career race.');
  }

  const playerRunner = preview.runners[preview.player_index]!;
  const activeStyle = params.runningStyleOverride ?? playerRunner.running_style;
  const targetRank = Math.max(1, Math.min(preview.runners.length, params.targetRank ?? 1));
  const goalProtectionRank =
    params.goalRankTarget && params.goalRankTarget >= 1
      ? Math.min(preview.runners.length, params.goalRankTarget)
      : null;
  const safeTargetPct = safeThresholdForTarget(targetRank);
  const runs = params.runs ?? CAREER_PRE_RACE_RUNS;
  const budget = Math.max(0, Math.trunc(spBudget));

  const deterministicSeed =
    params.seed ?? deterministicCareerRaceSeed(preview, courseId, activeStyle, livePlayerSkills);
  const baseBody = buildCareerRaceMonteCarloBody(preview, {
    courseId,
    runningStyleOverride: activeStyle,
    livePlayerSkills,
    runs,
    seed: deterministicSeed
  });

  const allCandidates = buildBuyablePreRaceCandidates({
    preview,
    runningStyle: activeStyle,
    spBudget: budget,
    hasFastLearner,
    learnedSkills,
    skillHints,
    skillsCatalog
  });
  const candidateById = new Map(allCandidates.map((cand) => [cand.id, cand]));

  const response = await simulator.careerPreRace({
    body: {
      isCareer: true,
      input: baseBody.input,
      source_input_index: preview.player_index,
      runs,
      output_format: 'msgpack',
      target_rank: targetRank,
      goal_protection_rank: goalProtectionRank,
      safe_target_pct: safeTargetPct,
      scan_upgrades: preview.stage !== 'started',
      force_skill_scan: Boolean(params.forceSkillScan),
      styles: preview.is_force_running_style ? [] : null,
      skill_candidates: buildPreRaceSkillCandidatesPayload(playerRunner, allCandidates),
      sp_budget: budget,
      max_single_candidates: MAX_SINGLE_CANDIDATES,
      allow_combos: Boolean(params.forceSkillScan) || preview.stage !== 'projected',
      max_combos: MAX_COMBO_CANDIDATES,
      include_baseline_result: true
    },
    signal
  });
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');

  const result = response.result;
  const baseline = mapCareerPreRaceSummary(preview, result.baseline);
  const currentStyleOption: PreRaceStyleOption = {
    runningStyle: activeStyle,
    label: runningStyleLabel(activeStyle),
    aptitudeGrade: playerStyleAptitudeGrade(playerRunner, activeStyle),
    isCurrent: true,
    summary: baseline,
    targetGainPct: 0,
    winGainPct: 0
  };

  const currentStyleCode = activeStyle === 5 ? 1 : activeStyle;
  const styleOptions: PreRaceStyleOption[] = [currentStyleOption];
  for (const item of result.styles) {
    const runningStyle = runningStyleNameToCode(item.running_style);
    if (runningStyle === activeStyle || runningStyle === currentStyleCode) continue;
    styleOptions.push({
      runningStyle,
      label: runningStyleLabel(runningStyle),
      aptitudeGrade: playerStyleAptitudeGrade(playerRunner, runningStyle),
      isCurrent: false,
      summary: mapCareerPreRaceSummary(preview, item.summary),
      targetGainPct: item.target_gain_pct,
      winGainPct: item.win_gain_pct
    });
  }
  styleOptions.sort((a, b) => a.runningStyle - b.runningStyle);

  const skillOptions: PreRaceSkillOption[] = [];
  for (const item of result.skills) {
    const cand = candidateById.get(item.id);
    if (!cand) continue;
    skillOptions.push(
      makeSkillOption({
        id: cand.id,
        skills: [cand],
        spBudget: budget,
        safeTargetPct,
        baseline,
        summary: mapCareerPreRaceSummary(preview, item.summary)
      })
    );
  }
  for (const item of result.combos) {
    const skills = item.candidate_ids
      .map((id) => candidateById.get(id))
      .filter((cand): cand is PreRaceBuyableSkill => cand !== undefined);
    if (skills.length !== 2) continue;
    skillOptions.push(
      makeSkillOption({
        id: item.id,
        skills,
        spBudget: budget,
        safeTargetPct,
        baseline,
        summary: mapCareerPreRaceSummary(preview, item.summary)
      })
    );
  }

  const { recommendation, rankedSkillOptions } = recommendMinimumSpAction({
    baseline,
    spBudget: budget,
    safeTargetPct,
    styleOptions,
    skillOptions
  });

  return {
    courseId,
    runningStyle: activeStyle,
    targetRank,
    safeTargetPct,
    spBudget: budget,
    baseline,
    seeds: result.seeds,
    styleOptions,
    skillOptions: rankedSkillOptions,
    recommendation,
    checkedSkillCount: result.checked_skill_count,
    checkedComboCount: result.checked_combo_count,
    rawBaselineResult: result.baseline_result
  };
}

export function buildRacePreviewSimulatorHandoff(
  preview: LiveCareerRacePreviewPayload,
  options: {
    courseId?: number;
    runningStyleOverride?: number;
    livePlayerSkills?: readonly LiveSkillPayload[];
    extraPlayerSkillIds?: readonly number[];
    seed?: number;
    run?: MonteCarloResult;
  } = {}
): SimulatorHandoff {
  const courseId = options.courseId && options.courseId > 0 ? options.courseId : preview.course_id;
  const umas: SimulatorUma[] = preview.runners.map((runner, idx) => {
    const isPlayer = idx === preview.player_index;
    const style =
      isPlayer && options.runningStyleOverride
        ? options.runningStyleOverride
        : runner.running_style;
    const skills = normalizeRunnerSkillsForSim({
      runner,
      livePlayerSkills: isPlayer ? options.livePlayerSkills : undefined,
      extraSkillIds: isPlayer ? options.extraPlayerSkillIds : undefined
    });
    return {
      id: `prerace-${idx}-${runner.frame_order}`,
      name: runner.name,
      ...(runner.card_id > 0 ? { cardId: runner.card_id } : {}),
      trainee: {
        speed: String(Math.max(1, Math.min(3000, runner.stats[0]))),
        stamina: String(Math.max(1, Math.min(3000, runner.stats[1]))),
        power: String(Math.max(1, Math.min(3000, runner.stats[2]))),
        guts: String(Math.max(1, Math.min(3000, runner.stats[3]))),
        wisdom: String(Math.max(1, Math.min(3000, runner.stats[4]))),
        runningStyle: runningStyleCodeToName(style),
        motivation: String(Math.max(1, Math.min(5, runner.motivation))),
        distanceAptitudes: [
          aptitudeNumberToGrade(runner.aptitudes.distance[0]),
          aptitudeNumberToGrade(runner.aptitudes.distance[1]),
          aptitudeNumberToGrade(runner.aptitudes.distance[2]),
          aptitudeNumberToGrade(runner.aptitudes.distance[3])
        ],
        styleAptitudes: [
          aptitudeNumberToGrade(runner.aptitudes.style[0]),
          aptitudeNumberToGrade(runner.aptitudes.style[1]),
          aptitudeNumberToGrade(runner.aptitudes.style[2]),
          aptitudeNumberToGrade(runner.aptitudes.style[3])
        ],
        groundAptitudes: [
          aptitudeNumberToGrade(runner.aptitudes.ground[0]),
          aptitudeNumberToGrade(runner.aptitudes.ground[1])
        ]
      },
      skills: skills.map((s) => ({ skillId: s.skill_id, level: s.level })),
      frameOrder: runner.frame_order,
      fanCount: runner.fan_count ?? MAX_TIER_FAN_COUNT,
      source: isPlayer ? 'Career trainee' : 'Career rival'
    };
  });

  const normalizedSeason = preview.season === 5 ? 1 : preview.season;
  return {
    version: 1,
    umas,
    courseId,
    raceInstanceId: preview.race_instance_id > 0 ? preview.race_instance_id : undefined,
    raceType: 6,
    isCareer: true,
    conditions: {
      ground: String(Math.max(1, Math.min(4, preview.ground_condition))),
      weather: String(Math.max(1, Math.min(4, preview.weather))),
      season: String(Math.max(1, Math.min(4, normalizedSeason)))
    },
    seed: options.seed ?? randomPositiveSeed(),
    gateOrder: 'sent',
    origin: `Career pre-race field: ${preview.race_name}`,
    run: options.run
  };
}

export function buildSampleCareerRacePreview(): LiveCareerRacePreviewPayload {
  const defaultApt = (
    dist: [number, number, number, number],
    style: [number, number, number, number]
  ) => ({
    distance: dist,
    style,
    ground: [7, 2] as [number, number]
  });

  return {
    capture_id: 'demo-pre-race-arima',
    stage: 'entry',
    turn: 72,
    program_id: 81,
    race_instance_id: 102301,
    course_id: 10506,
    race_name: 'Arima Kinen',
    grade: 100,
    distance: 2500,
    ground: 1,
    season: 4,
    weather: 1,
    ground_condition: 1,
    start_time: 2,
    continue_num: 0,
    is_force_running_style: false,
    player_index: 3,
    runners: [
      {
        is_player: false,
        frame_order: 1,
        card_id: 104501,
        chara_id: 1045,
        mob_id: 0,
        npc_type: 3,
        name: 'Super Creek',
        stats: [870, 810, 740, 480, 560],
        running_style: 2,
        motivation: 4,
        aptitudes: defaultApt([2, 4, 7, 7], [2, 7, 6, 3]),
        skills: [
          { skill_id: 100451, level: 3 },
          { skill_id: 200351, level: 1 }
        ],
        popularity: 2,
        team_id: 0,
        team_member_id: 0,
        team_rank: 0,
        single_mode_win_count: 8,
        fan_count: 145000
      },
      {
        is_player: false,
        frame_order: 2,
        card_id: 102101,
        chara_id: 1021,
        mob_id: 0,
        npc_type: 3,
        name: 'Tamamo Cross',
        stats: [905, 760, 790, 470, 580],
        running_style: 3,
        motivation: 4,
        aptitudes: defaultApt([2, 5, 7, 7], [2, 6, 7, 7]),
        skills: [
          { skill_id: 100211, level: 3 },
          { skill_id: 200131, level: 1 }
        ],
        popularity: 1,
        team_id: 0,
        team_member_id: 0,
        team_rank: 0,
        single_mode_win_count: 9,
        fan_count: 160000
      },
      {
        is_player: false,
        frame_order: 3,
        card_id: 100701,
        chara_id: 1007,
        mob_id: 0,
        npc_type: 3,
        name: 'Gold Ship',
        stats: [840, 790, 760, 460, 510],
        running_style: 4,
        motivation: 3,
        aptitudes: defaultApt([2, 4, 7, 7], [1, 4, 6, 7]),
        skills: [{ skill_id: 100071, level: 3 }],
        popularity: 4,
        team_id: 0,
        team_member_id: 0,
        team_rank: 0,
        single_mode_win_count: 7,
        fan_count: 120000
      },
      {
        is_player: true,
        frame_order: 4,
        card_id: 100601,
        chara_id: 1006,
        mob_id: 0,
        npc_type: 11,
        name: 'Oguri Cap',
        stats: [980, 590, 860, 465, 640],
        running_style: 2,
        motivation: 5,
        aptitudes: {
          distance: [4, 7, 7, 6],
          style: [3, 7, 7, 4],
          ground: [7, 6]
        },
        skills: [
          { skill_id: 100061, level: 3 },
          { skill_id: 200532, level: 1 },
          { skill_id: 201651, level: 1 }
        ],
        popularity: 3,
        team_id: 0,
        team_member_id: 0,
        team_rank: 0,
        single_mode_win_count: 8,
        fan_count: 155000
      },
      {
        is_player: false,
        frame_order: 5,
        card_id: 103401,
        chara_id: 1034,
        mob_id: 0,
        npc_type: 3,
        name: 'Inari One',
        stats: [850, 750, 770, 450, 540],
        running_style: 4,
        motivation: 3,
        aptitudes: defaultApt([2, 6, 7, 7], [2, 5, 6, 7]),
        skills: [{ skill_id: 100341, level: 3 }],
        popularity: 5,
        team_id: 0,
        team_member_id: 0,
        team_rank: 0,
        single_mode_win_count: 6,
        fan_count: 110000
      },
      {
        is_player: false,
        frame_order: 6,
        card_id: 0,
        chara_id: 0,
        mob_id: 8000,
        npc_type: 0,
        name: 'Jewel Nephrite',
        stats: [680, 620, 610, 410, 450],
        running_style: 1,
        motivation: 3,
        aptitudes: defaultApt([4, 5, 6, 6], [6, 5, 4, 3]),
        skills: [],
        popularity: 6,
        team_id: 0,
        team_member_id: 0,
        team_rank: 0,
        single_mode_win_count: 3,
        fan_count: 60000
      },
      {
        is_player: false,
        frame_order: 7,
        card_id: 0,
        chara_id: 0,
        mob_id: 8001,
        npc_type: 0,
        name: 'Bridge Comp',
        stats: [650, 610, 590, 400, 440],
        running_style: 2,
        motivation: 3,
        aptitudes: defaultApt([4, 5, 6, 6], [4, 6, 5, 3]),
        skills: [],
        popularity: 7,
        team_id: 0,
        team_member_id: 0,
        team_rank: 0,
        single_mode_win_count: 2,
        fan_count: 50000
      },
      {
        is_player: false,
        frame_order: 8,
        card_id: 0,
        chara_id: 0,
        mob_id: 8002,
        npc_type: 0,
        name: 'Mini Baillonii',
        stats: [640, 600, 580, 395, 430],
        running_style: 3,
        motivation: 3,
        aptitudes: defaultApt([4, 5, 6, 6], [3, 4, 6, 5]),
        skills: [],
        popularity: 8,
        team_id: 0,
        team_member_id: 0,
        team_rank: 0,
        single_mode_win_count: 2,
        fan_count: 45000
      },
      {
        is_player: false,
        frame_order: 9,
        card_id: 0,
        chara_id: 0,
        mob_id: 8003,
        npc_type: 0,
        name: 'Freistaat',
        stats: [620, 590, 570, 390, 420],
        running_style: 4,
        motivation: 3,
        aptitudes: defaultApt([4, 5, 6, 6], [3, 4, 5, 6]),
        skills: [],
        popularity: 9,
        team_id: 0,
        team_member_id: 0,
        team_rank: 0,
        single_mode_win_count: 1,
        fan_count: 40000
      }
    ]
  };
}

function sampleSummaryForTarget(
  base: Omit<
    CareerRaceOddsSummary,
    | 'targetRank'
    | 'goalProtectionRank'
    | 'targetPassCount'
    | 'targetPassPct'
    | 'failCount'
    | 'failPct'
    | 'rawTargetPassPct'
    | 'rawFailPct'
    | 'rerollCount'
    | 'rerollPct'
  >,
  targetRank: number,
  goalProtectionRank: number | null
): CareerRaceOddsSummary {
  const rank = Math.max(1, Math.min(9, targetRank));
  const rawHist = base.finishHistogram;
  const passCountFor = (hist: [number, number, number, number, number], r: number): number => {
    const [h1, h2, h3, h45] = hist;
    if (r === 1) return h1;
    if (r === 2) return h1 + h2;
    if (r === 3) return h1 + h2 + h3;
    return Math.min(base.runs, h1 + h2 + h3 + h45);
  };

  const rawPassCount = passCountFor(rawHist, rank);
  const rawTargetPassPct = round1((rawPassCount / base.runs) * 100);
  const rawFailPct = round1(((base.runs - rawPassCount) / base.runs) * 100);

  if (!goalProtectionRank) {
    const failCount = Math.max(0, base.runs - rawPassCount);
    return {
      ...base,
      targetRank: rank,
      goalProtectionRank: null,
      targetPassCount: rawPassCount,
      targetPassPct: rawTargetPassPct,
      failCount,
      failPct: rawFailPct,
      rawTargetPassPct,
      rawFailPct,
      rerollCount: 0,
      rerollPct: 0
    };
  }

  const g = Math.max(1, Math.min(9, goalProtectionRank));
  const rawGoalPass = passCountFor(rawHist, g);
  const pGoal = Math.max(0, Math.min(1, rawGoalPass / base.runs));
  const qGoal = 1 - pGoal;
  const rerollCount = Math.round(qGoal * base.runs);
  const finalGoalFailRate = qGoal * qGoal * qGoal;
  const passMultiplier = pGoal > 0 ? (1 - finalGoalFailRate) / pGoal : 1;
  const failMultiplier = qGoal > 0 ? finalGoalFailRate / qGoal : 0;

  const isPassingBucket = (idx: number): boolean =>
    (idx === 0 && g >= 1) ||
    (idx === 1 && g >= 2) ||
    (idx === 2 && g >= 3) ||
    (idx === 3 && g >= 5);

  const scaled = rawHist.map((count, idx) =>
    Math.round(count * (isPassingBucket(idx) ? passMultiplier : failMultiplier))
  ) as [number, number, number, number, number];
  const sum = scaled[0] + scaled[1] + scaled[2] + scaled[3] + scaled[4];
  scaled[0] = Math.max(0, scaled[0] + (base.runs - sum));

  const passCount = passCountFor(scaled, rank);
  const failCount = Math.max(0, base.runs - passCount);
  const protectedWinCount = scaled[0];
  const protectedTop3 = scaled[0] + scaled[1] + scaled[2];
  const protectedTop5 = protectedTop3 + scaled[3];
  const protectedAvgPlace = round1(
    (scaled[0] * 1 + scaled[1] * 2 + scaled[2] * 3 + scaled[3] * 4.4 + scaled[4] * 6.5) / base.runs
  );

  return {
    ...base,
    winCount: protectedWinCount,
    winPct: round1((protectedWinCount / base.runs) * 100),
    top3Pct: round1((protectedTop3 / base.runs) * 100),
    top5Pct: round1((protectedTop5 / base.runs) * 100),
    avgPlace: protectedAvgPlace,
    finishHistogram: scaled,
    targetRank: rank,
    goalProtectionRank: g,
    targetPassCount: passCount,
    targetPassPct: round1((passCount / base.runs) * 100),
    failCount,
    failPct: round1((failCount / base.runs) * 100),
    rawTargetPassPct,
    rawFailPct,
    rerollCount,
    rerollPct: round1((rerollCount / base.runs) * 100)
  };
}

export function buildSamplePreRaceAnalysis(
  preview = buildSampleCareerRacePreview(),
  spBudget = 540,
  options: { targetRank?: number; goalRankTarget?: number | null; runningStyle?: number } = {}
): PreRaceAnalysisResult {
  const targetRank = Math.max(1, Math.min(preview.runners.length, options.targetRank ?? 1));
  const goalProtectionRank =
    options.goalRankTarget === undefined
      ? targetRank > 1
        ? targetRank
        : null
      : options.goalRankTarget && options.goalRankTarget >= 1
        ? Math.min(preview.runners.length, options.goalRankTarget)
        : null;
  const safeTargetPct = safeThresholdForTarget(targetRank);
  const activeStyle =
    options.runningStyle && options.runningStyle >= 1 && options.runningStyle <= 4
      ? options.runningStyle
      : preview.runners[preview.player_index]!.running_style;

  const topThreats: CareerRaceThreat[] = [
    {
      index: 1,
      name: 'Tamamo Cross',
      frameOrder: 2,
      popularity: 1,
      runningStyle: 3,
      cardId: 102101,
      charaId: 1021,
      mobId: 0,
      stats: [905, 760, 790, 470, 580],
      winPct: 24,
      avgPlace: 2.3
    },
    {
      index: 0,
      name: 'Super Creek',
      frameOrder: 1,
      popularity: 2,
      runningStyle: 2,
      cardId: 104501,
      charaId: 1045,
      mobId: 0,
      stats: [870, 810, 740, 480, 560],
      winPct: 14,
      avgPlace: 2.9
    },
    {
      index: 2,
      name: 'Gold Ship',
      frameOrder: 3,
      popularity: 4,
      runningStyle: 4,
      cardId: 100701,
      charaId: 1007,
      mobId: 0,
      stats: [840, 790, 760, 460, 510],
      winPct: 6,
      avgPlace: 3.8
    }
  ];

  const styleRaw: Record<
    number,
    Omit<
      CareerRaceOddsSummary,
      | 'targetRank'
      | 'goalProtectionRank'
      | 'targetPassCount'
      | 'targetPassPct'
      | 'failCount'
      | 'failPct'
      | 'rawTargetPassPct'
      | 'rawFailPct'
      | 'rerollCount'
      | 'rerollPct'
    >
  > = {
    1: {
      runs: 100,
      winCount: 18,
      winPct: 18,
      top3Pct: 40,
      top5Pct: 68,
      avgPlace: 3.9,
      bestPlace: 1,
      worstPlace: 8,
      finishHistogram: [18, 12, 10, 28, 32],
      fullSpurtPct: 38,
      survivedPct: 72,
      avgHpDeficit: 82,
      hpShortage: true,
      topThreats
    },
    2: {
      runs: 100,
      winCount: 27,
      winPct: 27,
      top3Pct: 52,
      top5Pct: 78,
      avgPlace: 3.1,
      bestPlace: 1,
      worstPlace: 7,
      finishHistogram: [27, 14, 11, 26, 22],
      fullSpurtPct: 54,
      survivedPct: 82,
      avgHpDeficit: 56,
      hpShortage: true,
      topThreats
    },
    3: {
      runs: 100,
      winCount: 30,
      winPct: 30,
      top3Pct: 55,
      top5Pct: 81,
      avgPlace: 2.9,
      bestPlace: 1,
      worstPlace: 7,
      finishHistogram: [30, 14, 11, 26, 19],
      fullSpurtPct: 62,
      survivedPct: 86,
      avgHpDeficit: 38,
      hpShortage: true,
      topThreats
    },
    4: {
      runs: 100,
      winCount: 20,
      winPct: 20,
      top3Pct: 44,
      top5Pct: 71,
      avgPlace: 3.6,
      bestPlace: 1,
      worstPlace: 8,
      finishHistogram: [20, 13, 11, 27, 29],
      fullSpurtPct: 58,
      survivedPct: 84,
      avgHpDeficit: 44,
      hpShortage: true,
      topThreats
    }
  };

  const baseline = sampleSummaryForTarget(
    styleRaw[activeStyle] ?? styleRaw[2]!,
    targetRank,
    goalProtectionRank
  );
  const playerStyleApts = preview.runners[preview.player_index]?.aptitudes.style ?? [3, 7, 7, 4];
  const styleOptions: PreRaceStyleOption[] = ([1, 2, 3, 4] as const).map((code) => {
    const summary = sampleSummaryForTarget(styleRaw[code]!, targetRank, goalProtectionRank);
    return {
      runningStyle: code,
      label: runningStyleLabel(code),
      aptitudeGrade: aptitudeNumberToGrade(playerStyleApts[code - 1] ?? 1),
      isCurrent: activeStyle === code || (activeStyle === 5 && code === 1),
      summary,
      targetGainPct: round1(summary.targetPassPct - baseline.targetPassPct),
      winGainPct: round1(summary.winPct - baseline.winPct)
    };
  });

  const cornerRecovery: PreRaceBuyableSkill = {
    id: 'skill:200352',
    skillId: 200352,
    name: 'Corner Recovery ○',
    icon: skillIcon('utx_ico_skill_20021'),
    tier: 'white',
    tierLabel: '○',
    hintLevel: 2,
    spCost: discountedSkillCost(170, 2, true),
    requiresSkillId: null,
    requiresSkillName: null,
    skillIdsToAdd: [200352],
    sparkKey: 'group:20035',
    isRecovery: true,
    isSpeedOrAccel: false
  };

  const cornerAdept: PreRaceBuyableSkill = {
    id: 'skill:200332',
    skillId: 200332,
    name: 'Corner Adept ○',
    icon: skillIcon('utx_ico_skill_20011'),
    tier: 'white',
    tierLabel: '○',
    hintLevel: 3,
    spCost: discountedSkillCost(180, 3, true),
    requiresSkillId: null,
    requiresSkillName: null,
    skillIdsToAdd: [200332],
    sparkKey: 'group:20033',
    isRecovery: false,
    isSpeedOrAccel: true
  };

  const standardDistance: PreRaceBuyableSkill = {
    id: 'skill:200132',
    skillId: 200132,
    name: 'Standard Distance ○',
    icon: skillIcon('utx_ico_skill_10021'),
    tier: 'white',
    tierLabel: '○',
    hintLevel: 4,
    spCost: discountedSkillCost(90, 4, true),
    requiresSkillId: null,
    requiresSkillName: null,
    skillIdsToAdd: [200132],
    sparkKey: 'group:20013',
    isRecovery: false,
    isSpeedOrAccel: false
  };

  const styleShift = activeStyle === 3 ? 3 : activeStyle === 2 ? 0 : -10;
  const clampRawWin = (n: number) => Math.max(15, Math.min(82, n + styleShift));

  const crWin = clampRawWin(56);
  const cornerRecSummary = sampleSummaryForTarget(
    {
      runs: 100,
      winCount: crWin,
      winPct: crWin,
      top3Pct: Math.min(92, crWin + 28),
      top5Pct: 96,
      avgPlace: 1.8,
      bestPlace: 1,
      worstPlace: 6,
      finishHistogram: [crWin, 16, 12, 12, Math.max(0, 100 - crWin - 40)],
      fullSpurtPct: 93,
      survivedPct: 100,
      avgHpDeficit: 0,
      hpShortage: false,
      topThreats
    },
    targetRank,
    goalProtectionRank
  );

  const caWin = clampRawWin(30);
  const cornerAdeptSummary = sampleSummaryForTarget(
    {
      runs: 100,
      winCount: caWin,
      winPct: caWin,
      top3Pct: Math.min(78, caWin + 25),
      top5Pct: 81,
      avgPlace: 2.9,
      bestPlace: 1,
      worstPlace: 7,
      finishHistogram: [caWin, 14, 11, 25, Math.max(0, 100 - caWin - 50)],
      fullSpurtPct: baseline.fullSpurtPct,
      survivedPct: baseline.survivedPct,
      avgHpDeficit: baseline.avgHpDeficit,
      hpShortage: baseline.hpShortage,
      topThreats
    },
    targetRank,
    goalProtectionRank
  );

  const sdWin = clampRawWin(28);
  const stdDistSummary = sampleSummaryForTarget(
    {
      runs: 100,
      winCount: sdWin,
      winPct: sdWin,
      top3Pct: Math.min(76, sdWin + 25),
      top5Pct: 79,
      avgPlace: 3.0,
      bestPlace: 1,
      worstPlace: 7,
      finishHistogram: [sdWin, 14, 11, 26, Math.max(0, 100 - sdWin - 51)],
      fullSpurtPct: baseline.fullSpurtPct,
      survivedPct: baseline.survivedPct,
      avgHpDeficit: baseline.avgHpDeficit,
      hpShortage: baseline.hpShortage,
      topThreats
    },
    targetRank,
    goalProtectionRank
  );

  const rawOptions: PreRaceSkillOption[] = [
    makeSkillOption({
      id: cornerRecovery.id,
      skills: [cornerRecovery],
      spBudget,
      safeTargetPct,
      baseline,
      summary: cornerRecSummary
    }),
    makeSkillOption({
      id: cornerAdept.id,
      skills: [cornerAdept],
      spBudget,
      safeTargetPct,
      baseline,
      summary: cornerAdeptSummary
    }),
    makeSkillOption({
      id: standardDistance.id,
      skills: [standardDistance],
      spBudget,
      safeTargetPct,
      baseline,
      summary: stdDistSummary
    })
  ];

  const { recommendation, rankedSkillOptions } = recommendMinimumSpAction({
    baseline,
    spBudget,
    safeTargetPct,
    styleOptions,
    skillOptions: rawOptions
  });

  return {
    courseId: preview.course_id,
    runningStyle: activeStyle,
    targetRank,
    safeTargetPct,
    spBudget,
    baseline,
    seeds: Array.from({ length: 100 }, (_, i) => i + 1),
    styleOptions,
    skillOptions: rankedSkillOptions,
    recommendation,
    checkedSkillCount: 3,
    checkedComboCount: 0,
    isSampleFallback: true
  };
}
