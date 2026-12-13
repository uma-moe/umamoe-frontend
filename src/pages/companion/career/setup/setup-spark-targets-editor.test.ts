import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyParentData, type SetupParentData } from './setup-library';
import SetupSparkTargetsEditor from './SetupSparkTargetsEditor.svelte';

vi.mock(import('@/lib/game-data/factors/factors'), async (load) => {
  const actual = await load();
  const factors = [
    { id: '1006010', text: 'Triumphant Pulse', type: 5 },
    { id: '1006020', text: 'Festive Miracle', type: 5 },
    { id: '201600', text: 'Groundwork', type: 3 },
    { id: '201320', text: 'Pace Chaser Corners', type: 3 },
    { id: '200430', text: 'Focus', type: 3 }
  ];

  return {
    ...actual,
    watchFactors: () => () => undefined,
    loadFactorArtwork: async () => undefined,
    factorMetadata: (id) => factors.find((factor) => Number(factor.id) === id),
    factorOptions: (category) => {
      if (category === 'unique') return factors.filter((factor) => factor.type === 5);
      return category ? [] : factors;
    }
  };
});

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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function renderSparks(defaultSkillListId: string | null) {
  const data = { ...createEmptyParentData(), blue: [10], pink: [320], white: [200430] };
  const skillCatalog = new Map([
    [201322, { skill_id: 201322, name: 'Pace Chaser Corners ○', rarity: 1, icon: 'skill' }],
    [201321, { skill_id: 201321, name: 'Pace Chaser Corners ◎', rarity: 1, icon: 'skill' }]
  ]);

  const skillListOptions = [
    { id: 'custom', name: 'My list', skillIds: [12345] },
    { id: 'pace', name: 'Pace loop', skillIds: [201322, 201321, 201601, 200431] }
  ];
  const onChange = vi.fn((update: (current: SetupParentData) => SetupParentData) => update(data));

  const { rerender } = render(SetupSparkTargetsEditor, {
    props: {
      compact: true,
      runGoal: 'loop',
      name: 'Pace targets',
      data,
      characterOptions: [
        { id: '100601', name: 'Oguri Cap', subtitle: 'Original' },
        { id: '100602', name: 'Oguri Cap', subtitle: 'Christmas' }
      ],
      defaultSkillListId,
      skillCatalog,
      skillListOptions,
      onChange
    }
  });

  return { data, onChange, rerender };
}

describe('Spark target editor', () => {
  it('adds missing matches once, combining skill levels and resolving built-in skills absent from the catalog', async () => {
    const { data, onChange, rerender } = renderSparks('pace');
    const add = screen.getByRole('button', { name: 'Add 2 matches' });
    expect(onChange).not.toHaveBeenCalled();

    await fireEvent.click(add);

    const updated = onChange.mock.results[0]?.value;
    expect(updated).toEqual({ ...data, white: [200430, 201320, 201600] });

    await rerender({ data: updated });
    expect(screen.getByRole('button', { name: 'All added' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('button', { name: 'Remove Groundwork' }).hasAttribute('disabled')).toBe(
      false
    );
  });

  it('leaves the list unselected for a plan without skills', () => {
    renderSparks(null);

    expect(screen.getByRole('combobox', { name: 'Skill list' }).textContent).toContain(
      'Choose a skill list'
    );
    expect(screen.getByRole('button', { name: 'Add matches' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('button', { name: 'Add white' }).hasAttribute('disabled')).toBe(false);
  });

  it('distinguishes no matches from importing all available matches', () => {
    renderSparks('custom');

    expect(screen.getByRole('button', { name: 'No matches' }).hasAttribute('disabled')).toBe(true);
  });

  it('changes the priority independently of existing targets in compact mode', async () => {
    const { data, onChange } = renderSparks('pace');

    await fireEvent.click(screen.getByRole('radio', { name: 'Whites' }));

    expect(onChange.mock.results[0]?.value).toEqual({ ...data, priority: 'whites' });
  });

  it('finds an inherited unique by parent or outfit and stores its exact green factor', async () => {
    // The virtual list needs a viewport and a visible popover in jsdom.
    const rect = new DOMRect(0, 0, 420, 220);
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue(
      Object.assign([rect], { item: () => rect })
    );
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(rect.width);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(rect.height);

    const matches = Element.prototype.matches;
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector) {
      return selector === ':popover-open'
        ? this.hasAttribute('popover')
        : matches.call(this, selector);
    });

    const { data, onChange, rerender } = renderSparks('pace');
    const search = screen.getByRole('combobox', { name: 'Add green spark' });

    await fireEvent.input(search, { target: { value: 'oguri cap' } });
    expect(await screen.findAllByRole('option')).toHaveLength(2);

    await fireEvent.input(search, { target: { value: 'christmas' } });
    const selection = await screen.findByRole('option', { name: /Festive Miracle/ });
    expect(screen.queryByRole('option', { name: /Triumphant Pulse/ })).toBeNull();
    await fireEvent.click(selection);

    const updated = onChange.mock.results[0]?.value;
    expect(updated).toEqual({ ...data, green: [1006020] });
    await rerender({ data: updated });
    expect(screen.getByText('Oguri Cap / Christmas')).toBeTruthy();

    await fireEvent.input(search, { target: { value: 'pulse' } });
    expect(await screen.findByRole('option', { name: /Triumphant Pulse/ })).toBeTruthy();
    await fireEvent.input(search, { target: { value: 'festive' } });
    expect(screen.queryByRole('option', { name: /Festive Miracle/ })).toBeNull();
  });

  it('removes just the selected unique from a saved plan', async () => {
    const { data, rerender } = renderSparks('pace');
    const saved = { ...data, green: [1006010, 1006020] };
    const onChange = vi.fn((update: (current: SetupParentData) => SetupParentData) =>
      update(saved)
    );
    await rerender({ data: saved, onChange });

    await fireEvent.click(screen.getByRole('button', { name: 'Remove Festive Miracle' }));

    expect(onChange.mock.results[0]?.value).toEqual({ ...data, green: [1006010] });
  });
});
