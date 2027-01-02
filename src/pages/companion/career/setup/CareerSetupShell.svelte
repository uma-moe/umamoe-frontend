<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import Tabs from '@/components/navigation/Tabs.svelte';
  import Button from '@/components/controls/Button.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import type { RaceScheduleYear } from '@/components/game/race-types';
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import type {
    CharacterPickerOption,
    SupportCardPickerOption
  } from '@/components/pickers/picker-types';
  import { scenarioLogo, umaPortrait } from '@/lib/game-assets/art-links';
  import { watchFactors } from '@/lib/game-data/factors/factors';
  import {
    loadOptimalRaceRecommendations,
    loadRaceProgramLookup,
    loadRaceSchedule,
    type OptimalRaceRecommendation,
    type RaceProgramEntry
  } from '@/lib/game-data/racing/races';
  import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import type { CompanionBridgeSession } from '../../companion-bridge.svelte';
  import { normalizeRegion, type GameRegion } from '../../companion-live-state';
  import type { SupportRosterEntry } from '../../companion-repository';
  import { buildDraftOptimizerPath } from '../career-draft-pricing';
  import {
    CAREER_PLAN_NAME_MAX_LENGTH,
    careerPlanRepository,
    type CareerPlanVisibility
  } from '../career-plan-repository';
  import type { MasterRouteGoal, MasterSupportCardEffects } from '../local-master';
  import { liveRaceSchedules } from '../live-race-reservations';
  import { raceScheduleRepository } from '../race-schedule-repository';
  import { supportDeckRepository } from '../support-deck-repository';
  import { USER_SPARK_PRESETS_UPDATED_EVENT } from '../spark-presets';
  import PreCareerParentPicker from '../PreCareerParentPicker.svelte';
  import {
    ACTIVE_CAREER_SETUP_UPDATED_EVENT,
    PRE_CAREER_PIN_UPDATED_EVENT,
    SETUP_SECTIONS,
    SETUP_LIBRARY_UPDATED_EVENT,
    armUmaSetupForCareerHelper,
    cloneDeckData,
    cloneParentData,
    cloneScheduleData,
    cloneSkillListData,
    createEmptyDeckData,
    createEmptyParentData,
    createEmptyScheduleData,
    createEmptySkillListData,
    createEmptyUmaRecord,
    createSetupId,
    deleteUserSkillList,
    importRemoteCareerPlansIntoLibrary,
    decodeSkillListShareCode,
    loadActiveCareerSetup,
    loadPreCareerPinState,
    loadSetupLibrary,
    loadSkillListLibrary,
    mergeRemoteDecks,
    mergeRemoteSchedules,
    planStyleToSetupStyle,
    resolveSlot,
    saveActiveCareerSetup,
    savePreCareerPinState,
    saveSetupLibrary,
    saveUserSkillList,
    umaToCareerPlanUpsert,
    type ActiveCareerSetupSnapshot,
    type PreCareerPinState,
    type SetupCategory,
    type SetupDeckData,
    type SetupDeckRecord,
    type SetupLibraryState,
    type SetupParentData,
    type SetupScheduleData,
    type SetupScheduleRecord,
    type SetupSkillListData,
    type SetupSkillListRecord,
    type SetupStepId,
    type SetupUmaRecord
  } from './setup-library';
  import {
    careerStyleLabel,
    deckSlotsToPayload,
    matchingStatPreset,
    scenarioPresets
  } from './career-setup-state';
  import { encodeSetupShareCode } from './setup-share-code';
  import { traineeGoals } from './trainee-goals';
  import { loadSetupCmSnapshots, prewarmSetupCmDecks } from './setup-cm-decks';
  import { prewarmSetupCmSkills } from './setup-cm-skills';
  import { annotateScheduleWithParentG1s, planSkillSources } from './setup-coverage';
  import SetupLibrary from './library/SetupLibrary.svelte';
  import SetupImportDialog from './library/SetupImportDialog.svelte';
  import SetupShareDialog from './library/SetupShareDialog.svelte';
  import PresetEditor from './library/PresetEditor.svelte';
  import SetupPresetField from './library/SetupPresetField.svelte';
  import CareerStart from './CareerStart.svelte';
  import SkillSources from './coverage/SkillSources.svelte';
  import {
    availableRunName,
    singleListStyle,
    skillListLabel,
    type RunPriorities as Priorities
  } from './run-priorities';
  import {
    categories,
    detachPreset,
    duplicateCareer,
    usesPreset,
    itemName,
    itemSummary,
    linkPreset,
    linkedCareers,
    newPreset,
    replaceRecord,
    uniqueImportName,
    type LibraryItem,
    type PresetItem
  } from './library/library-items';
  import RunPriorities from './RunPriorities.svelte';
  import SetupDeckEditor from './SetupDeckEditor.svelte';
  import SetupScenarioStep from './SetupScenarioStep.svelte';
  import SetupSchedulesEditor from './schedule/SetupSchedulesEditor.svelte';
  import SetupSkillsEditor from './SetupSkillsEditor.svelte';
  import SetupSparkTargetsEditor from './SetupSparkTargetsEditor.svelte';
  import SetupTraineeField from './SetupTraineeField.svelte';
  import SetupTraineeStep from './SetupTraineeStep.svelte';
  import './career-setup-binder.css';
  import { openTab, openWithoutTab } from '@/services/umapyon/umapyon-bridge';

  interface Props {
    accountId: string;
    region: GameRegion;
    scenarios: ReadonlyArray<{ id: number; label: string; image?: string }>;
    characterOptions: CharacterPickerOption[];
    characterOptionsLoading?: boolean;
    characterName: (cardId: number) => string;
    supportCardName: (supportCardId: number) => string;
    supportCards: SupportCardPickerOption[];
    roster: SupportRosterEntry[];
    localSkills?: ReadonlyMap<number, SkillData> | null;
    localPrograms?: ReadonlyMap<number, RaceProgramEntry> | null;
    localRoutes?: ReadonlyMap<number, MasterRouteGoal[]>;
    localSupportEffects?: ReadonlyMap<number, MasterSupportCardEffects> | null;
    localSupportHints?: ReadonlyMap<number, number[]> | null;
    localSupportEvents?: ReadonlyMap<number, number[]> | null;
    localSupportLevels?: ReadonlyMap<number, number[]> | null;
    session?: CompanionBridgeSession | null;
    initialStep?: SetupStepId | null;
    initialDraft?: SetupUmaRecord | null;
    onRegionChange?: (region: GameRegion) => void;
    onOpenCareerHelper?: () => void;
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
    localRoutes,
    localSupportEffects = null,
    localSupportHints = null,
    localSupportEvents = null,
    localSupportLevels = null,
    session = null,
    initialStep = null,
    initialDraft = null,
    onRegionChange,
    onOpenCareerHelper
  }: Props = $props();

  const initialLibrary = loadSetupLibrary();
  const initialSkills = loadSkillListLibrary();
  const initialActive = untrack(() => loadActiveCareerSetup(accountId));

  let library = $state<SetupLibraryState>(initialLibrary);
  let skillLists = $state<SetupSkillListRecord[]>(initialSkills);
  let activeSetup = $derived<ActiveCareerSetupSnapshot | null>(loadActiveCareerSetup(accountId));
  let pinState = $derived<PreCareerPinState>(loadPreCareerPinState(accountId));

  const draft = untrack(() => initialDraft);
  const initialPlan = draft ?? initialLibrary.umas.find((item) => item.id === initialActive?.umaId);
  let view = $state<'library' | 'career' | PresetItem>(
    untrack(() => initialStep) ? 'career' : 'library'
  );
  const initialCategory =
    typeof window === 'undefined'
      ? null
      : new URLSearchParams(window.location.search).get('library');
  let category = $state<SetupCategory>(
    categories.find((item) => item.id === initialCategory)?.id ?? 'umas'
  );
  let workingUma = $state<SetupUmaRecord>(
    initialPlan ??
      createEmptyUmaRecord(
        untrack(() => region),
        { name: 'Career Setup 1' }
      )
  );
  let dirty = $state(Boolean(draft));
  let automaticName = $state(!initialPlan || Boolean(draft));
  let pendingPreset = $state<PresetItem | null>(null);
  let deleting = $state<LibraryItem | null>(null);
  let sharingRef = $state<{ kind: LibraryItem['kind']; id: string } | null>(null);
  let shareLinkError = $state('');
  let importOpen = $state(false);
  let discardOpen = $state(false);
  let notesOpen = $state(false);
  let noteField = $state<HTMLTextAreaElement>();
  let noteToggle = $state<HTMLDivElement>();
  let activeStep = $state<SetupStepId>(
    untrack(() => {
      if (initialStep === 'sparks' && workingUma.runGoal !== 'loop') return 'legacies';
      return initialStep ?? 'goal';
    })
  );
  let setupWidth = $state(0);
  let setupHeader = $state<HTMLElement>();
  let followGame = $state(true);
  let skillRequest = $state(0);
  let baseSkills = $state.raw<ReadonlyMap<number, SkillData> | null>(null);
  let basePrograms = $state.raw<ReadonlyMap<number, RaceProgramEntry> | null>(null);
  let scheduleYears = $state.raw<RaceScheduleYear[]>([]);
  let raceCatalogError = $state('');
  let parentG1Recs = $state.raw<OptimalRaceRecommendation[]>([]);

  let umaError = $state('');
  let umaNotice = $state('');
  let pricingBusy = $state(false);
  let syncBusy = $state(false);
  let planCopied = $state(false);
  let hydratedRemoteKey = '';
  let lastFollowedScreen = untrack(() =>
    initialStep ? (session?.livePreCareer?.screen ?? '') : ''
  );

  const compact = $derived(setupWidth < 480);
  const hasNotes = $derived(Boolean(workingUma.note.trim()));

  const skillCatalog = $derived.by<ReadonlyMap<number, SkillData> | null>(() => {
    if (!localSkills || localSkills.size === 0) return baseSkills;
    if (!baseSkills || baseSkills.size === 0) return localSkills;
    const merged = new Map<number, SkillData>(baseSkills);
    for (const [id, local] of localSkills.entries()) {
      const base = baseSkills.get(id);
      if (!base) {
        merged.set(id, local);
        continue;
      }
      const localHasExpr = Boolean(local.conditions && /[=<>!]/.test(local.conditions));
      merged.set(id, {
        ...base,
        ...local,
        description: local.description || base.description,
        effect: local.effect || base.effect,
        conditions: localHasExpr ? local.conditions : base.conditions || local.conditions
      });
    }
    return merged;
  });

  const programs = $derived(localPrograms && localPrograms.size > 0 ? localPrograms : basePrograms);

  const selectedUma = $derived(library.umas.find((item) => item.id === workingUma.id));
  const sharingItem = $derived.by<LibraryItem | null>(() => {
    if (!sharingRef) return null;
    switch (sharingRef.kind) {
      case 'umas': {
        const record = library.umas.find((item) => item.id === sharingRef?.id);
        return record ? { kind: 'umas', record } : null;
      }
      case 'decks': {
        const record = library.decks.find((item) => item.id === sharingRef?.id);
        return record ? { kind: 'decks', record } : null;
      }
      case 'skills': {
        const record = skillLists.find((item) => item.id === sharingRef?.id);
        return record ? { kind: 'skills', record } : null;
      }
      case 'parents': {
        const record = library.parents.find((item) => item.id === sharingRef?.id);
        return record ? { kind: 'parents', record } : null;
      }
      case 'schedules': {
        const record = library.schedules.find((item) => item.id === sharingRef?.id);
        return record ? { kind: 'schedules', record } : null;
      }
    }
  });
  const sharingCode = $derived(
    sharingItem ? encodeSetupShareCode(sharingItem, { library, lists: skillLists }) : ''
  );
  const pendingUses = $derived(
    deleting && deleting.kind !== 'umas' ? linkedCareers(deleting, library) : 0
  );

  const resolvedDeck = $derived(resolveSlot(workingUma.deck, library.decks));
  const resolvedSkills = $derived(resolveSlot(workingUma.skills, skillLists));
  const resolvedParents = $derived(resolveSlot(workingUma.parents, library.parents));
  const resolvedSchedule = $derived(resolveSlot(workingUma.schedule, library.schedules));
  const effectiveDeckData = $derived<SetupDeckData>(resolvedDeck?.data ?? createEmptyDeckData());
  const effectiveSkillsData = $derived<SetupSkillListData>(
    resolvedSkills?.data ?? createEmptySkillListData()
  );
  const effectiveParentsData = $derived<SetupParentData>(
    resolvedParents?.data ?? createEmptyParentData()
  );
  const effectiveScheduleData = $derived<SetupScheduleData>(
    resolvedSchedule?.data ?? createEmptyScheduleData(workingUma.cardId)
  );

  const parentSkillListOptions = $derived.by(() => {
    const out: Array<{ id: string; name: string; skillIds: number[] }> = [];
    if (workingUma.skills?.mode === 'override') {
      const ov = workingUma.skills;
      out.push({
        id: `override:${workingUma.id}`,
        name: ov.label.trim() || `${workingUma.name} skills`,
        skillIds: [...ov.data.core, ...ov.data.bonus]
      });
    }
    for (const item of skillLists) {
      out.push({
        id: item.id,
        name: skillListLabel(item),
        skillIds: [...item.core, ...item.bonus]
      });
    }
    return out;
  });

  const defaultParentSkillListId = $derived.by<string | null>(() => {
    if (workingUma.skills?.mode === 'override') return `override:${workingUma.id}`;
    if (workingUma.skills?.mode === 'linked') return workingUma.skills.refId;
    return null;
  });

  const targetCoverage = $derived(
    planSkillSources({
      skills: effectiveSkillsData,
      parents: effectiveParentsData,
      deck: effectiveDeckData,
      pins: pinState,
      hints: localSupportHints,
      events: localSupportEvents,
      catalog: skillCatalog
    })
  );

  const careerGoals = $derived(
    traineeGoals({
      cardId: workingUma.cardId,
      scenarioId: workingUma.scenarioId,
      region,
      programs,
      localRoutes
    })
  );

  const parentG1Summary = $derived(
    annotateScheduleWithParentG1s({
      scheduleYears,
      recommendations: parentG1Recs,
      entries: effectiveScheduleData.entries,
      goalRaces: careerGoals.fixedRaces,
      programs
    })
  );

  const scenarioName = $derived(
    workingUma.scenarioId
      ? (scenarios.find((s) => s.id === workingUma.scenarioId)?.label ??
          `Scenario ${workingUma.scenarioId}`)
      : null
  );

  const filledDeckCount = $derived(
    effectiveDeckData.slots.filter((slot) => slot.supportCardId !== null).length
  );

  const totalSkillCount = $derived(
    effectiveSkillsData.core.length + effectiveSkillsData.bonus.length
  );

  const pinnedCount = $derived(Number(Boolean(pinState.slot1)) + Number(Boolean(pinState.slot2)));

  const activeSetupMenuItems = $derived<MenuItem[]>([
    ...(session?.connectionState === 'connected'
      ? [{ id: 'follow', label: 'Follow game screens', checked: followGame, toggle: true }]
      : []),
    {
      id: 'price',
      label: pricingBusy ? 'Opening simulator...' : 'Price in simulator',
      icon: 'chart',
      disabled: !workingUma.cardId || !workingUma.statTargets || pricingBusy
    },
    ...(selectedUma?.remotePlanId && accountId
      ? selectedUma.shareId
        ? [
            {
              id: 'copy-share',
              label: planCopied ? 'Copied link' : 'Copy share link',
              icon: 'copy' as const
            },
            { id: 'unshare', label: 'Stop sharing', icon: 'eye-off' as const }
          ]
        : [{ id: 'share', label: 'Share setup link', icon: 'share' as const }]
      : []),
    {
      id: 'delete',
      label: 'Delete setup',
      icon: 'trash',
      danger: true,
      separator: true,
      disabled: !selectedUma
    }
  ]);

  const totalSparkTargetCount = $derived(
    effectiveParentsData.blue.length +
      effectiveParentsData.pink.length +
      (effectiveParentsData.green?.length ?? 0) +
      effectiveParentsData.white.length
  );

  const showSparkPresets = $derived(activeStep === 'sparks' && library.parents.length > 0);
  const sparkPresetOptions = $derived(
    library.parents.map((item) => ({ value: item.id, label: item.name }))
  );

  const runLabel = $derived(workingUma.runGoal === 'loop' ? 'Parent loop' : 'Ace run');
  const stepSummaries = $derived<Record<SetupStepId, string>>({
    goal: workingUma.runGoal === 'loop' ? 'Loop' : 'Ace',
    targets: String(totalSkillCount),
    sparks: String(totalSparkTargetCount),
    legacies: `${pinnedCount}/2`,
    deck: `${filledDeckCount}/6`,
    schedule: String(effectiveScheduleData.entries.length)
  });

  const sections = $derived(
    workingUma.runGoal === 'loop'
      ? SETUP_SECTIONS
      : SETUP_SECTIONS.filter((step) => step.id !== 'sparks')
  );
  const stepTabs = $derived(
    sections.map((step) => ({
      id: step.id,
      label: setupWidth >= 740 ? step.label : step.shortLabel,
      description: stepSummaries[step.id]
    }))
  );

  const currentSection = $derived(sections.findIndex((section) => section.id === activeStep));
  const nextSection = $derived(sections[currentSection + 1]);
  const nextLabel = $derived(nextSection?.shortLabel);

  function armUmaNow(uma: SetupUmaRecord) {
    activeSetup = armUmaSetupForCareerHelper({
      accountId,
      uma,
      decks: library.decks,
      skillLists,
      parents: library.parents,
      schedules: library.schedules
    });
  }

  function updatePlan(update: (plan: SetupUmaRecord) => SetupUmaRecord) {
    workingUma = update(workingUma);
    dirty = true;
  }

  async function toggleNotes() {
    notesOpen = !notesOpen;
    await tick();

    if (notesOpen) noteField?.focus();
    else noteToggle?.querySelector('button')?.focus();
  }

  function showLibrary() {
    view = 'library';
    dirty = false;
    umaError = '';
    umaNotice = '';
  }

  function openEditor(plan: SetupUmaRecord) {
    workingUma = $state.snapshot(plan);
    notesOpen = false;
    automaticName = false;
    region = plan.region;
    activeStep = 'goal';
    view = 'career';
    dirty = false;
    umaNotice = '';
    umaError = '';
    lastFollowedScreen = session?.livePreCareer?.screen ?? '';
  }

  function selectCategory(next: SetupCategory) {
    category = next;
    const url = new URL(window.location.href);
    if (next === 'umas') url.searchParams.delete('library');
    else url.searchParams.set('library', next);

    window.history.replaceState(window.history.state, '', url);
  }

  function startDraft(plan: SetupUmaRecord, step: SetupStepId = 'goal') {
    openEditor(plan);
    const hasPreset = Boolean(plan.skills || plan.parents || plan.deck || plan.schedule);
    dirty = hasPreset || plan.runGoal === 'loop' || plan.scenarioId !== null || plan.style !== null;
    changeStep(step);
    automaticName = true;
    selectCategory('umas');
  }

  function createCareer(preset: PresetItem) {
    const plan = createEmptyUmaRecord(region, linkPreset(preset));

    if (preset.kind === 'parents') plan.runGoal = 'loop';
    if (preset.kind === 'skills') {
      plan.style = singleListStyle(preset.record);
      if (preset.record.id.startsWith('loop-')) plan.runGoal = 'loop';
    }
    if (preset.kind === 'schedules') {
      plan.cardId = preset.record.cardId;
      plan.scenarioId = preset.record.scenarioId;
      plan.style = preset.record.style;
      plan.region = preset.record.region;
    }

    plan.name = availableRunName(plan, library.umas, characterName);
    startDraft(plan);
  }

  function editItem(item: LibraryItem) {
    if (item.kind === 'umas') openEditor(item.record);
    else view = item;
  }

  function useCareer(plan: SetupUmaRecord) {
    armUmaNow(plan);
    onOpenCareerHelper?.();
  }

  function saveCareer(destination: 'library' | 'helper') {
    const use = destination === 'helper';
    if (!workingUma.name.trim()) return;

    const record: SetupUmaRecord = {
      ...workingUma,
      remotePlanId: selectedUma?.remotePlanId,
      visibility: selectedUma?.visibility ?? 'private',
      shareId: selectedUma?.shareId,
      sharePath: selectedUma?.sharePath,
      name: workingUma.name.trim(),
      updatedAt: new Date().toISOString()
    };
    if (dirty || !selectedUma) {
      if (accountId) record.remoteAccountId = accountId;
      library = { ...library, umas: replaceRecord(library.umas, record) };
      saveSetupLibrary(library);
      syncUmaToRemote(record);
    }

    if (use || activeSetup?.umaId === record.id) armUmaNow(record);
    showLibrary();
    if (use) onOpenCareerHelper?.();
  }

  function updatePlanSharing(
    id: string,
    sharing: Pick<SetupUmaRecord, 'remotePlanId' | 'shareId' | 'sharePath' | 'visibility'>
  ) {
    // A save can finish after the editor closes or another career has been added.
    const latest = loadSetupLibrary();
    const plan = latest.umas.find((row) => row.id === id);
    if (!plan) return;

    Object.assign(plan, sharing);
    saveSetupLibrary(latest);
  }

  function syncUmaToRemote(uma: SetupUmaRecord): void {
    if (!accountId) return;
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
        updatePlanSharing(uma.id, {
          remotePlanId: saved.plan_id,
          visibility: saved.visibility,
          shareId: saved.share_id,
          sharePath: saved.share_path
        });
      })
      .catch(() => {
        umaError = 'Career saved on this device. Account sync failed.';
      });
  }

  function syncSchedulePresetToRemote(record: SetupScheduleRecord): void {
    if (!accountId) return;
    void raceScheduleRepository
      .save(accountId, {
        region: record.region,
        name: record.name.trim() || 'Race Schedule',
        card_id: record.cardId,
        scenario_id: record.scenarioId,
        style: record.style,
        entries: record.entries,
        note: record.note.trim() || null
      })
      .then((saved) => {
        const latest = loadSetupLibrary();
        const schedule = latest.schedules.find((row) => row.id === record.id);
        if (!schedule) return;

        schedule.remoteScheduleId = saved.schedule_id;
        schedule.visibility = saved.visibility;
        schedule.shareId = saved.share_id;
        schedule.sharePath = saved.share_path;
        saveSetupLibrary(latest);
      })
      .catch(() => {
        umaError = 'Schedule saved on this device. Account sync failed.';
      });
  }

  function updateScheduleSharing(
    id: string,
    sharing: Pick<SetupScheduleRecord, 'remoteScheduleId' | 'shareId' | 'sharePath' | 'visibility'>
  ) {
    const latest = loadSetupLibrary();
    const schedule = latest.schedules.find((row) => row.id === id);
    if (!schedule) return;

    Object.assign(schedule, sharing);
    saveSetupLibrary(latest);
  }

  function syncDeckPresetToRemote(
    record: SetupDeckRecord,
    previousRemoteDeckId?: string | null
  ): void {
    if (!accountId) return;
    const syncAccountId = accountId;
    void supportDeckRepository
      .save(syncAccountId, {
        region: record.region ?? region,
        name: record.name.trim() || 'Support Deck',
        slots: deckSlotsToPayload(record.slots),
        note: record.note.trim() || null
      })
      .then((saved) => {
        const latest = loadSetupLibrary();
        const deck = latest.decks.find((row) => row.id === record.id);
        if (deck) {
          deck.remoteDeckId = saved.deck_id;
          deck.region = saved.region ?? record.region ?? region;
          saveSetupLibrary(latest);
        }
        if (previousRemoteDeckId && previousRemoteDeckId !== saved.deck_id) {
          void supportDeckRepository
            .remove(syncAccountId, previousRemoteDeckId)
            .catch(() => undefined);
        }
      })
      .catch(() => {
        umaError = 'Support deck saved on this device. Account sync failed.';
      });
  }

  function handleRegionChange(nextValue: string): void {
    const nextRegion = normalizeRegion(nextValue);
    region = nextRegion;
    onRegionChange?.(nextRegion);
    updatePlan((current) => ({ ...current, region: nextRegion }));
  }

  function openDuplicate(plan: SetupUmaRecord): void {
    openEditor(duplicateCareer(plan, library.umas));
    dirty = true;
  }

  function deleteCareer(plan: SetupUmaRecord) {
    library = { ...library, umas: library.umas.filter((item) => item.id !== plan.id) };
    saveSetupLibrary(library);

    if (activeSetup?.umaId === plan.id) saveActiveCareerSetup(null, accountId);
    if (accountId && plan.remotePlanId) {
      void careerPlanRepository.remove(accountId, plan.remotePlanId).catch(() => {
        umaError = 'Career removed locally. Account deletion failed.';
      });
    }
  }

  function handleSelectScenario(scenarioId: number | null): void {
    updatePlan((current) => {
      const preset = matchingStatPreset(current.statTargets, scenarioPresets(current.scenarioId));
      if (!preset) return { ...current, scenarioId };

      const next = scenarioPresets(scenarioId).find((item) => item.id === preset.id);
      return {
        ...current,
        scenarioId,
        statTargets: next ? { ...next.targets } : current.statTargets
      };
    });
  }

  function setRunDetails(changes: Partial<Priorities> | { cardId: number | null }): void {
    updatePlan((current) => {
      const next = { ...current, ...changes };
      if (automaticName) {
        next.name = availableRunName(next, library.umas, characterName);
      }

      return next;
    });
  }

  function handleSelectTrainee(cardId: number | null): void {
    setRunDetails({ cardId });
  }

  function handleUpdatePins(updater: (current: PreCareerPinState) => PreCareerPinState): void {
    const next = updater(pinState);
    pinState = next;
    savePreCareerPinState(next, accountId);
  }

  function handleUpdateSparkTargets(update: (current: SetupParentData) => SetupParentData) {
    updatePlan((plan) => ({
      ...plan,
      parents: {
        mode: 'override',
        label: 'Custom sparks',
        data: update(cloneParentData(effectiveParentsData))
      }
    }));
  }

  function handleUpdateDeck(update: (current: SetupDeckData) => SetupDeckData) {
    updatePlan((plan) => ({
      ...plan,
      deck: {
        mode: 'override',
        label: 'Custom deck',
        data: update(cloneDeckData(effectiveDeckData))
      }
    }));
  }

  function handleUpdateSkills(update: (current: SetupSkillListData) => SetupSkillListData) {
    updatePlan((plan) => ({
      ...plan,
      skills: {
        mode: 'override',
        label: 'Custom list',
        sourceRefId: resolvedSkills?.sourceRefId,
        data: update(cloneSkillListData(effectiveSkillsData))
      }
    }));
  }

  function handleUpdateSchedule(update: (current: SetupScheduleData) => SetupScheduleData) {
    updatePlan((plan) => ({
      ...plan,
      schedule: {
        mode: 'override',
        label: 'Custom schedule',
        data: update(cloneScheduleData(effectiveScheduleData))
      }
    }));
  }

  function handleSelectSkillPreset(id: string | null) {
    if (id === null) {
      updatePlan((plan) => ({ ...plan, skills: null }));
      return;
    }

    const list = skillLists.find((item) => item.id === id);
    if (!list) return;

    setRunDetails({
      style: workingUma.style ?? singleListStyle(list),
      skills: { mode: 'linked', refId: id }
    });
  }

  function handleSelectSparkPreset(id: string | null) {
    updatePlan((plan) => ({
      ...plan,
      parents: id === null ? null : { mode: 'linked', refId: id }
    }));
  }

  function handleSaveSparkPreset() {
    pendingPreset = {
      kind: 'parents',
      record: {
        ...cloneParentData(effectiveParentsData),
        id: createSetupId('parents'),
        name: workingUma.name + ' Sparks',
        updatedAt: new Date().toISOString()
      }
    };
  }

  function handleSaveDeckPreset() {
    pendingPreset = {
      kind: 'decks',
      record: {
        ...cloneDeckData(effectiveDeckData),
        id: createSetupId('deck'),
        name: workingUma.name + ' Deck',
        region,
        updatedAt: new Date().toISOString()
      }
    };
  }

  function handleSaveSkillPreset() {
    pendingPreset = {
      kind: 'skills',
      record: {
        ...cloneSkillListData(effectiveSkillsData),
        id: createSetupId('skills'),
        name: workingUma.name + ' Skills',
        builtIn: false,
        updatedAt: new Date().toISOString()
      }
    };
  }

  function handleSaveSchedulePreset() {
    pendingPreset = {
      kind: 'schedules',
      record: {
        ...cloneScheduleData(effectiveScheduleData),
        id: createSetupId('schedule'),
        name: workingUma.name + ' Schedule',
        region,
        visibility: 'private',
        updatedAt: new Date().toISOString()
      }
    };
  }

  function confirmPresetSave() {
    if (!pendingPreset?.record.name.trim()) return;

    pendingPreset.record.name = pendingPreset.record.name.trim();
    savePreset(pendingPreset);
  }

  function savePreset(item: PresetItem) {
    let deckToSync: { record: SetupDeckRecord; previousRemoteId: string | null } | null = null;
    let scheduleToSync: SetupScheduleRecord | null = null;

    switch (item.kind) {
      case 'skills':
        saveUserSkillList(item.record);
        skillLists = loadSkillListLibrary();
        break;
      case 'decks': {
        const existing = library.decks.find((row) => row.id === item.record.id);
        const previousRemoteId =
          existing?.remoteDeckId && existing.name !== item.record.name
            ? existing.remoteDeckId
            : null;
        const deckRecord: SetupDeckRecord = {
          ...item.record,
          region: item.record.region ?? region
        };
        library = { ...library, decks: replaceRecord(library.decks, deckRecord) };
        deckToSync = { record: deckRecord, previousRemoteId };
        break;
      }
      case 'parents':
        library = { ...library, parents: replaceRecord(library.parents, item.record) };
        break;
      case 'schedules':
        library = { ...library, schedules: replaceRecord(library.schedules, item.record) };
        scheduleToSync = item.record;
        break;
    }

    if (item.kind !== 'skills') saveSetupLibrary(library);
    if (deckToSync) syncDeckPresetToRemote(deckToSync.record, deckToSync.previousRemoteId);
    if (scheduleToSync) syncSchedulePresetToRemote(scheduleToSync);

    if (pendingPreset) {
      updatePlan((plan) => ({ ...plan, ...linkPreset(item) }));
      pendingPreset = null;
      umaNotice = 'Saved ' + item.record.name + ' to the library.';
      return;
    }

    const active = library.umas.find((plan) => plan.id === activeSetup?.umaId);
    if (active && usesPreset(active, item)) armUmaNow(active);

    showLibrary();
  }

  function handleImportSkillCode(code: string) {
    const imported = decodeSkillListShareCode(code);
    handleUpdateSkills(() => cloneSkillListData(imported));
  }

  function confirmDelete() {
    if (!deleting) return;

    const item = deleting;
    deleting = null;
    showLibrary();
    if (item.kind === 'umas') {
      deleteCareer(item.record);
      return;
    }
    if (item.kind === 'skills' && item.record.builtIn) return;

    const active = library.umas.find((plan) => plan.id === activeSetup?.umaId);
    library = { ...library, umas: library.umas.map((plan) => detachPreset(plan, item)) };

    switch (item.kind) {
      case 'skills':
        deleteUserSkillList(item.record.id);
        skillLists = loadSkillListLibrary();
        break;
      case 'decks':
        library = { ...library, decks: library.decks.filter((row) => row.id !== item.record.id) };
        if (item.record.remoteDeckId && accountId) {
          void supportDeckRepository.remove(accountId, item.record.remoteDeckId).catch(() => {
            umaError = 'Support deck removed locally. Account deletion failed.';
          });
        }
        break;
      case 'parents':
        library = {
          ...library,
          parents: library.parents.filter((row) => row.id !== item.record.id)
        };
        break;
      case 'schedules':
        library = {
          ...library,
          schedules: library.schedules.filter((row) => row.id !== item.record.id)
        };
        if (item.record.remoteScheduleId && accountId) {
          void raceScheduleRepository.remove(accountId, item.record.remoteScheduleId).catch(() => {
            umaError = 'Schedule removed locally. Account deletion failed.';
          });
        }
        break;
    }

    saveSetupLibrary(library);

    if (active && usesPreset(active, item)) {
      const updated = library.umas.find((plan) => plan.id === active.id);
      if (updated) armUmaNow(updated);
    }
  }

  async function handlePriceInSimulator(): Promise<void> {
    if (!workingUma.cardId || !workingUma.statTargets || pricingBusy) return;
    pricingBusy = true;
    umaError = '';
    const tab = openTab();
    try {
      const path = await buildDraftOptimizerPath({
        cardId: workingUma.cardId,
        style: workingUma.style ?? 'senko',
        targets: {
          ...workingUma.statTargets,
          skills: {
            needed: effectiveSkillsData.core,
            nice: effectiveSkillsData.bonus,
            avoid: effectiveSkillsData.block
          }
        }
      });
      if (!path) {
        tab?.close();
        umaError = 'Set minimum stat targets in Run plan before pricing in the simulator.';
        return;
      }
      const url = new URL(path, window.location.origin).href;
      if (tab) tab.location.replace(url);
      else openWithoutTab(url);
    } catch (reason: unknown) {
      tab?.close();
      umaError = reason instanceof Error ? reason.message : 'Could not open simulator.';
    } finally {
      pricingBusy = false;
    }
  }

  async function handleToggleUmaShare(visibility: CareerPlanVisibility): Promise<void> {
    const selected = selectedUma;
    if (!accountId || !selected?.remotePlanId || syncBusy) return;
    syncBusy = true;
    umaError = '';
    try {
      const updated = await careerPlanRepository.setVisibility(
        accountId,
        selected.remotePlanId,
        visibility
      );
      updatePlanSharing(selected.id, {
        remotePlanId: selected.remotePlanId,
        visibility: updated.visibility,
        shareId: updated.share_id,
        sharePath: updated.share_path
      });
    } catch (reason: unknown) {
      umaError = reason instanceof Error ? reason.message : 'Could not update share visibility.';
    } finally {
      syncBusy = false;
    }
  }

  async function handleToggleShareDialogLink(visibility: CareerPlanVisibility): Promise<void> {
    const current = sharingItem;
    if (!accountId || !current || syncBusy) return;
    syncBusy = true;
    shareLinkError = '';
    try {
      if (current.kind === 'umas' && current.record.remotePlanId) {
        const updated = await careerPlanRepository.setVisibility(
          accountId,
          current.record.remotePlanId,
          visibility
        );
        updatePlanSharing(current.record.id, {
          remotePlanId: current.record.remotePlanId,
          visibility: updated.visibility,
          shareId: updated.share_id,
          sharePath: updated.share_path
        });
      } else if (current.kind === 'schedules' && current.record.remoteScheduleId) {
        const updated = await raceScheduleRepository.setVisibility(
          accountId,
          current.record.remoteScheduleId,
          visibility
        );
        updateScheduleSharing(current.record.id, {
          remoteScheduleId: current.record.remoteScheduleId,
          visibility: updated.visibility,
          shareId: updated.share_id,
          sharePath: updated.share_path
        });
      }
    } catch (reason: unknown) {
      shareLinkError =
        reason instanceof Error ? reason.message : 'Could not update share visibility.';
    } finally {
      syncBusy = false;
    }
  }

  function handleImportItem(imported: LibraryItem): void {
    importOpen = false;
    umaError = '';
    let importedLabel = '';
    switch (imported.kind) {
      case 'umas': {
        const name = uniqueImportName(
          imported.record.name,
          library.umas.map((item) => item.name)
        );
        const record: SetupUmaRecord = {
          ...imported.record,
          name,
          ...(accountId ? { remoteAccountId: accountId } : {})
        };
        library = { ...library, umas: replaceRecord(library.umas, record) };
        saveSetupLibrary(library);
        syncUmaToRemote(record);
        importedLabel = record.name;
        break;
      }
      case 'decks': {
        const name = uniqueImportName(
          imported.record.name,
          library.decks.map((item) => item.name)
        );
        const record: SetupDeckRecord = {
          ...imported.record,
          name,
          region: imported.record.region ?? region
        };
        library = { ...library, decks: replaceRecord(library.decks, record) };
        saveSetupLibrary(library);
        syncDeckPresetToRemote(record);
        importedLabel = record.name;
        break;
      }
      case 'skills': {
        const name = uniqueImportName(
          imported.record.name,
          skillLists.map((item) => item.name)
        );
        const saved = saveUserSkillList({ ...imported.record, name });
        skillLists = loadSkillListLibrary();
        importedLabel = saved.name;
        break;
      }
      case 'parents': {
        const name = uniqueImportName(
          imported.record.name,
          library.parents.map((item) => item.name)
        );
        const record = { ...imported.record, name };
        library = { ...library, parents: replaceRecord(library.parents, record) };
        saveSetupLibrary(library);
        importedLabel = record.name;
        break;
      }
      case 'schedules': {
        const name = uniqueImportName(
          imported.record.name,
          library.schedules.map((item) => item.name)
        );
        const record: SetupScheduleRecord = { ...imported.record, name };
        library = { ...library, schedules: replaceRecord(library.schedules, record) };
        saveSetupLibrary(library);
        syncSchedulePresetToRemote(record);
        importedLabel = record.name;
        break;
      }
    }
    selectCategory(imported.kind);
    umaNotice = `Imported ${importedLabel} into your library.`;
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

  function handleSetupMenuAction(id: string): void {
    if (id === 'follow') {
      followGame = !followGame;
      lastFollowedScreen = '';
      return;
    }

    if (id === 'delete' && selectedUma) deleting = { kind: 'umas', record: selectedUma };
    else if (id === 'price') void handlePriceInSimulator();
    else if (id === 'share') void handleToggleUmaShare('unlisted');
    else if (id === 'unshare') void handleToggleUmaShare('private');
    else if (id === 'copy-share') handleCopyUmaShareLink();
  }

  function changeStep(id: string): void {
    const step = sections.find((item) => item.id === id);
    if (!step) return;

    activeStep = step.id;
    void tick().then(() => {
      if (setupHeader && setupHeader.getBoundingClientRect().top < 0) {
        setupHeader.scrollIntoView({ block: 'start' });
      }
    });
  }

  function moveStep(direction: 'next' | 'back') {
    const destination = direction === 'back' ? sections[currentSection - 1] : nextSection;
    if (destination) changeStep(destination.id);
  }

  $effect(() => {
    const p1Wins = pinState.slot1?.winSaddleIds ?? [];
    const p2Wins = pinState.slot2?.winSaddleIds ?? [];
    if (p1Wins.length === 0 && p2Wins.length === 0) {
      parentG1Recs = [];
      return;
    }
    let cancelled = false;
    void loadOptimalRaceRecommendations(p1Wins, p2Wins)
      .then((recs) => {
        if (!cancelled) parentG1Recs = recs;
      })
      .catch(() => {
        if (!cancelled) parentG1Recs = [];
      });
    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    if (!followGame || view !== 'career') return;
    const screen = session?.livePreCareer?.screen ?? '';
    if (!screen || screen === lastFollowedScreen) return;
    lastFollowedScreen = screen;
    if (screen === 'scenario' || screen === 'chara') changeStep('goal');
    else if (screen === 'legacy') changeStep('legacies');
    else if (screen === 'support') changeStep('deck');
  });

  $effect(() => {
    const account = accountId;
    const currentRegion = region;
    if (!account) {
      hydratedRemoteKey = '';
      return;
    }
    const key = `${account}:${currentRegion}`;
    if (key === hydratedRemoteKey) return;
    hydratedRemoteKey = key;

    let cancelled = false;
    let failed = false;
    void Promise.all([
      raceScheduleRepository.list(account, { region: currentRegion }).catch(() => {
        failed = true;
        return [];
      }),
      careerPlanRepository.list(account, { region: currentRegion }).catch(() => {
        failed = true;
        return [];
      }),
      supportDeckRepository.list(account, { region: currentRegion }).catch(() => {
        failed = true;
        return [];
      })
    ]).then(([remoteSchedules, remotePlans, remoteDecks]) => {
      if (cancelled) return;
      if (failed && hydratedRemoteKey === key) hydratedRemoteKey = '';
      let next = library;
      if (remoteSchedules.length > 0) {
        next = {
          ...next,
          schedules: mergeRemoteSchedules(next.schedules, remoteSchedules, currentRegion)
        };
      }
      if (remoteDecks.length > 0) {
        next = {
          ...next,
          decks: mergeRemoteDecks(next.decks, remoteDecks, currentRegion)
        };
      }
      if (remotePlans.length > 0) {
        next = importRemoteCareerPlansIntoLibrary(next, remotePlans, characterName);
      }
      if (next !== library) {
        library = next;
        saveSetupLibrary(next);
      }
    });
    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    const attempt = skillRequest;
    let cancelled = false;
    baseSkills = null;
    void loadSkills()
      .then((loaded) => {
        if (!cancelled) baseSkills = loaded;
      })
      .catch(() => {
        if (!cancelled && attempt === skillRequest) baseSkills = new Map();
      });

    return () => {
      cancelled = true;
    };
  });

  onMount(() => {
    let active = true;
    const stopWatchingFactors = watchFactors();
    if (view === 'career') region = workingUma.region;

    const syncLibrary = () => {
      library = loadSetupLibrary();
    };
    const syncExternalPresets = () => {
      skillLists = loadSkillListLibrary();
    };
    const syncExternalActiveSetup = () => {
      activeSetup = loadActiveCareerSetup(accountId);
      if (dirty || view !== 'career' || workingUma.id !== activeSetup?.umaId) return;

      const current = library.umas.find((item) => item.id === workingUma.id);
      if (current) workingUma = $state.snapshot(current);
    };
    const syncExternalPins = () => {
      pinState = loadPreCareerPinState(accountId);
    };
    window.addEventListener(SETUP_LIBRARY_UPDATED_EVENT, syncLibrary);
    window.addEventListener(USER_SPARK_PRESETS_UPDATED_EVENT, syncExternalPresets);
    window.addEventListener(ACTIVE_CAREER_SETUP_UPDATED_EVENT, syncExternalActiveSetup);
    window.addEventListener(PRE_CAREER_PIN_UPDATED_EVENT, syncExternalPins);

    void loadSetupCmSnapshots();
    prewarmSetupCmSkills();
    prewarmSetupCmDecks();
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
      window.removeEventListener(SETUP_LIBRARY_UPDATED_EVENT, syncLibrary);
      window.removeEventListener(USER_SPARK_PRESETS_UPDATED_EVENT, syncExternalPresets);
      window.removeEventListener(ACTIVE_CAREER_SETUP_UPDATED_EVENT, syncExternalActiveSetup);
      window.removeEventListener(PRE_CAREER_PIN_UPDATED_EVENT, syncExternalPins);
    };
  });
</script>

{#snippet sparkEditor()}
  <div class="sparks-editor">
    {#if showSparkPresets}
      {@render sparkPresets()}
    {/if}
    <SetupSparkTargetsEditor
      runGoal={workingUma.runGoal}
      compact
      name={resolvedParents?.label ?? workingUma.name + ' Sparks'}
      data={effectiveParentsData}
      {characterOptions}
      {skillCatalog}
      skillListOptions={parentSkillListOptions}
      defaultSkillListId={defaultParentSkillListId}
      onChange={handleUpdateSparkTargets}
    />
    {#if !showSparkPresets && workingUma.parents}
      {@render sparkPresets()}
    {/if}
  </div>
{/snippet}

{#snippet sparkPresets()}
  <div class="spark-presets">
    {#if showSparkPresets}
      <div class="cw-inline-preset">
        <SetupPresetField
          id="cw-step3-spark-preset"
          label="Spark targets preset"
          emptyLabel="Load spark preset..."
          custom={workingUma.parents?.mode === 'override'}
          presetId={resolvedParents?.refId ?? null}
          options={sparkPresetOptions}
          onselect={handleSelectSparkPreset}
        />
      </div>
    {:else}
      <Button
        variant="ghost"
        size="sm"
        ariaLabel="Clear spark targets"
        onclick={() => handleSelectSparkPreset(null)}
      >
        Clear targets
      </Button>
    {/if}
    {#if totalSparkTargetCount > 0}
      <Button
        variant="ghost"
        size="sm"
        onclick={handleSaveSparkPreset}
      >
        Save spark preset
      </Button>
    {/if}
  </div>
{/snippet}

{#if skillCatalog?.size === 0}
  <Banner
    title="Could not load the skill catalog."
    tone="warning"
  >
    <Button
      size="sm"
      variant="secondary"
      onclick={() => skillRequest++}
    >
      Retry skills
    </Button>
  </Banner>
{/if}
{#if umaError}
  <Banner
    title={umaError}
    tone="danger"
    reportable={false}
  />
{/if}
{#if view === 'library'}
  <div class="setup-home">
    {#if umaNotice}
      <div
        class="cw-notice-bar"
        role="status"
      >
        <span>{umaNotice}</span>
        <IconButton
          icon="close"
          label="Dismiss notice"
          size="sm"
          onclick={() => (umaNotice = '')}
        />
      </div>
    {/if}
    <div class="setup-columns">
      <div
        class="new-career"
        class:browsing={category !== 'umas'}
      >
        <CareerStart
          {pinState}
          {supportCardName}
          {localSupportHints}
          {localSupportEvents}
          {region}
          {scenarios}
          {library}
          lists={skillLists}
          catalog={skillCatalog}
          liveCardId={session?.livePreCareer?.selectedCardId}
          liveScenarioId={session?.liveTurn?.scenario_id}
          onCustomize={startDraft}
        />
      </div>
      <SetupLibrary
        {library}
        lists={skillLists}
        catalog={skillCatalog}
        bind:category={() => category, selectCategory}
        activeId={activeSetup?.umaId}
        {scenarios}
        {characterName}
        deckOptions={{
          supportCards,
          roster,
          supportCardName,
          supportCardEffects: localSupportEffects,
          supportCardLevels: localSupportLevels
        }}
        onNew={(kind) => (view = newPreset(kind, region))}
        onEdit={editItem}
        onDuplicate={openDuplicate}
        onUse={onOpenCareerHelper ? useCareer : undefined}
        onStart={createCareer}
        onShare={(item) => {
          shareLinkError = '';
          sharingRef = { kind: item.kind, id: item.record.id };
        }}
        onImport={() => (importOpen = true)}
        onDelete={(item) => (deleting = item)}
      />
    </div>
  </div>
{:else if view !== 'career'}
  <PresetEditor
    item={view}
    uses={linkedCareers(view, library)}
    {skillLists}
    deckOptions={{
      supportCards,
      roster,
      skillCatalog,
      supportCardEffects: localSupportEffects,
      supportCardHintSkills: localSupportHints,
      supportCardEventSkills: localSupportEvents,
      supportCardLevels: localSupportLevels
    }}
    raceOptions={{
      options: characterOptions,
      loading: characterOptionsLoading,
      gameSchedules:
        view.kind === 'schedules' ? liveRaceSchedules(session, view.record.region) : [],
      characterName,
      scenarios,
      programs,
      scheduleYears,
      catalogError: raceCatalogError
    }}
    onCancel={showLibrary}
    onSave={savePreset}
  />
{:else}
  <section
    class="setup-shell"
    class:compact
    bind:clientWidth={setupWidth}
    aria-label="Career setup flow"
  >
    <header
      class="setup-toolbar"
      bind:this={setupHeader}
    >
      <Button
        size="sm"
        variant="ghost"
        icon="arrow-left"
        ariaLabel="Back to setup library"
        onclick={() => {
          if (dirty) discardOpen = true;
          else showLibrary();
        }}
      >
        {compact ? '' : 'Library'}
      </Button>
      <div class="setup-name">
        <TextField
          id="cw-setup-name"
          label="Setup name"
          hideLabel
          maxlength={CAREER_PLAN_NAME_MAX_LENGTH}
          placeholder="Setup name"
          value={workingUma.name}
          oninput={(event) => {
            if (!(event.currentTarget instanceof HTMLInputElement)) return;
            const name = event.currentTarget.value;
            automaticName = false;
            updatePlan((current) => ({ ...current, name }));
          }}
        />
      </div>
      <div
        class="note-toggle"
        class:has-notes={hasNotes}
        bind:this={noteToggle}
      >
        <Button
          variant="ghost"
          size="sm"
          icon={setupWidth < 540 ? 'clipboard' : undefined}
          ariaLabel="Run notes"
          ariaControls="cw-run-note"
          ariaExpanded={notesOpen}
          title={hasNotes ? 'Edit run notes' : 'Add run notes'}
          onclick={toggleNotes}
        >
          {setupWidth < 540 ? '' : 'Notes'}
        </Button>
      </div>
      <IconButton
        variant="toolbar"
        icon="copy"
        label="Duplicate setup"
        disabled={!selectedUma}
        onclick={() => openDuplicate(workingUma)}
      />
      <Button
        size="sm"
        variant="secondary"
        disabled={!workingUma.name.trim() || (!dirty && Boolean(selectedUma))}
        onclick={() => saveCareer('library')}
      >
        Save
      </Button>
      <Menu
        label="More"
        icon="more"
        iconOnly
        ariaLabel="Setup actions"
        menuLabel="Setup actions"
        items={activeSetupMenuItems}
        onselect={handleSetupMenuAction}
      />
    </header>
    <div
      class="run-notes"
      hidden={!notesOpen}
    >
      <label for="cw-run-note">Run note</label>
      <textarea
        id="cw-run-note"
        bind:this={noteField}
        value={workingUma.note}
        rows="3"
        placeholder="Add a reminder for this run"
        oninput={(event) => {
          const note = event.currentTarget.value;
          updatePlan((current) => ({ ...current, note }));
        }}
        onkeydown={(event) => {
          if (event.key === 'Escape' && !event.isComposing) void toggleNotes();
        }}></textarea>
    </div>
    <nav
      class="step-navigation"
      aria-label="Career setup"
    >
      <Tabs
        id="career-step"
        variant="underline"
        label="Setup sections"
        items={stepTabs}
        value={activeStep}
        controls="setup-editor"
        onchange={changeStep}
      />
    </nav>
    {#if targetCoverage.totalCount > 0}
      {#key activeStep}
        <SkillSources
          coverage={targetCoverage}
          catalog={skillCatalog}
          {supportCardName}
          onNavigate={changeStep}
        />
      {/key}
    {/if}
    {#if umaNotice}
      <div
        class="cw-notice-bar"
        role="status"
      >
        <span>{umaNotice}</span>
        <IconButton
          icon="close"
          label="Dismiss notice"
          size="sm"
          onclick={() => (umaNotice = '')}
        />
      </div>
    {/if}
    <div
      id="setup-editor"
      role="tabpanel"
      aria-labelledby={'career-step-' + activeStep}
    >
      {#if activeStep === 'goal'}
        <div class="run-plan">
          <SetupTraineeStep
            cardId={workingUma.cardId}
            goals={careerGoals}
            scenarioId={workingUma.scenarioId}
            statTargets={workingUma.statTargets}
            {characterOptions}
            {characterOptionsLoading}
            {characterName}
            liveCardId={session?.livePreCareer?.selectedCardId}
            onSelectCard={handleSelectTrainee}
            onChangeStatTargets={(statTargets) =>
              updatePlan((current) => ({ ...current, statTargets }))}
          />
          <RunPriorities
            plan={workingUma}
            lists={skillLists}
            catalog={skillCatalog}
            onChange={setRunDetails}
            onEdit={() => changeStep('targets')}
          />
          <SetupScenarioStep
            {region}
            {scenarios}
            scenarioId={workingUma.scenarioId}
            liveScenarioId={session?.liveTurn?.scenario_id}
            onRegionChange={handleRegionChange}
            onSelectScenario={handleSelectScenario}
          />
        </div>
      {:else if activeStep === 'targets'}
        <SetupSkillsEditor
          name={resolvedSkills?.label ?? workingUma.name + ' Skills'}
          data={effectiveSkillsData}
          {skillCatalog}
          deckSlots={effectiveDeckData.slots}
          supportCardHintSkills={localSupportHints}
          {supportCardName}
          skillPresets={skillLists}
          activeSkillPresetId={resolvedSkills?.refId ?? null}
          isCustomOverride={workingUma.skills?.mode === 'override'}
          onSelectSkillPreset={handleSelectSkillPreset}
          onSaveSkillPreset={handleSaveSkillPreset}
          onChange={handleUpdateSkills}
          onImportCode={handleImportSkillCode}
        />
      {:else if activeStep === 'sparks'}
        {@render sparkEditor()}
      {:else if activeStep === 'legacies'}
        <PreCareerParentPicker
          {accountId}
          companionHttpOrigin={session?.companionHttpOrigin ?? ''}
          isCompanionConnected={session?.connectionState === 'connected'}
          traineeCardId={workingUma.cardId}
          traineeName={workingUma.cardId ? characterName(workingUma.cardId) : ''}
          goal={workingUma.runGoal}
          sparkPresets={library.parents}
          sparkSelection={resolvedParents}
          onSelectSparkPreset={handleSelectSparkPreset}
          coverage={targetCoverage}
          {sparkEditor}
          {skillCatalog}
          skillIds={[...effectiveSkillsData.core, ...effectiveSkillsData.bonus]}
          followedFriendRentals={session?.followedFriendRentals ?? []}
          livePreCareer={session?.livePreCareer ?? null}
          {pinState}
          onUpdatePinState={handleUpdatePins}
          onUpdateAdHocTargets={handleUpdateSparkTargets}
          onSendHighlight={(payload) => session?.sendPreCareerHighlight(payload)}
        >
          {#snippet traineePicker()}
            <SetupTraineeField
              label="Trainee"
              hideLabel
              cardId={workingUma.cardId}
              options={characterOptions}
              {characterName}
              loading={characterOptionsLoading}
              onchange={handleSelectTrainee}
            />
          {/snippet}
        </PreCareerParentPicker>
      {:else if activeStep === 'deck'}
        <SetupDeckEditor
          stepMode
          name={resolvedDeck?.label ?? workingUma.name + ' Deck'}
          data={effectiveDeckData}
          {supportCards}
          {roster}
          {skillCatalog}
          linkedSkillIds={[...effectiveSkillsData.core, ...effectiveSkillsData.bonus]}
          defaultStyle={planStyleToSetupStyle(workingUma.style)}
          supportCardEffects={localSupportEffects}
          supportCardHintSkills={localSupportHints}
          supportCardEventSkills={localSupportEvents}
          supportCardLevels={localSupportLevels}
          deckPresets={library.decks}
          activeDeckPresetId={resolvedDeck?.refId ?? null}
          isCustomOverride={workingUma.deck?.mode === 'override'}
          liveSupportCardIds={session?.livePreCareer?.selectedSupportCardIds ?? []}
          coverage={targetCoverage}
          onSelectDeckPreset={(id) =>
            updatePlan((plan) => ({
              ...plan,
              deck: id === null ? null : { mode: 'linked', refId: id }
            }))}
          onSaveDeckPreset={handleSaveDeckPreset}
          onChange={handleUpdateDeck}
        />
      {:else}
        <SetupSchedulesEditor
          name={resolvedSchedule?.label ?? workingUma.name + ' Schedule'}
          data={effectiveScheduleData}
          goals={careerGoals}
          gameSchedules={liveRaceSchedules(session, region)}
          {scenarios}
          {programs}
          {scheduleYears}
          catalogError={raceCatalogError}
          schedulePresets={library.schedules}
          activeSchedulePresetId={resolvedSchedule?.refId ?? null}
          isCustomOverride={workingUma.schedule?.mode === 'override'}
          {parentG1Summary}
          onSelectSchedulePreset={(id) =>
            updatePlan((plan) => ({
              ...plan,
              schedule: id === null ? null : { mode: 'linked', refId: id }
            }))}
          onSaveSchedulePreset={handleSaveSchedulePreset}
          onChange={handleUpdateSchedule}
        />
      {/if}
    </div>
    <footer class="step-actions">
      {#if currentSection > 0}
        <Button
          size="sm"
          variant="ghost"
          icon="arrow-left"
          ariaLabel="Previous step"
          onclick={() => moveStep('back')}
        >
          {compact ? '' : 'Back'}
        </Button>
      {/if}
      <div class="plan-summary">
        {#if workingUma.cardId || workingUma.scenarioId}
          <img
            alt=""
            src={workingUma.cardId
              ? umaPortrait(workingUma.cardId)
              : scenarioLogo(workingUma.scenarioId ?? 0)}
          />
        {/if}
        <div>
          <strong>{workingUma.cardId ? characterName(workingUma.cardId) : runLabel}</strong>
          <span>
            {[
              workingUma.cardId ? runLabel : null,
              workingUma.style ? careerStyleLabel(workingUma.style) : null,
              scenarioName
            ]
              .filter(Boolean)
              .join(' / ')}
          </span>
        </div>
      </div>
      {#if onOpenCareerHelper}
        <Button
          size="sm"
          variant={nextLabel ? 'secondary' : 'primary'}
          icon="gamepad"
          ariaLabel={dirty || !selectedUma ? 'Save and use career' : 'Open Career Helper'}
          disabled={!workingUma.name.trim()}
          onclick={() => saveCareer('helper')}
        >
          {#if dirty || !selectedUma}Save & use{:else}{compact ? 'Open' : 'Open Career Helper'}{/if}
        </Button>
      {/if}
      {#if nextLabel}
        <Button
          size="sm"
          variant="primary"
          ariaLabel={'Next step, ' + nextLabel}
          onclick={() => moveStep('next')}
        >
          {nextLabel}<Icon
            name="arrow-right"
            size={14}
          />
        </Button>
      {/if}
    </footer>
  </section>
{/if}
{#if pendingPreset}
  {@const preset = pendingPreset}
  <Dialog
    open
    title={'Save ' + categories.find((tab) => tab.id === preset.kind)?.singular}
    onclose={() => (pendingPreset = null)}
  >
    <form
      onsubmit={(e) => {
        e.preventDefault();
        confirmPresetSave();
      }}
    >
      <TextField
        id="saved-preset-name"
        label="Preset name"
        maxlength={CAREER_PLAN_NAME_MAX_LENGTH}
        bind:value={preset.record.name}
      />
    </form>
    {#snippet actions()}
      <Button
        variant="secondary"
        onclick={() => (pendingPreset = null)}
      >
        Cancel
      </Button>
      <Button
        variant="primary"
        disabled={!preset.record.name.trim()}
        onclick={confirmPresetSave}
      >
        Save to library
      </Button>
    {/snippet}
  </Dialog>
{/if}
{#if deleting}
  <Dialog
    open
    title={'Delete ' + itemName(deleting) + '?'}
    onclose={() => (deleting = null)}
  >
    {#if pendingUses}
      {pendingUses} linked {pendingUses === 1
        ? 'career will keep a copy'
        : 'careers will keep their own copies'} of this preset.
    {:else}
      This removes the saved {categories
        .find((tab) => tab.id === deleting?.kind)
        ?.singular.toLowerCase()} from your library.
    {/if}
    {#snippet actions()}
      <Button
        variant="secondary"
        onclick={() => (deleting = null)}
      >
        Cancel
      </Button>
      <Button
        variant="danger"
        onclick={confirmDelete}
      >
        Delete
      </Button>
    {/snippet}
  </Dialog>
{/if}
{#if sharingItem}
  <SetupShareDialog
    item={sharingItem}
    code={sharingCode}
    summary={itemSummary(sharingItem, characterName)}
    {accountId}
    linkBusy={syncBusy}
    linkError={shareLinkError}
    onToggleLink={handleToggleShareDialogLink}
    onClose={() => {
      sharingRef = null;
      shareLinkError = '';
    }}
  />
{/if}
{#if importOpen}
  <SetupImportDialog
    {programs}
    {characterName}
    onImport={handleImportItem}
    onClose={() => (importOpen = false)}
  />
{/if}
<Dialog
  bind:open={discardOpen}
  title="Discard unsaved career changes?"
>
  Your changes to this career will be lost.
  {#snippet actions()}
    <Button
      variant="secondary"
      onclick={() => (discardOpen = false)}
    >
      Keep editing
    </Button>
    <Button
      variant="danger"
      onclick={() => {
        discardOpen = false;
        showLibrary();
      }}
    >
      Discard
    </Button>
  {/snippet}
</Dialog>

<style>
  @import './career-setup-shell.css';
</style>
