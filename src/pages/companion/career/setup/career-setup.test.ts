import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import type { RaceBadgeData, RaceScheduleYear } from '@/components/game/race-types';
import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
import { scenarios, scenarioStatCaps } from '@/lib/game-data/scenarios';
import type { SkillData } from '@/lib/game-data/skills/skills';
import { setVirtualScrolling } from '@/stores/virtual-scrolling';
import { CompanionBridgeSession } from '../../companion-bridge.svelte';
import { SAMPLE_CAREER_TURN, SAMPLE_CAREER_PACKET } from '../career-helper';
import { buildDraftOptimizerPath } from '../career-draft-pricing';
import type { CareerDraftRecommendation } from '../career-draft-repository';
import type { CareerPlanRecord, CareerPlanUpsertPayload } from '../career-plan-repository';
import {
  DECLARATION_STORAGE_KEY,
  createEmptyPlanDraft,
  hydratePlanDraft,
  planDraftToTargetsPayload,
  parseStatTarget,
  scenarioPresets,
  STAT_SPECS,
  scheduleSelectedKeys,
  toggleCalendarScheduleEntry
} from './career-setup-state';
import {
  createDefaultStatTargets,
  createEmptyUmaRecord,
  createEmptySkillListData,
  mergeRemoteDecks,
  saveSetupLibrary,
  saveUserSkillList,
  loadActiveCareerSetup,
  loadSetupLibrary,
  loadSkillListLibrary
} from './setup-library';
import { createEmptyDeckSlots } from './career-setup-state';
import { encodeSetupShareCode } from './setup-share-code';
import CareerSetupShell from './CareerSetupShell.svelte';

const mocks = vi.hoisted(() => ({
  getDraft: vi.fn(),
  planList: vi.fn(),
  planSave: vi.fn(),
  planSetVisibility: vi.fn(),
  scheduleList: vi.fn(),
  scheduleSave: vi.fn(),
  deckList: vi.fn(),
  deckSave: vi.fn(),
  deckRemove: vi.fn(),
  loadSkills: vi.fn(),
  loadRaceProgramLookup: vi.fn(),
  loadRaceSchedule: vi.fn(),
  loadSetupCmSkills: vi.fn(),
  loadSetupCmSupportCards: vi.fn(),
  loadSetupCmSnapshots: vi.fn(),
  prewarmSetupCmDecks: vi.fn(),
  prewarmSetupCmSkills: vi.fn(),
  loadSkillEffects: vi.fn()
}));

vi.mock('@/lib/game-data/skills/skill-effects', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/game-data/skills/skill-effects')>();
  return {
    ...actual,
    loadSkillEffects: mocks.loadSkillEffects
  };
});

vi.mock('./setup-cm-decks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./setup-cm-decks')>();
  return {
    ...actual,
    loadSetupCmSupportCards: mocks.loadSetupCmSupportCards,
    loadSetupCmSnapshots: mocks.loadSetupCmSnapshots,
    prewarmSetupCmDecks: mocks.prewarmSetupCmDecks
  };
});

vi.mock('./setup-cm-skills', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./setup-cm-skills')>();
  return {
    ...actual,
    loadSetupCmSkills: mocks.loadSetupCmSkills,
    prewarmSetupCmSkills: mocks.prewarmSetupCmSkills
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

vi.mock('../support-deck-repository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../support-deck-repository')>();
  return {
    ...actual,
    supportDeckRepository: {
      ...actual.supportDeckRepository,
      list: mocks.deckList,
      save: mocks.deckSave,
      remove: mocks.deckRemove
    }
  };
});

vi.mock('@/lib/game-data/factors/factors', async () => {
  const fixture = (await import('../../../../../tests/fixtures/resources/factors.json')).default;
  const { readable } = await import('svelte/store');
  const typeOf = (category?: string) =>
    category === 'stats' ? 0 : category === 'aptitude' ? 1 : -1;
  return {
    factorLoadingState: readable({ loading: false, cached: true, error: '' }),
    factorOptions: (category?: string) => {
      if (!category) return fixture;
      if (category === 'skills-races') {
        return fixture.filter(
          (factor) => factor.type === 2 || factor.type === 3 || factor.type === 4
        );
      }
      return fixture.filter((factor) => factor.type === typeOf(category));
    },
    factorMetadata: (id: number) => fixture.find((factor) => Number(factor.id) === id),
    factorImage: () => undefined,
    factorSkillIcon: () => undefined,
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
  HTMLElement.prototype.getClientRects = () =>
    [new DOMRect(0, 0, 800, 600)] as unknown as DOMRectList;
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

function renderShell(
  fromLibrary = false,
  session?: CompanionBridgeSession,
  onOpenCareerHelper?: () => void
): void {
  render(CareerSetupShell, {
    initialStep: fromLibrary ? null : 'goal',
    session,
    onOpenCareerHelper,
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

describe('scenario stat targets', () => {
  it('keeps every distance preset within its scenario base caps', () => {
    for (const scenario of scenarios) {
      const caps = scenarioStatCaps(scenario.id);
      if (!caps) throw new Error('Missing caps for ' + scenario.label);

      for (const { targets } of scenarioPresets(scenario.id)) {
        expect(targets.min_speed).toBe(caps.speed);
        for (const { id, key } of STAT_SPECS) {
          expect(targets[key]).toBeLessThanOrEqual(caps[id]);
        }
      }
    }
  });

  it('supports JP caps above 2000 and keeps room for bonuses', () => {
    const caps = scenarioStatCaps(13);
    expect(caps?.speed).toBe(2100);
    expect(parseStatTarget('2200', caps?.upperLimit)).toBe(2200);
    expect(parseStatTarget('2800', caps?.upperLimit)).toBe(2500);
    expect(parseStatTarget('2100', scenarioStatCaps(5)?.upperLimit)).toBe(2000);
  });

  it('does not impose a scenario on flexible career plans', () => {
    expect(scenarioStatCaps(null)).toBeNull();
    expect(scenarioStatCaps(999)).toBeNull();
    expect(scenarioPresets(null)[0]?.targets.min_speed).toBe(1200);
  });
});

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
    window.history.replaceState(null, '', '/');
    setVirtualScrolling(false);
    mocks.getDraft.mockReset();
    mocks.planList.mockReset();
    mocks.planSave.mockReset();
    mocks.planSetVisibility.mockReset();
    mocks.scheduleList.mockReset();
    mocks.scheduleSave.mockReset();
    mocks.deckList.mockReset();
    mocks.deckSave.mockReset();
    mocks.deckRemove.mockReset();
    mocks.loadSkills.mockReset();
    mocks.loadRaceProgramLookup.mockReset();
    mocks.loadRaceSchedule.mockReset();
    mocks.loadSetupCmSkills.mockReset();
    mocks.loadSetupCmSupportCards.mockReset();
    mocks.loadSetupCmSnapshots.mockReset();
    mocks.loadSkillEffects.mockReset();

    mocks.getDraft.mockResolvedValue(baseDraft);
    mocks.planList.mockResolvedValue([]);
    mocks.scheduleList.mockResolvedValue([]);
    mocks.deckList.mockResolvedValue([]);
    mocks.deckSave.mockResolvedValue({
      deck_id: 'remote-deck-1',
      account_id: '900000000001',
      region: 'global',
      name: 'Saved Deck',
      slots: [],
      note: null,
      created_at: '2026-12-10T00:00:00Z',
      updated_at: '2026-12-10T00:00:00Z'
    });
    mocks.deckRemove.mockResolvedValue({ deleted: 1 });
    mocks.loadSkills.mockResolvedValue(sampleSkills);
    mocks.loadSkillEffects.mockResolvedValue(new Map());
    mocks.loadRaceProgramLookup.mockResolvedValue(samplePrograms);
    mocks.loadRaceSchedule.mockResolvedValue(sampleScheduleYears);
    mocks.loadSetupCmSnapshots.mockResolvedValue([
      {
        id: 'cm23-2026-12-10',
        label: 'CM23 - Nakayama 2,000 m - Turf',
        distance: 'medium',
        hasSkillAnalysis: true
      }
    ]);
    mocks.loadSetupCmSupportCards.mockResolvedValue({
      source: 'cm',
      sourceLabel: 'CM data (All distances, All styles, 100 decks)',
      deckCount: 100,
      metrics: new Map([
        [
          30028,
          {
            supportCardId: 30028,
            decks: 84,
            usagePct: 84,
            avgLb: 3.9
          }
        ]
      ])
    });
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

  it('combines the run choices and lets players open each editor independently', async () => {
    renderShell();

    const sections = screen.getByRole('tablist', { name: 'Setup sections' });
    expect(sections.querySelectorAll('[role="tab"]')).toHaveLength(5);
    expect(screen.getByRole('button', { name: 'Running style' })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'Game server' })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'Run type' })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'Career scenario' })).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Skill list' })).toBeNull();

    await fireEvent.click(screen.getByRole('radio', { name: /Parent Loop/ }));
    await fireEvent.click(screen.getByRole('radio', { name: /Trackblazer/ }));
    expect(await screen.findByLabelText('Setup name')).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', { name: 'Choose skill list' }));
    expect(screen.getByRole('combobox', { name: 'Skill list preset' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Browse skills' })).toBeTruthy();
    expect(sections.querySelectorAll('[role="tab"]')).toHaveLength(6);
    await fireEvent.click(screen.getByRole('tab', { name: /Sparks/ }));
    expect(screen.getByRole('button', { name: 'Speed' })).toBeTruthy();

    await fireEvent.click(screen.getByRole('tab', { name: /Deck/i }));
    expect(screen.getByRole('listbox', { name: 'Support deck slots' })).toBeTruthy();
    await fireEvent.click(screen.getByRole('option', { name: /Slot #1/ }));
    expect(await screen.findByRole('radio', { name: /Set #1: Kitasan Black/ })).toBeTruthy();
    expect(await screen.findByText('84%')).toBeTruthy();
    await fireEvent.click(await screen.findByRole('radio', { name: /Set #1: Kitasan Black/ }));

    await fireEvent.click(screen.getByRole('tab', { name: /Schedule|Races/ }));
    expect(await screen.findByText('Junior Year')).toBeTruthy();
  });

  it('saves named presets separately and activates the career on request', async () => {
    const onOpenCareerHelper = vi.fn();
    renderShell(false, undefined, onOpenCareerHelper);

    await fireEvent.click(screen.getByRole('radio', { name: /Trackblazer/ }));
    const setupNameInput = (await screen.findByLabelText('Setup name')) as HTMLInputElement;
    await fireEvent.input(setupNameInput, { target: { value: 'Oguri Mile Ace' } });

    await fireEvent.click(screen.getByRole('tab', { name: /Skills/ }));
    await waitFor(() => expect(screen.getByText('72%')).toBeTruthy());
    const coreButtons = screen.getAllByRole('button', { name: 'Core' });
    await fireEvent.click(coreButtons[0]!);
    expect(screen.getAllByRole('button', { name: 'Good' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Skip' }).length).toBeGreaterThan(0);
    await fireEvent.click(screen.getByRole('button', { name: 'Save skill list' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Save to library' }));
    expect(loadActiveCareerSetup('900000000001')).toBeNull();

    await fireEvent.click(screen.getByRole('tab', { name: /Deck/i }));
    await fireEvent.click(screen.getByRole('option', { name: /Slot #1/ }));
    await fireEvent.click(await screen.findByRole('radio', { name: /Set #1: Kitasan Black/ }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Save preset' }));

    await fireEvent.click(screen.getByRole('button', { name: 'Save to library' }));
    expect(loadSetupLibrary().umas).toHaveLength(0);

    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Use Oguri Mile Ace' }));
    const active = loadActiveCareerSetup('900000000001');
    expect(active?.name).toBe('Oguri Mile Ace');
    expect(active?.skillsPresetId).toBeTruthy();
    expect(active?.deckId).toBeTruthy();
  });

  it('imports existing remote career plans into the setup selector on load', async () => {
    mocks.planList.mockResolvedValue([baseSavedPlan]);
    renderShell(true);

    await fireEvent.click(await screen.findByRole('button', { name: 'Details for Mile Core' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Edit career' }));
    expect(await screen.findByDisplayValue('Mile Core')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Trainee.*Oguri Cap/ })).toBeTruthy();
  });

  it('duplicates a career from the list without changing the original', async () => {
    const original = createEmptyUmaRecord('global', {
      name: 'Oguri Mile Ace',
      cardId: 100602,
      scenarioId: 4,
      style: 'senko',
      statTargets: createDefaultStatTargets(),
      deck: { mode: 'linked', refId: 'deck-1' },
      parents: { mode: 'linked', refId: 'parents-1' },
      schedule: { mode: 'linked', refId: 'schedule-1' },
      skills: {
        mode: 'override',
        label: 'Custom list',
        data: { ...createEmptySkillListData(), core: [200102] }
      }
    });
    saveSetupLibrary({ ...loadSetupLibrary(), umas: [original] });
    mocks.planSave.mockResolvedValue(baseSavedPlan);
    renderShell(true);

    await fireEvent.click(screen.getByRole('button', { name: 'Duplicate Oguri Mile Ace' }));
    expect(screen.getByDisplayValue('Oguri Mile Ace (Copy)')).toBeTruthy();
    await fireEvent.click(screen.getByRole('tab', { name: /Skills/ }));
    await waitFor(() => expect(screen.getByText('72%')).toBeTruthy());
    const priorities = screen.getByRole('group', { name: 'Priority for Corner Adept' });
    await fireEvent.click(within(priorities).getByRole('button', { name: 'Good' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    const [copy, saved] = loadSetupLibrary().umas;
    const { cardId, scenarioId, style, statTargets, deck, parents, schedule } = original;
    expect(copy).toMatchObject({
      name: 'Oguri Mile Ace (Copy)',
      cardId,
      scenarioId,
      style,
      statTargets,
      deck,
      parents,
      schedule
    });
    expect(copy?.skills).not.toEqual(original.skills);
    expect(saved).toEqual(JSON.parse(JSON.stringify(original)));
  });

  it('duplicates an open career from its header', async () => {
    const original = createEmptyUmaRecord('global', { name: 'Oguri Mile Ace' });
    saveSetupLibrary({ ...loadSetupLibrary(), umas: [original] });
    renderShell(true);

    await fireEvent.click(screen.getByRole('button', { name: 'Edit Oguri Mile Ace' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Setup actions' }));
    expect(screen.queryByRole('menuitem', { name: 'Duplicate setup' })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Duplicate setup' }));

    expect(screen.getByDisplayValue('Oguri Mile Ace (Copy)')).toBeTruthy();
  });

  it('creates a standalone list and keeps career-specific edits out of it', async () => {
    renderShell(true);
    await fireEvent.click(screen.getByRole('tab', { name: /Skills|Skill lists/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'New skill list' }));
    await fireEvent.input(screen.getByLabelText('Preset name'), {
      target: { value: 'My starters' }
    });
    await waitFor(() => expect(screen.getByText('72%')).toBeTruthy());
    const priorities = screen.getByRole('group', { name: 'Priority for Corner Adept' });
    await fireEvent.click(within(priorities).getByRole('button', { name: 'Core' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(loadSetupLibrary().umas).toHaveLength(0);
    expect(loadActiveCareerSetup('900000000001')).toBeNull();
    const before = loadSkillListLibrary().find((list) => list.name === 'My starters');
    expect(before?.core).toHaveLength(1);

    await fireEvent.click(screen.getByRole('button', { name: 'Start career with My starters' }));
    await fireEvent.click(
      screen.getByRole('button', { name: /Edit skill priorities.*My starters/ })
    );
    await waitFor(() => expect(screen.getByText('72%')).toBeTruthy());
    const career = screen.getByRole('group', { name: 'Priority for Corner Adept' });
    await fireEvent.click(within(career).getByRole('button', { name: 'Good' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    const after = loadSkillListLibrary().find((list) => list.name === 'My starters');
    expect(after?.core).toEqual(before?.core);
    expect(loadSetupLibrary().umas[0]?.skills?.mode).toBe('override');
  });

  it('preserves career choices when a linked skill list is deleted', async () => {
    const list = saveUserSkillList({
      ...createEmptySkillListData(),
      id: 'training',
      name: 'Corner training',
      builtIn: false,
      core: [200102],
      updatedAt: new Date().toISOString()
    });
    const linked = createEmptyUmaRecord('global', { skills: { mode: 'linked', refId: list.id } });
    const other = createEmptyUmaRecord('global');
    saveSetupLibrary({ ...loadSetupLibrary(), umas: [linked, other] });
    renderShell(true);

    await fireEvent.click(screen.getByRole('tab', { name: /Skills|Skill lists/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Details for Corner training' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete Corner training?' });
    expect(within(dialog).getByText(/1 linked career will keep a copy/)).toBeTruthy();
    await fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    const library = loadSetupLibrary();
    expect(library.umas[0]?.skills).toMatchObject({ mode: 'override', data: { core: [200102] } });
    expect(library.umas[1]?.skills).toBeNull();
    expect(loadSkillListLibrary().some((item) => item.id === list.id)).toBe(false);
  });

  it('only adds races from the chosen game schedule when requested', async () => {
    const session = new CompanionBridgeSession(undefined, false);
    session.active = true;
    session.connectionState = 'connected';
    session.liveTurn = { ...SAMPLE_CAREER_TURN, reserved_races: [{ year: 2, program_id: 9999 }] };
    session.livePacket = {
      ...SAMPLE_CAREER_PACKET,
      data: { reserved_race_array: [{ deck_num: 3, race_array: [{ year: 2, program_id: 2005 }] }] }
    };

    renderShell(false, session);
    await fireEvent.click(screen.getByRole('tab', { name: /Schedule|Races/ }));
    const gameSchedules = await screen.findByRole('button', { name: 'In-game schedules' });
    await fireEvent.click(gameSchedules);
    expect(await screen.findByText('1 unmatched')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add from game' })).toBeNull();

    await fireEvent.click(screen.getByRole('combobox', { name: 'In-game schedule' }));
    await fireEvent.click(screen.getByRole('option', { name: 'Schedule 3' }));
    const preview = screen.getByRole('group', { name: 'Game races' });
    expect(within(preview).getByText('Oka Sho')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove Oka Sho from Classic Year' })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Add from game' }));

    expect(screen.getByRole('button', { name: 'Remove Oka Sho from Classic Year' })).toBeTruthy();
    await fireEvent.click(gameSchedules);
    const game = screen.getByRole('group', { name: 'Game races' });
    expect(within(game).getByText('1 on schedule')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add from game' })).toBeNull();
  });

  it('auto-syncs saved schedule presets to the backend when signed in', async () => {
    const savedSchedule = {
      schedule_id: 'sched-1',
      account_id: '900000000001',
      region: 'global' as const,
      name: 'Career Setup 1 Schedule',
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

    await fireEvent.click(screen.getByRole('tab', { name: /Schedule|Races/ }));
    const searchInput = await screen.findByLabelText('Search and add race');
    await fireEvent.input(searchInput, { target: { value: 'Oka Sho' } });
    await fireEvent.click(await screen.findByRole('button', { name: /Oka Sho/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Save preset' }));

    await fireEvent.click(screen.getByRole('button', { name: 'Save to library' }));
    await waitFor(() => expect(mocks.scheduleSave).toHaveBeenCalledTimes(1), { timeout: 2500 });
  });

  it('hydrates account support decks and syncs deck deletion', async () => {
    mocks.deckList.mockResolvedValue([
      {
        deck_id: 'remote-deck-99',
        account_id: '900000000001',
        region: 'global',
        name: 'Cloud Speed Deck',
        slots: [{ role: 'train', kind: 'speed', picks: [30028], why: null }],
        note: 'From another device',
        created_at: '2026-12-10T00:00:00Z',
        updated_at: '2026-12-10T00:00:00Z'
      }
    ]);

    renderShell(true);

    await fireEvent.click(screen.getByRole('tab', { name: /Decks|Support decks/ }));
    expect(await screen.findByText('Cloud Speed Deck')).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', { name: 'Details for Cloud Speed Deck' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete Cloud Speed Deck?' });
    await fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() =>
      expect(mocks.deckRemove).toHaveBeenCalledWith('900000000001', 'remote-deck-99')
    );
  });

  it('shares a deck from the library and imports a setup code', async () => {
    const slots = createEmptyDeckSlots();
    slots[0]!.supportCardId = 30028;
    const deck = {
      id: 'deck-local-1',
      name: 'Mile Core Deck',
      region: 'global' as const,
      slots,
      note: 'Speed base',
      updatedAt: '2026-12-10T00:00:00Z'
    };
    const code = encodeSetupShareCode({ kind: 'decks', record: deck });

    renderShell(true);

    await fireEvent.click(screen.getByRole('button', { name: 'Import' }));
    const importDialog = screen.getByRole('dialog', { name: 'Import setup code' });
    await fireEvent.input(within(importDialog).getByLabelText('Setup code'), {
      target: { value: code }
    });
    expect(within(importDialog).getByText('Mile Core Deck')).toBeTruthy();
    await fireEvent.click(within(importDialog).getByRole('button', { name: 'Import' }));

    expect(await screen.findByText('Mile Core Deck')).toBeTruthy();
    await waitFor(() => expect(mocks.deckSave).toHaveBeenCalledTimes(1));

    await fireEvent.click(screen.getByRole('button', { name: 'Share Mile Core Deck' }));
    const shareDialog = screen.getByRole('dialog', { name: 'Share Mile Core Deck' });
    const textarea = within(shareDialog).getByLabelText('Share code') as HTMLTextAreaElement;
    expect(textarea.value.startsWith('UMASETUP1.')).toBe(true);
    await fireEvent.click(within(shareDialog).getByRole('button', { name: 'Done' }));

    // Re-importing the same code deduplicates the name instead of overwriting the first deck.
    await fireEvent.click(screen.getByRole('button', { name: 'Import' }));
    const secondImport = screen.getByRole('dialog', { name: 'Import setup code' });
    await fireEvent.input(within(secondImport).getByLabelText('Setup code'), {
      target: { value: code }
    });
    await fireEvent.click(within(secondImport).getByRole('button', { name: 'Import' }));
    expect(await screen.findByText('Mile Core Deck (2)')).toBeTruthy();
  });

  it('shows Edit instead of Use on career rows when rendered outside the companion', async () => {
    const uma = createEmptyUmaRecord('global', {
      name: 'Web Career',
      cardId: 100602,
      scenarioId: 4,
      style: 'senko',
      remotePlanId: 'remote-plan-1'
    });
    saveSetupLibrary({ ...loadSetupLibrary(), umas: [uma] });
    mocks.planSetVisibility.mockResolvedValue({
      ...baseSavedPlan,
      plan_id: 'remote-plan-1',
      visibility: 'unlisted',
      share_id: 'remote-plan-1',
      share_path: '/career-plans/remote-plan-1'
    });

    renderShell(true);

    expect(screen.queryByRole('button', { name: 'Use Web Career' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit Web Career' })).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', { name: 'Share Web Career' }));
    const dialog = screen.getByRole('dialog', { name: 'Share Web Career' });
    await fireEvent.click(within(dialog).getByRole('button', { name: 'Create share link' }));
    await waitFor(() =>
      expect(mocks.planSetVisibility).toHaveBeenCalledWith(
        '900000000001',
        'remote-plan-1',
        'unlisted'
      )
    );
    expect(await within(dialog).findByLabelText('Share link')).toBeTruthy();
  });

  it('keeps newer local deck edits and places sparse friend cards in slot 5 on mergeRemoteDecks', () => {
    const localSlots = createEmptyDeckSlots();
    localSlots[0]!.supportCardId = 30028;
    const merged = mergeRemoteDecks(
      [
        {
          id: 'local-1',
          remoteDeckId: 'remote-1',
          name: 'Edited Offline',
          region: 'global',
          slots: localSlots,
          note: 'Newer local note',
          updatedAt: '2026-12-12T00:00:00Z'
        }
      ],
      [
        {
          deck_id: 'remote-1',
          account_id: '900000000001',
          region: 'global',
          name: 'Old Server Name',
          slots: [{ role: 'train', kind: 'speed', picks: [30010], why: null }],
          note: 'Older note',
          created_at: '2026-12-10T00:00:00Z',
          updated_at: '2026-12-11T00:00:00Z'
        },
        {
          deck_id: 'remote-sparse',
          account_id: '900000000001',
          region: 'global',
          name: 'Sparse Borrow',
          slots: [
            { role: 'train', kind: 'speed', picks: [30028], why: null },
            { role: 'friend', kind: 'friend', picks: [30057], why: null }
          ],
          note: null,
          created_at: '2026-12-10T00:00:00Z',
          updated_at: '2026-12-11T00:00:00Z'
        }
      ],
      'global'
    );

    const localKept = merged.find((deck) => deck.id === 'local-1');
    expect(localKept?.name).toBe('Edited Offline');
    expect(localKept?.note).toBe('Newer local note');

    const sparse = merged.find((deck) => deck.id === 'remote-sparse');
    expect(sparse?.slots[0]?.supportCardId).toBe(30028);
    expect(sparse?.slots[1]?.supportCardId).toBeNull();
    expect(sparse?.slots[5]).toMatchObject({ role: 'friend', supportCardId: 30057 });
    expect(sparse?.slots.filter((slot) => slot.role === 'friend')).toHaveLength(1);
  });
});
