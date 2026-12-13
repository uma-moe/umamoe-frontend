import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import CareerPlanSurface from './CareerPlanSurface.svelte';
import type { CareerDraftRecommendation } from './career-draft-repository';
import type { CareerPlanRecord } from './career-plan-repository';

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  save: vi.fn(),
  setVisibility: vi.fn(),
  shared: vi.fn()
}));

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
      list: mocks.list,
      save: mocks.save,
      setVisibility: mocks.setVisibility,
      shared: mocks.shared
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

if (typeof HTMLDialogElement !== 'undefined') {
  HTMLDialogElement.prototype.showModal ??= function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function close() {
    this.removeAttribute('open');
  };
}

const emptyDraft: CareerDraftRecommendation = {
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
  inventory_state: 'none',
  stale: false,
  warnings: []
};

const savedPlan: CareerPlanRecord = {
  plan_id: 'plan-1',
  account_id: '900000000001',
  region: 'global',
  name: 'CM Mile',
  card_id: 105901,
  scenario_id: 4,
  style: 'senko',
  targets: {
    min_speed: 1200,
    min_stamina: 700,
    min_power: 900,
    min_guts: 500,
    min_wiz: 1000,
    skills: { needed: [], nice: [], avoid: [] }
  },
  deck: [{ role: 'train', kind: 'speed', picks: [30028, 30010], why: 'core speed' }],
  parents: [{ blue: [10], pink: [110], white: [], note: 'mile' }],
  note: 'saved note',
  visibility: 'private',
  share_id: null,
  share_path: null,
  created_at: '2026-12-08T00:00:00Z',
  updated_at: '2026-12-08T00:00:00Z'
};

describe('CareerPlanSurface', () => {
  beforeEach(() => {
    mocks.list.mockReset();
    mocks.save.mockReset();
    mocks.setVisibility.mockReset();
    mocks.shared.mockReset();
    mocks.list.mockResolvedValue([]);
  });

  it('opens the deck editor when the draft has no plan', () => {
    render(CareerPlanSurface, {
      accountId: '900000000001',
      region: 'global',
      draft: emptyDraft,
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
      draft: emptyDraft,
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

  it('loads the saved plan for editing without wiping its name or deck and supports immediate sharing', async () => {
    mocks.list.mockResolvedValue([savedPlan]);
    mocks.setVisibility.mockResolvedValue({
      ...savedPlan,
      visibility: 'public',
      share_id: 'share12345678901',
      share_path: '/career-plans/share12345678901'
    });
    const onchanged = vi.fn();

    render(CareerPlanSurface, {
      accountId: '900000000001',
      region: 'global',
      draft: {
        ...emptyDraft,
        plan_id: 'plan-1',
        name: 'CM Mile',
        source: 'own',
        owner_account_id: '900000000001',
        can_edit: true,
        targets: savedPlan.targets,
        slots: [
          {
            role: 'train',
            kind: 'speed',
            why: 'core speed',
            pick: { support_card_id: 30028, owned: true, limit_break: 4, level: 50 },
            missing: []
          }
        ]
      },
      traineeName: 'Curren Chan',
      supportCards: [],
      supportCardName: (id: number) => `Support ${id}`,
      roster: [],
      onchanged
    });

    const shareButton = await screen.findByRole('button', { name: 'Share' });
    await fireEvent.click(shareButton);
    await waitFor(() =>
      expect(mocks.setVisibility).toHaveBeenCalledWith('900000000001', 'plan-1', 'public')
    );
    expect(onchanged).toHaveBeenCalledTimes(1);

    await fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const nameInput = (await screen.findByLabelText('Name')) as HTMLInputElement;
    expect(nameInput.value).toBe('CM Mile');
  });
});
