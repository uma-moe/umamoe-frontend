<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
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
  import { copyText } from '@/lib/clipboard';
  import { supportCardHalf, umaPortrait } from '@/lib/game-assets/art-links';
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
    resolveNpcInfo,
    SAMPLE_CAREER_PACKET,
    SAMPLE_CAREER_TURN,
    type CareerGameCatalog
  } from './career-helper';
  import { solveSpKnapsack, type SpPlannerSort, type SpPlannerStrategy } from './career-planner';
  import {
    analyzeEventChoicesForCareer,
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

  type SecondaryUtilityTab = 'goals' | 'sp' | 'scenario' | 'pace';
  let utilityTab = $state<SecondaryUtilityTab>('goals');
  let userPickedUtilityTab = $state(false);

  let previewSample = $state(false);
  let previewSampleEvent = $state(false);
  let previewSampleSparks = $state(false);
  let previewSampleReroll = $state(false);
  let selectedFacility = $state<number | null>(null);
  let hoveredFacility = $state<number | null>(null);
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
    utilityTab = career.scenarioId !== 1 && career.scenarioTracker ? 'scenario' : 'goals';
  });

  const resolvedWideTab = $derived<'goals' | 'scenario' | 'pace'>(
    utilityTab === 'sp'
      ? career?.scenarioId !== 1 && career?.scenarioTracker
        ? 'scenario'
        : 'goals'
      : utilityTab
  );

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

  const previewFacility = $derived(hoveredFacility ?? selectedFacility);
  const selectedColumn = $derived(
    career && previewFacility !== null
      ? (career.facilities.find((col) => col.facilityIndex === previewFacility) ?? null)
      : null
  );

  const activeEventView = $derived.by(() => {
    const isSampleEvent = !hasLiveCareer && previewSample && previewSampleEvent;
    const ev = hasLiveCareer ? session.liveEvent : isSampleEvent ? SAMPLE_LIVE_EVENT : null;
    if (!ev) return null;
    const title =
      activeCatalog.eventTitles?.get(ev.story_id) ??
      (isSampleEvent ? 'Paying It Forward' : `Event #${ev.story_id}`);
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

    const eventCharaNames = new Map(activeCatalog.charaNames ?? []);
    if (charaId > 0 && !eventCharaNames.has(charaId) && sourceLabel !== 'Career Event') {
      eventCharaNames.set(charaId, sourceLabel);
    }
    const eventSupportCharaIds = new Map(activeCatalog.supportCardCharaIds ?? []);
    if (supportId > 0 && charaId > 0 && !eventSupportCharaIds.has(supportId)) {
      eventSupportCharaIds.set(supportId, charaId);
    }

    const decodedChoices = rawEffects
      ? decodeChoiceRewardOptions(rawEffects.choices, {
          skills: activeCatalog.skills,
          charaNames: eventCharaNames,
          conditions: activeCatalog.conditions,
          choiceRewards: activeCatalog.choiceRewards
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
              skills: activeCatalog.skills,
              charaNames: eventCharaNames,
              conditions: activeCatalog.conditions,
              choiceRewards: activeCatalog.choiceRewards,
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

  const activeEventChoicePreview = $derived(
    hoveredEventPreview ?? hoveredEventChoice?.preview ?? selectedEventChoice?.preview ?? null
  );

  const projectedEnergyDelta = $derived(
    activeEventChoicePreview
      ? activeEventChoicePreview.energyDelta
      : (selectedColumn?.energyDelta ?? null)
  );

  const projectedStatDeltas = $derived(
    activeEventChoicePreview
      ? activeEventChoicePreview.statDeltas
      : selectedColumn
        ? gainMode === 'raw'
          ? selectedColumn.rawGains
          : selectedColumn.compensatedGains
        : null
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
        <span>
          Showing a sample Classic Year turn. Start a career in game to switch to live telemetry
          automatically.
        </span>
        <div class="career-sample-actions">
          <Button
            variant={previewSampleEvent ? 'secondary' : 'ghost'}
            size="sm"
            onclick={() => (previewSampleEvent = !previewSampleEvent)}
          >
            {previewSampleEvent ? 'Hide Event' : 'Preview Event'}
          </Button>
          <Button
            variant={previewSampleSparks ? 'secondary' : 'ghost'}
            size="sm"
            onclick={() => {
              previewSampleSparks = !previewSampleSparks;
              if (!previewSampleSparks) previewSampleReroll = false;
            }}
          >
            {previewSampleSparks ? 'Hide Spark Odds' : 'Spark Reroll'}
          </Button>
          {#if previewSampleSparks}
            <Button
              variant={previewSampleReroll ? 'secondary' : 'ghost'}
              size="sm"
              onclick={() => (previewSampleReroll = !previewSampleReroll)}
            >
              {previewSampleReroll ? 'Single Roll' : 'Compare Reroll'}
            </Button>
          {/if}
          <Button
            variant="ghost"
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
        decodedChoices={activeEventView.decodedChoices}
        analyzedChoices={activeEventView.analyzedChoices}
        cardEventPassives={activeEventView.cardEventPassives}
        selectedChoice={selectedEventChoice?.choiceNumber ?? null}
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
      {projectedStatDeltas}
      skillPoints={career.skillPoints}
      fans={career.fans}
      wins={career.wins}
      races={career.races}
      evaluationValue={career.evaluationValue}
      conditions={career.conditions}
      statBars={career.statBars}
      {spPlan}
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

    <div class="cockpit-grid">
      <div class="cockpit-primary">
        <FacilityTrainingTable
          columns={career.facilities}
          bind:gainMode
          bind:rows={rowPrefs}
          {selectedFacility}
          {hoveredFacility}
          energy={career.energy}
          maxEnergy={career.maxEnergy}
          mood={career.mood}
          consecutiveRaces={career.consecutiveRaces}
          hasNegativeCondition={career.hasNegativeCondition}
          deckBonuses={career.deckBonuses}
          bestRaceToday={career.bestRaceToday}
          goalRaceToday={career.goalRaceToday}
          onselectfacility={(idx) => (selectedFacility = idx)}
          onhoverfacility={(idx) => (hoveredFacility = idx)}
          ongainmodechange={saveGainMode}
          onrowschange={saveRowPrefs}
          onopenraces={() => selectUtilityTab('goals')}
        />

        <CareerDeckBar
          partners={career.deckPartners}
          highlightedFacility={previewFacility}
          {eventBondPreview}
          deckBonuses={career.deckBonuses}
          bind:hideMaxed
          onhidemaxedchange={saveHideMaxed}
        />
      </div>

      <div class="cockpit-secondary">
        {#if stageLayout === 'wide'}
          <CareerSpPlannerCard
            plan={spPlan}
            learnedSkills={career.learnedSkills}
            hasFastLearner={career.hasFastLearner}
            strategy={spStrategy}
            sortBy={spSort}
            onstrategychange={(next) => (spStrategy = next)}
            onsortchange={(next) => (spSort = next)}
            ontoggleskill={toggleSkillPreference}
            onresetoverrides={resetSkillOverrides}
            hasOverrides={lockedSkillIds.size > 0 || avoidedSkillIds.size > 0}
            highlightedSkillIds={eventHighlightedSkillIds}
          />
        {/if}

        <div class="utility-deck">
          <div
            class="utility-deck-tabs"
            role="tablist"
            aria-label="Secondary cockpit panels"
          >
            <button
              type="button"
              role="tab"
              class="utility-tab-btn"
              class:is-active={(stageLayout === 'tall' ? utilityTab : resolvedWideTab) === 'goals'}
              aria-selected={(stageLayout === 'tall' ? utilityTab : resolvedWideTab) === 'goals'}
              onclick={() => selectUtilityTab('goals')}
            >
              <span>Goals &amp; Schedule</span>
              {#if career.scheduledRaces.length > 0}
                <span class="utility-tab-count">{career.scheduledRaces.length}</span>
              {/if}
            </button>
            {#if stageLayout === 'tall'}
              <button
                type="button"
                role="tab"
                class="utility-tab-btn"
                class:is-active={utilityTab === 'sp'}
                aria-selected={utilityTab === 'sp'}
                onclick={() => selectUtilityTab('sp')}
              >
                <span>SP Planner</span>
                {#if spPlan.rows.length > 0}
                  <span class="utility-tab-count">{spPlan.rows.length}</span>
                {/if}
              </button>
            {/if}
            {#if career.scenarioTracker}
              <button
                type="button"
                role="tab"
                class="utility-tab-btn"
                class:is-active={(stageLayout === 'tall' ? utilityTab : resolvedWideTab) ===
                  'scenario'}
                aria-selected={(stageLayout === 'tall' ? utilityTab : resolvedWideTab) ===
                  'scenario'}
                onclick={() => selectUtilityTab('scenario')}
              >
                <span>{career.scenarioName}</span>
              </button>
            {/if}
            <button
              type="button"
              role="tab"
              class="utility-tab-btn"
              class:is-active={(stageLayout === 'tall' ? utilityTab : resolvedWideTab) === 'pace'}
              aria-selected={(stageLayout === 'tall' ? utilityTab : resolvedWideTab) === 'pace'}
              onclick={() => selectUtilityTab('pace')}
            >
              <span>Pace &amp; Aptitudes</span>
            </button>
          </div>

          {#if (stageLayout === 'tall' ? utilityTab : resolvedWideTab) === 'goals'}
            <ScheduleCountdown
              races={career.scheduledRaces}
              currentFans={career.fans}
              deckBonuses={career.deckBonuses}
              todayRaces={career.todayRaces}
              consecutiveRaces={career.consecutiveRaces}
            />
          {:else if stageLayout === 'tall' && utilityTab === 'sp'}
            <CareerSpPlannerCard
              plan={spPlan}
              learnedSkills={career.learnedSkills}
              hasFastLearner={career.hasFastLearner}
              strategy={spStrategy}
              sortBy={spSort}
              onstrategychange={(next) => (spStrategy = next)}
              onsortchange={(next) => (spSort = next)}
              ontoggleskill={toggleSkillPreference}
              onresetoverrides={resetSkillOverrides}
              hasOverrides={lockedSkillIds.size > 0 || avoidedSkillIds.size > 0}
              highlightedSkillIds={eventHighlightedSkillIds}
            />
          {:else if (stageLayout === 'tall' ? utilityTab : resolvedWideTab) === 'scenario' && career.scenarioTracker}
            <ScenarioTrackerPanel tracker={career.scenarioTracker} />
          {:else}
            <section
              class="career-intel-card"
              aria-label="Run pace, live percentile judge, and aptitudes"
            >
              <header class="intel-head">
                <h3>Run Pace &amp; Aptitudes</h3>
                {#if career.livePaceJudge}
                  <span class="intel-subtitle">
                    Better than {career.livePaceJudge.parsePct}% at T{career.turn} ({career
                      .livePaceJudge.deltaVsMedian >= 0
                      ? `+${career.livePaceJudge.deltaVsMedian}`
                      : career.livePaceJudge.deltaVsMedian} vs median)
                  </span>
                {:else}
                  <span class="intel-subtitle">
                    Stat tempo to T{career.maxTurns} &amp; track grades
                  </span>
                {/if}
              </header>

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
                  <small>est. at T{career.maxTurns}</small>
                </div>
                <div class="pace-kpi">
                  <span>SP Pace</span>
                  <strong>{career.pace.spPerTurn}/t</strong>
                  <small>{career.skillPoints} banked</small>
                </div>
                <div class="pace-kpi">
                  <span>
                    {career.livePaceJudge
                      ? 'Run Luck'
                      : career.pace.benchmarkBestScore !== null
                        ? 'Scenario Best'
                        : 'Best Facility'}
                  </span>
                  <strong>
                    {#if career.livePaceJudge}
                      P{career.livePaceJudge.parsePct} ({career.livePaceJudge.verdict})
                    {:else if career.pace.benchmarkBestScore !== null}
                      {career.pace.benchmarkBestScore.toLocaleString('en-US')}
                    {:else if career.pace.recommendedFacility}
                      {career.pace.recommendedFacility.shortLabel}
                      ({Math.round(career.pace.recommendedFacility.evScore)})
                    {:else}
                      -
                    {/if}
                  </strong>
                  <small>
                    {#if career.livePaceJudge}
                      Median {career.livePaceJudge.medianStatsAtTurn.toLocaleString('en-US')} / P90 {career.livePaceJudge.p90StatsAtTurn.toLocaleString(
                        'en-US'
                      )}
                    {:else if career.pace.benchmarkAvgScore !== null}
                      Avg {career.pace.benchmarkAvgScore.toLocaleString('en-US')}
                    {:else if career.pace.recommendedFacility}
                      Top EV this turn
                    {:else}
                      No cloud runs
                    {/if}
                  </small>
                </div>
              </div>

              <div
                class="spark-readiness-bar"
                aria-label="Live parent spark readiness"
              >
                <div class="spark-readiness-head">
                  <span class="spark-readiness-title">Parent Spark Readiness</span>
                  <span class="spark-readiness-metrics">
                    <strong
                      title="Exact probability of rolling any 3★ Blue spark at current stats (20% per stat; 0% <600, 5% at 600+, 10% at 1100+)"
                    >
                      3★ Blue {career.sparkReadiness.any3StarBluePct.toFixed(1)}%
                    </strong>
                    <span>·</span>
                    <span
                      title={`Eligible A/S Pink aptitudes: ${career.sparkReadiness.eligiblePinkKeys.join(', ')}`}
                    >
                      Pink 1/{career.sparkReadiness.eligiblePinkKeys.length} ({career.sparkReadiness
                        .pinkPerAptPct}%)
                    </span>
                    <span>·</span>
                    <span
                      title={`Expected white sparks from ${career.sparkReadiness.whiteCandidateCount} learned skills, G1 wins & scenario`}
                    >
                      Avg {career.sparkReadiness.expectedWhites} Whites
                    </span>
                  </span>
                </div>
                <div class="spark-stat-tiers">
                  {#each career.sparkReadiness.perStatTiers as st (st.statIndex)}
                    <span
                      class={`spark-tier-pill spark-tier--${st.tier}`}
                      title={st.nextThreshold
                        ? `${st.shortLabel} ${st.value}: ${st.threeStarChancePct}% 3★ tier (need +${st.deficit} for ${st.nextThreshold})`
                        : `${st.shortLabel} ${st.value}: Max 10% 3★ Blue tier (1100+)`}
                    >
                      <span>{st.shortLabel}</span>
                      <strong>
                        {st.tier === 'high' ? '1100+' : st.tier === 'mid' ? '600+' : `<600`}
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
                      {n.shortLabel} → {n.target} (+1% 3★)
                    </span>
                  {/if}
                </div>
              </div>

              {#if career.aptitudes.length > 0}
                <AptitudeGrid
                  items={career.aptitudes}
                  layout="tiles"
                />
              {/if}
            </section>
          {/if}
        </div>
      </div>
    </div>
  {/if}
</div>

<style>
  @import './career-helper.css';
</style>
