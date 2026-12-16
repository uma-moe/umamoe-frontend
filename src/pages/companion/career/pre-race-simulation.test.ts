import { describe, expect, it } from 'vitest';
import type { LiveCareerRacePreviewPayload } from '../companion-live-state';
import type { CareerSkillBadgeData, CareerSkillHintData } from './career-helper';
import {
  buildSampleCareerRacePreview,
  buildSamplePreRaceAnalysis,
  type PreRaceAnalysisResult
} from './career-race-odds';
import {
  applyPreRaceAnalysisEvent,
  classifyCareerRacePreview,
  createPreRaceAnalysisJob,
  INITIAL_PRE_RACE_ANALYSIS_STATE,
  PRE_RACE_MISSING_COURSE_MESSAGE,
  pre_race_simulation_can_transition,
  reconcilePreRaceAnalysis,
  selectActivePreRaceAnalysisJobKey,
  selectPreRaceAnalysisError,
  selectPreRaceAnalysisLoading,
  selectPreRaceAnalysisResult,
  type PreRaceAnalysisJob,
  type PreRaceAnalysisState,
  type PreRaceAnalysisTarget
} from './pre-race-simulation';

const samplePreview = buildSampleCareerRacePreview();
const sampleAnalysis = buildSamplePreRaceAnalysis(samplePreview, 500);

function makeJob(
  preview: LiveCareerRacePreviewPayload = samplePreview,
  overrides: Partial<Parameters<typeof createPreRaceAnalysisJob>[0]> = {}
): PreRaceAnalysisJob {
  return createPreRaceAnalysisJob({
    preview,
    courseId: preview.course_id,
    selectedStyle: 2,
    targetRank: 1,
    goalRankTarget: null,
    spBudget: 500,
    hasFastLearner: false,
    learnedSkills: [] as CareerSkillBadgeData[],
    skillHints: [] as CareerSkillHintData[],
    livePlayerSkills: [],
    forceSkillScan: false,
    isLive: true,
    ...overrides
  });
}

function analyzeTarget(
  job: PreRaceAnalysisJob,
  immediate: PreRaceAnalysisResult | null = null
): PreRaceAnalysisTarget {
  return { kind: 'analyze', job, immediate };
}

describe('career race preview classification', () => {
  const context = { careerTurn: samplePreview.turn, lastRaceResult: null, isSample: false };

  it('hides missing previews and mismatched live turns', () => {
    expect(classifyCareerRacePreview(null, context)).toBe('hidden');
    expect(classifyCareerRacePreview(samplePreview, { ...context, careerTurn: 99 })).toBe('hidden');
    expect(
      classifyCareerRacePreview(samplePreview, { ...context, isSample: true, careerTurn: 99 })
    ).toBe('active');
  });

  it('ignores projected previews and distinguishes concrete, racing and finished previews', () => {
    const projected = { ...samplePreview, stage: 'projected' as const };
    const racing = { ...samplePreview, stage: 'started' as const };
    expect(classifyCareerRacePreview(samplePreview, context)).toBe('active');
    expect(classifyCareerRacePreview(projected, context)).toBe('hidden');
    expect(classifyCareerRacePreview(racing, context)).toBe('racing');
    expect(
      classifyCareerRacePreview(samplePreview, {
        ...context,
        lastRaceResult: {
          capture_id: 'result',
          turn: samplePreview.turn,
          program_id: samplePreview.program_id,
          result_rank: 1,
          stat_gains: [0, 0, 0, 0, 0],
          skill_points: 0,
          energy_delta: 0,
          fans: 0
        }
      })
    ).toBe('finished');
    expect(
      classifyCareerRacePreview(samplePreview, {
        ...context,
        lastRaceResult: {
          capture_id: 'result',
          turn: samplePreview.turn + 1,
          program_id: samplePreview.program_id,
          result_rank: 1,
          stat_gains: [0, 0, 0, 0, 0],
          skill_points: 0,
          energy_delta: 0,
          fans: 0
        }
      })
    ).toBe('active');
  });
});

describe('pre-race analysis job keys', () => {
  it('keeps the race key and job key stable across analyze and entry stages', () => {
    const entry = makeJob(samplePreview);
    const analyze = makeJob({ ...samplePreview, stage: 'analyze', capture_id: 'analyze' });
    expect(analyze.key).toBe(entry.key);
    expect(analyze.raceKey).toBe(entry.raceKey);
  });

  it('changes the job key when simulation inputs change', () => {
    const base = makeJob(samplePreview);
    expect(makeJob(samplePreview, { selectedStyle: 3 }).key).not.toBe(base.key);
    expect(makeJob(samplePreview, { targetRank: 3 }).key).not.toBe(base.key);
    expect(makeJob(samplePreview, { spBudget: 800 }).key).not.toBe(base.key);
    expect(makeJob(samplePreview, { forceSkillScan: true }).key).not.toBe(base.key);
    expect(
      makeJob(samplePreview, { livePlayerSkills: [{ skill_id: 200132, level: 1 }] }).key
    ).not.toBe(base.key);
  });
});

describe('pre-race simulation state machine', () => {
  it('starts idle and selects no analysis, loading or error', () => {
    expect(INITIAL_PRE_RACE_ANALYSIS_STATE).toEqual({ kind: 'idle' });
    expect(selectPreRaceAnalysisResult(INITIAL_PRE_RACE_ANALYSIS_STATE)).toBeNull();
    expect(selectPreRaceAnalysisLoading(INITIAL_PRE_RACE_ANALYSIS_STATE)).toBe(false);
    expect(selectPreRaceAnalysisError(INITIAL_PRE_RACE_ANALYSIS_STATE)).toBe('');
    expect(selectActivePreRaceAnalysisJobKey(INITIAL_PRE_RACE_ANALYSIS_STATE)).toBeNull();
  });

  it('stays idle for an ignored projected preview', () => {
    expect(reconcilePreRaceAnalysis(INITIAL_PRE_RACE_ANALYSIS_STATE, { kind: 'idle' })).toBe(
      INITIAL_PRE_RACE_ANALYSIS_STATE
    );
    expect(selectPreRaceAnalysisLoading(INITIAL_PRE_RACE_ANALYSIS_STATE)).toBe(false);
    expect(selectPreRaceAnalysisResult(INITIAL_PRE_RACE_ANALYSIS_STATE)).toBeNull();
  });

  it('schedules, runs, and resolves a concrete analysis job', () => {
    const job = makeJob();
    const scheduled = reconcilePreRaceAnalysis(INITIAL_PRE_RACE_ANALYSIS_STATE, analyzeTarget(job));
    expect(scheduled).toEqual({ kind: 'scheduled', job, analysis: null });
    expect(selectPreRaceAnalysisLoading(scheduled)).toBe(true);

    const running = applyPreRaceAnalysisEvent(scheduled, { type: 'start', key: job.key });
    expect(running).toEqual({ kind: 'running', job, analysis: null });
    expect(selectActivePreRaceAnalysisJobKey(running)).toBe(job.key);

    const ready = applyPreRaceAnalysisEvent(running, {
      type: 'resolve',
      key: job.key,
      analysis: sampleAnalysis
    });
    expect(ready).toEqual({ kind: 'ready', job, analysis: sampleAnalysis });
    expect(selectPreRaceAnalysisResult(ready)).toBe(sampleAnalysis);
    expect(selectPreRaceAnalysisLoading(ready)).toBe(false);
    expect(selectActivePreRaceAnalysisJobKey(ready)).toBeNull();
  });

  it('resolves immediate cache or sample results without scheduling', () => {
    const job = makeJob();
    const ready = reconcilePreRaceAnalysis(
      INITIAL_PRE_RACE_ANALYSIS_STATE,
      analyzeTarget(job, sampleAnalysis)
    );
    expect(ready).toEqual({ kind: 'ready', job, analysis: sampleAnalysis });
  });

  it('reports a missing course as an error instead of scheduling', () => {
    const job = makeJob(samplePreview, { courseId: 0 });
    const state = reconcilePreRaceAnalysis(INITIAL_PRE_RACE_ANALYSIS_STATE, analyzeTarget(job));
    expect(state).toEqual({
      kind: 'error',
      job,
      message: PRE_RACE_MISSING_COURSE_MESSAGE,
      analysis: null
    });
    expect(selectPreRaceAnalysisError(state)).toBe(PRE_RACE_MISSING_COURSE_MESSAGE);
    expect(selectPreRaceAnalysisLoading(state)).toBe(false);
  });

  it('ignores stale resolve and reject events from superseded jobs', () => {
    const job = makeJob();
    const scheduled = reconcilePreRaceAnalysis(INITIAL_PRE_RACE_ANALYSIS_STATE, analyzeTarget(job));
    const running = applyPreRaceAnalysisEvent(scheduled, { type: 'start', key: job.key });
    expect(
      applyPreRaceAnalysisEvent(running, {
        type: 'resolve',
        key: 'stale-key',
        analysis: sampleAnalysis
      })
    ).toBe(running);
    expect(
      applyPreRaceAnalysisEvent(running, {
        type: 'reject',
        key: 'stale-key',
        message: 'stale'
      })
    ).toBe(running);
  });

  it('keeps an error for the same job key and schedules a new key with the previous analysis', () => {
    const job = makeJob();
    const running = applyPreRaceAnalysisEvent(
      reconcilePreRaceAnalysis(INITIAL_PRE_RACE_ANALYSIS_STATE, analyzeTarget(job)),
      { type: 'start', key: job.key }
    );
    const failed = applyPreRaceAnalysisEvent(running, {
      type: 'reject',
      key: job.key,
      message: 'rate limited'
    });
    expect(failed).toEqual({ kind: 'error', job, message: 'rate limited', analysis: null });
    expect(reconcilePreRaceAnalysis(failed, analyzeTarget(makeJob()))).toBe(failed);

    const nextJob = makeJob(samplePreview, { selectedStyle: 3 });
    const rescheduled = reconcilePreRaceAnalysis(failed, analyzeTarget(nextJob));
    expect(rescheduled.kind).toBe('scheduled');
    if (rescheduled.kind === 'scheduled') {
      expect(rescheduled.job.key).toBe(nextJob.key);
      expect(rescheduled.analysis).toBeNull();
    }
  });

  it('carries the previous analysis while rescanning the same race', () => {
    const job = makeJob();
    const ready = reconcilePreRaceAnalysis(
      INITIAL_PRE_RACE_ANALYSIS_STATE,
      analyzeTarget(job, sampleAnalysis)
    );
    const nextJob = makeJob(samplePreview, { selectedStyle: 3 });
    const rescheduled = reconcilePreRaceAnalysis(ready, analyzeTarget(nextJob));
    expect(rescheduled).toEqual({ kind: 'scheduled', job: nextJob, analysis: sampleAnalysis });
  });

  it('settles when the race finishes or starts and stops active jobs', () => {
    const job = makeJob();
    const running = applyPreRaceAnalysisEvent(
      reconcilePreRaceAnalysis(INITIAL_PRE_RACE_ANALYSIS_STATE, analyzeTarget(job)),
      { type: 'start', key: job.key }
    );
    expect(selectActivePreRaceAnalysisJobKey(running)).toBe(job.key);

    const settled = reconcilePreRaceAnalysis(running, {
      kind: 'settled',
      captureId: samplePreview.capture_id,
      raceKey: job.raceKey
    });
    expect(settled).toEqual({
      kind: 'settled',
      captureId: samplePreview.capture_id,
      raceKey: job.raceKey,
      analysis: null
    });
    expect(selectActivePreRaceAnalysisJobKey(settled)).toBeNull();
    expect(selectPreRaceAnalysisLoading(settled)).toBe(false);
    expect(
      reconcilePreRaceAnalysis(settled, {
        kind: 'settled',
        captureId: samplePreview.capture_id,
        raceKey: job.raceKey
      })
    ).toBe(settled);

    const ready = reconcilePreRaceAnalysis(
      INITIAL_PRE_RACE_ANALYSIS_STATE,
      analyzeTarget(job, sampleAnalysis)
    );
    const preserved = reconcilePreRaceAnalysis(ready, {
      kind: 'settled',
      captureId: samplePreview.capture_id,
      raceKey: job.raceKey
    });
    expect(preserved.kind).toBe('settled');
    if (preserved.kind === 'settled') {
      expect(preserved.analysis).toBe(sampleAnalysis);
    }
  });

  it('clears results when the preview becomes hidden', () => {
    const job = makeJob();
    const ready = reconcilePreRaceAnalysis(
      INITIAL_PRE_RACE_ANALYSIS_STATE,
      analyzeTarget(job, sampleAnalysis)
    );
    const idle: PreRaceAnalysisState = reconcilePreRaceAnalysis(ready, { kind: 'idle' });
    expect(idle).toEqual({ kind: 'idle' });
    expect(selectPreRaceAnalysisResult(idle)).toBeNull();
  });

  it('accepts exactly the transitions declared by the pre_race_simulation hiker machine', () => {
    const states = ['idle', 'scheduled', 'running', 'ready', 'error', 'settled'];
    const disallowed = new Set([
      'idle->running',
      'ready->running',
      'error->running',
      'settled->running'
    ]);
    for (const from of states) {
      for (const to of states) {
        const expected = !disallowed.has(`${from}->${to}`);
        expect(pre_race_simulation_can_transition(from, to), `${from} -> ${to}`).toBe(expected);
      }
    }
    expect(pre_race_simulation_can_transition('idle', 'unknown')).toBe(false);
    expect(pre_race_simulation_can_transition('closed', 'ready')).toBe(false);
  });
});
