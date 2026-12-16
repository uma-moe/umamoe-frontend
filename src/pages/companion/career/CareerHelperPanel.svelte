<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import AptitudeGrid from '@/components/game/AptitudeGrid.svelte';
  import CareerDeckBar from '@/components/game/CareerDeckBar.svelte';
  import CareerEndSkillBuyView from '@/components/game/CareerEndSkillBuyView.svelte';
  import CareerEventCard from '@/components/game/CareerEventCard.svelte';
  import CareerInspirationCard from '@/components/game/CareerInspirationCard.svelte';
  import CareerPreRaceCard from '@/components/game/CareerPreRaceCard.svelte';
  import CareerSparkRerollCard from '@/components/game/CareerSparkRerollCard.svelte';
  import CareerSpPlannerCard from '@/components/game/CareerSpPlannerCard.svelte';
  import CareerStatCell from '@/components/game/CareerStatCell.svelte';
  import CareerTimelineStrip from '@/components/game/CareerTimelineStrip.svelte';
  import CareerTurnHeader from '@/components/game/CareerTurnHeader.svelte';
  import LoopPresetPicker from '@/components/game/LoopPresetPicker.svelte';
  import FacilityTrainingTable, {
    type GainDisplayMode
  } from '@/components/game/FacilityTrainingTable.svelte';
  import TrainingLayout from './display/TrainingLayout.svelte';
  import WidgetPanel from './widgets/WidgetPanel.svelte';
  import { buildWidgetData } from './widgets/widget-data';
  import type { HudWidget } from './widgets/widget';
  import { hasSplitStats, type TrainingGrid } from './display/training-grid';
  import { usesCompactTrainingLayout } from './display/training-layout';
  import { hideTrainingBlock, type TrainingDisplay } from './display/training-display';
  import ScenarioTrackerPanel from '@/components/game/ScenarioTrackerPanel.svelte';
  import ScheduleCountdown from '@/components/game/ScheduleCountdown.svelte';
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';
  import Tabs, { type TabItem } from '@/components/navigation/Tabs.svelte';
  import { copyText } from '@/lib/clipboard';
  import { CAREER_STAT_KEYS, type CareerStatKey } from '@/components/game/career-types';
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
  import type { LiveCareerEventPayload, LiveSkillPayload } from '../companion-live-state';
  import { companionRepository, type AnalyticsRollupEntry } from '../companion-repository';
  import type { CompanionStageLayout } from '../companion-scale';
  import CompanionIntegrationsBar from '../CompanionIntegrationsBar.svelte';
  import PreCareerPrepPanel, { type DemoLaunchTarget } from './PreCareerPrepPanel.svelte';
  import { fetchPaceScenarios, type PaceScenario } from '@/pages/training/turn-pace';
  import {
    buildCareerBuildCodePayload,
    buildCareerCmMetaUrl,
    buildCareerOptimizerUrl,
    buildCareerSimulatorHandoff,
    buildCareerSimulatorUma,
    buildLiveCareerViewModel,
    extractPacketWinSaddleIds,
    resolveNpcInfo,
    SAMPLE_CAREER_PACKET,
    SAMPLE_CAREER_TURN,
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
  import {
    decodeChoiceRewardOptions,
    loadLocalAssetIndex,
    loadLocalEventEffectsCache,
    loadLocalMasterCatalog,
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
  import { describeTurnAction } from './turn-action/turn-action';

  interface Props {
    session: CompanionBridgeSession;
    display: TrainingDisplay;
    editingLayout: boolean;
    onToggleLayout: () => void;
    onChangeLayout: (next: TrainingDisplay) => void;
    onResetLayout: () => void;
    onCancelLayout: () => void;
    onCustomizeTraining: () => void;
    onEditWidgets: (getData: () => string) => void;
    accountId: string;
    stageLayout?: CompanionStageLayout;
    onOpenSetup?: () => void;
    onOpenCareerSetup?: (step?: SetupStepId, draft?: SetupUmaRecord) => void;
    onCockpitActiveChange?: (active: boolean) => void;
    onCareerEndViewChange?: (view: 'reroll' | 'finish' | null) => void;
  }

  let {
    session,
    display,
    editingLayout,
    onToggleLayout,
    onChangeLayout,
    onResetLayout,
    onCancelLayout,
    onCustomizeTraining,
    onEditWidgets,
    accountId,
    stageLayout = 'wide',
    onOpenSetup,
    onOpenCareerSetup,
    onCockpitActiveChange,
    onCareerEndViewChange
  }: Props = $props();

  const GAIN_STORAGE_KEY = 'uma:companion-gain-mode';
  const HIDE_MAXED_STORAGE_KEY = 'uma:companion-hide-maxed';

  function loadStoredGainMode(): GainDisplayMode {
    if (typeof localStorage === 'undefined') return 'compensated';
    try {
      const raw = localStorage.getItem(GAIN_STORAGE_KEY);
      if (raw === 'raw' || raw === 'compensated' || raw === 'both') return raw;
    } catch {
      return 'compensated';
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
  let paceStatus = $state<'loading' | 'ready' | 'error'>('loading');
  let scenarioBenchmarks = $state.raw<ReadonlyMap<number, PaceScenario>>(new Map());

  type SecondaryUtilityTab = 'goals' | 'scenario' | 'pace';
  let utilityTab = $state<SecondaryUtilityTab>('goals');
  let userPickedUtilityTab = $state(false);
  let skillsPanelMode = $state<'hints' | 'buy' | 'sparks'>('hints');

  const SPARK_PRIORITY_OPTIONS = [
    { value: 'balanced', label: 'Balanced' },
    { value: 'blue', label: 'Blue' },
    { value: 'pink', label: 'Pink' },
    { value: 'whites', label: 'Whites' }
  ];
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

  type SampleSparkStage = 'initial' | 'reroll1' | 'reroll2';
  type SampleDemoPage = 'turn' | 'finish' | 'sparks';

  const sparkPreviewModeOptions = [
    { value: 'initial', label: 'Roll 0' },
    { value: 'reroll1', label: 'Reroll 1/3' },
    { value: 'reroll2', label: 'Reroll 2/3' }
  ];

  const samplePageOptions = [
    { value: 'turn', label: 'Mid-Career', short: 'Run' },
    { value: 'finish', label: '1. Career Finish', short: 'Finish' },
    { value: 'sparks', label: '2. Spark Reroll', short: 'Sparks' }
  ];

  let previewSample = $state(false);
  let sampleDemoPage = $state<SampleDemoPage>('turn');
  let previewSampleEvent = $state(false);
  let previewSamplePreRace = $state(false);
  let previewSampleRerollStage = $state<SampleSparkStage>('reroll2');
  const sampleRacePreview = buildSampleCareerRacePreview();
  let dismissedRacePreviewCaptureId = $state<string | null>(null);
  let lastRacePreviewCaptureId = $state<string | null>(null);
  let lastRacePreviewPlayerStyle = $state<number | null>(null);
  let preRaceStyleOverride = $state<number | null>(null);
  let preRaceTargetRankOverride = $state<number | null>(null);
  let preRaceForceSkillScan = $state(false);
  let preRaceAnalysis = $state.raw<PreRaceAnalysisResult | null>(null);
  let preRaceLoading = $state(false);
  let preRaceError = $state('');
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
  let gainMode = $state<GainDisplayMode>(loadStoredGainMode());
  const visibleStats = $derived(
    CAREER_STAT_KEYS.filter((key) => display.header.stats && display.stats[key])
  );
  const statsDetached = $derived(hasSplitStats(display.grids[stageLayout]));
  const panels = $derived(display.panels);
  let hideMaxed = $state(loadStoredHideMaxed());
  let spStrategy = $state<SpPlannerStrategy>('rating');
  let spSort = $state<SpPlannerSort>('efficiency');
  let userPickedSpSort = $state(false);
  let explorerPointsBySkillId = $state.raw<ReadonlyMap<number, SkillPoint> | null>(null);
  let lockedSkillIds = $state.raw<Set<number>>(new Set());
  let avoidedSkillIds = $state.raw<Set<number>>(new Set());
  let dismissedInspirationTurns = $state.raw<Set<number>>(new Set());
  let reopenedInspirationTurn = $state<number | null>(null);
  let manualFinalBuy = $state(false);
  let dismissedFinalBuy = $state(false);
  let enteredPreCompleteThisRun = $state(false);
  let preShopSkillIds = $state.raw<Set<number> | null>(null);
  let lastRunKey = $state('');
  let lastObservedPhase = $state<string | null>(null);
  let lastHomePacketKey = $state<string | null>(null);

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
      const sampleParam = params.get('sample');
      if (!hasLiveCareer) {
        if (sampleParam === 'finish') {
          previewSample = true;
          sampleDemoPage = 'finish';
        } else if (sampleParam === 'sparks') {
          previewSample = true;
          sampleDemoPage = 'sparks';
        } else if (sampleParam === '1') {
          previewSample = true;
          sampleDemoPage = 'turn';
        }
      }
    }
    const timer = setTimeout(() => {
      if (!localCatalog) loadRemoteCatalogFallback();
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

  $effect(() => {
    if (hasLiveCareer && previewSample) {
      previewSample = false;
      sampleDemoPage = 'turn';
      previewSampleEvent = false;
      previewSampleRerollStage = 'reroll2';
    }
  });

  const isSampleFinishDemo = $derived(
    !hasLiveCareer && previewSample && sampleDemoPage === 'finish'
  );
  const isSampleSparksDemo = $derived(
    !hasLiveCareer && previewSample && sampleDemoPage === 'sparks'
  );

  const activeScenarioId = $derived(
    hasLiveCareer
      ? (session.livePacket?.scenario_id ?? session.liveTurn?.scenario_id ?? 1)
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
        : previewSample
          ? isSampleFinishDemo
            ? DEMO_FINISH_CAREER_TURN
            : SAMPLE_CAREER_TURN
          : null,
      packet: hasLiveCareer
        ? session.livePacket
        : previewSample
          ? isSampleFinishDemo
            ? DEMO_FINISH_CAREER_PACKET
            : SAMPLE_CAREER_PACKET
          : null,
      catalog: finishDemoCatalog,
      benchmarks,
      scenarioBenchmark: scenarioBenchmarks.get(activeScenarioId) ?? null,
      turnHistory: hasLiveCareer ? session.liveTurnHistory : [],
      skillShopOverlay: hasLiveCareer ? session.liveSkillShopOverlay : null,
      isSample: !hasLiveCareer && previewSample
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
    if (hinted > 0) return `${learned}/${coreTotal} core, ${hinted} hinted`;
    return `${learned}/${coreTotal} core`;
  });

  const effectiveMidSparksBucket = $derived<'core' | 'flex'>(
    midSparksBucket === 'flex' && activePresetFlexItems.length > 0 ? 'flex' : 'core'
  );

  const midSparksBucketOptions = $derived.by(() => {
    const opts: Array<{ value: string; label: string }> = [
      { value: 'core', label: `Core (${activePresetCoreItems.length})` }
    ];
    if (activePresetFlexItems.length > 0) {
      opts.push({ value: 'flex', label: `Flex (${activePresetFlexItems.length})` });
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

  function readinessBadgeTone(
    label: LiveSparkReadiness['readinessLabel']
  ): 'success' | 'accent' | 'warning' | 'neutral' {
    if (label === 'Ready') return 'success';
    if (label === 'On Track') return 'accent';
    if (label === 'Needs Work') return 'warning';
    return 'neutral';
  }

  function scenarioMatchLabel(match: LiveSparkReadiness['scenarioFit']['loopMatch']): string {
    if (match === 'ideal') return 'Ideal';
    if (match === 'good') return 'Good';
    return 'Off-path';
  }

  function loopTierLabel(tier: 'core' | 'high' | 'situational'): string {
    if (tier === 'core') return 'Core';
    if (tier === 'high') return 'High';
    return 'Sit';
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
    onCockpitActiveChange?.(Boolean((career && spPlan) || activeFactorsView));
    const endView = isEndBuyOpen ? 'finish' : null;
    onCareerEndViewChange?.(activeFactorsView ? 'reroll' : endView);
  });

  $effect(() => {
    const runKey = career ? `${career.cardId}:${career.scenarioId}` : '';
    const turnNum = career?.turn ?? 0;
    if (runKey !== lastRunKey || (turnNum > 0 && turnNum <= 1 && lastRunKey !== '')) {
      lastRunKey = runKey;
      dismissedInspirationTurns = new Set();
      reopenedInspirationTurn = null;
      manualFinalBuy = false;
      dismissedFinalBuy = false;
      enteredPreCompleteThisRun = false;
      preShopSkillIds = null;
      lastObservedPhase = null;
      lastHomePacketKey = null;
    }
  });

  $effect(() => {
    const phase = session.livePhase?.phase ?? null;
    if (phase !== lastObservedPhase) {
      lastObservedPhase = phase;
      if (phase === 'pre_complete') {
        enteredPreCompleteThisRun = true;
        dismissedFinalBuy = false;
      } else if (phase === 'skills_shop') {
        dismissedFinalBuy = false;
      } else if (phase === 'training') {
        manualFinalBuy = false;
        dismissedFinalBuy = false;
      }
    }
  });

  $effect(() => {
    const pkt = session.livePacket;
    if (pkt && pkt.kind === 'home') {
      const key = `${pkt.capture_id}:${pkt.turn}:${pkt.card_id}`;
      if (key !== lastHomePacketKey) {
        const hadPrev = lastHomePacketKey !== null;
        lastHomePacketKey = key;
        if (
          hadPrev &&
          session.livePhase?.phase !== 'pre_complete' &&
          session.livePhase?.phase !== 'skills_shop'
        ) {
          manualFinalBuy = false;
          dismissedFinalBuy = false;
        }
      }
    }
  });

  const availableInspirationTurns = $derived.by<number[]>(() => {
    if (!hasLiveCareer || !career) return [];
    const out: number[] = [];
    for (const targetTurn of [31, 55]) {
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

  const shownInspirationTurn = $derived.by<number | null>(() => {
    if (!career || availableInspirationTurns.length === 0) return null;
    if (
      reopenedInspirationTurn !== null &&
      availableInspirationTurns.includes(reopenedInspirationTurn)
    ) {
      return reopenedInspirationTurn;
    }
    if (
      (career.turn === 31 || career.turn === 55) &&
      availableInspirationTurns.includes(career.turn) &&
      !dismissedInspirationTurns.has(career.turn)
    ) {
      return career.turn;
    }
    return null;
  });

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
    const next = new Set(dismissedInspirationTurns);
    next.add(turnToDismiss);
    dismissedInspirationTurns = next;
    if (reopenedInspirationTurn === turnToDismiss) {
      reopenedInspirationTurn = null;
    }
  }

  function toggleInspirationTurn(targetTurn: number): void {
    if (shownInspirationTurn === targetTurn) {
      dismissInspiration(targetTurn);
    } else {
      reopenedInspirationTurn = targetTurn;
    }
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

  $effect(() => {
    if (!panels.deck) {
      selectedPartnerSlot = null;
      hoveredPartnerSlot = null;
    }

    if (!panels.training) {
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
      const base = gainMode === 'raw' ? selectedColumn.rawGains : selectedColumn.compensatedGains;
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
    session.liveRacePreview ??
      (!hasLiveCareer && previewSample && sampleDemoPage === 'turn' && previewSamplePreRace
        ? sampleRacePreview
        : null)
  );

  const visibleRacePreview = $derived(
    panels.preRace &&
      activeRacePreview &&
      activeRacePreview.capture_id !== dismissedRacePreviewCaptureId
      ? activeRacePreview
      : null
  );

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
    const captureId = activeRacePreview?.capture_id ?? null;
    const liveStyle =
      activeRacePreview?.runners[activeRacePreview.player_index]?.running_style ?? null;
    if (captureId !== lastRacePreviewCaptureId) {
      lastRacePreviewCaptureId = captureId;
      lastRacePreviewPlayerStyle = liveStyle;
      preRaceStyleOverride = null;
      preRaceTargetRankOverride = null;
      preRaceForceSkillScan = false;
      preRaceError = '';
      if (!captureId) {
        preRaceAnalysis = null;
        preRaceLoading = false;
      }
    } else if (liveStyle !== lastRacePreviewPlayerStyle) {
      lastRacePreviewPlayerStyle = liveStyle;
      preRaceStyleOverride = null;
    }
  });

  $effect(() => {
    const preview = visibleRacePreview;
    if (!preview) {
      preRaceAnalysis = null;
      preRaceLoading = false;
      preRaceError = '';
      return;
    }

    const isLivePreview = Boolean(session.liveRacePreview);
    const courseId = resolveCourseIdForPreview(preview, activeCatalog.racePrograms);
    const selectedStyle = preRaceSelectedStyle;
    const targetRank = preRaceTargetRank;
    const goalRankTarget = preRaceGoalRankTarget;
    const spBudget = career?.skillPoints ?? 540;
    const hasFastLearner = career?.hasFastLearner ?? false;
    const learnedSkills = career?.learnedSkills ?? [];
    const skillHints = career?.skillHints ?? [];
    const livePlayerSkills = preRaceLivePlayerSkills;
    const forceSkillScan = preRaceForceSkillScan;

    if (
      !isLivePreview &&
      preRaceStyleOverride === null &&
      preRaceTargetRankOverride === null &&
      !forceSkillScan
    ) {
      preRaceAnalysis = buildSamplePreRaceAnalysis(preview, spBudget, {
        targetRank,
        goalRankTarget,
        runningStyle: selectedStyle
      });
      preRaceLoading = false;
      preRaceError = '';
      return;
    }

    const skillSig = [
      ...livePlayerSkills.map((s) => `${s.skill_id}:${s.level}`),
      '|',
      ...skillHints.map((h) => `${h.skillId}:${h.hintLevel}`)
    ].join(',');
    const cacheKey = `${careerRacePreviewFingerprint(preview)}|${courseId}|${selectedStyle}|${targetRank}|${goalRankTarget ?? 0}|${spBudget}|${hasFastLearner ? 1 : 0}|${forceSkillScan ? 1 : 0}|${skillSig}`;

    const cached = preRaceCache.get(cacheKey);
    if (cached) {
      preRaceAnalysis = cached;
      preRaceLoading = false;
      preRaceError = '';
      return;
    }

    if (!courseId) {
      preRaceError = 'Course metadata is missing for this race program.';
      preRaceLoading = false;
      return;
    }

    const controller = new AbortController();
    preRaceLoading = true;
    preRaceError = '';

    const runAnalysis = () => {
      void runPreRaceAnalysis({
        preview,
        simulator: preRaceSimulator,
        courseId,
        runningStyleOverride: selectedStyle,
        targetRank,
        goalRankTarget,
        spBudget,
        hasFastLearner,
        learnedSkills,
        skillHints,
        livePlayerSkills,
        skillsCatalog: activeCatalog.skills,
        forceSkillScan,
        signal: controller.signal
      })
        .then((result) => {
          if (controller.signal.aborted) return;
          preRaceCache.set(cacheKey, result);
          if (preRaceCache.size > 24) {
            const oldest = preRaceCache.keys().next().value;
            if (oldest) preRaceCache.delete(oldest);
          }
          preRaceAnalysis = result;
          preRaceError = '';
        })
        .catch((reason: unknown) => {
          if (controller.signal.aborted) return;
          if (!isLivePreview) {
            preRaceAnalysis = buildSamplePreRaceAnalysis(preview, spBudget, {
              targetRank,
              goalRankTarget,
              runningStyle: selectedStyle
            });
            preRaceError = '';
            return;
          }
          preRaceError =
            reason instanceof Error ? reason.message : 'Could not run the 100-race simulation.';
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            preRaceLoading = false;
          }
        });
    };

    const debounceMs = preview.stage === 'projected' ? 400 : 120;
    const timer = setTimeout(() => {
      if (!controller.signal.aborted) runAnalysis();
    }, debounceMs);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  });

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
      previewSampleRerollStage === 'reroll1'
        ? {
            ...DEMO_SPARK_FACTORS_BASE,
            candidate_factors: [...DEMO_SPARK_FACTORS_REROLL1],
            reroll_count: 1,
            max_reroll_count: 3,
            stage: 'reroll' as const
          }
        : previewSampleRerollStage === 'reroll2'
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

  const endBuyAutoActive = $derived(
    hasLiveCareer &&
      Boolean(career) &&
      !activeFactorsView &&
      session.livePhase?.phase !== 'complete' &&
      !dismissedFinalBuy &&
      (session.livePhase?.phase === 'pre_complete' ||
        (session.livePhase?.phase === 'skills_shop' &&
          ((career?.turn ?? 0) >= (career?.maxTurns ?? 78) || enteredPreCompleteThisRun)))
  );

  const isEndBuyOpen = $derived(
    Boolean(career && spPlan) &&
      !activeFactorsView &&
      session.livePhase?.phase !== 'complete' &&
      (isSampleFinishDemo || manualFinalBuy || endBuyAutoActive)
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
    Boolean(career) &&
      !activeFactorsView &&
      session.livePhase?.phase !== 'complete' &&
      ((career?.turn ?? 0) >= (career?.maxTurns ?? 78) - 6 || isEndBuyOpen || endBuyAutoActive)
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
          : previewSample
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
    previewSample = true;
    if (target === 'pre-race') {
      sampleDemoPage = 'turn';
      previewSamplePreRace = true;
      dismissedRacePreviewCaptureId = null;
    } else if (target === 'finish') {
      sampleDemoPage = 'finish';
      previewSamplePreRace = false;
    } else if (target === 'sparks') {
      sampleDemoPage = 'sparks';
      previewSamplePreRace = false;
    } else {
      sampleDemoPage = 'turn';
      previewSamplePreRace = false;
    }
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

  function saveGainMode(next: GainDisplayMode): void {
    gainMode = next;
    try {
      localStorage.setItem(GAIN_STORAGE_KEY, next);
    } catch {
      return;
    }
  }

  function saveHideMaxed(next: boolean): void {
    hideMaxed = next;
    try {
      localStorage.setItem(HIDE_MAXED_STORAGE_KEY, String(next));
    } catch {
      return;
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

  const compactLayout = $derived(
    !editingLayout &&
      !display.grids[stageLayout] &&
      !display.widgets.some((widget) => widget.visible) &&
      usesCompactTrainingLayout(stageLayout, display.order)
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

    if (panels.pace) items.push({ id: 'pace', label: 'Pace' });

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

  const showFanWarning = $derived(display.footer.fans && nextFanCheckWarning !== null);
  const showInspirationHistory = $derived(
    panels.inspiration && availableInspirationTurns.length > 0
  );
  const showInspirationTimer = $derived(
    display.footer.inspiration &&
      (career?.nextInspirationTurnsUntil != null || showInspirationHistory)
  );

  const showFooter = $derived(
    display.footer.counters || display.footer.levels || showFanWarning || showInspirationTimer
  );

  function changeGrid(grid: TrainingGrid) {
    onChangeLayout({ ...display, grids: { ...display.grids, [stageLayout]: grid } });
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
  class:is-spark-fullscreen={Boolean(activeFactorsView || isEndBuyOpen)}
>
  {#if activeFactorsView}
    {#if activeFactorsView.isSample}
      <div class="career-sample-bar spark-demo">
        <span>Demo Mode</span>
        <div class="career-sample-actions">
          <div class="sample-mode-swap">
            <SegmentedControl
              label="Companion demo page"
              compact
              options={samplePageOptions}
              value={sampleDemoPage}
              onchange={(next) => (sampleDemoPage = next as SampleDemoPage)}
            />
          </div>
          <div class="sample-mode-swap">
            <SegmentedControl
              label="Spark preview stage"
              compact
              options={sparkPreviewModeOptions}
              value={previewSampleRerollStage}
              onchange={(next) => (previewSampleRerollStage = next as SampleSparkStage)}
            />
          </div>
          <Button
            variant="secondary"
            size="sm"
            onclick={() => {
              previewSample = false;
              sampleDemoPage = 'turn';
              previewSampleEvent = false;
              previewSampleRerollStage = 'reroll2';
            }}
          >
            Exit Demo
          </Button>
        </div>
      </div>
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
      priorFactorRolls={activeFactorsView.isSample && previewSampleRerollStage === 'reroll2'
        ? [{ step: 0, label: 'Original', factorIds: DEMO_SPARK_FACTORS_BASE.factors }]
        : []}
      isSample={activeFactorsView.isSample}
    />
  {:else if isEndBuyOpen && career && spPlan}
    {#if career.isSample}
      <div class="career-sample-bar">
        <span>Demo Mode</span>
        <div class="career-sample-actions">
          <div class="sample-mode-swap">
            <SegmentedControl
              label="Companion demo page"
              compact
              options={samplePageOptions}
              value={sampleDemoPage}
              onchange={(next) => (sampleDemoPage = next as SampleDemoPage)}
            />
          </div>
          <Button
            variant="secondary"
            size="sm"
            onclick={() => {
              previewSample = false;
              sampleDemoPage = 'turn';
              previewSampleEvent = false;
              previewSampleRerollStage = 'reroll2';
            }}
          >
            Exit Demo
          </Button>
        </div>
      </div>
    {/if}

    <CareerEndSkillBuyView
      {career}
      plan={effectiveSpPlan ?? spPlan}
      ratingFloor={career.ratingFloor}
      stats={career.stats}
      rawAptitudes={career.rawAptitudes}
      learnedSkills={career.learnedSkills}
      skillHints={career.skillHints}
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
          dismissedRacePreviewCaptureId = visibleRacePreview.capture_id;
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
      <div class="career-sample-bar">
        <span>Demo Mode</span>
        <div class="career-sample-actions">
          <div class="sample-mode-swap">
            <SegmentedControl
              label="Companion demo page"
              compact
              options={samplePageOptions}
              value={sampleDemoPage}
              onchange={(next) => (sampleDemoPage = next as SampleDemoPage)}
            />
          </div>
          {#if panels.preRace}
            <Button
              variant={previewSamplePreRace ? 'primary' : 'secondary'}
              size="sm"
              onclick={() => {
                previewSamplePreRace = !previewSamplePreRace;
                if (previewSamplePreRace) dismissedRacePreviewCaptureId = null;
              }}
            >
              {previewSamplePreRace ? 'Hide Pre-Race' : 'Preview Pre-Race'}
            </Button>
          {/if}
          {#if panels.events}
            <Button
              variant={previewSampleEvent ? 'primary' : 'secondary'}
              size="sm"
              onclick={() => (previewSampleEvent = !previewSampleEvent)}
            >
              {previewSampleEvent ? 'Hide Event' : 'Preview Event'}
            </Button>
          {/if}
          <Button
            variant="secondary"
            size="sm"
            onclick={() => {
              previewSample = false;
              sampleDemoPage = 'turn';
              previewSampleEvent = false;
              previewSamplePreRace = false;
              previewSampleRerollStage = 'reroll2';
            }}
          >
            Exit Demo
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

    {#if activeInspirationEvaluation}
      <CareerInspirationCard
        evaluation={activeInspirationEvaluation}
        availableTurns={availableInspirationTurns}
        selectedTurn={shownInspirationTurn ?? activeInspirationEvaluation.turn}
        onselectturn={(t) => (reopenedInspirationTurn = t)}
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

    <div class="career-cockpit-frame">
      {#snippet turnActions()}
        {#if editingLayout}
          <Button
            icon="grid"
            size="sm"
            variant="secondary"
            onclick={() => onEditWidgets(() => widgetDataJson)}
          >
            Widgets
          </Button>
          <Button
            icon="eye"
            size="sm"
            variant="secondary"
            onclick={onCustomizeTraining}
          >
            Visibility
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onclick={onCancelLayout}
          >
            Cancel
          </Button>
        {:else if showFinalBuyButton}
          <Button
            variant={isEndBuyOpen ? 'primary' : 'secondary'}
            size="sm"
            onclick={() => {
              if (isEndBuyOpen) {
                manualFinalBuy = false;
                dismissedFinalBuy = true;
              } else {
                dismissedFinalBuy = false;
                manualFinalBuy = true;
              }
            }}
          >
            {isEndBuyOpen ? 'Cockpit' : 'Final Buy'}
          </Button>
        {/if}
        <Button
          icon={editingLayout ? 'check' : 'edit'}
          variant={editingLayout ? 'primary' : 'secondary'}
          size="sm"
          ariaPressed={editingLayout}
          onclick={onToggleLayout}
        >
          {editingLayout ? 'Done' : 'Edit layout'}
        </Button>
        <Menu
          label="Tools"
          ariaLabel="Export and simulator tools"
          menuLabel="Career tools"
          icon="tools"
          items={toolsMenuItems}
          onselect={handleToolSelect}
        />
      {/snippet}

      {#snippet statCell(key: CareerStatKey)}
        {@const index = CAREER_STAT_KEYS.indexOf(key)}
        {@const bar = career.statBars[index]}
        {#if bar}
          <CareerStatCell
            standalone={statsDetached}
            {bar}
            {endingBreakdownSummary}
            projectedDelta={projectedStatDeltas?.[index]}
            projectedRawDelta={projectedRawStatDeltas?.[index]}
            endingBonus={display.header.endingBonus}
          />
        {/if}
      {/snippet}

      {#snippet turnHeader()}
        <CareerTurnHeader
          display={display.header}
          stats={statsDetached ? [] : visibleStats}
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
          actions={editingLayout ? undefined : turnActions}
        />
      {/snippet}
      {#snippet timeline()}
        <CareerTimelineStrip
          turn={career.turn}
          maxTurns={career.maxTurns}
          milestones={career.milestones}
          turnLog={career.turnLog}
        />
      {/snippet}
      {#snippet activeSetup()}
        {#if activeCareerSetup}
          <div
            class="career-active-setup-strip"
            aria-label="Active Career Setup"
          >
            <div class="active-setup-identity">
              <span class="active-setup-tag">Setup</span>
              <strong class="active-setup-name">{activeCareerSetup.name}</strong>
            </div>
            <div class="active-setup-progress">
              {#if activeSetupStatProgress}
                {#each activeSetupStatProgress.items as stat (stat.key)}
                  <span
                    class="active-setup-stat"
                    class:is-met={stat.met}
                    title={`${stat.label}: ${stat.current} / ${stat.target}`}
                  >
                    <span class="active-setup-stat-key">{stat.label}</span>
                    <span class="active-setup-stat-val">{stat.current}/{stat.target}</span>
                  </span>
                {/each}
              {/if}
              {#if activePlannedRaceCount > 0}
                <span class="active-setup-meta">
                  {activePlannedRaceCount} planned {activePlannedRaceCount === 1 ? 'race' : 'races'}
                </span>
              {:else if activeCareerSetup.skillsLabel}
                <span class="active-setup-meta">{activeCareerSetup.skillsLabel}</span>
              {:else if activeCareerSetup.parentsLabel}
                <span class="active-setup-meta">{activeCareerSetup.parentsLabel}</span>
              {/if}
            </div>
            <div class="active-setup-actions">
              {#if onOpenCareerSetup}
                <Button
                  variant="ghost"
                  size="sm"
                  onclick={() => onOpenCareerSetup()}
                >
                  Edit
                </Button>
              {/if}
              <Button
                variant="ghost"
                size="sm"
                onclick={() => {
                  activeCareerSetup = null;
                  saveActiveCareerSetup(null, accountId);
                }}
              >
                Clear
              </Button>
            </div>
          </div>
        {/if}
      {/snippet}
      {#snippet skillPlanner()}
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

      {#snippet trainingOffers()}
        <FacilityTrainingTable
          columns={career.facilities}
          bind:gainMode
          rows={display.rows}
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
          consecutiveRaces={career.consecutiveRaces}
          hasNegativeCondition={career.hasNegativeCondition}
          deckBonuses={career.deckBonuses}
          bestRaceToday={panels.goals ? career.bestRaceToday : null}
          goalRaceToday={panels.goals ? career.goalRaceToday : null}
          turnAction={career.turnAction}
          onselectfacility={handleSelectFacility}
          onhoverfacility={(idx) => (hoveredFacility = idx)}
          ongainmodechange={saveGainMode}
          onopenraces={panels.goals ? () => selectUtilityTab('goals') : undefined}
        />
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
                  dismissedRacePreviewCaptureId = visibleRacePreview.capture_id;
                } else {
                  previewSamplePreRace = false;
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
                if (activeEventView.isSampleEvent) previewSampleEvent = false;
                else session.dismissActiveEvent();
              }}
            />
          {/if}
        </div>
      {/snippet}
      {#snippet detailsPanel()}
        <section
          class="utility-panel"
          aria-label="Career details"
        >
          <header class="utility-head">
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
              <ScheduleCountdown
                races={mergedScheduledRaces}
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
      {/snippet}

      {#snippet supportDeck()}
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
              <span>{career.livePaceJudge.detail}</span>
            </div>
          {:else if paceStatus === 'loading'}
            <span>Loading turn comparisons...</span>
          {:else if paceStatus === 'error'}
            <span>Community turn comparisons are unavailable.</span>
          {:else}
            <span>No comparison for this scenario and turn.</span>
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
            <div
              class="pace-kpi"
              title={career.pace.benchmarkBestScore === null && display.rows.recommendation
                ? turnActionSummary?.reason
                : undefined}
            >
              <span>
                {career.pace.benchmarkBestScore !== null ? 'Best Score' : 'Best Move'}
              </span>
              <strong>
                {#if career.pace.benchmarkBestScore !== null}
                  {career.pace.benchmarkBestScore.toLocaleString('en-US')}
                {:else if display.rows.recommendation && career.turnAction && turnActionSummary}
                  {turnActionSummary.label}
                  {#if display.rows.evScore && career.turnAction.kind === 'train'}
                    ({Math.round(career.turnAction.evScore)})
                  {/if}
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

          {#if liveSparkReadiness}
            {@const bluePct =
              storedSparkTargets.wantedBlueStats.length > 0
                ? liveSparkReadiness.targetBlueHitPct
                : liveSparkReadiness.any3StarBluePct}
            <div
              class="spark-readiness-row"
              aria-label="Live parent spark readiness summary"
            >
              <div class="spark-readiness-head">
                <div class="spark-readiness-inline">
                  <span class="spark-readiness-title">
                    Sparks {liveSparkReadiness.readinessScore}%
                  </span>
                  <span class="spark-readiness-metrics">
                    <strong title="3-star Blue spark odds at current stats">
                      3★ Blue {bluePct.toFixed(1)}%
                    </strong>
                    <span
                      title={`Eligible A/S Pink aptitudes: ${liveSparkReadiness.eligiblePinkKeys.join(', ')}`}
                    >
                      Pink {liveSparkReadiness.pinkPerAptPct}%
                    </span>
                    <span
                      title={`Expected white sparks from ${liveSparkReadiness.whiteCandidateCount} candidates`}
                    >
                      Avg {liveSparkReadiness.expectedWhites}W
                    </span>
                  </span>
                </div>
                <div class="spark-pace-link">
                  <Button
                    variant="ghost"
                    size="sm"
                    onclick={() => (skillsPanelMode = 'sparks')}
                  >
                    Sparks
                  </Button>
                </div>
              </div>
            </div>
          {/if}

          {#if career.aptitudes.length > 0}
            <AptitudeGrid
              items={career.aptitudes}
              layout="rows"
              compact
            />
          {/if}
        </div>
      {/snippet}

      {#snippet sparksSubbarRightContent()}
        {#if liveSparkReadiness}
          {@const r = liveSparkReadiness}
          <div class="spark-subbar-right">
            <div class="targets-popover-wrap">
              <InspectPopover
                label="Target sparks for live readiness and post-career rerolls"
                align="end"
                onopenchange={(open) => {
                  sparkTargetsPopoverOpen = open;
                }}
              >
                {#snippet trigger()}
                  <span
                    class="targets-trigger"
                    class:is-open={sparkTargetsPopoverOpen}
                    class:is-active={sparkTargetCount > 0}
                  >
                    <Icon
                      name="tune"
                      size={12}
                    />
                    <span>
                      {sparkTargetCount > 0 ? `Targets (${sparkTargetCount})` : 'Targets'}
                    </span>
                  </span>
                {/snippet}

                <div class="targets-popover-body">
                  <div class="targets-pop-head">
                    <strong>Spark Targets</strong>
                    <span>Syncs with post-career Spark Reroll</span>
                  </div>

                  <div class="targets-pop-section">
                    <div class="targets-pop-sec-head">
                      <span>Priority</span>
                    </div>
                    <SegmentedControl
                      label="Spark target priority"
                      compact
                      options={SPARK_PRIORITY_OPTIONS}
                      value={storedSparkTargets.priority}
                      onchange={handleSparkPriorityChange}
                    />
                  </div>

                  <div class="targets-pop-section">
                    <div class="targets-pop-sec-head">
                      <span>Blue Stat</span>
                      <span class="targets-pop-hint">20% each</span>
                    </div>
                    <div class="targets-check-list">
                      {#each r.perStatTiers as stat (stat.shortLabel)}
                        {@const statKey = CAREER_STAT_KEYS[stat.statIndex]}
                        <div class="targets-check-row">
                          <div class="targets-check-main">
                            {#if statKey}
                              <img
                                class="targets-stat-icon"
                                src={statIcon(statKey)}
                                alt=""
                                width="12"
                                height="12"
                                decoding="async"
                              />
                            {/if}
                            <Checkbox
                              id={`live-spark-blue-${stat.statIndex}`}
                              checked={storedSparkTargets.wantedBlueStats.includes(stat.statIndex)}
                              label={`${stat.shortLabel} ${stat.value}`}
                              onchange={() => toggleSparkBlueTarget(stat.statIndex)}
                            />
                          </div>
                          <span
                            class="targets-row-meta"
                            class:is-high={stat.threeStarChancePct >= 10}
                            class:is-low={stat.threeStarChancePct === 0}
                          >
                            {stat.threeStarChancePct}% 3★
                          </span>
                        </div>
                      {/each}
                    </div>
                  </div>

                  <div class="targets-pop-section">
                    <div class="targets-pop-sec-head">
                      <span>Pink Aptitude</span>
                      <span class="targets-pop-hint">{r.pinkPerAptPct}% each</span>
                    </div>
                    <div class="targets-pink-flow">
                      {#each r.eligiblePinkKeys as pinkKey (pinkKey)}
                        <Checkbox
                          id={`live-spark-pink-${pinkKey}`}
                          checked={storedSparkTargets.wantedPinkKeys.includes(pinkKey)}
                          label={PINK_APTITUDE_LABELS[pinkKey]}
                          onchange={() => toggleSparkPinkTarget(pinkKey)}
                        />
                      {/each}
                    </div>
                  </div>

                  {#if r.loopSkills.length > 0}
                    <div class="targets-pop-section">
                      <div class="targets-pop-sec-head">
                        <span>Loop Whites</span>
                        <span class="targets-pop-hint">{r.loopSkills.length} tracked</span>
                      </div>
                      <div class="targets-white-scroll">
                        {#each r.loopSkills as entry (entry.skillId)}
                          <div class="targets-check-row">
                            <div class="targets-check-main">
                              <Checkbox
                                id={`live-spark-white-${entry.skillId}`}
                                checked={isWhiteSkillTargeted(entry.skillId, r)}
                                label={entry.name}
                                onchange={() => toggleSparkWhiteSkillTarget(entry.skillId)}
                              />
                            </div>
                            <span class="targets-white-meta">
                              <span class="targets-tier-txt">
                                {loopTierLabel(entry.tier)}
                              </span>
                              {#if entry.status === 'learned'}
                                <span class="targets-hit-star">{entry.procPct}%</span>
                              {/if}
                            </span>
                          </div>
                        {/each}
                      </div>
                    </div>
                  {/if}

                  <div class="targets-pop-foot">
                    <span class="targets-pop-summary">
                      Readiness {r.readinessScore}% ({r.readinessLabel})
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={sparkTargetCount === 0 && storedSparkTargets.loopRole === 'none'}
                      onclick={clearSparkTargets}
                    >
                      Reset
                    </Button>
                  </div>
                </div>
              </InspectPopover>
            </div>

            <div class="spark-role-status">
              <Badge tone={readinessBadgeTone(r.readinessLabel)}>{r.readinessLabel}</Badge>
              <strong class="spark-readiness-score">{r.readinessScore}%</strong>
            </div>
          </div>
        {/if}
      {/snippet}

      {#snippet sparksReadinessContent()}
        {#if liveSparkReadiness}
          {@const r = liveSparkReadiness}
          {@const rankTierLabel =
            career.ratingFloor >= 28800
              ? '28.8k+'
              : career.ratingFloor >= 17500
                ? '17.5k+'
                : '<17.5k'}
          {@const dirtSubLabel = r.dirtEligible
            ? 'A/S Dirt'
            : r.dirtFixNeeded
              ? 'B Dirt fixable'
              : 'No Dirt'}
          {@const coreOrAllSkills = r.loopSkills}
          {@const hitLoopCount = coreOrAllSkills.filter((s) => s.status === 'learned').length}
          {@const hintedLoopCount = coreOrAllSkills.filter((s) => s.status === 'hinted').length}
          <div
            class="spark-readiness-panel"
            aria-label="Mid-career live spark readiness"
          >
            <div class="spark-kpi-strip">
              <div class="spark-kpi-cell">
                <span>3★ Blue</span>
                <strong>
                  {(storedSparkTargets.wantedBlueStats.length > 0
                    ? r.targetBlueHitPct
                    : r.any3StarBluePct
                  ).toFixed(1)}%
                </strong>
                <small>2★+ {r.any2PlusBluePct.toFixed(1)}%</small>
              </div>
              <div class="spark-kpi-cell">
                <span>Pink</span>
                <strong>1/{r.eligiblePinkKeys.length} ({r.pinkPerAptPct}%)</strong>
                <small
                  class:is-good={r.dirtEligible}
                  class:is-warn={r.dirtFixNeeded}
                >
                  {dirtSubLabel}
                </small>
              </div>
              <div class="spark-kpi-cell">
                <span>Whites</span>
                <strong>{r.expectedWhites}W</strong>
                <small>{r.whiteCandidateCount} cand</small>
              </div>
              <div class="spark-kpi-cell">
                <span>Rank</span>
                <strong>
                  {r.rankStarPoolPct[0]}/{r.rankStarPoolPct[1]}/{r.rankStarPoolPct[2]}%
                </strong>
                <small>{rankTierLabel}</small>
              </div>
            </div>

            <div class="spark-stat-strip">
              {#each r.perStatTiers as st (st.statIndex)}
                {@const statKey = CAREER_STAT_KEYS[st.statIndex]}
                <div
                  class="spark-stat-cell"
                  title={st.nextThreshold
                    ? `${st.shortLabel} ${st.value}: ${st.threeStarChancePct}% 3★ tier (need +${st.deficit} for ${st.nextThreshold})`
                    : `${st.shortLabel} ${st.value}: Max 10% 3★ Blue tier (1100+)`}
                >
                  <div class="spark-stat-top">
                    <span class="spark-stat-name">
                      {#if statKey}
                        <img
                          src={statIcon(statKey)}
                          alt=""
                          width="10"
                          height="10"
                          decoding="async"
                        />
                      {/if}
                      <span>{st.shortLabel}</span>
                    </span>
                    <strong class="spark-stat-val">{st.value}</strong>
                  </div>
                  <span class={`spark-stat-odds spark-odds--${st.tier}`}>
                    {st.threeStarChancePct}% 3★
                  </span>
                </div>
              {/each}
            </div>

            {#if r.statNudges.length > 0}
              <div class="spark-nudge-bar">
                <span class="spark-nudge-label">Next</span>
                <div class="spark-nudge-items">
                  {#each r.statNudges.slice(0, 3) as nudge (nudge.statIndex)}
                    <span
                      class="spark-nudge-chip"
                      title={`Reaching ${nudge.target} ${nudge.shortLabel} raises overall 3-star Blue odds by +${nudge.gainPct}%`}
                    >
                      +{nudge.deficit}
                      {nudge.shortLabel} → {nudge.target}
                    </span>
                  {/each}
                </div>
              </div>
            {/if}

            <div class="spark-checklist-block">
              {#if activeLoopPreset.group !== 'general'}
                {@const activePresetItems =
                  effectiveMidSparksBucket === 'flex'
                    ? activePresetFlexItems
                    : activePresetCoreItems}
                {@const hitPresetCount = activePresetItems.filter(
                  (s) => s.status === 'learned'
                ).length}
                {@const hintedPresetCount = activePresetItems.filter(
                  (s) => s.status === 'hinted'
                ).length}
                <div class="spark-section-head">
                  <div class="spark-section-title-row">
                    {#if activePresetFlexItems.length > 0}
                      <SegmentedControl
                        label="Looping skill tier"
                        compact
                        options={midSparksBucketOptions}
                        value={effectiveMidSparksBucket}
                        onchange={(next) => (midSparksBucket = next as 'core' | 'flex')}
                      />
                    {:else}
                      <span>{activeLoopPreset.name} Core</span>
                    {/if}
                  </div>
                  <span class="spark-section-meta">
                    {hitPresetCount}/{activePresetItems.length} learned{#if hintedPresetCount > 0}, {hintedPresetCount}
                      hinted{/if}
                  </span>
                </div>
                <ul class="spark-checklist-list">
                  {#each activePresetItems as entry (`preset-${entry.skillId}`)}
                    <li
                      class="spark-skill-row"
                      class:is-learned={entry.status === 'learned'}
                      class:is-hinted={entry.status === 'hinted'}
                      title={`${entry.name} (${entry.bucket === 'core' ? 'Core' : 'Flex'} in ${activeLoopPreset.name})`}
                    >
                      <div class="spark-skill-main">
                        <span
                          class="spark-loop-tier"
                          class:is-preset-core={entry.bucket === 'core'}
                          class:is-high={entry.bucket === 'flex'}
                        >
                          {entry.bucket === 'core' ? 'Core' : 'Flex'}
                        </span>
                        <strong class="spark-skill-name">
                          {entry.name}
                        </strong>
                        {#if entry.isKey}
                          <span class="spark-combo-tag">Key</span>
                        {/if}
                      </div>
                      <span
                        class="spark-skill-status"
                        class:is-learned={entry.status === 'learned'}
                        class:is-hinted={entry.status === 'hinted'}
                      >
                        {#if entry.status === 'learned'}
                          {entry.procPct}%
                        {:else if entry.status === 'hinted'}
                          Lv.{entry.hintLevel ?? 1}
                        {:else}
                          -
                        {/if}
                      </span>
                    </li>
                  {/each}
                </ul>
              {:else}
                <div class="spark-section-head">
                  <span>Generic Loop Skills</span>
                  <span class="spark-section-meta">
                    {hitLoopCount}/{coreOrAllSkills.length} learned{#if hintedLoopCount > 0}, {hintedLoopCount}
                      hinted{/if}
                  </span>
                </div>
                <ul class="spark-checklist-list">
                  {#each coreOrAllSkills as entry (entry.skillId)}
                    <li
                      class="spark-skill-row"
                      class:is-learned={entry.status === 'learned'}
                      class:is-hinted={entry.status === 'hinted'}
                      title={entry.sourceHint}
                    >
                      <div class="spark-skill-main">
                        <span class={`spark-loop-tier is-${entry.tier}`}>
                          {loopTierLabel(entry.tier)}
                        </span>
                        <strong class="spark-skill-name">
                          {entry.name}
                        </strong>
                        {#if entry.comboGroup}
                          <span class="spark-combo-tag">{entry.comboGroup}</span>
                        {/if}
                      </div>
                      <span
                        class="spark-skill-status"
                        class:is-learned={entry.status === 'learned'}
                        class:is-hinted={entry.status === 'hinted'}
                      >
                        {#if entry.status === 'learned'}
                          {entry.procPct}%
                        {:else if entry.status === 'hinted'}
                          Lv.{entry.hintLevel ?? 1}
                        {:else}
                          -
                        {/if}
                      </span>
                    </li>
                  {/each}
                </ul>
              {/if}
            </div>

            <div class="spark-context-strip">
              <div
                class="spark-context-row"
                title={r.scenarioFit.note}
              >
                <span class="spark-context-key">
                  {r.scenarioFit.scenarioName} ({scenarioMatchLabel(r.scenarioFit.loopMatch)})
                </span>
                <span class="spark-context-val">{r.scenarioFit.note}</span>
              </div>
              {#if r.scenarioFit.plusWarning}
                <div class="spark-context-warn">{r.scenarioFit.plusWarning}</div>
              {/if}
              <div
                class="spark-context-row"
                title={r.g1RaceReadiness.rotationTip}
              >
                <span class="spark-context-key">
                  {r.g1RaceReadiness.distinctG1Wins} G1 wins (+{r.g1RaceReadiness.whiteContribution.toFixed(
                    1
                  )}W)
                </span>
                <span class="spark-context-val">
                  {r.g1RaceReadiness.rotationTip}
                </span>
              </div>
            </div>
          </div>
        {/if}
      {/snippet}

      {#snippet turnFooter()}
        <footer
          class="career-footer-strip"
          aria-label="Run counters, facility levels, and inspiration countdown"
        >
          {#if display.footer.counters}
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
          {/if}
          {#if display.footer.levels}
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
          {/if}
          {#if showFanWarning || showInspirationTimer}
            <div class="footer-right">
              {#if showFanWarning && nextFanCheckWarning}
                <span
                  class="footer-fan-warn"
                  class:is-urgent={nextFanCheckWarning.urgent}
                >
                  <span>{nextFanCheckWarning.label}</span>
                  <strong>{nextFanCheckWarning.when}</strong>
                </span>
              {/if}
              {#if showInspirationTimer}
                <span class="footer-insp">
                  {#if career.nextInspirationTurnsUntil !== null}
                    <span>
                      Inspiration
                      <strong>
                        {career.nextInspirationTurnsUntil <= 0
                          ? 'now'
                          : `in ${career.nextInspirationTurnsUntil}t`}
                      </strong>
                    </span>
                  {/if}
                  {#if showInspirationHistory}
                    <span class="footer-insp-actions">
                      {#each availableInspirationTurns as inspTurn (inspTurn)}
                        <Button
                          variant={shownInspirationTurn === inspTurn ? 'primary' : 'secondary'}
                          size="sm"
                          onclick={() => toggleInspirationTurn(inspTurn)}
                        >
                          {inspTurn >= 50 ? `T${inspTurn} Senior` : `T${inspTurn} Classic`}
                        </Button>
                      {/each}
                    </span>
                  {/if}
                </span>
              {/if}
            </div>
          {/if}
        </footer>
      {/snippet}

      {#snippet widgetCell(widget: HudWidget)}
        <WidgetPanel
          {widget}
          dataJson={widgetDataJson}
        />
      {/snippet}

      <TrainingLayout
        layout={stageLayout}
        widgets={display.widgets}
        {widgetCell}
        stats={visibleStats}
        {statCell}
        actions={turnActions}
        order={display.order}
        editing={editingLayout}
        grid={display.grids[stageLayout]}
        onedit={onToggleLayout}
        onreset={display.grids[stageLayout] || display.fitHeights[stageLayout] !== undefined
          ? onResetLayout
          : undefined}
        summaries={{
          header: `T${career.turn}/${career.maxTurns}`,
          timeline: career.calendarLabel,
          setup: activeCareerSetup?.name,
          training: display.rows.recommendation ? turnActionSummary?.label : undefined,
          skills: `${career.skillPoints} SP`,
          spotlight: activeEventView ? 'Event' : 'Race preview',
          deck: `${career.deckPartners.length} supports`,
          scenario: career.scenarioName,
          details: activeUtilityTitle,
          footer: display.footer.counters ? `${career.runCounters.races} races` : undefined
        }}
        ongridchange={changeGrid}
        onhide={(block) => onChangeLayout(hideTrainingBlock(display, block))}
        oncancel={onCancelLayout}
        blocks={{
          header: turnHeader,
          timeline: panels.timeline ? timeline : undefined,
          setup: panels.setup && showActiveSetupStrip ? activeSetup : undefined,
          training: panels.training ? trainingOffers : undefined,
          skills: panels.skills ? skillPlanner : undefined,
          spotlight: activeEventView || visibleRacePreview ? spotlight : undefined,
          deck: panels.deck ? supportDeck : undefined,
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
