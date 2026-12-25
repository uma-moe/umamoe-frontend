import type { LiveCareerPhaseName } from './companion-live-state';

// runId is the game's id for one career. It is null when the frame does not carry one.
export interface CareerSessionFrame {
  cardId: number;
  turn: number;
  runId: number | null;
}

export type CareerSessionState =
  { kind: 'none' } | { kind: 'finished'; finishedCardId: number; finishedRunId: number | null };

export type CareerSessionEvent =
  | { type: 'run-frame' }
  | { type: 'career-finished'; cardId: number; runId: number | null }
  | { type: 'cleared' };

export const INITIAL_CAREER_SESSION: CareerSessionState = { kind: 'none' };

export function isCareerSessionFinished(state: CareerSessionState): boolean {
  return state.kind === 'finished';
}

export function isLateCareerSessionFrame(
  state: CareerSessionState,
  { cardId, turn, runId }: CareerSessionFrame
): boolean {
  if (state.kind !== 'finished' || turn <= 1) return false;

  // Idle training delivers a whole career at its last turn, so only the run id tells two apart.
  const isAnotherRun =
    runId !== null && state.finishedRunId !== null && runId !== state.finishedRunId;
  if (isAnotherRun) return false;

  return cardId === 0 || cardId === state.finishedCardId;
}

export function isSkillBuyingPhase(phase: LiveCareerPhaseName | undefined): boolean {
  return phase === 'pre_complete' || phase === 'skills_shop';
}

export interface LiveCareerPresenceInput {
  liveTurn: { turn: number } | null;
  livePacket: { kind: 'home' | 'event' | 'static'; turn: number } | null;
  livePhase: { phase: LiveCareerPhaseName } | null;
  liveSkillShopOverlay: { turn: number } | null;
  liveFactors: unknown;
}

export interface LiveCareerPresence {
  hasModel: boolean;
  hasActivity: boolean;
  turnNumber: number | null;
}

export function inspectLiveCareerPresence(input: LiveCareerPresenceInput): LiveCareerPresence {
  const packetTurn =
    input.livePacket !== null && input.livePacket.kind !== 'static' && input.livePacket.turn > 0
      ? input.livePacket.turn
      : null;

  // Independent Training sends no turn or packet before the skill shop, only a phase with skill data.
  const skillShop = isSkillBuyingPhase(input.livePhase?.phase) ? input.liveSkillShopOverlay : null;

  return {
    hasModel: input.liveTurn !== null || input.livePacket !== null || skillShop !== null,
    hasActivity:
      input.liveTurn !== null ||
      packetTurn !== null ||
      skillShop !== null ||
      Boolean(input.liveFactors),
    turnNumber: packetTurn ?? input.liveTurn?.turn ?? skillShop?.turn ?? null
  };
}

export function readCareerSessionState(value: unknown): CareerSessionState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return INITIAL_CAREER_SESSION;
  }

  const record = value as Record<string, unknown>;
  if (record.kind === 'none') return INITIAL_CAREER_SESSION;
  if (
    record.kind === 'finished' &&
    typeof record.finishedCardId === 'number' &&
    Number.isFinite(record.finishedCardId)
  ) {
    const finishedRunId =
      typeof record.finishedRunId === 'number' && Number.isFinite(record.finishedRunId)
        ? Math.trunc(record.finishedRunId)
        : null;

    return {
      kind: 'finished',
      finishedCardId: Math.trunc(record.finishedCardId),
      finishedRunId
    };
  }
  return INITIAL_CAREER_SESSION;
}

export function transitionCareerSession(
  state: CareerSessionState,
  event: CareerSessionEvent
): CareerSessionState {
  switch (event.type) {
    case 'run-frame':
    case 'cleared':
      return state.kind === 'none' ? state : INITIAL_CAREER_SESSION;
    case 'career-finished':
      return { kind: 'finished', finishedCardId: event.cardId, finishedRunId: event.runId };
  }
}
