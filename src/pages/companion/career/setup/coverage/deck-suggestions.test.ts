import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupportCardPickerOption } from '@/components/pickers/picker-types';
import { computeCardPassiveBonuses, SUPPORT_EFFECT_TRAINING_EFF } from '../../career-race';
import { createEmptyDeckSlots } from '../career-setup-state';
import type { SetupTargetCoverageItem } from '../setup-coverage';
import {
  deckCardCandidates,
  rankDeckSuggestions,
  type DeckCardCandidate
} from './deck-suggestions';
import DeckSuggestions from './DeckSuggestions.svelte';

function target(id: number, label: string): SetupTargetCoverageItem {
  return {
    key: 'skill:' + id,
    skillId: id,
    label,
    parentSlots: [],
    deckCardIds: [],
    eventCardIds: [],
    tier: 'core',
    isGold: false
  };
}

function card(id: number): SupportCardPickerOption {
  return { id: String(id), title: 'Card ' + id, type: 'Speed', rarity: 'SSR' };
}

function passiveAtCap(id: number, training: number) {
  return computeCardPassiveBonuses({
    supportCardId: id,
    effectsData: {
      supportCardId: id,
      rarity: 3,
      effects: [{ effectType: SUPPORT_EFFECT_TRAINING_EFF, values: [training] }],
      uniqueEffect: null
    },
    exp: null,
    limitBreak: 4
  });
}

const groundwork = target(1, 'Groundwork');
const focus = target(2, 'Focus');

function candidate(
  id: number,
  effect: number | null,
  newSkills: SetupTargetCoverageItem[]
): DeckCardCandidate {
  return {
    id,
    card: card(id),
    owned: false,
    passive: effect === null ? null : passiveAtCap(id, effect),
    newSkills,
    eventKeys: new Set(),
    lostSkillsByCard: new Map(),
    parentOnlyCount: 0
  };
}

describe('Suggested support cards', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('matches each new deck skill once, including skills with only a parent spark', () => {
    const targets: SetupTargetCoverageItem[] = [
      { ...groundwork, parentSlots: ['P1'] },
      { ...focus, deckCardIds: [1] },
      target(3, 'Right-Handed ○'),
      { ...target(5, 'Corner Adept'), deckCardIds: [1] },
      { ...target(6, 'Uma Stan'), deckCardIds: [1, 4] }
    ];

    const candidates = deckCardCandidates({
      targets,
      slots: [{ role: 'train', kind: 'speed', supportCardId: 1, substitutes: [], why: null }],
      cards: new Map([1, 2, 3].map((id) => [id, card(id)])),
      hints: new Map([
        [1, [2]],
        [2, [1, 2, 3, 4, 1]],
        [3, [2]]
      ]),
      events: null,
      skills: new Map([[4, { skill_id: 4, name: 'Right-Handed ◎', rarity: 1, icon: 'icon' }]]),
      roster: new Map(),
      passivesFor: (id) => passiveAtCap(id, 10)
    });

    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.id).toBe(2);
    expect(candidates[0]?.parentOnlyCount).toBe(1);
    expect(candidates[0]?.lostSkillsByCard.get(1)).toBe(1);
    expect(candidates[0]?.newSkills.map((hint) => hint.label)).toEqual([
      'Right-Handed ○',
      'Groundwork'
    ]);
  });

  it('suggests a card that only gives a missing skill through its events', () => {
    const candidates = deckCardCandidates({
      targets: [groundwork, focus],
      slots: createEmptyDeckSlots(),
      cards: new Map([2, 3].map((id) => [id, card(id)])),
      hints: new Map([[2, [1]]]),
      events: new Map([
        [2, [2]],
        [3, [2]]
      ]),
      skills: null,
      roster: new Map(),
      passivesFor: () => null
    });

    const sources = candidates.map(({ id, newSkills, eventKeys }) => ({
      id,
      skills: newSkills.map(({ label }) => label),
      events: [...eventKeys]
    }));
    expect(sources).toEqual([
      { id: 2, skills: ['Groundwork', 'Focus'], events: ['skill:2'] },
      { id: 3, skills: ['Focus'], events: ['skill:2'] }
    ]);
  });

  it('keeps every card available when ranking by new skills or training', () => {
    const owned = { ...candidate(1, 10, [groundwork]), owned: true };
    const pool = [
      owned,
      candidate(2, 10, [focus]),
      candidate(3, 20, [focus]),
      candidate(4, 5, [focus]),
      candidate(5, 0, [focus]),
      candidate(6, null, [focus]),
      candidate(7, 5, [groundwork, focus])
    ];

    const skillsFirst = rankDeckSuggestions(pool, 'skills');
    const trainingFirst = rankDeckSuggestions(pool, 'training');

    expect(skillsFirst.map(({ id }) => id)).toEqual([7, 3, 1, 2, 4, 5, 6]);
    expect(trainingFirst.map(({ id }) => id)).toEqual([3, 1, 2, 7, 4, 5, 6]);
  });

  it('expands suggestions inline and keeps the selected order when collapsed', async () => {
    const onChoose = vi.fn();
    const pool = Array.from({ length: 6 }, (_, index) => candidate(index + 1, 15, [focus]));
    pool.push(candidate(7, 5, [groundwork, focus]));
    render(DeckSuggestions, {
      props: {
        suggestions: pool,
        slots: createEmptyDeckSlots(),
        hasRoster: false,
        currentBonuses: new Map(),
        cardShortName: (id) => 'Card ' + id,
        onChoose
      }
    });

    const toggle = screen.getByRole('button', { name: 'Show all 7 suggested cards' });
    expect(screen.getAllByRole('listitem')).toHaveLength(6);
    await fireEvent.click(toggle);
    expect(screen.getAllByRole('listitem')).toHaveLength(7);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    await fireEvent.click(screen.getByRole('button', { name: /^Add Card 7/ }));
    expect(onChoose).toHaveBeenCalledWith(0, 7);
    await fireEvent.click(screen.getByRole('radio', { name: 'New skills' }));
    await fireEvent.click(toggle);
    const preview = screen.getAllByRole('listitem');
    expect(preview).toHaveLength(6);
    expect(preview[0]?.textContent).toContain('Card 7');
  });

  it('shows training first and lets a player prioritize new skills when adding a card', async () => {
    const onChoose = vi.fn();
    render(DeckSuggestions, {
      props: {
        suggestions: [candidate(1, 5, [groundwork, focus]), candidate(2, 15, [focus])],
        slots: createEmptyDeckSlots(),
        hasRoster: true,
        currentBonuses: new Map(),
        cardShortName: (id) => 'Card ' + id,
        onChoose
      }
    });
    const first = screen.getAllByRole('listitem')[0];
    expect(first?.textContent).toContain('Card 2');
    expect(first?.textContent).toContain('+15%');

    await fireEvent.click(screen.getByRole('radio', { name: 'New skills' }));
    expect(screen.getAllByRole('listitem')[0]?.textContent).toContain('Card 1');

    await fireEvent.click(
      screen.getByRole('button', { name: 'Add Card 1 to Borrow, skills: Groundwork, Focus' })
    );
    expect(onChoose).toHaveBeenCalledWith(5, 1);
  });

  it('offers an explicit swap when the deck is full and keeps unknown training distinct from zero', () => {
    const slots = createEmptyDeckSlots().map((slot, index) => ({
      ...slot,
      supportCardId: 100 + index
    }));
    render(DeckSuggestions, {
      props: {
        suggestions: [candidate(1, null, [focus]), candidate(2, 0, [focus])],
        slots,
        hasRoster: false,
        currentBonuses: new Map([[100, passiveAtCap(100, 10)]]),
        cardShortName: (id) => 'Card ' + id,
        onChoose: vi.fn()
      }
    });

    const rows = screen.getAllByRole('listitem');
    expect(rows[0]?.textContent).toContain('+0%');
    expect(rows[1]?.textContent).not.toContain('+0%');
    expect(screen.getByText('Training -10% / Skills +1')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Choose a card to replace/ })).toHaveLength(2);
  });
});
