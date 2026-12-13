import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import DeckSkillCoverage from './DeckSkillCoverage.svelte';
import { computeSetupTargetCoverage } from './setup-coverage';

function renderCoverage(names: string[]) {
  const skillCatalog = new Map(
    names.map((name, index) => {
      const id = index + 1;
      return [id, { skill_id: id, name, rarity: 1, icon: 'skill' }];
    })
  );
  const coverage = computeSetupTargetCoverage({
    coreSkillIds: [...skillCatalog.keys()],
    bonusSkillIds: [],
    whiteFactorIds: [],
    slot1: null,
    slot2: null,
    deckSlots: [],
    supportCardHintSkills: null,
    skillCatalog
  });

  render(DeckSkillCoverage, { props: { coverage } });
}

describe('Deck hint coverage', () => {
  it('allows the full list of missing hints to be inspected and collapsed', async () => {
    const names = Array.from({ length: 15 }, (_, index) => 'Target ' + (index + 1));
    renderCoverage(names);
    const more = screen.getByRole('button', { name: 'Show all 15 skills' });
    expect(screen.getAllByRole('listitem')).toHaveLength(6);
    expect(screen.queryByText('Target 15')).toBeNull();

    await fireEvent.click(more);
    expect(screen.getAllByRole('listitem')).toHaveLength(15);

    await fireEvent.click(screen.getByRole('button', { name: 'Show less (skills)' }));
    expect(screen.queryByText('Target 15')).toBeNull();
  });

  it('only offers expansion when the missing skills exceed the preview', () => {
    renderCoverage(['Focus', 'Groundwork']);

    expect(screen.getByText('Groundwork')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Show all/ })).toBeNull();
  });
});
