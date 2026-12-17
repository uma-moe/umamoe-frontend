import { describe, expect, it } from 'vitest';
import {
  INITIAL_CAREER_INSPIRATION_STATE,
  selectInspirationPromptView,
  transitionCareerInspiration,
  type CareerInspirationState
} from './career-inspiration';

const available = [31, 55];

describe('career inspiration prompt', () => {
  it('starts with no dismissal or history selection', () => {
    expect(INITIAL_CAREER_INSPIRATION_STATE).toEqual({
      dismissedTurns: new Set(),
      selectedTurn: null
    });
    expect(selectInspirationPromptView(INITIAL_CAREER_INSPIRATION_STATE, available, 31)).toEqual({
      kind: 'current',
      turn: 31
    });
    expect(selectInspirationPromptView(INITIAL_CAREER_INSPIRATION_STATE, available, 55)).toEqual({
      kind: 'current',
      turn: 55
    });
    expect(selectInspirationPromptView(INITIAL_CAREER_INSPIRATION_STATE, available, 36)).toEqual({
      kind: 'hidden'
    });
    expect(selectInspirationPromptView(INITIAL_CAREER_INSPIRATION_STATE, [], 31)).toEqual({
      kind: 'hidden'
    });
    expect(selectInspirationPromptView(INITIAL_CAREER_INSPIRATION_STATE, available, null)).toEqual({
      kind: 'hidden'
    });
  });

  it('dismisses the current turn without blocking the other inspiration turn', () => {
    const dismissed31 = transitionCareerInspiration(INITIAL_CAREER_INSPIRATION_STATE, {
      type: 'dismiss-turn',
      turn: 31
    });
    expect(dismissed31.dismissedTurns.has(31)).toBe(true);
    expect(selectInspirationPromptView(dismissed31, available, 31)).toEqual({ kind: 'hidden' });
    expect(selectInspirationPromptView(dismissed31, available, 55)).toEqual({
      kind: 'current',
      turn: 55
    });
  });

  it('selects a history turn ahead of the current turn and clears it when dismissed', () => {
    const selected = transitionCareerInspiration(INITIAL_CAREER_INSPIRATION_STATE, {
      type: 'select-turn',
      turn: 31
    });
    expect(selectInspirationPromptView(selected, available, 55)).toEqual({
      kind: 'selected',
      turn: 31
    });

    const dismissed = transitionCareerInspiration(selected, {
      type: 'dismiss-turn',
      turn: 31
    });
    expect(dismissed.selectedTurn).toBeNull();
    expect(dismissed.dismissedTurns.has(31)).toBe(true);
    expect(selectInspirationPromptView(dismissed, available, 55)).toEqual({
      kind: 'current',
      turn: 55
    });
  });

  it('shows a dismissed turn again when explicitly selected from history', () => {
    const dismissed = transitionCareerInspiration(INITIAL_CAREER_INSPIRATION_STATE, {
      type: 'dismiss-turn',
      turn: 31
    });
    const selected = transitionCareerInspiration(dismissed, { type: 'select-turn', turn: 31 });

    expect(selected.selectedTurn).toBe(31);
    expect(selectInspirationPromptView(selected, available, 55)).toEqual({
      kind: 'selected',
      turn: 31
    });
  });

  it('toggles the shown turn between dismissed and selected', () => {
    const at31 = selectInspirationPromptView(INITIAL_CAREER_INSPIRATION_STATE, available, 31);
    const dismissed = transitionCareerInspiration(INITIAL_CAREER_INSPIRATION_STATE, {
      type: 'toggle-turn',
      turn: 31,
      shownTurn: at31.kind === 'hidden' ? null : at31.turn
    });
    expect(dismissed.dismissedTurns.has(31)).toBe(true);
    expect(dismissed.selectedTurn).toBeNull();

    const hiddenAt31 = selectInspirationPromptView(dismissed, available, 31);
    const reopened = transitionCareerInspiration(dismissed, {
      type: 'toggle-turn',
      turn: 31,
      shownTurn: hiddenAt31.kind === 'hidden' ? null : hiddenAt31.turn
    });
    expect(reopened.selectedTurn).toBe(31);
    expect(selectInspirationPromptView(reopened, available, 31)).toEqual({
      kind: 'selected',
      turn: 31
    });
  });

  it('resets dismissal and selection on a new run without replacing unchanged state', () => {
    const selected: CareerInspirationState = {
      dismissedTurns: new Set([31]),
      selectedTurn: 55
    };
    expect(transitionCareerInspiration(selected, { type: 'run-reset' })).toBe(
      INITIAL_CAREER_INSPIRATION_STATE
    );
    expect(
      transitionCareerInspiration(INITIAL_CAREER_INSPIRATION_STATE, { type: 'run-reset' })
    ).toBe(INITIAL_CAREER_INSPIRATION_STATE);
  });

  it('returns the same state for no-op selections and dismissals', () => {
    const at31 = transitionCareerInspiration(INITIAL_CAREER_INSPIRATION_STATE, {
      type: 'select-turn',
      turn: 31
    });
    expect(transitionCareerInspiration(at31, { type: 'select-turn', turn: 31 })).toBe(at31);

    const dismissed = transitionCareerInspiration(at31, { type: 'dismiss-turn', turn: 31 });
    expect(transitionCareerInspiration(dismissed, { type: 'dismiss-turn', turn: 31 })).toBe(
      dismissed
    );
  });
});
