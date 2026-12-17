export type CareerSessionState = { kind: 'none' } | { kind: 'finished'; finishedCardId: number };

export type CareerSessionEvent =
  { type: 'run-frame' } | { type: 'career-finished'; cardId: number } | { type: 'cleared' };

export const INITIAL_CAREER_SESSION: CareerSessionState = { kind: 'none' };

export function isCareerSessionFinished(state: CareerSessionState): boolean {
  return state.kind === 'finished';
}

export function isLateCareerSessionFrame(
  state: CareerSessionState,
  cardId: number,
  turn: number
): boolean {
  if (state.kind !== 'finished' || turn <= 1) return false;
  return cardId === 0 || cardId === state.finishedCardId;
}

export interface LiveCareerPresenceInput {
  liveTurn: { turn: number } | null;
  livePacket: { kind: 'home' | 'event' | 'static'; turn: number } | null;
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

  return {
    hasModel: input.liveTurn !== null || input.livePacket !== null,
    hasActivity: input.liveTurn !== null || packetTurn !== null || Boolean(input.liveFactors),
    turnNumber: packetTurn ?? input.liveTurn?.turn ?? null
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
    return { kind: 'finished', finishedCardId: Math.trunc(record.finishedCardId) };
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
      return { kind: 'finished', finishedCardId: event.cardId };
  }
}
