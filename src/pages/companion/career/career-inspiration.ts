export const INSPIRATION_TURNS = [31, 55] as const;

export type InspirationPromptView =
  { kind: 'hidden' } | { kind: 'current'; turn: number } | { kind: 'selected'; turn: number };

export interface CareerInspirationState {
  dismissedTurns: ReadonlySet<number>;
  selectedTurn: number | null;
}

export type CareerInspirationEvent =
  | { type: 'run-reset' }
  | { type: 'select-turn'; turn: number }
  | { type: 'dismiss-turn'; turn: number }
  | { type: 'toggle-turn'; turn: number; shownTurn: number | null };

export const INITIAL_CAREER_INSPIRATION_STATE: CareerInspirationState = {
  dismissedTurns: new Set<number>(),
  selectedTurn: null
};

function dismissInspirationTurn(
  state: CareerInspirationState,
  turn: number
): CareerInspirationState {
  const selectedTurn = state.selectedTurn === turn ? null : state.selectedTurn;
  if (state.dismissedTurns.has(turn) && selectedTurn === state.selectedTurn) return state;

  const dismissedTurns = new Set(state.dismissedTurns);
  dismissedTurns.add(turn);
  return { dismissedTurns, selectedTurn };
}

export function transitionCareerInspiration(
  state: CareerInspirationState,
  event: CareerInspirationEvent
): CareerInspirationState {
  switch (event.type) {
    case 'run-reset':
      return state.dismissedTurns.size === 0 && state.selectedTurn === null
        ? state
        : INITIAL_CAREER_INSPIRATION_STATE;
    case 'select-turn':
      return event.turn === state.selectedTurn ? state : { ...state, selectedTurn: event.turn };
    case 'dismiss-turn':
      return dismissInspirationTurn(state, event.turn);
    case 'toggle-turn':
      if (event.shownTurn === event.turn) return dismissInspirationTurn(state, event.turn);
      return event.turn === state.selectedTurn ? state : { ...state, selectedTurn: event.turn };
  }
}

export function selectInspirationPromptView(
  state: CareerInspirationState,
  availableTurns: readonly number[],
  currentTurn: number | null
): InspirationPromptView {
  if (currentTurn === null || availableTurns.length === 0) return { kind: 'hidden' };

  if (state.selectedTurn !== null && availableTurns.includes(state.selectedTurn)) {
    return { kind: 'selected', turn: state.selectedTurn };
  }

  const currentIsInspiration = (INSPIRATION_TURNS as readonly number[]).includes(currentTurn);
  if (
    currentIsInspiration &&
    availableTurns.includes(currentTurn) &&
    !state.dismissedTurns.has(currentTurn)
  ) {
    return { kind: 'current', turn: currentTurn };
  }

  return { kind: 'hidden' };
}
