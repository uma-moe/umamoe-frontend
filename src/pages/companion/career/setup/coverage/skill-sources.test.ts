import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computeSetupTargetCoverage } from '../setup-coverage';
import SkillSources from './SkillSources.svelte';

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(640);
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(216);
  const bounds = [new DOMRect(0, 0, 640, 216)];
  const rects = Object.assign(bounds, { item: (index: number) => bounds[index] ?? null });
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue(rects);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function renderSources(
  hints: Map<number, number[]> | null,
  events: Map<number, number[]> | null = new Map([[30001, []]])
) {
  const coverage = computeSetupTargetCoverage({
    coreSkillIds: [201601, 201611],
    bonusSkillIds: [],
    whiteFactorIds: [],
    slot1: null,
    slot2: null,
    deckSlots: [{ role: 'train', kind: 'speed', supportCardId: 30001, substitutes: [], why: null }],
    supportCardHintSkills: hints,
    supportCardEventSkills: events,
    skillCatalog: null
  });
  const onNavigate = vi.fn();

  render(SkillSources, {
    props: { coverage, catalog: null, supportCardName: () => 'Tokai Teio', onNavigate }
  });

  return onNavigate;
}

describe('Skill sources', () => {
  it('shows gaps first and filters out targets with deck hints', async () => {
    renderSources(new Map([[30001, [201601]]]));
    const summary = screen.getByRole('button', { name: 'Skill sources' });
    expect(summary.textContent).toContain('1 missing');

    await fireEvent.click(summary);
    const table = within(await screen.findByRole('table', { name: 'Skill sources by target' }));
    await table.findByText('Groundwork');
    const rows = table.getAllByRole('row');

    expect(rows[1]?.textContent).toContain('Tail Held High');
    expect(rows[2]?.textContent).toContain('Tokai Teio');

    await fireEvent.click(screen.getByRole('radio', { name: 'Missing' }));

    expect(table.queryByText('Groundwork')).toBeNull();
    expect(table.getByText('Tail Held High')).toBeTruthy();
  });

  it('marks a deck card that only gives the target through its events', async () => {
    renderSources(new Map([[30001, [201601]]]), new Map([[30001, [201611]]]));
    const summary = screen.getByRole('button', { name: 'Skill sources' });
    expect(summary.textContent).toContain('2/2 found');

    await fireEvent.click(summary);
    const table = within(await screen.findByRole('table', { name: 'Skill sources by target' }));
    await table.findByText('Groundwork');

    const eventRow = table.getByRole('row', { name: /Tail Held High/ });
    const hintRow = table.getByRole('row', { name: /Groundwork/ });
    expect(eventRow.textContent).toContain('Tokai Teio (event)');
    expect(hintRow.textContent).not.toContain('(event)');
  });

  it('keeps unmatched targets unknown when a deck card has no event data', async () => {
    renderSources(new Map([[30001, [201601]]]), new Map());
    const summary = screen.getByRole('button', { name: 'Skill sources' });
    expect(summary.textContent).toContain('1 unknown');

    await fireEvent.click(summary);

    expect(
      await screen.findByText('Event skills are unknown for some cards in this deck.')
    ).toBeTruthy();
  });

  it('labels offline hints as unknown and opens the relevant editor', async () => {
    const onNavigate = renderSources(null);
    const summary = screen.getByRole('button', { name: 'Skill sources' });
    expect(summary.textContent).toContain('2 unknown');

    await fireEvent.click(summary);
    await fireEvent.click(await screen.findByRole('button', { name: 'Edit deck' }));

    expect(onNavigate).toHaveBeenCalledWith('deck');
    expect(summary.getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps target names and sources together in a phone dock', async () => {
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(254);
    renderSources(new Map([[30001, [201601]]]));

    await fireEvent.click(screen.getByRole('button', { name: 'Skill sources' }));
    const table = within(await screen.findByRole('table', { name: 'Skill sources by target' }));
    await table.findByText('Groundwork');

    expect(table.getAllByRole('columnheader')).toHaveLength(2);
    expect(table.getByRole('row', { name: /Groundwork/ }).textContent).toContain('Deck');
    expect(table.getByRole('row', { name: /Tail Held High/ }).textContent).toContain('Missing');
  });
});
