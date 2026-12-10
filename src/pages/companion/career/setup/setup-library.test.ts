import { beforeEach, describe, expect, it } from 'vitest';
import type { CareerScheduledRace } from '@/components/game/career-types';
import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
import type { CareerPlanRecord } from '../career-plan-repository';
import { loadStoredSparkTargets } from '../career-sparks';
import { createDummySparkPresetProvider } from '../spark-presets';
import {
  armStandaloneParents,
  armStandaloneSchedule,
  armUmaSetupForCareerHelper,
  countSlotUsage,
  createEmptyDeckData,
  createEmptyParentData,
  createEmptyScheduleData,
  createEmptyUmaRecord,
  importRemoteCareerPlansIntoLibrary,
  loadActiveCareerSetup,
  loadSetupLibrary,
  loadSkillListLibrary,
  mergePlannedScheduleRaces,
  parentDataToSparkTargets,
  resolveSlot,
  saveSetupLibrary,
  saveUserSkillList,
  summarizeActiveSetupTargets,
  type SetupDeckRecord,
  type SetupLibraryState,
  type SetupParentRecord,
  type SetupScheduleRecord,
  type SetupUmaRecord
} from './setup-library';

describe('setup-library', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('persists modular decks, parents, schedules, and umas independently', () => {
    const deck: SetupDeckRecord = {
      id: 'deck-1',
      name: '3 SPD 2 WIT 1 PAL',
      slots: createEmptyDeckData().slots.map((slot, index) =>
        index === 0 ? { ...slot, supportCardId: 30028 } : slot
      ),
      note: 'Borrow Kitasan',
      updatedAt: '2026-12-10T00:00:00Z'
    };
    const parents: SetupParentRecord = {
      id: 'parents-1',
      name: 'Mile Pace Loop',
      blue: [10, 30],
      pink: [110, 120],
      white: [200101],
      priority: 'pink',
      note: 'Turf + Mile',
      updatedAt: '2026-12-10T00:00:00Z'
    };
    const schedule: SetupScheduleRecord = {
      id: 'sched-1',
      name: 'Spring G1 Route',
      region: 'global',
      entries: [
        { year: 2, program_id: 2005, turn: '04-1', name: 'Oka Sho', grade: 'G1' }
      ],
      cardId: null,
      scenarioId: null,
      style: null,
      note: '',
      updatedAt: '2026-12-10T00:00:00Z'
    };
    const uma: SetupUmaRecord = {
      ...createEmptyUmaRecord('global', { name: 'Oguri Mile' }),
      id: 'uma-1',
      cardId: 100602,
      deck: { mode: 'linked', refId: 'deck-1' },
      parents: { mode: 'linked', refId: 'parents-1' },
      schedule: { mode: 'linked', refId: 'sched-1' }
    };

    const state: SetupLibraryState = {
      umas: [uma],
      decks: [deck],
      parents: [parents],
      schedules: [schedule]
    };
    saveSetupLibrary(state);

    const loaded = loadSetupLibrary();
    expect(loaded.umas).toHaveLength(1);
    expect(loaded.decks).toHaveLength(1);
    expect(loaded.parents).toHaveLength(1);
    expect(loaded.schedules).toHaveLength(1);
    expect(loaded.umas[0]?.deck).toEqual({ mode: 'linked', refId: 'deck-1' });
    expect(loaded.umas[0]?.skills).toBeNull();
    expect(countSlotUsage(loaded.umas, 'deck', 'deck-1')).toBe(1);
    expect(countSlotUsage(loaded.umas, 'parents', 'parents-1')).toBe(1);
    expect(countSlotUsage(loaded.umas, 'schedule', 'sched-1')).toBe(1);
  });

  it('resolves link-by-reference live updates and supports detached custom overrides', () => {
    const deckA: SetupDeckRecord = {
      id: 'deck-a',
      name: 'Shared Mile Deck',
      slots: createEmptyDeckData().slots.map((slot, index) =>
        index === 0 ? { ...slot, supportCardId: 30028 } : slot
      ),
      note: '',
      updatedAt: '2026-12-10T00:00:00Z'
    };
    const umaLinked: SetupUmaRecord = {
      ...createEmptyUmaRecord('global', { name: 'Oguri' }),
      deck: { mode: 'linked', refId: 'deck-a' }
    };
    const umaDetached: SetupUmaRecord = {
      ...createEmptyUmaRecord('global', { name: 'Taiki' }),
      deck: {
        mode: 'override',
        label: 'Taiki Custom Deck',
        sourceRefId: 'deck-a',
        data: {
          slots: createEmptyDeckData().slots.map((slot, index) =>
            index === 0 ? { ...slot, supportCardId: 30016 } : slot
          ),
          note: 'Custom stamina card'
        }
      }
    };

    const updatedDeckA: SetupDeckRecord = {
      ...deckA,
      slots: deckA.slots.map((slot, index) =>
        index === 1 ? { ...slot, supportCardId: 30010 } : slot
      )
    };

    const resolvedLinked = resolveSlot(umaLinked.deck, [updatedDeckA]);
    expect(resolvedLinked?.mode).toBe('linked');
    expect(resolvedLinked?.data?.slots[1]?.supportCardId).toBe(30010);

    const resolvedDetached = resolveSlot(umaDetached.deck, [updatedDeckA]);
    expect(resolvedDetached?.mode).toBe('override');
    expect(resolvedDetached?.data?.slots[0]?.supportCardId).toBe(30016);
    expect(resolvedDetached?.data?.slots[1]?.supportCardId).toBeNull();
  });

  it('arms an Uma setup directly into Career Helper skill presets, spark targets, and snapshot', () => {
    const skillList = saveUserSkillList({
      id: 'user-mile-cm',
      name: 'Mile Pace CM',
      core: [200101],
      bonus: [200102],
      block: [200199],
      distances: ['mile'],
      styles: ['pace'],
      builtIn: false,
      updatedAt: '2026-12-10T00:00:00Z'
    });
    const parents: SetupParentRecord = {
      id: 'parents-mile',
      name: 'Mile Parents',
      blue: [10, 20],
      pink: [110, 320],
      white: [200101],
      priority: 'whites',
      note: '',
      updatedAt: '2026-12-10T00:00:00Z'
    };
    const schedule: SetupScheduleRecord = {
      id: 'sched-mile',
      name: 'Mile G1s',
      region: 'global',
      entries: [
        { year: 2, program_id: 2005, turn: '04-1', name: 'Oka Sho', grade: 'G1' }
      ],
      cardId: null,
      scenarioId: null,
      style: null,
      note: '',
      updatedAt: '2026-12-10T00:00:00Z'
    };
    const uma: SetupUmaRecord = {
      ...createEmptyUmaRecord('global', { name: 'Oguri Mile' }),
      id: 'uma-mile',
      cardId: 100602,
      scenarioId: 4,
      style: 'senko',
      skills: { mode: 'linked', refId: skillList.id },
      parents: { mode: 'linked', refId: parents.id },
      schedule: { mode: 'linked', refId: schedule.id },
      statTargets: {
        min_speed: 1200,
        min_stamina: 650,
        min_power: 950,
        min_guts: 500,
        min_wiz: 1000
      }
    };

    const snapshot = armUmaSetupForCareerHelper({
      uma,
      decks: [],
      skillLists: loadSkillListLibrary(),
      parents: [parents],
      schedules: [schedule]
    });

    expect(snapshot.umaId).toBe('uma-mile');
    expect(snapshot.skillsPresetId).toBe('user-mile-cm');
    expect(snapshot.scheduleEntries).toHaveLength(1);
    expect(snapshot.statTargets?.min_speed).toBe(1200);

    const provider = createDummySparkPresetProvider();
    expect(provider.loadActivePresetId()).toBe('user-mile-cm');

    const storedTargets = loadStoredSparkTargets();
    expect(storedTargets.priority).toBe('whites');
    expect(storedTargets.wantedBlueStats).toContain(0);
    expect(storedTargets.wantedBlueStats).toContain(1);
    expect(storedTargets.wantedPinkKeys).toContain('turf');
    expect(storedTargets.wantedPinkKeys).toContain('mile');
    expect(storedTargets.wantedWhiteKeys.length).toBeGreaterThan(0);
    expect(loadActiveCareerSetup()?.name).toBe('Oguri Mile');
  });

  it('arms standalone parents and schedules without clearing unrelated active setup fields', () => {
    const parents: SetupParentRecord = {
      ...createEmptyParentData(),
      id: 'p-solo',
      name: 'Solo Blue Stamina',
      blue: [20],
      priority: 'blue',
      updatedAt: '2026-12-10T00:00:00Z'
    };
    armStandaloneParents(parents);

    const schedule: SetupScheduleRecord = {
      ...createEmptyScheduleData(),
      id: 's-solo',
      name: 'Solo Schedule',
      region: 'global',
      entries: [{ year: 3, program_id: 3010, turn: '12-2', name: 'Arima Kinen', grade: 'G1' }],
      updatedAt: '2026-12-10T00:00:00Z'
    };
    const afterSchedule = armStandaloneSchedule(schedule);
    expect(afterSchedule.parentsId).toBe('p-solo');
    expect(afterSchedule.scheduleId).toBe('s-solo');
    expect(afterSchedule.scheduleEntries).toHaveLength(1);
  });

  it('merges planned schedule races into Career Helper countdown with dedup and sorting', () => {
    const baseRaces: CareerScheduledRace[] = [
      {
        programId: 1001,
        turn: 24,
        turnsUntil: 4,
        yearLabel: 'Junior Year',
        scheduleLabel: 'Late Dec',
        badge: { id: '1001', name: 'Hopeful Stakes', shortName: 'Hopeful S.', grade: 'G1' },
        needFanCount: 1000,
        fanDeficit: 0,
        isGoal: true,
        goalRequirement: 'Top 5'
      },
      {
        programId: 2005,
        turn: 31,
        turnsUntil: 11,
        yearLabel: 'Classic Year',
        scheduleLabel: 'Early Apr',
        badge: { id: '2005', name: 'Oka Sho', shortName: 'Oka Sho', grade: 'G1' },
        needFanCount: 4500,
        fanDeficit: 0,
        isGoal: true,
        goalRequirement: 'Top 5'
      }
    ];
    const racePrograms = new Map<number, RaceProgramEntry>([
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
          turnLabel: 'Early Apr',
          years: ['classic'],
          needFanCount: 4500
        }
      ],
      [
        2008,
        {
          id: '1008',
          programId: 2008,
          raceInstanceId: 1008,
          name: 'Yayoi Sho',
          shortName: 'Yayoi Sho',
          grade: 'G2',
          month: 3,
          half: 1,
          turnLabel: 'Early Mar',
          years: ['classic'],
          needFanCount: 2500,
          distance: 2000,
          ground: 1
        }
      ]
    ]);

    const merged = mergePlannedScheduleRaces({
      baseRaces,
      plannedEntries: [
        { year: 1, program_id: 1000, turn: '09_01', name: 'Past Race', grade: 'G3' },
        { year: 2, program_id: 2005, turn: '04_01', name: 'Oka Sho', grade: 'G1' },
        { year: 2, program_id: 99999, turn: '03_01', name: 'Yayoi Sho', grade: 'G2' }
      ],
      currentTurn: 20,
      currentFans: 1500,
      racePrograms
    });

    expect(merged).toHaveLength(3);
    expect(merged[0]?.programId).toBe(1001);
    expect(merged[1]?.programId).toBe(2008);
    expect(merged[1]?.isPlanned).toBe(true);
    expect(merged[1]?.turnsUntil).toBe(9);
    expect(merged[1]?.fanDeficit).toBe(1000);
    expect(merged[2]?.programId).toBe(2005);
  });

  it('summarizes live stat target progress cleanly and returns null when unset', () => {
    expect(summarizeActiveSetupTargets(null, [800, 600, 700, 400, 800])).toBeNull();

    const progress = summarizeActiveSetupTargets(
      {
        umaId: 'u1',
        name: 'Oguri',
        cardId: 100602,
        scenarioId: 4,
        style: 'senko',
        deckId: null,
        deckCardIds: [],
        deckLabel: null,
        skillsPresetId: null,
        skillsLabel: null,
        parentsId: null,
        parentsLabel: null,
        scheduleId: null,
        scheduleLabel: null,
        scheduleEntries: [],
        statTargets: {
          min_speed: 1200,
          min_stamina: 600,
          min_power: 0,
          min_guts: 0,
          min_wiz: 900
        },
        updatedAt: '2026-12-10T00:00:00Z'
      },
      [950, 640, 700, 420, 910]
    );

    expect(progress).not.toBeNull();
    expect(progress?.total).toBe(3);
    expect(progress?.completed).toBe(2);
    expect(progress?.items.map((item) => [item.label, item.met])).toEqual([
      ['SPD', false],
      ['STA', true],
      ['WIT', true]
    ]);
  });

  it('imports remote career plans into modular library records without duplicating', () => {
    const remotePlan: CareerPlanRecord = {
      plan_id: 'plan-remote-1',
      account_id: '900000000001',
      region: 'global',
      name: 'Remote Oguri',
      card_id: 100602,
      scenario_id: 4,
      style: 'senko',
      targets: {
        min_speed: 1200,
        min_stamina: 650,
        min_power: 900,
        min_guts: 450,
        min_wiz: 950,
        skills: { needed: [200101], nice: [200102], avoid: [] }
      },
      deck: [{ role: 'train', kind: 'speed', picks: [30028], why: '' }],
      parents: [{ blue: [10], pink: [110], white: [200101], note: 'Spring' }],
      note: 'Imported note',
      visibility: 'private',
      share_id: null,
      share_path: null,
      created_at: '2026-12-08T00:00:00Z',
      updated_at: '2026-12-08T00:00:00Z'
    };

    const initial = loadSetupLibrary();
    const first = importRemoteCareerPlansIntoLibrary(initial, [remotePlan], (id) => `Uma ${id}`);
    expect(first).not.toBe(initial);
    expect(first.umas).toHaveLength(1);
    expect(first.umas[0]?.deck?.mode).toBe('override');
    expect(first.umas[0]?.skills?.mode).toBe('override');
    expect(first.umas[0]?.parents?.mode).toBe('override');

    const second = importRemoteCareerPlansIntoLibrary(first, [remotePlan], (id) => `Uma ${id}`);
    expect(second).toBe(first);
    expect(second.umas).toHaveLength(1);
  });

  it('maps parent data into StoredSparkTargets without dropping prior unrelated flags', () => {
    const targets = parentDataToSparkTargets({
      blue: [10, 50],
      pink: [110, 320, 210],
      white: [200101],
      priority: 'blue',
      note: ''
    });
    expect(targets.priority).toBe('blue');
    expect(targets.wantedBlueStats).toEqual([0, 4]);
    expect(targets.wantedPinkKeys).toContain('turf');
    expect(targets.wantedPinkKeys).toContain('mile');
    expect(targets.wantedPinkKeys).toContain('front');
    expect(targets.wantedWhiteKeys.length).toBeGreaterThan(0);
    expect(targets.hasExplicitWhiteSelection).toBe(true);
  });
});
