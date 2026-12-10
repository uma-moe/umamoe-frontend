<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import type { RaceScheduleYear } from '@/components/game/race-types';
  import Tabs, { type TabItem } from '@/components/navigation/Tabs.svelte';
  import CharacterSelectDialog from '@/components/pickers/CharacterSelectDialog.svelte';
  import type {
    CharacterPickerOption,
    SupportCardPickerOption
  } from '@/components/pickers/picker-types';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import { watchFactors } from '@/lib/game-data/factors/factors';
  import {
    loadRaceProgramLookup,
    loadRaceSchedule,
    type RaceProgramEntry
  } from '@/lib/game-data/racing/races';
  import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import { normalizeRegion, type GameRegion } from '../../companion-live-state';
  import type { SupportRosterEntry } from '../../companion-repository';
  import { buildDraftOptimizerPath } from '../career-draft-pricing';
  import {
    careerPlanRepository,
    type CareerPlanVisibility
  } from '../career-plan-repository';
  import type { MasterSupportCardEffects } from '../local-master';
  import { raceScheduleRepository } from '../race-schedule-repository';
  import { USER_SPARK_PRESETS_UPDATED_EVENT } from '../spark-presets';
  import {
    ACTIVE_CAREER_SETUP_UPDATED_EVENT,
    armStandaloneDeck,
    armStandaloneParents,
    armStandaloneSchedule,
    armStandaloneSkillList,
    armUmaSetupForCareerHelper,
    cloneDeckData,
    cloneParentData,
    cloneScheduleData,
    cloneSkillListData,
    countSlotUsage,
    createEmptyDeckData,
    createEmptyParentData,
    createEmptyScheduleData,
    createEmptySkillListData,
    createEmptyUmaRecord,
    createSetupId,
    deleteUserSkillList,
    importRemoteCareerPlansIntoLibrary,
    importSkillListShareCode,
    loadActiveCareerSetup,
    loadSetupLibrary,
    loadSkillListLibrary,
    mergeRemoteSchedules,
    resolveSlot,
    saveSetupLibrary,
    saveUserSkillList,
    umaToCareerPlanUpsert,
    type ActiveCareerSetupSnapshot,
    type SetupCategory,
    type SetupDeckData,
    type SetupDeckRecord,
    type SetupLibraryState,
    type SetupParentData,
    type SetupParentRecord,
    type SetupScheduleData,
    type SetupScheduleRecord,
    type SetupSkillListData,
    type SetupSkillListRecord,
    type SetupSlotKind,
    type SetupUmaRecord
  } from './setup-library';
  import SetupDeckEditor from './SetupDeckEditor.svelte';
  import SetupParentsEditor from './SetupParentsEditor.svelte';
  import SetupSchedulesEditor from './SetupSchedulesEditor.svelte';
  import SetupSkillsEditor from './SetupSkillsEditor.svelte';
  import SetupUmaSheet from './SetupUmaSheet.svelte';
  import './career-setup-binder.css';

  interface Props {
    accountId: string;
    region: GameRegion;
    scenarios: ReadonlyArray<{ id: number; label: string }>;
    characterOptions: CharacterPickerOption[];
    characterOptionsLoading?: boolean;
    characterName: (cardId: number) => string;
    supportCardName: (supportCardId: number) => string;
    supportCards: SupportCardPickerOption[];
    roster: SupportRosterEntry[];
    localSkills?: ReadonlyMap<number, SkillData> | null;
    localPrograms?: ReadonlyMap<number, RaceProgramEntry> | null;
    localSupportEffects?: ReadonlyMap<number, MasterSupportCardEffects> | null;
    localSupportHints?: ReadonlyMap<number, number[]> | null;
    localSupportLevels?: ReadonlyMap<number, number[]> | null;
    onRegionChange?: (region: GameRegion) => void;
  }

  let {
    accountId,
    region = $bindable(),
    scenarios,
    characterOptions,
    characterOptionsLoading = false,
    characterName,
    supportCardName,
    supportCards,
    roster,
    localSkills = null,
    localPrograms = null,
    localSupportEffects = null,
    localSupportHints = null,
    localSupportLevels = null,
    onRegionChange
  }: Props = $props();

  const REGION_OPTIONS = [
    { value: 'global', label: 'Global' },
    { value: 'jp', label: 'JP' }
  ];

  interface UmaEditReturn {
    umaId: string;
    umaName: string;
    slot: SetupSlotKind;
    mode: 'linked' | 'override';
  }

  const initialLibrary = loadSetupLibrary();
  const initialSkills = loadSkillListLibrary();

  let library = $state<SetupLibraryState>(initialLibrary);
  let skillLists = $state<SetupSkillListRecord[]>(initialSkills);
  let activeCategory = $state<SetupCategory>('umas');

  let selectedUmaId = $state<string | null>(initialLibrary.umas[0]?.id ?? null);
  let selectedDeckId = $state<string | null>(initialLibrary.decks[0]?.id ?? null);
  let selectedSkillListId = $state<string | null>(initialSkills[0]?.id ?? null);
  let selectedParentId = $state<string | null>(initialLibrary.parents[0]?.id ?? null);
  let selectedScheduleId = $state<string | null>(initialLibrary.schedules[0]?.id ?? null);

  let editReturn = $state<UmaEditReturn | null>(null);
  let traineePickerOpen = $state(false);
  let activeSetup = $state<ActiveCareerSetupSnapshot | null>(loadActiveCareerSetup());

  let baseSkills = $state.raw<ReadonlyMap<number, SkillData> | null>(null);
  let basePrograms = $state.raw<ReadonlyMap<number, RaceProgramEntry> | null>(null);
  let scheduleYears = $state.raw<RaceScheduleYear[]>([]);
  let raceCatalogError = $state('');

  let umaError = $state('');
  let umaNotice = $state('');
  let pricingBusy = $state(false);
  let syncBusy = $state(false);
  let planCopied = $state(false);
  let scheduleShareBusy = $state(false);
  let scheduleCopied = $state(false);

  let hydratedRemoteKey = '';

  const skillCatalog = $derived(localSkills && localSkills.size > 0 ? localSkills : baseSkills);
  const programs = $derived(localPrograms && localPrograms.size > 0 ? localPrograms : basePrograms);

  const selectedUma = $derived(
    library.umas.find((item) => item.id === selectedUmaId) ?? library.umas[0] ?? null
  );
  const selectedDeck = $derived(
    library.decks.find((item) => item.id === selectedDeckId) ?? library.decks[0] ?? null
  );
  const selectedSkillList = $derived(
    skillLists.find((item) => item.id === selectedSkillListId) ?? skillLists[0] ?? null
  );
  const selectedParent = $derived(
    library.parents.find((item) => item.id === selectedParentId) ?? library.parents[0] ?? null
  );
  const selectedSchedule = $derived(
    library.schedules.find((item) => item.id === selectedScheduleId) ?? library.schedules[0] ?? null
  );

  const returnUma = $derived(
    editReturn ? (library.umas.find((item) => item.id === editReturn?.umaId) ?? null) : null
  );

  const returnUmaDeckSlots = $derived.by(() => {
    if (!returnUma) return null;
    return resolveSlot(returnUma.deck, library.decks)?.data?.slots ?? null;
  });

  const returnUmaSkillIds = $derived.by(() => {
    if (!returnUma) return [];
    const sk = resolveSlot(returnUma.skills, skillLists)?.data;
    return sk ? [...sk.core, ...sk.bonus] : [];
  });

  const tabs = $derived<TabItem[]>([
    {
      id: 'umas',
      label: 'Umas',
      icon: 'user',
      badge: library.umas.length > 0 ? String(library.umas.length) : undefined
    },
    {
      id: 'decks',
      label: 'Decks',
      icon: 'cards',
      badge: library.decks.length > 0 ? String(library.decks.length) : undefined
    },
    {
      id: 'skills',
      label: 'Skills',
      icon: 'tune',
      badge: skillLists.length > 0 ? String(skillLists.length) : undefined
    },
    {
      id: 'parents',
      label: 'Parents',
      icon: 'lineage',
      badge: library.parents.length > 0 ? String(library.parents.length) : undefined
    },
    {
      id: 'schedules',
      label: 'Schedules',
      icon: 'calendar',
      badge: library.schedules.length > 0 ? String(library.schedules.length) : undefined
    }
  ]);

  function commitLibrary(next: SetupLibraryState): void {
    library = next;
    saveSetupLibrary(next);
    refreshArmedIfAffected(next, skillLists);
  }

  function refreshArmedIfAffected(
    nextLib: SetupLibraryState,
    nextSkills: readonly SetupSkillListRecord[]
  ): void {
    const currentArmed = activeSetup;
    if (!currentArmed) return;
    if (currentArmed.umaId) {
      const armedUma = nextLib.umas.find((u) => u.id === currentArmed.umaId);
      if (armedUma) {
        activeSetup = armUmaSetupForCareerHelper({
          uma: armedUma,
          decks: nextLib.decks,
          skillLists: nextSkills,
          parents: nextLib.parents,
          schedules: nextLib.schedules
        });
      }
      return;
    }
    if (currentArmed.deckId) {
      const armedDeck = nextLib.decks.find((d) => d.id === currentArmed.deckId);
      if (armedDeck) activeSetup = armStandaloneDeck(armedDeck);
    }
    if (currentArmed.parentsId) {
      const armedParents = nextLib.parents.find((p) => p.id === currentArmed.parentsId);
      if (armedParents) activeSetup = armStandaloneParents(armedParents);
    }
    if (currentArmed.scheduleId) {
      const armedSchedule = nextLib.schedules.find((s) => s.id === currentArmed.scheduleId);
      if (armedSchedule) activeSetup = armStandaloneSchedule(armedSchedule);
    }
  }

  function switchCategory(next: SetupCategory): void {
    activeCategory = next;
    if (next === 'umas') editReturn = null;
  }

  function handleRegionChange(nextValue: string): void {
    const nextRegion = normalizeRegion(nextValue);
    region = nextRegion;
    onRegionChange?.(nextRegion);
  }

  function createNewUma(cardId: number | null = null): void {
    const name = cardId ? `${characterName(cardId)} Setup` : `Uma Setup ${library.umas.length + 1}`;
    const created = createEmptyUmaRecord(region, { name, cardId });
    commitLibrary({ ...library, umas: [created, ...library.umas] });
    selectedUmaId = created.id;
    activeCategory = 'umas';
    editReturn = null;
    umaError = '';
    umaNotice = '';
  }

  function updateSelectedUma(updater: (current: SetupUmaRecord) => SetupUmaRecord): void {
    if (!selectedUma) return;
    const targetId = selectedUma.id;
    const now = new Date().toISOString();
    const nextUmas = library.umas.map((item) =>
      item.id === targetId ? { ...updater(item), updatedAt: now } : item
    );
    commitLibrary({ ...library, umas: nextUmas });
    umaError = '';
    umaNotice = '';
    const updated = nextUmas.find((u) => u.id === targetId);
    if (updated) void syncUmaToRemote(updated);
  }

  function updateUmaById(umaId: string, updater: (current: SetupUmaRecord) => SetupUmaRecord): void {
    const now = new Date().toISOString();
    const nextUmas = library.umas.map((item) =>
      item.id === umaId ? { ...updater(item), updatedAt: now } : item
    );
    commitLibrary({ ...library, umas: nextUmas });
    const updated = nextUmas.find((u) => u.id === umaId);
    if (updated) void syncUmaToRemote(updated);
  }

  let remoteSyncTimers = new Map<string, ReturnType<typeof setTimeout>>();

  function syncUmaToRemote(uma: SetupUmaRecord): void {
    if (!accountId) return;
    const prev = remoteSyncTimers.get(uma.id);
    if (prev) clearTimeout(prev);
    const timer = setTimeout(() => {
      remoteSyncTimers.delete(uma.id);
      const payload = umaToCareerPlanUpsert({
        uma,
        decks: library.decks,
        skillLists,
        parents: library.parents
      });
      if (!payload) return;
      void careerPlanRepository
        .save(accountId, payload)
        .then((saved) => {
          library = {
            ...library,
            umas: library.umas.map((u) =>
              u.id === uma.id
                ? {
                    ...u,
                    remotePlanId: saved.plan_id,
                    visibility: saved.visibility,
                    shareId: saved.share_id,
                    sharePath: saved.share_path
                  }
                : u
            )
          };
          saveSetupLibrary(library);
        })
        .catch(() => undefined);
    }, 800);
    remoteSyncTimers.set(uma.id, timer);
  }

  function duplicateSelectedUma(): void {
    if (!selectedUma) return;
    const now = new Date().toISOString();
    const copy: SetupUmaRecord = {
      ...selectedUma,
      id: createSetupId('uma'),
      name: `${selectedUma.name} (Copy)`,
      deck:
        selectedUma.deck?.mode === 'override'
          ? { ...selectedUma.deck, data: cloneDeckData(selectedUma.deck.data) }
          : selectedUma.deck,
      skills:
        selectedUma.skills?.mode === 'override'
          ? { ...selectedUma.skills, data: cloneSkillListData(selectedUma.skills.data) }
          : selectedUma.skills,
      parents:
        selectedUma.parents?.mode === 'override'
          ? { ...selectedUma.parents, data: cloneParentData(selectedUma.parents.data) }
          : selectedUma.parents,
      schedule:
        selectedUma.schedule?.mode === 'override'
          ? { ...selectedUma.schedule, data: cloneScheduleData(selectedUma.schedule.data) }
          : selectedUma.schedule,
      statTargets: selectedUma.statTargets ? { ...selectedUma.statTargets } : null,
      remotePlanId: null,
      visibility: 'private',
      shareId: null,
      sharePath: null,
      updatedAt: now
    };
    commitLibrary({ ...library, umas: [copy, ...library.umas] });
    selectedUmaId = copy.id;
  }

  function deleteSelectedUma(): void {
    if (!selectedUma) return;
    const target = selectedUma;
    const nextUmas = library.umas.filter((item) => item.id !== target.id);
    commitLibrary({ ...library, umas: nextUmas });
    selectedUmaId = nextUmas[0]?.id ?? null;
    if (accountId && target.remotePlanId) {
      void careerPlanRepository.remove(accountId, target.remotePlanId).catch(() => undefined);
    }
  }

  function createNewDeck(initialName?: string): SetupDeckRecord {
    const record: SetupDeckRecord = {
      id: createSetupId('deck'),
      name: initialName ?? `Deck ${library.decks.length + 1}`,
      ...createEmptyDeckData(),
      updatedAt: new Date().toISOString()
    };
    commitLibrary({ ...library, decks: [record, ...library.decks] });
    selectedDeckId = record.id;
    return record;
  }

  function updateDeck(deckId: string, updater: (current: SetupDeckRecord) => SetupDeckRecord): void {
    const now = new Date().toISOString();
    commitLibrary({
      ...library,
      decks: library.decks.map((item) =>
        item.id === deckId ? { ...updater(item), updatedAt: now } : item
      )
    });
  }

  function duplicateDeck(deck: SetupDeckRecord): void {
    const copy: SetupDeckRecord = {
      ...cloneDeckData(deck),
      id: createSetupId('deck'),
      name: `${deck.name} (Copy)`,
      updatedAt: new Date().toISOString()
    };
    commitLibrary({ ...library, decks: [copy, ...library.decks] });
    selectedDeckId = copy.id;
  }

  function deleteDeck(deckId: string): void {
    const nextDecks = library.decks.filter((item) => item.id !== deckId);
    const nextUmas = library.umas.map((uma) =>
      uma.deck?.mode === 'linked' && uma.deck.refId === deckId ? { ...uma, deck: null } : uma
    );
    commitLibrary({ ...library, decks: nextDecks, umas: nextUmas });
    selectedDeckId = nextDecks[0]?.id ?? null;
  }

  function createNewSkillList(initialName?: string): SetupSkillListRecord {
    const saved = saveUserSkillList({
      id: createSetupId('skills'),
      name: initialName ?? `Skill List ${skillLists.filter((s) => !s.builtIn).length + 1}`,
      builtIn: false,
      ...createEmptySkillListData(),
      updatedAt: new Date().toISOString()
    });
    skillLists = loadSkillListLibrary();
    selectedSkillListId = saved.id;
    return saved;
  }

  function updateSkillList(
    skillListId: string,
    updater: (current: SetupSkillListRecord) => SetupSkillListRecord
  ): void {
    const target = skillLists.find((item) => item.id === skillListId);
    if (!target || target.builtIn) return;
    const next = updater(target);
    saveUserSkillList(next);
    skillLists = loadSkillListLibrary();
    refreshArmedIfAffected(library, skillLists);
  }

  function duplicateSkillList(record: SetupSkillListRecord): SetupSkillListRecord {
    const saved = saveUserSkillList({
      ...cloneSkillListData(record),
      id: createSetupId('skills'),
      name: `${record.name} (Copy)`,
      builtIn: false,
      updatedAt: new Date().toISOString()
    });
    skillLists = loadSkillListLibrary();
    selectedSkillListId = saved.id;
    return saved;
  }

  function deleteSkillList(skillListId: string): void {
    deleteUserSkillList(skillListId);
    skillLists = loadSkillListLibrary();
    const nextUmas = library.umas.map((uma) =>
      uma.skills?.mode === 'linked' && uma.skills.refId === skillListId
        ? { ...uma, skills: null }
        : uma
    );
    commitLibrary({ ...library, umas: nextUmas });
    selectedSkillListId = skillLists[0]?.id ?? null;
  }

  function handleImportSkillCode(rawCode: string): void {
    const imported = importSkillListShareCode(rawCode);
    skillLists = loadSkillListLibrary();
    selectedSkillListId = imported.id;
  }

  function createNewParent(initialName?: string): SetupParentRecord {
    const record: SetupParentRecord = {
      id: createSetupId('parents'),
      name: initialName ?? `Parents ${library.parents.length + 1}`,
      ...createEmptyParentData(),
      updatedAt: new Date().toISOString()
    };
    commitLibrary({ ...library, parents: [record, ...library.parents] });
    selectedParentId = record.id;
    return record;
  }

  function updateParent(
    parentId: string,
    updater: (current: SetupParentRecord) => SetupParentRecord
  ): void {
    const now = new Date().toISOString();
    commitLibrary({
      ...library,
      parents: library.parents.map((item) =>
        item.id === parentId ? { ...updater(item), updatedAt: now } : item
      )
    });
  }

  function duplicateParent(record: SetupParentRecord): void {
    const copy: SetupParentRecord = {
      ...cloneParentData(record),
      id: createSetupId('parents'),
      name: `${record.name} (Copy)`,
      updatedAt: new Date().toISOString()
    };
    commitLibrary({ ...library, parents: [copy, ...library.parents] });
    selectedParentId = copy.id;
  }

  function deleteParent(parentId: string): void {
    const nextParents = library.parents.filter((item) => item.id !== parentId);
    const nextUmas = library.umas.map((uma) =>
      uma.parents?.mode === 'linked' && uma.parents.refId === parentId
        ? { ...uma, parents: null }
        : uma
    );
    commitLibrary({ ...library, parents: nextParents, umas: nextUmas });
    selectedParentId = nextParents[0]?.id ?? null;
  }

  function createNewSchedule(initialName?: string, cardId: number | null = null): SetupScheduleRecord {
    const record: SetupScheduleRecord = {
      id: createSetupId('schedule'),
      name: initialName ?? `Schedule ${library.schedules.length + 1}`,
      region,
      ...createEmptyScheduleData(cardId),
      remoteScheduleId: null,
      visibility: 'private',
      shareId: null,
      sharePath: null,
      updatedAt: new Date().toISOString()
    };
    commitLibrary({ ...library, schedules: [record, ...library.schedules] });
    selectedScheduleId = record.id;
    return record;
  }

  let scheduleSyncTimers = new Map<string, ReturnType<typeof setTimeout>>();

  function syncScheduleToRemote(record: SetupScheduleRecord): void {
    if (!accountId || !record.name.trim()) return;
    const prev = scheduleSyncTimers.get(record.id);
    if (prev) clearTimeout(prev);
    const timer = setTimeout(() => {
      scheduleSyncTimers.delete(record.id);
      void raceScheduleRepository
        .save(accountId, {
          region: record.region,
          name: record.name.trim(),
          card_id: record.cardId,
          scenario_id: record.scenarioId,
          style: record.style,
          entries: record.entries,
          note: record.note.trim() || null
        })
        .then((saved) => {
          library = {
            ...library,
            schedules: library.schedules.map((s) =>
              s.id === record.id
                ? {
                    ...s,
                    remoteScheduleId: saved.schedule_id,
                    visibility: saved.visibility,
                    shareId: saved.share_id,
                    sharePath: saved.share_path
                  }
                : s
            )
          };
          saveSetupLibrary(library);
        })
        .catch(() => undefined);
    }, 900);
    scheduleSyncTimers.set(record.id, timer);
  }

  function updateSchedule(
    scheduleId: string,
    updater: (current: SetupScheduleRecord) => SetupScheduleRecord
  ): void {
    const now = new Date().toISOString();
    const nextSchedules = library.schedules.map((item) =>
      item.id === scheduleId ? { ...updater(item), updatedAt: now } : item
    );
    commitLibrary({ ...library, schedules: nextSchedules });
    const updated = nextSchedules.find((s) => s.id === scheduleId);
    if (updated) syncScheduleToRemote(updated);
  }

  function duplicateSchedule(record: SetupScheduleRecord): void {
    const copy: SetupScheduleRecord = {
      ...cloneScheduleData(record),
      id: createSetupId('schedule'),
      name: `${record.name} (Copy)`,
      region: record.region,
      remoteScheduleId: null,
      visibility: 'private',
      shareId: null,
      sharePath: null,
      updatedAt: new Date().toISOString()
    };
    commitLibrary({ ...library, schedules: [copy, ...library.schedules] });
    selectedScheduleId = copy.id;
  }

  function deleteSchedule(scheduleId: string): void {
    const target = library.schedules.find((s) => s.id === scheduleId);
    const nextSchedules = library.schedules.filter((item) => item.id !== scheduleId);
    const nextUmas = library.umas.map((uma) =>
      uma.schedule?.mode === 'linked' && uma.schedule.refId === scheduleId
        ? { ...uma, schedule: null }
        : uma
    );
    commitLibrary({ ...library, schedules: nextSchedules, umas: nextUmas });
    selectedScheduleId = nextSchedules[0]?.id ?? null;
    if (accountId && target?.remoteScheduleId) {
      void raceScheduleRepository.remove(accountId, target.remoteScheduleId).catch(() => undefined);
    }
  }

  function linkSlotOnSelectedUma(kind: SetupSlotKind, refId: string): void {
    updateSelectedUma((current) => ({ ...current, [kind]: { mode: 'linked', refId } }));
  }

  function clearSlotOnSelectedUma(kind: SetupSlotKind): void {
    updateSelectedUma((current) => ({ ...current, [kind]: null }));
  }

  function createAndLinkSlotForSelectedUma(kind: SetupSlotKind): void {
    if (!selectedUma) return;
    const uma = selectedUma;
    if (kind === 'deck') {
      const created = createNewDeck(`${uma.name} Deck`);
      updateUmaById(uma.id, (current) => ({
        ...current,
        deck: { mode: 'linked', refId: created.id }
      }));
      editReturn = { umaId: uma.id, umaName: uma.name, slot: 'deck', mode: 'linked' };
      activeCategory = 'decks';
    } else if (kind === 'skills') {
      const created = createNewSkillList(`${uma.name} Skills`);
      updateUmaById(uma.id, (current) => ({
        ...current,
        skills: { mode: 'linked', refId: created.id }
      }));
      editReturn = { umaId: uma.id, umaName: uma.name, slot: 'skills', mode: 'linked' };
      activeCategory = 'skills';
    } else if (kind === 'parents') {
      const created = createNewParent(`${uma.name} Parents`);
      updateUmaById(uma.id, (current) => ({
        ...current,
        parents: { mode: 'linked', refId: created.id }
      }));
      editReturn = { umaId: uma.id, umaName: uma.name, slot: 'parents', mode: 'linked' };
      activeCategory = 'parents';
    } else {
      const created = createNewSchedule(`${uma.name} Schedule`, uma.cardId);
      updateUmaById(uma.id, (current) => ({
        ...current,
        schedule: { mode: 'linked', refId: created.id }
      }));
      editReturn = { umaId: uma.id, umaName: uma.name, slot: 'schedule', mode: 'linked' };
      activeCategory = 'schedules';
    }
  }

  function editSlotForSelectedUma(kind: SetupSlotKind): void {
    if (!selectedUma) return;
    const uma = selectedUma;
    const slot = uma[kind];
    if (!slot) return;
    const categoryForKind: Record<SetupSlotKind, SetupCategory> = {
      deck: 'decks',
      skills: 'skills',
      parents: 'parents',
      schedule: 'schedules'
    };
    if (slot.mode === 'linked') {
      if (kind === 'deck') selectedDeckId = slot.refId;
      if (kind === 'skills') selectedSkillListId = slot.refId;
      if (kind === 'parents') selectedParentId = slot.refId;
      if (kind === 'schedule') selectedScheduleId = slot.refId;
      editReturn = { umaId: uma.id, umaName: uma.name, slot: kind, mode: 'linked' };
      activeCategory = categoryForKind[kind];
    } else {
      editReturn = { umaId: uma.id, umaName: uma.name, slot: kind, mode: 'override' };
      activeCategory = categoryForKind[kind];
    }
  }

  function detachSlotOnSelectedUma(kind: SetupSlotKind): void {
    if (!selectedUma) return;
    const uma = selectedUma;
    if (kind === 'deck') {
      const resolved = resolveSlot(uma.deck, library.decks);
      if (!resolved?.data) return;
      updateUmaById(uma.id, (current) => ({
        ...current,
        deck: {
          mode: 'override',
          label: `${resolved.label} (Custom)`,
          sourceRefId: resolved.refId,
          data: cloneDeckData(resolved.data!)
        }
      }));
      editReturn = { umaId: uma.id, umaName: uma.name, slot: 'deck', mode: 'override' };
      activeCategory = 'decks';
    } else if (kind === 'skills') {
      const resolved = resolveSlot(uma.skills, skillLists);
      if (!resolved?.data) return;
      updateUmaById(uma.id, (current) => ({
        ...current,
        skills: {
          mode: 'override',
          label: `${resolved.label} (Custom)`,
          sourceRefId: resolved.refId,
          data: cloneSkillListData(resolved.data!)
        }
      }));
      editReturn = { umaId: uma.id, umaName: uma.name, slot: 'skills', mode: 'override' };
      activeCategory = 'skills';
    } else if (kind === 'parents') {
      const resolved = resolveSlot(uma.parents, library.parents);
      if (!resolved?.data) return;
      updateUmaById(uma.id, (current) => ({
        ...current,
        parents: {
          mode: 'override',
          label: `${resolved.label} (Custom)`,
          sourceRefId: resolved.refId,
          data: cloneParentData(resolved.data!)
        }
      }));
      editReturn = { umaId: uma.id, umaName: uma.name, slot: 'parents', mode: 'override' };
      activeCategory = 'parents';
    } else {
      const resolved = resolveSlot(uma.schedule, library.schedules);
      if (!resolved?.data) return;
      updateUmaById(uma.id, (current) => ({
        ...current,
        schedule: {
          mode: 'override',
          label: `${resolved.label} (Custom)`,
          sourceRefId: resolved.refId,
          data: cloneScheduleData(resolved.data!)
        }
      }));
      editReturn = { umaId: uma.id, umaName: uma.name, slot: 'schedule', mode: 'override' };
      activeCategory = 'schedules';
    }
  }

  function promoteOverrideForUma(uma: SetupUmaRecord, kind: SetupSlotKind): void {
    const slot = uma[kind];
    if (!slot || slot.mode !== 'override') return;
    if (kind === 'deck' && uma.deck?.mode === 'override') {
      const created: SetupDeckRecord = {
        ...cloneDeckData(uma.deck.data),
        id: createSetupId('deck'),
        name: uma.deck.label.replace(/\s*\(Custom\)$/, '').trim() || `${uma.name} Deck`,
        updatedAt: new Date().toISOString()
      };
      commitLibrary({
        ...library,
        decks: [created, ...library.decks],
        umas: library.umas.map((item) =>
          item.id === uma.id ? { ...item, deck: { mode: 'linked', refId: created.id } } : item
        )
      });
      selectedDeckId = created.id;
    } else if (kind === 'skills' && uma.skills?.mode === 'override') {
      const saved = saveUserSkillList({
        ...cloneSkillListData(uma.skills.data),
        id: createSetupId('skills'),
        name: uma.skills.label.replace(/\s*\(Custom\)$/, '').trim() || `${uma.name} Skills`,
        builtIn: false,
        updatedAt: new Date().toISOString()
      });
      skillLists = loadSkillListLibrary();
      updateUmaById(uma.id, (current) => ({
        ...current,
        skills: { mode: 'linked', refId: saved.id }
      }));
      selectedSkillListId = saved.id;
    } else if (kind === 'parents' && uma.parents?.mode === 'override') {
      const created: SetupParentRecord = {
        ...cloneParentData(uma.parents.data),
        id: createSetupId('parents'),
        name: uma.parents.label.replace(/\s*\(Custom\)$/, '').trim() || `${uma.name} Parents`,
        updatedAt: new Date().toISOString()
      };
      commitLibrary({
        ...library,
        parents: [created, ...library.parents],
        umas: library.umas.map((item) =>
          item.id === uma.id ? { ...item, parents: { mode: 'linked', refId: created.id } } : item
        )
      });
      selectedParentId = created.id;
    } else if (kind === 'schedule' && uma.schedule?.mode === 'override') {
      const created: SetupScheduleRecord = {
        ...cloneScheduleData(uma.schedule.data),
        id: createSetupId('schedule'),
        name: uma.schedule.label.replace(/\s*\(Custom\)$/, '').trim() || `${uma.name} Schedule`,
        region: uma.region,
        remoteScheduleId: null,
        visibility: 'private',
        shareId: null,
        sharePath: null,
        updatedAt: new Date().toISOString()
      };
      commitLibrary({
        ...library,
        schedules: [created, ...library.schedules],
        umas: library.umas.map((item) =>
          item.id === uma.id ? { ...item, schedule: { mode: 'linked', refId: created.id } } : item
        )
      });
      selectedScheduleId = created.id;
    }
    if (editReturn && editReturn.umaId === uma.id && editReturn.slot === kind) {
      editReturn = { ...editReturn, mode: 'linked' };
    }
  }

  function handleArmUma(): void {
    if (!selectedUma) return;
    activeSetup = armUmaSetupForCareerHelper({
      uma: selectedUma,
      decks: library.decks,
      skillLists,
      parents: library.parents,
      schedules: library.schedules
    });
    umaNotice = 'Active in Career Helper.';
  }

  async function handlePriceInSimulator(): Promise<void> {
    if (!selectedUma || !selectedUma.cardId || !selectedUma.statTargets || pricingBusy) return;
    pricingBusy = true;
    umaError = '';
    const resolvedSkills = resolveSlot(selectedUma.skills, skillLists)?.data;
    const tab = window.open('', '_blank');
    try {
      const path = await buildDraftOptimizerPath({
        cardId: selectedUma.cardId,
        style: selectedUma.style ?? 'senko',
        targets: {
          ...selectedUma.statTargets,
          skills: {
            needed: resolvedSkills?.core ?? [],
            nice: resolvedSkills?.bonus ?? [],
            avoid: resolvedSkills?.block ?? []
          }
        }
      });
      if (!path) {
        tab?.close();
        umaError = 'Set minimum stat targets before pricing in the simulator.';
        return;
      }
      const url = new URL(path, window.location.origin).href;
      if (tab) tab.location.replace(url);
      else window.location.assign(url);
    } catch (reason: unknown) {
      tab?.close();
      umaError = reason instanceof Error ? reason.message : 'Could not open simulator.';
    } finally {
      pricingBusy = false;
    }
  }

  async function handleToggleUmaShare(visibility: CareerPlanVisibility): Promise<void> {
    if (!accountId || !selectedUma?.remotePlanId || syncBusy) return;
    syncBusy = true;
    umaError = '';
    try {
      const updated = await careerPlanRepository.setVisibility(
        accountId,
        selectedUma.remotePlanId,
        visibility
      );
      updateSelectedUma((current) => ({
        ...current,
        visibility: updated.visibility,
        shareId: updated.share_id,
        sharePath: updated.share_path
      }));
    } catch (reason: unknown) {
      umaError = reason instanceof Error ? reason.message : 'Could not update share visibility.';
    } finally {
      syncBusy = false;
    }
  }

  function handleCopyUmaShareLink(): void {
    if (!selectedUma?.shareId) return;
    const path = selectedUma.sharePath ?? `/career-plans/${selectedUma.shareId}`;
    const url = new URL(path, window.location.origin).href;
    void navigator.clipboard
      ?.writeText(url)
      .then(() => {
        planCopied = true;
        setTimeout(() => {
          planCopied = false;
        }, 1800);
      })
      .catch(() => undefined);
  }

  async function handleToggleScheduleShare(
    record: SetupScheduleRecord,
    visibility: CareerPlanVisibility
  ): Promise<void> {
    if (!accountId || !record.remoteScheduleId || scheduleShareBusy) return;
    scheduleShareBusy = true;
    try {
      const updated = await raceScheduleRepository.setVisibility(
        accountId,
        record.remoteScheduleId,
        visibility
      );
      updateSchedule(record.id, (current) => ({
        ...current,
        visibility: updated.visibility,
        shareId: updated.share_id,
        sharePath: updated.share_path
      }));
    } finally {
      scheduleShareBusy = false;
    }
  }

  function handleCopyScheduleShareLink(record: SetupScheduleRecord): void {
    if (!record.shareId) return;
    const path = record.sharePath ?? `/race-schedules/${record.shareId}`;
    const url = new URL(path, window.location.origin).href;
    void navigator.clipboard
      ?.writeText(url)
      .then(() => {
        scheduleCopied = true;
        setTimeout(() => {
          scheduleCopied = false;
        }, 1800);
      })
      .catch(() => undefined);
  }

  function handleTraineePick(values: string[]): void {
    traineePickerOpen = false;
    const cardId = Number(values[0]);
    if (!Number.isFinite(cardId) || cardId <= 0) return;
    if (!selectedUma) {
      createNewUma(cardId);
      return;
    }
    updateSelectedUma((current) => ({
      ...current,
      cardId,
      name:
        current.name.startsWith('Uma Setup') || current.name === 'New Uma Setup'
          ? `${characterName(cardId)} Setup`
          : current.name
    }));
  }

  $effect(() => {
    const account = accountId;
    const currentRegion = region;
    const key = `${account}:${currentRegion}`;
    if (!account || key === hydratedRemoteKey) return;
    hydratedRemoteKey = key;

    let cancelled = false;
    void Promise.all([
      raceScheduleRepository.list(account, { region: currentRegion }).catch(() => []),
      careerPlanRepository.list(account, { region: currentRegion }).catch(() => [])
    ]).then(([remoteSchedules, remotePlans]) => {
      if (cancelled) return;
      let next = library;
      if (remoteSchedules.length > 0) {
        next = {
          ...next,
          schedules: mergeRemoteSchedules(next.schedules, remoteSchedules, currentRegion)
        };
      }
      if (remotePlans.length > 0) {
        next = importRemoteCareerPlansIntoLibrary(next, remotePlans, characterName);
      }
      if (next !== library) {
        library = next;
        saveSetupLibrary(next);
        if (!selectedUmaId && next.umas[0]) selectedUmaId = next.umas[0].id;
        if (!selectedScheduleId && next.schedules[0]) selectedScheduleId = next.schedules[0].id;
      }
    });

    return () => {
      cancelled = true;
    };
  });

  onMount(() => {
    let active = true;
    const stopWatchingFactors = watchFactors();

    const syncExternalPresets = () => {
      skillLists = loadSkillListLibrary();
    };
    const syncExternalActiveSetup = () => {
      activeSetup = loadActiveCareerSetup();
    };
    window.addEventListener(USER_SPARK_PRESETS_UPDATED_EVENT, syncExternalPresets);
    window.addEventListener(ACTIVE_CAREER_SETUP_UPDATED_EVENT, syncExternalActiveSetup);

    void loadSkills()
      .then((loaded) => {
        if (active) baseSkills = loaded;
      })
      .catch(() => undefined);
    void Promise.all([loadRaceProgramLookup(), loadRaceSchedule()])
      .then(([loadedPrograms, loadedYears]) => {
        if (!active) return;
        basePrograms = loadedPrograms;
        scheduleYears = loadedYears;
      })
      .catch((reason: unknown) => {
        if (active) {
          raceCatalogError =
            reason instanceof Error ? reason.message : 'Could not load race catalog.';
        }
      });

    return () => {
      active = false;
      stopWatchingFactors();
      window.removeEventListener(USER_SPARK_PRESETS_UPDATED_EVENT, syncExternalPresets);
      window.removeEventListener(ACTIVE_CAREER_SETUP_UPDATED_EVENT, syncExternalActiveSetup);
      for (const timer of remoteSyncTimers.values()) clearTimeout(timer);
      for (const timer of scheduleSyncTimers.values()) clearTimeout(timer);
    };
  });

  const isEditingOverride = $derived(
    Boolean(
      editReturn &&
        editReturn.mode === 'override' &&
        returnUma &&
        ((activeCategory === 'decks' && editReturn.slot === 'deck') ||
          (activeCategory === 'skills' && editReturn.slot === 'skills') ||
          (activeCategory === 'parents' && editReturn.slot === 'parents') ||
          (activeCategory === 'schedules' && editReturn.slot === 'schedule'))
    )
  );

  const mobileCatalogOptions = $derived.by(() => {
    if (activeCategory === 'umas') {
      return library.umas.map((u) => ({ value: u.id, label: u.name }));
    }
    if (activeCategory === 'decks') {
      return library.decks.map((d) => ({ value: d.id, label: d.name }));
    }
    if (activeCategory === 'skills') {
      return skillLists.map((s) => ({ value: s.id, label: s.name }));
    }
    if (activeCategory === 'parents') {
      return library.parents.map((p) => ({ value: p.id, label: p.name }));
    }
    return library.schedules.map((s) => ({ value: s.id, label: s.name }));
  });

  const mobileSelectedValue = $derived.by(() => {
    if (activeCategory === 'umas') return selectedUma?.id ?? '';
    if (activeCategory === 'decks') return selectedDeck?.id ?? '';
    if (activeCategory === 'skills') return selectedSkillList?.id ?? '';
    if (activeCategory === 'parents') return selectedParent?.id ?? '';
    return selectedSchedule?.id ?? '';
  });

  function selectMobileItem(id: string): void {
    editReturn = null;
    if (activeCategory === 'umas') selectedUmaId = id;
    else if (activeCategory === 'decks') selectedDeckId = id;
    else if (activeCategory === 'skills') selectedSkillListId = id;
    else if (activeCategory === 'parents') selectedParentId = id;
    else selectedScheduleId = id;
  }

  function createInActiveCategory(): void {
    editReturn = null;
    if (activeCategory === 'umas') createNewUma();
    else if (activeCategory === 'decks') createNewDeck();
    else if (activeCategory === 'skills') createNewSkillList();
    else if (activeCategory === 'parents') createNewParent();
    else createNewSchedule();
  }

  const catalogHeading = $derived.by(() => {
    switch (activeCategory) {
      case 'umas':
        return 'Uma Setups';
      case 'decks':
        return 'Decks';
      case 'skills':
        return 'Skill Lists';
      case 'parents':
        return 'Parents';
      case 'schedules':
        return 'Schedules';
    }
  });
</script>

<div class="setup-binder">
  <header class="setup-binder__topbar">
    <Tabs
      items={tabs}
      value={activeCategory}
      variant="pills"
      compact
      label="Setup libraries"
      onchange={(next) => switchCategory(next as SetupCategory)}
    />

    <div class="setup-binder__topbar-right">
      <SegmentedControl
        label="Game server"
        compact
        options={REGION_OPTIONS}
        value={region}
        onchange={handleRegionChange}
      />
    </div>
  </header>

  {#if editReturn && returnUma}
    <div class="setup-binder__return">
      <span class="setup-binder__return-text">
        Editing {editReturn.mode === 'override' ? 'custom' : 'linked'} {editReturn.slot} for
        <strong>{returnUma.name}</strong>
      </span>
      <Button
        variant="secondary"
        size="sm"
        onclick={() => {
          selectedUmaId = returnUma.id;
          activeCategory = 'umas';
          editReturn = null;
        }}
      >
        Back to {returnUma.name}
      </Button>
    </div>
  {/if}

  <div class="setup-binder__workspace">
    {#if mobileCatalogOptions.length > 0 && !isEditingOverride}
      <div class="setup-binder__catalog-mobile">
        <div class="setup-binder__catalog-select">
          <SelectField
            id="setup-mobile-catalog"
            label={catalogHeading}
            hideLabel
            options={mobileCatalogOptions}
            value={mobileSelectedValue}
            onchange={selectMobileItem}
          />
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon="add"
          onclick={createInActiveCategory}
        >
          New
        </Button>
      </div>
    {/if}

    <aside
      class="setup-binder__catalog-desktop"
      aria-label={catalogHeading}
    >
      <div class="setup-binder__catalog-head">
        <h2 class="setup-binder__catalog-title">{catalogHeading}</h2>
        <Button
          variant="secondary"
          size="sm"
          icon="add"
          onclick={createInActiveCategory}
        >
          New
        </Button>
      </div>

      {#if activeCategory === 'umas'}
        {#if library.umas.length > 0}
          <table class="setup-binder__catalog-table">
            <tbody>
              {#each library.umas as item (item.id)}
                {@const modules = [item.deck, item.skills, item.parents, item.schedule].filter(Boolean).length}
                <tr
                  class="setup-binder__catalog-row"
                  class:is-selected={selectedUma?.id === item.id}
                >
                  <td class="setup-binder__catalog-cell">
                    <button
                      type="button"
                      class="setup-binder__catalog-btn"
                      onclick={() => {
                        selectedUmaId = item.id;
                        editReturn = null;
                      }}
                    >
                      {#if item.cardId}
                        <img
                          class="setup-binder__catalog-avatar"
                          src={umaPortrait(item.cardId)}
                          alt=""
                          width="24"
                          height="24"
                        />
                      {/if}
                      <span class="setup-binder__catalog-info">
                        <span class="setup-binder__catalog-name">{item.name}</span>
                        <span class="setup-binder__catalog-sub">
                          {modules}/4 modules
                        </span>
                      </span>
                      {#if activeSetup?.umaId === item.id}
                        <span
                          class="setup-binder__active-dot"
                          title="Active in Career Helper"
                        ></span>
                      {/if}
                    </button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        {:else}
          <p class="setup-binder__catalog-empty">No Uma setups yet.</p>
        {/if}
      {:else if activeCategory === 'decks'}
        {#if library.decks.length > 0}
          <table class="setup-binder__catalog-table">
            <tbody>
              {#each library.decks as item (item.id)}
                {@const used = countSlotUsage(library.umas, 'deck', item.id)}
                {@const filled = item.slots.filter((s) => s.supportCardId !== null).length}
                <tr
                  class="setup-binder__catalog-row"
                  class:is-selected={!isEditingOverride && selectedDeck?.id === item.id}
                >
                  <td class="setup-binder__catalog-cell">
                    <button
                      type="button"
                      class="setup-binder__catalog-btn"
                      onclick={() => {
                        selectedDeckId = item.id;
                        editReturn = null;
                      }}
                    >
                      <span class="setup-binder__catalog-info">
                        <span class="setup-binder__catalog-name">{item.name}</span>
                        <span class="setup-binder__catalog-sub">
                          {filled}/6{used > 0 ? `, ${used} ${used === 1 ? 'Uma' : 'Umas'}` : ''}
                        </span>
                      </span>
                      {#if activeSetup?.deckId === item.id}
                        <span
                          class="setup-binder__active-dot"
                          title="Active in Career"
                        ></span>
                      {/if}
                    </button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        {:else}
          <p class="setup-binder__catalog-empty">No decks saved yet.</p>
        {/if}
      {:else if activeCategory === 'skills'}
        <table class="setup-binder__catalog-table">
          <tbody>
            {#each skillLists as item (item.id)}
              {@const used = countSlotUsage(library.umas, 'skills', item.id)}
              <tr
                class="setup-binder__catalog-row"
                class:is-selected={!isEditingOverride && selectedSkillList?.id === item.id}
              >
                <td class="setup-binder__catalog-cell">
                  <button
                    type="button"
                    class="setup-binder__catalog-btn"
                    onclick={() => {
                      selectedSkillListId = item.id;
                      editReturn = null;
                    }}
                  >
                    <span class="setup-binder__catalog-info">
                      <span class="setup-binder__catalog-name">{item.name}</span>
                      <span class="setup-binder__catalog-sub">
                        {item.core.length}C / {item.bonus.length}B{used > 0
                          ? `, ${used} ${used === 1 ? 'Uma' : 'Umas'}`
                          : item.builtIn
                            ? ', Built-in'
                            : ''}
                      </span>
                    </span>
                    {#if activeSetup?.skillsPresetId === item.id}
                      <span
                        class="setup-binder__active-dot"
                        title="Active in Career Helper"
                      ></span>
                    {/if}
                  </button>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      {:else if activeCategory === 'parents'}
        {#if library.parents.length > 0}
          <table class="setup-binder__catalog-table">
            <tbody>
              {#each library.parents as item (item.id)}
                {@const used = countSlotUsage(library.umas, 'parents', item.id)}
                <tr
                  class="setup-binder__catalog-row"
                  class:is-selected={!isEditingOverride && selectedParent?.id === item.id}
                >
                  <td class="setup-binder__catalog-cell">
                    <button
                      type="button"
                      class="setup-binder__catalog-btn"
                      onclick={() => {
                        selectedParentId = item.id;
                        editReturn = null;
                      }}
                    >
                      <span class="setup-binder__catalog-info">
                        <span class="setup-binder__catalog-name">{item.name}</span>
                        <span class="setup-binder__catalog-sub">
                          {item.blue.length}B / {item.pink.length}P / {item.white.length}W{used > 0
                            ? `, ${used} ${used === 1 ? 'Uma' : 'Umas'}`
                            : ''}
                        </span>
                      </span>
                      {#if activeSetup?.parentsId === item.id}
                        <span
                          class="setup-binder__active-dot"
                          title="Active in Career Helper"
                        ></span>
                      {/if}
                    </button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        {:else}
          <p class="setup-binder__catalog-empty">No parent setups yet.</p>
        {/if}
      {:else if library.schedules.length > 0}
        <table class="setup-binder__catalog-table">
          <tbody>
            {#each library.schedules as item (item.id)}
              {@const used = countSlotUsage(library.umas, 'schedule', item.id)}
              <tr
                class="setup-binder__catalog-row"
                class:is-selected={!isEditingOverride && selectedSchedule?.id === item.id}
              >
                <td class="setup-binder__catalog-cell">
                  <button
                    type="button"
                    class="setup-binder__catalog-btn"
                    onclick={() => {
                      selectedScheduleId = item.id;
                      editReturn = null;
                    }}
                  >
                    <span class="setup-binder__catalog-info">
                      <span class="setup-binder__catalog-name">{item.name}</span>
                      <span class="setup-binder__catalog-sub">
                        {item.entries.length}
                        {item.entries.length === 1 ? 'race' : 'races'}{used > 0
                          ? `, ${used} ${used === 1 ? 'Uma' : 'Umas'}`
                          : ''}
                      </span>
                    </span>
                    {#if activeSetup?.scheduleId === item.id}
                      <span
                        class="setup-binder__active-dot"
                        title="Active in Career Helper"
                      ></span>
                    {/if}
                  </button>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      {:else}
        <p class="setup-binder__catalog-empty">No schedules yet.</p>
      {/if}
    </aside>

    <div class="setup-binder__main">
      {#if activeCategory === 'umas'}
        {#if selectedUma}
          <SetupUmaSheet
            uma={selectedUma}
            decks={library.decks}
            {skillLists}
            parents={library.parents}
            schedules={library.schedules}
            {scenarios}
            {supportCards}
            {roster}
            {skillCatalog}
            {programs}
            supportCardEffects={localSupportEffects}
            supportCardHintSkills={localSupportHints}
            supportCardLevels={localSupportLevels}
            {characterName}
            {supportCardName}
            isArmed={activeSetup?.umaId === selectedUma.id}
            canSyncRemote={Boolean(accountId)}
            {syncBusy}
            {pricingBusy}
            copied={planCopied}
            error={umaError}
            notice={umaNotice}
            onOpenTraineePicker={() => (traineePickerOpen = true)}
            onUpdateUma={updateSelectedUma}
            onLinkSlot={linkSlotOnSelectedUma}
            onCreateSlotSetup={createAndLinkSlotForSelectedUma}
            onEditSlot={editSlotForSelectedUma}
            onDetachSlot={detachSlotOnSelectedUma}
            onPromoteSlot={(kind) => promoteOverrideForUma(selectedUma, kind)}
            onClearSlot={clearSlotOnSelectedUma}
            onArmForCareer={handleArmUma}
            onPriceInSimulator={() => void handlePriceInSimulator()}
            onToggleShare={(vis) => void handleToggleUmaShare(vis)}
            onCopyShareLink={handleCopyUmaShareLink}
            onDuplicateUma={duplicateSelectedUma}
            onDeleteUma={deleteSelectedUma}
          />
        {:else}
          <EmptyState
            icon="user"
            title="No Uma setups yet"
            description="Combine any saved Deck, Skill List, Parents, or Race Schedule into an Uma setup, or build standalone setups in the tabs above."
          >
            {#snippet actions()}
              <Button
                variant="primary"
                size="sm"
                icon="add"
                onclick={() => createNewUma()}
              >
                New Uma setup
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onclick={() => (traineePickerOpen = true)}
              >
                Pick trainee first
              </Button>
            {/snippet}
          </EmptyState>
        {/if}
      {:else if activeCategory === 'decks'}
        {#if isEditingOverride && returnUma && returnUma.deck?.mode === 'override'}
          {@const overrideDeck = returnUma.deck}
          <SetupDeckEditor
            name={overrideDeck.label}
            data={overrideDeck.data}
            {supportCards}
            {roster}
            supportCardEffects={localSupportEffects}
            supportCardLevels={localSupportLevels}
            isCustomOverride
            onRename={(nextName) =>
              updateUmaById(returnUma.id, (current) =>
                current.deck?.mode === 'override'
                  ? { ...current, deck: { ...current.deck, label: nextName } }
                  : current
              )}
            onChange={(updater: (c: SetupDeckData) => SetupDeckData) =>
              updateUmaById(returnUma.id, (current) =>
                current.deck?.mode === 'override'
                  ? { ...current, deck: { ...current.deck, data: updater(current.deck.data) } }
                  : current
              )}
            onPromoteToReusable={() => promoteOverrideForUma(returnUma, 'deck')}
          />
        {:else if selectedDeck}
          <SetupDeckEditor
            name={selectedDeck.name}
            data={selectedDeck}
            {supportCards}
            {roster}
            supportCardEffects={localSupportEffects}
            supportCardLevels={localSupportLevels}
            usageCount={countSlotUsage(library.umas, 'deck', selectedDeck.id)}
            isArmed={activeSetup?.deckId === selectedDeck.id}
            onRename={(nextName) =>
              updateDeck(selectedDeck.id, (current) => ({ ...current, name: nextName }))}
            onChange={(updater) =>
              updateDeck(selectedDeck.id, (current) => ({ ...current, ...updater(current) }))}
            onArmForCareer={() => {
              activeSetup = armStandaloneDeck(selectedDeck);
            }}
            onDuplicate={() => duplicateDeck(selectedDeck)}
            onDelete={() => deleteDeck(selectedDeck.id)}
          />
        {:else}
          <EmptyState
            icon="cards"
            title="No decks yet"
            description="Create a reusable support card deck to share across Umas."
          >
            {#snippet actions()}
              <Button
                variant="primary"
                size="sm"
                icon="add"
                onclick={() => createNewDeck()}
              >
                New deck
              </Button>
            {/snippet}
          </EmptyState>
        {/if}
      {:else if activeCategory === 'skills'}
        {#if isEditingOverride && returnUma && returnUma.skills?.mode === 'override'}
          {@const overrideSkills = returnUma.skills}
          <SetupSkillsEditor
            name={overrideSkills.label}
            data={overrideSkills.data}
            {skillCatalog}
            deckSlots={returnUmaDeckSlots}
            supportCardHintSkills={localSupportHints}
            {supportCardName}
            isCustomOverride
            onRename={(nextName) =>
              updateUmaById(returnUma.id, (current) =>
                current.skills?.mode === 'override'
                  ? { ...current, skills: { ...current.skills, label: nextName } }
                  : current
              )}
            onChange={(updater: (c: SetupSkillListData) => SetupSkillListData) =>
              updateUmaById(returnUma.id, (current) =>
                current.skills?.mode === 'override'
                  ? { ...current, skills: { ...current.skills, data: updater(current.skills.data) } }
                  : current
              )}
            onPromoteToReusable={() => promoteOverrideForUma(returnUma, 'skills')}
            onImportCode={handleImportSkillCode}
          />
        {:else if selectedSkillList}
          <SetupSkillsEditor
            name={selectedSkillList.name}
            data={selectedSkillList}
            builtIn={selectedSkillList.builtIn}
            {skillCatalog}
            deckSlots={returnUmaDeckSlots}
            supportCardHintSkills={localSupportHints}
            {supportCardName}
            usageCount={countSlotUsage(library.umas, 'skills', selectedSkillList.id)}
            isArmed={activeSetup?.skillsPresetId === selectedSkillList.id}
            onRename={(nextName) =>
              updateSkillList(selectedSkillList.id, (current) => ({ ...current, name: nextName }))}
            onChange={(updater) =>
              updateSkillList(selectedSkillList.id, (current) => ({
                ...current,
                ...updater(current)
              }))}
            onArmForCareer={() => {
              activeSetup = armStandaloneSkillList(selectedSkillList);
            }}
            onDuplicate={() => duplicateSkillList(selectedSkillList)}
            onDelete={() => deleteSkillList(selectedSkillList.id)}
            onImportCode={handleImportSkillCode}
          />
        {/if}
      {:else if activeCategory === 'parents'}
        {#if isEditingOverride && returnUma && returnUma.parents?.mode === 'override'}
          {@const overrideParents = returnUma.parents}
          <SetupParentsEditor
            name={overrideParents.label}
            data={overrideParents.data}
            {accountId}
            defaultTraineeCardId={returnUma.cardId}
            {characterOptions}
            {characterName}
            {skillCatalog}
            linkedSkillIds={returnUmaSkillIds}
            isCustomOverride
            onRename={(nextName) =>
              updateUmaById(returnUma.id, (current) =>
                current.parents?.mode === 'override'
                  ? { ...current, parents: { ...current.parents, label: nextName } }
                  : current
              )}
            onChange={(updater: (c: SetupParentData) => SetupParentData) =>
              updateUmaById(returnUma.id, (current) =>
                current.parents?.mode === 'override'
                  ? {
                      ...current,
                      parents: { ...current.parents, data: updater(current.parents.data) }
                    }
                  : current
              )}
            onPromoteToReusable={() => promoteOverrideForUma(returnUma, 'parents')}
          />
        {:else if selectedParent}
          <SetupParentsEditor
            name={selectedParent.name}
            data={selectedParent}
            {accountId}
            defaultTraineeCardId={returnUma?.cardId ?? selectedUma?.cardId ?? null}
            {characterOptions}
            {characterName}
            {skillCatalog}
            linkedSkillIds={returnUmaSkillIds}
            usageCount={countSlotUsage(library.umas, 'parents', selectedParent.id)}
            isArmed={activeSetup?.parentsId === selectedParent.id}
            onRename={(nextName) =>
              updateParent(selectedParent.id, (current) => ({ ...current, name: nextName }))}
            onChange={(updater) =>
              updateParent(selectedParent.id, (current) => ({ ...current, ...updater(current) }))}
            onArmForCareer={() => {
              activeSetup = armStandaloneParents(selectedParent);
            }}
            onDuplicate={() => duplicateParent(selectedParent)}
            onDelete={() => deleteParent(selectedParent.id)}
          />
        {:else}
          <EmptyState
            icon="lineage"
            title="No parent setups yet"
            description="Save reusable Blue, Pink, and White spark targets for Career Helper spark rerolls and Uma loadouts."
          >
            {#snippet actions()}
              <Button
                variant="primary"
                size="sm"
                icon="add"
                onclick={() => createNewParent()}
              >
                New parents setup
              </Button>
            {/snippet}
          </EmptyState>
        {/if}
      {:else if isEditingOverride && returnUma && returnUma.schedule?.mode === 'override'}
        {@const overrideSchedule = returnUma.schedule}
        <SetupSchedulesEditor
          name={overrideSchedule.label}
          data={overrideSchedule.data}
          traineeCardId={returnUma.cardId}
          {characterOptions}
          {scenarios}
          {programs}
          {scheduleYears}
          catalogError={raceCatalogError}
          isCustomOverride
          onRename={(nextName) =>
            updateUmaById(returnUma.id, (current) =>
              current.schedule?.mode === 'override'
                ? { ...current, schedule: { ...current.schedule, label: nextName } }
                : current
            )}
          onChange={(updater: (c: SetupScheduleData) => SetupScheduleData) =>
            updateUmaById(returnUma.id, (current) =>
              current.schedule?.mode === 'override'
                ? {
                    ...current,
                    schedule: { ...current.schedule, data: updater(current.schedule.data) }
                  }
                : current
            )}
          onPromoteToReusable={() => promoteOverrideForUma(returnUma, 'schedule')}
        />
      {:else if selectedSchedule}
        <SetupSchedulesEditor
          name={selectedSchedule.name}
          data={selectedSchedule}
          traineeCardId={editReturn ? (returnUma?.cardId ?? null) : null}
          {characterOptions}
          {scenarios}
          {programs}
          {scheduleYears}
          catalogError={raceCatalogError}
          usageCount={countSlotUsage(library.umas, 'schedule', selectedSchedule.id)}
          isArmed={activeSetup?.scheduleId === selectedSchedule.id}
          canShareRemote={Boolean(accountId && selectedSchedule.remoteScheduleId)}
          isShared={selectedSchedule.visibility !== 'private' && Boolean(selectedSchedule.shareId)}
          shareBusy={scheduleShareBusy}
          copied={scheduleCopied}
          onRename={(nextName) =>
            updateSchedule(selectedSchedule.id, (current) => ({ ...current, name: nextName }))}
          onChange={(updater) =>
            updateSchedule(selectedSchedule.id, (current) => ({
              ...current,
              ...updater(current)
            }))}
          onArmForCareer={() => {
            activeSetup = armStandaloneSchedule(selectedSchedule);
          }}
          onToggleShare={(vis) => void handleToggleScheduleShare(selectedSchedule, vis)}
          onCopyShareLink={() => handleCopyScheduleShareLink(selectedSchedule)}
          onDuplicate={() => duplicateSchedule(selectedSchedule)}
          onDelete={() => deleteSchedule(selectedSchedule.id)}
        />
      {:else}
        <EmptyState
          icon="calendar"
          title="No race schedules yet"
          description="Create a reusable optional race schedule to track upcoming planned races in Career Helper."
        >
          {#snippet actions()}
            <Button
              variant="primary"
              size="sm"
              icon="add"
              onclick={() => createNewSchedule()}
            >
              New schedule
            </Button>
          {/snippet}
        </EmptyState>
      {/if}
    </div>
  </div>
</div>

<CharacterSelectDialog
  bind:open={traineePickerOpen}
  label="Trainee"
  options={characterOptions}
  loading={characterOptionsLoading}
  selected={selectedUma?.cardId ? [String(selectedUma.cardId)] : []}
  multiple={false}
  onselect={handleTraineePick}
/>
