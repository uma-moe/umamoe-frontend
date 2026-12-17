import type {
  LiveCareerRacePreviewPayload,
  LiveRaceResultPayload,
  LiveSkillPayload
} from '../companion-live-state';
import type { CareerSkillBadgeData, CareerSkillHintData } from './career-helper';
import { careerRacePreviewFingerprint, type PreRaceAnalysisResult } from './career-race-odds';

export const PRE_RACE_MISSING_COURSE_MESSAGE = 'Course metadata is missing for this race program.';

export type CareerRacePreviewKind = 'hidden' | 'active' | 'racing' | 'finished';

export interface CareerRacePreviewContext {
  careerTurn: number;
  lastRaceResult: LiveRaceResultPayload | null;
  isSample: boolean;
}

function raceResultMatchesPreview(
  result: LiveRaceResultPayload | null,
  preview: LiveCareerRacePreviewPayload
): boolean {
  if (!result) return false;
  if (result.program_id !== preview.program_id) return false;
  return result.turn <= 0 || preview.turn <= 0 || result.turn === preview.turn;
}

export function classifyCareerRacePreview(
  preview: LiveCareerRacePreviewPayload | null,
  context: CareerRacePreviewContext
): CareerRacePreviewKind {
  if (!preview) return 'hidden';
  if (
    !context.isSample &&
    preview.turn > 0 &&
    context.careerTurn > 0 &&
    preview.turn !== context.careerTurn
  ) {
    return 'hidden';
  }
  if (raceResultMatchesPreview(context.lastRaceResult, preview)) return 'finished';
  if (preview.stage === 'projected') return 'hidden';
  if (preview.stage === 'started') return 'racing';
  return 'active';
}

export interface PreRaceAnalysisJob {
  key: string;
  raceKey: string;
  captureId: string;
  preview: LiveCareerRacePreviewPayload;
  courseId: number;
  selectedStyle: number;
  targetRank: number;
  goalRankTarget: number | null;
  spBudget: number;
  hasFastLearner: boolean;
  learnedSkills: readonly CareerSkillBadgeData[];
  skillHints: readonly CareerSkillHintData[];
  livePlayerSkills: readonly LiveSkillPayload[];
  forceSkillScan: boolean;
  isLive: boolean;
  debounceMs: number;
}

export function createPreRaceAnalysisJob(params: {
  preview: LiveCareerRacePreviewPayload;
  courseId: number;
  selectedStyle: number;
  targetRank: number;
  goalRankTarget: number | null;
  spBudget: number;
  hasFastLearner: boolean;
  learnedSkills: readonly CareerSkillBadgeData[];
  skillHints: readonly CareerSkillHintData[];
  livePlayerSkills: readonly LiveSkillPayload[];
  forceSkillScan: boolean;
  isLive: boolean;
}): PreRaceAnalysisJob {
  const skillSig = [
    ...params.livePlayerSkills.map((skill) => `${skill.skill_id}:${skill.level}`),
    '|',
    ...params.skillHints.map((hint) => `${hint.skillId}:${hint.hintLevel}`)
  ].join(',');
  const key = `${careerRacePreviewFingerprint(params.preview)}|${params.courseId}|${params.selectedStyle}|${params.targetRank}|${params.goalRankTarget ?? 0}|${params.spBudget}|${params.hasFastLearner ? 1 : 0}|${params.forceSkillScan ? 1 : 0}|${skillSig}`;

  return {
    key,
    raceKey: careerRacePreviewFingerprint(params.preview),
    captureId: params.preview.capture_id,
    preview: params.preview,
    courseId: params.courseId,
    selectedStyle: params.selectedStyle,
    targetRank: params.targetRank,
    goalRankTarget: params.goalRankTarget,
    spBudget: params.spBudget,
    hasFastLearner: params.hasFastLearner,
    learnedSkills: params.learnedSkills,
    skillHints: params.skillHints,
    livePlayerSkills: params.livePlayerSkills,
    forceSkillScan: params.forceSkillScan,
    isLive: params.isLive,
    debounceMs: 120
  };
}

export type PreRaceAnalysisState =
  | { kind: 'idle' }
  | {
      kind: 'scheduled';
      job: PreRaceAnalysisJob;
      analysis: PreRaceAnalysisResult | null;
    }
  | {
      kind: 'running';
      job: PreRaceAnalysisJob;
      analysis: PreRaceAnalysisResult | null;
    }
  | { kind: 'ready'; job: PreRaceAnalysisJob; analysis: PreRaceAnalysisResult }
  | {
      kind: 'error';
      job: PreRaceAnalysisJob;
      message: string;
      analysis: PreRaceAnalysisResult | null;
    }
  | {
      kind: 'settled';
      captureId: string;
      raceKey: string | null;
      analysis: PreRaceAnalysisResult | null;
    };

export const INITIAL_PRE_RACE_ANALYSIS_STATE: PreRaceAnalysisState = { kind: 'idle' };

export type PreRaceAnalysisTarget =
  | { kind: 'idle' }
  | { kind: 'settled'; captureId: string; raceKey: string | null }
  | {
      kind: 'analyze';
      job: PreRaceAnalysisJob;
      immediate: PreRaceAnalysisResult | null;
    };

export type PreRaceAnalysisRuntimeEvent =
  | { type: 'start'; key: string }
  | { type: 'resolve'; key: string; analysis: PreRaceAnalysisResult }
  | { type: 'reject'; key: string; message: string };

export type PreRaceAnalysisStateName =
  'idle' | 'scheduled' | 'running' | 'ready' | 'error' | 'settled';

const PRE_RACE_ANALYSIS_TRANSITIONS: Readonly<
  Record<PreRaceAnalysisStateName, readonly PreRaceAnalysisStateName[]>
> = {
  idle: ['idle', 'scheduled', 'ready', 'error', 'settled'],
  scheduled: ['idle', 'scheduled', 'running', 'ready', 'error', 'settled'],
  running: ['idle', 'scheduled', 'running', 'ready', 'error', 'settled'],
  ready: ['idle', 'scheduled', 'ready', 'error', 'settled'],
  error: ['idle', 'scheduled', 'ready', 'error', 'settled'],
  settled: ['idle', 'scheduled', 'ready', 'error', 'settled']
};

function isPreRaceAnalysisStateName(value: string): value is PreRaceAnalysisStateName {
  return value in PRE_RACE_ANALYSIS_TRANSITIONS;
}

export function pre_race_simulation_can_transition(from: string, to: string): boolean {
  if (!isPreRaceAnalysisStateName(from) || !isPreRaceAnalysisStateName(to)) return false;
  return PRE_RACE_ANALYSIS_TRANSITIONS[from].includes(to);
}

function previousAnalysisForRace(
  state: PreRaceAnalysisState,
  raceKey: string | null
): PreRaceAnalysisResult | null {
  if (raceKey === null) return null;

  switch (state.kind) {
    case 'scheduled':
    case 'running':
    case 'error':
      return state.job.raceKey === raceKey ? state.analysis : null;
    case 'ready':
      return state.job.raceKey === raceKey ? state.analysis : null;
    case 'settled':
      return state.raceKey === raceKey ? state.analysis : null;
    case 'idle':
      return null;
  }
}

function activeJobMatches(state: PreRaceAnalysisState, key: string): boolean {
  switch (state.kind) {
    case 'scheduled':
    case 'running':
    case 'ready':
    case 'error':
      return state.job.key === key;
    case 'idle':
    case 'settled':
      return false;
  }
}

export function reconcilePreRaceAnalysis(
  state: PreRaceAnalysisState,
  target: PreRaceAnalysisTarget
): PreRaceAnalysisState {
  switch (target.kind) {
    case 'idle':
      return state.kind === 'idle' ? state : { kind: 'idle' };
    case 'settled': {
      const analysis = previousAnalysisForRace(state, target.raceKey);
      if (
        state.kind === 'settled' &&
        state.captureId === target.captureId &&
        state.raceKey === target.raceKey &&
        state.analysis === analysis
      ) {
        return state;
      }
      return {
        kind: 'settled',
        captureId: target.captureId,
        raceKey: target.raceKey,
        analysis
      };
    }
    case 'analyze': {
      const { job, immediate } = target;
      if (activeJobMatches(state, job.key)) return state;
      if (immediate !== null) return { kind: 'ready', job, analysis: immediate };
      if (job.courseId <= 0) {
        return {
          kind: 'error',
          job,
          message: PRE_RACE_MISSING_COURSE_MESSAGE,
          analysis: previousAnalysisForRace(state, job.raceKey)
        };
      }
      return {
        kind: 'scheduled',
        job,
        analysis: previousAnalysisForRace(state, job.raceKey)
      };
    }
  }
}

export function applyPreRaceAnalysisEvent(
  state: PreRaceAnalysisState,
  event: PreRaceAnalysisRuntimeEvent
): PreRaceAnalysisState {
  switch (event.type) {
    case 'start':
      if (state.kind !== 'scheduled' || state.job.key !== event.key) return state;
      return { kind: 'running', job: state.job, analysis: state.analysis };
    case 'resolve':
      if ((state.kind !== 'scheduled' && state.kind !== 'running') || state.job.key !== event.key) {
        return state;
      }
      return { kind: 'ready', job: state.job, analysis: event.analysis };
    case 'reject':
      if (state.kind !== 'running' || state.job.key !== event.key) return state;
      return {
        kind: 'error',
        job: state.job,
        message: event.message,
        analysis: state.analysis
      };
  }
}

export function selectPreRaceAnalysisResult(
  state: PreRaceAnalysisState
): PreRaceAnalysisResult | null {
  switch (state.kind) {
    case 'ready':
      return state.analysis;
    case 'scheduled':
    case 'running':
    case 'error':
      return state.analysis;
    case 'settled':
      return state.analysis;
    case 'idle':
      return null;
  }
}

export function selectPreRaceAnalysisLoading(state: PreRaceAnalysisState): boolean {
  return state.kind === 'scheduled' || state.kind === 'running';
}

export function selectPreRaceAnalysisError(state: PreRaceAnalysisState): string {
  return state.kind === 'error' ? state.message : '';
}

export function selectActivePreRaceAnalysisJobKey(state: PreRaceAnalysisState): string | null {
  return state.kind === 'scheduled' || state.kind === 'running' ? state.job.key : null;
}
