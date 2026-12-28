import { describe, expect, it } from 'vitest';
import {
  createEmptyDeckData,
  createEmptySkillListData,
  createEmptyUmaRecord,
  type SetupSkillListRecord
} from '../setup-library';
import {
  coreFrequency,
  deckDescription,
  duplicateCareer,
  itemSummary,
  previewNames,
  visibleNames
} from './library-items';

const catalog = new Map(
  ['Groundwork', 'Top Runner', 'Focus', 'Corner Adept'].map((name, index) => {
    const id = index + 1;
    return [id, { name, skill_id: id, icon: 'same-icon', rarity: 1 }];
  })
);

const list: SetupSkillListRecord = {
  ...createEmptySkillListData(),
  name: 'First',
  id: 'first',
  builtIn: false,
  updatedAt: '2026-01-01',
  core: [1, 2],
  bonus: [3],
  block: [4]
};

describe('Setup library summaries', () => {
  it('summarizes the actual support types and keeps empty slots visible', () => {
    const deck = createEmptyDeckData();
    const selected = [3, null, null, null, null, 5];
    deck.slots = deck.slots.map((slot, index) => ({
      ...slot,
      supportCardId: selected[index] ?? null
    }));
    const cards = new Map([
      [3, { id: '3', title: 'Kitasan Black', type: 'Speed', rarity: 'SSR' }],
      [5, { id: '5', title: 'Fine Motion', type: 'Wit', rarity: 'SSR' }]
    ] as const);

    expect(deckDescription(deck, cards)).toBe('1 Speed / 1 Wit / 2/6 cards');
    expect(deckDescription(deck, new Map())).toBe('2/6 cards');
  });

  it('leads with distinctive core skills without changing priority order', () => {
    const similar = { ...list, id: 'second', core: [1, 3] };
    const frequency = coreFrequency([list, similar]);

    const names = previewNames({ list, frequency, catalog, term: '' });

    expect(names).toEqual(['Top Runner', 'Groundwork']);
    expect(list.core).toEqual([1, 2]);
  });

  it.each([
    ['focus', 'Good / Focus'],
    ['corner', 'Skip / Corner Adept']
  ])('shows the priority of a match for %s', (term, label) => {
    const names = previewNames({ list, catalog, frequency: new Map(), term });
    expect(names).toEqual([label]);
  });

  it('keeps complete names and reserves space for the hidden count', () => {
    const names = ['A', 'BBB', 'Longer name'];
    const measure = (text: string) => text.length;
    expect(visibleNames(names, 18, measure)).toEqual({ text: 'A, BBB', remaining: 1 });
    expect(visibleNames(names, 30, measure)).toEqual({ text: names.join(', '), remaining: 0 });
  });

  it('does not repeat a trainee already named in the setup title', () => {
    const record = createEmptyUmaRecord('global', {
      cardId: 100101,
      name: 'Agnes Digital Setup',
      style: 'nige'
    });
    const summary = itemSummary({ kind: 'umas', record }, () => 'Agnes Digital');
    expect(summary).toBe('Ace run / Front Runner');
  });
});

describe('duplicateCareer', () => {
  it('starts as a private career with no link to the original account plan', () => {
    const original = createEmptyUmaRecord('global', {
      name: 'Mile Ace',
      remotePlanId: 'plan-1',
      remoteAccountId: 'account-1',
      visibility: 'unlisted',
      shareId: 'share-1',
      sharePath: '/career-plans/share-1'
    });

    const copy = duplicateCareer(original, [original]);

    expect(copy.id).not.toBe(original.id);
    expect(copy).toMatchObject({
      name: 'Mile Ace (Copy)',
      remotePlanId: null,
      remoteAccountId: undefined,
      visibility: 'private',
      shareId: null,
      sharePath: null
    });
  });

  it('numbers repeated copies, including a copy of a copy', () => {
    const original = createEmptyUmaRecord('global', { name: 'Mile Ace' });
    const first = duplicateCareer(original, [original]);
    const second = duplicateCareer(original, [original, first]);
    const third = duplicateCareer(first, [original, first, second]);

    expect([first.name, second.name, third.name]).toEqual([
      'Mile Ace (Copy)',
      'Mile Ace (Copy 2)',
      'Mile Ace (Copy 3)'
    ]);
  });

  it('keeps the copy suffix when the original name is at the length limit', () => {
    const original = createEmptyUmaRecord('global', { name: 'A'.repeat(64) });
    const copy = duplicateCareer(original, [original]);

    expect(copy.name).toBe('A'.repeat(57) + ' (Copy)');
  });
});
