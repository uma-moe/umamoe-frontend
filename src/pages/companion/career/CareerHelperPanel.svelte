<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectFieldSlim from '@/components/controls/SelectFieldSlim.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import AptitudeGrid from '@/components/game/AptitudeGrid.svelte';
  import CareerDeckBar from '@/components/game/CareerDeckBar.svelte';
  import CareerEndSkillBuyView from '@/components/game/CareerEndSkillBuyView.svelte';
  import CareerEventCard from '@/components/game/CareerEventCard.svelte';
  import CareerInspirationCard from '@/components/game/CareerInspirationCard.svelte';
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
  import { companionRepository, type AnalyticsRollupEntry } from '../companion-repository';
  import type { CompanionStageLayout } from '../companion-scale';
  import CompanionIntegrationsBar from '../CompanionIntegrationsBar.svelte';
  import { trainingRepository } from '@/pages/training/training-repository';
  import type { ScenarioBenchmarks } from '@/pages/training/training-types';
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
    SPARK_LOOP_PRESETS,
    SPARK_TARGETS_STORAGE_KEY,
    storedSparkTargetsToRerollTargets,
    type LiveSparkReadiness,
    type PinkAptitudeKey,
    type SparkLoopRole,
    type SparkPriorityMode,
    type StoredSparkTargets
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
    onSparkFullscreenChange?: (active: boolean) => void;
  }

  let {
    session,
    accountId,
    stageLayout = 'wide',
    onOpenSetup,
    onCockpitActiveChange,
    onSparkFullscreenChange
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
  let scenarioBenchmarks = $state.raw<ReadonlyMap<number, ScenarioBenchmarks>>(new Map());

  type SecondaryUtilityTab = 'goals' | 'scenario' | 'pace' | 'sparks';
  let utilityTab = $state<SecondaryUtilityTab>('goals');
  let userPickedUtilityTab = $state(false);

  const SPARK_TARGETS_UPDATED_EVENT = 'uma:spark-targets-updated';
  const SPARK_PRIORITY_OPTIONS = [
    { value: 'balanced', label: 'Balanced' },
    { value: 'blue', label: 'Blue' },
    { value: 'pink', label: 'Pink' },
    { value: 'whites', label: 'Whites' }
  ];
  const loopRoleOptions = SPARK_LOOP_PRESETS.map((preset) => ({
    value: preset.id,
    label: preset.shortLabel
  }));
  let storedSparkTargets = $state<StoredSparkTargets>(loadStoredSparkTargets());
  let sparkTargetsPopoverOpen = $state(false);
  let selfUpdatingSparkTargets = false;

  type SampleSparkStage = 'initial' | 'reroll1' | 'reroll2';
  type SampleDemoPage = 'turn' | 'finish' | 'sparks';

  const sparkPreviewModeOptions = [
    { value: 'initial', label: 'Roll 0' },
    { value: 'reroll1', label: 'Reroll 1/3' },
    { value: 'reroll2', label: 'Reroll 2/3' }
  ];

  const samplePageOptions = [
    { value: 'turn', label: 'Mid-Career' },
    { value: 'finish', label: '1. Career Finish' },
    { value: 'sparks', label: '2. Spark Reroll' }
  ];

  let previewSample = $state(false);
  let sampleDemoPage = $state<SampleDemoPage>('turn');
  let previewSampleEvent = $state(false);
  let previewSampleRerollStage = $state<SampleSparkStage>('reroll2');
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
    let active = true;
    void trainingRepository
      .loadDataset(false)
      .then((ds) => {
        if (!active) return;
        scenarioBenchmarks = new Map(ds.benchmarks.scenarios.map((s) => [s.scenario_id, s]));
      })
      .catch(() => undefined);
    const handleStorageSync = (event: StorageEvent): void => {
      if (event.key === SPARK_TARGETS_STORAGE_KEY || event.key === null) {
        storedSparkTargets = loadStoredSparkTargets();
      }
    };
    const handleCustomTargetsSync = (): void => {
      if (!selfUpdatingSparkTargets) {
        storedSparkTargets = loadStoredSparkTargets();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', handleStorageSync);
      window.addEventListener(SPARK_TARGETS_UPDATED_EVENT, handleCustomTargetsSync);
    }
    return () => {
      active = false;
      clearTimeout(timer);
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', handleStorageSync);
        window.removeEventListener(SPARK_TARGETS_UPDATED_EVENT, handleCustomTargetsSync);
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

  $effect(() => {
    if (userPickedUtilityTab || !career) return;
    utilityTab =
      stageLayout === 'tall' && career.scenarioId !== 1 && career.scenarioTracker
        ? 'scenario'
        : 'goals';
  });

  const resolvedWideTab = $derived<'goals' | 'pace' | 'sparks'>(
    utilityTab === 'pace' || utilityTab === 'sparks' ? utilityTab : 'goals'
  );

  function selectUtilityTab(next: SecondaryUtilityTab): void {
    userPickedUtilityTab = true;
    utilityTab = next;
  }

  function updateStoredSparkTargets(next: StoredSparkTargets): void {
    storedSparkTargets = next;
    saveStoredSparkTargets(next);
    if (typeof window !== 'undefined') {
      selfUpdatingSparkTargets = true;
      window.dispatchEvent(new CustomEvent(SPARK_TARGETS_UPDATED_EVENT));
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

  function handleLoopRoleChange(nextRoleRaw: string): void {
    const nextRole = nextRoleRaw as SparkLoopRole;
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
    onSparkFullscreenChange?.(Boolean(activeFactorsView || isEndBuyOpen));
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
    if (!career || shownInspirationTurn === null) return null;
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
      return;
    }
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

  const activeUtilityTabId = $derived(stageLayout === 'tall' ? utilityTab : resolvedWideTab);

  const activeUtilityTitle = $derived.by(() => {
    if (activeUtilityTabId === 'goals') return 'Schedule';
    if (activeUtilityTabId === 'pace') return 'Run Pace';
    if (activeUtilityTabId === 'sparks') return 'Spark Readiness';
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
    items.push({
      id: 'sparks',
      label: 'Sparks'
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

<div
  class="career-workspace"
  class:is-spark-fullscreen={Boolean(activeFactorsView || isEndBuyOpen)}
>
  {#if activeFactorsView}
    {#if activeFactorsView.isSample}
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
          onclick={() => {
            previewSample = true;
            sampleDemoPage = 'turn';
          }}
        >
          Demo: Mid-Career
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onclick={() => {
            previewSample = true;
            sampleDemoPage = 'finish';
          }}
        >
          Demo: Career Finish
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onclick={() => {
            previewSample = true;
            sampleDemoPage = 'sparks';
          }}
        >
          Demo: Spark Reroll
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
            variant={previewSampleEvent ? 'primary' : 'secondary'}
            size="sm"
            onclick={() => (previewSampleEvent = !previewSampleEvent)}
          >
            {previewSampleEvent ? 'Hide Event' : 'Preview Event'}
          </Button>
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
        onhoverchoice={(choice) => (hoveredEventChoice = choice)}
        onhoverpreview={(preview) => (hoveredEventPreview = preview)}
        onselectchoice={(choice) => (selectedEventChoice = choice)}
        ondismiss={() => {
          if (activeEventView.isSampleEvent) previewSampleEvent = false;
          else session.dismissActiveEvent();
        }}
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
        baseRatingFloor={spPlan.floorScore}
        {hoverRatingDelta}
        livePaceJudge={career.livePaceJudge}
        advisories={career.advisories}
        isSample={career.isSample}
      >
        {#snippet actions()}
          {#if showFinalBuyButton}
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
                aria-label="Scenario knowledge, goals, run pace, and spark readiness"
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
                  {:else if activeUtilityTabId === 'sparks'}
                    {@render sparksReadinessContent()}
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
              />
            </div>
          {:else}
            <section
              class="utility-panel"
              aria-label="Goals, schedule, run pace, and spark readiness"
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
                {:else if activeUtilityTabId === 'sparks'}
                  {@render sparksReadinessContent()}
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
                    onclick={() => selectUtilityTab('sparks')}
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
            <div class="spark-role-bar">
              <div class="spark-role-controls">
                <div class="spark-role-select">
                  <SelectFieldSlim
                    id="career-spark-loop-role"
                    label="Loop role"
                    hideLabel
                    options={loopRoleOptions}
                    value={storedSparkTargets.loopRole}
                    onchange={handleLoopRoleChange}
                  />
                </div>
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
                                  checked={storedSparkTargets.wantedBlueStats.includes(
                                    stat.statIndex
                                  )}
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
                          disabled={sparkTargetCount === 0 &&
                            storedSparkTargets.loopRole === 'none'}
                          onclick={clearSparkTargets}
                        >
                          Reset
                        </Button>
                      </div>
                    </div>
                  </InspectPopover>
                </div>
              </div>

              <div class="spark-role-status">
                <Badge tone={readinessBadgeTone(r.readinessLabel)}>{r.readinessLabel}</Badge>
                <strong class="spark-readiness-score">{r.readinessScore}%</strong>
              </div>
            </div>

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
                <span>Pink Pool</span>
                <strong>1/{r.eligiblePinkKeys.length} ({r.pinkPerAptPct}%)</strong>
                <small
                  class:is-good={r.dirtEligible}
                  class:is-warn={r.dirtFixNeeded}
                >
                  {dirtSubLabel}
                </small>
              </div>
              <div class="spark-kpi-cell">
                <span>Expected Whites</span>
                <strong>{r.expectedWhites}W</strong>
                <small>{r.whiteCandidateCount} learned+G1+scen</small>
              </div>
              <div class="spark-kpi-cell">
                <span>Rank Pool</span>
                <strong>
                  {r.rankStarPoolPct[0]}/{r.rankStarPoolPct[1]}/{r.rankStarPoolPct[2]}%
                </strong>
                <small>{rankTierLabel} 1★/2★/3★</small>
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
                          width="11"
                          height="11"
                          decoding="async"
                        />
                      {/if}
                      <span>{st.shortLabel}</span>
                    </span>
                    <span class={`spark-stat-tier spark-tier--${st.tier}`}>
                      {st.tier === 'high' ? '1100+' : st.tier === 'mid' ? '600+' : '<600'}
                    </span>
                  </div>
                  <div class="spark-stat-bottom">
                    <strong>{st.value}</strong>
                    <span>{st.threeStarChancePct}% 3★</span>
                  </div>
                </div>
              {/each}
            </div>

            {#if r.statNudges.length > 0}
              <div class="spark-nudge-bar">
                <span class="spark-nudge-label">Next thresholds</span>
                <div class="spark-nudge-items">
                  {#each r.statNudges.slice(0, 3) as nudge (nudge.statIndex)}
                    <span
                      class="spark-nudge-chip"
                      title={`Reaching ${nudge.target} ${nudge.shortLabel} raises overall 3-star Blue odds by +${nudge.gainPct}%`}
                    >
                      +{nudge.deficit}
                      {nudge.shortLabel} to {nudge.target}
                    </span>
                  {/each}
                </div>
              </div>
            {/if}

            <div class="spark-checklist-block">
              <div class="spark-section-head">
                <span>
                  {r.loopRole === 'front' || r.loopRole === 'non-front' || r.loopRole === 'end'
                    ? 'Loop Skill Checklist'
                    : 'Generic Loop Skills'}
                </span>
                <span class="spark-section-meta">
                  {hitLoopCount}/{coreOrAllSkills.length} learned{#if hintedLoopCount > 0}, {hintedLoopCount}
                    hinted{/if}
                </span>
              </div>
              <ul class="spark-checklist-scroll">
                {#each coreOrAllSkills as entry (entry.skillId)}
                  <li
                    class="spark-skill-row"
                    class:is-learned={entry.status === 'learned'}
                    class:is-hinted={entry.status === 'hinted'}
                  >
                    <div class="spark-skill-main">
                      <span class={`spark-loop-tier is-${entry.tier}`}>
                        {loopTierLabel(entry.tier)}
                      </span>
                      <strong
                        class="spark-skill-name"
                        title={entry.sourceHint}
                      >
                        {entry.name}
                      </strong>
                      {#if entry.comboGroup}
                        <span class="spark-combo-tag">{entry.comboGroup}</span>
                      {/if}
                    </div>
                    <div class="spark-skill-right">
                      <span
                        class="spark-skill-status"
                        class:is-learned={entry.status === 'learned'}
                        class:is-hinted={entry.status === 'hinted'}
                      >
                        {#if entry.status === 'learned'}
                          Learned {entry.procPct}%
                        {:else if entry.status === 'hinted'}
                          Hint Lv.{entry.hintLevel ?? 1}
                        {:else}
                          Missing
                        {/if}
                      </span>
                    </div>
                    <span class="spark-skill-source">{entry.sourceHint}</span>
                  </li>
                {/each}
              </ul>
            </div>

            <div class="spark-context-strip">
              <div class="spark-context-row">
                <span class="spark-context-key">
                  {r.scenarioFit.scenarioName} ({scenarioMatchLabel(r.scenarioFit.loopMatch)})
                </span>
                <span class="spark-context-val">{r.scenarioFit.note}</span>
              </div>
              {#if r.scenarioFit.plusWarning}
                <div class="spark-context-warn">{r.scenarioFit.plusWarning}</div>
              {/if}
              <div class="spark-context-row">
                <span class="spark-context-key">
                  {r.g1RaceReadiness.distinctG1Wins} G1 wins (+{r.g1RaceReadiness.whiteContribution.toFixed(
                    1
                  )} avg whites)
                </span>
                <span class="spark-context-val">
                  {r.g1RaceReadiness.rotationTip.includes('4+')
                    ? r.g1RaceReadiness.rotationTip
                    : `${r.g1RaceReadiness.rotationTip}, avoid 4+ race chains`}
                </span>
              </div>
            </div>
          </div>
        {/if}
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
          {#if career.nextInspirationTurnsUntil !== null || availableInspirationTurns.length > 0}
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
              {#if availableInspirationTurns.length > 0}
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
      </footer>
    </div>
  {/if}
</div>

<style>
  @import './career-helper.css';
</style>
