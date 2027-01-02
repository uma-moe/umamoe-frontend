<script lang="ts">
  import { skillTier } from '@/lib/game-data/skills/skill-priorities';
  import { onDestroy, onMount, untrack, type ComponentProps } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import CareerDeckBar from '@/components/game/CareerDeckBar.svelte';
  import CareerEndSkillBuyView from '@/components/game/CareerEndSkillBuyView.svelte';
  import CareerEventCard from '@/components/game/CareerEventCard.svelte';
  import CareerInspirationCard from '@/components/game/CareerInspirationCard.svelte';
  import CareerPreRaceCard from '@/components/game/CareerPreRaceCard.svelte';
  import CareerSparkRerollCard from '@/components/game/CareerSparkRerollCard.svelte';
  import CareerSpPlannerCard from '@/components/game/CareerSpPlannerCard.svelte';
  import CareerLearnedSkills from '@/components/game/CareerLearnedSkills.svelte';
  import CareerStatCell from '@/components/game/CareerStatCell.svelte';
  import CareerTimelineStrip from '@/components/game/CareerTimelineStrip.svelte';
  import CareerTurnHeader from '@/components/game/CareerTurnHeader.svelte';
  import LoopPresetPicker from '@/components/game/LoopPresetPicker.svelte';
  import FacilityTrainingTable from '@/components/game/FacilityTrainingTable.svelte';
  import TrainingLayout from './display/TrainingLayout.svelte';
  import WidgetPanel from './widgets/WidgetPanel.svelte';
  import { buildWidgetData } from './widgets/widget-data';
  import type { HudWidget } from './widgets/widget';
  import type { TrainingGrid } from './display/training-grid';
  import {
    HUD_PARTS,
    OFFERS,
    SUPPORT_CARDS,
    cardSlot,
    isHudPart,
    offerStat,
    partDefinition,
    type HudPart
  } from './display/hud-parts';
  import { measureTrainingGrid } from './display/measure-grid';
  import {
    isSection,
    usesCompactTrainingLayout,
    type TrainingBlock,
    type BuiltInBlock
  } from './display/training-layout';
  import {
    isPartEnabled,
    isPartOut,
    layoutNames,
    panelDisplay,
    setBlockVisible,
    DEFAULT_SKILL_IMAGES,
    switchLayout,
    type HeaderVital,
    type TrainingDisplay
  } from './display/training-display';
  import { lookStyle } from './display/hud-look';
  import type { LayoutEditSource } from './display/editor-tabs';
  import ScenarioTrackerPanel from '@/components/game/ScenarioTrackerPanel.svelte';
  import ScheduleCountdown from '@/components/game/ScheduleCountdown.svelte';
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';
  import Tabs, { type TabItem } from '@/components/navigation/Tabs.svelte';
  import { copyText } from '@/lib/clipboard';
  import { CAREER_STAT_KEYS, type CareerStatKey } from '@/components/game/career-types';
  import { statIcon, supportCardHalf, umaPortrait } from '@/lib/game-assets/art-links';
  import {
    loadPotentialSkills,
    type PotentialSkills
  } from '@/lib/game-data/cards/potential-skills';
  import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
  import { factorOptions, loadFactors } from '@/lib/game-data/factors/factors';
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
  import { inspectLiveCareerPresence } from '../companion-career-session';
  import {
    extractPacketWinSaddleIds,
    type LiveCareerEventPayload,
    type LiveSkillPayload
  } from '../companion-live-state';
  import { companionRepository, type AnalyticsRollupEntry } from '../companion-repository';
  import type { CompanionStageLayout } from '../companion-scale';
  import CompanionIntegrationsBar from '../CompanionIntegrationsBar.svelte';
  import PreCareerPrepPanel from './PreCareerPrepPanel.svelte';
  import { fetchPaceScenarios, type PaceScenario } from '@/pages/training/turn-pace';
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
    chainStepFromStory,
    eventNames,
    fillGaps,
    withSampleCatalogFallbacks,
    type CareerGameCatalog
  } from './career-helper';
  import {
    solveSpKnapsack,
    statRatingScore,
    type SpPlannerSort,
    type SpPlannerStrategy
  } from './career-planner';
  import {
    buildRacePreviewSimulatorHandoff,
    buildSampleCareerRacePreview,
    buildSamplePreRaceAnalysis,
    careerRacePreviewFingerprint,
    parseGoalRankTarget,
    resolveCourseIdForPreview,
    runPreRaceAnalysis,
    type PreRaceAnalysisResult
  } from './career-race-odds';
  import { preRaceSimulator } from './pre-race-simulator';
  import {
    loadCareerExplorerPoints,
    resolveCareerExplorerSelection
  } from './career-skill-explorer';
  import type { SkillPoint } from '@/pages/tools/skill-explorer/skill-explorer-data';
  import {
    analyzeEventChoicesForCareer,
    buildPreviewSpPlan,
    SAMPLE_LIVE_EVENT,
    SAMPLE_LIVE_EVENT_EFFECTS,
    type AnalyzedEventChoice,
    type EventChoiceHoverPreview
  } from './career-events';
  import {
    DEMO_FINISH_CAREER_PACKET,
    DEMO_FINISH_CAREER_TURN,
    DEMO_FINISH_LINEAGE_COUNTS,
    DEMO_FINISH_SKILL_CATALOG,
    DEMO_SPARK_FACTORS_BASE,
    DEMO_SPARK_FACTORS_CATALOG,
    DEMO_SPARK_FACTORS_REROLL1,
    DEMO_SPARK_FACTORS_REROLL2
  } from './career-end-demos';
  import { extractParentLineageCountsFromPacket } from './career-end-planner';
  import {
    applySparkLoopPreset,
    computeLiveSparkReadiness,
    defaultStoredSparkTargets,
    evaluateInspirationRoll,
    loadStoredSparkTargets,
    loopSkillWhiteTargetKey,
    PINK_APTITUDE_LABELS,
    saveStoredSparkTargets,
    SPARK_TARGETS_STORAGE_KEY,
    SPARK_TARGETS_UPDATED_EVENT,
    storedSparkTargetsToRerollTargets,
    type LiveSparkReadiness,
    type PinkAptitudeKey,
    type SparkLoopRole,
    type SparkPriorityMode,
    type StoredSparkTargets
  } from './career-sparks';
  import {
    ACTIVE_SPARK_PRESET_STORAGE_KEY,
    ACTIVE_SPARK_PRESET_UPDATED_EVENT,
    buildPresetMidCareerChecklist,
    createDummySparkPresetProvider,
    createPresetSkillLookup,
    GENERAL_SPARK_PRESET,
    SPARK_PRESETS_STORAGE_KEY,
    USER_SPARK_PRESETS_UPDATED_EVENT,
    mergeSparkPresets,
    type LoopPresetSkillBucket,
    type SparkSkillPreset
  } from './spark-presets';
  import { createCareerTarget } from './career-target';
  import {
    decodeChoiceRewardOptions,
    loadLocalAssetIndex,
    loadLocalEventEffectsCache,
    loadLocalMasterCatalog,
    remoteFactorsToMasterCatalog,
    type LocalAssetIndex,
    type LocalMasterCatalogData
  } from './local-master';
  import {
    activeCareerKey,
    ACTIVE_CAREER_SETUP_UPDATED_EVENT,
    loadActiveCareerSetup,
    mergePlannedScheduleRaces,
    saveActiveCareerSetup,
    summarizeActiveSetupTargets,
    type ActiveCareerSetupSnapshot,
    type SetupStepId,
    type SetupUmaRecord
  } from './setup/setup-library';
  import { isSummerTurn } from './career-gm';
  import { describeTurnAction } from './turn-action/turn-action';
  import {
    INITIAL_CAREER_FINAL_BUY_STATE,
    isCareerFinalBuyOpen,
    selectCareerFinalBuyView,
    transitionCareerFinalBuy,
    type CareerFinalBuyConditions,
    type CareerFinalBuyEvent,
    type CareerFinalBuyState
  } from './career-final-buy';
  import { CAREER_END_VIEW, selectCareerView, type CareerEndView } from './career-view';
  import {
    INITIAL_CAREER_INSPIRATION_STATE,
    INSPIRATION_TURNS,
    selectInspirationPromptView,
    transitionCareerInspiration,
    type CareerInspirationEvent,
    type CareerInspirationState
  } from './career-inspiration';
  import {
    INITIAL_CAREER_RACE_PREVIEW_STATE,
    selectCareerRacePreviewView,
    transitionCareerRacePreview,
    type CareerRacePreviewEvent,
    type CareerRacePreviewState
  } from './career-race-preview';
  import {
    applyPreRaceAnalysisEvent,
    classifyCareerRacePreview,
    createPreRaceAnalysisJob,
    INITIAL_PRE_RACE_ANALYSIS_STATE,
    reconcilePreRaceAnalysis,
    selectActivePreRaceAnalysisJobKey,
    selectPreRaceAnalysisError,
    selectPreRaceAnalysisLoading,
    selectPreRaceAnalysisResult,
    type CareerRacePreviewKind,
    type PreRaceAnalysisJob,
    type PreRaceAnalysisRuntimeEvent,
    type PreRaceAnalysisState,
    type PreRaceAnalysisTarget
  } from './pre-race-simulation';
  import {
    careerDemoTargetFromSampleParam,
    INITIAL_CAREER_DEMO_STATE,
    selectCareerDemoPage,
    selectCareerDemoSparkStage,
    transitionCareerDemo,
    type CareerDemoEvent,
    type DemoLaunchTarget,
    type CareerDemoState
  } from './career-demo';
  import CareerDemoBar from './panel/CareerDemoBar.svelte';
  import CareerPaceIntel from './panel/CareerPaceIntel.svelte';
  import CareerSparkTargets from './panel/CareerSparkTargets.svelte';
  import CareerSparkReadiness from './panel/CareerSparkReadiness.svelte';
  import CareerTurnFooter from './panel/CareerTurnFooter.svelte';
  import CareerActiveSetupStrip from './panel/CareerActiveSetupStrip.svelte';
  import { openTab, openWithoutTab } from '@/services/umapyon/umapyon-bridge';
  import { isUmapyonWebview } from '@/services/umapyon/umapyon-webview';

  interface Props {
    session: CompanionBridgeSession;
    display: TrainingDisplay;
    editingLayout: boolean;
    previewingLayout: boolean;
    onEditLayout: (source: LayoutEditSource) => void;
    onChangeLayout: (next: TrainingDisplay) => void;
    onSelectBlock: (block: TrainingBlock | undefined) => void;
    onEscapeLayout: () => void;
    selectedBlock?: TrainingBlock;
    /** Opens the editor as soon as a career is on screen. */
    editRequested?: boolean;
    accountId: string;
    stageLayout?: CompanionStageLayout;
    onOpenSetup?: () => void;
    onOpenCareerSetup?: (step?: SetupStepId, draft?: SetupUmaRecord) => void;
    onCockpitActiveChange?: (active: boolean) => void;
    onCareerEndViewChange?: (view: CareerEndView) => void;
  }

  let {
    session,
    display,
    editingLayout,
    previewingLayout = $bindable(),
    onEditLayout,
    onChangeLayout,
    onSelectBlock,
    onEscapeLayout,
    selectedBlock,
    editRequested = false,
    accountId,
    stageLayout = 'wide',
    onOpenSetup,
    onOpenCareerSetup,
    onCockpitActiveChange,
    onCareerEndViewChange
  }: Props = $props();

  let localCatalog = $state.raw<LocalMasterCatalogData | null>(null);
  let localAssets = $state.raw<LocalAssetIndex>({ chara: new Set(), venus: new Set() });
  let remoteCharacters = $state.raw<ReadonlyMap<number, CharacterData>>(new Map());
  let remoteSupportCards = $state.raw<ReadonlyMap<number, SupportCardData>>(new Map());
  let remoteSkills = $state.raw<ReadonlyMap<number, SkillData>>(new Map());
  let remoteRacePrograms = $state.raw<ReadonlyMap<number, RaceProgramEntry>>(new Map());
  let remoteG1SaddleGroups = $state.raw<ReadonlyMap<number, number>>(new Map());
  const remoteFactors = $derived(remoteFactorsToMasterCatalog(factorOptions()));
  let remoteLoaded = $state(false);
  let potentialSkills = $state.raw<PotentialSkills>();
  let benchmarks = $state.raw<AnalyticsRollupEntry[]>([]);
  let paceStatus = $state<'loading' | 'ready' | 'error'>('loading');
  let scenarioBenchmarks = $state.raw<ReadonlyMap<number, PaceScenario>>(new Map());

  type SecondaryUtilityTab = 'goals' | 'scenario' | 'pace';
  let utilityTab = $state<SecondaryUtilityTab>('goals');
  let userPickedUtilityTab = $state(false);
  let skillsPanelMode = $state<'hints' | 'buy' | 'sparks'>('hints');

  const sparkPresetProvider = createDummySparkPresetProvider();
  const builtInLoopPresets = sparkPresetProvider.getBuiltInPresets();
  let userLoopPresets = $state.raw<SparkSkillPreset[]>(sparkPresetProvider.loadUserPresets());
  let activeLoopPresetId = $state<string>(sparkPresetProvider.loadActivePresetId());
  let midSparksBucket = $state<'core' | 'flex'>('core');
  let storedSparkTargets = $state<StoredSparkTargets>(loadStoredSparkTargets());
  let sparkTargetsPopoverOpen = $state(false);
  let selfUpdatingSparkTargets = false;
  let activeCareerSetup = $derived<ActiveCareerSetupSnapshot | null>(
    loadActiveCareerSetup(accountId)
  );

  let demoState = $state.raw<CareerDemoState>(INITIAL_CAREER_DEMO_STATE);
  const demoActive = $derived(demoState.kind !== 'off');
  const demoPage = $derived(selectCareerDemoPage(demoState));
  const demoRerollStage = $derived(selectCareerDemoSparkStage(demoState));
  const demoShowEvent = $derived(
    demoState.kind === 'active' && demoState.page === 'turn' && demoState.showEvent
  );
  const demoShowPreRace = $derived(
    demoState.kind === 'active' && demoState.page === 'turn' && demoState.showPreRace
  );
  const sampleRacePreview = buildSampleCareerRacePreview();
  let racePreview = $state.raw<CareerRacePreviewState>(INITIAL_CAREER_RACE_PREVIEW_STATE);
  let lastRacePreviewIdentity = $state<string | null>(null);
  let lastRacePreviewPlayerStyle = $state<number | null>(null);
  let preRaceStyleOverride = $state<number | null>(null);
  let preRaceTargetRankOverride = $state<number | null>(null);
  let preRaceForceSkillScan = $state(false);
  let preRaceSimulation = $state.raw<PreRaceAnalysisState>(INITIAL_PRE_RACE_ANALYSIS_STATE);
  let preRaceSimBusy = $state(false);
  const preRaceCache = new Map<string, PreRaceAnalysisResult>();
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
  /** The panels' own share of the display. Parts that stand alone are left out of it. */
  const docked = $derived(panelDisplay(display, stageLayout));
  const partsOut = $derived(HUD_PARTS.filter((part) => isPartOut(display, part, stageLayout)));
  const visibleStats = $derived(
    CAREER_STAT_KEYS.filter((key) => docked.header.stats && docked.stats[key])
  );
  const panels = $derived(display.panels);
  let spStrategy = $state<SpPlannerStrategy>('rating');
  let spSort = $state<SpPlannerSort>('efficiency');
  let userPickedSpSort = $state(false);
  let explorerPointsBySkillId = $state.raw<ReadonlyMap<number, SkillPoint> | null>(null);
  let lockedSkillIds = $state.raw<Set<number>>(new Set());
  let avoidedSkillIds = $state.raw<Set<number>>(new Set());
  let inspiration = $state.raw<CareerInspirationState>(INITIAL_CAREER_INSPIRATION_STATE);
  let finalBuy = $state.raw<CareerFinalBuyState>(INITIAL_CAREER_FINAL_BUY_STATE);
  let preShopSkillIds = $state.raw<Set<number> | null>(null);
  let lastRunKey = $state('');

  function applyInspiration(event: CareerInspirationEvent): void {
    const current = inspiration;
    const next = transitionCareerInspiration(current, event);
    if (next !== current) inspiration = next;
  }

  function applyRacePreview(event: CareerRacePreviewEvent): void {
    const current = racePreview;
    const next = transitionCareerRacePreview(current, event);
    if (next !== current) racePreview = next;
  }

  function applyFinalBuy(event: CareerFinalBuyEvent): void {
    const current = finalBuy;
    const next = transitionCareerFinalBuy(current, event);
    if (next !== current) finalBuy = next;
  }

  function applyDemo(event: CareerDemoEvent): void {
    const current = demoState;
    const next = transitionCareerDemo(current, event);
    if (next !== current) demoState = next;
  }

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
      loadG1SaddleGroups(),
      loadPotentialSkills(),
      loadFactors()
    ]).then(([charRes, suppRes, skillRes, raceRes, g1Res, potentialRes]) => {
      if (charRes.status === 'fulfilled') remoteCharacters = charRes.value;
      if (suppRes.status === 'fulfilled') {
        remoteSupportCards = new Map(suppRes.value.map((card) => [Number(card.id), card]));
      }
      if (skillRes.status === 'fulfilled') remoteSkills = skillRes.value;
      if (raceRes.status === 'fulfilled') remoteRacePrograms = raceRes.value;
      if (g1Res.status === 'fulfilled') remoteG1SaddleGroups = g1Res.value;
      if (potentialRes.status === 'fulfilled') potentialSkills = potentialRes.value;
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

  $effect(() => {
    const liveFactors = session.liveFactors;
    if (!liveFactors || localCatalog?.factors.size) return;

    loadRemoteCatalogFallback();
    if (untrack(() => factorOptions().length === 0)) {
      void loadFactors();
    }

    const connected = session.connectionState === 'connected';
    const origin = session.companionHttpOrigin;
    const region = session.livePacket?.region ?? session.liveTurn?.region ?? 'global';
    if (!connected || !origin) return;

    let cancelled = false;
    void loadLocalMasterCatalog(origin, region).then((loaded) => {
      if (!cancelled && loaded) {
        localCatalog = loaded;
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
      const sampleParam = new URLSearchParams(window.location.search).get('sample');
      const target = careerDemoTargetFromSampleParam(sampleParam);
      if (!hasLiveCareer && target) {
        applyDemo({ type: 'launch', target });
      }
    }
    const timer = setTimeout(() => {
      loadRemoteCatalogFallback();
    }, 600);
    const controller = new AbortController();
    void fetchPaceScenarios(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        scenarioBenchmarks = data;
        paceStatus = 'ready';
      })
      .catch(() => {
        if (!controller.signal.aborted) paceStatus = 'error';
      });
    const handleStorageSync = (event: StorageEvent): void => {
      if (event.key === SPARK_TARGETS_STORAGE_KEY || event.key === null) {
        storedSparkTargets = loadStoredSparkTargets();
      }
      if (event.key === ACTIVE_SPARK_PRESET_STORAGE_KEY || event.key === null) {
        activeLoopPresetId = sparkPresetProvider.loadActivePresetId();
      }
      if (event.key === SPARK_PRESETS_STORAGE_KEY || event.key === null) {
        userLoopPresets = sparkPresetProvider.loadUserPresets();
      }
      if (event.key === activeCareerKey(accountId) || event.key === null) {
        activeCareerSetup = loadActiveCareerSetup(accountId);
      }
    };
    const handleCustomTargetsSync = (): void => {
      if (!selfUpdatingSparkTargets) {
        storedSparkTargets = loadStoredSparkTargets();
      }
    };
    const handleActiveLoopPresetSync = (): void => {
      const next = sparkPresetProvider.loadActivePresetId();
      if (next !== activeLoopPresetId) {
        activeLoopPresetId = next;
      }
    };
    const handleUserLoopPresetsSync = (): void => {
      userLoopPresets = sparkPresetProvider.loadUserPresets();
    };
    const handleActiveCareerSetupSync = (): void => {
      activeCareerSetup = loadActiveCareerSetup(accountId);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', handleStorageSync);
      window.addEventListener(SPARK_TARGETS_UPDATED_EVENT, handleCustomTargetsSync);
      window.addEventListener(ACTIVE_SPARK_PRESET_UPDATED_EVENT, handleActiveLoopPresetSync);
      window.addEventListener(USER_SPARK_PRESETS_UPDATED_EVENT, handleUserLoopPresetsSync);
      window.addEventListener(ACTIVE_CAREER_SETUP_UPDATED_EVENT, handleActiveCareerSetupSync);
    }
    return () => {
      controller.abort();
      clearTimeout(timer);
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', handleStorageSync);
        window.removeEventListener(SPARK_TARGETS_UPDATED_EVENT, handleCustomTargetsSync);
        window.removeEventListener(ACTIVE_SPARK_PRESET_UPDATED_EVENT, handleActiveLoopPresetSync);
        window.removeEventListener(USER_SPARK_PRESETS_UPDATED_EVENT, handleUserLoopPresetsSync);
        window.removeEventListener(ACTIVE_CAREER_SETUP_UPDATED_EVENT, handleActiveCareerSetupSync);
      }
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

  const characters = $derived(fillGaps(localCatalog?.characters, remoteCharacters));
  const supportCards = $derived(fillGaps(localCatalog?.supportCards, remoteSupportCards));
  const skills = $derived(fillGaps(localCatalog?.skills, remoteSkills));

  const activeCatalog = $derived<CareerGameCatalog>({
    characters,
    supportCards,
    supportCardCharaIds: localCatalog?.supportCardCharaIds,
    supportCardEffects: localCatalog?.supportCardEffects,
    supportCardLevels: localCatalog?.supportCardLevels,
    supportCardHintSkills: localCatalog?.supportCardHintSkills,
    eventEffectsCache: session.eventEffectsCache,
    skills,
    skillsByGroup: localCatalog?.skillsByGroup,
    potentialSkills,
    racePrograms: localCatalog?.racePrograms.size ? localCatalog.racePrograms : remoteRacePrograms,
    g1SaddleGroups: localCatalog?.g1SaddleGroups.size
      ? localCatalog.g1SaddleGroups
      : remoteG1SaddleGroups,
    factors: localCatalog?.factors.size ? localCatalog.factors : remoteFactors,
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

  const liveCareerPresence = $derived(inspectLiveCareerPresence(session));
  const hasLiveCareer = $derived(liveCareerPresence.hasModel);

  $effect(() => {
    if (hasLiveCareer && demoState.kind !== 'off') {
      applyDemo({ type: 'live-career' });
    }
  });

  const isSampleFinishDemo = $derived(
    !hasLiveCareer && demoState.kind === 'active' && demoState.page === 'finish'
  );
  const isSampleSparksDemo = $derived(
    !hasLiveCareer && demoState.kind === 'active' && demoState.page === 'sparks'
  );

  const activeScenarioId = $derived(
    hasLiveCareer
      ? (session.livePacket?.scenario_id ??
          session.liveTurn?.scenario_id ??
          session.liveSkillShopOverlay?.scenario_id ??
          1)
      : isSampleFinishDemo
        ? DEMO_FINISH_CAREER_TURN.scenario_id
        : SAMPLE_CAREER_TURN.scenario_id
  );

  const finishDemoCatalog = $derived.by<CareerGameCatalog>(() => {
    if (!isSampleFinishDemo) return activeCatalog;
    const mergedSkills = new Map(activeCatalog.skills);
    for (const [id, data] of DEMO_FINISH_SKILL_CATALOG) {
      mergedSkills.set(id, data);
    }
    const mergedCharacters = new Map(activeCatalog.characters);
    if (!mergedCharacters.has(100601)) {
      mergedCharacters.set(100601, {
        id: '100601',
        name: 'Oguri Cap',
        image: umaPortrait(100601)
      });
    }
    return {
      ...activeCatalog,
      characters: mergedCharacters,
      skills: mergedSkills
    };
  });

  const career = $derived(
    buildLiveCareerViewModel({
      turn: hasLiveCareer
        ? session.liveTurn
        : demoActive
          ? isSampleFinishDemo
            ? DEMO_FINISH_CAREER_TURN
            : SAMPLE_CAREER_TURN
          : null,
      packet: hasLiveCareer
        ? session.livePacket
        : demoActive
          ? isSampleFinishDemo
            ? DEMO_FINISH_CAREER_PACKET
            : SAMPLE_CAREER_PACKET
          : null,
      catalog: finishDemoCatalog,
      benchmarks,
      scenarioBenchmark: scenarioBenchmarks.get(activeScenarioId) ?? null,
      turnHistory: hasLiveCareer ? session.liveTurnHistory : [],
      skillShopOverlay: hasLiveCareer ? session.liveSkillShopOverlay : null,
      isSample: !hasLiveCareer && demoActive
    })
  );
  const turnActionSummary = $derived(
    career?.turnAction ? describeTurnAction(career.turnAction) : null
  );

  $effect(() => {
    if (userPickedUtilityTab || !career) return;
    utilityTab =
      stageLayout === 'tall' && career.scenarioId !== 1 && career.scenarioTracker
        ? 'scenario'
        : 'goals';
  });

  function selectUtilityTab(next: string): void {
    if (next !== 'goals' && next !== 'scenario' && next !== 'pace') return;

    userPickedUtilityTab = true;
    utilityTab = next;
  }

  function updateStoredSparkTargets(next: StoredSparkTargets): void {
    storedSparkTargets = next;
    selfUpdatingSparkTargets = true;
    try {
      saveStoredSparkTargets(next);
    } finally {
      selfUpdatingSparkTargets = false;
    }
  }

  const sparkTargets = $derived(storedSparkTargetsToRerollTargets(storedSparkTargets));

  function whiteKeyForLoopSkill(skillId: string): string {
    return loopSkillWhiteTargetKey(skillId);
  }

  function defaultLoopWhiteKeysForRole(
    role: SparkLoopRole,
    readiness: LiveSparkReadiness | null
  ): string[] {
    if (!readiness) return [];
    if (role !== 'front' && role !== 'non-front' && role !== 'end') return [];
    return readiness.loopSkills
      .filter((entry) => entry.tier === 'core' || entry.tier === 'high')
      .map((entry) => whiteKeyForLoopSkill(entry.skillId));
  }

  function isWhiteSkillTargeted(skillId: string, readiness: LiveSparkReadiness | null): boolean {
    const key = whiteKeyForLoopSkill(skillId);
    if (storedSparkTargets.hasExplicitWhiteSelection) {
      return storedSparkTargets.wantedWhiteKeys.includes(key);
    }
    const role = storedSparkTargets.loopRole;
    if (role === 'front' || role === 'non-front' || role === 'end') {
      const entry = readiness?.loopSkills.find((item) => item.skillId === skillId);
      return Boolean(entry && (entry.tier === 'core' || entry.tier === 'high'));
    }
    return storedSparkTargets.wantedWhiteKeys.includes(key);
  }

  const allLoopPresets = $derived<SparkSkillPreset[]>(
    mergeSparkPresets(builtInLoopPresets, userLoopPresets)
  );
  const builtInLoopIdSet = new Set(builtInLoopPresets.map((p) => p.id));
  const effectiveBuiltInLoopPresets = $derived(
    allLoopPresets.filter((p) => builtInLoopIdSet.has(p.id))
  );
  const customUserLoopPresets = $derived(allLoopPresets.filter((p) => !builtInLoopIdSet.has(p.id)));
  const activeLoopPreset = $derived<SparkSkillPreset>(
    allLoopPresets.find((p) => p.id === activeLoopPresetId) ??
      builtInLoopPresets.find((p) => p.id === 'loop-pace') ??
      GENERAL_SPARK_PRESET
  );
  const activeLoopSkillLookup = $derived(
    createPresetSkillLookup(activeLoopPreset, finishDemoCatalog.skills)
  );

  function midRunLoopSkillStatus(skillId: number, name?: string): LoopPresetSkillBucket | null {
    return activeLoopSkillLookup.match(skillId, name);
  }

  const activePresetMidChecklist = $derived.by(() => {
    if (!career || activeLoopPreset.group === 'general') return [];
    return buildPresetMidCareerChecklist({
      preset: activeLoopPreset,
      learnedSkills: career.learnedSkills,
      skillHints: career.skillHints,
      skillsCatalog: finishDemoCatalog.skills
    });
  });

  const activePresetCoreItems = $derived(
    activePresetMidChecklist.filter((item) => item.bucket === 'core')
  );
  const activePresetFlexItems = $derived(
    activePresetMidChecklist.filter((item) => item.bucket === 'flex')
  );

  const midRunLoopSummary = $derived.by(() => {
    if (activeLoopPreset.group === 'general') {
      return 'Stars only';
    }
    const coreTotal = activePresetCoreItems.length;
    if (coreTotal === 0) return '';
    const learned = activePresetCoreItems.filter((item) => item.status === 'learned').length;
    const hinted = activePresetCoreItems.filter((item) => item.status === 'hinted').length;
    if (hinted > 0) return `${learned}/${coreTotal} ${skillTier.core}, ${hinted} hinted`;
    return `${learned}/${coreTotal} ${skillTier.core}`;
  });

  const effectiveMidSparksBucket = $derived<'core' | 'flex'>(
    midSparksBucket === 'flex' && activePresetFlexItems.length > 0 ? 'flex' : 'core'
  );

  const midSparksBucketOptions = $derived.by(() => {
    const opts: Array<{ value: string; label: string }> = [
      { value: 'core', label: `${skillTier.core} (${activePresetCoreItems.length})` }
    ];
    if (activePresetFlexItems.length > 0) {
      opts.push({ value: 'flex', label: `${skillTier.flex} (${activePresetFlexItems.length})` });
    }
    return opts;
  });

  function loopRoleForSparkPreset(preset: SparkSkillPreset): SparkLoopRole {
    if (preset.group === 'general') return 'none';
    const key = `${preset.id} ${preset.name}`.toLowerCase();
    if (key.includes('front')) return 'front';
    if (key.includes('end')) return 'end';
    if (key.includes('pace') || key.includes('late')) return 'non-front';
    return storedSparkTargets.loopRole === 'none' ? 'non-front' : storedSparkTargets.loopRole;
  }

  function selectMidRunLoopPreset(presetId: string): void {
    activeLoopPresetId = presetId;
    midSparksBucket = 'core';
    sparkPresetProvider.saveActivePresetId(presetId);
    const chosen =
      allLoopPresets.find((p) => p.id === presetId) ??
      builtInLoopPresets.find((p) => p.id === presetId) ??
      GENERAL_SPARK_PRESET;
    const nextRole = loopRoleForSparkPreset(chosen);
    if (nextRole !== storedSparkTargets.loopRole) {
      const presetTargets = applySparkLoopPreset(nextRole, {
        eligiblePinkKeys: liveSparkReadiness?.eligiblePinkKeys
      });
      updateStoredSparkTargets({
        loopRole: nextRole,
        priority: presetTargets.priority,
        wantedBlueStats: [...presetTargets.wantedBlueStats],
        wantedPinkKeys: [...presetTargets.wantedPinkKeys],
        wantedWhiteKeys: [],
        hasExplicitWhiteSelection: false
      });
    }
  }

  function handleImportMidRunLoopPreset(decoded: SparkSkillPreset): void {
    const nextUsers = [...userLoopPresets.filter((p) => p.name !== decoded.name), decoded];
    userLoopPresets = nextUsers;
    sparkPresetProvider.saveUserPresets(nextUsers);
    selectMidRunLoopPreset(decoded.id);
  }

  function handleDeleteMidRunLoopPreset(presetId: string): void {
    const nextUsers = userLoopPresets.filter((p) => p.id !== presetId);
    userLoopPresets = nextUsers;
    sparkPresetProvider.saveUserPresets(nextUsers);
    if (activeLoopPresetId === presetId) {
      selectMidRunLoopPreset('loop-pace');
    }
  }

  function handleSparkPriorityChange(nextPriorityRaw: string): void {
    updateStoredSparkTargets({
      ...storedSparkTargets,
      priority: nextPriorityRaw as SparkPriorityMode
    });
  }

  function toggleSparkBlueTarget(statIdx: number): void {
    const next = new Set(storedSparkTargets.wantedBlueStats);
    if (next.has(statIdx)) next.delete(statIdx);
    else next.add(statIdx);
    updateStoredSparkTargets({
      ...storedSparkTargets,
      wantedBlueStats: [...next].sort((a, b) => a - b)
    });
  }

  function toggleSparkPinkTarget(pinkKey: PinkAptitudeKey): void {
    const next = new Set(storedSparkTargets.wantedPinkKeys);
    if (next.has(pinkKey)) next.delete(pinkKey);
    else next.add(pinkKey);
    updateStoredSparkTargets({
      ...storedSparkTargets,
      wantedPinkKeys: [...next]
    });
  }

  function toggleSparkWhiteSkillTarget(skillId: string): void {
    const key = whiteKeyForLoopSkill(skillId);
    const base = storedSparkTargets.hasExplicitWhiteSelection
      ? storedSparkTargets.wantedWhiteKeys
      : defaultLoopWhiteKeysForRole(storedSparkTargets.loopRole, liveSparkReadiness);
    const next = new Set(base);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    updateStoredSparkTargets({
      ...storedSparkTargets,
      wantedWhiteKeys: [...next],
      hasExplicitWhiteSelection: true
    });
  }

  function clearSparkTargets(): void {
    updateStoredSparkTargets(defaultStoredSparkTargets());
  }

  const explorerScopeKey = $derived.by(() => {
    if (!career) return null;
    const sel = resolveCareerExplorerSelection(career.rawAptitudes);
    const scopeKey =
      sel.scope.kind === 'group' ? `${sel.scope.surface}:${sel.scope.distance}` : 'course';
    return `${scopeKey}:${sel.styleKey}`;
  });

  $effect(() => {
    const key = explorerScopeKey;
    if (!key) {
      explorerPointsBySkillId = null;
      userPickedSpSort = false;
      return;
    }
    const aptitudes = untrack(() => career?.rawAptitudes ?? null);
    let cancelled = false;
    void loadCareerExplorerPoints(aptitudes)
      .then((points) => {
        if (!cancelled) {
          explorerPointsBySkillId = points;
        }
      })
      .catch(() => {
        if (!cancelled) {
          explorerPointsBySkillId = null;
        }
      });
    return () => {
      cancelled = true;
    };
  });

  const hasExplorerMatch = $derived(
    Boolean(
      career &&
      explorerPointsBySkillId &&
      explorerPointsBySkillId.size > 0 &&
      career.skillHints.some(
        (hint) => !hint.name.endsWith('×') && explorerPointsBySkillId!.has(hint.skillId)
      )
    )
  );

  const effectiveSpSort = $derived<SpPlannerSort>(
    userPickedSpSort
      ? spSort === 'explorer' && !hasExplorerMatch
        ? 'efficiency'
        : spSort
      : hasExplorerMatch
        ? 'explorer'
        : 'efficiency'
  );

  const spPlan = $derived(
    career
      ? solveSpKnapsack({
          budget: career.skillPoints,
          floorScore: career.ratingFloor,
          hasFastLearner: career.hasFastLearner,
          aptitudes: career.rawAptitudes,
          hints: career.skillHints,
          strategy: spStrategy,
          sortBy: effectiveSpSort,
          lockedIds: lockedSkillIds,
          avoidedIds: avoidedSkillIds,
          explorerPointsBySkillId
        })
      : null
  );

  $effect(() => {
    onCockpitActiveChange?.(careerView !== 'prep');
    onCareerEndViewChange?.(CAREER_END_VIEW[careerView]);
  });

  $effect(() => {
    const runKey = career ? `${career.cardId}:${career.scenarioId}` : '';
    const turnNum = career?.turn ?? 0;
    if (runKey !== lastRunKey || (turnNum > 0 && turnNum <= 1 && lastRunKey !== '')) {
      lastRunKey = runKey;
      preShopSkillIds = null;
      untrack(() => {
        applyInspiration({ type: 'run-reset' });
        applyFinalBuy({ type: 'run-reset' });
      });
    }
  });

  $effect(() => {
    const phase = session.livePhase?.phase ?? null;
    untrack(() => applyFinalBuy({ type: 'phase', phase }));
  });

  $effect(() => {
    const pkt = session.livePacket;
    if (!pkt || pkt.kind !== 'home') return;

    const key = `${pkt.capture_id}:${pkt.turn}:${pkt.card_id}`;
    const phase = session.livePhase?.phase ?? null;
    untrack(() => applyFinalBuy({ type: 'home-packet', key, phase }));
  });

  const availableInspirationTurns = $derived.by<number[]>(() => {
    if (!hasLiveCareer || !career) return [];
    const out: number[] = [];
    for (const targetTurn of INSPIRATION_TURNS) {
      const ev = session.inspirationEventsByTurn.get(targetTurn);
      const hasEvent = Boolean(
        ev && (ev.card_id === 0 || career.cardId === 0 || ev.card_id === career.cardId)
      );
      const hasBefore = session.liveTurnHistory.some(
        (e) =>
          e.turn === targetTurn - 1 &&
          e.cardId === career.cardId &&
          e.scenarioId === career.scenarioId
      );
      const hasAfter = session.liveTurnHistory.some(
        (e) =>
          e.turn === targetTurn && e.cardId === career.cardId && e.scenarioId === career.scenarioId
      );
      if (hasEvent || (hasBefore && hasAfter)) {
        out.push(targetTurn);
      }
    }
    return out;
  });

  const inspirationPrompt = $derived(
    selectInspirationPromptView(inspiration, availableInspirationTurns, career?.turn ?? null)
  );
  const shownInspirationTurn = $derived(
    inspirationPrompt.kind === 'hidden' ? null : inspirationPrompt.turn
  );

  const activeInspirationEvaluation = $derived.by(() => {
    if (!panels.inspiration || !career || shownInspirationTurn === null) return null;
    const t = shownInspirationTurn;
    const beforeEntry =
      session.liveTurnHistory.find(
        (e) => e.turn === t - 1 && e.cardId === career.cardId && e.scenarioId === career.scenarioId
      ) ?? null;
    const afterEntry =
      session.liveTurnHistory.find(
        (e) => e.turn === t && e.cardId === career.cardId && e.scenarioId === career.scenarioId
      ) ?? null;
    const inspEvent = session.inspirationEventsByTurn.get(t) ?? null;
    return evaluateInspirationRoll({
      turn: t,
      inspirationEvent: inspEvent,
      beforeEntry,
      afterEntry,
      hasFastLearner: career.hasFastLearner,
      factorsCatalog: activeCatalog.factors,
      skillsCatalog: activeCatalog.skills,
      skillsByGroup: activeCatalog.skillsByGroup
    });
  });

  function dismissInspiration(turnToDismiss: number): void {
    applyInspiration({ type: 'dismiss-turn', turn: turnToDismiss });
  }

  function toggleInspirationTurn(targetTurn: number): void {
    applyInspiration({
      type: 'toggle-turn',
      turn: targetTurn,
      shownTurn: shownInspirationTurn
    });
  }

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

  const selectionTurn = $derived(career?.turn);

  $effect(() => {
    liveSelectedFacility;
    selectionTurn;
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

  $effect(() => {
    if (!panels.deck && !SUPPORT_CARDS.some((card) => partsOut.includes(card))) {
      selectedPartnerSlot = null;
      hoveredPartnerSlot = null;
    }

    if (!panels.training && !OFFERS.some((offer) => partsOut.includes(offer))) {
      hoveredFacility = null;
      manualSelection = { active: false, facility: null };
    }
  });

  const activePartnerSlot = $derived(hoveredPartnerSlot ?? selectedPartnerSlot);
  const previewFacility = $derived.by(() => {
    if (!panels.projections) return null;
    if (!panels.training) return liveHoveredFacility ?? liveSelectedFacility;

    return hoveredFacility ?? liveHoveredFacility ?? selectedFacility;
  });
  const selectedColumn = $derived(
    career && previewFacility !== null
      ? (career.facilities.find((col) => col.facilityIndex === previewFacility) ?? null)
      : null
  );

  const turnEvent = $derived.by(() => {
    const isSampleEvent = !hasLiveCareer && demoShowEvent;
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
      sourceLabel =
        sc?.name ??
        career?.deckPartners.find((partner) => partner.supportCardId === supportId)?.name ??
        (isSampleEvent ? 'Kitasan Black' : `Support #${supportId}`);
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

    if (!chainStepLabel && !chains?.get(supportId)) {
      const partner = career?.deckPartners.find((item) => item.supportCardId === supportId);
      const chain = chainStepFromStory(ev.story_id, supportId, partner);
      if (chain) chainStepLabel = `Chain ${chain.step}/${chain.total}`;
    }

    const rawEffects = isSampleEvent
      ? SAMPLE_LIVE_EVENT_EFFECTS
      : session.liveEventEffects &&
          (session.liveEventEffects.story_id === 0 ||
            session.liveEventEffects.story_id === ev.story_id)
        ? session.liveEventEffects
        : null;

    const eventCatalog = isSampleEvent ? withSampleCatalogFallbacks(activeCatalog) : activeCatalog;
    const names = eventNames({
      choices: rawEffects?.choices ?? [],
      catalog: eventCatalog,
      deckPartners: career?.deckPartners ?? [],
      scenarioId: career?.scenarioId ?? 1
    });
    const eventCharaNames = names.charaNames;
    if (charaId > 0 && !eventCharaNames.has(charaId) && sourceLabel !== 'Career Event') {
      eventCharaNames.set(charaId, sourceLabel);
    }
    const eventSupportCharaIds = new Map(eventCatalog.supportCardCharaIds ?? []);
    if (supportId > 0 && charaId > 0 && !eventSupportCharaIds.has(supportId)) {
      eventSupportCharaIds.set(supportId, charaId);
    }

    const decodedChoices = rawEffects
      ? decodeChoiceRewardOptions(rawEffects.choices, {
          skills: names.skills,
          charaNames: eventCharaNames,
          conditions: names.conditions,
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
                career.scheduledRaces.find((r) => r.fanDeficit > 0)?.fanDeficit ?? 0,
              scenarioId: career.scenarioId,
              scenarioTracker: career.scenarioTracker,
              raceBonusPct: career.deckBonuses.raceBonusPct,
              hasNegativeCondition: career.hasNegativeCondition
            },
            spPlan,
            spStrategy,
            spSort: effectiveSpSort,
            lockedSkillIds,
            avoidedSkillIds,
            explorerPointsBySkillId,
            catalog: {
              skills: names.skills,
              charaNames: eventCharaNames,
              conditions: names.conditions,
              choiceRewards: eventCatalog.choiceRewards,
              supportCardCharaIds: eventSupportCharaIds
            },
            chainStepLabel,
            target: activeCareerSetup
              ? createCareerTarget({
                  setup: activeCareerSetup,
                  skillList: activeLoopPreset,
                  skills: names.skills
                })
              : null
          })
        : null;

    const cardPassive = supportId > 0 ? (career?.deckBonuses.perCard.get(supportId) ?? null) : null;
    const gmYellowEventBonusPct =
      supportId > 0 && career?.scenarioTracker?.kind === 'grand_masters'
        ? (career.scenarioTracker.duel?.strategy?.yellowEventEffectPct ?? 0)
        : 0;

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
      gmYellowEventBonusPct,
      cached: Boolean(rawEffects?.cached),
      isSampleEvent
    };
  });

  const activeEventView = $derived(panels.events ? turnEvent : null);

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

  const activeEventChoicePreview = $derived.by(() => {
    if (!panels.projections || !activeEventView) return null;

    return (
      hoveredEventPreview ??
      hoveredEventChoice?.preview ??
      liveHoveredEventChoice?.preview ??
      selectedEventChoice?.preview ??
      null
    );
  });

  const projectedEnergyDelta = $derived(
    activeEventChoicePreview
      ? activeEventChoicePreview.energyDelta
      : (selectedColumn?.energyDelta ?? null)
  );

  const projectedSpDelta = $derived.by(() => {
    if (activeEventChoicePreview) return activeEventChoicePreview.spDelta;
    if (!selectedColumn) return null;
    const base = selectedColumn.skillPointGain ?? 0;
    const bonus = selectedColumn.gmBonusSp ?? 0;
    if (selectedColumn.skillPointGain === null && bonus === 0) return null;
    return base + bonus;
  });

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
        sortBy: effectiveSpSort,
        lockedIds: lockedSkillIds,
        avoidedIds: avoidedSkillIds,
        explorerPointsBySkillId
      });
    }
    if (selectedColumn) {
      const spDelta = (selectedColumn.skillPointGain ?? 0) + (selectedColumn.gmBonusSp ?? 0);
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
        sortBy: effectiveSpSort,
        lockedIds: lockedSkillIds,
        avoidedIds: avoidedSkillIds,
        explorerPointsBySkillId
      });
    }
    return null;
  });

  const endingBreakdownSummary = $derived(
    career?.endingBonus?.breakdown.map((bonus) => `${bonus.label} +${bonus.rawGain}`).join(', ') ??
      ''
  );
  const projectedStatDeltas = $derived.by<readonly [number, number, number, number, number] | null>(
    () => {
      if (activeEventChoicePreview) return activeEventChoicePreview.statDeltas;
      if (!selectedColumn) return null;
      const base =
        display.hud.gains === 'raw' ? selectedColumn.rawGains : selectedColumn.compensatedGains;
      const bonus = selectedColumn.gmBonusStats;
      if (!bonus) return base;
      return [
        base[0] + bonus[0],
        base[1] + bonus[1],
        base[2] + bonus[2],
        base[3] + bonus[3],
        base[4] + bonus[4]
      ];
    }
  );

  const projectedRawStatDeltas = $derived.by<
    readonly [number, number, number, number, number] | null
  >(() => {
    if (activeEventChoicePreview) return activeEventChoicePreview.statDeltas;
    if (!selectedColumn) return null;
    const base = selectedColumn.rawGains;
    const bonus = selectedColumn.gmBonusStats;
    if (!bonus) return base;
    return [
      base[0] + bonus[0],
      base[1] + bonus[1],
      base[2] + bonus[2],
      base[3] + bonus[3],
      base[4] + bonus[4]
    ];
  });

  const hoverRatingDelta = $derived.by<number | null>(() => {
    if (!career || !spPlan) return null;
    const directSkillDelta = effectiveSpPlan ? effectiveSpPlan.floorScore - spPlan.floorScore : 0;
    if (activeEventChoicePreview) {
      let statDelta = 0;
      const deltas = activeEventChoicePreview.statDeltas;
      if (deltas) {
        for (let i = 0; i < 5; i += 1) {
          const cur = career.stats[i] ?? 0;
          const cap = career.statCaps[i] ?? 1200;
          const d = deltas[i] ?? 0;
          if (d !== 0) {
            const next = Math.max(0, Math.min(cap, cur + d));
            statDelta += statRatingScore(next) - statRatingScore(cur);
          }
        }
      }
      const total = statDelta + directSkillDelta;
      return total !== 0 ? total : null;
    }
    if (selectedColumn) {
      let statDelta = 0;
      for (let i = 0; i < 5; i += 1) {
        const cur = career.stats[i] ?? 0;
        const cap = career.statCaps[i] ?? 1200;
        const d = (selectedColumn.rawGains[i] ?? 0) + (selectedColumn.gmBonusStats?.[i] ?? 0);
        if (d !== 0) {
          const next = Math.max(0, Math.min(cap, cur + d));
          statDelta += statRatingScore(next) - statRatingScore(cur);
        }
      }
      const total = statDelta + directSkillDelta;
      return total !== 0 ? total : null;
    }
    return null;
  });

  const eventBondPreview = $derived(
    activeEventChoicePreview ? activeEventChoicePreview.bondDeltasBySlot : null
  );

  const eventHighlightedSkillIds = $derived(
    activeEventChoicePreview && activeEventChoicePreview.highlightedSkillIds.size > 0
      ? activeEventChoicePreview.highlightedSkillIds
      : null
  );

  const activeRacePreview = $derived(
    session.liveRacePreview ?? (!hasLiveCareer && demoShowPreRace ? sampleRacePreview : null)
  );

  const racePreviewView = $derived(
    selectCareerRacePreviewView(racePreview, {
      enabled: panels.preRace,
      activeCaptureId: activeRacePreview?.capture_id ?? null
    })
  );
  const preRacePreviewKind = $derived.by<CareerRacePreviewKind>(() => {
    if (racePreviewView !== 'visible') return 'hidden';
    return classifyCareerRacePreview(activeRacePreview, {
      careerTurn: career?.turn ?? 0,
      lastRaceResult: session.lastRaceResult,
      isSample: !session.liveRacePreview
    });
  });
  const visibleRacePreview = $derived(preRacePreviewKind === 'hidden' ? null : activeRacePreview);

  const matchedPreRaceGoal = $derived.by(() => {
    if (!visibleRacePreview || !career) return null;
    if (
      career.goalRaceToday &&
      (career.goalRaceToday.programId === visibleRacePreview.program_id ||
        (visibleRacePreview.race_instance_id > 0 &&
          career.goalRaceToday.badge.id === String(visibleRacePreview.race_instance_id)))
    ) {
      return career.goalRaceToday;
    }
    return (
      career.scheduledRaces.find(
        (race) =>
          race.programId === visibleRacePreview.program_id ||
          (visibleRacePreview.race_instance_id > 0 &&
            race.badge.id === String(visibleRacePreview.race_instance_id))
      ) ?? null
    );
  });

  const preRaceGoalRequirementLabel = $derived(matchedPreRaceGoal?.goalRequirement ?? null);
  const preRaceGoalRankTarget = $derived(parseGoalRankTarget(preRaceGoalRequirementLabel));
  const preRaceTargetRank = $derived(preRaceTargetRankOverride ?? preRaceGoalRankTarget ?? 1);
  const preRaceLivePlayerStyle = $derived.by<number>(() => {
    const previewStyle =
      visibleRacePreview?.runners[visibleRacePreview.player_index]?.running_style ?? 0;
    if (previewStyle >= 1 && previewStyle <= 5) return previewStyle;
    const careerStyle = career?.selectedRunningStyle ?? 0;
    if (careerStyle >= 1 && careerStyle <= 5) return careerStyle;
    return 2;
  });
  const preRaceSelectedStyle = $derived(preRaceStyleOverride ?? preRaceLivePlayerStyle);

  const preRaceActualResultRank = $derived.by<number | null>(() => {
    if (
      !visibleRacePreview ||
      visibleRacePreview.stage === 'projected' ||
      !session.lastRaceResult
    ) {
      return null;
    }
    if (session.lastRaceResult.program_id !== visibleRacePreview.program_id) return null;
    if (
      session.lastRaceResult.turn > 0 &&
      visibleRacePreview.turn > 0 &&
      session.lastRaceResult.turn !== visibleRacePreview.turn
    ) {
      return null;
    }
    return session.lastRaceResult.result_rank > 0 ? session.lastRaceResult.result_rank : null;
  });

  const preRaceLivePlayerSkills = $derived.by<LiveSkillPayload[]>(() => {
    if (!visibleRacePreview || !session.liveRacePreview) return [];
    const byId = new Map<number, number>();
    if (career && hasLiveCareer) {
      for (const sk of career.learnedSkills) {
        if (sk.skillId > 0) byId.set(sk.skillId, Math.max(1, sk.level ?? 1));
      }
    }
    if (session.liveSkillShopOverlay) {
      for (const sk of session.liveSkillShopOverlay.skills) {
        if (sk.skill_id > 0) byId.set(sk.skill_id, Math.max(1, sk.level));
      }
    }
    return Array.from(byId.entries()).map(([skill_id, level]) => ({ skill_id, level }));
  });

  $effect(() => {
    const raceIdentity = activeRacePreview
      ? `${activeRacePreview.turn}:${activeRacePreview.program_id}:${activeRacePreview.race_instance_id}`
      : null;
    const liveStyle =
      activeRacePreview?.runners[activeRacePreview.player_index]?.running_style ?? null;
    if (raceIdentity !== lastRacePreviewIdentity) {
      lastRacePreviewIdentity = raceIdentity;
      lastRacePreviewPlayerStyle = liveStyle;
      preRaceStyleOverride = null;
      preRaceTargetRankOverride = null;
      preRaceForceSkillScan = false;
    } else if (liveStyle !== lastRacePreviewPlayerStyle) {
      lastRacePreviewPlayerStyle = liveStyle;
      preRaceStyleOverride = null;
    }
  });

  const preRaceAnalysisTarget = $derived.by<PreRaceAnalysisTarget>(() => {
    const preview = activeRacePreview;
    if (!preview || preRacePreviewKind === 'hidden') return { kind: 'idle' };

    const raceKey = careerRacePreviewFingerprint(preview);
    if (preRacePreviewKind === 'finished' || preRacePreviewKind === 'racing') {
      return { kind: 'settled', captureId: preview.capture_id, raceKey };
    }

    const isLivePreview = Boolean(session.liveRacePreview);
    const courseId = resolveCourseIdForPreview(preview, activeCatalog.racePrograms);
    const selectedStyle = preRaceSelectedStyle;
    const targetRank = preRaceTargetRank;
    const goalRankTarget = preRaceGoalRankTarget;
    const spBudget = career?.skillPoints ?? 540;
    const job = createPreRaceAnalysisJob({
      preview,
      courseId,
      selectedStyle,
      targetRank,
      goalRankTarget,
      spBudget,
      hasFastLearner: career?.hasFastLearner ?? false,
      learnedSkills: career?.learnedSkills ?? [],
      skillHints: career?.skillHints ?? [],
      livePlayerSkills: preRaceLivePlayerSkills,
      forceSkillScan: preRaceForceSkillScan,
      isLive: isLivePreview
    });
    const sampleAnalysis =
      !isLivePreview &&
      preRaceStyleOverride === null &&
      preRaceTargetRankOverride === null &&
      !preRaceForceSkillScan
        ? buildSamplePreRaceAnalysis(preview, spBudget, {
            targetRank,
            goalRankTarget,
            runningStyle: selectedStyle
          })
        : null;
    const immediate = sampleAnalysis ?? preRaceCache.get(job.key) ?? null;
    return { kind: 'analyze', job, immediate };
  });

  let activeAnalysisRun: {
    key: string;
    controller: AbortController;
    timer: ReturnType<typeof setTimeout> | null;
  } | null = null;

  function cancelActiveAnalysisRun(): void {
    if (!activeAnalysisRun) return;
    if (activeAnalysisRun.timer !== null) {
      clearTimeout(activeAnalysisRun.timer);
    }
    activeAnalysisRun.controller.abort();
    activeAnalysisRun = null;
  }

  function applyPreRaceRuntimeEvent(event: PreRaceAnalysisRuntimeEvent): void {
    const current = preRaceSimulation;
    const next = applyPreRaceAnalysisEvent(current, event);
    if (next !== current) preRaceSimulation = next;
  }

  function cachePreRaceAnalysis(key: string, analysis: PreRaceAnalysisResult): void {
    preRaceCache.set(key, analysis);
    if (preRaceCache.size <= 24) return;
    const oldest = preRaceCache.keys().next().value;
    if (oldest) preRaceCache.delete(oldest);
  }

  async function executePreRaceAnalysis(
    job: PreRaceAnalysisJob,
    controller: AbortController,
    key: string
  ): Promise<void> {
    try {
      const analysis = await runPreRaceAnalysis({
        preview: job.preview,
        simulator: preRaceSimulator,
        courseId: job.courseId,
        runningStyleOverride: job.selectedStyle,
        targetRank: job.targetRank,
        goalRankTarget: job.goalRankTarget,
        spBudget: job.spBudget,
        hasFastLearner: job.hasFastLearner,
        learnedSkills: job.learnedSkills,
        skillHints: job.skillHints,
        livePlayerSkills: job.livePlayerSkills,
        skillsCatalog: activeCatalog.skills,
        forceSkillScan: job.forceSkillScan,
        signal: controller.signal
      });
      if (controller.signal.aborted) return;
      cachePreRaceAnalysis(key, analysis);
      applyPreRaceRuntimeEvent({ type: 'resolve', key, analysis });
    } catch (reason: unknown) {
      if (controller.signal.aborted) return;
      if (!job.isLive) {
        const fallback = buildSamplePreRaceAnalysis(job.preview, job.spBudget, {
          targetRank: job.targetRank,
          goalRankTarget: job.goalRankTarget,
          runningStyle: job.selectedStyle
        });
        applyPreRaceRuntimeEvent({ type: 'resolve', key, analysis: fallback });
        return;
      }
      applyPreRaceRuntimeEvent({
        type: 'reject',
        key,
        message: reason instanceof Error ? reason.message : 'Could not run the 100-race simulation.'
      });
    } finally {
      if (activeAnalysisRun?.key === key) activeAnalysisRun = null;
    }
  }

  const activeAnalysisJobKey = $derived(selectActivePreRaceAnalysisJobKey(preRaceSimulation));
  const preRaceAnalysis = $derived(selectPreRaceAnalysisResult(preRaceSimulation));
  const preRaceLoading = $derived(selectPreRaceAnalysisLoading(preRaceSimulation));
  const preRaceError = $derived(selectPreRaceAnalysisError(preRaceSimulation));

  $effect(() => {
    const target = preRaceAnalysisTarget;
    const current = untrack(() => preRaceSimulation);
    const next = reconcilePreRaceAnalysis(current, target);
    if (next !== current) preRaceSimulation = next;
  });

  $effect(() => {
    const key = activeAnalysisJobKey;
    if (key === null) {
      cancelActiveAnalysisRun();
      return;
    }
    if (activeAnalysisRun?.key === key) return;
    cancelActiveAnalysisRun();

    const job = untrack(() => {
      const state = preRaceSimulation;
      return state.kind === 'scheduled' || state.kind === 'running' ? state.job : null;
    });
    if (!job) return;

    const controller = new AbortController();
    const run = {
      key,
      controller,
      timer: null as ReturnType<typeof setTimeout> | null
    };
    activeAnalysisRun = run;
    run.timer = setTimeout(() => {
      run.timer = null;
      if (controller.signal.aborted) return;
      applyPreRaceRuntimeEvent({ type: 'start', key });
      void executePreRaceAnalysis(job, controller, key);
    }, job.debounceMs);
  });

  onDestroy(cancelActiveAnalysisRun);

  async function handleOpenPreRaceSim(): Promise<void> {
    if (!visibleRacePreview || preRaceSimBusy) return;
    const courseId = resolveCourseIdForPreview(visibleRacePreview, activeCatalog.racePrograms);
    if (!courseId) {
      actionError = 'Could not resolve the course ID for this race.';
      return;
    }
    preRaceSimBusy = true;
    actionError = '';
    try {
      await openSimulatorHandoff(
        buildRacePreviewSimulatorHandoff(visibleRacePreview, {
          courseId,
          runningStyleOverride: preRaceSelectedStyle,
          livePlayerSkills: preRaceLivePlayerSkills,
          seed: preRaceAnalysis?.seeds[0],
          run: preRaceAnalysis?.rawBaselineResult
        })
      );
    } catch (reason: unknown) {
      actionError =
        reason instanceof Error ? reason.message : 'Could not open Race Simulator handoff.';
    } finally {
      preRaceSimBusy = false;
    }
  }

  const activeFactorsView = $derived.by(() => {
    const isSampleSparks = isSampleSparksDemo;
    const sampleFactors =
      demoRerollStage === 'reroll1'
        ? {
            ...DEMO_SPARK_FACTORS_BASE,
            candidate_factors: [...DEMO_SPARK_FACTORS_REROLL1],
            reroll_count: 1,
            max_reroll_count: 3,
            stage: 'reroll' as const
          }
        : demoRerollStage === 'reroll2'
          ? {
              ...DEMO_SPARK_FACTORS_BASE,
              factors: [...DEMO_SPARK_FACTORS_REROLL1],
              candidate_factors: [...DEMO_SPARK_FACTORS_REROLL2],
              reroll_count: 2,
              max_reroll_count: 3,
              stage: 'reroll' as const
            }
          : DEMO_SPARK_FACTORS_BASE;
    const factors = session.liveFactors ?? (isSampleSparks ? sampleFactors : null);
    if (!factors) return null;
    const chara = activeCatalog.characters.get(factors.card_id);
    const mergedDemoSkills = new Map(activeCatalog.skills);
    if (isSampleSparks && !session.liveFactors) {
      for (const [id, data] of DEMO_FINISH_SKILL_CATALOG) {
        mergedDemoSkills.set(id, data);
      }
    }
    return {
      factors,
      traineeName:
        chara?.name ??
        (isSampleSparks && !session.liveFactors ? 'Oguri Cap' : undefined) ??
        career?.traineeName ??
        (factors.card_id > 0 ? `Trainee ${factors.card_id}` : undefined),
      traineeImage: factors.card_id > 0 ? umaPortrait(factors.card_id) : career?.traineeImage,
      factorsCatalog:
        isSampleSparks && !session.liveFactors
          ? DEMO_SPARK_FACTORS_CATALOG
          : activeCatalog.factors?.size
            ? activeCatalog.factors
            : undefined,
      skillsCatalog:
        isSampleSparks && !session.liveFactors ? mergedDemoSkills : activeCatalog.skills,
      isSample: isSampleSparks && !session.liveFactors
    };
  });

  const finalBuyConditions = $derived<CareerFinalBuyConditions>({
    hasLiveCareer,
    hasCareer: Boolean(career),
    hasPlan: Boolean(spPlan),
    hasFactors: Boolean(activeFactorsView),
    phase: session.livePhase?.phase ?? null,
    turn: career?.turn ?? 0,
    maxTurns: career?.maxTurns ?? 78,
    sampleFinish: isSampleFinishDemo
  });

  const finalBuyView = $derived(selectCareerFinalBuyView(finalBuy, finalBuyConditions));
  const isEndBuyOpen = $derived(isCareerFinalBuyOpen(finalBuyView));
  const careerView = $derived(
    selectCareerView({
      hasFactors: Boolean(activeFactorsView),
      finalBuyOpen: isEndBuyOpen,
      hasCareer: Boolean(career),
      hasPlan: Boolean(spPlan)
    })
  );

  const endBuyLineageCounts = $derived.by(() => {
    if (isSampleFinishDemo) return DEMO_FINISH_LINEAGE_COUNTS;
    return extractParentLineageCountsFromPacket(
      session.livePacket,
      activeCatalog.factors,
      activeCatalog.skills
    );
  });

  const showFinalBuyButton = $derived(
    Boolean(career && spPlan) &&
      !activeFactorsView &&
      session.livePhase?.phase !== 'complete' &&
      ((career?.turn ?? 0) >= (career?.maxTurns ?? 78) - 6 || isEndBuyOpen)
  );

  $effect(() => {
    if (isEndBuyOpen && preShopSkillIds === null) {
      const currentLearned = untrack(() => career?.learnedSkills ?? []);
      preShopSkillIds = new Set(currentLearned.map((s) => s.skillId));
    }
  });

  const newlyBoughtSkillIds = $derived.by<Set<number> | null>(() => {
    if (!career || !preShopSkillIds) return null;
    const out = new Set<number>();
    for (const sk of career.learnedSkills) {
      if (!preShopSkillIds.has(sk.skillId)) {
        out.add(sk.skillId);
      }
    }
    return out.size > 0 ? out : null;
  });

  const endBuyWinSaddleIds = $derived.by<number[]>(() =>
    extractPacketWinSaddleIds(
      hasLiveCareer
        ? session.livePacket
        : isSampleFinishDemo
          ? DEMO_FINISH_CAREER_PACKET
          : demoActive
            ? SAMPLE_CAREER_PACKET
            : null
    )
  );

  const liveSparkReadiness = $derived.by<LiveSparkReadiness | null>(() => {
    if (!career) return null;
    return computeLiveSparkReadiness({
      stats: career.stats,
      rawAptitudes: career.rawAptitudes,
      learnedSkillIds: career.learnedSkills.map((s) => s.skillId),
      skillsCatalog: activeCatalog.skills,
      winSaddleIds: endBuyWinSaddleIds,
      g1SaddleGroups: activeCatalog.g1SaddleGroups,
      scenarioId: career.scenarioId,
      skillHints: career.skillHints,
      targets: sparkTargets,
      rankScore: career.ratingFloor,
      turn: career.turn,
      maxTurns: career.maxTurns
    });
  });

  const sparkTargetCount = $derived(
    storedSparkTargets.wantedBlueStats.length +
      storedSparkTargets.wantedPinkKeys.length +
      (storedSparkTargets.hasExplicitWhiteSelection
        ? storedSparkTargets.wantedWhiteKeys.length
        : defaultLoopWhiteKeysForRole(storedSparkTargets.loopRole, liveSparkReadiness).length)
  );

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

  function handleLaunchDemo(target: DemoLaunchTarget): void {
    applyDemo({ type: 'launch', target });
    applyRacePreview({ type: 'clear-dismissal' });
  }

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

  function changeHud(change: Partial<TrainingDisplay['hud']>) {
    onChangeLayout({ ...display, hud: { ...display.hud, ...change } });
  }

  let frame = $state<HTMLElement>();
  let measuredGrid = $state.raw<TrainingGrid>();

  const partNames = $derived.by(() => {
    const names: Partial<Record<TrainingBlock, string>> = {};
    for (const partner of career?.deckPartners ?? []) {
      const card = partner.isSpecialNpc ? undefined : SUPPORT_CARDS[partner.slot - 1];
      if (card) names[card] = partner.name;
    }

    return names;
  });

  function editLayout() {
    if (previewingLayout) {
      previewingLayout = false;
      return;
    }

    measuredGrid = frame && measureTrainingGrid(frame, stageLayout);
    onEditLayout({
      names: partNames,
      isAvailable: isBlockAvailable,
      getWidgetData: () => widgetDataJson
    });
  }

  $effect(() => {
    if (!editRequested || editingLayout || !frame) return;

    const request = requestAnimationFrame(editLayout);
    return () => cancelAnimationFrame(request);
  });

  // The other window shape has its own automatic layout, which was not on screen to measure.
  $effect(() => {
    stageLayout;
    return () => (measuredGrid = undefined);
  });

  function isPartAvailable(part: HudPart): boolean {
    if (!career) return false;

    const slot = cardSlot(part);
    if (slot) return career.deckPartners.some((item) => !item.isSpecialNpc && item.slot === slot);

    const stat = offerStat(part);
    if (stat) return career.facilities.some((column) => column.statKey === stat);

    switch (part) {
      case 'staff':
        return career.deckPartners.some((partner) => partner.isSpecialNpc);
      case 'fanFest':
        return career.akikawaFanFest.applicable;
      case 'learned':
        return career.learnedSkills.length > 0;
      case 'raceCallout':
        return Boolean(career.goalRaceToday ?? career.bestRaceToday);
      case 'fanCheck':
        return nextFanCheckWarning !== null;
      case 'inspiration':
        return career.nextInspirationTurnsUntil != null || showInspirationHistory;
      default:
        return true;
    }
  }

  function isHeaderReading(
    part: HudPart
  ): part is HeaderVital | 'calendar' | 'mood' | 'conditions' | 'advisory' {
    return partDefinition(part).panel === 'header' && !CAREER_STAT_KEYS.some((key) => key === part);
  }

  function isBlockAvailable(block: TrainingBlock): boolean {
    if (!isSection(block)) return isHudPart(block) ? isPartAvailable(block) : true;
    if (block === 'scenario') return Boolean(career?.scenarioTracker);
    if (block === 'setup') return showActiveSetupStrip;
    // Events and race previews open by themselves while they are switched on.
    if (block === 'spotlight') return !panels.events && !panels.preRace;

    return true;
  }

  // Readings without a value this turn keep their place and only show up in the editor.
  const visibleParts = $derived(
    partsOut.filter(
      (part) => isPartEnabled(display, part) && (arrangingPanels || isPartAvailable(part))
    )
  );
  const withoutOffers = $derived(
    new Set<string>(
      OFFERS.filter((offer) => !docked.offers[offer]).map((offer) => offerStat(offer) ?? '')
    )
  );
  const withoutSlots = $derived(
    new Set(
      SUPPORT_CARDS.filter((card) => !docked.supports[card]).map((card) => cardSlot(card) ?? 0)
    )
  );
  const hasDockedOffers = $derived(
    career?.facilities.some((column) => !withoutOffers.has(column.statKey)) ?? false
  );
  const hasDockedSupports = $derived(
    (career?.deckPartners.some((item) => !item.isSpecialNpc && !withoutSlots.has(item.slot)) ??
      false) ||
      docked.hud.show.staff ||
      (docked.hud.show.fanFest && (career?.akikawaFanFest.applicable ?? false))
  );

  const layoutItems = $derived(
    layoutNames(display)
      .map((name) => ({ id: name, label: name, checked: name === display.active }))
      .sort((a, b) => a.label.localeCompare(b.label))
  );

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
    const tab = openTab();
    try {
      const path = await buildCareerOptimizerUrl(career);
      const url = new URL(path, window.location.origin).href;
      if (tab) tab.location.replace(url);
      else openWithoutTab(url);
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
    // The runner is saved in this window's storage, so Umapyon has to open the calculator in place.
    const tab = isUmapyonWebview() ? null : window.open(url, '_blank');
    if (!tab) window.location.assign(url);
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

  const mergedScheduledRaces = $derived.by(() => {
    if (!career) return [];
    const planned = activeCareerSetup?.scheduleEntries ?? [];
    if (planned.length === 0) return career.scheduledRaces;
    return mergePlannedScheduleRaces({
      baseRaces: career.scheduledRaces,
      plannedEntries: planned,
      currentTurn: career.turn,
      currentFans: career.fans,
      racePrograms: finishDemoCatalog.racePrograms,
      deckBonuses: career.deckBonuses
    });
  });

  const activePlannedRaceCount = $derived(
    mergedScheduledRaces.filter((race) => race.isPlanned).length
  );

  const activeSetupStatProgress = $derived(
    career && activeCareerSetup
      ? summarizeActiveSetupTargets(activeCareerSetup, career.stats)
      : null
  );

  const showActiveSetupStrip = $derived(
    Boolean(
      activeCareerSetup &&
      (activeSetupStatProgress ||
        activePlannedRaceCount > 0 ||
        activeCareerSetup.skillsLabel ||
        activeCareerSetup.parentsLabel ||
        activeCareerSetup.deckLabel)
    )
  );

  const widgetDataJson = $derived.by(() => {
    if (!career) return '{}';

    const data = buildWidgetData(career, {
      phase: hasLiveCareer ? session.livePhase?.phase : undefined,
      selectedFacility: liveSelectedFacility,
      hoveredFacility: liveHoveredFacility,
      previewFacility: previewFacility ?? liveHoveredFacility ?? liveSelectedFacility,
      racePreview: activeRacePreview,
      lastRace: hasLiveCareer ? session.lastRaceResult : null,
      event: turnEvent,
      hoveredChoice: hoveredEventChoice?.choiceNumber ?? liveHoveredChoiceNumber
    });

    return JSON.stringify(data);
  });

  const arrangingPanels = $derived(editingLayout && !previewingLayout);
  const compactLayout = $derived(
    usesCompactTrainingLayout(stageLayout, display.order) && !display.grids[stageLayout]?.scenario
  );

  const utilityTabItems = $derived.by<TabItem[]>(() => {
    const items: TabItem[] = [];
    if (panels.scenario && compactLayout && career?.scenarioTracker) {
      items.push({
        id: 'scenario',
        label: career.scenarioTracker.kind === 'grand_masters' ? 'Knowledge' : career.scenarioName
      });
    }

    if (panels.goals) {
      items.push({
        id: 'goals',
        label: 'Goals',
        badge: mergedScheduledRaces.length > 0 ? String(mergedScheduledRaces.length) : undefined
      });
    }

    if (docked.panels.pace) items.push({ id: 'pace', label: 'Pace' });

    return items;
  });

  const activeUtilityTabId = $derived(
    utilityTabItems.find((item) => item.id === utilityTab)?.id ?? utilityTabItems[0]?.id
  );
  const activeUtilityTitle = $derived.by(() => {
    if (activeUtilityTabId === 'goals') return 'Schedule';
    if (activeUtilityTabId === 'pace') return 'Run Pace';
    if (career?.scenarioTracker?.kind === 'grand_masters') return 'Knowledge';
    return career?.scenarioName ?? 'Scenario';
  });

  const wide = $derived(stageLayout === 'wide');
  const showScenario = $derived(
    !compactLayout && panels.scenario && Boolean(career?.scenarioTracker)
  );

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

  const showFanWarning = $derived(docked.footer.fans && nextFanCheckWarning !== null);
  const showInspirationHistory = $derived(
    panels.inspiration && availableInspirationTurns.length > 0
  );
  const showInspirationTimer = $derived(
    docked.footer.inspiration &&
      (career?.nextInspirationTurnsUntil != null || showInspirationHistory)
  );

  const showFooter = $derived(
    docked.footer.counters || docked.footer.levels || showFanWarning || showInspirationTimer
  );

  function changeGrid(grid: TrainingGrid | undefined, placed?: TrainingBlock) {
    const shown = placed ? setBlockVisible(display, placed, true, stageLayout) : display;
    onChangeLayout({ ...shown, grids: { ...shown.grids, [stageLayout]: grid } });
  }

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

<div
  class="career-workspace"
  class:is-spark-fullscreen={careerView === 'spark_reroll' || careerView === 'final_buy'}
>
  {#if careerView === 'spark_reroll' && activeFactorsView}
    {#if activeFactorsView.isSample}
      <CareerDemoBar
        page={demoPage}
        rerollStage={demoRerollStage}
        showStageControl
        sparkDemo
        onpagechange={(page) => applyDemo({ type: 'set-page', page })}
        onstagechange={(stage) => applyDemo({ type: 'set-reroll-stage', stage })}
        onexit={() => applyDemo({ type: 'exit' })}
      />
    {/if}

    <CareerSparkRerollCard
      factors={activeFactorsView.factors}
      characters={activeCatalog.characters}
      traineeName={activeFactorsView.traineeName}
      traineeImage={activeFactorsView.traineeImage}
      factorsCatalog={activeFactorsView.factorsCatalog}
      skillsCatalog={activeFactorsView.skillsCatalog}
      g1SaddleGroups={activeCatalog.g1SaddleGroups}
      racePrograms={activeCatalog.racePrograms}
      priorFactorRolls={activeFactorsView.isSample && demoRerollStage === 'reroll2'
        ? [{ step: 0, label: 'Original', factorIds: DEMO_SPARK_FACTORS_BASE.factors }]
        : []}
      isSample={activeFactorsView.isSample}
    />
  {:else if careerView === 'final_buy' && career && spPlan}
    {#if career.isSample}
      <CareerDemoBar
        page={demoPage}
        onpagechange={(page) => applyDemo({ type: 'set-page', page })}
        onexit={() => applyDemo({ type: 'exit' })}
      />
    {/if}

    <CareerEndSkillBuyView
      {career}
      ratingFloor={career.ratingFloor}
      stats={career.stats}
      rawAptitudes={career.rawAptitudes}
      learnedSkills={career.learnedSkills}
      buyableSkills={[...career.skillHints, ...career.unhintedSkills]}
      {newlyBoughtSkillIds}
      skillsCatalog={finishDemoCatalog.skills}
      winSaddleIds={endBuyWinSaddleIds}
      g1SaddleGroups={activeCatalog.g1SaddleGroups}
      hasFastLearner={career.hasFastLearner}
      initialLineageCounts={endBuyLineageCounts}
      isSample={career.isSample}
    />
  {:else if !career || !spPlan}
    {#if visibleRacePreview}
      <CareerPreRaceCard
        preview={visibleRacePreview}
        analysis={preRaceAnalysis}
        loading={preRaceLoading}
        error={preRaceError}
        selectedStyle={preRaceSelectedStyle}
        targetRank={preRaceTargetRank}
        goalRankTarget={preRaceGoalRankTarget}
        goalRequirementLabel={preRaceGoalRequirementLabel}
        spBudget={0}
        availableHintCount={0}
        actualResultRank={preRaceActualResultRank}
        simHandoffBusy={preRaceSimBusy}
        compact={stageLayout === 'tall'}
        onchangestyle={(next) => {
          preRaceStyleOverride = next === preRaceLivePlayerStyle ? null : next;
          preRaceForceSkillScan = false;
        }}
        onchangetarget={(next) => {
          preRaceTargetRankOverride = next;
        }}
        onscanskillbuys={() => {
          preRaceForceSkillScan = true;
        }}
        onopenracesim={handleOpenPreRaceSim}
        ondismiss={() => {
          applyRacePreview({ type: 'dismiss', captureId: visibleRacePreview.capture_id });
        }}
      />
    {/if}

    <PreCareerPrepPanel
      {session}
      {accountId}
      {onOpenCareerSetup}
      onOpenSettings={onOpenSetup}
      onLaunchDemo={handleLaunchDemo}
    />

    <CompanionIntegrationsBar {accountId} />
  {:else}
    {#if career.isSample}
      <CareerDemoBar
        page={demoPage}
        showPreRace={demoShowPreRace}
        showEvent={demoShowEvent}
        showPreRaceControl={panels.preRace}
        showEventControl={panels.events}
        onpagechange={(page) => applyDemo({ type: 'set-page', page })}
        ontoggleprerace={() => {
          const visible = !demoShowPreRace;
          applyDemo({ type: 'set-show-pre-race', visible });
          if (visible) applyRacePreview({ type: 'clear-dismissal' });
        }}
        ontoggleevent={() => applyDemo({ type: 'set-show-event', visible: !demoShowEvent })}
        onexit={() => applyDemo({ type: 'exit' })}
      />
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

    {#if activeInspirationEvaluation}
      <CareerInspirationCard
        evaluation={activeInspirationEvaluation}
        availableTurns={availableInspirationTurns}
        selectedTurn={shownInspirationTurn ?? activeInspirationEvaluation.turn}
        onselectturn={(t) => applyInspiration({ type: 'select-turn', turn: t })}
        ondismiss={() => dismissInspiration(activeInspirationEvaluation.turn)}
      />
    {/if}

    {#snippet midRunLoopPresetPicker()}
      <LoopPresetPicker
        builtInPresets={effectiveBuiltInLoopPresets}
        userPresets={customUserLoopPresets}
        activePreset={activeLoopPreset}
        label="Switch active looping skill list"
        showGeneral
        compact
        popoverAlign="end"
        onselect={selectMidRunLoopPreset}
        onimport={handleImportMidRunLoopPreset}
        ondelete={handleDeleteMidRunLoopPreset}
      />
    {/snippet}

    <div
      bind:this={frame}
      class="career-cockpit-frame"
      data-highlight={display.look.highlight}
      style={lookStyle(display.look)}
    >
      {#snippet turnActions()}
        <span
          class="turn-actions"
          aria-hidden={arrangingPanels}
        >
          {#if showFinalBuyButton}
            <Button
              variant={isEndBuyOpen ? 'primary' : 'secondary'}
              size="sm"
              onclick={() => applyFinalBuy({ type: 'toggle', open: isEndBuyOpen })}
            >
              {isEndBuyOpen ? 'Cockpit' : 'Final Buy'}
            </Button>
          {/if}
          {#if layoutItems.length > 1}
            <Menu
              label={display.active}
              ariaLabel="Switch layout"
              menuLabel="Layouts"
              icon="grid"
              iconOnly={!wide}
              items={layoutItems}
              onselect={(name) => onChangeLayout(switchLayout(display, name))}
            />
          {/if}
          <Button
            icon="edit"
            variant="secondary"
            size="sm"
            ariaLabel="Edit layout"
            title="Edit layout"
            onclick={editLayout}
          >
            {#if wide}
              Edit layout
            {/if}
          </Button>
          <Menu
            label="Tools"
            ariaLabel="Export and simulator tools"
            menuLabel="Career tools"
            icon="tools"
            iconOnly={!wide}
            items={toolsMenuItems}
            onselect={handleToolSelect}
          />
        </span>
      {/snippet}

      {#snippet statView(key: CareerStatKey, standalone: boolean)}
        {@const index = CAREER_STAT_KEYS.indexOf(key)}
        {@const bar = career.statBars[index]}
        {#if bar}
          <CareerStatCell
            hud={display.hud}
            numberStyle={standalone
              ? (display.numbers.splitStats[key] ?? display.numbers.stat)
              : display.numbers.stat}
            {standalone}
            preferences={standalone ? display.cards[key] : undefined}
            {bar}
            {endingBreakdownSummary}
            projectedDelta={projectedStatDeltas?.[index]}
            projectedRawDelta={projectedRawStatDeltas?.[index]}
            endingBonus={display.header.endingBonus}
          />
        {/if}
      {/snippet}

      {#snippet statCell(key: CareerStatKey)}
        {@render statView(key, false)}
      {/snippet}

      {#snippet headerView(only?: ComponentProps<typeof CareerTurnHeader>['only'])}
        <CareerTurnHeader
          showTurn={!panels.timeline}
          ratingStyle={display.numbers.rating}
          display={only ? { ...display.header, [only]: true } : docked.header}
          {only}
          stats={visibleStats}
          {statCell}
          {endingBreakdownSummary}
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
          skillPoints={career.skillPoints}
          fans={career.fans}
          wins={career.wins}
          races={career.races}
          evaluationValue={career.evaluationValue}
          conditions={career.conditions}
          endingBonus={career.endingBonus}
          spPlan={effectiveSpPlan ?? spPlan}
          baseRatingFloor={spPlan.floorScore}
          {hoverRatingDelta}
          livePaceJudge={career.livePaceJudge}
          advisories={career.advisories}
          isSample={career.isSample}
          actions={turnActions}
          order={display.headerOrder}
        />
      {/snippet}

      {#snippet turnHeader()}
        {@render headerView()}
      {/snippet}
      {#snippet timeline()}
        <CareerTimelineStrip
          hud={display.hud}
          turn={career.turn}
          maxTurns={career.maxTurns}
          milestones={career.milestones}
          turnLog={career.turnLog}
        />
      {/snippet}
      {#snippet activeSetup()}
        {#if activeCareerSetup}
          <CareerActiveSetupStrip
            setup={activeCareerSetup}
            statProgress={activeSetupStatProgress}
            plannedRaceCount={activePlannedRaceCount}
            canEdit={Boolean(onOpenCareerSetup)}
            onedit={() => onOpenCareerSetup?.()}
            onclear={() => {
              activeCareerSetup = null;
              saveActiveCareerSetup(null, accountId);
            }}
          />
        {/if}
      {/snippet}
      {#snippet skillPlanner()}
        <div class="cockpit-skills-fill">
          <CareerSpPlannerCard
            hud={docked.hud}
            images={display.cards.skills}
            plan={effectiveSpPlan ?? spPlan}
            learnedSkills={career.learnedSkills}
            partnerHintPools={career.partnerHintPools}
            eventSkillPool={career.eventSkillPool}
            activeFacility={previewFacility}
            {activePartnerSlot}
            pinnedPartnerSlot={selectedPartnerSlot}
            hasFastLearner={career.hasFastLearner}
            strategy={spStrategy}
            sortBy={effectiveSpSort}
            onstrategychange={(next) => (spStrategy = next)}
            onsortchange={(next) => {
              userPickedSpSort = true;
              spSort = next;
            }}
            ontoggleskill={toggleSkillPreference}
            onresetoverrides={resetSkillOverrides}
            onclearpartner={() => (selectedPartnerSlot = null)}
            hasOverrides={lockedSkillIds.size > 0 || avoidedSkillIds.size > 0}
            highlightedSkillIds={eventHighlightedSkillIds}
            loopSkillStatus={midRunLoopSkillStatus}
            loopListName={activeLoopPreset.name}
            loopSummary={midRunLoopSummary}
            loopPresetPicker={midRunLoopPresetPicker}
            bind:panelMode={skillsPanelMode}
            sparksContent={liveSparkReadiness ? sparksReadinessContent : undefined}
            sparksSubbarRight={liveSparkReadiness ? sparksSubbarRightContent : undefined}
          />
        </div>
      {/snippet}

      {#snippet trainingView(only?: ComponentProps<typeof FacilityTrainingTable>['only'])}
        <FacilityTrainingTable
          hud={display.hud}
          matrix={display.numbers.matrix}
          columns={career.facilities}
          rows={only ? display.rows : docked.rows}
          {only}
          withoutOffers={only ? undefined : withoutOffers}
          look={display.look}
          {selectedFacility}
          {liveSelectedFacility}
          hoveredFacility={hoveredFacility ?? liveHoveredFacility}
          turnKey={career.turn}
          gmActionShards={career.scenarioTracker?.kind === 'grand_masters'
            ? (career.scenarioTracker.duel?.actionShards ?? [])
            : []}
          gmActionHints={career.scenarioTracker?.kind === 'grand_masters'
            ? (career.scenarioTracker.duel?.strategy?.actionHints ?? null)
            : null}
          currentStats={career.stats}
          statCaps={career.statCaps}
          energy={career.energy}
          maxEnergy={career.maxEnergy}
          mood={career.mood}
          isSummerCamp={isSummerTurn(career.turn)}
          consecutiveRaces={career.consecutiveRaces}
          hasNegativeCondition={career.hasNegativeCondition}
          deckBonuses={career.deckBonuses}
          bestRaceToday={panels.goals ? career.bestRaceToday : null}
          goalRaceToday={panels.goals ? career.goalRaceToday : null}
          turnAction={career.turnAction}
          onselectfacility={handleSelectFacility}
          onhoverfacility={(idx) => (hoveredFacility = idx)}
          ongainmodechange={(gains) => changeHud({ gains })}
          onviewchange={(training) => changeHud({ training })}
          onopenraces={panels.goals ? () => selectUtilityTab('goals') : undefined}
        />
      {/snippet}

      {#snippet trainingOffers()}
        {@render trainingView()}
      {/snippet}

      {#snippet spotlight()}
        <div class="cockpit-spotlight-band">
          {#if visibleRacePreview}
            <CareerPreRaceCard
              preview={visibleRacePreview}
              analysis={preRaceAnalysis}
              loading={preRaceLoading}
              error={preRaceError}
              selectedStyle={preRaceSelectedStyle}
              targetRank={preRaceTargetRank}
              goalRankTarget={preRaceGoalRankTarget}
              goalRequirementLabel={preRaceGoalRequirementLabel}
              spBudget={career.skillPoints}
              availableHintCount={career.skillHints.length}
              actualResultRank={preRaceActualResultRank}
              simHandoffBusy={preRaceSimBusy}
              compact={stageLayout === 'tall'}
              onchangestyle={(next) => {
                preRaceStyleOverride = next === preRaceLivePlayerStyle ? null : next;
                preRaceForceSkillScan = false;
              }}
              onchangetarget={(next) => {
                preRaceTargetRankOverride = next;
              }}
              onscanskillbuys={() => {
                preRaceForceSkillScan = true;
              }}
              onopenracesim={handleOpenPreRaceSim}
              ondismiss={() => {
                if (session.liveRacePreview) {
                  applyRacePreview({
                    type: 'dismiss',
                    captureId: visibleRacePreview.capture_id
                  });
                } else {
                  applyDemo({ type: 'set-show-pre-race', visible: false });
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
              gmYellowEventBonusPct={activeEventView.gmYellowEventBonusPct}
              selectedChoice={selectedEventChoice?.choiceNumber ?? null}
              hoveredChoiceNumber={hoveredEventChoice?.choiceNumber ?? liveHoveredChoiceNumber}
              cached={activeEventView.cached}
              gameToraUrl={career.gameToraUrl}
              loopSkillStatus={midRunLoopSkillStatus}
              loopListName={activeLoopPreset.name}
              onhoverchoice={(choice) => (hoveredEventChoice = choice)}
              onhoverpreview={(preview) => (hoveredEventPreview = preview)}
              onselectchoice={(choice) => (selectedEventChoice = choice)}
              ondismiss={() => {
                if (activeEventView.isSampleEvent) {
                  applyDemo({ type: 'set-show-event', visible: false });
                } else {
                  session.dismissActiveEvent();
                }
              }}
            />
          {/if}
        </div>
      {/snippet}

      {#snippet schedule()}
        <ScheduleCountdown
          show={display.hud.show}
          races={mergedScheduledRaces}
          currentFans={career.fans}
          deckBonuses={career.deckBonuses}
          todayRaces={career.todayRaces}
          consecutiveRaces={career.consecutiveRaces}
        />
      {/snippet}

      {#snippet detailsPanel()}
        <section
          class="utility-panel"
          aria-label="Career details"
        >
          <header class="utility-head hud-panel-head">
            {#if wide || utilityTabItems.length === 1}<h3>{activeUtilityTitle}</h3>{/if}
            {#if utilityTabItems.length > 1}
              <div class="utility-tabs-bar">
                <Tabs
                  items={utilityTabItems}
                  value={activeUtilityTabId}
                  variant="pills"
                  compact
                  label="Career detail panels"
                  onchange={selectUtilityTab}
                />
              </div>
            {/if}
          </header>

          <div class="utility-body">
            {#if activeUtilityTabId === 'scenario' && career.scenarioTracker}
              <ScenarioTrackerPanel
                tracker={career.scenarioTracker}
                scenarioImage={career.scenarioImage}
              />
            {:else if activeUtilityTabId === 'goals'}
              {@render schedule()}
            {:else}
              <div data-part="pace">{@render paceIntelContent()}</div>
            {/if}
          </div>
        </section>
      {/snippet}

      {#snippet deckView(part?: HudPart)}
        {@const slot = cardSlot(part)}
        {@const show = {
          ...docked.hud.show,
          staff: part ? part === 'staff' : docked.hud.show.staff,
          fanFest: part ? part === 'fanFest' : docked.hud.show.fanFest
        }}
        {@const layout = part && display.cards[part]?.stacked ? 'strip' : 'list'}
        <CareerDeckBar
          hud={part ? { ...display.hud, show, deck: layout, hideMaxed: false } : docked.hud}
          bare={part !== undefined}
          withoutSlots={part ? undefined : withoutSlots}
          numbers={display.numbers}
          partners={part
            ? career.deckPartners.filter((partner) =>
                slot
                  ? !partner.isSpecialNpc && partner.slot === slot
                  : part === 'staff' && partner.isSpecialNpc
              )
            : career.deckPartners}
          highlightedFacility={previewFacility}
          {selectedPartnerSlot}
          {hoveredPartnerSlot}
          {eventBondPreview}
          deckBonuses={career.deckBonuses}
          akikawaFanFest={slot ? null : career.akikawaFanFest}
          onhidemaxedchange={(hideMaxed) => changeHud({ hideMaxed })}
          onhoverpartner={(slot) => (hoveredPartnerSlot = slot)}
          onselectpartner={handleSelectPartner}
        />
      {/snippet}

      {#snippet supportDeck()}
        {@render deckView()}
      {/snippet}

      {#snippet scenario()}
        {#if career.scenarioTracker}
          <ScenarioTrackerPanel
            tracker={career.scenarioTracker}
            scenarioImage={career.scenarioImage}
          />
        {/if}
      {/snippet}

      {#snippet paceIntelContent()}
        <CareerPaceIntel
          {career}
          showRecommendation={display.rows.recommendation}
          showEvScore={display.rows.evScore}
          {paceStatus}
          {turnActionSummary}
          {liveSparkReadiness}
          wantedBlueCount={storedSparkTargets.wantedBlueStats.length}
          onshowsparks={() => (skillsPanelMode = 'sparks')}
        />
      {/snippet}

      {#snippet sparksSubbarRightContent()}
        {#if liveSparkReadiness}
          <CareerSparkTargets
            readiness={liveSparkReadiness}
            targets={storedSparkTargets}
            targetCount={sparkTargetCount}
            popoverOpen={sparkTargetsPopoverOpen}
            onpopoverchange={(open) => (sparkTargetsPopoverOpen = open)}
            onprioritychange={handleSparkPriorityChange}
            ontoggleblue={toggleSparkBlueTarget}
            ontogglepink={toggleSparkPinkTarget}
            ontogglewhite={toggleSparkWhiteSkillTarget}
            iswhitetargeted={(skillId) => isWhiteSkillTargeted(skillId, liveSparkReadiness)}
            onclear={clearSparkTargets}
          />
        {/if}
      {/snippet}

      {#snippet sparksReadinessContent()}
        {#if liveSparkReadiness}
          <CareerSparkReadiness
            readiness={liveSparkReadiness}
            ratingFloor={career.ratingFloor}
            wantedBlueStats={storedSparkTargets.wantedBlueStats}
            {activeLoopPreset}
            effectiveBucket={effectiveMidSparksBucket}
            bucketOptions={midSparksBucketOptions}
            coreItems={activePresetCoreItems}
            flexItems={activePresetFlexItems}
            onbucketchange={(bucket) => (midSparksBucket = bucket)}
          />
        {/if}
      {/snippet}

      {#snippet turnFooter()}
        <CareerTurnFooter
          {career}
          showCounters={docked.footer.counters}
          showLevels={docked.footer.levels}
          {showFanWarning}
          {nextFanCheckWarning}
          {showInspirationTimer}
          {showInspirationHistory}
          {availableInspirationTurns}
          {shownInspirationTurn}
          ontoggleinspiration={toggleInspirationTurn}
        />
      {/snippet}

      {#snippet footerView(part?: HudPart)}
        <CareerTurnFooter
          {career}
          showCounters={!part || part === 'counters'}
          showLevels={!part || part === 'levels'}
          showFanWarning={(!part || part === 'fanCheck') && nextFanCheckWarning !== null}
          {nextFanCheckWarning}
          showInspirationTimer={!part || part === 'inspiration'}
          {showInspirationHistory}
          {availableInspirationTurns}
          {shownInspirationTurn}
          ontoggleinspiration={toggleInspirationTurn}
        />
      {/snippet}

      {#snippet partView(part: HudPart)}
        {@const stat = CAREER_STAT_KEYS.find((key) => key === part)}
        {@const offerKey = offerStat(part)}
        {@const offer = career.facilities.find((column) => column.statKey === offerKey)}
        {#if stat}
          {@render statView(stat, true)}
        {:else if !isPartAvailable(part)}
          <span class="unavailable-part">{partNames[part] ?? partDefinition(part).label}</span>
        {:else if offer}
          {@render trainingView({ offer })}
        {:else if part === 'actions' || part === 'raceCallout'}
          {@render trainingView(part)}
        {:else if partDefinition(part).panel === 'deck'}
          {@render deckView(part)}
        {:else if part === 'learned'}
          <div
            style:--learned-icon-size={`${display.cards.skills?.learnedIconSize ?? DEFAULT_SKILL_IMAGES.learnedIconSize}px`}
          >
            <CareerLearnedSkills skills={career.learnedSkills} />
          </div>
        {:else if part === 'pace'}
          <div class="utility-body">{@render paceIntelContent()}</div>
        {:else if partDefinition(part).panel === 'footer'}
          {@render footerView(part)}
        {:else if isHeaderReading(part)}
          {@render headerView(part)}
        {/if}
      {/snippet}

      {#snippet blockPreview(block: BuiltInBlock)}
        <div
          class="career-cockpit-frame preview"
          data-highlight={display.look.highlight}
          style={lookStyle(display.look)}
        >
          {#if isHudPart(block)}
            {@render partView(block)}
          {:else if block === 'timeline'}
            {@render timeline()}
          {:else if block === 'training'}
            {@render trainingOffers()}
          {:else if block === 'skills'}
            {@render skillPlanner()}
          {:else if block === 'deck'}
            {@render supportDeck()}
          {:else if block === 'scenario'}
            {@render scenario()}
          {:else if block === 'details'}
            <section class="utility-panel">
              <header class="utility-head hud-panel-head"><h3>Schedule</h3></header>
              <div class="utility-body">{@render schedule()}</div>
            </section>
          {:else if block === 'footer'}
            {@render footerView()}
          {:else if block === 'setup'}
            {@render activeSetup()}
          {:else if block === 'spotlight'}
            <span class="unavailable-part">Opens for events and races</span>
          {/if}
        </div>
      {/snippet}

      {#snippet widgetCell(widget: HudWidget)}
        <WidgetPanel
          {widget}
          dataJson={widgetDataJson}
        />
      {/snippet}

      <TrainingLayout
        layout={stageLayout}
        cards={display.cards}
        backdrop={display.look.backdrop}
        hudScale={display.look.scale}
        selected={selectedBlock}
        onselect={onSelectBlock}
        names={partNames}
        widgets={display.widgets}
        {widgetCell}
        draw={blockPreview}
        parts={visibleParts}
        partCell={partView}
        headerWithoutStats={visibleStats.length === 0}
        order={display.order}
        editing={arrangingPanels}
        grid={display.grids[stageLayout]}
        measured={measuredGrid}
        onedit={editLayout}
        summaries={{
          header: panels.timeline ? career.calendarLabel : `T${career.turn}/${career.maxTurns}`,
          timeline: `T${career.turn}/${career.maxTurns}`,
          setup: activeCareerSetup?.name,
          training: display.rows.recommendation ? turnActionSummary?.label : undefined,
          skills: `${career.skillPoints} SP`,
          spotlight: activeEventView ? 'Event' : 'Race preview',
          deck: `${career.deckPartners.length} supports`,
          scenario: career.scenarioName,
          details: activeUtilityTitle,
          footer: docked.footer.counters ? `${career.runCounters.races} races` : undefined
        }}
        ongridchange={changeGrid}
        onhide={(block) => onChangeLayout(setBlockVisible(display, block, false, stageLayout))}
        oncancel={onEscapeLayout}
        blocks={{
          header: turnHeader,
          timeline: panels.timeline ? timeline : undefined,
          setup: panels.setup && showActiveSetupStrip ? activeSetup : undefined,
          training: panels.training && hasDockedOffers ? trainingOffers : undefined,
          skills: panels.skills ? skillPlanner : undefined,
          spotlight: activeEventView || visibleRacePreview ? spotlight : undefined,
          deck: panels.deck && hasDockedSupports ? supportDeck : undefined,
          scenario: showScenario ? scenario : undefined,
          details: utilityTabItems.length > 0 ? detailsPanel : undefined,
          footer: showFooter ? turnFooter : undefined
        }}
      />
    </div>
  {/if}
</div>

<style>
  @import './career-helper.css';
</style>
