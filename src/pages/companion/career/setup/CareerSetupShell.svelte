<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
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
    careerDraftRepository,
    type CareerDraftRecommendation
  } from '../career-draft-repository';
  import {
    CAREER_PLAN_STYLE_OPTIONS,
    careerPlanRepository,
    type CareerPlanRecord,
    type CareerPlanVisibility
  } from '../career-plan-repository';
  import type { MasterSupportCardEffects } from '../local-master';
  import { raceScheduleRepository, type RaceScheduleRecord } from '../race-schedule-repository';
  import CareerSetupDeckStats from './CareerSetupDeckStats.svelte';
  import CareerSetupOverview from './CareerSetupOverview.svelte';
  import CareerSetupParents from './CareerSetupParents.svelte';
  import CareerSetupSchedules from './CareerSetupSchedules.svelte';
  import CareerSetupSkills from './CareerSetupSkills.svelte';
  import {
    baseUpsertFromSource,
    createEmptyPlanDraft,
    createEmptyScheduleDraft,
    deckSlotsToPayload,
    hydratePlanDraft,
    hydrateScheduleDraft,
    normalizeParentsPayload,
    planDraftToTargetsPayload,
    readStoredDeclaration,
    readStoredScheduleId,
    sanitizeSkillTargets,
    seedRecordFromDraft,
    validCareerStyle,
    writeStoredDeclaration,
    writeStoredScheduleId,
    type CareerSetupDeclaration,
    type SetupPlanDraft,
    type SetupScheduleDraft,
    type SetupTabId
  } from './career-setup-state';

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

  const SETUP_TABS: TabItem[] = [
    { id: 'overview', label: 'Overview', icon: 'book' },
    { id: 'deck', label: 'Deck & Stats', icon: 'cards' },
    { id: 'skills', label: 'Skills', icon: 'tune' },
    { id: 'parents', label: 'Parents', icon: 'lineage' },
    { id: 'schedules', label: 'Schedules', icon: 'calendar' }
  ];

  const styleOptions = CAREER_PLAN_STYLE_OPTIONS.map((option) => ({
    value: option.id,
    label: option.label
  }));

  const initialDeclaration = readStoredDeclaration();
  let declaration = $state<CareerSetupDeclaration | null>(initialDeclaration);
  let activeTab = $state<SetupTabId>('overview');
  let focusedDeckSlot = $state<number>(0);
  let pickerOpen = $state(false);

  let planRevision = $state(0);
  let scheduleRevision = $state(0);
  let activeScheduleId = $state<string | null>(readStoredScheduleId(untrack(() => region)));

  let draftRecommendation = $state<CareerDraftRecommendation | null>(null);
  let draftError = $state('');
  let loadingDraft = $state(false);
  let savedPlan = $state<CareerPlanRecord | null>(null);
  let planDraft = $state<SetupPlanDraft>(
    createEmptyPlanDraft(initialDeclaration?.style ?? 'senko')
  );
  let hydratedScopeKey = $state('');

  let schedules = $state.raw<RaceScheduleRecord[]>([]);
  let schedulesError = $state('');
  let scheduleDraft = $state<SetupScheduleDraft>(
    createEmptyScheduleDraft(initialDeclaration?.card_id ?? null)
  );
  let hydratedScheduleRegionKey = $state('');

  let baseSkills = $state.raw<ReadonlyMap<number, SkillData> | null>(null);
  let basePrograms = $state.raw<ReadonlyMap<number, RaceProgramEntry> | null>(null);
  let scheduleYears = $state.raw<RaceScheduleYear[]>([]);
  let raceCatalogError = $state('');

  let deckSaving = $state(false);
  let deckError = $state('');
  let deckNotice = $state('');
  let skillsSaving = $state(false);
  let skillsError = $state('');
  let skillsNotice = $state('');
  let parentsSaving = $state(false);
  let parentsError = $state('');
  let parentsNotice = $state('');
  let scheduleSaving = $state(false);
  let scheduleShareBusy = $state(false);
  let scheduleDeleting = $state(false);
  let scheduleCopied = $state(false);
  let scheduleError = $state('');
  let scheduleNotice = $state('');
  let pricingBusy = $state(false);
  let pricingError = $state('');
  let actionBusy = $state(false);
  let actionError = $state('');
  let planCopied = $state(false);

  const scenarioOptions = $derived(
    scenarios.map((scenario) => ({ value: String(scenario.id), label: scenario.label }))
  );

  const skillCatalog = $derived(localSkills && localSkills.size > 0 ? localSkills : baseSkills);

  const programs = $derived(localPrograms && localPrograms.size > 0 ? localPrograms : basePrograms);

  const scopeKey = $derived(
    declaration && accountId
      ? `${accountId}:${region}:${declaration.card_id}:${declaration.scenario_id}:${declaration.style}`
      : ''
  );

  function setDeclaration(next: CareerSetupDeclaration | null): void {
    declaration = next;
    writeStoredDeclaration(next);
  }

  function handleCharacterPick(values: string[]): void {
    const cardId = Number(values[0]);
    pickerOpen = false;
    if (!Number.isFinite(cardId) || cardId <= 0) return;
    const scenarioId = declaration?.scenario_id ?? scenarios[0]?.id ?? 1;
    setDeclaration({
      card_id: cardId,
      scenario_id: scenarioId,
      style: declaration?.style ?? 'senko'
    });
  }

  function handleScenarioChange(nextValue: string): void {
    const value = Number(nextValue);
    if (!declaration || !Number.isFinite(value) || value <= 0) return;
    setDeclaration({ ...declaration, scenario_id: value });
  }

  function handleStyleChange(nextValue: string): void {
    if (!declaration) return;
    setDeclaration({ ...declaration, style: validCareerStyle(nextValue) });
  }

  function handleRegionChange(nextValue: string): void {
    const nextRegion = normalizeRegion(nextValue);
    region = nextRegion;
    onRegionChange?.(nextRegion);
  }

  function syncDeclarationStyle(nextStyle: CareerSetupDeclaration['style']): void {
    if (!declaration || nextStyle === declaration.style) return;
    const nextDeclaration: CareerSetupDeclaration = {
      ...declaration,
      style: nextStyle
    };
    hydratedScopeKey = `${accountId}:${region}:${nextDeclaration.card_id}:${nextDeclaration.scenario_id}:${nextDeclaration.style}`;
    setDeclaration(nextDeclaration);
  }

  function updatePlanDraft(updater: (current: SetupPlanDraft) => SetupPlanDraft): void {
    planDraft = updater(planDraft);
    deckNotice = '';
    skillsNotice = '';
    parentsNotice = '';
    pricingError = '';
    skillsError = '';
  }

  function updateScheduleDraft(updater: (current: SetupScheduleDraft) => SetupScheduleDraft): void {
    scheduleDraft = updater(scheduleDraft);
    scheduleNotice = '';
    scheduleError = '';
  }

  function selectSchedule(scheduleId: string | null): void {
    activeScheduleId = scheduleId;
    writeStoredScheduleId(region, scheduleId);
    const matched = scheduleId
      ? (schedules.find((record) => record.schedule_id === scheduleId) ?? null)
      : null;
    scheduleDraft = hydrateScheduleDraft(matched, false, declaration?.card_id ?? null);
    scheduleError = '';
    scheduleNotice = '';
  }

  function startNewSchedule(): void {
    scheduleDraft = hydrateScheduleDraft(null, true, declaration?.card_id ?? null);
    scheduleError = '';
    scheduleNotice = '';
  }

  function buildSavedBasePayload() {
    if (!declaration) return null;
    return baseUpsertFromSource({
      plan: savedPlan,
      draft: draftRecommendation,
      accountId,
      region,
      cardId: declaration.card_id,
      scenarioId: declaration.scenario_id,
      style: planDraft.style
    });
  }

  async function saveDeckAndStats(nextVisibility: CareerPlanVisibility): Promise<void> {
    if (!declaration) return;
    const planName = planDraft.name.trim();
    if (!planName) {
      deckError = 'Give the plan a name.';
      return;
    }

    deckSaving = true;
    deckError = '';
    deckNotice = '';
    try {
      const base = buildSavedBasePayload();
      if (!base) return;
      const isFirstTimeDraft =
        !savedPlan && (!draftRecommendation || draftRecommendation.source === 'none');
      const targets = {
        ...base.targets,
        min_speed: planDraftToTargetsPayload(planDraft).min_speed,
        min_stamina: planDraftToTargetsPayload(planDraft).min_stamina,
        min_power: planDraftToTargetsPayload(planDraft).min_power,
        min_guts: planDraftToTargetsPayload(planDraft).min_guts,
        min_wiz: planDraftToTargetsPayload(planDraft).min_wiz,
        skills: isFirstTimeDraft ? sanitizeSkillTargets(planDraft.skills) : base.targets.skills
      };
      const parents = isFirstTimeDraft
        ? normalizeParentsPayload(
            planDraft.blue,
            planDraft.pink,
            planDraft.white,
            planDraft.parentNote,
            planDraft.extraParents
          )
        : base.parents;

      const record = await careerPlanRepository.save(accountId, {
        ...base,
        region,
        name: planName,
        card_id: declaration.card_id,
        scenario_id: declaration.scenario_id,
        style: planDraft.style,
        targets,
        deck: deckSlotsToPayload(planDraft.slots),
        parents,
        note: planDraft.note.trim() || null
      });
      const updated =
        record.visibility === nextVisibility
          ? record
          : await careerPlanRepository.setVisibility(accountId, record.plan_id, nextVisibility);

      savedPlan = updated;
      planDraft = {
        ...planDraft,
        name: updated.name,
        style: updated.style,
        note: updated.note ?? '',
        dirty: { ...planDraft.dirty, deck: false }
      };
      if (updated.style !== declaration.style) {
        syncDeclarationStyle(updated.style);
      }
      planRevision += 1;
      deckNotice =
        nextVisibility === 'public'
          ? 'Deck, stat targets, and share link saved.'
          : 'Deck and stat targets saved privately.';
    } catch (reason: unknown) {
      deckError = reason instanceof Error ? reason.message : 'Could not save deck and stats.';
    } finally {
      deckSaving = false;
    }
  }

  async function saveSkills(): Promise<void> {
    if (!declaration) return;
    skillsSaving = true;
    skillsError = '';
    skillsNotice = '';
    try {
      const base = buildSavedBasePayload();
      if (!base) return;
      const isFirstTimeDraft =
        !savedPlan && (!draftRecommendation || draftRecommendation.source === 'none');
      const nextTargets = isFirstTimeDraft
        ? planDraftToTargetsPayload(planDraft)
        : {
            ...base.targets,
            skills: sanitizeSkillTargets(planDraft.skills)
          };
      const record = await careerPlanRepository.save(accountId, {
        ...base,
        region,
        name: isFirstTimeDraft ? planDraft.name.trim() || 'default' : base.name,
        card_id: declaration.card_id,
        scenario_id: declaration.scenario_id,
        style: isFirstTimeDraft ? planDraft.style : base.style,
        targets: nextTargets,
        deck: isFirstTimeDraft ? deckSlotsToPayload(planDraft.slots) : base.deck,
        parents: isFirstTimeDraft
          ? normalizeParentsPayload(
              planDraft.blue,
              planDraft.pink,
              planDraft.white,
              planDraft.parentNote,
              planDraft.extraParents
            )
          : base.parents,
        note: isFirstTimeDraft ? planDraft.note.trim() || null : base.note
      });
      savedPlan = record;
      planDraft = {
        ...planDraft,
        dirty: { ...planDraft.dirty, skills: false }
      };
      if (isFirstTimeDraft && record.style !== declaration.style) {
        syncDeclarationStyle(record.style);
      }
      planRevision += 1;
      skillsNotice = 'Skill targets saved.';
    } catch (reason: unknown) {
      skillsError = reason instanceof Error ? reason.message : 'Could not save skill targets.';
    } finally {
      skillsSaving = false;
    }
  }

  async function saveParents(): Promise<void> {
    if (!declaration) return;
    parentsSaving = true;
    parentsError = '';
    parentsNotice = '';
    try {
      const base = buildSavedBasePayload();
      if (!base) return;
      const isFirstTimeDraft =
        !savedPlan && (!draftRecommendation || draftRecommendation.source === 'none');
      const nextParents = normalizeParentsPayload(
        planDraft.blue,
        planDraft.pink,
        planDraft.white,
        planDraft.parentNote,
        planDraft.extraParents
      );
      const record = await careerPlanRepository.save(accountId, {
        ...base,
        region,
        name: isFirstTimeDraft ? planDraft.name.trim() || 'default' : base.name,
        card_id: declaration.card_id,
        scenario_id: declaration.scenario_id,
        style: isFirstTimeDraft ? planDraft.style : base.style,
        targets: isFirstTimeDraft ? planDraftToTargetsPayload(planDraft) : base.targets,
        deck: isFirstTimeDraft ? deckSlotsToPayload(planDraft.slots) : base.deck,
        parents: nextParents,
        note: isFirstTimeDraft ? planDraft.note.trim() || null : base.note
      });
      savedPlan = record;
      planDraft = {
        ...planDraft,
        dirty: { ...planDraft.dirty, parents: false }
      };
      if (isFirstTimeDraft && record.style !== declaration.style) {
        syncDeclarationStyle(record.style);
      }
      planRevision += 1;
      parentsNotice = 'Parent spark targets saved.';
    } catch (reason: unknown) {
      parentsError = reason instanceof Error ? reason.message : 'Could not save parent sparks.';
    } finally {
      parentsSaving = false;
    }
  }

  async function togglePlanShare(nextVisibility: CareerPlanVisibility): Promise<void> {
    const planId =
      savedPlan?.plan_id ?? (draftRecommendation?.can_edit ? draftRecommendation.plan_id : null);
    if (!planId || actionBusy) return;
    actionBusy = true;
    actionError = '';
    try {
      savedPlan = await careerPlanRepository.setVisibility(accountId, planId, nextVisibility);
      planRevision += 1;
    } catch (reason: unknown) {
      actionError = reason instanceof Error ? reason.message : 'Could not change share visibility.';
    } finally {
      actionBusy = false;
    }
  }

  function copyPlanLink(): void {
    const shareId = savedPlan?.share_id ?? draftRecommendation?.share_id;
    if (!shareId) return;
    const path = savedPlan?.share_path ?? `/career-plans/${shareId}`;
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

  async function copyCommunityPlan(): Promise<void> {
    if (!declaration || !draftRecommendation || actionBusy) return;
    actionBusy = true;
    actionError = '';
    try {
      let seedRecord = seedRecordFromDraft(draftRecommendation, accountId, region, true);
      if (draftRecommendation.share_id) {
        try {
          const shared = await careerPlanRepository.shared(draftRecommendation.share_id);
          seedRecord = {
            ...shared.plan,
            plan_id: '',
            account_id: accountId,
            region,
            name: 'default',
            visibility: 'private',
            share_id: null,
            share_path: null
          };
        } catch {
          seedRecord = seedRecordFromDraft(draftRecommendation, accountId, region, true);
        }
      }
      const created = await careerPlanRepository.save(accountId, {
        region,
        name: seedRecord.name,
        card_id: declaration.card_id,
        scenario_id: declaration.scenario_id,
        style: seedRecord.style,
        targets: seedRecord.targets,
        deck: seedRecord.deck,
        parents: seedRecord.parents,
        note: seedRecord.note
      });
      savedPlan = created;
      const base = baseUpsertFromSource({
        plan: created,
        draft: draftRecommendation,
        accountId,
        region,
        cardId: declaration.card_id,
        scenarioId: declaration.scenario_id,
        style: declaration.style
      });
      planDraft = hydratePlanDraft(planDraft, base, true);
      planRevision += 1;
    } catch (reason: unknown) {
      actionError = reason instanceof Error ? reason.message : 'Could not copy this plan.';
    } finally {
      actionBusy = false;
    }
  }

  async function priceInSimulator(): Promise<void> {
    if (!declaration || pricingBusy) return;
    pricingBusy = true;
    pricingError = '';
    skillsError = '';
    const tab = window.open('', '_blank');
    try {
      const path = await buildDraftOptimizerPath({
        cardId: declaration.card_id,
        style: planDraft.style,
        targets: planDraftToTargetsPayload(planDraft)
      });
      if (!path) {
        tab?.close();
        const message = 'Set minimum stat targets in Deck & Stats before pricing in the simulator.';
        pricingError = message;
        skillsError = message;
        return;
      }
      const url = new URL(path, window.location.origin).href;
      if (tab) tab.location.replace(url);
      else window.location.assign(url);
    } catch (reason: unknown) {
      tab?.close();
      const message = reason instanceof Error ? reason.message : 'Could not open the simulator.';
      pricingError = message;
      skillsError = message;
    } finally {
      pricingBusy = false;
    }
  }

  async function saveSchedule(): Promise<void> {
    const scheduleName = scheduleDraft.name.trim();
    if (!scheduleName) {
      scheduleError = 'Give the schedule a name.';
      return;
    }
    scheduleSaving = true;
    scheduleError = '';
    scheduleNotice = '';
    try {
      const record = await raceScheduleRepository.save(accountId, {
        region,
        name: scheduleName,
        card_id: scheduleDraft.cardId,
        scenario_id: scheduleDraft.scenarioId,
        style: scheduleDraft.style,
        entries: scheduleDraft.entries,
        note: scheduleDraft.note
      });
      schedules = schedules.some((item) => item.schedule_id === record.schedule_id)
        ? schedules.map((item) => (item.schedule_id === record.schedule_id ? record : item))
        : [record, ...schedules];
      activeScheduleId = record.schedule_id;
      writeStoredScheduleId(region, record.schedule_id);
      scheduleDraft = hydrateScheduleDraft(record, false, declaration?.card_id ?? null);
      scheduleRevision += 1;
      scheduleNotice = 'Race schedule saved.';
    } catch (reason: unknown) {
      scheduleError = reason instanceof Error ? reason.message : 'Could not save race schedule.';
    } finally {
      scheduleSaving = false;
    }
  }

  async function toggleScheduleShare(visibility: CareerPlanVisibility): Promise<void> {
    const selected = schedules.find((record) => record.schedule_id === activeScheduleId);
    if (!selected || scheduleShareBusy) return;
    scheduleShareBusy = true;
    scheduleError = '';
    scheduleNotice = '';
    try {
      const updated = await raceScheduleRepository.setVisibility(
        accountId,
        selected.schedule_id,
        visibility
      );
      schedules = schedules.map((item) =>
        item.schedule_id === updated.schedule_id ? updated : item
      );
      scheduleNotice =
        visibility === 'private' ? 'Schedule sharing disabled.' : 'Schedule link enabled.';
    } catch (reason: unknown) {
      scheduleError =
        reason instanceof Error ? reason.message : 'Could not update schedule sharing.';
    } finally {
      scheduleShareBusy = false;
    }
  }

  function copyScheduleLink(): void {
    const selected = schedules.find((record) => record.schedule_id === activeScheduleId);
    if (!selected?.share_id) return;
    const path = selected.share_path ?? `/race-schedules/${selected.share_id}`;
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

  async function deleteSchedule(): Promise<void> {
    const selected = schedules.find((record) => record.schedule_id === activeScheduleId);
    if (!selected || scheduleDeleting) return;
    scheduleDeleting = true;
    scheduleError = '';
    scheduleNotice = '';
    try {
      await raceScheduleRepository.remove(accountId, selected.schedule_id);
      activeScheduleId = null;
      writeStoredScheduleId(region, null);
      scheduleDraft = createEmptyScheduleDraft(declaration?.card_id ?? null);
      scheduleRevision += 1;
    } catch (reason: unknown) {
      scheduleError = reason instanceof Error ? reason.message : 'Could not delete schedule.';
    } finally {
      scheduleDeleting = false;
    }
  }

  $effect(() => {
    const nextScope = scopeKey;
    if (nextScope === hydratedScopeKey) return;
    hydratedScopeKey = nextScope;
    savedPlan = null;
    draftRecommendation = null;
    draftError = '';
    deckError = '';
    deckNotice = '';
    skillsError = '';
    skillsNotice = '';
    parentsError = '';
    parentsNotice = '';
    actionError = '';
    pricingError = '';
    planDraft = createEmptyPlanDraft(declaration?.style ?? 'senko');
  });

  $effect(() => {
    const current = declaration;
    const account = accountId;
    const draftRegion = region;
    const schedule = activeScheduleId;
    const activeScope = scopeKey;
    void scheduleRevision;
    void planRevision;

    if (!current || !account) {
      draftRecommendation = null;
      savedPlan = null;
      loadingDraft = false;
      return;
    }

    let cancelled = false;
    loadingDraft = true;
    careerDraftRepository
      .getDraft({
        accountId: account,
        cardId: current.card_id,
        scenarioId: current.scenario_id,
        style: current.style,
        scheduleId: schedule ?? undefined,
        region: draftRegion
      })
      .then(async (result) => {
        if (cancelled) return;
        draftRecommendation = result;
        draftError = '';

        let matchedPlan: CareerPlanRecord | null = null;
        if (result.source === 'own' && result.plan_id) {
          try {
            const records = await careerPlanRepository.list(account, {
              region: draftRegion,
              cardId: current.card_id,
              scenarioId: current.scenario_id,
              style: current.style
            });
            if (!cancelled) {
              matchedPlan = records.find((record) => record.plan_id === result.plan_id) ?? null;
            }
          } catch {
            matchedPlan = null;
          }
        }
        if (cancelled || activeScope !== scopeKey) return;
        savedPlan = matchedPlan;
        const base = baseUpsertFromSource({
          plan: matchedPlan,
          draft: result,
          accountId: account,
          region: draftRegion,
          cardId: current.card_id,
          scenarioId: current.scenario_id,
          style: current.style
        });
        planDraft = hydratePlanDraft(planDraft, base, false);
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        draftRecommendation = null;
        draftError = reason instanceof Error ? reason.message : 'Could not load the career plan.';
      })
      .finally(() => {
        if (!cancelled) loadingDraft = false;
      });

    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    const account = accountId;
    const scopeRegion = region;
    const regionKey = `${account}:${scopeRegion}`;
    const regionChanged = regionKey !== hydratedScheduleRegionKey;
    if (regionChanged) {
      hydratedScheduleRegionKey = regionKey;
      activeScheduleId = readStoredScheduleId(scopeRegion);
      scheduleDraft = createEmptyScheduleDraft(declaration?.card_id ?? null);
      scheduleError = '';
      scheduleNotice = '';
    }
    void scheduleRevision;
    if (!account) {
      schedules = [];
      return;
    }

    let cancelled = false;
    raceScheduleRepository
      .list(account, { region: scopeRegion })
      .then((records) => {
        if (cancelled) return;
        schedules = records;
        schedulesError = '';

        const listed = (id: string | null) =>
          id !== null && records.some((record) => record.schedule_id === id);
        let nextId = activeScheduleId;
        if (nextId !== null && !listed(nextId)) {
          nextId = null;
          writeStoredScheduleId(scopeRegion, null);
        }
        const stored = readStoredScheduleId(scopeRegion);
        if (nextId === null && listed(stored)) {
          nextId = stored;
        }
        activeScheduleId = nextId;

        if (!scheduleDraft.dirty && !scheduleDraft.creatingNew) {
          const selected = nextId
            ? (records.find((record) => record.schedule_id === nextId) ?? null)
            : null;
          scheduleDraft = hydrateScheduleDraft(selected, false, declaration?.card_id ?? null);
        }
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        schedules = [];
        schedulesError =
          reason instanceof Error ? reason.message : 'Could not load race schedules.';
      });

    return () => {
      cancelled = true;
    };
  });

  onMount(() => {
    let active = true;
    const stopWatchingFactors = watchFactors();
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
    };
  });

  function navigateSection(section: SetupTabId, deckSlotIndex?: number): void {
    if (deckSlotIndex !== undefined) {
      focusedDeckSlot = Math.max(0, Math.min(5, deckSlotIndex));
    }
    activeTab = section;
  }
</script>

<div class="setup-shell">
  <header class="setup-topbar">
    <div class="setup-topbar__context">
      <button
        type="button"
        class="uma-picker"
        aria-label={declaration ? 'Change trainee' : 'Pick trainee'}
        onclick={() => (pickerOpen = true)}
      >
        {#if declaration}
          <img
            class="uma-picker__portrait"
            src={umaPortrait(declaration.card_id)}
            alt=""
            width="22"
            height="22"
          />
          <span class="picker-name">{characterName(declaration.card_id)}</span>
        {:else}
          <Icon
            name="user"
            size={14}
          />
          <span class="picker-name">Pick trainee</span>
        {/if}
        <Icon
          name="chevron"
          size={12}
        />
      </button>

      <div class="setup-topbar__select">
        <SelectField
          id="setup-scenario"
          label="Scenario"
          hideLabel
          options={scenarioOptions}
          value={declaration ? String(declaration.scenario_id) : String(scenarios[0]?.id ?? 1)}
          disabled={!declaration}
          onchange={handleScenarioChange}
        />
      </div>

      <div class="setup-topbar__select setup-topbar__select--style">
        <SelectField
          id="setup-style"
          label="Style"
          hideLabel
          options={styleOptions}
          value={declaration ? declaration.style : 'senko'}
          disabled={!declaration}
          onchange={handleStyleChange}
        />
      </div>

      <SegmentedControl
        label="Game server"
        compact
        options={REGION_OPTIONS}
        value={region}
        onchange={handleRegionChange}
      />
    </div>

    <div class="setup-topbar__tabs">
      <Tabs
        items={SETUP_TABS}
        value={activeTab}
        variant="pills"
        compact
        label="Setup sections"
        onchange={(next) => (activeTab = next as SetupTabId)}
      />
    </div>
  </header>

  <div class="setup-shell__body">
    {#if activeTab === 'schedules'}
      <CareerSetupSchedules
        {schedules}
        {activeScheduleId}
        {scheduleDraft}
        traineeCardId={declaration?.card_id ?? null}
        {characterOptions}
        {scenarios}
        {programs}
        {scheduleYears}
        catalogError={raceCatalogError}
        saving={scheduleSaving}
        shareBusy={scheduleShareBusy}
        deleting={scheduleDeleting}
        copied={scheduleCopied}
        error={scheduleError || schedulesError}
        notice={scheduleNotice}
        onSelectSchedule={selectSchedule}
        onStartNewSchedule={startNewSchedule}
        onUpdateScheduleDraft={updateScheduleDraft}
        onSave={() => void saveSchedule()}
        onToggleShare={(visibility) => void toggleScheduleShare(visibility)}
        onCopyLink={copyScheduleLink}
        onDelete={() => void deleteSchedule()}
      />
    {:else if !declaration}
      <EmptyState
        icon="user"
        title="No trainee selected"
        description="Choose a trainee to load or build a deck, stat targets, skills, and parent spark plan."
      >
        {#snippet actions()}
          <Button
            variant="primary"
            size="sm"
            onclick={() => (pickerOpen = true)}
          >
            Pick trainee
          </Button>
        {/snippet}
      </EmptyState>
    {:else if loadingDraft && !draftRecommendation}
      <Spinner
        centered
        minHeight="160px"
        label="Loading career plan"
      />
    {:else if draftError && !draftRecommendation}
      <Banner
        title={draftError}
        tone="danger"
        reportable={false}
      />
    {:else if activeTab === 'overview'}
      <CareerSetupOverview
        draft={draftRecommendation}
        {savedPlan}
        {planDraft}
        {scheduleDraft}
        traineeCardId={declaration.card_id}
        {supportCards}
        {roster}
        {programs}
        {supportCardName}
        {skillCatalog}
        supportCardEffects={localSupportEffects}
        supportCardHintSkills={localSupportHints}
        supportCardLevels={localSupportLevels}
        {pricingBusy}
        {pricingError}
        {actionBusy}
        {actionError}
        copied={planCopied}
        onNavigateSection={navigateSection}
        onToggleShare={(visibility) => void togglePlanShare(visibility)}
        onCopyLink={copyPlanLink}
        onCopyPlan={() => void copyCommunityPlan()}
        onPriceInSimulator={() => void priceInSimulator()}
      />
    {:else if activeTab === 'deck'}
      <CareerSetupDeckStats
        draft={draftRecommendation}
        {planDraft}
        {supportCards}
        {roster}
        supportCardEffects={localSupportEffects}
        supportCardHintSkills={localSupportHints}
        supportCardLevels={localSupportLevels}
        {skillCatalog}
        initialSlotIndex={focusedDeckSlot}
        saving={deckSaving}
        error={deckError}
        notice={deckNotice}
        onUpdatePlanDraft={updatePlanDraft}
        onSave={(visibility) => void saveDeckAndStats(visibility)}
      />
    {:else if activeTab === 'skills'}
      <CareerSetupSkills
        {planDraft}
        {skillCatalog}
        supportCardHintSkills={localSupportHints}
        {supportCardName}
        saving={skillsSaving}
        {pricingBusy}
        error={skillsError}
        notice={skillsNotice}
        onUpdatePlanDraft={updatePlanDraft}
        onSave={() => void saveSkills()}
        onPriceInSimulator={() => void priceInSimulator()}
      />
    {:else if activeTab === 'parents'}
      <CareerSetupParents
        {accountId}
        cardId={declaration.card_id}
        traineeName={characterName(declaration.card_id)}
        {planDraft}
        {skillCatalog}
        saving={parentsSaving}
        error={parentsError}
        notice={parentsNotice}
        onUpdatePlanDraft={updatePlanDraft}
        onSave={() => void saveParents()}
      />
    {/if}
  </div>
</div>

<CharacterSelectDialog
  bind:open={pickerOpen}
  label="Trainee"
  options={characterOptions}
  loading={characterOptionsLoading}
  selected={declaration ? [String(declaration.card_id)] : []}
  multiple={false}
  onselect={handleCharacterPick}
/>

<style>
  @import './career-setup-shell.css';
</style>
