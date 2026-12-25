import { describe, expect, it } from 'vitest';
import {
  INITIAL_CAREER_SESSION,
  inspectLiveCareerPresence,
  isCareerSessionFinished,
  isLateCareerSessionFrame,
  readCareerSessionState,
  transitionCareerSession,
  type CareerSessionState
} from './companion-career-session';
import type { LiveCareerPhaseName } from './companion-live-state';

describe('career session state machine', () => {
  it('starts with no finished marker and records a finished career', () => {
    expect(INITIAL_CAREER_SESSION).toEqual({ kind: 'none' });

    const finished = transitionCareerSession(INITIAL_CAREER_SESSION, {
      type: 'career-finished',
      cardId: 100601,
      runId: 1720
    });
    expect(finished).toEqual({
      kind: 'finished',
      finishedCardId: 100601,
      finishedRunId: 1720
    });
    expect(isCareerSessionFinished(finished)).toBe(true);
    expect(isCareerSessionFinished(INITIAL_CAREER_SESSION)).toBe(false);
  });

  it('clears the finished marker on a new run frame or clear', () => {
    const finished = transitionCareerSession(INITIAL_CAREER_SESSION, {
      type: 'career-finished',
      cardId: 100601,
      runId: 1720
    });

    expect(transitionCareerSession(finished, { type: 'run-frame' })).toEqual({ kind: 'none' });
    expect(transitionCareerSession(finished, { type: 'cleared' })).toEqual({ kind: 'none' });
    expect(transitionCareerSession(INITIAL_CAREER_SESSION, { type: 'run-frame' })).toBe(
      INITIAL_CAREER_SESSION
    );
    expect(transitionCareerSession(INITIAL_CAREER_SESSION, { type: 'cleared' })).toBe(
      INITIAL_CAREER_SESSION
    );
  });

  it('treats only later frames of the finished card or cardless frames as late', () => {
    const finished: CareerSessionState = {
      kind: 'finished',
      finishedCardId: 100601,
      finishedRunId: null
    };
    const lateFrame = { cardId: 100601, turn: 78, runId: null };

    expect(isLateCareerSessionFrame({ kind: 'none' }, lateFrame)).toBe(false);
    expect(isLateCareerSessionFrame(finished, lateFrame)).toBe(true);
    expect(isLateCareerSessionFrame(finished, { ...lateFrame, cardId: 0 })).toBe(true);
    expect(isLateCareerSessionFrame(finished, { ...lateFrame, turn: 1 })).toBe(false);
    expect(isLateCareerSessionFrame(finished, { ...lateFrame, cardId: 100602 })).toBe(false);
  });

  it('accepts a last-turn frame of the same card only when its run id differs', () => {
    const finished: CareerSessionState = {
      kind: 'finished',
      finishedCardId: 100601,
      finishedRunId: 1720
    };
    const lastTurnFrame = { cardId: 100601, turn: 78 };

    expect(isLateCareerSessionFrame(finished, { ...lastTurnFrame, runId: 1721 })).toBe(false);
    expect(isLateCareerSessionFrame(finished, { ...lastTurnFrame, runId: 1720 })).toBe(true);
    expect(isLateCareerSessionFrame(finished, { ...lastTurnFrame, runId: null })).toBe(true);
  });

  it('reads mirrored session state and falls back to none for missing or malformed values', () => {
    const finished = { kind: 'finished', finishedCardId: 100601, finishedRunId: 1720 };
    expect(readCareerSessionState(finished)).toEqual(finished);
    expect(readCareerSessionState({ kind: 'finished', finishedCardId: 100601 })).toEqual({
      ...finished,
      finishedRunId: null
    });
    expect(readCareerSessionState({ ...finished, finishedCardId: 100601.9 })).toEqual(finished);
    expect(readCareerSessionState({ kind: 'none' })).toBe(INITIAL_CAREER_SESSION);
    expect(readCareerSessionState({ kind: 'live' })).toBe(INITIAL_CAREER_SESSION);
    expect(readCareerSessionState(undefined)).toBe(INITIAL_CAREER_SESSION);
    expect(readCareerSessionState(null)).toBe(INITIAL_CAREER_SESSION);
    expect(readCareerSessionState('none')).toBe(INITIAL_CAREER_SESSION);
    expect(readCareerSessionState({ kind: 'finished' })).toBe(INITIAL_CAREER_SESSION);
    expect(readCareerSessionState({ kind: 'finished', finishedCardId: Number.NaN })).toBe(
      INITIAL_CAREER_SESSION
    );
  });
});

describe('live career presence', () => {
  const noCareer = {
    liveTurn: null,
    livePacket: null,
    livePhase: null,
    liveSkillShopOverlay: null,
    liveFactors: null
  };

  it('counts an idle run buying skills as live without a packet or a turn', () => {
    const liveSkillShopOverlay = { turn: 78 };
    const buyingSkills = { hasModel: true, hasActivity: true, turnNumber: 78 };
    const notLive = { hasModel: false, hasActivity: false, turnNumber: null };
    const presenceIn = (phase: LiveCareerPhaseName) =>
      inspectLiveCareerPresence({ ...noCareer, livePhase: { phase }, liveSkillShopOverlay });

    expect(presenceIn('pre_complete')).toEqual(buyingSkills);
    expect(presenceIn('skills_shop')).toEqual(buyingSkills);
    expect(presenceIn('complete')).toEqual(notLive);
    expect(
      inspectLiveCareerPresence({ ...noCareer, livePhase: { phase: 'pre_complete' } })
    ).toEqual(notLive);
  });

  it('keeps the career model separate from page activity and turn number', () => {
    const staticPacket = { kind: 'static' as const, turn: 0 };
    const homePacket = { kind: 'home' as const, turn: 12 };

    expect(inspectLiveCareerPresence({ ...noCareer })).toEqual({
      hasModel: false,
      hasActivity: false,
      turnNumber: null
    });
    expect(inspectLiveCareerPresence({ ...noCareer, livePacket: staticPacket })).toEqual({
      hasModel: true,
      hasActivity: false,
      turnNumber: null
    });
    expect(
      inspectLiveCareerPresence({
        ...noCareer,
        liveTurn: { turn: 7 },
        livePacket: staticPacket
      })
    ).toEqual({ hasModel: true, hasActivity: true, turnNumber: 7 });
    expect(inspectLiveCareerPresence({ ...noCareer, livePacket: homePacket })).toEqual({
      hasModel: true,
      hasActivity: true,
      turnNumber: 12
    });
    expect(
      inspectLiveCareerPresence({
        ...noCareer,
        liveTurn: { turn: 12 },
        livePacket: homePacket
      })
    ).toEqual({ hasModel: true, hasActivity: true, turnNumber: 12 });
    expect(inspectLiveCareerPresence({ ...noCareer, liveFactors: {} })).toEqual({
      hasModel: false,
      hasActivity: true,
      turnNumber: null
    });
    expect(inspectLiveCareerPresence({ ...noCareer, liveFactors: undefined })).toEqual({
      hasModel: false,
      hasActivity: false,
      turnNumber: null
    });
    expect(inspectLiveCareerPresence({ ...noCareer, liveFactors: false })).toEqual({
      hasModel: false,
      hasActivity: false,
      turnNumber: null
    });
  });
});
