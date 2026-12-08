<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import AptitudeGrid from '@/components/game/AptitudeGrid.svelte';
  import CareerDeckBar from '@/components/game/CareerDeckBar.svelte';
  import CareerEventCard from '@/components/game/CareerEventCard.svelte';
  import CareerSparkRerollCard from '@/components/game/CareerSparkRerollCard.svelte';
  import CareerSpPlannerCard from '@/components/game/CareerSpPlannerCard.svelte';
  import CareerTimelineStrip from '@/components/game/CareerTimelineStrip.svelte';
  import CareerTurnHeader from '@/components/game/CareerTurnHeader.svelte';
  import FacilityTrainingTable, {
    DEFAULT_FACILITY_ROW_PREFS,
    type FacilityTableRowPrefs,
    type GainDisplayMode
  } from '@/components/game/FacilityTrainingTable.svelte';
  import ScenarioTrackerPanel from '@/components/game/ScenarioTrackerPanel.svelte';
  import ScheduleCountdown from '@/components/game/ScheduleCountdown.svelte';
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';
  import Tabs, { type TabItem } from '@/components/navigation/Tabs.svelte';
  import { copyText } from '@/lib/clipboard';
  import { CAREER_STAT_KEYS } from '@/components/game/career-types';
  import { statIcon, supportCardHalf, umaPortrait } from '@/lib/game-assets/art-links';
  import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
  import {
    loadG1SaddleGroups,
    loadRaceProgramLookup,
    type RaceProgramEntry
  } from '@/lib/game-data/racing/races';
  import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import { loadSupportCards } from '@/lib/game-data/support-cards/support-cards';
  import type { SupportCardData } from '@/lib/game-data/support-cards/support-card-details';
  import { encodeBuildCode } from '@/pages/simulator/setup/build/code/build-code';
  import {
    saveSimulatorRunner,
    simulatorRunner
  } from '@/pages/simulator/setup/runner/simulator-runner.svelte';
  import { openSimulatorHandoff } from '@/pages/simulator/simulator-handoff';
  import type { CompanionBridgeSession } from '../companion-bridge.svelte';
  import type { LiveCareerEventPayload } from '../companion-live-state';
  import {
    companionRepository,
    type AnalyticsRollupEntry,
    type SupportRosterEntry
  } from '../companion-repository';
  import type { CompanionStageLayout } from '../companion-scale';
  import CompanionIntegrationsBar from '../CompanionIntegrationsBar.svelte';
  import CareerDraftCard from './CareerDraftCard.svelte';
  import CareerDraftDeclaration from './CareerDraftDeclaration.svelte';
  import CareerPlanSurface from './CareerPlanSurface.svelte';
  import CareerSchedulePicker from './CareerSchedulePicker.svelte';
  import { scenarios as scenarioCatalog } from '@/lib/game-data/scenarios';
  import { careerDraftRepository, type CareerDraftRecommendation } from './career-draft-repository';
  import type { RaceScheduleRecord } from './race-schedule-repository';
  import { trainingRepository } from '@/pages/training/training-repository';
  import type { ScenarioBenchmarks } from '@/pages/training/training-types';
  import {
    buildCareerBuildCodePayload,
    buildCareerCmMetaUrl,
    buildCareerOptimizerUrl,
    buildCareerSimulatorHandoff,
    buildCareerSimulatorUma,
    buildLiveCareerViewModel,
    resolveNpcInfo,
    SAMPLE_CAREER_PACKET,
    SAMPLE_CAREER_TURN,
    withSampleCatalogFallbacks,
    type CareerGameCatalog
  } from './career-helper';
  import { solveSpKnapsack, type SpPlannerSort, type SpPlannerStrategy } from './career-planner';
  import {
    analyzeEventChoicesForCareer,
    buildPreviewSpPlan,
    SAMPLE_LIVE_EVENT,
    SAMPLE_LIVE_EVENT_EFFECTS,
    type AnalyzedEventChoice,
    type EventChoiceHoverPreview
  } from './career-events';
  import {
    SAMPLE_CAREER_FACTORS,
    SAMPLE_CAREER_FACTORS_REROLL_CANDIDATES,
    SAMPLE_FACTORS_CATALOG
  } from './career-sparks';
  import {
    decodeChoiceRewardOptions,
    loadLocalAssetIndex,
    loadLocalEventEffectsCache,
    loadLocalMasterCatalog,
    type LocalAssetIndex,
    type LocalMasterCatalogData
  } from './local-master';

  interface Props {
    session: CompanionBridgeSession;
    accountId: string;
    stageLayout?: CompanionStageLayout;
    onOpenSetup?: () => void;
    onCockpitActiveChange?: (active: boolean) => void;
  }

  let {
    session,
    accountId,
    stageLayout = 'wide',
    onOpenSetup,
    onCockpitActiveChange
  }: Props = $props();

  const ROWS_STORAGE_KEY = 'uma:companion-table-rows-v2';
  const GAIN_STORAGE_KEY = 'uma:companion-gain-mode';
  const HIDE_MAXED_STORAGE_KEY = 'uma:companion-hide-maxed';

  const COCKPIT_DEFAULT_ROWS: FacilityTableRowPrefs = {
    ...DEFAULT_FACILITY_ROW_PREFS,
    currentStats: false
  };

  function loadStoredRows(): FacilityTableRowPrefs {
    if (typeof localStorage === 'undefined') return { ...COCKPIT_DEFAULT_ROWS };
    try {
      const raw = localStorage.getItem(ROWS_STORAGE_KEY);
      if (!raw) return { ...COCKPIT_DEFAULT_ROWS };
      return {
        ...COCKPIT_DEFAULT_ROWS,
        ...(JSON.parse(raw) as Partial<FacilityTableRowPrefs>)
      };
    } catch {
      return { ...COCKPIT_DEFAULT_ROWS };
    }
  }

  function loadStoredGainMode(): GainDisplayMode {
    if (typeof localStorage === 'undefined') return 'compensated';
    try {
      const raw = localStorage.getItem(GAIN_STORAGE_KEY);
      if (raw === 'raw' || raw === 'compensated' || raw === 'both') return raw;
    } catch {
      /* Ignore storage errors. */
    }
    return 'compensated';
  }

  function loadStoredHideMaxed(): boolean {
    if (typeof localStorage === 'undefined') return false;
    try {
      return localStorage.getItem(HIDE_MAXED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  let localCatalog = $state.raw<LocalMasterCatalogData | null>(null);
  let localAssets = $state.raw<LocalAssetIndex>({ chara: new Set(), venus: new Set() });
  let remoteCharacters = $state.raw<ReadonlyMap<number, CharacterData>>(new Map());
  let remoteSupportCards = $state.raw<ReadonlyMap<number, SupportCardData>>(new Map());
  let remoteSkills = $state.raw<ReadonlyMap<number, SkillData>>(new Map());
  let remoteRacePrograms = $state.raw<ReadonlyMap<number, RaceProgramEntry>>(new Map());
  let remoteG1SaddleGroups = $state.raw<ReadonlyMap<number, number>>(new Map());
  let remoteLoaded = $state(false);
  let benchmarks = $state.raw<AnalyticsRollupEntry[]>([]);
  let scenarioBenchmarks = $state.raw<ReadonlyMap<number, ScenarioBenchmarks>>(new Map());

  type SecondaryUtilityTab = 'goals' | 'scenario' | 'pace';
  let utilityTab = $state<SecondaryUtilityTab>('goals');
  let userPickedUtilityTab = $state(false);

  const sparkPreviewModeOptions = [
    { value: 'single', label: 'Single' },
    { value: 'compare', label: 'Compare' }
  ];

  let previewSample = $state(false);
  let previewSampleEvent = $state(false);
  let previewSampleSparks = $state(false);
  let previewSampleReroll = $state(false);
  let manualSelection = $state<{ active: boolean; facility: number | null }>({
    active: false,
    facility: null
  });
  let hoveredFacility = $state<number | null>(null);
  let hoveredPartnerSlot = $state<number | null>(null);
  let selectedPartnerSlot = $state<number | null>(null);
  let hoveredEventChoice = $state<AnalyzedEventChoice | null>(null);
  let hoveredEventPreview = $state<EventChoiceHoverPreview | null>(null);
  let selectedEventChoice = $state<AnalyzedEventChoice | null>(null);
  let gainMode = $state<GainDisplayMode>(loadStoredGainMode());
  let rowPrefs = $state<FacilityTableRowPrefs>(loadStoredRows());
  let hideMaxed = $state(loadStoredHideMaxed());
  let spStrategy = $state<SpPlannerStrategy>('rating');
  let spSort = $state<SpPlannerSort>('efficiency');
  let lockedSkillIds = $state.raw<Set<number>>(new Set());
  let avoidedSkillIds = $state.raw<Set<number>>(new Set());

  let actionFeedback = $state('');
  let actionError = $state('');
  let optimizerBusy = $state(false);
  let simBusy = $state(false);
  let copyBusy = $state(false);

  function loadRemoteCatalogFallback(): void {
    if (remoteLoaded) return;
    remoteLoaded = true;
    void Promise.allSettled([
      loadCharacters(),
      loadSupportCards(),
      loadSkills(),
      loadRaceProgramLookup(),
      loadG1SaddleGroups()
    ]).then(([charRes, suppRes, skillRes, raceRes, g1Res]) => {
      if (charRes.status === 'fulfilled') remoteCharacters = charRes.value;
      if (suppRes.status === 'fulfilled') {
        remoteSupportCards = new Map(suppRes.value.map((card) => [Number(card.id), card]));
      }
      if (skillRes.status === 'fulfilled') remoteSkills = skillRes.value;
      if (raceRes.status === 'fulfilled') remoteRacePrograms = raceRes.value;
      if (g1Res.status === 'fulfilled') remoteG1SaddleGroups = g1Res.value;
    });
  }

  $effect(() => {
    const connected = session.connectionState === 'connected';
    const origin = session.companionHttpOrigin;
    const region = session.livePacket?.region ?? session.liveTurn?.region ?? 'global';
    if (!connected || !origin) {
      localAssets = { chara: new Set(), venus: new Set() };
      return;
    }

    let cancelled = false;
    void loadLocalMasterCatalog(origin, region).then((loaded) => {
      if (cancelled) return;
      if (loaded) {
        localCatalog = loaded;
      } else {
        loadRemoteCatalogFallback();
      }
    });
    void loadLocalEventEffectsCache(origin).then((effectsMap) => {
      if (!cancelled && effectsMap.size > 0) {
        session.mergeEventEffectsCache(effectsMap);
      }
    });
    void loadLocalAssetIndex(origin).then((index) => {
      if (!cancelled && index) {
        localAssets = index;
      }
    });

    return () => {
      cancelled = true;
    };
  });

  function assetIndexChanged(prev: LocalAssetIndex, next: LocalAssetIndex): boolean {
    if (prev.chara.size !== next.chara.size || prev.venus.size !== next.venus.size) return true;
    for (const id of next.chara) {
      if (!prev.chara.has(id)) return true;
    }
    for (const key of next.venus) {
      if (!prev.venus.has(key)) return true;
    }
    return false;
  }

  $effect(() => {
    const connected = session.connectionState === 'connected';
    const origin = session.companionHttpOrigin;
    const turnKey = `${session.liveTurnAt ?? ''}:${session.livePacketAt ?? ''}`;
    if (!connected || !origin || turnKey === ':') return;

    let cancelled = false;
    const refresh = () => {
      void loadLocalAssetIndex(origin).then((index) => {
        if (!cancelled && index && assetIndexChanged(localAssets, index)) {
          localAssets = index;
        }
      });
    };
    const fastTimer = setTimeout(refresh, 900);
    const followUpTimer = setTimeout(refresh, 2600);

    return () => {
      cancelled = true;
      clearTimeout(fastTimer);
      clearTimeout(followUpTimer);
    };
  });

  onMount(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('sample') === '1' && !hasLiveCareer) {
        previewSample = true;
      }
    }
    const timer = setTimeout(() => {
      if (!localCatalog) loadRemoteCatalogFallback();
    }, 600);
    let active = true;
    void trainingRepository
      .loadDataset(false)
      .then((ds) => {
        if (!active) return;
        scenarioBenchmarks = new Map(ds.benchmarks.scenarios.map((s) => [s.scenario_id, s]));
      })
      .catch(() => undefined);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  });

  $effect(() => {
    const target = accountId;
    if (!target) {
      benchmarks = [];
      return;
    }
    let cancelled = false;
    void companionRepository
      .getAnalytics(target)
      .then((res) => {
        if (!cancelled) benchmarks = res.manual;
      })
      .catch(() => {
        if (!cancelled) benchmarks = [];
      });
    return () => {
      cancelled = true;
    };
  });

  const activeCatalog = $derived<CareerGameCatalog>({
    characters: localCatalog?.characters.size ? localCatalog.characters : remoteCharacters,
    supportCards: localCatalog?.supportCards.size ? localCatalog.supportCards : remoteSupportCards,
    supportCardCharaIds: localCatalog?.supportCardCharaIds,
    supportCardEffects: localCatalog?.supportCardEffects,
    supportCardLevels: localCatalog?.supportCardLevels,
    supportCardHintSkills: localCatalog?.supportCardHintSkills,
    eventEffectsCache: session.eventEffectsCache,
    skills: localCatalog?.skills.size ? localCatalog.skills : remoteSkills,
    skillsByGroup: localCatalog?.skillsByGroup,
    racePrograms: localCatalog?.racePrograms.size ? localCatalog.racePrograms : remoteRacePrograms,
    g1SaddleGroups: localCatalog?.g1SaddleGroups.size
      ? localCatalog.g1SaddleGroups
      : remoteG1SaddleGroups,
    factors: localCatalog?.factors,
    uniqueCharas: localCatalog?.uniqueCharas,
    charaNames: localCatalog?.charaNames,
    eventTitles: localCatalog?.eventTitles,
    storyMeta: localCatalog?.storyMeta,
    supportChains: localCatalog?.supportChains,
    choiceRewards: localCatalog?.choiceRewards,
    conditions: localCatalog?.conditions,
    routes: localCatalog?.routes,
    scenarioSchedules: localCatalog?.scenarioSchedules,
    companionHttpOrigin:
      session.connectionState === 'connected' ? session.companionHttpOrigin : undefined,
    cachedCharaAssets: localAssets.chara,
    cachedVenusAssets: localAssets.venus
  });

  const hasLiveCareer = $derived(Boolean(session.liveTurn || session.livePacket));

  const startPacket = $derived(
    session.livePacket && session.livePacket.kind === 'static' ? session.livePacket : null
  );

  let draft = $state<CareerDraftRecommendation | null>(null);
  let draftError = $state('');
  let draftBusy = $state(false);
  let draftScheduleId = $state<string | null>(null);
  let draftScheduleRevision = $state(0);
  let declaringDraft = $state(false);

  // The draft embeds the picked schedule's races, so editing that schedule reloads the draft.
  function handleScheduleSaved(schedule: RaceScheduleRecord): void {
    if (schedule.schedule_id === draftScheduleId) draftScheduleRevision += 1;
  }

  $effect(() => {
    const packet = startPacket;
    const target = accountId;
    const scheduleId = draftScheduleId;
    void draftScheduleRevision;
    if (!packet || !target) {
      draft = null;
      return;
    }

    let cancelled = false;
    draftBusy = true;
    void careerDraftRepository
      .getDraft({
        accountId: target,
        cardId: packet.card_id,
        scenarioId: packet.scenario_id,
        scheduleId: scheduleId ?? undefined,
        region: packet.region
      })
      .then((result) => {
        if (!cancelled) {
          draft = result;
          draftError = '';
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          draft = null;
          draftError =
            reason instanceof Error ? reason.message : 'Could not load the career draft.';
        }
      })
      .finally(() => {
        if (!cancelled) draftBusy = false;
      });

    return () => {
      cancelled = true;
    };
  });

  const draftCardName = $derived((supportCardId: number) => {
    const card = activeCatalog.supportCards.get(supportCardId);
    return card?.name ?? `Support ${supportCardId}`;
  });

  const draftTraineeName = $derived(
    startPacket ? (activeCatalog.characters.get(startPacket.card_id)?.name ?? null) : null
  );

  let roster = $state<SupportRosterEntry[]>([]);

  $effect(() => {
    const target = accountId;
    if (!target) {
      roster = [];
      return;
    }
    let cancelled = false;
    void companionRepository
      .getSupportRoster(target)
      .then((entries) => {
        if (!cancelled) roster = entries;
      })
      .catch(() => {
        if (!cancelled) roster = [];
      });
    return () => {
      cancelled = true;
    };
  });

  const supportCardOptions = $derived(
    [...activeCatalog.supportCards.values()].map((card) => ({
      id: String(card.id),
      title: card.cardFullName ?? card.cardName ?? card.name,
      type: card.type as never,
      rarity: (card.rarity >= 3 ? 'SSR' : card.rarity === 2 ? 'SR' : 'R') as 'SSR' | 'SR' | 'R'
    }))
  );

  const traineeOptions = $derived(
    [...activeCatalog.characters.entries()]
      .map(([cardId, character]) => ({
        id: String(cardId),
        name: character.name,
        subtitle: character.subtitle || undefined
      }))
      .sort((left, right) => left.name.localeCompare(right.name))
  );

  $effect(() => {
    if (hasLiveCareer && previewSample) {
      previewSample = false;
      previewSampleEvent = false;
      previewSampleSparks = false;
      previewSampleReroll = false;
    }
  });

  const activeScenarioId = $derived(
    hasLiveCareer
      ? (session.livePacket?.scenario_id ?? session.liveTurn?.scenario_id ?? 1)
      : SAMPLE_CAREER_TURN.scenario_id
  );

  const career = $derived(
    buildLiveCareerViewModel({
      turn: hasLiveCareer ? session.liveTurn : previewSample ? SAMPLE_CAREER_TURN : null,
      packet: hasLiveCareer ? session.livePacket : previewSample ? SAMPLE_CAREER_PACKET : null,
      catalog: activeCatalog,
      benchmarks,
      scenarioBenchmark: scenarioBenchmarks.get(activeScenarioId) ?? null,
      turnHistory: hasLiveCareer ? session.liveTurnHistory : [],
      isSample: !hasLiveCareer && previewSample
    })
  );

  $effect(() => {
    if (userPickedUtilityTab || !career) return;
    utilityTab =
      stageLayout === 'tall' && career.scenarioId !== 1 && career.scenarioTracker
        ? 'scenario'
        : 'goals';
  });

  const resolvedWideTab = $derived<'goals' | 'pace'>(utilityTab === 'pace' ? 'pace' : 'goals');

  function selectUtilityTab(next: SecondaryUtilityTab): void {
    userPickedUtilityTab = true;
    utilityTab = next;
  }

  const spPlan = $derived(
    career
      ? solveSpKnapsack({
          budget: career.skillPoints,
          floorScore: career.ratingFloor,
          hasFastLearner: career.hasFastLearner,
          aptitudes: career.rawAptitudes,
          hints: career.skillHints,
          strategy: spStrategy,
          sortBy: spSort,
          lockedIds: lockedSkillIds,
          avoidedIds: avoidedSkillIds
        })
      : null
  );

  $effect(() => {
    onCockpitActiveChange?.(Boolean(career && spPlan));
  });

  const liveSelectedFacility = $derived(
    hasLiveCareer && session.liveTrainingSelect?.in_training
      ? session.liveTrainingSelect.facility
      : null
  );

  const liveHoveredFacility = $derived(
    hasLiveCareer && session.liveTrainingSelect?.in_training
      ? (session.liveTrainingSelect.hovered_facility ?? null)
      : null
  );

  $effect(() => {
    liveSelectedFacility;
    career?.turn;
    manualSelection = { active: false, facility: null };
    selectedPartnerSlot = null;
    hoveredPartnerSlot = null;
  });

  const selectedFacility = $derived(
    manualSelection.active ? manualSelection.facility : liveSelectedFacility
  );

  function handleSelectFacility(idx: number | null): void {
    selectedPartnerSlot = null;
    if (
      idx === null ||
      (manualSelection.active && manualSelection.facility === idx) ||
      idx === liveSelectedFacility
    ) {
      manualSelection = { active: false, facility: null };
      return;
    }
    manualSelection = { active: true, facility: idx };
  }

  function handleSelectPartner(slot: number | null): void {
    if (slot === null || selectedPartnerSlot === slot) {
      selectedPartnerSlot = null;
      return;
    }
    selectedPartnerSlot = slot;
    manualSelection = { active: false, facility: null };
  }

  const activePartnerSlot = $derived(hoveredPartnerSlot ?? selectedPartnerSlot);
  const previewFacility = $derived(hoveredFacility ?? liveHoveredFacility ?? selectedFacility);
  const selectedColumn = $derived(
    career && previewFacility !== null
      ? (career.facilities.find((col) => col.facilityIndex === previewFacility) ?? null)
      : null
  );

  const activeEventView = $derived.by(() => {
    const isSampleEvent = !hasLiveCareer && previewSample && previewSampleEvent;
    const fallbackFromEffects: LiveCareerEventPayload | null =
      hasLiveCareer && !session.liveEvent && session.liveEventEffects?.choices.length
        ? {
            capture_id: 'effects-fallback',
            turn: career?.turn ?? 1,
            card_id: career?.cardId ?? 0,
            scenario_id: career?.scenarioId ?? 1,
            story_id: session.liveEventEffects.story_id,
            event_id: session.liveEventEffects.story_id,
            support_card_id: 0,
            chara_id: 0,
            choice_count: session.liveEventEffects.choices.length,
            choice_numbers: session.liveEventEffects.choices.map((c) => c.choice_number),
            choices: []
          }
        : null;
    const ev = hasLiveCareer
      ? (session.liveEvent ?? fallbackFromEffects)
      : isSampleEvent
        ? SAMPLE_LIVE_EVENT
        : null;
    if (!ev) return null;
    const title =
      (ev.story_id > 0 ? activeCatalog.eventTitles?.get(ev.story_id) : undefined) ??
      (isSampleEvent
        ? 'Paying It Forward'
        : ev.story_id > 0
          ? `Event #${ev.story_id}`
          : 'Active Career Event');
    const meta = activeCatalog.storyMeta?.get(ev.story_id);
    const supportId = ev.support_card_id || meta?.supportCardId || 0;
    const charaId = ev.chara_id || meta?.charaId || 0;
    const cardId = meta?.cardId || ev.card_id || 0;

    let sourceLabel = 'Career Event';
    let sourceImage: string | undefined;
    if (supportId > 0) {
      const sc = activeCatalog.supportCards.get(supportId);
      sourceLabel = sc?.name ?? (isSampleEvent ? 'Kitasan Black' : `Support #${supportId}`);
      sourceImage = supportCardHalf(supportId);
    } else if (charaId > 0) {
      const deckMatch = career?.deckPartners.find(
        (partner) => partner.charaId === charaId && Boolean(partner.image)
      );
      const npcInfo = resolveNpcInfo(charaId, career?.scenarioId ?? 1, activeCatalog);
      sourceLabel =
        activeCatalog.charaNames?.get(charaId) ??
        deckMatch?.name ??
        npcInfo?.name ??
        career?.traineeName ??
        `Chara ${charaId}`;
      if (cardId > 0) {
        sourceImage = umaPortrait(cardId);
      } else if (deckMatch?.image) {
        sourceImage = deckMatch.image;
      } else if (npcInfo?.image) {
        sourceImage = npcInfo.image;
      } else if (
        activeCatalog.companionHttpOrigin &&
        activeCatalog.cachedCharaAssets?.has(charaId)
      ) {
        sourceImage = `${activeCatalog.companionHttpOrigin.replace(/\/+$/, '')}/api/assets/chara/${charaId}`;
      }
    }

    let chainStepLabel: string | null = null;
    const chains = activeCatalog.supportChains;
    if (chains && ev.story_id > 0) {
      const directChain = supportId > 0 ? chains.get(supportId) : undefined;
      const directIdx = directChain ? directChain.indexOf(ev.story_id) : -1;
      if (directChain && directIdx >= 0) {
        chainStepLabel = `Chain ${directIdx + 1}/${directChain.length}`;
      } else {
        for (const partner of career?.deckPartners ?? []) {
          if (!partner.supportCardId) continue;
          const steps = chains.get(partner.supportCardId);
          if (!steps) continue;
          const stepIdx = steps.indexOf(ev.story_id);
          if (stepIdx >= 0) {
            chainStepLabel = `Chain ${stepIdx + 1}/${steps.length}`;
            break;
          }
        }
      }
    } else if (isSampleEvent) {
      chainStepLabel = 'Chain 2/3';
    }

    const rawEffects = isSampleEvent
      ? SAMPLE_LIVE_EVENT_EFFECTS
      : session.liveEventEffects &&
          (session.liveEventEffects.story_id === 0 ||
            session.liveEventEffects.story_id === ev.story_id)
        ? session.liveEventEffects
        : null;

    const eventCatalog = isSampleEvent ? withSampleCatalogFallbacks(activeCatalog) : activeCatalog;
    const eventCharaNames = new Map(eventCatalog.charaNames ?? []);
    if (charaId > 0 && !eventCharaNames.has(charaId) && sourceLabel !== 'Career Event') {
      eventCharaNames.set(charaId, sourceLabel);
    }
    const eventSupportCharaIds = new Map(eventCatalog.supportCardCharaIds ?? []);
    if (supportId > 0 && charaId > 0 && !eventSupportCharaIds.has(supportId)) {
      eventSupportCharaIds.set(supportId, charaId);
    }

    const decodedChoices = rawEffects
      ? decodeChoiceRewardOptions(rawEffects.choices, {
          skills: eventCatalog.skills,
          charaNames: eventCharaNames,
          conditions: eventCatalog.conditions,
          choiceRewards: eventCatalog.choiceRewards
        })
      : null;

    const analyzedChoices =
      rawEffects && career
        ? analyzeEventChoicesForCareer({
            choices: rawEffects.choices,
            career: {
              turn: career.turn,
              maxTurns: career.maxTurns,
              energy: career.energy,
              maxEnergy: career.maxEnergy,
              mood: career.mood,
              skillPoints: career.skillPoints,
              fans: career.fans,
              stats: career.stats,
              statCaps: career.statCaps,
              ratingFloor: career.ratingFloor,
              conditions: career.conditions,
              hasCharming: career.hasCharming,
              hasHotTopic: career.hasHotTopic,
              hasFastLearner: career.hasFastLearner,
              rawAptitudes: career.rawAptitudes,
              deckPartners: career.deckPartners,
              learnedSkills: career.learnedSkills,
              skillHints: career.skillHints,
              nextRaceFanDeficit:
                career.scheduledRaces.find((r) => r.fanDeficit > 0)?.fanDeficit ?? 0
            },
            spPlan,
            spStrategy,
            spSort,
            lockedSkillIds,
            avoidedSkillIds,
            catalog: {
              skills: eventCatalog.skills,
              charaNames: eventCharaNames,
              conditions: eventCatalog.conditions,
              choiceRewards: eventCatalog.choiceRewards,
              supportCardCharaIds: eventSupportCharaIds
            },
            chainStepLabel
          })
        : null;

    const cardPassive = supportId > 0 ? (career?.deckBonuses.perCard.get(supportId) ?? null) : null;

    return {
      title,
      sourceLabel,
      sourceImage,
      chainStepLabel,
      storyId: ev.story_id,
      choiceNumbers: ev.choice_numbers,
      choiceMeta: ev.choices ?? [],
      decodedChoices,
      analyzedChoices,
      cardEventPassives: cardPassive
        ? {
            eventRecoveryPct: cardPassive.eventRecoveryPct,
            eventEffectivenessPct: cardPassive.eventEffectivenessPct
          }
        : null,
      cached: Boolean(rawEffects?.cached),
      isSampleEvent
    };
  });

  $effect(() => {
    activeEventView?.storyId;
    hoveredEventChoice = null;
    hoveredEventPreview = null;
    selectedEventChoice = null;
  });

  const liveHoveredChoiceNumber = $derived(
    hasLiveCareer && !activeEventView?.isSampleEvent
      ? (session.liveEvent?.hovered_choice_number ?? null)
      : null
  );

  const liveHoveredEventChoice = $derived(
    liveHoveredChoiceNumber !== null && activeEventView?.analyzedChoices
      ? (activeEventView.analyzedChoices.find(
          (choice) => choice.choiceNumber === liveHoveredChoiceNumber
        ) ?? null)
      : null
  );

  const activeEventChoicePreview = $derived(
    hoveredEventPreview ??
      hoveredEventChoice?.preview ??
      liveHoveredEventChoice?.preview ??
      selectedEventChoice?.preview ??
      null
  );

  const projectedEnergyDelta = $derived(
    activeEventChoicePreview
      ? activeEventChoicePreview.energyDelta
      : (selectedColumn?.energyDelta ?? null)
  );

  const projectedSpDelta = $derived(
    activeEventChoicePreview
      ? activeEventChoicePreview.spDelta
      : (selectedColumn?.skillPointGain ?? null)
  );

  const effectiveSpPlan = $derived.by(() => {
    if (!career || !spPlan) return null;
    if (activeEventChoicePreview) {
      const spDelta = activeEventChoicePreview.spDelta ?? 0;
      const upgrades = activeEventChoicePreview.skillHintUpgrades ?? [];
      if (spDelta === 0 && upgrades.length === 0) return null;
      return buildPreviewSpPlan({
        career,
        skillsCatalog: activeCatalog.skills,
        spDelta,
        skillHintUpgrades: upgrades,
        strategy: spStrategy,
        sortBy: spSort,
        lockedIds: lockedSkillIds,
        avoidedIds: avoidedSkillIds
      });
    }
    if (selectedColumn) {
      const spDelta = selectedColumn.skillPointGain ?? 0;
      const guaranteedTrainingUpgrades = career.partnerHintPools
        .filter(
          (pool) =>
            pool.facilityIndex === selectedColumn.facilityIndex &&
            pool.hasHintNow &&
            !pool.allTrainingMaxed &&
            pool.openTrainingCount === 1
        )
        .flatMap((pool) => {
          const openSkill = pool.trainingSkills.find((sk) => !sk.isMaxed && !sk.isOwned);
          if (!openSkill) return [];
          return [
            {
              skillId: openSkill.skillId,
              hintLevel: Math.min(5, openSkill.currentHintLevel + pool.hintGainPerHit),
              directGain: false
            }
          ];
        });
      if (spDelta === 0 && guaranteedTrainingUpgrades.length === 0) return null;
      return buildPreviewSpPlan({
        career,
        skillsCatalog: activeCatalog.skills,
        spDelta,
        skillHintUpgrades: guaranteedTrainingUpgrades,
        strategy: spStrategy,
        sortBy: spSort,
        lockedIds: lockedSkillIds,
        avoidedIds: avoidedSkillIds
      });
    }
    return null;
  });

  const projectedStatDeltas = $derived(
    activeEventChoicePreview
      ? activeEventChoicePreview.statDeltas
      : selectedColumn
        ? gainMode === 'raw'
          ? selectedColumn.rawGains
          : selectedColumn.compensatedGains
        : null
  );

  const projectedRawStatDeltas = $derived(
    activeEventChoicePreview
      ? activeEventChoicePreview.statDeltas
      : (selectedColumn?.rawGains ?? null)
  );

  const eventBondPreview = $derived(
    activeEventChoicePreview ? activeEventChoicePreview.bondDeltasBySlot : null
  );

  const eventHighlightedSkillIds = $derived(
    activeEventChoicePreview && activeEventChoicePreview.highlightedSkillIds.size > 0
      ? activeEventChoicePreview.highlightedSkillIds
      : null
  );

  const activeFactorsView = $derived.by(() => {
    const isSampleSparks = !hasLiveCareer && previewSample && previewSampleSparks;
    const sampleFactors = previewSampleReroll
      ? {
          ...SAMPLE_CAREER_FACTORS,
          candidate_factors: [...SAMPLE_CAREER_FACTORS_REROLL_CANDIDATES],
          reroll_count: 1,
          stage: 'reroll' as const
        }
      : SAMPLE_CAREER_FACTORS;
    const factors = session.liveFactors ?? (isSampleSparks ? sampleFactors : null);
    if (!factors) return null;
    const chara = activeCatalog.characters.get(factors.card_id);
    return {
      factors,
      traineeName:
        chara?.name ??
        career?.traineeName ??
        (factors.card_id > 0 ? `Trainee ${factors.card_id}` : undefined),
      traineeImage: factors.card_id > 0 ? umaPortrait(factors.card_id) : career?.traineeImage,
      factorsCatalog: activeCatalog.factors?.size
        ? activeCatalog.factors
        : isSampleSparks && !session.liveFactors
          ? SAMPLE_FACTORS_CATALOG
          : undefined,
      isSample: isSampleSparks && !session.liveFactors
    };
  });

  const toolsMenuItems = $derived.by<MenuItem[]>(() => {
    if (!career) return [];
    const items: MenuItem[] = [
      {
        id: 'optimizer',
        label: optimizerBusy ? 'Opening Build Optimizer...' : 'Build Optimizer',
        description: 'Open with live stats, SP & offered hints',
        icon: 'tune',
        disabled: optimizerBusy
      },
      {
        id: 'sim',
        label: simBusy ? 'Opening Race Simulator...' : 'Race Simulator',
        description: 'Simulate current trainee build',
        icon: 'race',
        disabled: simBusy
      },
      {
        id: 'hp',
        label: 'HP Calculator',
        description: 'Check stamina & recovery thresholds',
        icon: 'battery'
      },
      {
        id: 'code',
        label: copyBusy ? 'Copying Build Code...' : 'Copy Build Code',
        description: 'Copy shareable build code to clipboard',
        icon: 'copy',
        disabled: copyBusy
      },
      {
        id: 'cm',
        label: 'CM Meta Archetypes',
        icon: 'trophy',
        href: buildCareerCmMetaUrl(career.traineeName),
        separator: true
      }
    ];
    if (career.gameToraUrl) {
      items.push({
        id: 'gametora',
        label: 'GameTora Event Helper',
        description: 'Open with your exact 6-card deck',
        icon: 'external'
      });
    }
    return items;
  });

  const waitingDescription = $derived.by(() => {
    if (session.connectionState !== 'connected') {
      return 'Launch uma.moe Companion on this PC so it pairs automatically, or preview the layout with a sample turn.';
    }
    const desktop = session.desktopStatus;
    if (desktop?.pluginConnected) {
      return 'Game hook is live. Enter a career training screen or advance a turn to populate the cockpit.';
    }
    if (desktop?.gameRunning) {
      return `${desktop.hookLabel || 'Uma Musume is running'}. Enter a career training screen (or restart the game once if the hook was just installed).`;
    }
    if (desktop?.gameDetected) {
      return `${desktop.hookLabel || 'Game detected'}. Launch Uma Musume and enter a career to start live tracking.`;
    }
    return 'Enter a career training screen in Uma Musume to see live training metrics, rating ceiling, SP knapsack picks, scenario timeline, and event effects.';
  });

  function toggleSkillPreference(skillId: number): void {
    const nextLocked = new Set(lockedSkillIds);
    const nextAvoided = new Set(avoidedSkillIds);
    if (nextLocked.has(skillId)) {
      nextLocked.delete(skillId);
      nextAvoided.add(skillId);
    } else if (nextAvoided.has(skillId)) {
      nextAvoided.delete(skillId);
    } else {
      nextLocked.add(skillId);
    }
    lockedSkillIds = nextLocked;
    avoidedSkillIds = nextAvoided;
  }

  function resetSkillOverrides(): void {
    lockedSkillIds = new Set();
    avoidedSkillIds = new Set();
  }

  function saveRowPrefs(next: FacilityTableRowPrefs): void {
    rowPrefs = next;
    try {
      localStorage.setItem(ROWS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* Ignore storage quota errors. */
    }
  }

  function saveGainMode(next: GainDisplayMode): void {
    gainMode = next;
    try {
      localStorage.setItem(GAIN_STORAGE_KEY, next);
    } catch {
      /* Ignore storage quota errors. */
    }
  }

  function saveHideMaxed(next: boolean): void {
    hideMaxed = next;
    try {
      localStorage.setItem(HIDE_MAXED_STORAGE_KEY, String(next));
    } catch {
      /* Ignore storage quota errors. */
    }
  }

  async function handleOpenRaceSim(): Promise<void> {
    if (!career || simBusy) return;
    simBusy = true;
    actionError = '';
    actionFeedback = '';
    try {
      await openSimulatorHandoff(buildCareerSimulatorHandoff(career));
    } catch (reason: unknown) {
      actionError =
        reason instanceof Error ? reason.message : 'Could not open Race Simulator handoff.';
    } finally {
      simBusy = false;
    }
  }

  async function handleOpenOptimizer(): Promise<void> {
    if (!career || optimizerBusy) return;
    optimizerBusy = true;
    actionError = '';
    actionFeedback = '';
    const tab = window.open('', '_blank');
    try {
      const path = await buildCareerOptimizerUrl(career);
      const url = new URL(path, window.location.origin).href;
      if (tab) {
        tab.location.replace(url);
      } else {
        window.location.assign(url);
      }
    } catch (reason: unknown) {
      tab?.close();
      actionError =
        reason instanceof Error ? reason.message : 'Could not build Build Optimizer link.';
    } finally {
      optimizerBusy = false;
    }
  }

  function handleOpenHpCalc(): void {
    if (!career) return;
    actionError = '';
    actionFeedback = '';
    simulatorRunner.uma = buildCareerSimulatorUma(career);
    saveSimulatorRunner();
    const url = new URL('/simulator/hp', window.location.origin).href;
    const tab = window.open(url, '_blank');
    if (!tab) {
      window.location.assign(url);
    }
  }

  async function handleCopyBuildCode(): Promise<void> {
    if (!career || copyBusy) return;
    copyBusy = true;
    actionError = '';
    actionFeedback = '';
    try {
      const code = await encodeBuildCode(buildCareerBuildCodePayload(career));
      const copied = await copyText(code);
      actionFeedback = copied
        ? 'Build code copied. Paste it in Build Optimizer, Race Simulator, or HP Calculator.'
        : 'Could not access clipboard. Open Build Optimizer directly instead.';
    } catch (reason: unknown) {
      actionError = reason instanceof Error ? reason.message : 'Could not encode build code.';
    } finally {
      copyBusy = false;
    }
  }

  const activeUtilityTabId = $derived(stageLayout === 'tall' ? utilityTab : resolvedWideTab);

  const activeUtilityTitle = $derived.by(() => {
    if (activeUtilityTabId === 'goals') return 'Schedule';
    if (activeUtilityTabId === 'pace') return 'Run Pace';
    if (career?.scenarioTracker?.kind === 'grand_masters') return 'Knowledge';
    return career?.scenarioName ?? 'Scenario';
  });

  const utilityTabItems = $derived.by<TabItem[]>(() => {
    const items: TabItem[] = [];
    if (stageLayout === 'tall' && career?.scenarioTracker) {
      items.push({
        id: 'scenario',
        label: career.scenarioTracker.kind === 'grand_masters' ? 'Knowledge' : career.scenarioName
      });
    }
    items.push({
      id: 'goals',
      label: 'Goals',
      badge:
        career && career.scheduledRaces.length > 0
          ? String(career.scheduledRaces.length)
          : undefined
    });
    items.push({
      id: 'pace',
      label: 'Pace'
    });
    return items;
  });

  const nextFanCheckWarning = $derived.by<{ label: string; when: string; urgent: boolean } | null>(
    () => {
      if (!career || career.scenarioId === 6) return null;
      const isDirt = career.akikawaFanFest.isDirt;
      const fanChecks: Array<{ turn: number; label: string; target: number }> = [
        { turn: 51, label: "Valentine's", target: isDirt ? 40000 : 60000 },
        { turn: 72, label: 'Holiday', target: isDirt ? 80000 : 120000 }
      ];
      for (const fc of fanChecks) {
        if (career.turn <= fc.turn) {
          const deficit = Math.max(0, fc.target - career.fans);
          if (deficit <= 0) return null;
          const turnsUntil = fc.turn - career.turn;
          return {
            label: `${fc.label} -${(deficit / 1000).toFixed(1)}k`,
            when: turnsUntil === 0 ? 'now' : `in ${turnsUntil}t`,
            urgent: turnsUntil <= 4
          };
        }
      }
      return null;
    }
  );

  function handleToolSelect(id: string): void {
    if (id === 'optimizer') void handleOpenOptimizer();
    else if (id === 'sim') void handleOpenRaceSim();
    else if (id === 'hp') handleOpenHpCalc();
    else if (id === 'code') void handleCopyBuildCode();
    else if (id === 'gametora' && career?.gameToraUrl) {
      window.open(career.gameToraUrl, '_blank', 'noopener,noreferrer');
    }
  }
</script>

<div class="career-workspace">
  {#if hasLiveCareer && !startPacket && accountId}
    <div class="career-workspace__declare">
      <span>
        {declaringDraft
          ? 'Declaring a draft for the next career.'
          : 'Not in a career? Declare the draft for the formation screen.'}
      </span>
      <Button
        variant="secondary"
        size="sm"
        onclick={() => (declaringDraft = !declaringDraft)}
      >
        {declaringDraft ? 'Hide declaration' : 'Declare a draft'}
      </Button>
    </div>
  {/if}

  {#if startPacket || (!hasLiveCareer && accountId) || (declaringDraft && accountId)}
    <CareerSchedulePicker
      {accountId}
      cardId={startPacket?.card_id ?? null}
      bind:scheduleId={draftScheduleId}
      characterOptions={traineeOptions}
      scenarios={scenarioCatalog}
      onsaved={handleScheduleSaved}
    />
  {/if}

  {#if startPacket}
    <CareerPlanSurface
      {accountId}
      {draft}
      traineeName={draftTraineeName ?? `Trainee ${startPacket.card_id}`}
      supportCards={supportCardOptions}
      supportCardName={draftCardName}
      {roster}
    />
  {:else if !hasLiveCareer || declaringDraft}
    {#if accountId}
      <CareerDraftDeclaration
        {accountId}
        scheduleId={draftScheduleId}
        scheduleRevision={draftScheduleRevision}
        scenarios={scenarioCatalog}
        characterOptions={traineeOptions}
        characterName={(cardId) =>
          activeCatalog.characters.get(cardId)?.name ?? `Trainee ${cardId}`}
        supportCardName={draftCardName}
        supportCards={supportCardOptions}
        {roster}
      />
    {/if}
  {/if}

  {#if !declaringDraft}
    {#if !career || !spPlan}
      {#if activeFactorsView}
        <CareerSparkRerollCard
          factors={activeFactorsView.factors}
          traineeName={activeFactorsView.traineeName}
          traineeImage={activeFactorsView.traineeImage}
          factorsCatalog={activeFactorsView.factorsCatalog}
          skillsCatalog={activeCatalog.skills}
          g1SaddleGroups={activeCatalog.g1SaddleGroups}
          isSample={activeFactorsView.isSample}
          ondismiss={() => session.dismissLiveFactors()}
        />
      {/if}

      <EmptyState
        icon="gamepad"
        title={session.connectionState === 'connected'
          ? 'Waiting for an active career turn'
          : 'Connect the desktop companion to start live tracking'}
        description={waitingDescription}
      >
        {#snippet actions()}
          <Button
            variant="primary"
            size="sm"
            onclick={() => (previewSample = true)}
          >
            Preview Sample Turn
          </Button>
          {#if session.connectionState !== 'connected' && onOpenSetup}
            <Button
              variant="secondary"
              size="sm"
              onclick={onOpenSetup}
            >
              Open Setup
            </Button>
          {:else if session.connectionState === 'connected'}
            <Button
              variant="secondary"
              size="sm"
              onclick={() => session.requestSnapshot()}
            >
              Request Snapshot
            </Button>
          {/if}
        {/snippet}
      </EmptyState>

      <CompanionIntegrationsBar {accountId} />
    {:else}
      {#if career.isSample}
        <div class="career-sample-bar">
          <span>Sample Classic Year turn. Launch Uma Musume for live data.</span>
          <div class="career-sample-actions">
            <Button
              variant={previewSampleEvent ? 'primary' : 'secondary'}
              size="sm"
              onclick={() => (previewSampleEvent = !previewSampleEvent)}
            >
              {previewSampleEvent ? 'Hide Event' : 'Preview Event'}
            </Button>
            <Button
              variant={previewSampleSparks ? 'primary' : 'secondary'}
              size="sm"
              onclick={() => {
                previewSampleSparks = !previewSampleSparks;
                if (!previewSampleSparks) previewSampleReroll = false;
              }}
            >
              {previewSampleSparks ? 'Hide Spark Odds' : 'Spark Reroll'}
            </Button>
            {#if previewSampleSparks}
              <div class="sample-mode-swap">
                <SegmentedControl
                  label="Spark preview mode"
                  compact
                  options={sparkPreviewModeOptions}
                  value={previewSampleReroll ? 'compare' : 'single'}
                  onchange={(next) => (previewSampleReroll = next === 'compare')}
                />
              </div>
            {/if}
            <Button
              variant="secondary"
              size="sm"
              onclick={() => {
                previewSample = false;
                previewSampleEvent = false;
                previewSampleSparks = false;
                previewSampleReroll = false;
              }}
            >
              Exit Sample
            </Button>
          </div>
        </div>
      {/if}

      {#if actionError}
        <Banner
          title="Handoff failed"
          tone="warning"
          reportable={false}
        >
          {actionError}
        </Banner>
      {/if}
      {#if actionFeedback}
        <Banner
          title={actionFeedback}
          tone="success"
          reportable={false}
        />
      {/if}

      {#if activeFactorsView}
        <CareerSparkRerollCard
          factors={activeFactorsView.factors}
          traineeName={activeFactorsView.traineeName}
          traineeImage={activeFactorsView.traineeImage}
          factorsCatalog={activeFactorsView.factorsCatalog}
          skillsCatalog={activeCatalog.skills}
          g1SaddleGroups={activeCatalog.g1SaddleGroups}
          isSample={activeFactorsView.isSample}
          ondismiss={() => {
            if (activeFactorsView.isSample) {
              previewSampleSparks = false;
              previewSampleReroll = false;
            } else {
              session.dismissLiveFactors();
            }
          }}
        />
      {/if}

      {#if activeEventView}
        <CareerEventCard
          title={activeEventView.title}
          sourceLabel={activeEventView.sourceLabel}
          sourceImage={activeEventView.sourceImage}
          chainStepLabel={activeEventView.chainStepLabel}
          storyId={activeEventView.storyId}
          choiceNumbers={activeEventView.choiceNumbers}
          choiceMeta={activeEventView.choiceMeta}
          decodedChoices={activeEventView.decodedChoices}
          analyzedChoices={activeEventView.analyzedChoices}
          cardEventPassives={activeEventView.cardEventPassives}
          selectedChoice={selectedEventChoice?.choiceNumber ?? null}
          hoveredChoiceNumber={hoveredEventChoice?.choiceNumber ?? liveHoveredChoiceNumber}
          cached={activeEventView.cached}
          gameToraUrl={career.gameToraUrl}
          onhoverchoice={(choice) => (hoveredEventChoice = choice)}
          onhoverpreview={(preview) => (hoveredEventPreview = preview)}
          onselectchoice={(choice) => (selectedEventChoice = choice)}
          ondismiss={() => {
            if (activeEventView.isSampleEvent) previewSampleEvent = false;
            else session.dismissActiveEvent();
          }}
        />
      {/if}

      <div class="career-cockpit-frame">
        <CareerTurnHeader
          traineeName={career.traineeName}
          traineeSubtitle={career.traineeSubtitle}
          traineeImage={career.traineeImage}
          scenarioName={career.scenarioName}
          scenarioImage={career.scenarioImage}
          turn={career.turn}
          maxTurns={career.maxTurns}
          calendarLabel={career.calendarLabel}
          mood={career.mood}
          energy={career.energy}
          maxEnergy={career.maxEnergy}
          {projectedEnergyDelta}
          {projectedSpDelta}
          {projectedStatDeltas}
          {projectedRawStatDeltas}
          skillPoints={career.skillPoints}
          fans={career.fans}
          wins={career.wins}
          races={career.races}
          evaluationValue={career.evaluationValue}
          conditions={career.conditions}
          statBars={career.statBars}
          endingBonus={career.endingBonus}
          spPlan={effectiveSpPlan ?? spPlan}
          livePaceJudge={career.livePaceJudge}
          advisories={career.advisories}
          isSample={career.isSample}
        >
          {#snippet actions()}
            <Menu
              label="Tools"
              ariaLabel="Export and simulator tools"
              menuLabel="Career tools"
              icon="tools"
              items={toolsMenuItems}
              onselect={handleToolSelect}
            />
          {/snippet}
        </CareerTurnHeader>

        <CareerTimelineStrip
          turn={career.turn}
          maxTurns={career.maxTurns}
          milestones={career.milestones}
          turnLog={career.turnLog}
        />

        <div class="cockpit-top-row">
          <div class="cockpit-cell-left">
            <FacilityTrainingTable
              columns={career.facilities}
              bind:gainMode
              bind:rows={rowPrefs}
              {selectedFacility}
              {liveSelectedFacility}
              hoveredFacility={hoveredFacility ?? liveHoveredFacility}
              currentStats={career.stats}
              statCaps={career.statCaps}
              energy={career.energy}
              maxEnergy={career.maxEnergy}
              mood={career.mood}
              consecutiveRaces={career.consecutiveRaces}
              hasNegativeCondition={career.hasNegativeCondition}
              deckBonuses={career.deckBonuses}
              bestRaceToday={career.bestRaceToday}
              goalRaceToday={career.goalRaceToday}
              onselectfacility={handleSelectFacility}
              onhoverfacility={(idx) => (hoveredFacility = idx)}
              ongainmodechange={saveGainMode}
              onrowschange={saveRowPrefs}
              onopenraces={() => selectUtilityTab('goals')}
            />
          </div>

          {#if stageLayout === 'wide'}
            <div class="cockpit-cell-right cockpit-cell-skills">
              <div class="cockpit-skills-fill">
                <CareerSpPlannerCard
                  plan={effectiveSpPlan ?? spPlan}
                  learnedSkills={career.learnedSkills}
                  partnerHintPools={career.partnerHintPools}
                  eventSkillPool={career.eventSkillPool}
                  activeFacility={previewFacility}
                  {activePartnerSlot}
                  pinnedPartnerSlot={selectedPartnerSlot}
                  hasFastLearner={career.hasFastLearner}
                  strategy={spStrategy}
                  sortBy={spSort}
                  onstrategychange={(next) => (spStrategy = next)}
                  onsortchange={(next) => (spSort = next)}
                  ontoggleskill={toggleSkillPreference}
                  onresetoverrides={resetSkillOverrides}
                  onclearpartner={() => (selectedPartnerSlot = null)}
                  hasOverrides={lockedSkillIds.size > 0 || avoidedSkillIds.size > 0}
                  highlightedSkillIds={eventHighlightedSkillIds}
                />
              </div>
            </div>
          {/if}
        </div>

        <div
          class="cockpit-bottom-row"
          class:has-scenario-col={stageLayout === 'wide' && Boolean(career.scenarioTracker)}
        >
          <div class="cockpit-cell-left">
            <CareerDeckBar
              partners={career.deckPartners}
              highlightedFacility={previewFacility}
              {selectedPartnerSlot}
              {hoveredPartnerSlot}
              {eventBondPreview}
              deckBonuses={career.deckBonuses}
              akikawaFanFest={career.akikawaFanFest}
              bind:hideMaxed
              onhidemaxedchange={saveHideMaxed}
              onhoverpartner={(slot) => (hoveredPartnerSlot = slot)}
              onselectpartner={handleSelectPartner}
            />

            {#if stageLayout === 'tall'}
              <div class="cockpit-pane-divider">
                <section
                  class="utility-panel"
                  aria-label="Scenario knowledge, goals, and run pace"
                >
                  <header class="utility-head">
                    <div class="utility-tabs-bar">
                      <Tabs
                        items={utilityTabItems}
                        value={activeUtilityTabId}
                        variant="pills"
                        compact
                        label="Career detail panels"
                        onchange={(next) => selectUtilityTab(next as SecondaryUtilityTab)}
                      />
                    </div>
                  </header>

                  <div class="utility-body">
                    {#if activeUtilityTabId === 'scenario' && career.scenarioTracker}
                      <ScenarioTrackerPanel
                        tracker={career.scenarioTracker}
                        scenarioImage={career.scenarioImage}
                      />
                    {:else if activeUtilityTabId === 'goals'}
                      <ScheduleCountdown
                        races={career.scheduledRaces}
                        currentFans={career.fans}
                        deckBonuses={career.deckBonuses}
                        todayRaces={career.todayRaces}
                        consecutiveRaces={career.consecutiveRaces}
                      />
                    {:else}
                      {@render paceIntelContent()}
                    {/if}
                  </div>
                </section>
              </div>
            {/if}
          </div>

          {#if stageLayout === 'wide' && career.scenarioTracker}
            <div class="cockpit-cell-mid">
              <ScenarioTrackerPanel
                tracker={career.scenarioTracker}
                scenarioImage={career.scenarioImage}
              />
            </div>
          {/if}

          <div
            class="cockpit-cell-right"
            class:cockpit-cell-skills={stageLayout === 'tall'}
          >
            {#if stageLayout === 'tall'}
              <div class="cockpit-skills-fill">
                <CareerSpPlannerCard
                  plan={effectiveSpPlan ?? spPlan}
                  learnedSkills={career.learnedSkills}
                  partnerHintPools={career.partnerHintPools}
                  eventSkillPool={career.eventSkillPool}
                  activeFacility={previewFacility}
                  {activePartnerSlot}
                  pinnedPartnerSlot={selectedPartnerSlot}
                  hasFastLearner={career.hasFastLearner}
                  strategy={spStrategy}
                  sortBy={spSort}
                  onstrategychange={(next) => (spStrategy = next)}
                  onsortchange={(next) => (spSort = next)}
                  ontoggleskill={toggleSkillPreference}
                  onresetoverrides={resetSkillOverrides}
                  onclearpartner={() => (selectedPartnerSlot = null)}
                  hasOverrides={lockedSkillIds.size > 0 || avoidedSkillIds.size > 0}
                  highlightedSkillIds={eventHighlightedSkillIds}
                />
              </div>
            {:else}
              <section
                class="utility-panel"
                aria-label="Goals, schedule, and run pace"
              >
                <header class="utility-head">
                  <h3>{activeUtilityTitle}</h3>
                  <div class="utility-tabs-bar">
                    <Tabs
                      items={utilityTabItems}
                      value={activeUtilityTabId}
                      variant="pills"
                      compact
                      label="Career detail panels"
                      onchange={(next) => selectUtilityTab(next as SecondaryUtilityTab)}
                    />
                  </div>
                </header>

                <div class="utility-body">
                  {#if activeUtilityTabId === 'goals'}
                    <ScheduleCountdown
                      races={career.scheduledRaces}
                      currentFans={career.fans}
                      deckBonuses={career.deckBonuses}
                      todayRaces={career.todayRaces}
                      consecutiveRaces={career.consecutiveRaces}
                    />
                  {:else}
                    {@render paceIntelContent()}
                  {/if}
                </div>
              </section>
            {/if}
          </div>
        </div>

        {#snippet paceIntelContent()}
          <div
            class="career-intel-body"
            aria-label="Run pace, live percentile judge, and aptitudes"
          >
            {#if career.livePaceJudge}
              <div class="intel-pace-banner">
                <strong>
                  P{career.livePaceJudge.parsePct}
                  {career.livePaceJudge.verdict}
                </strong>
                <span>
                  Better than {career.livePaceJudge.parsePct}% at T{career.turn} ({career
                    .livePaceJudge.deltaVsMedian >= 0
                    ? `+${career.livePaceJudge.deltaVsMedian}`
                    : career.livePaceJudge.deltaVsMedian} vs median)
                </span>
              </div>
            {/if}

            <div class="pace-strip">
              <div class="pace-kpi">
                <span>Total Stats</span>
                <strong>{career.pace.totalStats.toLocaleString('en-US')}</strong>
                <small>
                  {career.pace.statsPerTurn}/t
                  {#if career.turnDelta && career.turnDelta.totalStats !== 0}
                    ({career.turnDelta.totalStats > 0 ? '+' : ''}{career.turnDelta.totalStats})
                  {/if}
                </small>
              </div>
              <div class="pace-kpi">
                <span>Projected</span>
                <strong>{career.pace.projectedFinalStats.toLocaleString('en-US')}</strong>
                <small>at T{career.maxTurns}</small>
              </div>
              <div class="pace-kpi">
                <span>SP Pace</span>
                <strong>{career.pace.spPerTurn}/t</strong>
                <small>{career.skillPoints} banked</small>
              </div>
              <div class="pace-kpi">
                <span>
                  {career.pace.benchmarkBestScore !== null ? 'Best Score' : 'Top EV'}
                </span>
                <strong>
                  {#if career.pace.benchmarkBestScore !== null}
                    {career.pace.benchmarkBestScore.toLocaleString('en-US')}
                  {:else if career.pace.recommendedFacility}
                    {career.pace.recommendedFacility.shortLabel} ({Math.round(
                      career.pace.recommendedFacility.evScore
                    )})
                  {:else}
                    -
                  {/if}
                </strong>
                <small>
                  {#if career.pace.benchmarkAvgScore !== null}
                    Avg {career.pace.benchmarkAvgScore.toLocaleString('en-US')}
                  {:else}
                    This turn
                  {/if}
                </small>
              </div>
            </div>

            <div
              class="spark-readiness-row"
              aria-label="Live parent spark readiness"
            >
              <div class="spark-readiness-head">
                <span class="spark-readiness-title">Spark Odds</span>
                <span class="spark-readiness-metrics">
                  <strong title="Exact probability of rolling any 3★ Blue spark at current stats">
                    3★ Blue {career.sparkReadiness.any3StarBluePct.toFixed(1)}%
                  </strong>
                  <span
                    title={`Eligible A/S Pink aptitudes: ${career.sparkReadiness.eligiblePinkKeys.join(', ')}`}
                  >
                    Pink 1/{career.sparkReadiness.eligiblePinkKeys.length} ({career.sparkReadiness
                      .pinkPerAptPct}%)
                  </span>
                  <span
                    title={`Expected white sparks from ${career.sparkReadiness.whiteCandidateCount} learned skills, G1 wins & scenario`}
                  >
                    Avg {career.sparkReadiness.expectedWhites}W
                  </span>
                </span>
              </div>
              <div class="spark-stat-tiers">
                {#each career.sparkReadiness.perStatTiers as st (st.statIndex)}
                  {@const statKey = CAREER_STAT_KEYS[st.statIndex]}
                  <span
                    class={`spark-tier-pill spark-tier--${st.tier}`}
                    title={st.nextThreshold
                      ? `${st.shortLabel} ${st.value}: ${st.threeStarChancePct}% 3★ tier (need +${st.deficit} for ${st.nextThreshold})`
                      : `${st.shortLabel} ${st.value}: Max 10% 3★ Blue tier (1100+)`}
                  >
                    {#if statKey}
                      <img
                        src={statIcon(statKey)}
                        alt=""
                        width="11"
                        height="11"
                        decoding="async"
                      />
                    {/if}
                    <strong>
                      {st.tier === 'high' ? '1100+' : st.tier === 'mid' ? '600+' : '<600'}
                    </strong>
                  </span>
                {/each}
                {#if career.sparkReadiness.closestNudge}
                  {@const n = career.sparkReadiness.closestNudge}
                  <span
                    class="spark-nudge-pill"
                    title={`Reaching ${n.target} ${n.shortLabel} raises overall 3★ Blue spark odds by +${n.gainPct}%`}
                  >
                    +{n.deficit}
                    {n.shortLabel} → {n.target}
                  </span>
                {/if}
              </div>
            </div>

            {#if career.aptitudes.length > 0}
              <AptitudeGrid
                items={career.aptitudes}
                layout="rows"
                compact
              />
            {/if}
          </div>
        {/snippet}

        <footer
          class="career-footer-strip"
          aria-label="Run counters, facility levels, and inspiration countdown"
        >
          <div class="footer-counters">
            <span>
              <strong>{career.runCounters.rests}</strong>
              Rest
            </span>
            <span>
              <strong>{career.runCounters.recreations}</strong>
              Rec
            </span>
            <span>
              <strong>{career.runCounters.races}</strong>
              Races
            </span>
            {#if career.runCounters.failed > 0}
              <span class="is-danger">
                <strong>{career.runCounters.failed}</strong>
                Failed
              </span>
            {/if}
            {#if career.runCounters.atRisk > 0}
              <span class="is-warn">
                <strong>{career.runCounters.atRisk}</strong>
                At risk
              </span>
            {/if}
            <span>
              <strong>{career.runCounters.rainbows}</strong>
              Rainbows
            </span>
            <span class:is-warn={career.runCounters.turnsSinceRainbow >= 4}>
              <strong>{`${career.runCounters.turnsSinceRainbow}t`}</strong>
              dry
            </span>
          </div>

          <div class="footer-levels">
            <span class="footer-tag">Next Lv</span>
            <div class="footer-lv-items">
              {#each career.facilities.slice(0, 5) as fac (fac.id)}
                <span
                  class="footer-lv-chip"
                  title={fac.trainingsToNextLevel === 0
                    ? `${fac.label} Lv.${fac.level ?? '-'} (Max)`
                    : fac.trainingsToNextLevel !== null && fac.trainingsToNextLevel !== undefined
                      ? `${fac.label} Lv.${fac.level ?? '-'}: ${fac.trainingsToNextLevel} ${fac.trainingsToNextLevel === 1 ? 'click' : 'clicks'} to next level`
                      : `${fac.label} Lv.${fac.level ?? '-'}`}
                >
                  {#if fac.icon}
                    <img
                      src={statIcon(fac.icon)}
                      alt=""
                      width="12"
                      height="12"
                      decoding="async"
                    />
                  {/if}
                  <strong>Lv.{fac.level ?? '-'}</strong>
                  {#if fac.trainingsToNextLevel === 0}
                    <span class="footer-lv-rem">max</span>
                  {:else if fac.trainingsToNextLevel !== null && fac.trainingsToNextLevel !== undefined}
                    <span class="footer-lv-rem">
                      {fac.trainingsToNextLevelExact
                        ? fac.trainingsToNextLevel
                        : `~${fac.trainingsToNextLevel}`}
                    </span>
                  {/if}
                </span>
              {/each}
            </div>
          </div>

          <div class="footer-right">
            {#if nextFanCheckWarning}
              <span
                class="footer-fan-warn"
                class:is-urgent={nextFanCheckWarning.urgent}
              >
                <span>{nextFanCheckWarning.label}</span>
                <strong>{nextFanCheckWarning.when}</strong>
              </span>
            {/if}
            {#if career.nextInspirationTurnsUntil !== null}
              <span class="footer-insp">
                Inspiration
                <strong>
                  {career.nextInspirationTurnsUntil <= 0
                    ? 'now'
                    : `in ${career.nextInspirationTurnsUntil}t`}
                </strong>
              </span>
            {/if}
          </div>
        </footer>
      </div>
    {/if}
  {/if}
</div>

<style>
  @import './career-helper.css';
</style>
