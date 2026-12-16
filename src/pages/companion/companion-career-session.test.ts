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

describe('career session state machine', () => {
  it('starts with no finished marker and records a finished career', () => {
    expect(INITIAL_CAREER_SESSION).toEqual({ kind: 'none' });

    const finished = transitionCareerSession(INITIAL_CAREER_SESSION, {
      type: 'career-finished',
      cardId: 100601
    });
    expect(finished).toEqual({ kind: 'finished', finishedCardId: 100601 });
    expect(isCareerSessionFinished(finished)).toBe(true);
    expect(isCareerSessionFinished(INITIAL_CAREER_SESSION)).toBe(false);
  });

  it('clears the finished marker on a new run frame or clear', () => {
    const finished = transitionCareerSession(INITIAL_CAREER_SESSION, {
      type: 'career-finished',
      cardId: 100601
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
    const finished: CareerSessionState = { kind: 'finished', finishedCardId: 100601 };

    expect(isLateCareerSessionFrame({ kind: 'none' }, 100601, 78)).toBe(false);
    expect(isLateCareerSessionFrame(finished, 100601, 78)).toBe(true);
    expect(isLateCareerSessionFrame(finished, 0, 78)).toBe(true);
    expect(isLateCareerSessionFrame(finished, 100601, 1)).toBe(false);
    expect(isLateCareerSessionFrame(finished, 100602, 78)).toBe(false);
  });

  it('reads mirrored session state and falls back to none for missing or malformed values', () => {
    expect(readCareerSessionState({ kind: 'finished', finishedCardId: 100601 })).toEqual({
      kind: 'finished',
      finishedCardId: 100601
    });
    expect(readCareerSessionState({ kind: 'finished', finishedCardId: 100601.9 })).toEqual({
      kind: 'finished',
      finishedCardId: 100601
    });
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
  it('keeps the career model separate from page activity and turn number', () => {
    const staticPacket = { kind: 'static' as const, turn: 0 };
    const homePacket = { kind: 'home' as const, turn: 12 };

    expect(
      inspectLiveCareerPresence({ liveTurn: null, livePacket: null, liveFactors: null })
    ).toEqual({ hasModel: false, hasActivity: false, turnNumber: null });
    expect(
      inspectLiveCareerPresence({ liveTurn: null, livePacket: staticPacket, liveFactors: null })
    ).toEqual({ hasModel: true, hasActivity: false, turnNumber: null });
    expect(
      inspectLiveCareerPresence({
        liveTurn: { turn: 7 },
        livePacket: staticPacket,
        liveFactors: null
      })
    ).toEqual({ hasModel: true, hasActivity: true, turnNumber: 7 });
    expect(
      inspectLiveCareerPresence({ liveTurn: null, livePacket: homePacket, liveFactors: null })
    ).toEqual({ hasModel: true, hasActivity: true, turnNumber: 12 });
    expect(
      inspectLiveCareerPresence({
        liveTurn: { turn: 12 },
        livePacket: homePacket,
        liveFactors: null
      })
    ).toEqual({ hasModel: true, hasActivity: true, turnNumber: 12 });
    expect(
      inspectLiveCareerPresence({ liveTurn: null, livePacket: null, liveFactors: {} })
    ).toEqual({ hasModel: false, hasActivity: true, turnNumber: null });
    expect(
      inspectLiveCareerPresence({ liveTurn: null, livePacket: null, liveFactors: undefined })
    ).toEqual({ hasModel: false, hasActivity: false, turnNumber: null });
    expect(
      inspectLiveCareerPresence({ liveTurn: null, livePacket: null, liveFactors: false })
    ).toEqual({ hasModel: false, hasActivity: false, turnNumber: null });
  });
});
