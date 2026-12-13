import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import type { RaceBadgeData, RaceScheduleYear } from '@/components/game/race-types';
import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
import type { SkillData } from '@/lib/game-data/skills/skills';
import { setVirtualScrolling } from '@/stores/virtual-scrolling';
import { buildDraftOptimizerPath } from '../career-draft-pricing';
import type { CareerDraftRecommendation } from '../career-draft-repository';
import type { CareerPlanRecord, CareerPlanUpsertPayload } from '../career-plan-repository';
import {
  DECLARATION_STORAGE_KEY,
  createEmptyPlanDraft,
  hydratePlanDraft,
  planDraftToTargetsPayload,
  scheduleSelectedKeys,
  toggleCalendarScheduleEntry
} from './career-setup-state';
import CareerSetupShell from './CareerSetupShell.svelte';

const mocks = vi.hoisted(() => ({
  getDraft: vi.fn(),
  planList: vi.fn(),
  planSave: vi.fn(),
  planSetVisibility: vi.fn(),
  scheduleList: vi.fn(),
  scheduleSave: vi.fn(),
  loadSkills: vi.fn(),
  loadRaceProgramLookup: vi.fn(),
  loadRaceSchedule: vi.fn(),
  loadSetupCmSkills: vi.fn()
}));

vi.mock('./setup-cm-skills', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./setup-cm-skills')>();
  return {
    ...actual,
    loadSetupCmSkills: mocks.loadSetupCmSkills
  };
});

vi.mock('../career-draft-repository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../career-draft-repository')>();
  return {
    ...actual,
    careerDraftRepository: {
      getDraft: mocks.getDraft
    }
  };
});

vi.mock('../career-plan-repository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../career-plan-repository')>();
  return {
    ...actual,
    careerPlanRepository: {
      ...actual.careerPlanRepository,
      list: mocks.planList,
      save: mocks.planSave,
      setVisibility: mocks.planSetVisibility
    }
  };
});

vi.mock('../race-schedule-repository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../race-schedule-repository')>();
  return {
    ...actual,
    raceScheduleRepository: {
      ...actual.raceScheduleRepository,
      list: mocks.scheduleList,
      save: mocks.scheduleSave
    }
  };
});

vi.mock('@/lib/game-data/factors/factors', async () => {
  const fixture = (await import('../../../../../tests/fixtures/resources/factors.json')).default;
  const typeOf = (category?: string) =>
    category === 'stats' ? 0 : category === 'aptitude' ? 1 : -1;
  return {
    factorOptions: (category?: string) =>
      category ? fixture.filter((factor) => factor.type === typeOf(category)) : fixture,
    factorMetadata: (id: number) => fixture.find((factor) => Number(factor.id) === id),
    factorImage: () => undefined,
    loadFactorArtwork: async () => undefined,
    watchFactors: () => () => undefined
  };
});

vi.mock('@/lib/game-data/skills/skills', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/game-data/skills/skills')>();
  return {
    ...actual,
    loadSkills: mocks.loadSkills
  };
});

vi.mock('@/lib/game-data/racing/races', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/game-data/racing/races')>();
  return {
    ...actual,
    loadRaceProgramLookup: mocks.loadRaceProgramLookup,
    loadRaceSchedule: mocks.loadRaceSchedule
  };
});

vi.mock('@/components/parent-picker/parent-picker-sources.svelte', () => ({
  ParentPickerSources: class {
    veterans: Record<string, unknown[]> = {};
    errors: Record<string, string> = {};
    characters = new Map();
    engine = null;
    groups = new Map();
    gameDataError = '';
    async loadAccount(): Promise<void> {}
    async loadGameData(): Promise<void> {}
    dispose(): void {}
  }
}));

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

if (typeof HTMLDialogElement !== 'undefined') {
  HTMLDialogElement.prototype.showModal ??= function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function close() {
    this.removeAttribute('open');
  };
}

if (typeof HTMLCanvasElement !== 'undefined') {
  HTMLCanvasElement.prototype.getContext = (() => ({
    font: '',
    measureText: (text: string) => ({ width: text.length * 7 })
  })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
}

if (typeof HTMLElement !== 'undefined') {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => 800
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get: () => 600
  });
  HTMLElement.prototype.getClientRects = (() =>
    [new DOMRect(0, 0, 800, 600)] as unknown as DOMRectList);
  HTMLElement.prototype.showPopover ??= function showPopover() {
    this.setAttribute('data-popover-open', 'true');
  };
  HTMLElement.prototype.hidePopover ??= function hidePopover() {
    this.removeAttribute('data-popover-open');
  };
  const nativeMatches = Element.prototype.matches;
  Element.prototype.matches = function matches(selector: string): boolean {
    if (selector === ':popover-open') {
      return this.hasAttribute('data-popover-open');
    }
    return nativeMatches.call(this, selector);
  };
}

const sampleSkills = new Map<number, SkillData>([
  [
    200101,
    {
      skill_id: 200101,
      name: 'Professor of Curvature',
      rarity: 2,
      baseCost: 180,
      icon: '20012'
    }
  ],
  [
    200102,
    {
      skill_id: 200102,
      name: 'Corner Adept',
      rarity: 1,
      baseCost: 120,
      icon: '20011'
    }
  ]
]);

const samplePrograms = new Map<number, RaceProgramEntry>([
  [
    3002,
    {
      id: '1004',
      programId: 3002,
      raceInstanceId: 1004,
      name: 'Oka Sho',
      shortName: 'Oka Sho',
      grade: 'G1',
      month: 4,
      half: 1,
      turnLabel: 'Apr Early',
      years: ['classic']
    }
  ],
  [
    2005,
    {
      id: '1004',
      programId: 2005,
      raceInstanceId: 1004,
      name: 'Oka Sho',
      shortName: 'Oka Sho',
      grade: 'G1',
      month: 4,
      half: 1,
      turnLabel: 'Apr Early',
      years: ['classic']
    }
  ],
  [
    4010,
    {
      id: '1004',
      programId: 4010,
      raceInstanceId: 1004,
      name: 'Oka Sho',
      shortName: 'Oka Sho',
      grade: 'G1',
      month: 4,
      half: 1,
      turnLabel: 'Apr Early',
      years: ['classic']
    }
  ]
]);

const sampleScheduleYears: RaceScheduleYear[] = [
  {
    id: 'junior',
    label: 'Junior Year',
    slots: []
  },
  {
    id: 'classic',
    label: 'Classic Year',
    slots: [
      {
        id: 'classic-4-1',
        label: 'Early Apr',
        races: [
          {
            id: '1004',
            name: 'Oka Sho',
            shortName: 'Oka Sho',
            grade: 'G1'
          }
        ]
      }
    ]
  },
  {
    id: 'senior',
    label: 'Senior Year',
    slots: []
  }
];

const baseDraft: CareerDraftRecommendation = {
  plan_id: 'plan-1',
  name: 'Mile Core',
  source: 'own',
  owner_account_id: '900000000001',
  share_id: null,
  can_edit: true,
  card_id: 100602,
  scenario_id: 4,
  style: 'senko',
  targets: {
    min_speed: 1100,
    min_stamina: 650,
    min_power: 900,
    min_guts: 450,
    min_wiz: 950,
    skills: { needed: [200102], nice: [], avoid: [] }
  },
  parent_targets: [{ blue: [10], pink: [110], white: [100060], note: 'Spring parents' }],
  note: 'Initial plan note',
  slots: [
    {
      role: 'train',
      kind: 'speed',
      why: 'Core speed',
      pick: { support_card_id: 30028, owned: true, limit_break: 4, level: 50 },
      missing: []
    }
  ],
  missing: [],
  friend_candidates: [],
  schedule: null,
  inventory_state: 'login',
  stale: false,
  warnings: []
};

const baseSavedPlan: CareerPlanRecord = {
  plan_id: 'plan-1',
  account_id: '900000000001',
  region: 'global',
  name: 'Mile Core',
  card_id: 100602,
  scenario_id: 4,
  style: 'senko',
  targets: baseDraft.targets,
  deck: [{ role: 'train', kind: 'speed', picks: [30028], why: 'Core speed' }],
  parents: baseDraft.parent_targets,
  note: baseDraft.note,
  visibility: 'private',
  share_id: null,
  share_path: null,
  created_at: '2026-12-08T00:00:00Z',
  updated_at: '2026-12-08T00:00:00Z'
};

function renderShell(): void {
  render(CareerSetupShell, {
    accountId: '900000000001',
    region: 'global',
    scenarios: [
      { id: 4, label: 'Trackblazer' },
      { id: 2, label: 'URA Finale' }
    ],
    characterOptions: [
      { id: '100602', name: 'Oguri Cap', subtitle: 'Starlight' },
      { id: '100101', name: 'Special Week' }
    ],
    characterName: (id: number) => (id === 100602 ? 'Oguri Cap' : `Trainee ${id}`),
    supportCardName: (id: number) => `Support ${id}`,
    supportCards: [
      {
        id: '30028',
        title: 'Kitasan Black (Speed)',
        character: 'Kitasan Black',
        type: 'Speed',
        rarity: 'SSR',
        image: ''
      }
    ],
    roster: [
      {
        account_id: '900000000001',
        support_card_id: 30028,
        limit_break: 4,
        level: 50,
        experience: 100000,
        updated_at: '2026-12-08T00:00:00Z'
      }
    ],
    localSkills: sampleSkills,
    localPrograms: samplePrograms
  });
}

describe('career-setup-state', () => {
  it('preserves dirty sections in hydratePlanDraft when savedPlan or recommendation refreshes', () => {
    const dirtyDraft = {
      ...createEmptyPlanDraft('senko'),
      name: 'Unsaved Deck Name',
      targets: {
        min_speed: '1400',
        min_stamina: '700',
        min_power: '950',
        min_guts: '500',
        min_wiz: '1050'
      },
      skills: { needed: [200101], nice: [], avoid: [] },
      blue: [2],
      pink: [110],
      white: [],
      parentNote: 'Unsaved parent note',
      dirty: { deck: true, skills: false, parents: true }
    };

    const refreshedSeed: CareerPlanUpsertPayload = {
      region: 'global',
      name: 'Server Name',
      card_id: 100602,
      scenario_id: 4,
      style: 'nige',
      targets: {
        min_speed: 1000,
        min_stamina: 600,
        min_power: 800,
        min_guts: 400,
        min_wiz: 900,
        skills: { needed: [200102], nice: [200101], avoid: [] }
      },
      deck: [{ role: 'train', kind: 'speed', picks: [30028], why: 'Server why' }],
      parents: [{ blue: [10], pink: [120], white: [100060], note: 'Server parent note' }],
      note: 'Server plan note'
    };

    const hydrated = hydratePlanDraft(dirtyDraft, refreshedSeed);
    expect(hydrated.name).toBe('Unsaved Deck Name');
    expect(hydrated.targets.min_speed).toBe('1400');
    expect(hydrated.skills).toEqual({ needed: [200102], nice: [200101], avoid: [] });
    expect(hydrated.blue).toEqual([2]);
    expect(hydrated.parentNote).toBe('Unsaved parent note');
    expect(hydrated.dirty).toEqual({ deck: true, skills: false, parents: true });

    const forced = hydratePlanDraft(dirtyDraft, refreshedSeed, true);
    expect(forced.name).toBe('Server Name');
    expect(forced.targets.min_speed).toBe('1000');
    expect(forced.blue).toEqual([10]);
    expect(forced.dirty).toEqual({ deck: false, skills: false, parents: false });
  });

  it('picks lowest canonical programId on add and removes all matching entries on toggle-off', () => {
    const okaShoBadge: RaceBadgeData = {
      id: '1004',
      name: 'Oka Sho',
      shortName: 'Oka Sho',
      grade: 'G1'
    };

    const added = toggleCalendarScheduleEntry(
      [],
      okaShoBadge,
      'classic-4-1',
      'classic',
      samplePrograms
    );
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({
      year: 2,
      program_id: 2005,
      turn: '04_01',
      name: 'Oka Sho',
      grade: 'G1'
    });
    expect(scheduleSelectedKeys(added, samplePrograms)).toEqual(['classic-4-1:1004']);

    const withNonCanonical = [
      { year: 2, program_id: 4010, turn: '04_01', name: 'Oka Sho', grade: 'G1' },
      { year: 2, program_id: 3002, turn: '04_01', name: 'Oka Sho', grade: 'G1' }
    ];
    expect(scheduleSelectedKeys(withNonCanonical, samplePrograms)).toEqual([
      'classic-4-1:1004',
      'classic-4-1:1004'
    ]);

    const removed = toggleCalendarScheduleEntry(
      withNonCanonical,
      okaShoBadge,
      'classic-4-1',
      'classic',
      samplePrograms
    );
    expect(removed).toEqual([]);
  });

  it('builds simulator handoff path when stats are positive and returns null when all stats are 0', async () => {
    const zeroDraft = {
      ...createEmptyPlanDraft('senko'),
      targets: {
        min_speed: '0',
        min_stamina: '0',
        min_power: '0',
        min_guts: '0',
        min_wiz: '0'
      }
    };
    const zeroPayload = planDraftToTargetsPayload(zeroDraft);
    expect(zeroPayload.min_speed).toBe(0);
    await expect(
      buildDraftOptimizerPath({ cardId: 100602, style: 'senko', targets: zeroPayload })
    ).resolves.toBeNull();

    const activeDraft = {
      ...createEmptyPlanDraft('nige'),
      targets: {
        min_speed: '1250',
        min_stamina: '700',
        min_power: '900',
        min_guts: '450',
        min_wiz: '1000'
      },
      skills: {
        needed: [200101, 200101],
        nice: [200102],
        avoid: [200199]
      }
    };
    const activePayload = planDraftToTargetsPayload(activeDraft);
    expect(activePayload.skills.needed).toEqual([200101]);

    const path = await buildDraftOptimizerPath({
      cardId: 100602,
      style: 'nige',
      targets: activePayload
    });
    expect(path).toMatch(/^\/simulator\/skills\?build=/);
  });
});

describe('CareerSetupShell', () => {
  beforeEach(() => {
    localStorage.clear();
    setVirtualScrolling(false);
    mocks.getDraft.mockReset();
    mocks.planList.mockReset();
    mocks.planSave.mockReset();
    mocks.planSetVisibility.mockReset();
    mocks.scheduleList.mockReset();
    mocks.scheduleSave.mockReset();
    mocks.loadSkills.mockReset();
    mocks.loadRaceProgramLookup.mockReset();
    mocks.loadRaceSchedule.mockReset();
    mocks.loadSetupCmSkills.mockReset();

    mocks.getDraft.mockResolvedValue(baseDraft);
    mocks.planList.mockResolvedValue([]);
    mocks.scheduleList.mockResolvedValue([]);
    mocks.loadSkills.mockResolvedValue(sampleSkills);
    mocks.loadRaceProgramLookup.mockResolvedValue(samplePrograms);
    mocks.loadRaceSchedule.mockResolvedValue(sampleScheduleYears);
    mocks.loadSetupCmSkills.mockResolvedValue({
      source: 'cm',
      sourceLabel: 'CM data (Mile, Pace)',
      snapshotCount: 1,
      metrics: new Map([
        [
          200101,
          {
            skillId: 200101,
            players: 420,
            pickPct: 72.4,
            winPct: 24.5,
            expectedWinPts: null,
            source: 'cm'
          }
        ],
        [
          200102,
          {
            skillId: 200102,
            players: 180,
            pickPct: 31.2,
            winPct: 18.1,
            expectedWinPts: null,
            source: 'cm'
          }
        ]
      ])
    });
  });

  it('renders the five modular setup tabs and allows creating standalone setups without picking a trainee', async () => {
    renderShell();

    const tabs = screen.getByRole('tablist', { name: 'Setup libraries' });
    expect(tabs).toBeTruthy();
    for (const label of ['Umas', 'Decks', 'Skills', 'Parents', 'Schedules']) {
      expect(screen.getByRole('tab', { name: new RegExp(`^${label}`) })).toBeTruthy();
    }
    expect(screen.getByRole('radiogroup', { name: 'Game server' })).toBeTruthy();

    await fireEvent.click(screen.getByRole('tab', { name: /^Decks/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'New deck' }));
    expect(await screen.findByLabelText('Deck name')).toBeTruthy();
    expect(screen.getByRole('listbox', { name: 'Support deck slots' })).toBeTruthy();
    expect(await screen.findByText('Kitasan Black (Speed)')).toBeTruthy();

    await fireEvent.click(screen.getByRole('tab', { name: /^Parents/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'New parents setup' }));
    expect(await screen.findByLabelText('Parents setup name')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Speed' })).toBeTruthy();

    await fireEvent.click(screen.getByRole('tab', { name: /^Schedules/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'New schedule' }));
    expect(await screen.findByLabelText('Schedule name')).toBeTruthy();
    expect(screen.getByText('Junior Year')).toBeTruthy();
  });

  it('composes a partial Uma setup by linking standalone modules, detaching one-off overrides, and arming Career Helper', async () => {
    renderShell();

    await fireEvent.click(screen.getByRole('tab', { name: /^Decks/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'New deck' }));
    const deckNameInput = (await screen.findByLabelText('Deck name')) as HTMLInputElement;
    await fireEvent.input(deckNameInput, { target: { value: 'Mile Speed Core' } });
    await fireEvent.click(await screen.findByRole('button', { name: /Set #1/ }));

    await fireEvent.click(screen.getByRole('tab', { name: /^Skills/ }));
    await fireEvent.click(screen.getAllByRole('button', { name: 'New' })[0]!);
    const skillsNameInput = (await screen.findByLabelText('Skill list name')) as HTMLInputElement;
    await fireEvent.input(skillsNameInput, { target: { value: 'Mile Pace CM' } });
    await waitFor(() => expect(screen.getByText('72%')).toBeTruthy());
    const coreButtons = screen.getAllByRole('button', { name: 'Core' });
    await fireEvent.click(coreButtons[0]!);

    await fireEvent.click(screen.getByRole('tab', { name: /^Umas/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'New Uma setup' }));
    const umaNameInput = (await screen.findByLabelText('Setup name')) as HTMLInputElement;
    await fireEvent.input(umaNameInput, { target: { value: 'Oguri Partial' } });

    const deckLinkSelect = screen.getByLabelText('Link deck');
    await fireEvent.click(deckLinkSelect);
    await fireEvent.click(await screen.findByRole('option', { name: /Mile Speed Core/ }));

    expect(await screen.findByText('Linked')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Detach' }));
    expect(await screen.findByText('Uma override')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: /Back to Oguri Partial/ }));
    expect(await screen.findByText('Custom')).toBeTruthy();

    const useButton = screen.getByRole('button', { name: 'Use in Career' });
    await fireEvent.click(useButton);
    expect(await screen.findByRole('button', { name: 'Active in Career' })).toBeTruthy();
  });

  it('imports existing remote career plans into the modular Uma library on load', async () => {
    mocks.planList.mockResolvedValue([baseSavedPlan]);
    renderShell();

    expect(await screen.findByDisplayValue('Mile Core')).toBeTruthy();
    expect(screen.getByText('Oguri Cap')).toBeTruthy();
  });

  it('auto-syncs standalone schedules to the backend when signed in', async () => {
    const savedSchedule = {
      schedule_id: 'sched-1',
      account_id: '900000000001',
      region: 'global' as const,
      name: 'Spring Triple Crown',
      card_id: null,
      scenario_id: null,
      style: null,
      entries: [],
      note: null,
      visibility: 'private' as const,
      share_id: null,
      share_path: null,
      created_at: '2026-12-10T00:00:00Z',
      updated_at: '2026-12-10T00:00:00Z'
    };

    mocks.scheduleSave.mockResolvedValue(savedSchedule);
    renderShell();

    await fireEvent.click(screen.getByRole('tab', { name: /^Schedules/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'New schedule' }));
    const nameInput = (await screen.findByLabelText('Schedule name')) as HTMLInputElement;
    await fireEvent.input(nameInput, { target: { value: 'Spring Triple Crown' } });

    await waitFor(() => expect(mocks.scheduleSave).toHaveBeenCalledTimes(1), { timeout: 2500 });
  });
});
