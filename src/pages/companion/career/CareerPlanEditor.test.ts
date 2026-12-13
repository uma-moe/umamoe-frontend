import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import CareerPlanEditor from './CareerPlanEditor.svelte';
import type { CareerPlanRecord, CareerPlanUpsertPayload } from './career-plan-repository';

const mocks = vi.hoisted(() => ({ save: vi.fn(), setVisibility: vi.fn() }));

vi.mock('@/lib/game-data/factors/factors', async () => {
  const fixture = (await import('../../../../tests/fixtures/resources/factors.json')).default;
  const typeOf = (category?: string) =>
    category === 'stats' ? 0 : category === 'aptitude' ? 1 : -1;
  return {
    factorOptions: (category?: string) =>
      category ? fixture.filter((factor) => factor.type === typeOf(category)) : fixture,
    factorMetadata: (id: number) => fixture.find((factor) => Number(factor.id) === id),
    watchFactors: () => () => undefined
  };
});

vi.mock('@/lib/game-data/skills/skills', () => ({
  loadSkills: async () => new Map(),
  skillPointTotal: () => 0
}));

vi.mock('./career-plan-repository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./career-plan-repository')>();
  return {
    ...actual,
    careerPlanRepository: {
      ...actual.careerPlanRepository,
      save: mocks.save,
      setVisibility: mocks.setVisibility
    }
  };
});

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
);

vi.stubGlobal(
  'IntersectionObserver',
  class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): [] {
      return [];
    }
  }
);

const existing: CareerPlanRecord = {
  plan_id: 'plan-1',
  account_id: '900000000001',
  region: 'global',
  name: 'Live plan',
  card_id: 100602,
  scenario_id: 4,
  style: 'senko',
  targets: {
    min_speed: 1000,
    min_stamina: 600,
    min_power: 800,
    min_guts: 400,
    min_wiz: 900,
    skills: { needed: [], nice: [], avoid: [] }
  },
  deck: [{ role: 'train', kind: 'speed', picks: [30028, 30010, 30012], why: 'primary speed' }],
  parents: [{ blue: [10], pink: [110], white: [100060], note: null }],
  note: null,
  visibility: 'private',
  share_id: null,
  share_path: null,
  created_at: '2026-12-08T00:00:00Z',
  updated_at: '2026-12-08T00:00:00Z'
};

function renderEditor(): void {
  render(CareerPlanEditor, {
    accountId: '900000000001',
    region: 'global',
    cardId: 100602,
    scenarioId: 4,
    traineeName: 'Special Week',
    supportCards: [],
    roster: [],
    existing,
    onsaved: () => undefined
  });
}

describe('CareerPlanEditor', () => {
  beforeEach(() => {
    mocks.save.mockReset();
    mocks.setVisibility.mockReset();
  });

  it('shows human-readable spark labels and the white spark the plan already stored', () => {
    renderEditor();

    expect(screen.getByRole('button', { name: 'Wit' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Front Runner' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'nige' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove Tenno Sho (Spring)' })).toBeTruthy();
  });

  it('adds a searched white spark and preserves substitutes and why when saving', async () => {
    mocks.save.mockResolvedValue({ ...existing, parents: existing.parents });
    renderEditor();

    await fireEvent.input(screen.getByLabelText('Add a white spark'), {
      target: { value: 'oka' }
    });
    const add = await screen.findByRole('button', { name: 'Oka Sho' });
    await fireEvent.click(add);

    expect(screen.getByRole('button', { name: 'Remove Oka Sho' })).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', { name: 'Save private' }));

    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
    const [, payload] = mocks.save.mock.calls[0] as [string, CareerPlanUpsertPayload];
    expect(payload.parents[0]?.white).toEqual([100060, 100040]);
    expect(payload.parents[0]?.blue).toEqual([10]);
    expect(payload.parents[0]?.pink).toEqual([110]);
    expect(payload.deck[0]).toEqual({
      role: 'train',
      kind: 'speed',
      picks: [30028, 30010, 30012],
      why: 'primary speed'
    });
  });

  it('drops a white spark when its chip is removed', async () => {
    mocks.save.mockResolvedValue({ ...existing, parents: existing.parents });
    renderEditor();

    await fireEvent.click(screen.getByRole('button', { name: 'Remove Tenno Sho (Spring)' }));
    expect(screen.queryByRole('button', { name: 'Remove Tenno Sho (Spring)' })).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: 'Save private' }));

    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
    const [, payload] = mocks.save.mock.calls[0] as [string, CareerPlanUpsertPayload];
    expect(payload.parents[0]?.white).toEqual([]);
  });
});
