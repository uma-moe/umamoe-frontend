import { defaultPinnedSkillIdsForStyle } from './loop-skills-data';
import {
  LOOP_STATE_STORAGE_KEY,
  type LoopPlanState,
  type LoopRunMode,
  type LoopScenarioId,
  type LoopStageDepth,
  type LoopStyleGoal
} from './loop-types';

const VALID_STYLES = new Set<LoopStyleGoal>(['front', 'non-front', 'end']);
const VALID_RUN_MODES = new Set<LoopRunMode>(['manual', 'independent']);
const VALID_SCENARIOS = new Set<LoopScenarioId | 'auto'>([
  'auto',
  'ura',
  'unity',
  'trackblazer',
  'grand-concert'
]);

export function defaultLoopPlanState(hasAnyAncestor = false): LoopPlanState {
  const styleGoal: LoopStyleGoal = 'non-front';
  return {
    version: 1,
    styleGoal,
    runMode: 'manual',
    stageMode: hasAnyAncestor ? 'auto' : 'manual',
    manualStage: 0,
    selectedScenario: 'auto',
    pinnedSkillIds: defaultPinnedSkillIdsForStyle(styleGoal),
    customFactorIds: [],
    completedStepIds: []
  };
}

function uniqueStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(value.filter((item): item is string => typeof item === 'string' && item.length > 0))
  ];
}

function uniqueFactorIds(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(value.map((item) => Number(item)).filter((id) => Number.isSafeInteger(id) && id > 0))
  ];
}

export function normalizeLoopPlanState(raw: unknown, hasAnyAncestor = false): LoopPlanState {
  const fallback = defaultLoopPlanState(hasAnyAncestor);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback;

  const entry = raw as Record<string, unknown>;
  const styleGoal = VALID_STYLES.has(entry.styleGoal as LoopStyleGoal)
    ? (entry.styleGoal as LoopStyleGoal)
    : fallback.styleGoal;
  const runMode = VALID_RUN_MODES.has(entry.runMode as LoopRunMode)
    ? (entry.runMode as LoopRunMode)
    : fallback.runMode;
  const stageMode =
    entry.stageMode === 'auto' || entry.stageMode === 'manual'
      ? entry.stageMode
      : fallback.stageMode;

  const parsedStage = Number(entry.manualStage);
  const manualStage = (
    Number.isInteger(parsedStage) && parsedStage >= 0 && parsedStage <= 6 ? parsedStage : 0
  ) as LoopStageDepth;

  const selectedScenario = VALID_SCENARIOS.has(entry.selectedScenario as LoopScenarioId | 'auto')
    ? (entry.selectedScenario as LoopScenarioId | 'auto')
    : 'auto';

  const pinnedSkillIds = Array.isArray(entry.pinnedSkillIds)
    ? uniqueStringList(entry.pinnedSkillIds)
    : defaultPinnedSkillIdsForStyle(styleGoal);

  return {
    version: 1,
    styleGoal,
    runMode,
    stageMode,
    manualStage,
    selectedScenario,
    pinnedSkillIds,
    customFactorIds: uniqueFactorIds(entry.customFactorIds),
    completedStepIds: uniqueStringList(entry.completedStepIds)
  };
}

export function loadLoopPlanState(hasAnyAncestor = false): LoopPlanState {
  if (typeof window === 'undefined') return defaultLoopPlanState(hasAnyAncestor);
  try {
    const raw = window.localStorage.getItem(LOOP_STATE_STORAGE_KEY);
    if (!raw) return defaultLoopPlanState(hasAnyAncestor);
    return normalizeLoopPlanState(JSON.parse(raw), hasAnyAncestor);
  } catch {
    return defaultLoopPlanState(hasAnyAncestor);
  }
}

export function saveLoopPlanState(state: LoopPlanState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOOP_STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* Storage may be unavailable or full in private browsing modes. */
  }
}

export function clearLoopPlanState(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LOOP_STATE_STORAGE_KEY);
  } catch {
    /* Ignore storage access errors when clearing state. */
  }
}
