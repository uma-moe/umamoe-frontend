import { beforeEach, describe, expect, it } from 'vitest';
import type { CareerScheduledRace } from '@/components/game/career-types';
import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
import type { CareerPlanRecord } from '../career-plan-repository';
import { defaultStoredSparkTargets, loadStoredSparkTargets } from '../career-sparks';
import { createDummySparkPresetProvider, GENERAL_SPARK_PRESET } from '../spark-presets';
import {
  armStandaloneParents,
  armStandaloneSchedule,
  armStandaloneSkillList,
  armUmaSetupForCareerHelper,
  countSlotUsage,
  createEmptyDeckData,
  createEmptyParentData,
  createEmptyScheduleData,
  createEmptySkillListData,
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
  umaToCareerPlanUpsert,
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
      entries: [{ year: 2, program_id: 2005, turn: '04-1', name: 'Oka Sho', grade: 'G1' }],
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
      entries: [{ year: 2, program_id: 2005, turn: '04-1', name: 'Oka Sho', grade: 'G1' }],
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

  it.each(['empty', 'missing'] as const)(
    'clears the previous loop priorities when an ace has %s skill and spark slots',
    (state) => {
      const provider = createDummySparkPresetProvider();
      const library = { decks: [], skillLists: loadSkillListLibrary(), parents: [], schedules: [] };
      const loop = createEmptyUmaRecord('global', {
        runGoal: 'loop',
        skills: { mode: 'linked', refId: 'loop-front' },
        parents: {
          mode: 'override',
          label: 'Front sparks',
          data: { blue: [10], pink: [210], white: [201600], priority: 'whites', note: '' }
        }
      });
      const ace = createEmptyUmaRecord('global');
      if (state === 'missing') {
        ace.skills = { mode: 'linked', refId: 'missing-skills' };
        ace.parents = { mode: 'linked', refId: 'missing-sparks' };
      }

      armUmaSetupForCareerHelper({ ...library, uma: loop });
      expect(provider.loadActivePresetId()).toBe('loop-front');
      expect(loadStoredSparkTargets().priority).toBe('whites');

      const active = armUmaSetupForCareerHelper({ ...library, uma: ace });

      expect(active.skillsPresetId).toBeNull();
      expect(active.parentsId).toBeNull();
      expect(provider.loadActivePresetId()).toBe(GENERAL_SPARK_PRESET.id);
      expect(loadStoredSparkTargets()).toEqual(defaultStoredSparkTargets());
    }
  );

  it('keeps saved skill lists and comparison preferences when clearing career priorities', () => {
    const provider = createDummySparkPresetProvider();
    const saved = saveUserSkillList({
      ...createEmptySkillListData(),
      id: 'my-list',
      name: 'My list',
      core: [201601],
      builtIn: false,
      updatedAt: '2026-12-10T00:00:00Z'
    });
    armStandaloneSkillList(saved);
    provider.saveComparedPresetIds?.([saved.id, 'loop-front']);

    armUmaSetupForCareerHelper({
      uma: createEmptyUmaRecord('global'),
      decks: [],
      skillLists: loadSkillListLibrary(),
      parents: [],
      schedules: []
    });

    expect(loadSkillListLibrary()).toContainEqual(saved);
    expect(provider.loadComparedPresetIds?.()).toEqual([saved.id, 'loop-front']);
  });

  it('uses the career copy of a customized loop list without changing the source preset', () => {
    const provider = createDummySparkPresetProvider();
    const skillLists = loadSkillListLibrary();
    const custom = createEmptyUmaRecord('global', {
      runGoal: 'loop',
      skills: {
        mode: 'override',
        sourceRefId: 'loop-front',
        label: 'Custom list',
        data: {
          ...createEmptySkillListData(),
          core: [201601],
          bonus: [201611],
          distances: ['long']
        }
      }
    });

    const active = armUmaSetupForCareerHelper({
      uma: custom,
      decks: [],
      skillLists,
      parents: [],
      schedules: []
    });
    const selected = provider
      .loadUserPresets()
      .find((preset) => preset.id === active.skillsPresetId);

    expect(selected?.skill_ids).toEqual([201601]);
    expect(selected?.nice_skill_ids).toEqual([201611]);
    expect(provider.loadActivePresetId()).toBe(active.skillsPresetId);
    expect(loadActiveCareerSetup()?.distances).toEqual(['long']);
    expect(loadSkillListLibrary()).toEqual(skillLists);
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
        distances: [],
        runGoal: 'run',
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

  it('retains a green-only parent target when saving and importing a career plan', () => {
    const data = { ...createEmptyParentData(), green: [1002010, 1003020] };
    const uma = createEmptyUmaRecord('global', {
      cardId: 100101,
      scenarioId: 1,
      style: 'nige',
      parents: { mode: 'override', label: 'Uniques', data }
    });
    const payload = umaToCareerPlanUpsert({ uma, decks: [], parents: [], skillLists: [] });
    if (!payload) throw new Error('Expected a complete career plan.');

    const remote: CareerPlanRecord = {
      ...payload,
      account_id: '900000000001',
      plan_id: 'green-only',
      visibility: 'private',
      share_id: null,
      share_path: null,
      created_at: '',
      updated_at: ''
    };
    const imported = importRemoteCareerPlansIntoLibrary(loadSetupLibrary(), [remote], String);
    saveSetupLibrary(imported);

    expect(payload.parents).toEqual([
      { blue: [], pink: [], white: [], green: [1002010, 1003020], note: null }
    ]);
    expect(loadSetupLibrary().umas[0]?.parents).toMatchObject({ mode: 'override', data });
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
