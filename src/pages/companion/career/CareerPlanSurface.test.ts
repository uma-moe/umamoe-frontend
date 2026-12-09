import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/svelte';
import CareerPlanSurface from './CareerPlanSurface.svelte';
import type { CareerDraftRecommendation } from './career-draft-repository';

vi.mock('@/lib/game-data/factors/factors', () => ({
  factorOptions: () => [],
  factorMetadata: () => undefined,
  watchFactors: () => () => undefined
}));

vi.mock('@/lib/game-data/skills/skills', () => ({
  loadSkills: async () => new Map(),
  skillPointTotal: () => 0
}));

vi.mock('./career-plan-repository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./career-plan-repository')>();
  return {
    ...actual,
    careerPlanRepository: {
      list: async () => [],
      save: async () => ({}),
      setVisibility: async () => ({})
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

const draft: CareerDraftRecommendation = {
  plan_id: null,
  name: null,
  source: 'none',
  owner_account_id: null,
  share_id: null,
  can_edit: false,
  card_id: 105901,
  scenario_id: 4,
  style: 'senko',
  targets: {
    min_speed: 0,
    min_stamina: 0,
    min_power: 0,
    min_guts: 0,
    min_wiz: 0,
    skills: { needed: [], nice: [], avoid: [] }
  },
  parent_targets: [],
  note: null,
  slots: [],
  missing: [],
  friend_candidates: [],
  schedule: null,
  warnings: []
} as unknown as CareerDraftRecommendation;

describe('CareerPlanSurface', () => {
  it('opens the deck editor when the draft has no plan', () => {
    render(CareerPlanSurface, {
      accountId: '900000000001',
      region: 'global',
      draft,
      traineeName: 'Curren Chan',
      supportCards: [],
      supportCardName: (id: number) => `Support ${id}`,
      roster: []
    });

    expect(screen.getByText('Parent sparks')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save private' })).toBeTruthy();
  });

  it('keeps the card catalogue closed until a slot asks for it', async () => {
    render(CareerPlanSurface, {
      accountId: '900000000001',
      region: 'global',
      draft,
      traineeName: 'Curren Chan',
      supportCards: [],
      supportCardName: (id: number) => `Support ${id}`,
      roster: []
    });

    expect(screen.queryByText(/pick a support card/)).toBeNull();

    const picks = screen.getAllByRole('button', { name: 'Pick' });
    await fireEvent.click(picks[0]!);

    expect(screen.getByText('Slot 1: pick a support card')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText(/pick a support card/)).toBeNull();
  });
});
