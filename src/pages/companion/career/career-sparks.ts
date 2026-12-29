import { skillTier } from '@/lib/game-data/skills/skill-priorities';
import type { AptitudeGradeValue } from '@/components/game/AptitudeGrade.svelte';
import { CAREER_STAT_LABELS } from '@/components/game/career-types';
import { scenarioLogo, skillIcon } from '@/lib/game-assets/art-links';
import { normalizeRaceName, type RaceProgramEntry } from '@/lib/game-data/racing/races';
import { scenarioLabel } from '@/lib/game-data/scenarios';
import { resolveEncodedSkill, skillRarity, type SkillData } from '@/lib/game-data/skills/skills';
import { generationChancePct } from '@/lib/lineage/loop/loop-guide-data';
import {
  isCoreSkillForStyle,
  LOOP_SKILLS,
  LOOP_SKILLS_BY_ID,
  loopSkillsForStyle,
  normalizeLoopSkillName
} from '@/lib/lineage/loop/loop-skills-data';
import type {
  LoopComboGroup,
  LoopSkillRarity,
  LoopTargetSkill
} from '@/lib/lineage/loop/loop-types';
import { aptitudeGrade } from '@/lib/profile/profile-display';
import type { TurnHistoryEntry } from '../companion-bridge.svelte';
import type {
  LiveAptitudesPayload,
  LiveCareerFactorsPayload,
  LiveCareerInspirationPayload,
  SparkAncestor,
  LiveSkillTipPayload
} from '../companion-live-state';
import { discountedSkillCost, type RawAptitudeValues } from './career-planner';
import type { MasterFactorEntry } from './local-master';

export type SparkPriorityMode = 'balanced' | 'blue' | 'pink' | 'whites';
export type SparkLoopRole = 'none' | 'front' | 'non-front' | 'end' | 'ace';

export type PinkAptitudeKey =
  'turf' | 'dirt' | 'sprint' | 'mile' | 'medium' | 'long' | 'front' | 'pace' | 'late' | 'end';

export interface SparkLoopPresetDefinition {
  id: SparkLoopRole;
  label: string;
  shortLabel: string;
  description: string;
  defaultPriority: SparkPriorityMode;
  recommendedPinks: readonly PinkAptitudeKey[];
  coreSkillIds: readonly string[];
  highSkillIds: readonly string[];
  situationalSkillIds: readonly string[];
}

export interface StoredSparkTargets {
  loopRole: SparkLoopRole;
  priority: SparkPriorityMode;
  wantedBlueStats: number[];
  wantedPinkKeys: PinkAptitudeKey[];
  wantedWhiteKeys: string[];
  hasExplicitWhiteSelection?: boolean;
}

export const SPARK_TARGETS_STORAGE_KEY = 'uma:companion-spark-targets-v1';
export const SPARK_TARGETS_UPDATED_EVENT = 'uma:spark-targets-updated';

export const SPARK_LOOP_PRESETS: readonly SparkLoopPresetDefinition[] = [
  {
    id: 'none',
    label: 'General / Custom',
    shortLabel: 'General',
    description: 'Balanced spark scoring with custom Blue, Pink, and White targets',
    defaultPriority: 'balanced',
    recommendedPinks: [],
    coreSkillIds: [],
    highSkillIds: [],
    situationalSkillIds: []
  },
  {
    id: 'front',
    label: 'Front Loop',
    shortLabel: 'Front Loop',
    description: 'Prioritizes Front opener whites, Lane Combo, Tail Combo, and Dirt Pink',
    defaultPriority: 'whites',
    recommendedPinks: ['dirt', 'mile', 'medium', 'front'],
    coreSkillIds: [
      'groundwork',
      'early-lead',
      'dodging-danger',
      'prudent-positioning',
      'ignited-spirit-wit',
      'racing-spirit-stamina'
    ],
    highSkillIds: ['tail-held-high'],
    situationalSkillIds: []
  },
  {
    id: 'non-front',
    label: 'Non-Front Loop',
    shortLabel: 'Non-Front',
    description: 'Prioritizes generic Pace, Late, and End whites and Dirt Pink over Blue stars',
    defaultPriority: 'whites',
    recommendedPinks: ['dirt', 'mile', 'medium'],
    coreSkillIds: ['uma-stan', 'nimble-navigator', 'racing-spirit-stamina'],
    highSkillIds: [
      'racing-spirit-power',
      'restraint',
      'straightaway-spurt',
      'tail-held-high',
      'ramp-up'
    ],
    situationalSkillIds: ['head-on', 'full-throttle']
  },
  {
    id: 'end',
    label: 'End Loop',
    shortLabel: 'End Loop',
    description: 'Prioritizes Straightaway Spurt, Uma Stan, Nimble Navigator, and Racing Spirit',
    defaultPriority: 'whites',
    recommendedPinks: ['dirt', 'long', 'medium', 'end'],
    coreSkillIds: ['uma-stan', 'nimble-navigator', 'racing-spirit-stamina', 'straightaway-spurt'],
    highSkillIds: ['racing-spirit-power', 'restraint', 'tail-held-high', 'ramp-up'],
    situationalSkillIds: []
  },
  {
    id: 'ace',
    label: 'CM Parent',
    shortLabel: 'CM Parent',
    description: 'Balanced 3-star Blue, target Distance or Turf Pink, and high White stars',
    defaultPriority: 'balanced',
    recommendedPinks: ['turf', 'mile', 'medium'],
    coreSkillIds: [],
    highSkillIds: [],
    situationalSkillIds: []
  }
] as const;

export function getSparkLoopPreset(role: SparkLoopRole): SparkLoopPresetDefinition {
  return SPARK_LOOP_PRESETS.find((preset) => preset.id === role) ?? SPARK_LOOP_PRESETS[0]!;
}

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

export interface LiveSparkStatNudge {
  statIndex: 0 | 1 | 2 | 3 | 4;
  shortLabel: string;
  target: 600 | 1100;
  deficit: number;
  gainPct: number;
}

export interface LiveSparkScenarioFit {
  scenarioId: number;
  scenarioName: string;
  loopMatch: 'ideal' | 'good' | 'off-path';
  note: string;
  plusWarning: string | null;
}

export interface LiveSparkLoopSkillEntry {
  skillId: string;
  name: string;
  tier: 'core' | 'high' | 'situational';
  isGeneric: boolean;
  comboGroup?: LoopComboGroup;
  status: 'learned' | 'hinted' | 'missing';
  procPct: number;
  hintLevel?: number;
  sourceHint: string;
}

export interface LiveSparkG1RaceReadiness {
  distinctG1Wins: number;
  whiteContribution: number;
  rotationTip: string;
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
  readinessScore: number;
  readinessLabel: 'Ready' | 'On Track' | 'Needs Work' | 'Early';
  loopRole: SparkLoopRole;
  targetBlueHitPct: number;
  targetPinkHitPct: number;
  dirtEligible: boolean;
  dirtFixNeeded: boolean;
  rankStarPoolPct: readonly [number, number, number];
  statNudges: readonly LiveSparkStatNudge[];
  scenarioFit: LiveSparkScenarioFit;
  loopSkills: readonly LiveSparkLoopSkillEntry[];
  g1RaceReadiness: LiveSparkG1RaceReadiness;
}

export interface SparkRerollTargets {
  priority: SparkPriorityMode;
  loopRole?: SparkLoopRole;
  wantedBlueStats: ReadonlySet<number>;
  wantedPinkKeys: ReadonlySet<PinkAptitudeKey>;
  wantedWhiteKeys?: ReadonlySet<string>;
  /** Subset of `wantedWhiteKeys` that only breaks ties. The other wanted sparks are Core. */
  goodWhiteKeys?: ReadonlySet<string>;
}

export interface SparkTargetHits {
  core: number;
  good: number;
}

export interface SparkWhiteCandidate {
  key: string;
  kind: 'skill' | 'race' | 'scenario';
  id: number;
  name: string;
  icon?: string;
  procPct: number;
  rolledStars: 0 | 1 | 2 | 3;
  candidateStars: 0 | 1 | 2 | 3;
  loopSkillId?: string;
  loopTier?: 'core' | 'high' | 'situational';
  isGeneric?: boolean;
  comboGroup?: LoopComboGroup;
  isGoldSource?: boolean;
  isPlusVariant?: boolean;
  goldAliasOf?: string;
}

export interface SparkLoopTargetStats {
  selectedWhiteCount: number;
  hasAnyTarget: boolean;
  currentWhiteHits: number;
  candidateWhiteHits: number;
  currentTargetHits: SparkTargetHits;
  candidateTargetHits: SparkTargetHits;
  allWhitesOneRollPct: number;
  anyWhiteOneRollPct: number;
  blueTargetOneRollPct: number;
  pinkTargetOneRollPct: number;
  fullTargetOneRollPct: number;
  fullTargetRemainingPct: number;
  expectedRollsToHit: number | null;
  coreHitCount: number;
  coreTotalCount: number;
  candidateCoreHitCount: number;
  matchedCoreNames: readonly string[];
  missedCoreNames: readonly string[];
}

export interface SparkRerollStepOdds {
  rolls: number;
  beatBestPct: number;
  any3StarBluePct: number;
  targetHitPct: number;
  rarePlusPct: number;
  stoppingTopPct: number;
  stoppingScore: number;
}

export interface SparkWhiteCountBucket {
  count: number;
  label: string;
  pct: number;
  cumAtLeastPct: number;
  isOriginal: boolean;
  isCandidate?: boolean;
}

export interface SparkRollQualityBucket {
  index: number;
  minScore: number;
  maxScore: number;
  label: string;
  pct: number;
  cumAtLeastPct: number;
  isOriginal: boolean;
  isCandidate: boolean;
  beatsOriginal: boolean;
}

export type SparkRarityTier = 'mythic' | 'rare' | 'strong' | 'average' | 'low';

export interface SparkRollRarityMetrics {
  score: number;
  topPct: number;
  bottomPct: number;
  oneInN: number;
  rarityTier: SparkRarityTier;
  rarityLabel: string;
  blueTopPct: number;
  blueBottomPct: number;
  blueOneInN: number;
  pinkTopPct: number;
  pinkBottomPct: number;
  pinkOneInN: number;
  whiteCountTopPct: number;
  whiteCountBottomPct: number;
  whiteCountOneInN: number;
  whiteStarsTopPct: number;
  whiteStarsBottomPct: number;
  whiteStarsOneInN: number;
  totalStars: number;
  avgWhiteStars: number;
  whiteStarBreakdown: readonly [number, number, number];
}

export interface SparkBlueStatSummary {
  statIndex: 0 | 1 | 2 | 3 | 4;
  shortLabel: string;
  value: number;
  starPoolPct: readonly [number, number, number];
  threeStarPct: number;
}

export interface SparkRerollOddsResult {
  current: DecodedSparkRoll;
  eligiblePinkKeys: PinkAptitudeKey[];
  pinkPerAptPct: number;
  betterOverallPct: number;
  betterBluePct: number;
  any3StarBluePct: number;
  wanted3StarBluePct: number;
  betterPinkPct: number;
  targetPinkHitPct: number;
  moreWhitesPct: number;
  moreWhiteStarsPct: number;
  expectedWhites: number;
  expectedWhiteStars: number;
  expectedTotalStars: number;
  rareRollPct: number;
  blueStarPoolPct: readonly [number, number, number];
  rankStarPoolPct: readonly [number, number, number];
  blueStatTiers: readonly SparkBlueStatSummary[];
  whiteCandidateCount: number;
  whiteCountBuckets: SparkWhiteCountBucket[];
  whiteStarBuckets: SparkWhiteCountBucket[];
  neededTargetBuckets: SparkWhiteCountBucket[];
  lineage: ReturnType<typeof sparkLineage>;
  expectedNeededHits: number;
  betterTargetsOneRollPct: number;
  betterTargetsRemainingPct: number;
  rollQualityBuckets: SparkRollQualityBucket[];
  currentRarity: SparkRollRarityMetrics;
  candidateRarity: SparkRollRarityMetrics | null;
  verdict: 'reroll' | 'borderline' | 'keep';
  verdictLabel: string;
  summary: string;
  currentCompositeScore: number;
  expectedCompositeScore: number;
  rerollsUsed: number;
  maxRerolls: number;
  rerollsRemaining: number;
  bestRollSource: 'original' | 'candidate';
  bestBetterOneRollPct: number;
  bestBetterRemainingPct: number;
  shouldContinueRerolling: boolean;
  stoppingTopPct: number;
  rerollSteps: readonly SparkRerollStepOdds[];
  whiteCandidates: readonly SparkWhiteCandidate[];
  loopTargets: SparkLoopTargetStats;
  loopRole: SparkLoopRole;
  decisionHeadline: string;
  decisionReasons: readonly string[];
  plusWarnings: readonly string[];
  tachyonNote: string | null;
  raceCandidateCount: number;
  whiteKeyAliases?: ReadonlyMap<string, ReadonlySet<string>>;
}

export interface SparkRollComparison {
  original: DecodedSparkRoll;
  reroll: DecodedSparkRoll;
  originalScore: number;
  rerollScore: number;
  winner: 'original' | 'reroll' | 'tie';
  blueDeltaStars: number;
  pinkDeltaStars: number;
  whiteDeltaCount: number;
  whiteDeltaStars: number;
  summary: string;
}

function clampStars(raw: number): 1 | 2 | 3 {
  if (raw >= 3) return 3;
  if (raw === 2) return 2;
  return 1;
}

function isWhiteCatalogSkill(skill: SkillData | undefined): skill is SkillData {
  return Boolean(
    skill &&
    skill.rarity === 1 &&
    !skill.unique &&
    !skill.inherited &&
    !skill.name.endsWith('×') &&
    (skill.gradeValue ?? 0) >= 0
  );
}

function findCatalogSkillByName(
  name: string,
  skillsCatalog: ReadonlyMap<number, SkillData>,
  options?: { isGreen?: boolean; base?: number }
): SkillData | undefined {
  const target = name.trim().toLowerCase();
  if (!target) return undefined;
  const targetNoPlus = target.replace(/\s*[+＋⁺]$/, '').trim();

  if (!options?.isGreen && options?.base !== undefined) {
    for (const id of [
      options.base,
      options.base * 10 + 1,
      options.base * 10 + 2,
      options.base * 10 + 3
    ]) {
      const candidate = skillsCatalog.get(id);
      if (candidate && candidate.name.trim().toLowerCase() === target) {
        return candidate;
      }
    }
  }

  let fallback: SkillData | undefined;
  for (const skill of skillsCatalog.values()) {
    const skillName = skill.name.trim().toLowerCase();
    if (skillName !== target && skillName !== targetNoPlus) continue;
    if (options?.isGreen) {
      if ((skill.unique || skill.rarity === 4 || skill.rarity === 5) && !skill.inherited) {
        return skill;
      }
      fallback ??= skill;
      continue;
    }
    if (skillName === target && isWhiteCatalogSkill(skill)) return skill;
    if (!fallback || (skillName === target && fallback.name.trim().toLowerCase() !== target)) {
      fallback = skill;
    }
  }
  return fallback;
}

function findWhiteSkillForBase(
  base: number,
  skillsCatalog: ReadonlyMap<number, SkillData>
): SkillData | undefined {
  const s1 = skillsCatalog.get(base * 10 + 1);
  const s2 = skillsCatalog.get(base * 10 + 2);
  const s3 = skillsCatalog.get(base * 10 + 3);
  if (isWhiteCatalogSkill(s2) && !isWhiteCatalogSkill(s1)) {
    if (s2.name.endsWith('◎') && isWhiteCatalogSkill(s3)) return s3;
    return s2;
  }
  if (isWhiteCatalogSkill(s1) && !isWhiteCatalogSkill(s2)) {
    return s1;
  }
  return s2 ?? s1;
}

function findCatalogSkill(
  factorId: number,
  name: string | undefined,
  skillsCatalog?: ReadonlyMap<number, SkillData>,
  options?: { isGreen?: boolean }
): SkillData | undefined {
  if (!skillsCatalog || skillsCatalog.size === 0) return undefined;
  const base = Math.floor(factorId / 100);

  if (options?.isGreen) {
    if (name) {
      const byName = findCatalogSkillByName(name, skillsCatalog, { isGreen: true });
      if (byName) return byName;
    }
    if (base >= 100_000 && base < 200_000) {
      const charaNum = Math.floor(base / 100) % 1000;
      const outfit = base % 100;
      if (charaNum > 0 && outfit > 0) {
        const suffix = (outfit - 1) * 10_000 + charaNum * 10 + 1;
        const derived = skillsCatalog.get(100_000 + suffix) ?? skillsCatalog.get(900_000 + suffix);
        if (derived) return derived;
      }
    }
    for (const skill of skillsCatalog.values()) {
      if (skill.unique && !skill.inherited && skill.characterIds?.includes(base)) {
        return skill;
      }
    }
    return skillsCatalog.get(base);
  }

  if (name) {
    const byName = findCatalogSkillByName(name, skillsCatalog, { base });
    if (byName) return byName;
  }

  const direct = skillsCatalog.get(base);
  if (direct) return direct;

  return findWhiteSkillForBase(base, skillsCatalog);
}

const SCENARIO_FACTOR_TO_ID: Record<number, number> = {
  300010: 1,
  300020: 2,
  300030: 4,
  300040: 3,
  300050: 5,
  300060: 6
};

const SCENARIO_LINKED_SKILL_IDS = new Set([
  'ignited-spirit-wit',
  'racing-spirit-stamina',
  'racing-spirit-power'
]);

export function isPlusSparkName(name: string): boolean {
  return /[+＋⁺]\s*$/.test(name.normalize('NFKC').trim());
}

export function stripPlusSuffix(name: string): string {
  return normalizeLoopSkillName(name)
    .replace(/\s*[+＋⁺]$/, '')
    .trim();
}

function isResolvedCatalogName(name: string | undefined): name is string {
  if (!name) return false;
  const trimmed = name.trim();
  if (!trimmed) return false;
  return !/^(Spark #\d+|Skill \d+|Unknown Factor \d+)$/i.test(trimmed);
}

const LOOP_CANONICAL_SKILLS: readonly LoopTargetSkill[] = LOOP_SKILLS.filter(
  (skill) => skill.rarity !== 'gold'
);

const LOOP_SKILL_BY_CANONICAL_NAME = new Map<string, LoopTargetSkill>();
const LOOP_SKILL_BY_GOLD_NAME = new Map<string, LoopTargetSkill>();
const LOOP_SKILL_BY_FACTOR_BASE = new Map<number, LoopTargetSkill>();

for (const skill of LOOP_CANONICAL_SKILLS) {
  LOOP_SKILL_BY_CANONICAL_NAME.set(normalizeLoopSkillName(skill.name), skill);
  if (skill.goldVariantName) {
    LOOP_SKILL_BY_GOLD_NAME.set(normalizeLoopSkillName(skill.goldVariantName), skill);
  }
  if (skill.factorId !== undefined) {
    LOOP_SKILL_BY_FACTOR_BASE.set(Math.floor(skill.factorId / 10), skill);
  }
}

for (const skill of LOOP_SKILLS) {
  if (skill.rarity === 'gold' && skill.baseSparkName) {
    const baseSkill = LOOP_SKILL_BY_CANONICAL_NAME.get(normalizeLoopSkillName(skill.baseSparkName));
    if (baseSkill) {
      LOOP_SKILL_BY_GOLD_NAME.set(normalizeLoopSkillName(skill.name), baseSkill);
    }
  }
}

interface ResolvedLoopSkillMatch {
  skill: LoopTargetSkill;
  matchedViaGold: boolean;
  isPlusVariant: boolean;
}

function matchLoopSkillForCandidate(params: {
  name?: string;
  factorId?: number;
  skillId?: number;
}): ResolvedLoopSkillMatch | null {
  const rawName = params.name;
  const plusVariant = rawName ? isPlusSparkName(rawName) : false;

  if (isResolvedCatalogName(rawName)) {
    const clean = stripPlusSuffix(rawName);
    const direct = LOOP_SKILL_BY_CANONICAL_NAME.get(clean);
    if (direct) {
      return { skill: direct, matchedViaGold: false, isPlusVariant: plusVariant };
    }
    const viaGold = LOOP_SKILL_BY_GOLD_NAME.get(clean);
    if (viaGold) {
      return { skill: viaGold, matchedViaGold: true, isPlusVariant: plusVariant };
    }
    return null;
  }

  if (params.factorId !== undefined && Number.isFinite(params.factorId) && params.factorId > 0) {
    const byExact = LOOP_SKILL_BY_FACTOR_BASE.get(Math.floor(params.factorId / 10));
    if (byExact) {
      return { skill: byExact, matchedViaGold: false, isPlusVariant: plusVariant };
    }
    const byFactorBase = LOOP_SKILL_BY_FACTOR_BASE.get(Math.floor(params.factorId / 100));
    if (byFactorBase) {
      return { skill: byFactorBase, matchedViaGold: false, isPlusVariant: plusVariant };
    }
  }

  if (params.skillId !== undefined && Number.isFinite(params.skillId) && params.skillId > 0) {
    const bySkillBase = LOOP_SKILL_BY_FACTOR_BASE.get(Math.floor(params.skillId / 10));
    if (bySkillBase) {
      return {
        skill: bySkillBase,
        matchedViaGold: params.skillId % 10 === 1,
        isPlusVariant: plusVariant
      };
    }
  }

  return null;
}

function resolveScenarioIdFromFactorId(factorId: number): number | undefined {
  if (factorId in SCENARIO_FACTOR_TO_ID) return SCENARIO_FACTOR_TO_ID[factorId];
  if (factorId >= 3_000_000 && factorId < 3_001_000) {
    const base = Math.floor(factorId / 10);
    if (base in SCENARIO_FACTOR_TO_ID) return SCENARIO_FACTOR_TO_ID[base];
    const inferredId = Math.floor((factorId - 3_000_000) / 100);
    if (inferredId >= 1 && inferredId <= 13) return inferredId;
  }
  const baseSix = factorId >= 1_000_000 ? Math.floor(factorId / 10) : factorId;
  if (baseSix >= 310010 && baseSix <= 310100) return 6;
  if (baseSix >= 310110 && baseSix <= 310140) return 7;
  if (baseSix >= 310150 && baseSix <= 310200) return 8;
  if (baseSix >= 310210 && baseSix <= 310250) return 9;
  if (baseSix >= 310260 && baseSix <= 310290 && baseSix % 10 === 0) {
    return 10 + (baseSix - 310260) / 10;
  }
  return undefined;
}

export function scenarioIconForSpark(
  factorId: number,
  name: string | undefined
): string | undefined {
  const lower = (name ?? '').toLowerCase();
  if (lower.includes('ura')) return scenarioLogo(1);
  if (lower.includes('unity') || lower.includes('aoharu')) return scenarioLogo(2);
  if (lower.includes('grand live') || lower.includes('grand concert')) return scenarioLogo(3);
  if (lower.includes('trackblazer') || lower.includes('new track') || lower.includes('climax')) {
    return scenarioLogo(4);
  }
  if (lower.includes('grandmasters') || lower.includes('grand masters')) return scenarioLogo(5);
  if (lower.includes("l'arc") || lower.includes('l’arc') || lower.includes('larc')) {
    return scenarioLogo(6);
  }
  if (lower.includes('u.a.f') || lower.includes('uaf')) return scenarioLogo(7);
  const mappedId = resolveScenarioIdFromFactorId(factorId);
  if (mappedId !== undefined) return scenarioLogo(mappedId);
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
    const matched = findCatalogSkill(factorId, meta?.name, skillsCatalog, { isGreen: true });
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

  const scenarioLinkedSkill =
    whiteKind === 'scenario' &&
    isResolvedCatalogName(meta?.name) &&
    SCENARIO_LINKED_SKILL_IDS.has(matchLoopSkillForCandidate({ name: meta?.name })?.skill.id ?? '');
  if (scenarioLinkedSkill) {
    whiteKind = 'skill';
  }

  const matchedSkill =
    whiteKind === 'skill' ? findCatalogSkill(factorId, meta?.name, skillsCatalog) : undefined;
  const resolvedIcon =
    whiteKind === 'skill'
      ? skillIcon(matchedSkill?.icon)
      : whiteKind === 'scenario'
        ? scenarioIconForSpark(factorId, meta?.name)
        : undefined;
  const scenarioFallbackId =
    whiteKind === 'scenario' && !meta?.name ? resolveScenarioIdFromFactorId(factorId) : undefined;
  const scenarioFallbackName =
    scenarioFallbackId !== undefined ? scenarioSparkLabel(scenarioFallbackId) : undefined;

  return {
    id: factorId,
    name: meta?.name || matchedSkill?.name || scenarioFallbackName || `Spark #${factorId}`,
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

export function sparkLineage({
  members = [],
  catalog,
  skills,
  keyForSkill = whiteCandidateKeyForFactor
}: {
  members?: readonly SparkAncestor[];
  catalog?: ReadonlyMap<number, MasterFactorEntry>;
  skills?: ReadonlyMap<number, SkillData>;
  keyForSkill?: (spark: DecodedSparkFactor) => string;
}) {
  const counts = new Map<string, number>();
  const parents: { positionId: number; cardId: number; stars: Map<string, number> }[] = [];

  for (const member of members) {
    const stars = new Map<string, number>();

    for (const id of member.factors) {
      const spark = decodeFactorId(id, catalog, skills);
      if (spark.color !== 'white' || spark.whiteKind !== 'skill') continue;

      const key = keyForSkill(spark);
      stars.set(key, Math.max(stars.get(key) ?? 0, spark.stars));
    }

    for (const key of stars.keys()) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    if (member.positionId === 10 || member.positionId === 20) {
      parents.push({ positionId: member.positionId, cardId: member.cardId, stars });
    }
  }

  return {
    counts,
    memberCount: members.length,
    parents: parents.sort((a, b) => a.positionId - b.positionId)
  };
}

// Only white sparks are inherited, and an evolved skill has the same chance as its gold skill.
function sparkSourceSkillId(id: number, catalog?: ReadonlyMap<number, SkillData>): number {
  return catalog?.get(id)?.evolvesFrom ?? id;
}

function sparkSourceSkillIds(
  ids: readonly number[],
  catalog?: ReadonlyMap<number, SkillData>
): Set<number> {
  return new Set(ids.map((id) => sparkSourceSkillId(id, catalog)));
}

/** Replaces an evolved skill with the gold skill whose white spark it can roll. */
export function sparkSourceSkill<T extends { skillId: number; name: string }>(
  skill: T,
  catalog?: ReadonlyMap<number, SkillData>
): T {
  const skillId = sparkSourceSkillId(skill.skillId, catalog);
  if (skillId === skill.skillId) return skill;

  return { ...skill, skillId, name: catalog?.get(skillId)?.name ?? skill.name };
}

function skillSparkPool(
  ids: readonly number[],
  catalog?: ReadonlyMap<number, SkillData>,
  lineageCounts?: ReadonlyMap<string, number>
) {
  const pool = [];
  for (const id of sparkSourceSkillIds(ids, catalog)) {
    if (id <= 0 || id >= 900000 || (id >= 100000 && id < 200000)) continue;

    const sk = catalog?.get(id);
    if (sk?.unique || sk?.inherited || (sk?.gradeValue ?? 0) < 0 || sk?.name.endsWith('×'))
      continue;

    const key = `skill:${Math.floor(id / 10)}`;
    const isGold = sk?.rarity === 2 || sk?.rarity === 6;
    let tier: LoopSkillRarity = 'white';
    if (isGold) tier = 'gold';
    else if (sk?.name.endsWith('◎')) tier = 'double-circle';

    const procPct = generationChancePct(tier, lineageCounts?.get(key) ?? 0);
    pool.push({ id, sk, key, isGold, procPct });
  }

  return pool;
}

export function collectWhiteCandidateProbs(params: {
  skillIds: readonly number[];
  skillsCatalog?: ReadonlyMap<number, SkillData>;
  g1WinCount: number;
  includeScenario?: boolean;
}): number[] {
  const skills = skillSparkPool(params.skillIds, params.skillsCatalog);
  return whitePoolProbs(skills, params.g1WinCount, params.includeScenario);
}

function whitePoolProbs(
  skills: ReturnType<typeof skillSparkPool>,
  g1Wins: number,
  includeScenario = true
) {
  const probs = skills.map((skill) => skill.procPct / 100);
  const safeG1 = Math.max(0, Math.min(25, Math.trunc(g1Wins)));
  for (let i = 0; i < safeG1; i += 1) {
    probs.push(0.2);
  }

  if (includeScenario) {
    probs.push(0.2);
  }

  return probs;
}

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

function balancedBlueScore(
  statIndex: number,
  stars: 1 | 2 | 3,
  targets: SparkRerollTargets
): number {
  const wanted = targets.wantedBlueStats.size === 0 || targets.wantedBlueStats.has(statIndex);
  if (wanted) return stars === 3 ? 100 : stars === 2 ? 44 : 14;
  return stars === 3 ? 30 : stars === 2 ? 12 : 4;
}

function isActiveLoopRole(role: SparkLoopRole | undefined): role is 'front' | 'non-front' | 'end' {
  return role === 'front' || role === 'non-front' || role === 'end';
}

function blueQualityScore(
  statIndex: number,
  stars: 1 | 2 | 3,
  targets: SparkRerollTargets
): number {
  if (isActiveLoopRole(targets.loopRole)) {
    return Math.round(balancedBlueScore(statIndex, stars, targets) * 0.45 * 10) / 10;
  }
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
  let baseScore: number;
  if (targets.priority === 'pink') {
    baseScore = wanted
      ? stars === 3
        ? 140
        : stars === 2
          ? 96
          : 56
      : stars === 3
        ? 14
        : stars === 2
          ? 8
          : 3;
  } else if (targets.priority === 'blue') {
    baseScore = wanted
      ? stars === 3
        ? 24
        : stars === 2
          ? 14
          : 6
      : stars === 3
        ? 6
        : stars === 2
          ? 3
          : 1;
  } else if (targets.priority === 'whites') {
    baseScore = wanted
      ? stars === 3
        ? 26
        : stars === 2
          ? 16
          : 7
      : stars === 3
        ? 6
        : stars === 2
          ? 3
          : 1;
  } else {
    baseScore = wanted
      ? stars === 3
        ? 44
        : stars === 2
          ? 26
          : 12
      : stars === 3
        ? 10
        : stars === 2
          ? 5
          : 2;
  }

  if (isActiveLoopRole(targets.loopRole) && aptitudeKey === 'dirt') {
    baseScore += stars === 3 ? 28 : stars === 2 ? 24 : 20;
  }
  return baseScore;
}

export function loopSkillWhiteTargetKey(skillId: string): string {
  const skill = LOOP_SKILLS_BY_ID.get(skillId);
  if (skill) {
    return `skill:${normalizeLoopSkillName(stripPlusSuffix(skill.baseSparkName ?? skill.name))}`;
  }
  return `skill:${normalizeLoopSkillName(stripPlusSuffix(skillId))}`;
}

export function whiteCandidateKeyForFactor(
  factor: DecodedSparkFactor,
  opts?: {
    whiteKeyAliases?: ReadonlyMap<string, ReadonlySet<string>>;
    preferredKeys?: ReadonlySet<string>;
  }
): string {
  const plusSuffix = isPlusSparkName(factor.name) ? ':plus' : '';
  const base = Math.floor(factor.id / 100);
  const scenarioLinkedSkill =
    isResolvedCatalogName(factor.name) &&
    SCENARIO_LINKED_SKILL_IDS.has(
      matchLoopSkillForCandidate({ name: factor.name })?.skill.id ?? ''
    );
  let rawKey: string;
  if (factor.whiteKind === 'scenario' && !scenarioLinkedSkill) {
    rawKey = plusSuffix ? 'scenario:plus' : 'scenario';
  } else if (factor.whiteKind === 'race') {
    rawKey = `race:${base}${plusSuffix}`;
  } else {
    rawKey = `skill:${base}${plusSuffix}`;
  }
  if (opts?.whiteKeyAliases && factor.whiteKind === 'race') {
    const aliases = opts.whiteKeyAliases.get(rawKey);
    if (aliases) {
      if (opts.preferredKeys) {
        for (const alias of aliases) {
          if (opts.preferredKeys.has(alias)) return alias;
        }
      }
      for (const alias of aliases) {
        if (alias !== rawKey) return alias;
      }
    }
  }
  return rawKey;
}

export function whiteCandidateMatchesTargetKey(
  candidate:
    | string
    | {
        key?: string;
        kind?: 'skill' | 'race' | 'scenario';
        whiteKind?: 'skill' | 'race' | 'scenario';
        id?: number;
        name?: string;
        loopSkillId?: string;
        isPlusVariant?: boolean;
      },
  wantedWhiteKeys: ReadonlySet<string> | undefined,
  whiteKeyAliases?: ReadonlyMap<string, ReadonlySet<string>>
): boolean {
  if (!wantedWhiteKeys || wantedWhiteKeys.size === 0) return false;
  if (typeof candidate === 'string') {
    if (wantedWhiteKeys.has(candidate)) return true;
    const aliases = whiteKeyAliases?.get(candidate);
    if (aliases) {
      for (const alias of aliases) {
        if (wantedWhiteKeys.has(alias)) return true;
      }
    }
    return false;
  }
  const resolvedKind = candidate.whiteKind ?? candidate.kind ?? 'skill';
  const isPlus =
    candidate.isPlusVariant ??
    (candidate.name
      ? isPlusSparkName(candidate.name)
      : (candidate.key?.endsWith(':plus') ?? false));
  const resolvedKey =
    candidate.key ??
    (candidate.id !== undefined
      ? whiteCandidateKeyForFactor({
          id: candidate.id,
          name: candidate.name ?? '',
          color: 'white',
          stars: 1,
          whiteKind: resolvedKind
        })
      : '');
  if (resolvedKey) {
    if (wantedWhiteKeys.has(resolvedKey)) return true;
    const aliases = whiteKeyAliases?.get(resolvedKey);
    if (aliases) {
      for (const alias of aliases) {
        if (wantedWhiteKeys.has(alias)) return true;
      }
    }
  }
  if (!isPlus && (resolvedKind === 'skill' || candidate.loopSkillId !== undefined)) {
    if (
      candidate.loopSkillId &&
      wantedWhiteKeys.has(loopSkillWhiteTargetKey(candidate.loopSkillId))
    ) {
      return true;
    }
    if (isResolvedCatalogName(candidate.name)) {
      const nameKey = `skill:${normalizeLoopSkillName(stripPlusSuffix(candidate.name))}`;
      if (wantedWhiteKeys.has(nameKey)) return true;
      if (!candidate.loopSkillId) {
        const match = matchLoopSkillForCandidate({ name: candidate.name, factorId: candidate.id });
        if (match && wantedWhiteKeys.has(loopSkillWhiteTargetKey(match.skill.id))) {
          return true;
        }
      }
    }
  }
  return false;
}

export function scenarioSparkLabel(scenarioId: number): string {
  if (scenarioId === 1) return 'URA Finale';
  if (scenarioId === 2) return 'Unity Cup';
  if (scenarioId === 3) return 'Grand Concert';
  if (scenarioId === 4) return 'Trackblazer';
  if (scenarioId === 5) return 'Grandmasters';
  if (scenarioId === 6) return "Project L'Arc";
  if (scenarioId === 7) return 'U.A.F.';
  const label = scenarioLabel(scenarioId);
  return label ? label.replace(/’/g, "'") : 'Scenario Spark';
}

function whiteStarWeight(priority: SparkPriorityMode): number {
  if (priority === 'whites') return 10;
  if (priority === 'balanced') return 4.5;
  return 2.0;
}

function perWhiteCandidateBonus(params: {
  key: string;
  name?: string;
  whiteKind: 'skill' | 'race' | 'scenario';
  stars: 1 | 2 | 3;
  targets: SparkRerollTargets;
  factorId?: number;
  skillId?: number;
  loopMatchOverride?: ResolvedLoopSkillMatch | null;
  whiteKeyAliases?: ReadonlyMap<string, ReadonlySet<string>>;
}): number {
  const { key, name, whiteKind, stars, targets } = params;
  const role = targets.loopRole ?? 'none';
  const loopActive = isActiveLoopRole(role);
  const isPlus = name ? isPlusSparkName(name) : key.endsWith(':plus');
  const match =
    whiteKind === 'skill'
      ? params.loopMatchOverride !== undefined
        ? params.loopMatchOverride
        : matchLoopSkillForCandidate({
            name,
            factorId: params.factorId,
            skillId: params.skillId
          })
      : null;
  const wantedWhite = whiteCandidateMatchesTargetKey(
    {
      key,
      whiteKind,
      id: params.factorId,
      name,
      loopSkillId: match?.skill.id,
      isPlusVariant: isPlus
    },
    targets.wantedWhiteKeys,
    params.whiteKeyAliases
  );

  if (loopActive && whiteKind === 'skill') {
    if (match && match.skill.styles.includes(role)) {
      const tier = isCoreSkillForStyle(match.skill, role) ? 'core' : match.skill.priority;
      const baseTier = tier === 'core' ? 28 : tier === 'high' ? 18 : 10;
      const genericBonus = match.skill.isGeneric ? 4 : 0;
      const raw = baseTier + genericBonus + stars * 4;
      return isPlus ? raw * 0.5 : raw;
    }
  }

  if (wantedWhite) {
    const perHit = targets.priority === 'whites' ? 24 : 16;
    const raw = perHit + stars * 3;
    return isPlus ? raw * 0.5 : raw;
  }

  if (loopActive && whiteKind === 'race') {
    return 6 + stars * 2;
  }

  return 0;
}

export function scoreDecodedSparkRoll(
  roll: DecodedSparkRoll,
  targets: SparkRerollTargets,
  opts?: { whiteKeyAliases?: ReadonlyMap<string, ReadonlySet<string>> }
): number {
  const bScore = roll.blue
    ? blueQualityScore(roll.blue.statIndex ?? 0, roll.blue.stars, targets)
    : 0;
  const pScore = roll.pink ? pinkQualityScore(roll.pink.aptitudeKey, roll.pink.stars, targets) : 0;
  const wScore = Math.min(24, roll.whiteStarTotal) * whiteStarWeight(targets.priority);
  let loopBonus = 0;
  for (const white of roll.whites) {
    const key = whiteCandidateKeyForFactor(white);
    loopBonus += perWhiteCandidateBonus({
      key,
      name: white.name,
      whiteKind: white.whiteKind ?? 'skill',
      stars: white.stars,
      targets,
      factorId: white.id,
      whiteKeyAliases: opts?.whiteKeyAliases
    });
  }
  return Math.round((bScore + pScore + wScore + loopBonus) * 10) / 10;
}

const VALID_LOOP_ROLES = new Set<SparkLoopRole>(['none', 'front', 'non-front', 'end', 'ace']);
const VALID_PRIORITIES = new Set<SparkPriorityMode>(['balanced', 'blue', 'pink', 'whites']);
const VALID_PINK_KEYS = new Set<PinkAptitudeKey>(
  Object.keys(PINK_APTITUDE_LABELS) as PinkAptitudeKey[]
);

export function defaultStoredSparkTargets(): StoredSparkTargets {
  return {
    loopRole: 'none',
    priority: 'balanced',
    wantedBlueStats: [],
    wantedPinkKeys: [],
    wantedWhiteKeys: [],
    hasExplicitWhiteSelection: false
  };
}

function normalizeStoredWhiteTargetKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.startsWith('loop:')) {
    const loopId = trimmed.slice('loop:'.length).trim();
    if (loopId) return loopSkillWhiteTargetKey(loopId);
  }
  return trimmed;
}

function sanitizeStoredSparkTargets(
  raw: Partial<StoredSparkTargets> | null | undefined
): StoredSparkTargets {
  const def = defaultStoredSparkTargets();
  if (!raw || typeof raw !== 'object') return def;
  const loopRole = raw.loopRole && VALID_LOOP_ROLES.has(raw.loopRole) ? raw.loopRole : 'none';
  const priority = raw.priority && VALID_PRIORITIES.has(raw.priority) ? raw.priority : 'balanced';
  const wantedBlueStats = Array.isArray(raw.wantedBlueStats)
    ? [
        ...new Set(
          raw.wantedBlueStats
            .map((v) => Math.trunc(Number(v)))
            .filter((v) => Number.isInteger(v) && v >= 0 && v <= 4)
        )
      ].sort((a, b) => a - b)
    : [];
  const wantedPinkKeys = Array.isArray(raw.wantedPinkKeys)
    ? [...new Set(raw.wantedPinkKeys.filter((k): k is PinkAptitudeKey => VALID_PINK_KEYS.has(k)))]
    : [];
  const wantedWhiteKeys = Array.isArray(raw.wantedWhiteKeys)
    ? [
        ...new Set(
          raw.wantedWhiteKeys
            .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
            .map(normalizeStoredWhiteTargetKey)
        )
      ]
    : [];
  const hasExplicitWhiteSelection =
    typeof raw.hasExplicitWhiteSelection === 'boolean'
      ? raw.hasExplicitWhiteSelection
      : wantedWhiteKeys.length > 0;
  return {
    loopRole,
    priority,
    wantedBlueStats,
    wantedPinkKeys,
    wantedWhiteKeys,
    hasExplicitWhiteSelection
  };
}

export function loadStoredSparkTargets(): StoredSparkTargets {
  if (typeof localStorage === 'undefined') return defaultStoredSparkTargets();
  try {
    const raw = localStorage.getItem(SPARK_TARGETS_STORAGE_KEY);
    if (!raw) return defaultStoredSparkTargets();
    return sanitizeStoredSparkTargets(JSON.parse(raw) as Partial<StoredSparkTargets>);
  } catch {
    return defaultStoredSparkTargets();
  }
}

export function saveStoredSparkTargets(targets: StoredSparkTargets): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      SPARK_TARGETS_STORAGE_KEY,
      JSON.stringify(sanitizeStoredSparkTargets(targets))
    );
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(SPARK_TARGETS_UPDATED_EVENT));
    }
  } catch {
    return;
  }
}

export function deriveLoopWhiteKeysFromCandidates(
  role: SparkLoopRole,
  whiteCandidates: readonly SparkWhiteCandidate[],
  includeSituational = false
): Set<string> {
  const out = new Set<string>();
  if (!isActiveLoopRole(role)) return out;
  const preset = getSparkLoopPreset(role);
  const allowedSkillIds = new Set([
    ...preset.coreSkillIds,
    ...preset.highSkillIds,
    ...(includeSituational ? preset.situationalSkillIds : [])
  ]);
  for (const cand of whiteCandidates) {
    if (cand.isPlusVariant) continue;
    if (cand.loopSkillId && allowedSkillIds.has(cand.loopSkillId)) {
      out.add(cand.key);
    }
  }
  return out;
}

export function applySparkLoopPreset(
  role: SparkLoopRole,
  opts?: {
    eligiblePinkKeys?: readonly PinkAptitudeKey[];
    whiteCandidates?: readonly SparkWhiteCandidate[];
  }
): SparkRerollTargets {
  const preset = getSparkLoopPreset(role);
  const eligibleSet = opts?.eligiblePinkKeys ? new Set(opts.eligiblePinkKeys) : null;
  const pinkList = eligibleSet
    ? preset.recommendedPinks.filter((key) => eligibleSet.has(key))
    : [...preset.recommendedPinks];
  const wantedWhiteKeys =
    opts?.whiteCandidates && isActiveLoopRole(role)
      ? deriveLoopWhiteKeysFromCandidates(role, opts.whiteCandidates)
      : new Set<string>();
  return {
    priority: preset.defaultPriority,
    loopRole: preset.id,
    wantedBlueStats: new Set<number>(),
    wantedPinkKeys: new Set<PinkAptitudeKey>(pinkList),
    wantedWhiteKeys
  };
}

export function storedSparkTargetsToRerollTargets(
  stored: StoredSparkTargets,
  opts?: {
    eligiblePinkKeys?: readonly PinkAptitudeKey[];
    whiteCandidates?: readonly SparkWhiteCandidate[];
  }
): SparkRerollTargets {
  const clean = sanitizeStoredSparkTargets(stored);
  const autoDeriveWhites =
    isActiveLoopRole(clean.loopRole) &&
    !clean.hasExplicitWhiteSelection &&
    clean.wantedWhiteKeys.length === 0 &&
    Boolean(opts?.whiteCandidates);
  const wantedWhiteKeys = autoDeriveWhites
    ? deriveLoopWhiteKeysFromCandidates(clean.loopRole, opts!.whiteCandidates!)
    : new Set(clean.wantedWhiteKeys);
  return {
    priority: clean.priority,
    loopRole: clean.loopRole,
    wantedBlueStats: new Set(clean.wantedBlueStats),
    wantedPinkKeys: new Set(clean.wantedPinkKeys),
    wantedWhiteKeys
  };
}

function formatScenarioFit(scenarioId: number, loopRole: SparkLoopRole): LiveSparkScenarioFit {
  const scenarioName = scenarioSparkLabel(scenarioId);
  if (loopRole === 'front') {
    if (scenarioId === 2) {
      return {
        scenarioId,
        scenarioName,
        loopMatch: 'ideal',
        note: 'Mandatory for Front until 5/6 Ignited Spirit WIT, plus free golds',
        plusWarning:
          'Avoid upgraded S-Rank Elite Team in 4th Unity Race to prevent Ignited Spirit WIT+'
      };
    }
    if (scenarioId === 1) {
      return {
        scenarioId,
        scenarioName,
        loopMatch: 'good',
        note: 'Starting scenario to seed Racing Spirit Stamina',
        plusWarning: 'Avoid maxing Happy Meek level to prevent Racing Spirit+'
      };
    }
    if (scenarioId === 3) {
      return {
        scenarioId,
        scenarioName,
        loopMatch: 'good',
        note: 'Strong SS consistency and SP once Ignited Spirit WIT reaches 5/6',
        plusWarning: null
      };
    }
    if (scenarioId === 4) {
      return {
        scenarioId,
        scenarioName,
        loopMatch: 'good',
        note: 'High manual ceiling with free G1 scheduling and no rival pool dilution',
        plusWarning: null
      };
    }
    return {
      scenarioId,
      scenarioName,
      loopMatch: 'off-path',
      note: 'Off-path for Front looping, Unity, URA, Trackblazer, or Grand Concert fit best',
      plusWarning: null
    };
  }

  if (loopRole === 'non-front' || loopRole === 'end') {
    if (scenarioId === 4) {
      return {
        scenarioId,
        scenarioName,
        loopMatch: 'ideal',
        note: 'High manual ceiling with free G1 scheduling and no rival pool dilution',
        plusWarning: null
      };
    }
    if (scenarioId === 2) {
      return {
        scenarioId,
        scenarioName,
        loopMatch: 'ideal',
        note: "Grants free No Stopping Me! and It's On! at 40% base white rate",
        plusWarning: 'Avoid upgraded S-Rank Elite Team in 4th Unity Race to prevent plus sparks'
      };
    }
    if (scenarioId === 1) {
      return {
        scenarioId,
        scenarioName,
        loopMatch: 'good',
        note: 'Starting scenario to seed Racing Spirit Stamina and Power',
        plusWarning: 'Avoid maxing Happy Meek level to prevent Racing Spirit+'
      };
    }
    if (scenarioId === 3) {
      return {
        scenarioId,
        scenarioName,
        loopMatch: 'good',
        note: 'Consistent SS rank and high SP yield for late-stage parent runs',
        plusWarning: null
      };
    }
    return {
      scenarioId,
      scenarioName,
      loopMatch: 'off-path',
      note: 'Off-path for looping, URA, Unity, Trackblazer, or Grand Concert fit best',
      plusWarning: null
    };
  }

  return {
    scenarioId,
    scenarioName,
    loopMatch: 'good',
    note: `${scenarioName} parent run`,
    plusWarning:
      scenarioId === 1
        ? 'Avoid maxing Happy Meek level to prevent Racing Spirit+'
        : scenarioId === 2
          ? 'Avoid upgraded S-Rank Elite Team in 4th Unity Race to prevent plus sparks'
          : null
  };
}

function cleanLoopSourceHint(summary: string): string {
  return summary.replace(/[—–·;]/g, ',').trim();
}

export function computeLiveSparkReadiness(params: {
  stats: readonly [number, number, number, number, number];
  rawAptitudes: RawAptitudeValues | null;
  learnedSkillIds: readonly number[];
  skillsCatalog?: ReadonlyMap<number, SkillData>;
  g1WinCount?: number;
  winSaddleIds?: readonly number[];
  g1SaddleGroups?: ReadonlyMap<number, number>;
  scenarioId?: number;
  skillHints?: readonly { skillId: number; name: string; rarity: string; hintLevel: number }[];
  targets?: SparkRerollTargets;
  rankScore?: number;
  turn?: number;
  maxTurns?: number;
}): LiveSparkReadiness {
  const keys = ['SPD', 'STA', 'PWR', 'GUT', 'WIT'] as const;
  let sum3Star = 0;
  let sum2Plus = 0;
  let targetBlue3StarSum = 0;
  const wantedBlueStats = params.targets?.wantedBlueStats;
  const hasWantedBlue = Boolean(wantedBlueStats && wantedBlueStats.size > 0);
  const perStatTiers: LiveSparkStatTier[] = [];
  const statNudges: LiveSparkStatNudge[] = [];
  let closestNudge: LiveSparkReadiness['closestNudge'] = null;

  for (let i = 0; i < 5; i += 1) {
    const val = Math.max(0, Math.trunc(params.stats[i] ?? 0));
    const [, p2, p3] = blueStarDistribution(val);
    sum3Star += 0.2 * p3;
    sum2Plus += 0.2 * (p2 + p3);
    if (!hasWantedBlue || wantedBlueStats!.has(i)) {
      targetBlue3StarSum += 0.2 * p3;
    }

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
      statNudges.push({
        statIndex: i as 0 | 1 | 2 | 3 | 4,
        shortLabel: keys[i]!,
        target: nextThreshold,
        deficit,
        gainPct: 1.0
      });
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

  statNudges.sort((a, b) => a.deficit - b.deficit);

  const eligiblePinkKeys = extractEligiblePinkKeys(params.rawAptitudes);
  const pinkPerAptPct = Math.round((100 / Math.max(1, eligiblePinkKeys.length)) * 10) / 10;
  const dirtEligible = eligiblePinkKeys.includes('dirt');
  const rawDirtGrade = params.rawAptitudes?.ground[1];
  const dirtFixNeeded =
    !dirtEligible &&
    (rawDirtGrade === 'B' || (typeof rawDirtGrade === 'number' && rawDirtGrade === 6));

  const wantedPinkKeys = params.targets?.wantedPinkKeys;
  const targetPinkHitPct =
    wantedPinkKeys && wantedPinkKeys.size > 0
      ? Math.round(
          (eligiblePinkKeys.filter((k) => wantedPinkKeys.has(k)).length /
            Math.max(1, eligiblePinkKeys.length)) *
            1000
        ) / 10
      : 100;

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

  const rankDist = rankStarDistribution(params.rankScore ?? 0);
  const rankStarPoolPct: [number, number, number] = [
    Math.round(rankDist[0] * 1000) / 10,
    Math.round(rankDist[1] * 1000) / 10,
    Math.round(rankDist[2] * 1000) / 10
  ];

  const loopRole: SparkLoopRole = params.targets?.loopRole ?? 'none';
  const learnedByLoopId = new Map<
    string,
    { procPct: number; isGold: boolean; sourceName?: string }
  >();
  for (const id of sparkSourceSkillIds(params.learnedSkillIds, params.skillsCatalog)) {
    if (id <= 0 || id >= 900000 || (id >= 100000 && id < 200000)) continue;
    const sk = params.skillsCatalog?.get(id);
    if (
      sk &&
      (sk.unique ||
        sk.inherited ||
        (sk.gradeValue !== undefined && sk.gradeValue < 0) ||
        sk.name.endsWith('×'))
    ) {
      continue;
    }
    const match = matchLoopSkillForCandidate({ name: sk?.name, skillId: id });
    if (!match) continue;
    const isGold = Boolean(
      sk ? sk.rarity === 2 || sk.rarity === 6 : id % 10 === 1 || match.matchedViaGold
    );
    const procPct = isGold ? 40 : sk?.name.endsWith('◎') ? 25 : 20;
    const prev = learnedByLoopId.get(match.skill.id);
    if (!prev || procPct > prev.procPct) {
      learnedByLoopId.set(match.skill.id, { procPct, isGold, sourceName: sk?.name });
    }
  }

  const hintedByLoopId = new Map<
    string,
    { hintLevel: number; procPct: number; isGold: boolean; name: string }
  >();
  for (const hint of params.skillHints ?? []) {
    const match = matchLoopSkillForCandidate({ name: hint.name, skillId: hint.skillId });
    if (!match) continue;
    const isGold = hint.rarity === 'gold' || match.matchedViaGold;
    const procPct = isGold ? 40 : hint.name.endsWith('◎') ? 25 : 20;
    const prev = hintedByLoopId.get(match.skill.id);
    if (!prev || procPct > prev.procPct || hint.hintLevel > prev.hintLevel) {
      hintedByLoopId.set(match.skill.id, {
        hintLevel: hint.hintLevel,
        procPct,
        isGold,
        name: hint.name
      });
    }
  }

  const checklistSkills: readonly LoopTargetSkill[] = isActiveLoopRole(loopRole)
    ? loopSkillsForStyle(loopRole).filter((s) => s.rarity !== 'gold')
    : LOOP_CANONICAL_SKILLS.filter((s) => s.isGeneric);

  const loopSkills: LiveSparkLoopSkillEntry[] = checklistSkills.map((skill) => {
    const tier: LiveSparkLoopSkillEntry['tier'] = isActiveLoopRole(loopRole)
      ? isCoreSkillForStyle(skill, loopRole)
        ? 'core'
        : skill.priority
      : skill.priority;
    const learned = learnedByLoopId.get(skill.id);
    if (learned) {
      const rarityKind: LoopSkillRarity =
        learned.procPct >= 40 ? 'gold' : learned.procPct >= 25 ? 'double-circle' : 'white';
      return {
        skillId: skill.id,
        name: skill.name,
        tier,
        isGeneric: skill.isGeneric,
        comboGroup: skill.comboGroup,
        status: 'learned',
        procPct: learned.procPct,
        sourceHint: `${learned.isGold ? 'Gold' : 'Learned'} (${learned.procPct}% at 0/6, ${generationChancePct(rarityKind, 6)}% at 6/6)`
      };
    }
    const hinted = hintedByLoopId.get(skill.id);
    if (hinted) {
      return {
        skillId: skill.id,
        name: skill.name,
        tier,
        isGeneric: skill.isGeneric,
        comboGroup: skill.comboGroup,
        status: 'hinted',
        procPct: hinted.procPct,
        hintLevel: hinted.hintLevel,
        sourceHint: `Hint Lv.${hinted.hintLevel} ready to buy (${hinted.procPct}% base)`
      };
    }
    return {
      skillId: skill.id,
      name: skill.name,
      tier,
      isGeneric: skill.isGeneric,
      comboGroup: skill.comboGroup,
      status: 'missing',
      procPct: 0,
      sourceHint: cleanLoopSourceHint(skill.sourcesSummary)
    };
  });

  const scenarioId = params.scenarioId ?? 1;
  const scenarioFit = formatScenarioFit(scenarioId, loopRole);

  const whiteContribution = Math.round(effectiveG1Wins * 0.2 * 10) / 10;
  const rotationTip =
    effectiveG1Wins >= 8
      ? 'Strong G1 pool, avoid 4+ consecutive race chains'
      : effectiveG1Wins >= 4
        ? 'Solid G1 base, keep running Triple Crown or Tiara and major G1s'
        : 'Run Triple Crown or Tiara, Asahi Hai or Hanshin JF, and Grand Prix G1s';
  const g1RaceReadiness: LiveSparkG1RaceReadiness = {
    distinctG1Wins: effectiveG1Wins,
    whiteContribution,
    rotationTip
  };

  const any3StarBluePct = Math.round(sum3Star * 1000) / 10;
  const any2PlusBluePct = Math.round(sum2Plus * 1000) / 10;
  const targetBlueHitPct = Math.round(targetBlue3StarSum * 1000) / 10;

  let rawReadiness = 0;
  const rank = params.rankScore ?? 0;
  if (isActiveLoopRole(loopRole)) {
    const coreEntries = loopSkills.filter((s) => s.tier === 'core');
    const coreProgress = coreEntries.reduce(
      (sum, entry) => sum + (entry.status === 'learned' ? 1 : entry.status === 'hinted' ? 0.5 : 0),
      0
    );
    const corePts = (coreProgress / Math.max(1, coreEntries.length)) * 45;
    const whitePts = Math.min(30, expectedWhites * 8);
    const g1Pts = Math.min(10, effectiveG1Wins * 1.5);
    const dirtPts = dirtEligible ? 5 : 0;
    const rankPts = rank >= 17500 ? 10 : rank >= 10000 ? 5 : 0;
    rawReadiness = corePts + whitePts + g1Pts + dirtPts + rankPts;
  } else {
    const bluePts = Math.min(35, any3StarBluePct * 5);
    const whitePts = Math.min(35, expectedWhites * 10);
    const rankPts = rank >= 28800 ? 20 : rank >= 17500 ? 15 : 6;
    const g1Pts = Math.min(10, effectiveG1Wins * 1.5);
    rawReadiness = bluePts + whitePts + rankPts + g1Pts;
  }
  const readinessScore = Math.max(0, Math.min(100, Math.round(rawReadiness)));
  const readinessLabel: LiveSparkReadiness['readinessLabel'] =
    params.turn !== undefined && params.turn <= 20 && readinessScore < 45
      ? 'Early'
      : readinessScore >= 72
        ? 'Ready'
        : readinessScore >= 45
          ? 'On Track'
          : 'Needs Work';

  return {
    any3StarBluePct,
    any2PlusBluePct,
    perStatTiers,
    closestNudge,
    eligiblePinkKeys,
    pinkPerAptPct,
    expectedWhites,
    whiteCandidateCount: whiteProbs.length,
    readinessScore,
    readinessLabel,
    loopRole,
    targetBlueHitPct,
    targetPinkHitPct,
    dirtEligible,
    dirtFixNeeded,
    rankStarPoolPct,
    statNudges,
    scenarioFit,
    loopSkills,
    g1RaceReadiness
  };
}

const RACE_SPARK_KEY_ALIASES: Record<string, string> = {
  februarystakes: 'februarys',
  nhkmilecup: 'nhkmilec',
  tokyoyushunjapanesederby: 'japanesederby',
  sprintersstakes: 'sprinterss',
  milechampionship: 'milech',
  japancup: 'japanc',
  championscup: 'championsc',
  hanshinjuvenilefillies: 'hanshinjf',
  asahihaifuturitystakes: 'asahihaifs',
  hopefulstakes: 'hopefuls',
  japandirtderby: 'jdderby',
  jbcladiesclassic: 'jbclclassic'
};

function canonicalRaceSparkKey(name: string): string {
  const cleaned = stripPlusSuffix(name);
  const asciiKey = normalizeRaceName(cleaned);
  if (asciiKey) return RACE_SPARK_KEY_ALIASES[asciiKey] ?? asciiKey;
  return normalizeLoopSkillName(cleaned);
}

function matchRaceFactorName(
  candidateNames: readonly (string | undefined)[],
  factorsCatalog?: ReadonlyMap<number, MasterFactorEntry>
): string | undefined {
  if (!factorsCatalog || factorsCatalog.size === 0) return undefined;
  const targetKeys = new Set<string>();
  for (const name of candidateNames) {
    if (isResolvedCatalogName(name)) {
      const key = canonicalRaceSparkKey(name);
      if (key) targetKeys.add(key);
    }
  }
  if (targetKeys.size === 0) return undefined;
  for (const entry of factorsCatalog.values()) {
    if (entry.factorType === 5 && isResolvedCatalogName(entry.name)) {
      if (targetKeys.has(canonicalRaceSparkKey(entry.name))) {
        return entry.name;
      }
    }
  }
  return undefined;
}

function resolveRaceCandidateName(params: {
  groupIdOrSaddleId: number;
  sampleSaddleId: number;
  factorsCatalog?: ReadonlyMap<number, MasterFactorEntry>;
  racePrograms?: ReadonlyMap<number, RaceProgramEntry>;
  g1SaddleGroups?: ReadonlyMap<number, number>;
}): string | undefined {
  const { groupIdOrSaddleId, sampleSaddleId, factorsCatalog, racePrograms, g1SaddleGroups } =
    params;
  if (racePrograms && racePrograms.size > 0) {
    let matchedProgram: RaceProgramEntry | undefined;
    for (const entry of racePrograms.values()) {
      if (
        (entry.g1SaddleId !== undefined && entry.g1SaddleId === sampleSaddleId) ||
        (entry.g1GroupId !== undefined && entry.g1GroupId === groupIdOrSaddleId) ||
        (entry.g1SaddleId !== undefined &&
          g1SaddleGroups?.get(entry.g1SaddleId) === groupIdOrSaddleId)
      ) {
        matchedProgram = entry;
        break;
      }
    }
    if (!matchedProgram) {
      matchedProgram = racePrograms.get(groupIdOrSaddleId) ?? racePrograms.get(sampleSaddleId);
    }
    if (!matchedProgram) {
      for (const entry of racePrograms.values()) {
        if (entry.raceInstanceId === groupIdOrSaddleId || entry.raceInstanceId === sampleSaddleId) {
          matchedProgram = entry;
          break;
        }
      }
    }
    if (matchedProgram) {
      const fromFactors = matchRaceFactorName(
        [matchedProgram.shortName, matchedProgram.name],
        factorsCatalog
      );
      if (fromFactors) return fromFactors;
      if (isResolvedCatalogName(matchedProgram.shortName)) return matchedProgram.shortName;
      if (isResolvedCatalogName(matchedProgram.name)) return matchedProgram.name;
    }
  }
  if (factorsCatalog) {
    for (const fid of [groupIdOrSaddleId, sampleSaddleId]) {
      const entry = factorsCatalog.get(fid);
      if (entry && entry.factorType === 5 && isResolvedCatalogName(entry.name)) {
        return entry.name;
      }
    }
  }
  return undefined;
}

function buildRaceWhiteKeyAliases(params: {
  distinctRaceEntries?: readonly { groupIdOrSaddleId: number; sampleSaddleId: number }[];
  factorsCatalog?: ReadonlyMap<number, MasterFactorEntry>;
  racePrograms?: ReadonlyMap<number, RaceProgramEntry>;
  extraWhites?: readonly DecodedSparkFactor[];
  wantedWhiteKeys?: ReadonlySet<string>;
  g1SaddleGroups?: ReadonlyMap<number, number>;
}): Map<string, Set<string>> {
  const keysByNormName = new Map<string, Set<string>>();
  const addKeyForName = (key: string, name: string | undefined): void => {
    if (!isResolvedCatalogName(name)) return;
    const plusSuffix = isPlusSparkName(name) ? ':plus' : '';
    const norm = `${canonicalRaceSparkKey(name)}${plusSuffix}`;
    if (!norm) return;
    let set = keysByNormName.get(norm);
    if (!set) {
      set = new Set<string>();
      keysByNormName.set(norm, set);
    }
    set.add(key);
  };

  for (const raceEntry of params.distinctRaceEntries ?? []) {
    const resolved = resolveRaceCandidateName({
      groupIdOrSaddleId: raceEntry.groupIdOrSaddleId,
      sampleSaddleId: raceEntry.sampleSaddleId,
      factorsCatalog: params.factorsCatalog,
      racePrograms: params.racePrograms,
      g1SaddleGroups: params.g1SaddleGroups
    });
    addKeyForName(`race:${raceEntry.groupIdOrSaddleId}`, resolved);
  }

  if (params.factorsCatalog) {
    for (const [fid, entry] of params.factorsCatalog) {
      if (entry.factorType === 5 || (fid >= 1_000_000 && fid < 2_000_000)) {
        const base = Math.floor(fid / 100);
        const plusSuffix = isPlusSparkName(entry.name) ? ':plus' : '';
        addKeyForName(`race:${base}${plusSuffix}`, entry.name);
      }
    }
  }

  for (const w of params.extraWhites ?? []) {
    if (w.whiteKind === 'race') {
      addKeyForName(whiteCandidateKeyForFactor(w), w.name);
    }
  }

  if (params.wantedWhiteKeys && (params.racePrograms || params.factorsCatalog)) {
    for (const rawKey of params.wantedWhiteKeys) {
      if (!rawKey.startsWith('race:')) continue;
      const numericPart = rawKey.slice('race:'.length).replace(/:plus$/, '');
      const idNum = Number(numericPart);
      if (!Number.isInteger(idNum) || idNum <= 0) continue;
      const resolved = resolveRaceCandidateName({
        groupIdOrSaddleId: idNum,
        sampleSaddleId: params.g1SaddleGroups?.get(idNum) ?? idNum,
        factorsCatalog: params.factorsCatalog,
        racePrograms: params.racePrograms,
        g1SaddleGroups: params.g1SaddleGroups
      });
      addKeyForName(rawKey, resolved);
    }
  }

  const aliases = new Map<string, Set<string>>();
  for (const group of keysByNormName.values()) {
    if (group.size <= 1) continue;
    for (const key of group) {
      let merged = aliases.get(key);
      if (!merged) {
        merged = new Set<string>();
        aliases.set(key, merged);
      }
      for (const peer of group) {
        merged.add(peer);
      }
    }
  }
  return aliases;
}

function collectDistinctG1RaceEntries(
  winSaddleIds: readonly number[] | null | undefined,
  g1SaddleGroups?: ReadonlyMap<number, number>
): Array<{ groupIdOrSaddleId: number; sampleSaddleId: number }> {
  if (!winSaddleIds || winSaddleIds.length === 0) return [];
  const out: Array<{ groupIdOrSaddleId: number; sampleSaddleId: number }> = [];
  const seen = new Set<number>();
  if (g1SaddleGroups && g1SaddleGroups.size > 0) {
    for (const rawId of winSaddleIds) {
      const groupId = g1SaddleGroups.get(rawId);
      if (groupId !== undefined && groupId > 0 && !seen.has(groupId)) {
        seen.add(groupId);
        out.push({ groupIdOrSaddleId: groupId, sampleSaddleId: rawId });
      }
    }
    return out;
  }
  for (const rawId of winSaddleIds) {
    if (!Number.isFinite(rawId) || rawId <= 0) continue;
    const id = Math.trunc(rawId);
    if (!seen.has(id)) {
      seen.add(id);
      out.push({ groupIdOrSaddleId: id, sampleSaddleId: id });
    }
  }
  return out;
}

interface WhitePoolDpItem {
  prob: number;
  b1Half: number;
  b2Half: number;
  b3Half: number;
}

function buildWhiteScoreDistribution(params: {
  items: readonly WhitePoolDpItem[];
  starDist: readonly [number, number, number];
  wWeight: number;
  maxScoredWhiteStars: number;
}): Map<number, number> {
  const { items, starDist, wWeight, maxScoredWhiteStars } = params;
  const zeroProbs: number[] = [];
  const bonusItems: WhitePoolDpItem[] = [];

  for (const item of items) {
    if (item.b1Half === 0 && item.b2Half === 0 && item.b3Half === 0) {
      zeroProbs.push(item.prob);
    } else {
      bonusItems.push(item);
    }
  }

  const zeroStarDist = whiteStarTotalDistribution(zeroProbs, starDist);
  const starBuckets = maxScoredWhiteStars + 1;
  const cappedZero = new Float64Array(starBuckets);
  for (let s = 0; s < zeroStarDist.length; s += 1) {
    const bucket = Math.min(maxScoredWhiteStars, s);
    cappedZero[bucket] = cappedZero[bucket]! + zeroStarDist[s]!;
  }

  if (bonusItems.length === 0) {
    const out = new Map<number, number>();
    for (let s = 0; s < starBuckets; s += 1) {
      const p = cappedZero[s]!;
      if (p <= 0) continue;
      const sc = Math.round(s * wWeight * 10) / 10;
      out.set(sc, (out.get(sc) ?? 0) + p);
    }
    return out;
  }

  const maxCapHalf = 2400;
  let currentMaxB = 0;
  let stride = 1;
  let dp = new Float64Array(starBuckets);
  for (let s = 0; s < starBuckets; s += 1) {
    dp[s] = cappedZero[s]!;
  }

  const [s1, s2, s3] = starDist;
  for (const item of bonusItems) {
    const p = item.prob;
    const p0 = 1 - p;
    const p1 = p * s1;
    const p2 = p * s2;
    const p3 = p * s3;
    const itemMaxB = Math.max(item.b1Half, item.b2Half, item.b3Half);
    const nextMaxB = Math.min(maxCapHalf, currentMaxB + itemMaxB);
    const nextStride = nextMaxB + 1;
    const next = new Float64Array(starBuckets * nextStride);

    for (let s = 0; s < starBuckets; s += 1) {
      const rowOffset = s * stride;
      const nextRow0 = s * nextStride;
      const nextRow1 = Math.min(maxScoredWhiteStars, s + 1) * nextStride;
      const nextRow2 = Math.min(maxScoredWhiteStars, s + 2) * nextStride;
      const nextRow3 = Math.min(maxScoredWhiteStars, s + 3) * nextStride;

      for (let b = 0; b <= currentMaxB; b += 1) {
        const v = dp[rowOffset + b]!;
        if (v === 0) continue;
        next[nextRow0 + b] = next[nextRow0 + b]! + v * p0;
        const b1 = Math.min(nextMaxB, b + item.b1Half);
        const b2 = Math.min(nextMaxB, b + item.b2Half);
        const b3 = Math.min(nextMaxB, b + item.b3Half);
        next[nextRow1 + b1] = next[nextRow1 + b1]! + v * p1;
        next[nextRow2 + b2] = next[nextRow2 + b2]! + v * p2;
        next[nextRow3 + b3] = next[nextRow3 + b3]! + v * p3;
      }
    }

    dp = next;
    currentMaxB = nextMaxB;
    stride = nextStride;
  }

  const out = new Map<number, number>();
  for (let s = 0; s < starBuckets; s += 1) {
    const rowOffset = s * stride;
    for (let b = 0; b <= currentMaxB; b += 1) {
      const p = dp[rowOffset + b]!;
      if (p <= 0) continue;
      const sc = Math.round((s * wWeight + b / 2) * 10) / 10;
      out.set(sc, (out.get(sc) ?? 0) + p);
    }
  }
  return out;
}

/** Positive when `a` is the better roll. No number of Good sparks makes up for a missing Core. */
export function compareTargetHits(a: SparkTargetHits, b: SparkTargetHits): number {
  return a.core - b.core || a.good - b.good;
}

function hitCountDistribution(candidates: readonly SparkWhiteCandidate[]): Float64Array {
  return whiteCountDistribution(
    candidates.map((candidate) => Math.max(0, Math.min(1, candidate.procPct / 100)))
  );
}

function chanceOfMoreHits(distribution: Float64Array, hits: number): number {
  return distribution.subarray(hits + 1).reduce((sum, probability) => sum + probability, 0);
}

function targetPercentage(probability: number) {
  const percent = probability * 100;
  return percent < 0.1 ? percent : Math.round(percent * 10) / 10;
}

export function computeSparkRerollOdds(params: {
  factors: LiveCareerFactorsPayload;
  targets: SparkRerollTargets;
  preferTargetCount?: boolean;
  factorsCatalog?: ReadonlyMap<number, MasterFactorEntry>;
  skillsCatalog?: ReadonlyMap<number, SkillData>;
  g1SaddleGroups?: ReadonlyMap<number, number>;
  racePrograms?: ReadonlyMap<number, RaceProgramEntry>;
}): SparkRerollOddsResult {
  const { factors, targets } = params;
  const loopRole: SparkLoopRole = targets.loopRole ?? 'none';
  const loopActive = isActiveLoopRole(loopRole);
  const current = decodeFactorRoll(factors.factors, params.factorsCatalog, params.skillsCatalog);
  const eligiblePinkKeys = extractEligiblePinkKeys(factors.aptitudes);
  const starDist = rankStarDistribution(factors.rank_score);

  const distinctRaceEntries = collectDistinctG1RaceEntries(
    factors.win_saddle_ids,
    params.g1SaddleGroups
  );
  const raceCandidateCount = distinctRaceEntries.length;

  const lineage = sparkLineage({
    members: factors.lineage,
    catalog: params.factorsCatalog,
    skills: params.skillsCatalog
  });
  const skillPool = skillSparkPool(factors.skill_ids, params.skillsCatalog, lineage.counts);
  const whiteProbs = whitePoolProbs(skillPool, raceCandidateCount);
  const countDist = whiteCountDistribution(whiteProbs);
  const starTotalDist = whiteStarTotalDistribution(whiteProbs, starDist);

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

  const maxScoredWhiteStars = Math.min(24, starTotalDist.length - 1);
  let expectedWhiteStarsRaw = 0;
  for (let s = 0; s < starTotalDist.length; s += 1) {
    expectedWhiteStarsRaw += s * starTotalDist[s]!;
  }
  const expectedWhiteStars = Math.round(expectedWhiteStarsRaw * 10) / 10;

  const candidateRoll =
    factors.candidate_factors.length > 0
      ? decodeFactorRoll(factors.candidate_factors, params.factorsCatalog, params.skillsCatalog)
      : null;

  const whiteKeyAliases = buildRaceWhiteKeyAliases({
    distinctRaceEntries,
    factorsCatalog: params.factorsCatalog,
    racePrograms: params.racePrograms,
    extraWhites: [...current.whites, ...(candidateRoll?.whites ?? [])],
    wantedWhiteKeys: targets.wantedWhiteKeys,
    g1SaddleGroups: params.g1SaddleGroups
  });

  const wWeight = whiteStarWeight(targets.priority);

  const whiteDpItems: WhitePoolDpItem[] = [];
  for (const { id, sk, key, procPct } of skillPool) {
    const prob = procPct / 100;
    const base = Math.floor(id / 10);
    const factorFallback =
      params.factorsCatalog?.get(base * 100 + 2)?.name ??
      params.factorsCatalog?.get(base * 100 + 1)?.name;
    const candidateName = factorFallback ?? sk?.name;
    const match = matchLoopSkillForCandidate({
      name: candidateName,
      factorId: factorFallback ? undefined : base * 10,
      skillId: candidateName ? undefined : id
    });
    const b1 = perWhiteCandidateBonus({
      key,
      name: candidateName,
      whiteKind: 'skill',
      stars: 1,
      targets,
      factorId: base * 10,
      skillId: id,
      loopMatchOverride: match,
      whiteKeyAliases
    });
    const b2 = perWhiteCandidateBonus({
      key,
      name: candidateName,
      whiteKind: 'skill',
      stars: 2,
      targets,
      factorId: base * 10,
      skillId: id,
      loopMatchOverride: match,
      whiteKeyAliases
    });
    const b3 = perWhiteCandidateBonus({
      key,
      name: candidateName,
      whiteKind: 'skill',
      stars: 3,
      targets,
      factorId: base * 10,
      skillId: id,
      loopMatchOverride: match,
      whiteKeyAliases
    });
    whiteDpItems.push({
      prob,
      b1Half: Math.round(b1 * 2),
      b2Half: Math.round(b2 * 2),
      b3Half: Math.round(b3 * 2)
    });
  }

  const safeG1Entries = distinctRaceEntries.slice(0, 25);
  for (const raceEntry of safeG1Entries) {
    const key = `race:${raceEntry.groupIdOrSaddleId}`;
    const raceName = resolveRaceCandidateName({
      groupIdOrSaddleId: raceEntry.groupIdOrSaddleId,
      sampleSaddleId: raceEntry.sampleSaddleId,
      factorsCatalog: params.factorsCatalog,
      racePrograms: params.racePrograms,
      g1SaddleGroups: params.g1SaddleGroups
    });
    const b1 = perWhiteCandidateBonus({
      key,
      name: raceName,
      whiteKind: 'race',
      stars: 1,
      targets,
      whiteKeyAliases
    });
    const b2 = perWhiteCandidateBonus({
      key,
      name: raceName,
      whiteKind: 'race',
      stars: 2,
      targets,
      whiteKeyAliases
    });
    const b3 = perWhiteCandidateBonus({
      key,
      name: raceName,
      whiteKind: 'race',
      stars: 3,
      targets,
      whiteKeyAliases
    });
    whiteDpItems.push({
      prob: 0.2,
      b1Half: Math.round(b1 * 2),
      b2Half: Math.round(b2 * 2),
      b3Half: Math.round(b3 * 2)
    });
  }

  whiteDpItems.push({
    prob: 0.2,
    b1Half: Math.round(
      perWhiteCandidateBonus({
        key: 'scenario',
        whiteKind: 'scenario',
        stars: 1,
        targets,
        whiteKeyAliases
      }) * 2
    ),
    b2Half: Math.round(
      perWhiteCandidateBonus({
        key: 'scenario',
        whiteKind: 'scenario',
        stars: 2,
        targets,
        whiteKeyAliases
      }) * 2
    ),
    b3Half: Math.round(
      perWhiteCandidateBonus({
        key: 'scenario',
        whiteKind: 'scenario',
        stars: 3,
        targets,
        whiteKeyAliases
      }) * 2
    )
  });

  const whiteScoreMass = buildWhiteScoreDistribution({
    items: whiteDpItems,
    starDist,
    wWeight,
    maxScoredWhiteStars
  });
  const whiteScoreEntries = [...whiteScoreMass.entries()];
  let expectedWhiteScore = 0;
  for (const [ws, wp] of whiteScoreEntries) {
    expectedWhiteScore += ws * wp;
  }

  const currentBlueScore = current.blue
    ? blueQualityScore(current.blue.statIndex ?? 0, current.blue.stars, targets)
    : 0;
  const currentPinkScore = current.pink
    ? pinkQualityScore(current.pink.aptitudeKey, current.pink.stars, targets)
    : 0;
  const currentCompositeScore = scoreDecodedSparkRoll(current, targets, { whiteKeyAliases });

  const blueOutcomes: Array<{ prob: number; score: number; stars: 1 | 2 | 3; statIndex: number }> =
    [];
  let any3StarBlueProb = 0;
  let wanted3StarBlueProb = 0;
  let betterBlueProb = 0;
  let expectedBlueScore = 0;
  const blueStarTotals: [number, number, number] = [0, 0, 0];
  const statShortLabels = ['SPD', 'STA', 'PWR', 'GUT', 'WIT'] as const;
  const blueStatTiers: SparkBlueStatSummary[] = [];

  for (let statIdx = 0; statIdx < 5; statIdx += 1) {
    const rawStatVal = factors.stats[statIdx] ?? 0;
    const dist = blueStarDistribution(rawStatVal);
    const starPoolPct: [number, number, number] = [
      Math.round(dist[0] * 1000) / 10,
      Math.round(dist[1] * 1000) / 10,
      Math.round(dist[2] * 1000) / 10
    ];
    blueStatTiers.push({
      statIndex: statIdx as 0 | 1 | 2 | 3 | 4,
      shortLabel: statShortLabels[statIdx]!,
      value: Math.max(0, Math.trunc(rawStatVal)),
      starPoolPct,
      threeStarPct: starPoolPct[2]
    });
    const isWanted = targets.wantedBlueStats.size === 0 || targets.wantedBlueStats.has(statIdx);
    for (let sIdx = 0; sIdx < 3; sIdx += 1) {
      const stars = (sIdx + 1) as 1 | 2 | 3;
      const prob = 0.2 * dist[sIdx]!;
      if (prob <= 0) continue;
      blueStarTotals[sIdx] = blueStarTotals[sIdx]! + prob;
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

  const pairMass = new Map<number, number>();
  for (const b of blueOutcomes) {
    for (const p of pinkOutcomes) {
      const pairProb = b.prob * p.prob;
      const pairScore = Math.round((b.score + p.score) * 10) / 10;
      pairMass.set(pairScore, (pairMass.get(pairScore) ?? 0) + pairProb);
    }
  }

  let betterOverallProb = 0;
  const scoreMass = new Map<number, number>();
  let minPossibleScore = Number.POSITIVE_INFINITY;
  let maxPossibleScore = 0;

  for (const [pairScore, pairProb] of pairMass) {
    for (const [ws, wp] of whiteScoreEntries) {
      const totalScore = Math.round((pairScore + ws) * 10) / 10;
      const mass = pairProb * wp;
      scoreMass.set(totalScore, (scoreMass.get(totalScore) ?? 0) + mass);
      if (totalScore > currentCompositeScore + 1e-6) {
        betterOverallProb += mass;
      }
      if (totalScore < minPossibleScore) minPossibleScore = totalScore;
      if (totalScore > maxPossibleScore) maxPossibleScore = totalScore;
    }
  }

  const sortedScoreEntries = [...scoreMass.entries()].sort((a, b) => a[0] - b[0]);

  let rareRollMass = 0;
  let runningTopMass = 0;
  for (let i = sortedScoreEntries.length - 1; i >= 0; i -= 1) {
    const [, prob] = sortedScoreEntries[i]!;
    runningTopMass += prob;
    if (runningTopMass <= 0.12 + 1e-9) {
      rareRollMass = runningTopMass;
    } else {
      break;
    }
  }
  const rareRollPct = Math.round(rareRollMass * 1000) / 10;

  function computeRollRarity(roll: DecodedSparkRoll): SparkRollRarityMetrics {
    const bScore = roll.blue
      ? blueQualityScore(roll.blue.statIndex ?? 0, roll.blue.stars, targets)
      : 0;
    const pScore = roll.pink
      ? pinkQualityScore(roll.pink.aptitudeKey, roll.pink.stars, targets)
      : 0;
    const totalScore = scoreDecodedSparkRoll(roll, targets, { whiteKeyAliases });

    let overallAtLeast = 0;
    let overallAtMost = 0;
    for (const [sc, prob] of sortedScoreEntries) {
      if (sc >= totalScore - 1e-6) overallAtLeast += prob;
      if (sc <= totalScore + 1e-6) overallAtMost += prob;
    }
    const clampedOverall = Math.max(0.0001, Math.min(1, overallAtLeast));
    const topPct = Math.round(clampedOverall * 1000) / 10;
    const bottomPct = Math.round(Math.max(0.0001, Math.min(1, overallAtMost)) * 1000) / 10;
    const oneInN = Math.max(1, Math.round(1 / clampedOverall));

    let blueAtLeast = 0;
    let blueAtMost = 0;
    for (const b of blueOutcomes) {
      if (b.score >= bScore - 1e-6) blueAtLeast += b.prob;
      if (b.score <= bScore + 1e-6) blueAtMost += b.prob;
    }
    const clampedBlue = Math.max(0.0005, Math.min(1, blueAtLeast));
    const blueTopPct = Math.round(clampedBlue * 1000) / 10;
    const blueBottomPct = Math.round(Math.max(0.0005, Math.min(1, blueAtMost)) * 1000) / 10;
    const blueOneInN = Math.max(1, Math.round(1 / clampedBlue));

    let pinkAtLeast = 0;
    let pinkAtMost = 0;
    for (const p of pinkOutcomes) {
      if (p.score >= pScore - 1e-6) pinkAtLeast += p.prob;
      if (p.score <= pScore + 1e-6) pinkAtMost += p.prob;
    }
    const clampedPink = Math.max(0.0005, Math.min(1, pinkAtLeast));
    const pinkTopPct = Math.round(clampedPink * 1000) / 10;
    const pinkBottomPct = Math.round(Math.max(0.0005, Math.min(1, pinkAtMost)) * 1000) / 10;
    const pinkOneInN = Math.max(1, Math.round(1 / clampedPink));

    let whiteCountAtLeast = 0;
    let whiteCountAtMost = 0;
    for (let k = 0; k < countDist.length; k += 1) {
      const p = countDist[k]!;
      if (k >= roll.whiteCount) whiteCountAtLeast += p;
      if (k <= roll.whiteCount) whiteCountAtMost += p;
    }
    const clampedWhiteCount = Math.max(0.0005, Math.min(1, whiteCountAtLeast));
    const whiteCountTopPct = Math.round(clampedWhiteCount * 1000) / 10;
    const whiteCountBottomPct =
      Math.round(Math.max(0.0005, Math.min(1, whiteCountAtMost)) * 1000) / 10;
    const whiteCountOneInN = Math.max(1, Math.round(1 / clampedWhiteCount));

    let whiteStarsAtLeast = 0;
    let whiteStarsAtMost = 0;
    for (let s = 0; s < starTotalDist.length; s += 1) {
      const p = starTotalDist[s]!;
      if (s >= roll.whiteStarTotal) whiteStarsAtLeast += p;
      if (s <= roll.whiteStarTotal) whiteStarsAtMost += p;
    }
    const clampedWhite = Math.max(0.0005, Math.min(1, whiteStarsAtLeast));
    const whiteStarsTopPct = Math.round(clampedWhite * 1000) / 10;
    const whiteStarsBottomPct =
      Math.round(Math.max(0.0005, Math.min(1, whiteStarsAtMost)) * 1000) / 10;
    const whiteStarsOneInN = Math.max(1, Math.round(1 / clampedWhite));

    let rarityTier: SparkRarityTier;
    let rarityLabel: string;
    if (topPct <= 2.5) {
      rarityTier = 'mythic';
      rarityLabel = 'God Roll';
    } else if (topPct <= 12) {
      rarityTier = 'rare';
      rarityLabel = 'Rare';
    } else if (topPct <= 35) {
      rarityTier = 'strong';
      rarityLabel = 'Strong';
    } else if (topPct <= 70) {
      rarityTier = 'average';
      rarityLabel = 'Average';
    } else {
      rarityTier = 'low';
      rarityLabel = 'Common';
    }

    const breakdown: [number, number, number] = [0, 0, 0];
    for (const w of roll.whites) {
      breakdown[w.stars - 1] = breakdown[w.stars - 1]! + 1;
    }
    const totalStars =
      (roll.blue?.stars ?? 0) +
      (roll.pink?.stars ?? 0) +
      (roll.green?.stars ?? 0) +
      roll.whiteStarTotal;
    const avgWhiteStars =
      roll.whiteCount > 0 ? Math.round((roll.whiteStarTotal / roll.whiteCount) * 10) / 10 : 0;

    return {
      score: totalScore,
      topPct,
      bottomPct,
      oneInN,
      rarityTier,
      rarityLabel,
      blueTopPct,
      blueBottomPct,
      blueOneInN,
      pinkTopPct,
      pinkBottomPct,
      pinkOneInN,
      whiteCountTopPct,
      whiteCountBottomPct,
      whiteCountOneInN,
      whiteStarsTopPct,
      whiteStarsBottomPct,
      whiteStarsOneInN,
      totalStars,
      avgWhiteStars,
      whiteStarBreakdown: breakdown
    };
  }

  const currentRarity = computeRollRarity(current);
  const candidateRarity = candidateRoll ? computeRollRarity(candidateRoll) : null;

  const betterOverallPct = Math.round(Math.max(0, Math.min(1, betterOverallProb)) * 1000) / 10;
  const betterBluePct = Math.round(Math.max(0, Math.min(1, betterBlueProb)) * 1000) / 10;
  const any3StarBluePct = Math.round(Math.max(0, Math.min(1, any3StarBlueProb)) * 1000) / 10;
  const wanted3StarBluePct = Math.round(Math.max(0, Math.min(1, wanted3StarBlueProb)) * 1000) / 10;
  const betterPinkPct = Math.round(Math.max(0, Math.min(1, betterPinkProb)) * 1000) / 10;
  const targetPinkHitPct = Math.round(Math.max(0, Math.min(1, targetPinkHitProb)) * 1000) / 10;
  const moreWhitesPct = Math.round(Math.max(0, Math.min(1, moreWhitesProb)) * 1000) / 10;
  const moreWhiteStarsPct = Math.round(Math.max(0, Math.min(1, moreWhiteStarsProb)) * 1000) / 10;
  const expectedWhites = Math.round(whiteProbs.reduce((s, p) => s + p, 0) * 10) / 10;
  const pinkPerAptPct = Math.round((100 / Math.max(1, eligiblePinkKeys.length)) * 10) / 10;
  const expBlueStars = blueStarTotals[0] + 2 * blueStarTotals[1] + 3 * blueStarTotals[2];
  const expPinkStars = starDist[0] + 2 * starDist[1] + 3 * starDist[2];
  const expectedTotalStars =
    Math.round((expBlueStars + expPinkStars + expectedWhiteStars) * 10) / 10;
  const expectedCompositeScore =
    Math.round((expectedBlueScore + expectedPinkScore + expectedWhiteScore) * 10) / 10;
  const blueStarPoolPct: [number, number, number] = [
    Math.round(blueStarTotals[0] * 1000) / 10,
    Math.round(blueStarTotals[1] * 1000) / 10,
    Math.round(blueStarTotals[2] * 1000) / 10
  ];
  const rankStarPoolPct: [number, number, number] = [
    Math.round(starDist[0] * 1000) / 10,
    Math.round(starDist[1] * 1000) / 10,
    Math.round(starDist[2] * 1000) / 10
  ];

  let verdict: SparkRerollOddsResult['verdict'];
  let verdictLabel: string;
  if (betterOverallPct >= 58) {
    verdict = 'reroll';
    verdictLabel = 'Reroll';
  } else if (betterOverallPct >= 38) {
    verdict = 'borderline';
    verdictLabel = 'Borderline';
  } else {
    verdict = 'keep';
    verdictLabel = 'Keep';
  }

  const blueText = current.blue
    ? `${current.blue.stars}★ ${CAREER_STAT_LABELS[(['speed', 'stamina', 'power', 'guts', 'wit'] as const)[current.blue.statIndex ?? 0]!].short}`
    : 'Blue';
  const summary =
    verdict === 'reroll'
      ? `${betterOverallPct.toFixed(1)}% chance to improve on ${blueText} with ${current.whiteCount} whites (avg ${expectedWhites} whites).`
      : verdict === 'keep'
        ? `Only ${betterOverallPct.toFixed(1)}% chance to beat ${blueText} with ${current.whiteCount} whites, keep this roll.`
        : `${betterOverallPct.toFixed(1)}% chance to beat ${blueText} with ${current.whiteCount} whites, close call depending on TP.`;

  function buildDiscreteBuckets(
    dist: Float64Array,
    origVal: number,
    candVal: number | null,
    maxCap: number,
    suffix: string
  ): SparkWhiteCountBucket[] {
    if (dist.length === 0) return [];
    let hi = Math.min(dist.length - 1, Math.max(origVal, candVal ?? 0, 5));
    for (let k = dist.length - 1; k >= 0; k -= 1) {
      if ((dist[k] ?? 0) >= 0.002) {
        hi = Math.max(hi, k);
        break;
      }
    }
    hi = Math.min(dist.length - 1, Math.min(hi, maxCap));
    const buckets: SparkWhiteCountBucket[] = [];
    for (let k = 0; k <= hi; k += 1) {
      let prob = dist[k] ?? 0;
      const isTail = k === hi && hi < dist.length - 1;
      if (isTail) {
        for (let j = k + 1; j < dist.length; j += 1) {
          prob += dist[j] ?? 0;
        }
      }
      let cum = 0;
      for (let j = k; j < dist.length; j += 1) {
        cum += dist[j] ?? 0;
      }
      buckets.push({
        count: k,
        label: isTail ? `${k}${suffix}+` : `${k}${suffix}`,
        pct: Math.round(prob * 1000) / 10,
        cumAtLeastPct: Math.round(Math.min(1, cum) * 1000) / 10,
        isOriginal: isTail ? origVal >= k : origVal === k,
        isCandidate: candVal !== null ? (isTail ? candVal >= k : candVal === k) : false
      });
    }
    return buckets;
  }

  const whiteCountBuckets = buildDiscreteBuckets(
    countDist,
    current.whiteCount,
    candidateRoll ? candidateRoll.whiteCount : null,
    9,
    ''
  );

  const whiteStarBuckets = buildDiscreteBuckets(
    starTotalDist,
    current.whiteStarTotal,
    candidateRoll ? candidateRoll.whiteStarTotal : null,
    12,
    '★'
  );

  const rollQualityBuckets: SparkRollQualityBucket[] = (() => {
    if (sortedScoreEntries.length === 0) return [];
    const binCount = 10;
    let p995Score = maxPossibleScore;
    let running = 0;
    for (const [sc, prob] of sortedScoreEntries) {
      running += prob;
      if (running >= 0.995) {
        p995Score = sc;
        break;
      }
    }
    const lo = Number.isFinite(minPossibleScore) ? minPossibleScore : 0;
    const hi = Math.max(lo + 10, p995Score, currentRarity.score, candidateRarity?.score ?? 0);
    const step = (hi - lo) / binCount;
    const binProbs = new Float64Array(binCount);

    const scoreToBin = (sc: number): number => {
      if (sc <= lo) return 0;
      if (sc >= hi) return binCount - 1;
      return Math.max(0, Math.min(binCount - 1, Math.floor((sc - lo) / step)));
    };

    for (const [sc, prob] of sortedScoreEntries) {
      const idx = scoreToBin(sc);
      binProbs[idx] = binProbs[idx]! + prob;
    }

    const origBin = scoreToBin(currentRarity.score);
    const candBin = candidateRarity ? scoreToBin(candidateRarity.score) : -1;
    const tierLabels = ['D', 'D+', 'C', 'C+', 'B', 'B+', 'A', 'A+', 'S', 'S+'];

    const out: SparkRollQualityBucket[] = [];
    for (let i = 0; i < binCount; i += 1) {
      let cum = 0;
      for (let j = i; j < binCount; j += 1) {
        cum += binProbs[j]!;
      }
      out.push({
        index: i,
        minScore: Math.round(lo + i * step),
        maxScore: Math.round(lo + (i + 1) * step),
        label: tierLabels[i] ?? String(i + 1),
        pct: Math.round(binProbs[i]! * 1000) / 10,
        cumAtLeastPct: Math.round(Math.min(1, cum) * 1000) / 10,
        isOriginal: i === origBin,
        isCandidate: i === candBin,
        beatsOriginal: i > origBin
      });
    }
    return out;
  })();

  const whiteCandidates: SparkWhiteCandidate[] = (() => {
    const rolledByKey = new Map<string, 1 | 2 | 3>();
    const rolledByNormName = new Map<string, 1 | 2 | 3>();
    const rolledByLoopId = new Map<string, 1 | 2 | 3>();
    for (const w of current.whites) {
      const k = whiteCandidateKeyForFactor(w);
      rolledByKey.set(k, Math.max(rolledByKey.get(k) ?? 0, w.stars) as 1 | 2 | 3);
      if (isResolvedCatalogName(w.name)) {
        const nameKey =
          w.whiteKind === 'race' ? canonicalRaceSparkKey(w.name) : normalizeLoopSkillName(w.name);
        rolledByNormName.set(
          nameKey,
          Math.max(rolledByNormName.get(nameKey) ?? 0, w.stars) as 1 | 2 | 3
        );
      }
      if (w.whiteKind === 'skill' && !isPlusSparkName(w.name)) {
        const lm = matchLoopSkillForCandidate({ name: w.name, factorId: w.id });
        if (lm) {
          rolledByLoopId.set(
            lm.skill.id,
            Math.max(rolledByLoopId.get(lm.skill.id) ?? 0, w.stars) as 1 | 2 | 3
          );
        }
      }
    }

    const candByKey = new Map<string, 1 | 2 | 3>();
    const candByNormName = new Map<string, 1 | 2 | 3>();
    const candByLoopId = new Map<string, 1 | 2 | 3>();
    if (candidateRoll) {
      for (const w of candidateRoll.whites) {
        const k = whiteCandidateKeyForFactor(w);
        candByKey.set(k, Math.max(candByKey.get(k) ?? 0, w.stars) as 1 | 2 | 3);
        if (isResolvedCatalogName(w.name)) {
          const nameKey =
            w.whiteKind === 'race' ? canonicalRaceSparkKey(w.name) : normalizeLoopSkillName(w.name);
          candByNormName.set(
            nameKey,
            Math.max(candByNormName.get(nameKey) ?? 0, w.stars) as 1 | 2 | 3
          );
        }
        if (w.whiteKind === 'skill' && !isPlusSparkName(w.name)) {
          const lm = matchLoopSkillForCandidate({ name: w.name, factorId: w.id });
          if (lm) {
            candByLoopId.set(
              lm.skill.id,
              Math.max(candByLoopId.get(lm.skill.id) ?? 0, w.stars) as 1 | 2 | 3
            );
          }
        }
      }
    }

    const byKey = new Map<string, SparkWhiteCandidate>();
    const nonPlusScenWhite =
      current.whites.find((w) => whiteCandidateKeyForFactor(w) === 'scenario') ??
      candidateRoll?.whites.find((w) => whiteCandidateKeyForFactor(w) === 'scenario');
    byKey.set('scenario', {
      key: 'scenario',
      kind: 'scenario',
      id: factors.scenario_id,
      name: nonPlusScenWhite?.name ?? scenarioSparkLabel(factors.scenario_id),
      icon:
        nonPlusScenWhite?.icon ??
        scenarioIconForSpark(0, nonPlusScenWhite?.name ?? scenarioSparkLabel(factors.scenario_id)),
      procPct: 20,
      rolledStars: rolledByKey.get('scenario') ?? 0,
      candidateStars: candByKey.get('scenario') ?? 0
    });

    const annotateSkillCandidate = (
      baseCandidate: SparkWhiteCandidate,
      match: ResolvedLoopSkillMatch | null,
      isGold: boolean,
      goldSourceName: string | undefined,
      isPlus: boolean
    ): SparkWhiteCandidate => {
      if (!match) {
        return {
          ...baseCandidate,
          ...(isGold ? { isGoldSource: true } : {}),
          ...(isGold && goldSourceName && goldSourceName !== baseCandidate.name
            ? { goldAliasOf: goldSourceName }
            : {}),
          ...(isPlus ? { isPlusVariant: true } : {})
        };
      }
      const tier = loopActive
        ? match.skill.styles.includes(loopRole)
          ? isCoreSkillForStyle(match.skill, loopRole)
            ? 'core'
            : match.skill.priority
          : undefined
        : match.skill.priority;
      return {
        ...baseCandidate,
        loopSkillId: match.skill.id,
        ...(tier ? { loopTier: tier } : {}),
        isGeneric: match.skill.isGeneric,
        ...(match.skill.comboGroup ? { comboGroup: match.skill.comboGroup } : {}),
        ...(isGold ? { isGoldSource: true } : {}),
        ...(isGold && goldSourceName && goldSourceName !== baseCandidate.name
          ? { goldAliasOf: goldSourceName }
          : {}),
        ...(isPlus ? { isPlusVariant: true } : {})
      };
    };

    for (const { id, sk, key, isGold, procPct } of skillPool) {
      const base = Math.floor(id / 10);
      const factorFallback =
        params.factorsCatalog?.get(base * 100 + 2)?.name ??
        params.factorsCatalog?.get(base * 100 + 1)?.name;
      const rawRolledWhiteName =
        current.whites.find((w) => whiteCandidateKeyForFactor(w) === key)?.name ??
        candidateRoll?.whites.find((w) => whiteCandidateKeyForFactor(w) === key)?.name;
      const rolledWhiteName = isResolvedCatalogName(rawRolledWhiteName)
        ? rawRolledWhiteName
        : undefined;
      const baseWhiteFromCatalog =
        isGold && params.skillsCatalog
          ? (() => {
              const candidate = findWhiteSkillForBase(base, params.skillsCatalog);
              return isWhiteCatalogSkill(candidate) ? candidate.name : undefined;
            })()
          : undefined;
      const usableRolledWhiteName =
        rolledWhiteName && (!isGold || !baseWhiteFromCatalog || rolledWhiteName !== sk?.name)
          ? rolledWhiteName
          : undefined;
      const preName = factorFallback ?? usableRolledWhiteName ?? baseWhiteFromCatalog ?? sk?.name;
      const match = matchLoopSkillForCandidate({
        name: preName,
        factorId: factorFallback || usableRolledWhiteName ? undefined : base * 10,
        skillId: preName ? undefined : id
      });
      const name =
        factorFallback ??
        usableRolledWhiteName ??
        (isGold && match ? match.skill.name : undefined) ??
        baseWhiteFromCatalog ??
        sk?.name ??
        `Skill ${id}`;
      const isPlus = isPlusSparkName(name);
      const rolledStars =
        rolledByKey.get(key) ??
        (match && !isPlus ? rolledByLoopId.get(match.skill.id) : undefined) ??
        0;
      const candidateStars =
        candByKey.get(key) ??
        (match && !isPlus ? candByLoopId.get(match.skill.id) : undefined) ??
        0;
      const icon =
        skillIcon(sk?.icon) ??
        skillIcon(params.skillsCatalog?.get(base * 10 + 2)?.icon) ??
        skillIcon(params.skillsCatalog?.get(base * 10 + 1)?.icon);
      const existing = byKey.get(key);
      if (!existing || procPct > existing.procPct) {
        byKey.set(
          key,
          annotateSkillCandidate(
            {
              key,
              kind: 'skill',
              id,
              name,
              icon,
              procPct,
              rolledStars,
              candidateStars
            },
            match,
            isGold || Boolean(match?.matchedViaGold),
            sk?.name,
            isPlus
          )
        );
      }
    }

    const matchedRaceNames = new Set<string>();
    for (const raceEntry of safeG1Entries) {
      const key = `race:${raceEntry.groupIdOrSaddleId}`;
      const resolvedName = resolveRaceCandidateName({
        groupIdOrSaddleId: raceEntry.groupIdOrSaddleId,
        sampleSaddleId: raceEntry.sampleSaddleId,
        factorsCatalog: params.factorsCatalog,
        racePrograms: params.racePrograms,
        g1SaddleGroups: params.g1SaddleGroups
      });
      const name = resolvedName ?? `G1 Race #${raceEntry.groupIdOrSaddleId}`;
      const normName = resolvedName ? canonicalRaceSparkKey(resolvedName) : '';
      if (normName) matchedRaceNames.add(normName);
      byKey.set(key, {
        key,
        kind: 'race',
        id: raceEntry.groupIdOrSaddleId,
        name,
        procPct: 20,
        rolledStars: rolledByKey.get(key) ?? (normName ? (rolledByNormName.get(normName) ?? 0) : 0),
        candidateStars: candByKey.get(key) ?? (normName ? (candByNormName.get(normName) ?? 0) : 0)
      });
    }

    for (const w of [...current.whites, ...(candidateRoll?.whites ?? [])]) {
      const key = whiteCandidateKeyForFactor(w);
      if (byKey.has(key)) continue;
      if (w.whiteKind === 'race') {
        const normName = canonicalRaceSparkKey(w.name);
        if (matchedRaceNames.has(normName)) continue;
        byKey.set(key, {
          key,
          kind: 'race',
          id: w.id,
          name: w.name,
          procPct: 20,
          rolledStars: rolledByKey.get(key) ?? 0,
          candidateStars: candByKey.get(key) ?? 0
        });
        continue;
      }
      if (w.whiteKind === 'scenario') {
        const isPlus = isPlusSparkName(w.name);
        const scenMatch = matchLoopSkillForCandidate({ name: w.name, factorId: w.id });
        if (scenMatch) {
          byKey.set(
            key,
            annotateSkillCandidate(
              {
                key,
                kind: 'skill',
                id: w.id,
                name: w.name,
                procPct: 20,
                rolledStars: rolledByKey.get(key) ?? 0,
                candidateStars: candByKey.get(key) ?? 0
              },
              scenMatch,
              false,
              undefined,
              isPlus
            )
          );
        } else {
          byKey.set(key, {
            key,
            kind: 'scenario',
            id: w.id,
            name: w.name,
            procPct: 20,
            rolledStars: rolledByKey.get(key) ?? 0,
            candidateStars: candByKey.get(key) ?? 0,
            ...(isPlus ? { isPlusVariant: true } : {})
          });
        }
        continue;
      }
      const isPlus = isPlusSparkName(w.name);
      const match = matchLoopSkillForCandidate({ name: w.name, factorId: w.id });
      byKey.set(
        key,
        annotateSkillCandidate(
          {
            key,
            kind: 'skill',
            id: w.id,
            name: w.name,
            procPct: generationChancePct('white', lineage.counts.get(key) ?? 0),
            rolledStars: rolledByKey.get(key) ?? 0,
            candidateStars: candByKey.get(key) ?? 0
          },
          match,
          false,
          undefined,
          isPlus
        )
      );
    }

    return [...byKey.values()].sort(
      (a, b) =>
        b.procPct - a.procPct ||
        Math.max(b.rolledStars, b.candidateStars) - Math.max(a.rolledStars, a.candidateStars) ||
        a.name.localeCompare(b.name)
    );
  })();

  const rerollsUsed = Math.max(candidateRoll ? 1 : 0, Math.trunc(factors.reroll_count));
  // The game assigns trained_chara_id when the player confirms the sparks, and sends no reroll limit.
  const isConfirmed =
    factors.stage === 'finish' && factors.trained_chara_id > 0 && factors.max_reroll_count === null;
  const unknownRerollLimit = isConfirmed ? 0 : 1;
  const maxRerolls = Math.max(
    rerollsUsed,
    Math.trunc(factors.max_reroll_count ?? unknownRerollLimit)
  );
  const rerollsRemaining = Math.max(0, maxRerolls - rerollsUsed);

  const preset = getSparkLoopPreset(loopRole);
  const coreSkillIds = preset.coreSkillIds;
  const countCoreHitsForRoll = (roll: DecodedSparkRoll | null): Set<string> => {
    const hitIds = new Set<string>();
    if (!roll || !loopActive || coreSkillIds.length === 0) return hitIds;
    const coreSet = new Set(coreSkillIds);
    for (const w of roll.whites) {
      if (isPlusSparkName(w.name)) continue;
      const m = matchLoopSkillForCandidate({ name: w.name, factorId: w.id });
      if (m && coreSet.has(m.skill.id)) {
        hitIds.add(m.skill.id);
      }
    }
    return hitIds;
  };
  const currentCoreHitsSet = countCoreHitsForRoll(current);
  const candidateCoreHitsSet = countCoreHitsForRoll(candidateRoll);
  const coreHitCount = currentCoreHitsSet.size;
  const candidateCoreHitCount = candidateCoreHitsSet.size;
  const coreTotalCount = loopActive ? coreSkillIds.length : 0;

  const wantedWhiteSet = targets.wantedWhiteKeys ?? new Set<string>();
  const selectedCandidates = whiteCandidates.filter((candidate) =>
    whiteCandidateMatchesTargetKey(candidate, wantedWhiteSet, whiteKeyAliases)
  );
  const selectedWhiteCount = selectedCandidates.length;
  const isGoodTarget = (candidate: SparkWhiteCandidate) =>
    whiteCandidateMatchesTargetKey(candidate, targets.goodWhiteKeys, whiteKeyAliases);
  const goodTargets = selectedCandidates.filter(isGoodTarget);
  const coreTargets = selectedCandidates.filter((candidate) => !isGoodTarget(candidate));

  function countTargetHits(stars: 'rolledStars' | 'candidateStars'): SparkTargetHits {
    return {
      core: coreTargets.filter((candidate) => candidate[stars] > 0).length,
      good: goodTargets.filter((candidate) => candidate[stars] > 0).length
    };
  }

  const currentTargetHits = countTargetHits('rolledStars');
  const candidateTargetHits = countTargetHits('candidateStars');
  const currentWhiteHits = currentTargetHits.core + currentTargetHits.good;
  const candidateWhiteHits = candidateTargetHits.core + candidateTargetHits.good;
  const hitDifference = compareTargetHits(candidateTargetHits, currentTargetHits);

  function chooseBestRoll(): 'original' | 'candidate' {
    if (!candidateRarity) return 'original';
    if (params.preferTargetCount && hitDifference !== 0) {
      return hitDifference > 0 ? 'candidate' : 'original';
    }

    const difference = candidateRarity.score - currentRarity.score;
    if (Math.abs(difference) >= 0.05) return difference > 0 ? 'candidate' : 'original';

    return hitDifference > 0 || candidateCoreHitCount > coreHitCount ? 'candidate' : 'original';
  }

  const bestRollSource = chooseBestRoll();
  const bestRollScore =
    bestRollSource === 'candidate' && candidateRarity ? candidateRarity.score : currentRarity.score;

  const activeRoll = bestRollSource === 'candidate' && candidateRoll ? candidateRoll : current;
  const activeCoreHitsSet =
    bestRollSource === 'candidate' ? candidateCoreHitsSet : currentCoreHitsSet;
  const matchedCoreNames = coreSkillIds
    .filter((sid) => activeCoreHitsSet.has(sid))
    .map((sid) => LOOP_SKILLS_BY_ID.get(sid)?.name ?? sid);
  const missedCoreNames = coreSkillIds
    .filter((sid) => !activeCoreHitsSet.has(sid))
    .map((sid) => LOOP_SKILLS_BY_ID.get(sid)?.name ?? sid);

  let bestBetterOneRollProb = 0;
  for (const [sc, prob] of sortedScoreEntries) {
    if (sc > bestRollScore + 1e-6) bestBetterOneRollProb += prob;
  }
  bestBetterOneRollProb = Math.max(0, Math.min(1, bestBetterOneRollProb));

  const activeWhiteTargetHits =
    bestRollSource === 'candidate' ? candidateWhiteHits : currentWhiteHits;

  const neededProbs = selectedCandidates.map((c) => Math.max(0, Math.min(1, c.procPct / 100)));
  const neededCountDist =
    neededProbs.length > 0 ? whiteCountDistribution(neededProbs) : new Float64Array(0);
  const expectedNeededHits = Math.round(neededProbs.reduce((sum, p) => sum + p, 0) * 10) / 10;

  const bestTargetHits = bestRollSource === 'candidate' ? candidateTargetHits : currentTargetHits;
  const coreHitDist = hitCountDistribution(coreTargets);
  const goodHitDist = hitCountDistribution(goodTargets);
  const moreCoreProb = chanceOfMoreHits(coreHitDist, bestTargetHits.core);
  const sameCoreProb = coreHitDist[bestTargetHits.core] ?? 0;
  const moreGoodProb = chanceOfMoreHits(goodHitDist, bestTargetHits.good);
  const betterTargetsOneRollProb = Math.max(
    0,
    Math.min(1, moreCoreProb + sameCoreProb * moreGoodProb)
  );
  const betterTargetsOneRollPct = targetPercentage(betterTargetsOneRollProb);
  const betterTargetsRemainingPct =
    rerollsRemaining > 0
      ? targetPercentage(-Math.expm1(rerollsRemaining * Math.log1p(-betterTargetsOneRollProb)))
      : 0;
  const neededTargetBuckets: SparkWhiteCountBucket[] = (() => {
    if (selectedCandidates.length === 0 || neededCountDist.length === 0) return [];
    const maxCap = Math.min(9, selectedCandidates.length);
    let hi = maxCap;
    if (selectedCandidates.length > 6) {
      hi = Math.min(maxCap, Math.max(currentWhiteHits, candidateWhiteHits, 5));
      for (let k = neededCountDist.length - 1; k >= 0; k -= 1) {
        if ((neededCountDist[k] ?? 0) >= 0.002) {
          hi = Math.min(maxCap, Math.max(hi, k));
          break;
        }
      }
    }
    const buckets: SparkWhiteCountBucket[] = [];
    for (let k = 0; k <= hi; k += 1) {
      let prob = neededCountDist[k] ?? 0;
      const isTail = k === hi && hi < neededCountDist.length - 1;
      if (isTail) {
        for (let j = k + 1; j < neededCountDist.length; j += 1) {
          prob += neededCountDist[j] ?? 0;
        }
      }
      let cum = 0;
      for (let j = k; j < neededCountDist.length; j += 1) {
        cum += neededCountDist[j] ?? 0;
      }
      buckets.push({
        count: k,
        label: isTail ? `${k}+` : `${k}`,
        pct: targetPercentage(prob),
        cumAtLeastPct: targetPercentage(Math.min(1, cum)),
        isOriginal: isTail ? currentWhiteHits >= k : currentWhiteHits === k,
        isCandidate: candidateRoll
          ? isTail
            ? candidateWhiteHits >= k
            : candidateWhiteHits === k
          : false
      });
    }
    return buckets;
  })();

  let allWhitesProb = 1;
  let noneWhitesProb = 1;
  for (const c of selectedCandidates) {
    const p = Math.max(0, Math.min(1, c.procPct / 100));
    allWhitesProb *= p;
    noneWhitesProb *= 1 - p;
  }
  const anyWhiteProb = selectedWhiteCount > 0 ? 1 - noneWhitesProb : 1;
  const blueTargetProb =
    targets.wantedBlueStats.size > 0 ? Math.min(1, targets.wantedBlueStats.size * 0.2) : 1;
  const pinkTargetProb = targets.wantedPinkKeys.size > 0 ? targetPinkHitProb : 1;
  const hasAnyTarget =
    targets.wantedBlueStats.size > 0 || targets.wantedPinkKeys.size > 0 || selectedWhiteCount > 0;
  const fullTargetProb = hasAnyTarget
    ? Math.max(0, Math.min(1, blueTargetProb * pinkTargetProb * allWhitesProb))
    : any3StarBlueProb;
  const remainingTargetProb =
    rerollsRemaining > 0 ? 1 - Math.pow(1 - fullTargetProb, rerollsRemaining) : fullTargetProb;

  const loopTargets: SparkLoopTargetStats = {
    selectedWhiteCount,
    hasAnyTarget,
    currentWhiteHits,
    candidateWhiteHits,
    currentTargetHits,
    candidateTargetHits,
    allWhitesOneRollPct: selectedWhiteCount > 0 ? Math.round(allWhitesProb * 1000) / 10 : 100,
    anyWhiteOneRollPct: selectedWhiteCount > 0 ? Math.round(anyWhiteProb * 1000) / 10 : 100,
    blueTargetOneRollPct: Math.round(blueTargetProb * 1000) / 10,
    pinkTargetOneRollPct: Math.round(pinkTargetProb * 1000) / 10,
    fullTargetOneRollPct: Math.round(fullTargetProb * 1000) / 10,
    fullTargetRemainingPct: Math.round(remainingTargetProb * 1000) / 10,
    expectedRollsToHit:
      hasAnyTarget && fullTargetProb > 0 ? Math.max(1, Math.round(1 / fullTargetProb)) : null,
    coreHitCount,
    coreTotalCount,
    candidateCoreHitCount,
    matchedCoreNames,
    missedCoreNames
  };

  const maxStep = Math.max(3, maxRerolls);
  const dpValues: number[] = [0];
  for (let k = 1; k <= maxStep; k += 1) {
    const prev = dpValues[k - 1]!;
    let ev = 0;
    for (const [sc, prob] of sortedScoreEntries) {
      ev += prob * Math.max(sc, prev);
    }
    dpValues.push(ev);
  }

  function topPctAtScore(threshold: number): number {
    let mass = 0;
    for (const [sc, prob] of sortedScoreEntries) {
      if (sc >= threshold - 1e-6) mass += prob;
    }
    return Math.round(Math.max(0.1, Math.min(100, mass * 100)) * 10) / 10;
  }

  const effective3BlueProb =
    targets.wantedBlueStats.size > 0 ? wanted3StarBlueProb : any3StarBlueProb;
  const stepCounts = maxRerolls > 3 ? [1, 2, 3, maxRerolls] : [1, 2, 3];
  const rerollSteps: SparkRerollStepOdds[] = stepCounts.map((rolls) => {
    const stoppingScore = Math.round((dpValues[rolls] ?? 0) * 10) / 10;
    return {
      rolls,
      beatBestPct: Math.round((1 - Math.pow(1 - bestBetterOneRollProb, rolls)) * 1000) / 10,
      any3StarBluePct: Math.round((1 - Math.pow(1 - effective3BlueProb, rolls)) * 1000) / 10,
      targetHitPct: Math.round((1 - Math.pow(1 - fullTargetProb, rolls)) * 1000) / 10,
      rarePlusPct: Math.round((1 - Math.pow(1 - rareRollMass, rolls)) * 1000) / 10,
      stoppingTopPct: topPctAtScore(stoppingScore),
      stoppingScore
    };
  });

  const bestBetterOneRollPct = Math.round(bestBetterOneRollProb * 1000) / 10;
  const bestBetterRemainingPct =
    rerollsRemaining > 0
      ? Math.round((1 - Math.pow(1 - bestBetterOneRollProb, rerollsRemaining)) * 1000) / 10
      : 0;
  const stoppingThresholdScore =
    rerollsRemaining > 0 ? (dpValues[rerollsRemaining] ?? 0) : Number.POSITIVE_INFINITY;
  const shouldContinueRerolling =
    rerollsRemaining > 0 && bestRollScore < stoppingThresholdScore - 1e-6;
  const stoppingTopPct = rerollsRemaining > 0 ? topPctAtScore(stoppingThresholdScore) : 0;

  const plusWarnings: string[] = [];
  const seenWarnings = new Set<string>();
  for (const w of [...current.whites, ...(candidateRoll?.whites ?? [])]) {
    if (!isPlusSparkName(w.name)) continue;
    const clean = stripPlusSuffix(w.name);
    let warning: string;
    if (clean.includes('ignited spirit')) {
      warning = `${w.name} gives no non-plus generation boost outside Unity Cup`;
    } else if (clean.includes('racing spirit')) {
      warning = `${w.name} gives no non-plus generation boost outside URA Finale`;
    } else {
      warning = `${w.name} is a plus variant and does not boost non-plus sparks outside its scenario`;
    }
    if (!seenWarnings.has(warning)) {
      seenWarnings.add(warning);
      plusWarnings.push(warning);
    }
  }

  let loopMatchedWhiteHits = 0;
  for (const w of activeRoll.whites) {
    const m = matchLoopSkillForCandidate({ name: w.name, factorId: w.id });
    const isLoopHit = Boolean(
      m && !isPlusSparkName(w.name) && (!loopActive || m.skill.styles.includes(loopRole))
    );
    if (isLoopHit || whiteCandidateMatchesTargetKey(w, wantedWhiteSet, whiteKeyAliases)) {
      loopMatchedWhiteHits += 1;
    }
  }
  const hasUpgradableBlue = Boolean(activeRoll.blue && activeRoll.blue.stars < 3);
  const hasUpgradablePink = Boolean(activeRoll.pink && activeRoll.pink.stars < 3);
  const tachyonNote =
    (loopMatchedWhiteHits >= 2 || activeRoll.whiteStarTotal >= 5) &&
    (hasUpgradableBlue || hasUpgradablePink)
      ? `Agnes Tachyon Research Report candidate: strong Whites with ${
          hasUpgradableBlue && hasUpgradablePink
            ? `${activeRoll.blue!.stars}★ Blue and ${activeRoll.pink!.stars}★ Pink`
            : hasUpgradableBlue
              ? `${activeRoll.blue!.stars}★ Blue`
              : `${activeRoll.pink!.stars}★ Pink`
        } upgradeable to 3★`
      : null;

  const activeRarity =
    bestRollSource === 'candidate' && candidateRarity ? candidateRarity : currentRarity;

  const decisionHeadline = (() => {
    if (candidateRoll && candidateRarity) {
      const scoreDiff = candidateRarity.score - currentRarity.score;
      const cmpWinner: 'original' | 'reroll' | 'tie' =
        Math.abs(scoreDiff) < 0.05 ? 'tie' : scoreDiff > 0 ? 'reroll' : 'original';
      const keptLabel = rerollsUsed > 1 ? 'Keep Previous' : 'Keep Original';
      if (cmpWinner === 'reroll') {
        if (rerollsRemaining > 0 && shouldContinueRerolling) {
          return 'Pick Reroll, then reroll again for stronger targets';
        }
        if (rerollsRemaining > 0) return 'Pick Reroll and stop here';
        return 'Pick Reroll as your final roll';
      }
      if (cmpWinner === 'original') {
        if (rerollsRemaining > 0 && shouldContinueRerolling) {
          return `${keptLabel}, then reroll again`;
        }
        if (rerollsRemaining > 0) return `${keptLabel} and stop here`;
        return `${keptLabel} as your final roll`;
      }
      return rerollsRemaining > 0 && shouldContinueRerolling
        ? 'Even roll, reroll again for higher upside'
        : 'Even roll, pick preferred Pink or Whites';
    }
    if (verdict === 'keep') {
      return shouldContinueRerolling
        ? 'Solid roll, stop or gamble remaining rerolls'
        : 'Keep this roll';
    }
    if (verdict === 'borderline') {
      return rerollsRemaining > 0
        ? `Borderline roll with ${rerollsRemaining} ${rerollsRemaining === 1 ? 'reroll' : 'rerolls'} left`
        : 'Borderline roll';
    }
    return loopActive && coreTotalCount > 0 && coreHitCount < coreTotalCount
      ? `Reroll to hit missing ${preset.shortLabel} whites`
      : 'Reroll for better sparks';
  })();

  const decisionReasons: string[] = [];
  if (loopActive && coreTotalCount > 0) {
    if (matchedCoreNames.length > 0) {
      decisionReasons.push(
        `Matched ${matchedCoreNames.length}/${coreTotalCount} ${skillTier.core} whites (${matchedCoreNames.join(', ')})`
      );
    } else {
      decisionReasons.push(
        `Missed all ${coreTotalCount} ${skillTier.core} whites (${missedCoreNames.slice(0, 3).join(', ')})`
      );
    }
  } else if (selectedWhiteCount > 0) {
    decisionReasons.push(
      `Matched ${activeWhiteTargetHits}/${selectedWhiteCount} target whites (${activeRoll.whiteStarTotal}★ total)`
    );
  } else {
    decisionReasons.push(
      `${activeRoll.whiteCount} whites (${activeRoll.whiteStarTotal}★ total) vs ${expectedWhites} avg`
    );
  }

  if (loopActive && activeRoll.pink?.aptitudeKey === 'dirt') {
    decisionReasons.push(
      `${activeRoll.pink.stars}★ Dirt Pink unlocks A Dirt rotations and boosts affinity`
    );
  } else if (targets.wantedPinkKeys.size > 0) {
    const pinkMatched = Boolean(
      activeRoll.pink?.aptitudeKey && targets.wantedPinkKeys.has(activeRoll.pink.aptitudeKey)
    );
    decisionReasons.push(
      `Pink: ${activeRoll.pink ? `${activeRoll.pink.stars}★ ${activeRoll.pink.name}` : 'None'} (${
        pinkMatched ? 'matches target' : `${targetPinkHitPct.toFixed(0)}% hit rate`
      })`
    );
  } else if (activeRoll.pink) {
    decisionReasons.push(`Pink: ${activeRoll.pink.stars}★ ${activeRoll.pink.name}`);
  }

  if (rerollsRemaining > 0) {
    decisionReasons.push(
      `${bestBetterOneRollPct.toFixed(1)}% per roll to beat ${activeRarity.rarityLabel} (stop threshold Top ${stoppingTopPct}%)`
    );
  } else {
    decisionReasons.push(
      `Final roll: ${activeRoll.blue ? `${activeRoll.blue.stars}★ ${activeRoll.blue.name}` : 'No Blue'}, ${activeRarity.rarityLabel}`
    );
  }

  return {
    current,
    eligiblePinkKeys,
    pinkPerAptPct,
    betterOverallPct,
    betterBluePct,
    any3StarBluePct,
    wanted3StarBluePct,
    betterPinkPct,
    targetPinkHitPct,
    moreWhitesPct,
    moreWhiteStarsPct,
    expectedWhites,
    expectedWhiteStars,
    expectedTotalStars,
    rareRollPct,
    blueStarPoolPct,
    rankStarPoolPct,
    blueStatTiers,
    whiteCandidateCount: whiteProbs.length,
    whiteCountBuckets,
    whiteStarBuckets,
    neededTargetBuckets,
    lineage,
    expectedNeededHits,
    betterTargetsOneRollPct,
    betterTargetsRemainingPct,
    rollQualityBuckets,
    currentRarity,
    candidateRarity,
    verdict,
    verdictLabel,
    summary,
    currentCompositeScore: Math.round(currentCompositeScore * 10) / 10,
    expectedCompositeScore,
    rerollsUsed,
    maxRerolls,
    rerollsRemaining,
    bestRollSource,
    bestBetterOneRollPct,
    bestBetterRemainingPct,
    shouldContinueRerolling,
    stoppingTopPct,
    rerollSteps,
    whiteCandidates,
    loopTargets,
    loopRole,
    decisionHeadline,
    decisionReasons,
    plusWarnings,
    tachyonNote,
    raceCandidateCount,
    whiteKeyAliases
  };
}

export function formatSparkPct(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '0%';
  if (val < 0.01) return '<0.01%';
  if (val < 0.1) return `${val.toFixed(2)}%`;

  return val >= 10 ? `${Math.round(val)}%` : `${val.toFixed(1)}%`;
}

export function formatSparkOneInN(topPct: number): string {
  if (!Number.isFinite(topPct) || topPct <= 0) return '1 in 10k+';
  if (topPct > 50) return '';
  const n = Math.max(1, Math.round(100 / topPct));
  if (n >= 1000) return `1 in ${(n / 1000).toFixed(1)}k`;
  return `1 in ${n}`;
}

export function formatSparkRarityOdds(topPct: number, bottomPct: number): string {
  if (topPct < 50) {
    return formatSparkOneInN(topPct);
  }
  if (bottomPct < 50) {
    const bottom = Math.max(1, Math.round(bottomPct));
    return `Bottom ${bottom}%`;
  }
  return `Top ${Math.round(topPct)}%`;
}

export function formatSparkRaritySummary(topPct: number, bottomPct: number): string {
  if (topPct <= 0) {
    return 'Top <0.1% (1 in 10k+)';
  }
  if (topPct < 50) {
    return `Top ${formatSparkPct(topPct)} (${formatSparkOneInN(topPct)})`;
  }
  return formatSparkRarityOdds(topPct, bottomPct);
}

export function pickSparkDistributionMilestones(
  buckets: readonly SparkWhiteCountBucket[],
  suffix: string
): Array<{ label: string; pctText: string; subText: string }> {
  const nonZero = buckets.filter((b) => b.count >= 1);
  if (nonZero.length === 0) return [];
  const selected =
    nonZero.length <= 4
      ? nonZero
      : [0, 1, 2, 3].map((i) => nonZero[Math.round((i * (nonZero.length - 1)) / 3)]!);
  return selected.map((b) => ({
    label: `${b.count}${suffix}+`,
    pctText: formatSparkPct(b.cumAtLeastPct),
    subText: b.cumAtLeastPct < 50 ? formatSparkOneInN(b.cumAtLeastPct) : ''
  }));
}

export function compareFactorRolls(params: {
  originalIds: readonly number[];
  rerollIds: readonly number[];
  targets: SparkRerollTargets;
  factorsCatalog?: ReadonlyMap<number, MasterFactorEntry>;
  skillsCatalog?: ReadonlyMap<number, SkillData>;
  g1SaddleGroups?: ReadonlyMap<number, number>;
  racePrograms?: ReadonlyMap<number, RaceProgramEntry>;
}): SparkRollComparison {
  const original = decodeFactorRoll(
    params.originalIds,
    params.factorsCatalog,
    params.skillsCatalog
  );
  const reroll = decodeFactorRoll(params.rerollIds, params.factorsCatalog, params.skillsCatalog);
  const whiteKeyAliases = buildRaceWhiteKeyAliases({
    factorsCatalog: params.factorsCatalog,
    racePrograms: params.racePrograms,
    extraWhites: [...original.whites, ...reroll.whites],
    wantedWhiteKeys: params.targets.wantedWhiteKeys,
    g1SaddleGroups: params.g1SaddleGroups
  });
  const originalScore = scoreDecodedSparkRoll(original, params.targets, { whiteKeyAliases });
  const rerollScore = scoreDecodedSparkRoll(reroll, params.targets, { whiteKeyAliases });

  const diff = rerollScore - originalScore;
  const winner: SparkRollComparison['winner'] =
    Math.abs(diff) < 0.05 ? 'tie' : diff > 0 ? 'reroll' : 'original';

  const blueDeltaStars = (reroll.blue?.stars ?? 0) - (original.blue?.stars ?? 0);
  const pinkDeltaStars = (reroll.pink?.stars ?? 0) - (original.pink?.stars ?? 0);
  const whiteDeltaCount = reroll.whiteCount - original.whiteCount;
  const whiteDeltaStars = reroll.whiteStarTotal - original.whiteStarTotal;

  const formatSigned = (value: number): string => (value > 0 ? `+${value}` : `${value}`);
  const rerollDeltas: string[] = [];
  if (blueDeltaStars !== 0) rerollDeltas.push(`${formatSigned(blueDeltaStars)}★ Blue`);
  if (pinkDeltaStars !== 0) rerollDeltas.push(`${formatSigned(pinkDeltaStars)}★ Pink`);
  if (whiteDeltaCount !== 0) {
    const noun = Math.abs(whiteDeltaCount) === 1 ? 'White' : 'Whites';
    rerollDeltas.push(`${formatSigned(whiteDeltaCount)} ${noun}`);
  } else if (whiteDeltaStars !== 0) {
    rerollDeltas.push(`${formatSigned(whiteDeltaStars)}★ Whites`);
  }

  const originalDeltas: string[] = [];
  if (blueDeltaStars !== 0) originalDeltas.push(`${formatSigned(-blueDeltaStars)}★ Blue`);
  if (pinkDeltaStars !== 0) originalDeltas.push(`${formatSigned(-pinkDeltaStars)}★ Pink`);
  if (whiteDeltaCount !== 0) {
    const noun = Math.abs(whiteDeltaCount) === 1 ? 'White' : 'Whites';
    originalDeltas.push(`${formatSigned(-whiteDeltaCount)} ${noun}`);
  } else if (whiteDeltaStars !== 0) {
    originalDeltas.push(`${formatSigned(-whiteDeltaStars)}★ Whites`);
  }

  const summary =
    winner === 'reroll'
      ? `Pick Reroll: ${rerollDeltas.length > 0 ? rerollDeltas.join(', ') : 'better target fit'}`
      : winner === 'original'
        ? `Keep Original: ${originalDeltas.length > 0 ? originalDeltas.join(', ') : 'better target fit'}`
        : 'Original and Reroll are roughly even, pick preferred Pink or Whites';

  return {
    original,
    reroll,
    originalScore,
    rerollScore,
    winner,
    blueDeltaStars,
    pinkDeltaStars,
    whiteDeltaCount,
    whiteDeltaStars,
    summary
  };
}

export interface InspirationAptitudeUpgrade {
  category: 'ground' | 'distance' | 'style';
  label: string;
  fromGrade: AptitudeGradeValue;
  toGrade: AptitudeGradeValue;
  isS: boolean;
}

export interface InspirationHintGain {
  skillId: number;
  name: string;
  icon?: string;
  rarity: 'normal' | 'gold' | 'evolved' | 'special' | 'unique-inherited' | 'unique-main';
  beforeLevel: number;
  afterLevel: number;
  spSaved: number;
  isNew: boolean;
}

export type InspirationVerdict = 'high' | 'solid' | 'average' | 'low';

export interface InspirationRollEvaluation {
  turn: number;
  phaseLabel: 'Classic Inspiration' | 'Senior Inspiration';
  hasStatDiff: boolean;
  statGains: [number, number, number, number, number];
  totalStatGain: number;
  aptitudeUpgrades: InspirationAptitudeUpgrade[];
  hintGains: InspirationHintGain[];
  totalSpSaved: number;
  proccedSparks: DecodedSparkFactor[];
  blueProcCount: number;
  pinkProcCount: number;
  greenProcCount: number;
  whiteProcCount: number;
  qualityScore: number;
  verdict: InspirationVerdict;
  verdictLabel: 'High Roll' | 'Solid Roll' | 'Average Roll' | 'Low Roll';
  summaryLine: string;
}

function resolveInspirationTipSkillId(
  tip: LiveSkillTipPayload,
  skillsCatalog: ReadonlyMap<number, SkillData> | undefined,
  learnedSet: ReadonlySet<number>,
  skillsByGroup: ReadonlyMap<string, number[]> | undefined
): number {
  if (skillsByGroup && tip.rarity > 0) {
    const bucket = skillsByGroup.get(`${tip.group_id}:${tip.rarity}`);
    if (bucket && bucket.length > 0) {
      const unlearned = bucket.find((id) => !learnedSet.has(id));
      return unlearned ?? bucket[bucket.length - 1]!;
    }
  }
  const base = tip.group_id * 10;
  if (tip.group_id >= 90000) return base + 1;
  if (!skillsCatalog || skillsCatalog.size === 0) return base + 1;
  const first = skillsCatalog.get(base + 1);
  const second = skillsCatalog.get(base + 2);
  if (tip.rarity === 2) {
    if (first?.rarity === 2) return base + 1;
    if (second?.rarity === 2) return base + 2;
    return base + 1;
  }
  if (tip.rarity === 1) {
    if (first?.rarity === 1 && second?.rarity === 1) {
      return learnedSet.has(base + 2) ? base + 1 : base + 2;
    }
    if (second?.rarity === 1) return base + 2;
    if (first?.rarity === 1) return base + 1;
    return first?.rarity === 2 ? base + 2 : base + 1;
  }
  if (first) return base + 1;
  if (second) return base + 2;
  return base + 1;
}

function compareAptitudeArrays(
  beforeApt: LiveAptitudesPayload | null,
  afterApt: LiveAptitudesPayload | null
): InspirationAptitudeUpgrade[] {
  if (!beforeApt || !afterApt) return [];
  const upgrades: InspirationAptitudeUpgrade[] = [];
  const groundLabels = ['Turf', 'Dirt'] as const;
  const distLabels = ['Sprint', 'Mile', 'Medium', 'Long'] as const;
  const styleLabels = ['Front', 'Pace', 'Late', 'End'] as const;

  for (let i = 0; i < 2; i += 1) {
    const prev = beforeApt.ground[i] ?? 1;
    const next = afterApt.ground[i] ?? 1;
    if (next > prev) {
      upgrades.push({
        category: 'ground',
        label: groundLabels[i]!,
        fromGrade: aptitudeGrade(prev),
        toGrade: aptitudeGrade(next),
        isS: next >= 8
      });
    }
  }

  for (let i = 0; i < 4; i += 1) {
    const prev = beforeApt.distance[i] ?? 1;
    const next = afterApt.distance[i] ?? 1;
    if (next > prev) {
      upgrades.push({
        category: 'distance',
        label: distLabels[i]!,
        fromGrade: aptitudeGrade(prev),
        toGrade: aptitudeGrade(next),
        isS: next >= 8
      });
    }
  }

  for (let i = 0; i < 4; i += 1) {
    const prev = beforeApt.style[i] ?? 1;
    const next = afterApt.style[i] ?? 1;
    if (next > prev) {
      upgrades.push({
        category: 'style',
        label: styleLabels[i]!,
        fromGrade: aptitudeGrade(prev),
        toGrade: aptitudeGrade(next),
        isS: next >= 8
      });
    }
  }

  return upgrades;
}

export function evaluateInspirationRoll(params: {
  turn: number;
  inspirationEvent?: LiveCareerInspirationPayload | null;
  beforeEntry?: TurnHistoryEntry | null;
  afterEntry?: TurnHistoryEntry | null;
  hasFastLearner?: boolean;
  factorsCatalog?: ReadonlyMap<number, MasterFactorEntry>;
  skillsCatalog?: ReadonlyMap<number, SkillData>;
  skillsByGroup?: ReadonlyMap<string, number[]>;
}): InspirationRollEvaluation {
  const {
    turn,
    inspirationEvent = null,
    beforeEntry = null,
    afterEntry = null,
    hasFastLearner = false,
    factorsCatalog,
    skillsCatalog,
    skillsByGroup
  } = params;

  const phaseLabel: InspirationRollEvaluation['phaseLabel'] =
    turn >= 50 ? 'Senior Inspiration' : 'Classic Inspiration';

  const afterStats = inspirationEvent?.stats ?? afterEntry?.stats ?? null;
  const hasStatDiff = Boolean(beforeEntry && afterStats);
  const statGains: [number, number, number, number, number] = hasStatDiff
    ? [
        Math.max(0, (afterStats![0] ?? 0) - (beforeEntry!.stats[0] ?? 0)),
        Math.max(0, (afterStats![1] ?? 0) - (beforeEntry!.stats[1] ?? 0)),
        Math.max(0, (afterStats![2] ?? 0) - (beforeEntry!.stats[2] ?? 0)),
        Math.max(0, (afterStats![3] ?? 0) - (beforeEntry!.stats[3] ?? 0)),
        Math.max(0, (afterStats![4] ?? 0) - (beforeEntry!.stats[4] ?? 0))
      ]
    : [0, 0, 0, 0, 0];
  const totalStatGain = statGains.reduce((sum, v) => sum + v, 0);

  const beforeApt = beforeEntry?.aptitudes ?? null;
  const afterApt = inspirationEvent?.aptitudes ?? afterEntry?.aptitudes ?? null;
  const aptitudeUpgrades = compareAptitudeArrays(beforeApt, afterApt);

  const hintGains: InspirationHintGain[] = [];
  const afterTips =
    inspirationEvent?.skill_tips && inspirationEvent.skill_tips.length > 0
      ? inspirationEvent.skill_tips
      : (afterEntry?.skillTips ?? []);

  if (beforeEntry?.skillTips !== undefined && afterTips.length > 0) {
    const beforeTipLevel = new Map<string, number>();
    for (const tip of beforeEntry.skillTips) {
      const exactKey = `${tip.group_id}:${tip.rarity}`;
      beforeTipLevel.set(exactKey, Math.max(beforeTipLevel.get(exactKey) ?? 0, tip.level));
    }
    const learnedSet = new Set(afterEntry?.skillIds ?? beforeEntry.skillIds ?? []);
    const skillsMap = (skillsCatalog ?? new Map<number, SkillData>()) as Map<number, SkillData>;
    const seenSkillIds = new Set<number>();

    for (const tip of afterTips) {
      const exactKey = `${tip.group_id}:${tip.rarity}`;
      const prevLv = beforeTipLevel.get(exactKey) ?? 0;
      if (tip.level <= prevLv) continue;
      const skillId = resolveInspirationTipSkillId(tip, skillsCatalog, learnedSet, skillsByGroup);
      if (seenSkillIds.has(skillId)) continue;
      seenSkillIds.add(skillId);

      const resolved = resolveEncodedSkill(skillsMap, skillId);
      const info = resolved.skill ?? skillsCatalog?.get(skillId);
      const inherited = resolved.inherited || (skillId >= 900000 && skillId < 1000000);
      const rarity = skillRarity(info, inherited);
      const baseCost =
        info?.baseCost != null && info.baseCost > 0
          ? info.baseCost
          : rarity === 'unique-inherited'
            ? 200
            : rarity === 'gold' || rarity === 'evolved'
              ? 180
              : 120;
      const spSaved = Math.max(
        0,
        discountedSkillCost(baseCost, prevLv, hasFastLearner) -
          discountedSkillCost(baseCost, tip.level, hasFastLearner)
      );
      hintGains.push({
        skillId,
        name: info?.name || `Skill ${skillId}`,
        icon: skillIcon(info?.icon),
        rarity,
        beforeLevel: prevLv,
        afterLevel: tip.level,
        spSaved,
        isNew: prevLv === 0
      });
    }
  }

  const totalSpSaved = hintGains.reduce((sum, h) => sum + h.spSaved, 0);

  const rawFactors = inspirationEvent?.factors ?? [];
  const proccedSparks: DecodedSparkFactor[] = rawFactors
    .filter((f) => Number.isFinite(f.factor_id) && f.factor_id > 0)
    .map((f) => {
      const decoded = decodeFactorId(Math.trunc(f.factor_id), factorsCatalog, skillsCatalog);
      if (f.level !== null && f.level !== undefined && f.level >= 1 && f.level <= 3) {
        return { ...decoded, stars: clampStars(f.level) };
      }
      return decoded;
    });

  const colorRank: Record<DecodedSparkFactor['color'], number> = {
    blue: 0,
    pink: 1,
    green: 2,
    white: 3
  };
  proccedSparks.sort(
    (a, b) =>
      colorRank[a.color] - colorRank[b.color] || b.stars - a.stars || a.name.localeCompare(b.name)
  );

  let blueProcCount = 0;
  let pinkProcCount = 0;
  let greenProcCount = 0;
  let whiteProcCount = 0;
  for (const spark of proccedSparks) {
    if (spark.color === 'blue') blueProcCount += 1;
    else if (spark.color === 'pink') pinkProcCount += 1;
    else if (spark.color === 'green') greenProcCount += 1;
    else whiteProcCount += 1;
  }

  const aptScore = aptitudeUpgrades.reduce((sum, u) => sum + (u.isS ? 38 : 22), 0);
  const statScore = hasStatDiff
    ? Math.min(45, Math.round(totalStatGain * 0.45))
    : proccedSparks.filter((s) => s.color === 'blue').reduce((sum, s) => sum + s.stars * 5, 0);
  const hintScore = Math.min(35, hintGains.length * 7 + Math.round(totalSpSaved * 0.12));
  const sparkScore = proccedSparks.reduce((sum, s) => {
    if (s.color === 'pink') return sum + s.stars * 7;
    if (s.color === 'blue') return sum + (hasStatDiff ? s.stars * 2 : 0);
    if (s.color === 'green') return sum + s.stars * 4;
    return sum + s.stars * 4;
  }, 0);
  const qualityScore = Math.round(aptScore + statScore + hintScore + sparkScore);

  const verdict: InspirationVerdict =
    qualityScore >= 80
      ? 'high'
      : qualityScore >= 50
        ? 'solid'
        : qualityScore >= 25
          ? 'average'
          : 'low';

  const verdictLabel: InspirationRollEvaluation['verdictLabel'] =
    verdict === 'high'
      ? 'High Roll'
      : verdict === 'solid'
        ? 'Solid Roll'
        : verdict === 'average'
          ? 'Average Roll'
          : 'Low Roll';

  const parts: string[] = [];
  if (aptitudeUpgrades.length > 0) {
    parts.push(aptitudeUpgrades.map((u) => `${u.label} ${u.fromGrade} to ${u.toGrade}`).join(', '));
  } else if (beforeApt && afterApt) {
    parts.push('No aptitude upgrade');
  }
  if (hasStatDiff && totalStatGain > 0) {
    parts.push(`+${totalStatGain} stats`);
  }
  if (hintGains.length > 0) {
    parts.push(
      `${hintGains.length} ${hintGains.length === 1 ? 'hint' : 'hints'} (-${totalSpSaved} SP)`
    );
  }
  if (proccedSparks.length > 0) {
    parts.push(
      `${proccedSparks.length} ${proccedSparks.length === 1 ? 'spark' : 'sparks'} procced`
    );
  }

  const summaryLine =
    parts.length > 0 ? parts.join(', ') : 'No inspiration gains recorded for this turn';

  return {
    turn,
    phaseLabel,
    hasStatDiff,
    statGains,
    totalStatGain,
    aptitudeUpgrades,
    hintGains,
    totalSpSaved,
    proccedSparks,
    blueProcCount,
    pinkProcCount,
    greenProcCount,
    whiteProcCount,
    qualityScore,
    verdict,
    verdictLabel,
    summaryLine
  };
}

export const SAMPLE_CAREER_FACTORS: LiveCareerFactorsPayload = {
  capture_id: 'sample-factors-oguri',
  trained_chara_id: 999001,
  card_id: 100601,
  scenario_id: 1,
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
  max_reroll_count: 3,
  skill_ids: [100061, 200331, 200532, 200132, 200352, 200462, 200652, 201042, 201112],
  win_saddle_ids: [10, 11, 14, 15, 27],
  stage: 'finish'
};

export const SAMPLE_CAREER_FACTORS_REROLL_MID: readonly number[] = [
  302, 1102, 10060102, 2003302, 1001201, 3000101
];

export const SAMPLE_CAREER_FACTORS_REROLL_CANDIDATES: readonly number[] = [
  103, 3202, 10060102, 2003302, 2001302, 1001202, 1002301, 3000102
];

export const SAMPLE_FACTORS_CATALOG: ReadonlyMap<number, MasterFactorEntry> = new Map([
  [103, { id: 103, name: 'Speed', factorType: 1, rarity: 3 }],
  [302, { id: 302, name: 'Power', factorType: 1, rarity: 2 }],
  [401, { id: 401, name: 'Guts', factorType: 1, rarity: 1 }],
  [1102, { id: 1102, name: 'Turf', factorType: 2, rarity: 2 }],
  [2201, { id: 2201, name: 'Pace Chaser', factorType: 2, rarity: 1 }],
  [3202, { id: 3202, name: 'Mile', factorType: 2, rarity: 2 }],
  [10060102, { id: 10060102, name: 'Triumphant Pulse', factorType: 3, rarity: 2 }],
  [2003302, { id: 2003302, name: 'Corner Adept ○', factorType: 4, rarity: 2 }],
  [2001302, { id: 2001302, name: 'Corner Recovery ○', factorType: 4, rarity: 2 }],
  [2003502, { id: 2003502, name: 'Straightaway Adept', factorType: 4, rarity: 2 }],
  [2004602, { id: 2004602, name: 'Homestretch Haste', factorType: 4, rarity: 2 }],
  [2005302, { id: 2005302, name: 'Standard Distance ○', factorType: 4, rarity: 2 }],
  [2006502, { id: 2006502, name: 'Tail Held High', factorType: 4, rarity: 2 }],
  [2010402, { id: 2010402, name: 'Nimble Navigator', factorType: 4, rarity: 2 }],
  [2011102, { id: 2011102, name: 'Slipstream', factorType: 4, rarity: 2 }],
  [1000101, { id: 1000101, name: 'February S.', factorType: 5, rarity: 1 }],
  [1001201, { id: 1001201, name: 'Takarazuka Kinen', factorType: 5, rarity: 1 }],
  [1001202, { id: 1001202, name: 'Takarazuka Kinen', factorType: 5, rarity: 2 }],
  [1002301, { id: 1002301, name: 'Arima Kinen', factorType: 5, rarity: 1 }],
  [3000101, { id: 3000101, name: 'URA Finale', factorType: 6, rarity: 1 }],
  [3000102, { id: 3000102, name: 'URA Finale', factorType: 6, rarity: 2 }]
]);
