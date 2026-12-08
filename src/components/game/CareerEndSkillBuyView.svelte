<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField, { type SelectOption } from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import RankBadge from './RankBadge.svelte';
  import SkillChip from './SkillChip.svelte';
  import SkillPoints from './SkillPoints.svelte';
  import { CAREER_STAT_KEYS } from './career-types';
  import { copyText } from '@/lib/clipboard';
  import { skillIcon, statIcon, statusRankIcon } from '@/lib/game-assets/art-links';
  import { describeCourse, trackName, type RaceCourse } from '@/lib/game-data/racing/courses';
  import { getStatRankInfo } from '@/lib/rank';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import {
    buildCareerOptimizerUrl,
    buildCareerSimulatorUma,
    type CareerSkillBadgeData,
    type CareerSkillHintData,
    type LiveCareerViewModel
  } from '@/pages/companion/career/career-helper';
  import {
    buildSampleAceOptimizerPreview,
    type SampleAceOptimizerOutput
  } from '@/pages/companion/career/career-end-demos';
  import {
    planParentSkillBuys,
    type ParentBuyTier,
    type ParentPresetTargetStatus,
    type ParentSkillBuyCandidate
  } from '@/pages/companion/career/career-end-planner';
  import {
    nextRankProgress,
    type RawAptitudeValues,
    type SpPlannerResult
  } from '@/pages/companion/career/career-planner';
  import {
    computeLiveSparkReadiness,
    PINK_APTITUDE_LABELS
  } from '@/pages/companion/career/career-sparks';
  import {
    createDummySparkPresetProvider,
    decodeSparkPresetCode,
    encodeSparkPresetCode,
    GENERAL_SPARK_PRESET,
    type SparkPresetProvider,
    type SparkSkillPreset
  } from '@/pages/companion/career/spark-presets';
  import {
    buildOptimizeRequest,
    OPTIMIZE_MODES,
    type OptimizeMode
  } from '@/pages/simulator/requests/optimize-request';
  import {
    contributionScale,
    ruledOutSkills,
    theorizedResult,
    type TheorizedResult
  } from '@/pages/simulator/reports/outcomes/build/build-result';
  import BuildColumns from '@/pages/simulator/reports/outcomes/build/BuildColumns.svelte';
  import BuildSkillRow from '@/pages/simulator/reports/outcomes/build/BuildSkillRow.svelte';
  import BuildSummary from '@/pages/simulator/reports/outcomes/build/BuildSummary.svelte';
  import CourseButtons from '@/pages/simulator/shell/CourseButtons.svelte';
  import RaceBar from '@/pages/simulator/shell/RaceBar.svelte';
  import ToggleField from '@/pages/simulator/shell/ToggleField.svelte';
  import { buildRaces } from '@/pages/simulator/setup/build/build-races';
  import { explainBuildError } from '@/pages/simulator/setup/build/build-run';
  import {
    offerPurchases,
    type PricedOffer,
    type SkillOffer
  } from '@/pages/simulator/setup/build/skill-offers';
  import TrackPool from '@/pages/simulator/setup/build/TrackPool.svelte';
  import {
    poolProblem,
    poolWeights,
    teamTrialsPool,
    type TeamTrialsMode
  } from '@/pages/simulator/setup/build/track-pool';
  import { simulatorRepository, type OptimizeResult } from '@/pages/simulator/simulator-repository';
  import {
    ensureSimulatorCourses,
    GROUND_OPTIONS,
    optionLabel,
    saveSimulatorCourse,
    SEASON_OPTIONS,
    selectedCourse,
    selectedRaceInstanceId,
    simulatorCourseData,
    simulatorSession,
    TIME_OPTIONS,
    WEATHER_OPTIONS
  } from '@/pages/simulator/simulator-session.svelte';

  type FinishBuildPurpose = 'parent' | 'ace';

  interface Props {
    career: LiveCareerViewModel;
    plan: SpPlannerResult;
    ratingFloor: number;
    stats: readonly [number, number, number, number, number];
    rawAptitudes: RawAptitudeValues | null;
    learnedSkills: CareerSkillBadgeData[];
    skillHints: CareerSkillHintData[];
    newlyBoughtSkillIds?: ReadonlySet<number> | null;
    skillsCatalog?: ReadonlyMap<number, SkillData>;
    winSaddleIds?: readonly number[];
    g1SaddleGroups?: ReadonlyMap<number, number>;
    hasFastLearner?: boolean;
    initialLineageCounts?: ReadonlyMap<string, number>;
    presetProvider?: SparkPresetProvider;
    isSample?: boolean;
    onopenSparksDemo?: () => void;
  }

  let {
    career,
    plan,
    ratingFloor,
    stats,
    rawAptitudes,
    learnedSkills,
    skillHints,
    newlyBoughtSkillIds = null,
    skillsCatalog,
    winSaddleIds = [],
    g1SaddleGroups,
    hasFastLearner = false,
    initialLineageCounts,
    presetProvider = createDummySparkPresetProvider(),
    isSample = false,
    onopenSparksDemo
  }: Props = $props();

  const PURPOSE_OPTIONS = [
    { value: 'parent', label: 'Parent' },
    { value: 'ace', label: 'Ace / TT' }
  ];

  const MODE_LABELS: Record<OptimizeMode, string> = {
    cm: 'Champions Meeting',
    tt_sprint: 'Team Trials (Sprint)',
    tt_mile: 'Team Trials (Mile)',
    tt_medium: 'Team Trials (Medium)',
    tt_long: 'Team Trials (Long)',
    tt_dirt: 'Team Trials (Dirt)'
  };

  const MODE_OPTIONS: SelectOption[] = OPTIMIZE_MODES.map((mode) => ({
    value: mode,
    label: MODE_LABELS[mode]
  }));

  const QUICK_CM_COURSES: ReadonlyArray<RaceCourse> = [
    {
      course_id: 10606,
      race_track_id: 10006,
      distance: 2000,
      distance_type: 3,
      surface: 1,
      turn: 2,
      course: 1
    },
    {
      course_id: 10602,
      race_track_id: 10006,
      distance: 1600,
      distance_type: 2,
      surface: 1,
      turn: 2,
      course: 1
    },
    {
      course_id: 10506,
      race_track_id: 10005,
      distance: 2500,
      distance_type: 4,
      surface: 1,
      turn: 1,
      course: 1
    },
    {
      course_id: 10811,
      race_track_id: 10008,
      distance: 3200,
      distance_type: 4,
      surface: 1,
      turn: 1,
      course: 1
    },
    {
      course_id: 10501,
      race_track_id: 10005,
      distance: 1200,
      distance_type: 1,
      surface: 1,
      turn: 1,
      course: 1
    },
    {
      course_id: 10612,
      race_track_id: 10006,
      distance: 1600,
      distance_type: 2,
      surface: 2,
      turn: 2,
      course: 1
    }
  ];

  const TEAM_TRIALS_RACE_TYPE = 14;
  const STAT_SHORT_LABELS = ['SPD', 'STA', 'PWR', 'GUT', 'WIT'] as const;
  const HINT_DISCOUNT_PCT = [0, 10, 20, 30, 35, 40] as const;

  const builtInPresets = $derived(presetProvider.getBuiltInPresets());
  let purpose = $state<FinishBuildPurpose>('parent');
  let userPresets = $state.raw<SparkSkillPreset[]>(untrack(() => presetProvider.loadUserPresets()));
  let activePresetId = $state<string>(untrack(() => presetProvider.loadActivePresetId()));
  let presetPopoverOpen = $state(false);
  let importCodeInput = $state('');
  let importError = $state('');
  let copyFeedback = $state('');

  let parentLockedIds = $state.raw<Set<number>>(new Set());
  let parentSkippedIds = $state.raw<Set<number>>(new Set());
  let lineageOverrides = $state.raw<Map<string, number>>(new Map());
  let showOtherParentHints = $state(false);
  let showLearnedDrawer = $state(false);

  let aceMode = $state<OptimizeMode>('cm');
  let fallbackCmCourseId = $state<number>(10606);
  let aceDebuffCount = $state<string>('0');
  let aceDebuffPercent = $state<string>('2');
  let aceTrackPoolPicked = $state<Partial<Record<TeamTrialsMode, number[]>>>({});
  let raceSetupDialogOpen = $state(false);
  let trackPoolDialogOpen = $state(false);
  let aceLockedIds = $state.raw<Set<number>>(new Set());
  let aceSkippedIds = $state.raw<Set<number>>(new Set());
  let aceBusy = $state(false);
  let aceError = $state('');
  let aceOpeningFull = $state(false);
  let aceBackendRun = $state<{
    result: OptimizeResult;
    offers: PricedOffer[];
    budget: number;
    targetLabel: string;
    mode: OptimizeMode;
    key: string;
  } | null>(null);

  onMount(() => {
    void ensureSimulatorCourses();
  });

  $effect(() => {
    saveSimulatorCourse();
  });

  const allPresets = $derived<SparkSkillPreset[]>([...builtInPresets, ...userPresets]);
  const activePreset = $derived<SparkSkillPreset>(
    allPresets.find((p) => p.id === activePresetId) ??
      builtInPresets.find((p) => p.id === 'loop-pace') ??
      GENERAL_SPARK_PRESET
  );
  const loopBuiltIns = $derived(builtInPresets.filter((p) => p.group === 'loop'));
  const ladderBuiltIns = $derived(builtInPresets.filter((p) => p.group === 'ladder'));

  const effectiveLineageCounts = $derived.by(() => {
    const merged = new Map<string, number>();
    if (initialLineageCounts) {
      for (const [key, count] of initialLineageCounts) {
        merged.set(key, count);
      }
    }
    for (const [key, count] of lineageOverrides) {
      merged.set(key, count);
    }
    return merged;
  });

  const parentPlan = $derived(
    planParentSkillBuys({
      spBudget: career.skillPoints,
      hasFastLearner,
      learnedSkills,
      skillHints,
      skillsCatalog,
      activePreset,
      lineageCounts: effectiveLineageCounts,
      lockedSkillIds: parentLockedIds,
      skippedSkillIds: parentSkippedIds
    })
  );

  const primaryParentCandidates = $derived(
    activePreset.group === 'general'
      ? parentPlan.candidates
      : parentPlan.candidates.filter(
          (c) => c.bucket === 'needed' || c.bucket === 'nice' || c.recommended || c.locked
        )
  );

  const otherParentCandidates = $derived(
    activePreset.group === 'general'
      ? []
      : parentPlan.candidates.filter(
          (c) => c.bucket !== 'needed' && c.bucket !== 'nice' && !c.recommended && !c.locked
        )
  );

  const visibleParentCandidates = $derived(
    showOtherParentHints || primaryParentCandidates.length === 0
      ? parentPlan.candidates
      : primaryParentCandidates
  );

  const readiness = $derived(
    computeLiveSparkReadiness({
      stats,
      rawAptitudes,
      learnedSkillIds: [
        ...learnedSkills.map((s) => s.skillId),
        ...parentPlan.candidates.filter((c) => c.recommended).map((c) => c.skillId)
      ],
      skillsCatalog,
      winSaddleIds,
      g1SaddleGroups
    })
  );

  const projectedRankProgress = $derived(nextRankProgress(plan.ceilingScore));

  const isTeamTrials = $derived(aceMode !== 'cm');

  const activeTtPool = $derived(
    isTeamTrials && simulatorCourseData.courses.size > 0
      ? teamTrialsPool(
          simulatorCourseData.courses,
          aceMode as TeamTrialsMode,
          aceTrackPoolPicked[aceMode as TeamTrialsMode]
        )
      : []
  );

  const activeCmCourse = $derived<RaceCourse>(
    selectedCourse() ??
      QUICK_CM_COURSES.find((c) => c.course_id === fallbackCmCourseId) ??
      QUICK_CM_COURSES[0]!
  );

  const activeAceTargetLabel = $derived.by(() => {
    if (isTeamTrials) {
      const count = activeTtPool.length;
      return count > 0 ? `${MODE_LABELS[aceMode]} (${count} tracks)` : MODE_LABELS[aceMode];
    }
    return `${trackName(activeCmCourse.race_track_id)} ${describeCourse(activeCmCourse)}`;
  });

  const activeCmShortLabel = $derived(
    `${trackName(activeCmCourse.race_track_id)} ${activeCmCourse.surface === 2 ? 'Dirt' : 'Turf'} ${activeCmCourse.distance}m`
  );

  const activeGroundLabel = $derived(optionLabel(GROUND_OPTIONS, simulatorSession.ground));
  const activeWeatherOption = $derived(
    WEATHER_OPTIONS.find((opt) => opt.value === simulatorSession.weather) ?? WEATHER_OPTIONS[0]!
  );
  const activeSeasonOption = $derived(
    SEASON_OPTIONS.find((opt) => opt.value === simulatorSession.season) ?? SEASON_OPTIONS[0]!
  );
  const activeTimeOption = $derived(
    TIME_OPTIONS.find((opt) => opt.value === simulatorSession.startTime) ?? TIME_OPTIONS[1]!
  );
  const activeDebuffNum = $derived(Math.max(0, Number(aceDebuffCount) || 0));

  const aceSkillLookup = $derived.by(() => {
    const map = new Map<number, SkillData>();
    if (skillsCatalog) {
      for (const [id, data] of skillsCatalog) {
        map.set(id, data);
      }
    }
    for (const hint of skillHints) {
      if (!map.has(hint.skillId)) {
        map.set(hint.skillId, {
          skill_id: hint.skillId,
          name: hint.name,
          rarity: hint.rarity === 'gold' ? 2 : hint.rarity === 'evolved' ? 6 : 1,
          icon: hint.icon ?? '',
          baseCost: hint.rarity === 'gold' ? 180 : 160
        });
      }
    }
    return map;
  });

  const aceOffersList = $derived.by<SkillOffer[]>(() => {
    const owned = new Set(learnedSkills.map((s) => s.skillId));
    return skillHints
      .filter((h) => !owned.has(h.skillId) && !aceSkippedIds.has(h.skillId))
      .map((h) => ({
        skillId: h.skillId,
        hint: h.hintLevel,
        locked: aceLockedIds.has(h.skillId)
      }));
  });

  const acePricedBundle = $derived(
    offerPurchases(
      aceOffersList,
      learnedSkills.map((s) => s.skillId),
      aceSkillLookup,
      hasFastLearner
    )
  );

  const aceAllDisplayOffers = $derived.by(() => {
    const owned = new Set(learnedSkills.map((s) => s.skillId));
    const full = offerPurchases(
      skillHints
        .filter((h) => !owned.has(h.skillId))
        .map((h) => ({
          skillId: h.skillId,
          hint: h.hintLevel,
          locked: aceLockedIds.has(h.skillId)
        })),
      learnedSkills.map((s) => s.skillId),
      aceSkillLookup,
      hasFastLearner
    );
    return full.priced;
  });

  const aceTotalOfferCost = $derived(
    aceAllDisplayOffers
      .filter((o) => !aceSkippedIds.has(o.skillId))
      .reduce((sum, o) => sum + o.cost, 0)
  );

  const aceInputKey = $derived(
    JSON.stringify([
      aceMode,
      activeCmCourse.course_id,
      simulatorSession.ground,
      simulatorSession.weather,
      simulatorSession.season,
      simulatorSession.startTime,
      aceDebuffCount,
      aceDebuffPercent,
      activeTtPool.map((c) => c.course_id),
      career.skillPoints,
      [...aceLockedIds].sort(),
      [...aceSkippedIds].sort()
    ])
  );

  const aceSampleResult = $derived<SampleAceOptimizerOutput | null>(
    !aceBackendRun && isSample
      ? buildSampleAceOptimizerPreview({
          mode: aceMode,
          targetLabel: activeAceTargetLabel,
          spBudget: career.skillPoints,
          offers: aceAllDisplayOffers.map((o) => ({
            skillId: o.skillId,
            name: o.skill.name,
            icon: skillIcon(o.skill.icon),
            cost: o.cost,
            locked: aceLockedIds.has(o.skillId),
            skipped: aceSkippedIds.has(o.skillId)
          }))
        })
      : null
  );

  const aceTheorized = $derived<TheorizedResult | undefined>(
    aceBackendRun
      ? theorizedResult({ result: aceBackendRun.result, offers: aceBackendRun.offers })
      : undefined
  );

  const aceResultStale = $derived(Boolean(aceBackendRun && aceBackendRun.key !== aceInputKey));
  const acePickBuild = $derived(aceTheorized?.builds[0] ?? null);

  const acePickedSkillIds = $derived.by<Set<number>>(() => {
    const ids = new Set<number>();
    if (acePickBuild && aceBackendRun) {
      for (const idx of acePickBuild.finalist.build.purchases) {
        const offer = aceBackendRun.offers[idx];
        if (offer) ids.add(offer.skillId);
      }
      return ids;
    }
    if (aceSampleResult) {
      for (const row of aceSampleResult.pickedSkills) {
        ids.add(row.skillId);
      }
    }
    return ids;
  });

  const aceRuledOut = $derived(
    aceBackendRun ? ruledOutSkills(aceBackendRun.result.inert, aceBackendRun.offers) : []
  );

  const sampleOfferById = $derived(
    new Map(aceAllDisplayOffers.map((offer) => [offer.skillId, offer]))
  );

  const sampleScale = $derived(
    aceSampleResult
      ? contributionScale(aceSampleResult.pickedSkills.map((item) => ({ value: item.gain })))
      : 1
  );

  function selectPreset(presetId: string, sourceEl?: EventTarget | null): void {
    activePresetId = presetId;
    presetProvider.saveActivePresetId(presetId);
    parentLockedIds = new Set();
    parentSkippedIds = new Set();
    importError = '';
    copyFeedback = '';
    const popover =
      sourceEl instanceof HTMLElement
        ? (sourceEl.closest('[popover]') as HTMLElement | null)
        : null;
    popover?.hidePopover?.();
  }

  function handleImportPreset(sourceEl?: EventTarget | null): void {
    importError = '';
    copyFeedback = '';
    if (!importCodeInput.trim()) {
      importError = 'Paste a UMAMOE1. preset code first.';
      return;
    }
    try {
      const decoded = decodeSparkPresetCode(importCodeInput);
      const nextUsers = [...userPresets.filter((p) => p.name !== decoded.name), decoded];
      userPresets = nextUsers;
      presetProvider.saveUserPresets(nextUsers);
      importCodeInput = '';
      selectPreset(decoded.id, sourceEl);
    } catch (reason: unknown) {
      importError = reason instanceof Error ? reason.message : 'Invalid preset code.';
    }
  }

  function deleteUserPreset(presetId: string): void {
    const nextUsers = userPresets.filter((p) => p.id !== presetId);
    userPresets = nextUsers;
    presetProvider.saveUserPresets(nextUsers);
    if (activePresetId === presetId) {
      selectPreset('loop-pace');
    }
  }

  async function handleCopyActivePresetCode(): Promise<void> {
    copyFeedback = '';
    const code = encodeSparkPresetCode(activePreset);
    const ok = await copyText(code);
    copyFeedback = ok ? 'Copied UMAMOE1.' : 'Clipboard unavailable';
  }

  function toggleParentCandidate(skillId: number): void {
    const nextLocked = new Set(parentLockedIds);
    const nextSkipped = new Set(parentSkippedIds);
    if (nextLocked.has(skillId)) {
      nextLocked.delete(skillId);
      nextSkipped.add(skillId);
    } else if (nextSkipped.has(skillId)) {
      nextSkipped.delete(skillId);
    } else {
      nextLocked.add(skillId);
    }
    parentLockedIds = nextLocked;
    parentSkippedIds = nextSkipped;
  }

  function cycleLineageCount(sparkKey: string, currentCount: number, event: MouseEvent): void {
    event.stopPropagation();
    const next = new Map(lineageOverrides);
    next.set(sparkKey, (currentCount + 1) % 7);
    lineageOverrides = next;
  }

  function resetParentOverrides(): void {
    parentLockedIds = new Set();
    parentSkippedIds = new Set();
    lineageOverrides = new Map();
  }

  function toggleAceLock(skillId: number): void {
    const nextLocked = new Set(aceLockedIds);
    const nextSkipped = new Set(aceSkippedIds);
    nextSkipped.delete(skillId);
    if (nextLocked.has(skillId)) nextLocked.delete(skillId);
    else nextLocked.add(skillId);
    aceLockedIds = nextLocked;
    aceSkippedIds = nextSkipped;
  }

  function toggleAceSkip(skillId: number): void {
    const nextLocked = new Set(aceLockedIds);
    const nextSkipped = new Set(aceSkippedIds);
    nextLocked.delete(skillId);
    if (nextSkipped.has(skillId)) nextSkipped.delete(skillId);
    else nextSkipped.add(skillId);
    aceLockedIds = nextLocked;
    aceSkippedIds = nextSkipped;
  }

  async function handleRunAceOptimizer(): Promise<void> {
    if (aceBusy) return;
    if (acePricedBundle.purchases.length === 0) {
      aceError = 'No eligible hinted skills available to optimize.';
      return;
    }
    if (acePricedBundle.lockedCost > career.skillPoints) {
      aceError = 'Locked skills exceed available SP budget.';
      return;
    }

    aceBusy = true;
    aceError = '';

    try {
      await ensureSimulatorCourses();
      const ttPool =
        isTeamTrials && simulatorCourseData.courses.size > 0
          ? teamTrialsPool(
              simulatorCourseData.courses,
              aceMode as TeamTrialsMode,
              aceTrackPoolPicked[aceMode as TeamTrialsMode]
            )
          : [];
      if (isTeamTrials) {
        const problem = poolProblem(ttPool);
        if (problem) {
          if (isSample) {
            aceBackendRun = null;
            return;
          }
          aceError = problem;
          return;
        }
      }

      const uma = buildCareerSimulatorUma(career);
      const seed = Math.floor(Date.now() % 2147483647);
      const races = buildRaces({
        her: uma,
        seed,
        course: isTeamTrials ? undefined : activeCmCourse,
        pool: isTeamTrials ? ttPool : undefined,
        weights: isTeamTrials ? poolWeights(ttPool, aceMode as TeamTrialsMode) : undefined,
        setup: {
          raceInstanceId: isTeamTrials ? 0 : selectedRaceInstanceId(),
          raceType: isTeamTrials ? TEAM_TRIALS_RACE_TYPE : 0,
          season: Number(simulatorSession.season),
          weather: Number(simulatorSession.weather),
          ground: Number(simulatorSession.ground),
          startTimeType: Number(simulatorSession.startTime)
        }
      });

      if (!races) {
        if (isSample) {
          aceBackendRun = null;
          return;
        }
        aceError = 'Could not resolve race course for optimization.';
        return;
      }

      const body = buildOptimizeRequest({
        mode: aceMode,
        targetSourceInputIndex: 0,
        spBudget: career.skillPoints,
        purchases: acePricedBundle.purchases,
        locked: acePricedBundle.locked,
        scenarios: races.scenarios,
        seed,
        debuffs: {
          count: Number(aceDebuffCount) || 0,
          percent: Number(aceDebuffPercent) || 2
        }
      });

      const response = await simulatorRepository.optimize({ body: { ...body } });
      aceBackendRun = {
        result: response.result,
        offers: acePricedBundle.priced,
        budget: career.skillPoints,
        targetLabel: activeAceTargetLabel,
        mode: aceMode,
        key: aceInputKey
      };
    } catch (reason: unknown) {
      if (isSample) {
        aceBackendRun = null;
      } else {
        aceError = explainBuildError(
          reason instanceof Error ? reason.message : 'Optimizer request failed.',
          aceSkillLookup
        );
      }
    } finally {
      aceBusy = false;
    }
  }

  async function handleOpenFullOptimizer(): Promise<void> {
    if (aceOpeningFull) return;
    aceOpeningFull = true;
    const tab = window.open('', '_blank');
    try {
      const path = await buildCareerOptimizerUrl(career);
      const url = new URL(path, window.location.origin).href;
      if (tab) tab.location.replace(url);
      else window.location.assign(url);
    } catch {
      tab?.close();
    } finally {
      aceOpeningFull = false;
    }
  }

  function skillRarityFromData(
    skill: SkillData
  ): 'normal' | 'gold' | 'evolved' | 'unique-inherited' {
    if (skill.skill_id >= 900000 && skill.skill_id < 1000000) return 'unique-inherited';
    if (skill.rarity === 6) return 'evolved';
    if (skill.rarity === 2) return 'gold';
    return 'normal';
  }

  function tierLabelText(tier: ParentBuyTier | null): string {
    if (tier === 'gold') return 'Gold';
    if (tier === 'double-circle') return '◎';
    if (tier === 'white') return '○';
    return '-';
  }

  function discountPct(hintLevel: number): number {
    const clamped = Math.max(0, Math.min(5, Math.trunc(hintLevel)));
    return Math.min(50, (HINT_DISCOUNT_PCT[clamped] ?? 0) + (hasFastLearner ? 10 : 0));
  }

  function formatDeltaPct(val: number): string {
    return val > 0 ? `+${val.toFixed(1)}%` : '0%';
  }

  function formatHintLv(lv: number): string {
    const c = Math.max(0, Math.trunc(lv));
    return c >= 5 ? 'MAX' : `Lv.${c}`;
  }

  function offerNeedsText(offer: PricedOffer): string {
    if (offer.buildsOn?.owned) return `upgrades ${offer.buildsOn.skill.name}`;
    if (offer.buildsOn) return `needs ${offer.buildsOn.skill.name}`;
    if (offer.bundled?.length) return `includes ${offer.bundled.map((s) => s.name).join(', ')}`;
    return '';
  }
</script>

{#snippet parentTargetRow(row: ParentPresetTargetStatus)}
  <div
    class="target-row"
    class:is-planned={row.status === 'planned'}
    class:is-owned={row.status === 'owned'}
    class:is-missing={row.status === 'missing'}
  >
    <span class="sk-ico">
      {#if row.icon}
        <img
          src={row.icon}
          alt=""
          width="15"
          height="15"
          decoding="async"
        />
      {:else}
        <Icon
          name="star"
          size={11}
        />
      {/if}
    </span>
    <span class="sk-name">{row.name}</span>
    {#if row.isKey}
      <span class="sk-tag is-key">Key</span>
    {:else if row.tierTag}
      <span class="sk-tag">{row.tierTag}</span>
    {/if}
    <button
      type="button"
      class="lineage-chip"
      class:is-stacked={row.lineageCount >= 3}
      onclick={(e) => cycleLineageCount(row.sparkKey, row.lineageCount, e)}
      title={`Parent lineage copies: ${row.lineageCount}/6 (base% x 1.1^${row.lineageCount}). Click to adjust.`}
    >
      {row.lineageCount}/6
    </button>
    <span class="target-end">
      {#if row.status === 'planned'}
        <span class="status-pill is-planned">
          {row.ownedTier
            ? `${tierLabelText(row.ownedTier)} to ${tierLabelText(row.plannedTier)}`
            : `Buy ${tierLabelText(row.plannedTier)}`}
        </span>
        <strong class="chance-val is-good">{row.plannedChancePct.toFixed(1)}%</strong>
      {:else if row.status === 'owned'}
        <span class="status-pill is-owned">Owned {tierLabelText(row.ownedTier)}</span>
        <strong class="chance-val">{row.currentChancePct.toFixed(1)}%</strong>
      {:else if row.status === 'hinted'}
        <span class="status-pill is-hinted">{row.bestHintCost ?? 0} SP</span>
      {:else}
        <span class="status-none">No hint</span>
      {/if}
    </span>
  </div>
{/snippet}

{#snippet parentBuyTable(rows: readonly ParentSkillBuyCandidate[])}
  <table class="buy-table">
    <thead>
      <tr>
        <th
          scope="col"
          class="col-pick"
        >
          Pick
        </th>
        <th
          scope="col"
          class="col-skill"
        >
          Hinted Skill
        </th>
        <th
          scope="col"
          class="col-tier"
        >
          Tier
        </th>
        <th
          scope="col"
          class="col-lineage"
          title="Copies of this white spark in parents and grandparents (base% x 1.1^n)"
        >
          Lineage
        </th>
        <th
          scope="col"
          class="col-chance"
        >
          Roll %
        </th>
        <th
          scope="col"
          class="col-cost"
        >
          Cost
        </th>
      </tr>
    </thead>
    <tbody>
      {#each rows as row (row.skillId)}
        {@const disc = discountPct(row.hintLevel)}
        <tr
          class:is-picked={row.recommended}
          class:is-skipped={row.skipped || row.bucket === 'avoid'}
          tabindex="0"
          onclick={() => toggleParentCandidate(row.skillId)}
          onkeydown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleParentCandidate(row.skillId);
            }
          }}
          title={`Click to cycle Auto, Lock, or Skip. ${row.tierLabel} base ${row.baseChancePct}% x 1.1^${row.lineageCount} = ${row.finalChancePct.toFixed(1)}%`}
        >
          <td class="col-pick">
            <span
              class="pick-pill"
              class:is-lock={row.locked}
              class:is-buy={row.recommended && !row.locked}
              class:is-skip={row.skipped}
            >
              {row.locked ? 'LOCK' : row.skipped ? 'SKIP' : row.recommended ? 'BUY' : '-'}
            </span>
          </td>
          <td class="col-skill">
            <div class="skill-cell">
              <span class="chip-wrap">
                <SkillChip
                  name={row.name}
                  icon={row.icon}
                  rarity={row.tier === 'gold' ? 'gold' : 'normal'}
                  variant="row"
                />
              </span>
              {#if row.bucket === 'needed'}
                <span class="sk-tag is-need">Need</span>
              {:else if row.bucket === 'nice'}
                <span class="sk-tag is-nice">Nice</span>
              {:else if row.bucket === 'avoid'}
                <span class="sk-tag is-avoid">Avoid</span>
              {/if}
              {#if row.upgradesOwnedTier}
                <span class="sk-tag is-upgrade">Upgr</span>
              {/if}
            </div>
          </td>
          <td class="col-tier">
            <span
              class="tier-badge"
              class:is-gold={row.tier === 'gold'}
              class:is-double={row.tier === 'double-circle'}
            >
              {row.tierLabel}
            </span>
          </td>
          <td class="col-lineage">
            <button
              type="button"
              class="lineage-chip"
              class:is-stacked={row.lineageCount >= 3}
              onclick={(e) => cycleLineageCount(row.sparkKey, row.lineageCount, e)}
              title={`Parent lineage copies: ${row.lineageCount}/6. Click to cycle 0/6 to 6/6.`}
            >
              {row.lineageCount}/6
            </button>
          </td>
          <td class="col-chance">
            <div class="chance-cell">
              <strong
                class="chance-val"
                class:is-gold={row.finalChancePct >= 40}
                class:is-good={row.finalChancePct >= 25 && row.finalChancePct < 40}
              >
                {row.finalChancePct.toFixed(1)}%
              </strong>
              {#if row.upgradesOwnedTier}
                <span class="chance-delta">{formatDeltaPct(row.marginalChancePct)}</span>
              {/if}
            </div>
          </td>
          <td class="col-cost">
            <div class="cost-cell">
              <span class="hint-tag">{formatHintLv(row.hintLevel)}</span>
              {#if disc > 0 && row.spCost < row.baseCost}
                <s class="base-strike">{row.baseCost}</s>
              {/if}
              <SkillPoints value={row.totalCostWithPrereq} />
            </div>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/snippet}

<section
  class="finish-screen"
  aria-label="Career finish skill purchase planner"
>
  <header class="finish-topbar">
    <div class="finish-identity">
      {#if career.traineeImage}
        <Artwork
          src={career.traineeImage}
          alt={career.traineeName}
          kind="character"
          size="xs"
        />
      {/if}
      <h2 title={career.traineeName}>{career.traineeName}</h2>
      <span class="finish-rating">
        <RankBadge
          score={ratingFloor}
          size="sm"
        />
        <strong>{ratingFloor.toLocaleString('en-US')}</strong>
      </span>
    </div>

    <div class="finish-topbar-controls">
      <SegmentedControl
        label="Build goal"
        compact
        options={PURPOSE_OPTIONS}
        value={purpose}
        onchange={(next) => (purpose = next as FinishBuildPurpose)}
      />

      {#if purpose === 'parent'}
        <div class="popover-anchor popover-anchor--preset">
          <InspectPopover
            label="Switch parent skill list"
            align="end"
            onopenchange={(open) => {
              presetPopoverOpen = open;
            }}
          >
            {#snippet trigger()}
              <span
                class="topbar-trigger"
                class:is-open={presetPopoverOpen}
              >
                <Icon
                  name="cards"
                  size={12}
                />
                <strong class="trigger-val">{activePreset.name}</strong>
                <Icon
                  name="chevron"
                  size={11}
                />
              </span>
            {/snippet}

            <div class="preset-popover">
              <div class="pop-head">
                <strong>Skill Lists</strong>
                <span>Choose your parent target list or import UMAMOE1.</span>
              </div>

              <div class="preset-pop-list">
                <div class="preset-group-label">Loop Presets</div>
                {#each loopBuiltIns as preset (preset.id)}
                  <button
                    type="button"
                    class="preset-option"
                    class:is-active={activePreset.id === preset.id}
                    onclick={(e) => selectPreset(preset.id, e.currentTarget)}
                  >
                    <span class="preset-opt-main">
                      <span class="preset-opt-name">{preset.name}</span>
                      <span class="preset-opt-sub">
                        {preset.skill_ids.length} needed, {preset.nice_skill_ids.length} nice
                      </span>
                    </span>
                    {#if activePreset.id === preset.id}
                      <Icon
                        name="check"
                        size={13}
                      />
                    {/if}
                  </button>
                {/each}

                <div class="preset-group-label">Ladder Generics</div>
                {#each ladderBuiltIns as preset (preset.id)}
                  <button
                    type="button"
                    class="preset-option"
                    class:is-active={activePreset.id === preset.id}
                    onclick={(e) => selectPreset(preset.id, e.currentTarget)}
                  >
                    <span class="preset-opt-main">
                      <span class="preset-opt-name">{preset.name}</span>
                      <span class="preset-opt-sub">
                        {preset.skill_ids.length} needed, {preset.nice_skill_ids.length} nice
                      </span>
                    </span>
                    {#if activePreset.id === preset.id}
                      <Icon
                        name="check"
                        size={13}
                      />
                    {/if}
                  </button>
                {/each}

                {#if userPresets.length > 0}
                  <div class="preset-group-label">Imported</div>
                  {#each userPresets as preset (preset.id)}
                    <div class="preset-user-row">
                      <button
                        type="button"
                        class="preset-option"
                        class:is-active={activePreset.id === preset.id}
                        onclick={(e) => selectPreset(preset.id, e.currentTarget)}
                      >
                        <span class="preset-opt-main">
                          <span class="preset-opt-name">{preset.name}</span>
                          <span class="preset-opt-sub">
                            {preset.skill_ids.length} needed, {preset.nice_skill_ids.length} nice
                          </span>
                        </span>
                        {#if activePreset.id === preset.id}
                          <Icon
                            name="check"
                            size={13}
                          />
                        {/if}
                      </button>
                      <IconButton
                        icon="trash"
                        size="sm"
                        label={`Delete ${preset.name}`}
                        onclick={() => deleteUserPreset(preset.id)}
                      />
                    </div>
                  {/each}
                {/if}
              </div>

              <div class="preset-import-box">
                <div class="preset-import-row">
                  <input
                    type="text"
                    class="preset-import-input"
                    placeholder="Paste UMAMOE1. code..."
                    aria-label="Paste UMAMOE1 preset code"
                    bind:value={importCodeInput}
                    onkeydown={(e) => {
                      if (e.key === 'Enter') handleImportPreset(e.currentTarget);
                    }}
                  />
                  <Button
                    variant="primary"
                    size="sm"
                    onclick={(e) => handleImportPreset(e.currentTarget)}
                  >
                    Import
                  </Button>
                </div>
                {#if importError}
                  <div class="preset-import-error">{importError}</div>
                {/if}
                {#if activePreset.group !== 'general'}
                  <div class="preset-export-row">
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="copy"
                      onclick={handleCopyActivePresetCode}
                    >
                      {copyFeedback || 'Copy UMAMOE1.'}
                    </Button>
                  </div>
                {/if}
              </div>
            </div>
          </InspectPopover>
        </div>
      {:else}
        <Button
          variant="secondary"
          size="sm"
          icon="external"
          disabled={aceOpeningFull}
          onclick={handleOpenFullOptimizer}
        >
          Full Optimizer
        </Button>
      {/if}
    </div>
  </header>

  <div class="finish-overview-band">
    <div class="statline-grid">
      {#each readiness.perStatTiers as st (st.statIndex)}
        {@const statKey = CAREER_STAT_KEYS[st.statIndex]}
        {@const statRank = getStatRankInfo(st.value)}
        <div
          class="statline-cell"
          title={`${STAT_SHORT_LABELS[st.statIndex]} ${st.value} (${statRank.label}, ${st.threeStarChancePct}% 3★ Blue tier)`}
        >
          <span class="statline-top">
            {#if statKey}
              <img
                src={statIcon(statKey)}
                alt=""
                width="12"
                height="12"
                decoding="async"
              />
            {/if}
            <span class="statline-label">{STAT_SHORT_LABELS[st.statIndex]}</span>
            <img
              class="statline-rank-ico"
              src={statusRankIcon(statRank.iconIndex)}
              alt={statRank.label}
              width="14"
              height="14"
              decoding="async"
            />
          </span>
          <strong class="statline-val">{st.value}</strong>
          {#if purpose === 'parent'}
            <span
              class="statline-tier"
              class:is-high={st.threeStarChancePct >= 10}
              class:is-zero={st.threeStarChancePct === 0}
            >
              {st.threeStarChancePct}% 3★
            </span>
          {/if}
        </div>
      {/each}
    </div>

    <div class="overview-summary">
      <div class="overview-facts">
        <span class="sp-bank-box">
          <SkillPoints
            value={purpose === 'parent' ? parentPlan.spentSp : career.skillPoints}
            budget={purpose === 'parent' ? parentPlan.budget : undefined}
            emphasis
          />
          {#if hasFastLearner}
            <Badge tone="success">-10%</Badge>
          {/if}
        </span>

        {#if purpose === 'parent'}
          <span class="overview-sep">
            {parentPlan.remainingSp} SP left ({parentPlan.pickedCount} buys)
          </span>
          {#if activePreset.group !== 'general'}
            <span class="overview-impact">
              Avg
              <strong>
                {parentPlan.beforeExpectedNeeded.toFixed(1)} to {parentPlan.afterExpectedNeeded.toFixed(
                  1
                )}
              </strong>
              needed hits
              <strong class:is-good={parentPlan.afterAnyNeededPct >= 50}>
                ({parentPlan.afterAnyNeededPct.toFixed(0)}% for 1+)
              </strong>
            </span>
          {:else}
            <span class="overview-impact">
              Avg <strong>
                {parentPlan.beforeExpectedWhites} to {parentPlan.afterExpectedWhites}
              </strong>
              white sparks
            </span>
          {/if}
        {:else}
          <span class="overview-sep">
            {skillHints.length} hints, {learnedSkills.length} learned
          </span>
          {#if projectedRankProgress.nextRankLabel}
            <span class="overview-sep">
              {projectedRankProgress.pointsToNext.toLocaleString('en-US')} to {projectedRankProgress.nextRankLabel}
            </span>
          {/if}
        {/if}
      </div>

      <div class="overview-actions">
        {#if purpose === 'parent'}
          <span
            class="overview-blue-chip"
            title={readiness.eligiblePinkKeys.map((k) => PINK_APTITUDE_LABELS[k]).join(', ')}
          >
            3★ Blue {readiness.any3StarBluePct.toFixed(1)}%
          </span>
          <InspectPopover
            label="Parent spark calculation"
            align="end"
          >
            {#snippet trigger()}
              <InfoIcon />
            {/snippet}
            <p class="formula-help">
              Each purchased skill rolls its white spark at base% x 1.1^n, where base% is 20% for
              White (○), 25% for Double Circle (◎), and 40% for Gold, and n (0 to 6) is how many
              parents and grandparents carry that spark. Avg needed hits adds the roll chance of
              every owned and planned Needed skill on your active list.
            </p>
          </InspectPopover>
          {#if parentLockedIds.size > 0 || parentSkippedIds.size > 0 || lineageOverrides.size > 0}
            <Button
              variant="secondary"
              size="sm"
              onclick={resetParentOverrides}
            >
              Reset
            </Button>
          {/if}
          {#if onopenSparksDemo}
            <Button
              variant="secondary"
              size="sm"
              onclick={onopenSparksDemo}
            >
              Next: Sparks
            </Button>
          {/if}
        {/if}
      </div>
    </div>
  </div>

  {#if purpose === 'parent'}
    <div class="finish-body-grid">
      <div class="finish-pane finish-pane--primary">
        <div class="pane-head">
          <div class="pane-head-left">
            <h3>Buyable Hints</h3>
            <span class="pane-meta">White 20%, ◎ 25%, Gold 40% x 1.1^n</span>
          </div>
          {#if otherParentCandidates.length > 0}
            <Button
              variant={showOtherParentHints ? 'primary' : 'secondary'}
              size="sm"
              onclick={() => (showOtherParentHints = !showOtherParentHints)}
            >
              {showOtherParentHints
                ? `Hide Other (${otherParentCandidates.length})`
                : `Other Hints (${otherParentCandidates.length})`}
            </Button>
          {/if}
        </div>

        <div class="buy-table-scroll">
          {#if visibleParentCandidates.length > 0}
            {@render parentBuyTable(visibleParentCandidates)}
          {:else}
            <div class="empty-pane-msg">No unbought skill hints available.</div>
          {/if}
        </div>
      </div>

      <div class="finish-pane finish-pane--secondary">
        <div class="pane-head">
          <div class="pane-head-left">
            <h3>Skill List</h3>
            <span class="preset-pill">{activePreset.name}</span>
          </div>
          <span class="pane-meta">
            {parentPlan.plannedPresetNeededCount}/{parentPlan.totalPresetNeededCount} covered
          </span>
        </div>

        <div class="target-lists-wrap">
          <div class="target-col">
            <div class="sub-bar">
              <span>
                Needed ({parentPlan.ownedPresetNeededCount} owned, {Math.max(
                  0,
                  parentPlan.plannedPresetNeededCount - parentPlan.ownedPresetNeededCount
                )} planned)
              </span>
              <span>Lineage / Roll %</span>
            </div>
            {#if parentPlan.neededTargets.length > 0}
              {#each parentPlan.neededTargets as row (row.id)}
                {@render parentTargetRow(row)}
              {/each}
            {:else}
              <div class="empty-pane-msg">
                Select a Loop or Ladder list to track needed targets.
              </div>
            {/if}
          </div>

          <div class="target-col">
            <div class="sub-bar">
              <span>Nice ({parentPlan.niceTargets.length})</span>
              <span>Lineage / Roll %</span>
            </div>
            {#if parentPlan.niceTargets.length > 0}
              {#each parentPlan.niceTargets as row (row.id)}
                {@render parentTargetRow(row)}
              {/each}
            {:else}
              <div class="empty-pane-msg">No Nice skills in this list.</div>
            {/if}
          </div>
        </div>

        <div class="learned-foot">
          <div class="pane-head">
            <div class="pane-head-left">
              <h3>Already Learned ({learnedSkills.length})</h3>
              {#if newlyBoughtSkillIds && newlyBoughtSkillIds.size > 0}
                <Badge tone="success">{newlyBoughtSkillIds.size} new</Badge>
              {/if}
            </div>
            <Button
              variant="secondary"
              size="sm"
              onclick={() => (showLearnedDrawer = !showLearnedDrawer)}
            >
              {showLearnedDrawer ? 'Hide' : 'Show'}
            </Button>
          </div>
          {#if showLearnedDrawer}
            <div class="learned-compact-grid">
              {#each learnedSkills as sk (`learned-${sk.skillId}`)}
                <SkillChip
                  name={sk.name}
                  icon={sk.icon}
                  rarity={sk.rarity}
                  variant="row"
                  fill
                />
              {/each}
            </div>
          {/if}
        </div>
      </div>
    </div>
  {:else}
    <div class="ace-goal-bar">
      <div class="ace-goal-left">
        <div class="ace-mode-select">
          <SelectField
            id="finish-build-mode"
            label="Plan for"
            hideLabel
            prefixIcon="race"
            options={MODE_OPTIONS}
            value={aceMode}
            onchange={(next) => {
              aceMode = next as OptimizeMode;
            }}
          />
        </div>

        {#if isTeamTrials}
          <span class="ace-tracks-btn">
            <Button
              variant="secondary"
              size="sm"
              icon="course"
              onclick={() => (trackPoolDialogOpen = true)}
            >
              Tracks ({activeTtPool.length || 'JRA'})
            </Button>
          </span>
        {/if}

        <button
          type="button"
          class="ace-conditions-btn"
          onclick={() => (raceSetupDialogOpen = true)}
          aria-label="Edit course and race conditions"
          title="Edit course, ground, weather, season, time, and debuffs"
        >
          <span class="ace-cond-group">
            {#if !isTeamTrials}
              <span class="ace-cond-course">{activeCmShortLabel}</span>
              <span
                class="ace-cond-sep"
                aria-hidden="true"
              ></span>
            {/if}
            <span class="ace-cond-ground">{activeGroundLabel}</span>
            <span class="ace-cond-icons">
              <img
                src={activeWeatherOption.image}
                alt={activeWeatherOption.label}
                title={activeWeatherOption.label}
                width="17"
                height="17"
              />
              <img
                src={activeSeasonOption.image}
                alt={activeSeasonOption.label}
                title={activeSeasonOption.label}
                width="17"
                height="17"
              />
              <img
                src={activeTimeOption.image}
                alt={activeTimeOption.label}
                title={activeTimeOption.label}
                width="17"
                height="17"
              />
            </span>
            {#if activeDebuffNum > 0}
              <span class="ace-cond-debuff">{activeDebuffNum}×{aceDebuffPercent}%</span>
            {/if}
          </span>
          <span
            class="ace-cond-tune"
            aria-hidden="true"
          >
            <Icon
              name="tune"
              size={13}
            />
          </span>
        </button>
      </div>

      <div class="ace-goal-cta">
        <Button
          variant="primary"
          size="sm"
          icon="play"
          disabled={aceBusy}
          onclick={handleRunAceOptimizer}
        >
          {aceBusy ? 'Planning...' : aceResultStale ? 'Re-plan' : 'Plan skills'}
        </Button>
      </div>
    </div>

    <div class="finish-body-grid ace-body-grid">
      <div class="finish-pane finish-pane--primary">
        <div class="pane-head">
          <div class="pane-head-left">
            <h3>Recommended Build</h3>
            {#if aceResultStale}
              <Badge tone="warning">Setup changed</Badge>
            {/if}
          </div>
          <span class="pane-meta">{activeAceTargetLabel}</span>
        </div>

        <div class="ace-result-body">
          {#if aceBusy}
            <div class="ace-status-strip">
              <strong>Planning optimal build...</strong>
              <span>
                {acePricedBundle.purchases.length} hints within {career.skillPoints} SP
              </span>
            </div>
          {:else if aceError}
            <div class="ace-status-strip is-error">
              <strong>{aceError}</strong>
              <Button
                variant="secondary"
                size="sm"
                icon="refresh"
                onclick={handleRunAceOptimizer}
              >
                Retry
              </Button>
            </div>
          {:else if aceBackendRun && aceTheorized && acePickBuild}
            <div class="ace-native-summary">
              <BuildSummary
                count={acePickBuild.count}
                spCost={acePickBuild.finalist.sp_cost}
                budget={aceBackendRun.budget}
              />
            </div>
            <div class="ace-native-columns">
              <BuildColumns
                builds={aceTheorized.builds.slice(0, 2)}
                skillUnit={aceTheorized.skillUnit}
                phaseBounds={aceTheorized.phaseBounds}
                field={aceBackendRun.result.objective === 'field_place'}
                checkRaces={aceBackendRun.result.validation_runs_per_finalist_per_scenario ?? 0}
              />
            </div>
            {#if aceRuledOut.length > 0}
              <div class="sub-bar">
                <span>Ruled out on this course ({aceRuledOut.length})</span>
                <span>0% proc</span>
              </div>
              <div class="inert-list">
                {aceRuledOut.map((o) => o.offer.skill.name).join(', ')}
              </div>
            {/if}
          {:else if aceSampleResult}
            <div class="ace-native-summary">
              <BuildSummary
                count={aceSampleResult.pickedSkills.length}
                spCost={aceSampleResult.spentSp}
                budget={career.skillPoints}
              />
              <span class="ace-sample-gain">
                +{aceSampleResult.unitLabel === 'L'
                  ? `${aceSampleResult.totalGain.toFixed(2)} L`
                  : `${aceSampleResult.totalGain.toLocaleString('en-US')} TT pts`}
              </span>
            </div>

            <div class="sub-bar">
              <span>Recommended Buys</span>
              <span>SP / {aceSampleResult.unitLabel === 'L' ? 'Gain' : 'Pts'}</span>
            </div>

            <ul class="ace-native-rows">
              {#each aceSampleResult.pickedSkills as item (item.skillId)}
                {@const matchedOffer = sampleOfferById.get(item.skillId)}
                {#if matchedOffer}
                  <li>
                    <BuildSkillRow
                      offer={matchedOffer}
                      via={[]}
                      cost={item.cost}
                      value={item.gain}
                      unit={aceSampleResult.unitLabel === 'L' ? 'lengths' : 'score'}
                      fire={{ rate: item.fireRatePct / 100, mean_m: 1100 }}
                      source="physics"
                      countGated={false}
                      locked={item.locked}
                      scale={sampleScale}
                      phaseBounds={[0, 333, 1333, 1666, 2000]}
                      context="in this build"
                    />
                  </li>
                {/if}
              {/each}
            </ul>

            {#if aceSampleResult.inertNames.length > 0}
              <div class="sub-bar">
                <span>Ruled out on this course ({aceSampleResult.inertNames.length})</span>
                <span>0% proc</span>
              </div>
              <div class="inert-list">{aceSampleResult.inertNames.join(', ')}</div>
            {/if}
          {:else}
            <div class="ace-status-strip">
              <span>
                Ready to evaluate {acePricedBundle.purchases.length} hints within
                {career.skillPoints.toLocaleString('en-US')} SP for {activeAceTargetLabel}
              </span>
            </div>
          {/if}
        </div>
      </div>

      <div class="finish-pane finish-pane--secondary">
        <div class="pane-head">
          <div class="pane-head-left">
            <h3>Skills on Offer ({aceAllDisplayOffers.length})</h3>
            <span class="pane-meta">
              <SkillPoints value={aceTotalOfferCost} /> total
            </span>
          </div>
          {#if aceLockedIds.size > 0 || aceSkippedIds.size > 0}
            <Button
              variant="secondary"
              size="sm"
              onclick={() => {
                aceLockedIds = new Set();
                aceSkippedIds = new Set();
              }}
            >
              Reset
            </Button>
          {/if}
        </div>

        <div class="ace-offers-scroll">
          <ul class="ace-offer-list">
            {#each aceAllDisplayOffers as offer (offer.skillId)}
              {@const isLocked = aceLockedIds.has(offer.skillId)}
              {@const isSkipped = aceSkippedIds.has(offer.skillId)}
              {@const isPicked = acePickedSkillIds.has(offer.skillId)}
              {@const needsText = offerNeedsText(offer)}
              <li
                class="ace-offer-row"
                class:is-picked={isPicked}
                class:is-locked={isLocked}
                class:is-skipped={isSkipped}
              >
                <div class="ace-offer-skill">
                  <SkillChip
                    name={offer.skill.name}
                    icon={skillIcon(offer.skill.icon)}
                    rarity={skillRarityFromData(offer.skill)}
                    variant="row"
                  />
                  {#if needsText}
                    <span class="ace-offer-needs">{needsText}</span>
                  {/if}
                </div>

                <div class="ace-offer-meta">
                  <span class="hint-tag">{formatHintLv(offer.hint)}</span>
                  <span class="cost-cell">
                    {#if offer.cost < offer.base}
                      <s class="base-strike">{offer.base}</s>
                    {/if}
                    <SkillPoints value={offer.cost} />
                  </span>
                  <IconButton
                    icon={isLocked ? 'lock' : 'lock-open'}
                    size="sm"
                    selected={isLocked}
                    label={isLocked
                      ? `Unlock ${offer.skill.name}`
                      : `Lock ${offer.skill.name} into every build`}
                    onclick={() => toggleAceLock(offer.skillId)}
                  />
                  <IconButton
                    icon={isSkipped ? 'eye' : 'eye-off'}
                    size="sm"
                    selected={isSkipped}
                    label={isSkipped
                      ? `Include ${offer.skill.name}`
                      : `Exclude ${offer.skill.name}`}
                    onclick={() => toggleAceSkip(offer.skillId)}
                  />
                </div>
              </li>
            {/each}
          </ul>
        </div>
      </div>
    </div>

    <Dialog
      bind:open={raceSetupDialogOpen}
      title="Race Setup"
      icon="race"
      maxWidth="580px"
      compact
    >
      <div class="race-setup-dialog">
        {#if !isTeamTrials}
          {#if simulatorCourseData.courses.size > 0}
            <div class="dialog-course-head">
              <span class="dialog-section-label">Course</span>
              <CourseButtons />
            </div>
            <div class="dialog-course-pickers">
              <RaceBar
                bare
                courseOnly
              />
            </div>
          {:else}
            <div class="dialog-quick-courses">
              <span class="dialog-section-label">Course</span>
              <div class="quick-course-grid">
                {#each QUICK_CM_COURSES as presetCourse (presetCourse.course_id)}
                  <button
                    type="button"
                    class="quick-course-btn"
                    class:is-active={activeCmCourse.course_id === presetCourse.course_id}
                    onclick={() => {
                      fallbackCmCourseId = presetCourse.course_id;
                    }}
                  >
                    <strong>{trackName(presetCourse.race_track_id)}</strong>
                    <span>
                      {presetCourse.surface === 2 ? 'Dirt' : 'Turf'}
                      {presetCourse.distance}m
                    </span>
                  </button>
                {/each}
              </div>
            </div>
          {/if}
        {/if}

        <div class="dialog-conditions-grid">
          <div class="dialog-cond-full">
            <ToggleField
              id="finish-build-ground"
              label="Ground"
              options={GROUND_OPTIONS}
              bind:value={simulatorSession.ground}
            />
          </div>
          <ToggleField
            id="finish-build-weather"
            label="Weather"
            options={WEATHER_OPTIONS}
            bind:value={simulatorSession.weather}
          />
          <ToggleField
            id="finish-build-season"
            label="Season"
            options={SEASON_OPTIONS}
            bind:value={simulatorSession.season}
          />
          <div class="dialog-cond-full">
            <ToggleField
              id="finish-build-time"
              label="Time of day"
              options={TIME_OPTIONS}
              bind:value={simulatorSession.startTime}
            />
          </div>
          <TextField
            id="finish-debuffs"
            label="HP debuffs"
            type="number"
            min={0}
            max={256}
            bind:value={aceDebuffCount}
          />
          <TextField
            id="finish-debuff-pct"
            label="% HP each"
            type="number"
            min={0.1}
            max={100}
            step={0.5}
            bind:value={aceDebuffPercent}
          />
        </div>
      </div>

      {#snippet actions()}
        <Button
          variant="primary"
          size="sm"
          onclick={() => (raceSetupDialogOpen = false)}
        >
          Done
        </Button>
      {/snippet}
    </Dialog>

    {#if isTeamTrials}
      <Dialog
        bind:open={trackPoolDialogOpen}
        title={`${MODE_LABELS[aceMode]} Tracks`}
        description="Toggle which courses the optimizer draws from."
        icon="course"
        maxWidth="760px"
        compact
      >
        <TrackPool
          mode={aceMode as TeamTrialsMode}
          courseLookup={simulatorCourseData.courses}
          bind:picked={
            () => aceTrackPoolPicked[aceMode as TeamTrialsMode],
            (val) => {
              aceTrackPoolPicked = {
                ...aceTrackPoolPicked,
                [aceMode as TeamTrialsMode]: val
              };
            }
          }
        />
      </Dialog>
    {/if}
  {/if}
</section>

<style>
  @import './career-end-skill-buy-view.css';
</style>
