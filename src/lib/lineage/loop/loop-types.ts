import type { PlannerPosition } from '@/lib/lineage/planner';
import type { ProfileVeteran } from '@/pages/profile/profile-repository';

export type LoopStyleGoal = 'front' | 'non-front' | 'end';
export type LoopRunMode = 'manual' | 'independent';
export type LoopStageDepth = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type LoopScenarioId = 'ura' | 'unity' | 'trackblazer' | 'grand-concert';
export type LoopSkillPriority = 'core' | 'high' | 'situational';
export type LoopSkillRarity = 'white' | 'double-circle' | 'gold';
export type LoopSkillSourceType =
  'scenario' | 'support-chain' | 'support-hint' | 'innate' | 'combo';
export type LoopComboGroup = 'Lane Combo' | 'Tail Combo';

export const ANCESTOR_COVERAGE_POSITIONS: readonly PlannerPosition[] = [
  'p1',
  'p2',
  'p1-1',
  'p1-2',
  'p2-1',
  'p2-2'
] as const;

export const GRANDPARENT_POSITIONS: readonly PlannerPosition[] = [
  'p1-1',
  'p1-2',
  'p2-1',
  'p2-2'
] as const;

export const LOOP_STATE_STORAGE_KEY = 'uma:loop-planner-state-v1';
export const DIRT_PINK_FACTOR_ID = 120;

export interface LoopTargetSkill {
  id: string;
  name: string;
  factorId?: number;
  baseSparkName?: string;
  goldVariantName?: string;
  comboGroup?: LoopComboGroup;
  styles: readonly LoopStyleGoal[];
  isGeneric: boolean;
  priority: LoopSkillPriority;
  rarity: LoopSkillRarity;
  sourceType: LoopSkillSourceType;
  sourcesSummary: string;
  details: string;
  scenarioId?: LoopScenarioId;
  hasPlusVariant?: boolean;
}

export interface LoopSkillInfoNote {
  id: string;
  title: string;
  summary: string;
  tag: string;
}

export interface MatchedLoopSkill {
  skill: LoopTargetSkill;
  factorId: number | null;
  baseFactorId: number | null;
  skillId: number | null;
  icon?: string;
  releasedInCatalog: boolean;
}

export type GrandmasterCardType = 'Speed' | 'Power' | 'Stamina' | 'Guts' | 'Friend' | 'Group';
export type GrandmasterCardLB = 0 | 1 | 2 | 3 | 4;
export type GrandmasterCardLBLabel = '0LB' | '1LB' | '2LB' | '3LB' | 'MLB';

export interface GrandmasterCardEntry {
  id: string;
  cardName: string;
  textType: GrandmasterCardType;
  lb: GrandmasterCardLB;
  lbLabel: GrandmasterCardLBLabel;
  score: number;
  totalCardStat: number;
  estimatedSpYield: number;
  specializations: readonly string[];
  stats: {
    speed: number;
    stamina: number;
    power: number;
    guts: number;
    wit: number;
    sp: number;
  };
  raceBonus: number;
  averageHintValue: number;
  hintLevel: number;
  frequency: number;
  hintsPerRun: number;
}

export interface GrandmasterRosterMatch {
  matched: boolean;
  exactLbMatch: boolean;
  ambiguousMatch: boolean;
  matchedSupportCardIds: readonly number[];
  preferredSupportCardId: number | null;
  bestOwnedLimitBreak: number | null;
}

export interface LoopPlanState {
  version: 1;
  styleGoal: LoopStyleGoal;
  runMode: LoopRunMode;
  stageMode: 'auto' | 'manual';
  manualStage: LoopStageDepth;
  selectedScenario: LoopScenarioId | 'auto';
  pinnedSkillIds: string[];
  customFactorIds: number[];
  completedStepIds: string[];
}

export interface SkillCoverageEntry {
  skillId: string;
  lineageCount: LoopStageDepth;
  plusCount: number;
  hasPlusWarning: boolean;
  generationChancePct: number;
}

export interface InbreedingResult {
  count: number;
  status: 'ideal' | 'acceptable' | 'warning';
}

export interface LoopRampStep {
  id: string;
  stage: LoopStageDepth;
  label: string;
  title: string;
  recipe: string;
  goal: string;
  tip: string;
  recommendedScenario: LoopScenarioId;
}

export interface LoopScenarioGuide {
  id: LoopScenarioId;
  name: string;
  shortName: string;
  role: string;
  manualSummary: string;
  independentSummary: string;
  plusAvoidanceRule: string;
  highlights: readonly string[];
}

export interface LoopRaceAndSparkRule {
  id: string;
  title: string;
  summary: string;
  bullets: readonly string[];
}

export interface TachyonUpgradePriority {
  rank: number;
  target: string;
  goal: string;
  reason: string;
}

export interface LoopStageSummary {
  effectiveStage: LoopStageDepth;
  autoStage: LoopStageDepth;
  bottleneckSkillId: string | null;
  bottleneckSkillName: string | null;
  coreCoverages: readonly SkillCoverageEntry[];
  hasAnyAncestor: boolean;
}

export interface VeteranLoopFit {
  veteranId: string | number;
  matchedSkillIds: readonly string[];
  matchedWhiteCount: number;
  totalWhiteLineageCopies: number;
  plusVariantSkillIds: readonly string[];
  hasDirtPink: boolean;
  dirtPinkStars: number;
  blueStars: number;
  pinkStars: number;
  tachyonCandidate: boolean;
  tachyonReason: string | null;
  score: number;
}

export interface SyncedCompanionSnapshot {
  accountId: string;
  veterans: ProfileVeteran[];
  supportRoster: Map<number, number>;
  source: 'synced' | 'device' | 'standalone';
  warnings: string[];
}
