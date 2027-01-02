<script lang="ts">
  import { skillTier } from '@/lib/game-data/skills/skill-priorities';
  import { onMount, untrack } from 'svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import LoopPresetPicker from './LoopPresetPicker.svelte';
  import RankBadge from './RankBadge.svelte';
  import SkillChip from './SkillChip.svelte';
  import SkillPoints from './SkillPoints.svelte';
  import { skillIcon } from '@/lib/game-assets/art-links';
  import { describeCourse, trackName, type RaceCourse } from '@/lib/game-data/racing/courses';
  import { getStatRankInfo } from '@/lib/rank';
  import { isEvoSkill, loadReleasedSkillIds, type SkillData } from '@/lib/game-data/skills/skills';
  import { resourceCache } from '@/services/resources/resource-cache';
  import {
    buildAceSkillOffers,
    nextAceOfferOverrides
  } from '@/pages/companion/career/career-end-ace-offers';
  import {
    bestRunningStyle,
    buildCareerOptimizerUrl,
    buildCareerSimulatorUma,
    type CareerSkillBadgeData,
    type CareerSkillHintData,
    type LiveCareerViewModel
  } from '@/pages/companion/career/career-helper';
  import type { RunningStyle } from '@/pages/simulator/setup/trainee';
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
  import { estimateRatingAfterBuys } from '@/pages/companion/career/career-end-rating';
  import {
    nextRankProgress,
    type RawAptitudeValues
  } from '@/pages/companion/career/career-planner';
  import {
    computeLiveSparkReadiness,
    PINK_APTITUDE_LABELS
  } from '@/pages/companion/career/career-sparks';
  import {
    ACTIVE_SPARK_PRESET_STORAGE_KEY,
    ACTIVE_SPARK_PRESET_UPDATED_EVENT,
    createDummySparkPresetProvider,
    GENERAL_SPARK_PRESET,
    SPARK_PRESETS_STORAGE_KEY,
    USER_SPARK_PRESETS_UPDATED_EVENT,
    mergeSparkPresets,
    type SparkPresetProvider,
    type SparkSkillPreset
  } from '@/pages/companion/career/spark-presets';
  import {
    buildOptimizeRequest,
    type OptimizeMode,
    type OptimizeTtGoal
  } from '@/pages/simulator/requests/optimize-request';
  import {
    contributionScale,
    ruledOutSkills,
    theorizedResult,
    valueText,
    type TheorizedResult
  } from '@/pages/simulator/reports/outcomes/build/build-result';
  import BuildColumns from '@/pages/simulator/reports/outcomes/build/BuildColumns.svelte';
  import BuildSkillRow from '@/pages/simulator/reports/outcomes/build/BuildSkillRow.svelte';
  import CourseButtons from '@/pages/simulator/shell/CourseButtons.svelte';
  import SimulatorCmPresets from '@/pages/simulator/courses/SimulatorCmPresets.svelte';
  import RaceBar from '@/pages/simulator/shell/RaceBar.svelte';
  import ToggleField from '@/pages/simulator/shell/ToggleField.svelte';
  import { buildRaces } from '@/pages/simulator/setup/build/build-races';
  import { explainBuildError } from '@/pages/simulator/setup/build/build-run';
  import { isFreeEvoOffer, type PricedOffer } from '@/pages/simulator/setup/build/skill-offers';
  import TrackPool from '@/pages/simulator/setup/build/TrackPool.svelte';
  import {
    defaultPool,
    poolProblem,
    poolWeights,
    teamTrialsCourses,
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
  import { openTab, openWithoutTab } from '@/services/umapyon/umapyon-bridge';

  type FinishBuildPurpose = 'parent' | 'ace';
  type TeamTrialsGoal = OptimizeTtGoal;

  interface Props {
    career: LiveCareerViewModel;
    ratingFloor: number;
    stats: readonly [number, number, number, number, number];
    rawAptitudes: RawAptitudeValues | null;
    learnedSkills: CareerSkillBadgeData[];
    buyableSkills: CareerSkillHintData[];
    newlyBoughtSkillIds?: ReadonlySet<number> | null;
    skillsCatalog?: ReadonlyMap<number, SkillData>;
    winSaddleIds?: readonly number[];
    g1SaddleGroups?: ReadonlyMap<number, number>;
    hasFastLearner?: boolean;
    initialLineageCounts?: ReadonlyMap<string, number>;
    presetProvider?: SparkPresetProvider;
    isSample?: boolean;
  }

  let {
    career,
    ratingFloor,
    stats,
    rawAptitudes,
    learnedSkills,
    buyableSkills,
    newlyBoughtSkillIds = null,
    skillsCatalog,
    winSaddleIds = [],
    g1SaddleGroups,
    hasFastLearner = false,
    initialLineageCounts,
    presetProvider = createDummySparkPresetProvider(),
    isSample = false
  }: Props = $props();

  const PURPOSE_OPTIONS = [
    { value: 'parent', label: 'Looping' },
    { value: 'ace', label: 'Ace / TT' }
  ];

  const RUNNING_STYLE_META: ReadonlyArray<{
    value: RunningStyle;
    label: string;
    fullName: string;
    aptitudeIndex: number;
  }> = [
    { value: 'Nige', label: 'Front', fullName: 'Front Runner', aptitudeIndex: 0 },
    { value: 'Senko', label: 'Pace', fullName: 'Pace Chaser', aptitudeIndex: 1 },
    { value: 'Sashi', label: 'Late', fullName: 'Late Surger', aptitudeIndex: 2 },
    { value: 'Oikomi', label: 'End', fullName: 'End Closer', aptitudeIndex: 3 }
  ];

  const ACE_FORMAT_OPTIONS = [
    { value: 'cm', label: 'Champions Meeting' },
    { value: 'tt', label: 'Team Trials' }
  ];

  const TT_DISTANCE_OPTIONS: Array<{ value: TeamTrialsMode; label: string }> = [
    { value: 'tt_sprint', label: 'Sprint' },
    { value: 'tt_mile', label: 'Mile' },
    { value: 'tt_medium', label: 'Medium' },
    { value: 'tt_long', label: 'Long' },
    { value: 'tt_dirt', label: 'Dirt' }
  ];

  const TT_GOAL_OPTIONS: Array<{ value: TeamTrialsGoal; label: string; title: string }> = [
    {
      value: 'points',
      label: 'TT Points',
      title:
        'Optimize raw Team Trials points per race including placement and good positioning alongside skill activations, strong start, target time and rushing'
    },
    {
      value: 'procs',
      label: 'Skill Procs',
      title:
        'Optimize own raw Team Trials points only: skill activations, strong start, target time and rushing, ignoring placement'
    },
    {
      value: 'rating',
      label: 'Uma Rating',
      title:
        'Maximize career Uma skill rating (evaluation score scaled by her aptitudes across all offered skills)'
    }
  ];

  const MODE_LABELS: Record<OptimizeMode, string> = {
    cm: 'Champions Meeting',
    tt_sprint: 'Team Trials (Sprint)',
    tt_mile: 'Team Trials (Mile)',
    tt_medium: 'Team Trials (Medium)',
    tt_long: 'Team Trials (Long)',
    tt_dirt: 'Team Trials (Dirt)'
  };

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

  let parentLockedIds = $state.raw<Set<number>>(new Set());
  let parentSkippedIds = $state.raw<Set<number>>(new Set());
  let lineageOverrides = $state.raw<Map<string, number>>(new Map());
  let showOtherParentHints = $state(false);
  let showLearnedDrawer = $state(false);
  let showAceBoughtDrawer = $state(true);
  let skillListTab = $state<'needed' | 'nice'>('needed');
  let showMissingSkillTargets = $state(true);

  let aceMode = $state<OptimizeMode>('cm');
  let lastTtMode = $state<TeamTrialsMode>('tt_mile');
  let aceTtGoal = $state<TeamTrialsGoal>('points');
  let aceRunningStyleOverride = $state<RunningStyle | null>(null);
  let fallbackCmCourseId = $state<number>(10606);
  let aceDebuffCount = $state<string>('0');
  let aceDebuffPercent = $state<string>('2');
  let aceTrackPoolPicked = $state<Partial<Record<TeamTrialsMode, number[]>>>({});
  let cmPresetsDialogOpen = $state(false);
  let courseDialogOpen = $state(false);
  let conditionsDialogOpen = $state(false);
  let debuffsDialogOpen = $state(false);
  let trackPoolDialogOpen = $state(false);
  let aceLockedIds = $state.raw<Set<number>>(new Set());
  let aceSkippedIds = $state.raw<Set<number>>(new Set());
  let releasedSkillIds = $state.raw<ReadonlySet<number> | undefined>(undefined);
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
    let active = true;
    void ensureSimulatorCourses();
    const refreshReleasedSkills = (): void => {
      void loadReleasedSkillIds()
        .then((ids) => {
          if (active && ids.size > 0) releasedSkillIds = ids;
        })
        .catch(() => {
          // Keep evolutions usable when simulator_skills is unavailable.
        });
    };
    refreshReleasedSkills();
    const stopResourceUpdates = resourceCache.onUpdate((name) => {
      if (name === 'simulator_skills') refreshReleasedSkills();
    });
    const handleActiveSync = (): void => {
      const next = presetProvider.loadActivePresetId();
      if (next !== activePresetId) {
        activePresetId = next;
        parentLockedIds = new Set();
        parentSkippedIds = new Set();
      }
    };
    const handleUsersSync = (): void => {
      userPresets = presetProvider.loadUserPresets();
    };
    const handleStorage = (event: StorageEvent): void => {
      if (event.key === ACTIVE_SPARK_PRESET_STORAGE_KEY || event.key === null) {
        handleActiveSync();
      }
      if (event.key === SPARK_PRESETS_STORAGE_KEY || event.key === null) {
        handleUsersSync();
      }
    };
    window.addEventListener(ACTIVE_SPARK_PRESET_UPDATED_EVENT, handleActiveSync);
    window.addEventListener(USER_SPARK_PRESETS_UPDATED_EVENT, handleUsersSync);
    window.addEventListener('storage', handleStorage);
    return () => {
      active = false;
      stopResourceUpdates();
      window.removeEventListener(ACTIVE_SPARK_PRESET_UPDATED_EVENT, handleActiveSync);
      window.removeEventListener(USER_SPARK_PRESETS_UPDATED_EVENT, handleUsersSync);
      window.removeEventListener('storage', handleStorage);
    };
  });

  $effect(() => {
    saveSimulatorCourse();
  });

  const allPresets = $derived<SparkSkillPreset[]>(mergeSparkPresets(builtInPresets, userPresets));
  const builtInIdSet = $derived(new Set(builtInPresets.map((p) => p.id)));
  const effectiveBuiltInPresets = $derived(allPresets.filter((p) => builtInIdSet.has(p.id)));
  const customUserPresets = $derived(allPresets.filter((p) => !builtInIdSet.has(p.id)));
  const activePreset = $derived<SparkSkillPreset>(
    allPresets.find((p) => p.id === activePresetId) ??
      builtInPresets.find((p) => p.id === 'loop-pace') ??
      GENERAL_SPARK_PRESET
  );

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
      skillHints: buyableSkills,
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

  const parentCandidateBySparkKey = $derived.by(() => {
    const map = new Map<string, ParentSkillBuyCandidate>();
    for (const c of parentPlan.candidates) {
      if (!map.has(c.sparkKey) || c.recommended) {
        map.set(c.sparkKey, c);
      }
    }
    return map;
  });

  const niceCoveredCount = $derived(
    parentPlan.niceTargets.filter((r) => r.status === 'owned' || r.status === 'planned').length
  );

  const effectiveSkillListTab = $derived<'needed' | 'nice'>(
    skillListTab === 'nice' && parentPlan.niceTargets.length > 0 ? 'nice' : 'needed'
  );

  const skillListTabOptions = $derived.by(() => {
    const opts: Array<{ value: string; label: string }> = [
      {
        value: 'needed',
        label: `${skillTier.needed} (${parentPlan.plannedPresetNeededCount}/${parentPlan.totalPresetNeededCount})`
      }
    ];
    if (parentPlan.niceTargets.length > 0) {
      opts.push({
        value: 'nice',
        label: `${skillTier.nice} (${niceCoveredCount}/${parentPlan.niceTargets.length})`
      });
    }
    return opts;
  });

  const activeSkillListTargets = $derived(
    effectiveSkillListTab === 'nice' ? parentPlan.niceTargets : parentPlan.neededTargets
  );

  const actionableSkillListTargets = $derived(
    activeSkillListTargets.filter((r) => r.status !== 'missing')
  );

  const missingSkillListTargets = $derived(
    activeSkillListTargets.filter((r) => r.status === 'missing')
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

  const isTeamTrials = $derived(aceMode !== 'cm');

  const aceRunningStyle = $derived<RunningStyle>(
    aceRunningStyleOverride ?? bestRunningStyle(career)
  );

  const runningStyleOptions = $derived(
    RUNNING_STYLE_META.map((opt) => {
      const grade = rawAptitudes?.style[opt.aptitudeIndex];
      return {
        value: opt.value,
        label: opt.label,
        title: grade ? `${opt.fullName} (Aptitude ${grade})` : opt.fullName
      };
    })
  );

  const activeAceAptitudes = $derived.by<Array<{ label: string; grade: string }>>(() => {
    if (!rawAptitudes) return [];
    const items: Array<{ label: string; grade: string }> = [];
    if (isTeamTrials) {
      if (aceMode === 'tt_dirt') {
        items.push({ label: 'Dirt', grade: rawAptitudes.ground[1] ?? 'G' });
        items.push({ label: 'Mile', grade: rawAptitudes.distance[1] ?? 'G' });
      } else {
        items.push({ label: 'Turf', grade: rawAptitudes.ground[0] ?? 'G' });
        const distIdx =
          aceMode === 'tt_sprint' ? 0 : aceMode === 'tt_mile' ? 1 : aceMode === 'tt_medium' ? 2 : 3;
        const distLabel =
          aceMode === 'tt_sprint'
            ? 'Sprint'
            : aceMode === 'tt_mile'
              ? 'Mile'
              : aceMode === 'tt_medium'
                ? 'Medium'
                : 'Long';
        items.push({ label: distLabel, grade: rawAptitudes.distance[distIdx] ?? 'G' });
      }
    } else {
      const surfIdx = activeCmCourse.surface === 2 ? 1 : 0;
      const distIdx = Math.max(0, Math.min(3, activeCmCourse.distance_type - 1));
      const distNames = ['Sprint', 'Mile', 'Medium', 'Long'] as const;
      items.push({
        label: surfIdx === 1 ? 'Dirt' : 'Turf',
        grade: rawAptitudes.ground[surfIdx] ?? 'G'
      });
      items.push({
        label: distNames[distIdx] ?? 'Medium',
        grade: rawAptitudes.distance[distIdx] ?? 'G'
      });
    }
    const styleMeta =
      RUNNING_STYLE_META.find((m) => m.value === aceRunningStyle) ?? RUNNING_STYLE_META[1]!;
    items.push({
      label: styleMeta.label,
      grade: rawAptitudes.style[styleMeta.aptitudeIndex] ?? 'G'
    });
    return items;
  });

  const allTtModeCourses = $derived(
    isTeamTrials && simulatorCourseData.courses.size > 0
      ? teamTrialsCourses(simulatorCourseData.courses, aceMode as TeamTrialsMode)
      : []
  );

  const activeTtPool = $derived(
    isTeamTrials && simulatorCourseData.courses.size > 0
      ? teamTrialsPool(
          simulatorCourseData.courses,
          aceMode as TeamTrialsMode,
          aceTrackPoolPicked[aceMode as TeamTrialsMode]
        )
      : []
  );

  const ttTracksButtonLabel = $derived.by(() => {
    if (!allTtModeCourses.length) return 'Tracks (JRA only)';
    const fallbackIds = defaultPool(allTtModeCourses);
    const activeIds = new Set(activeTtPool.map((c) => c.course_id));
    const isJraDefault =
      activeTtPool.length === fallbackIds.length && fallbackIds.every((id) => activeIds.has(id));
    if (isJraDefault) return `Tracks (JRA only, ${activeTtPool.length})`;
    if (activeTtPool.length === allTtModeCourses.length) {
      return `Tracks (All ${allTtModeCourses.length})`;
    }
    return `Tracks (${activeTtPool.length} of ${allTtModeCourses.length})`;
  });

  const activeCmCourse = $derived<RaceCourse>(
    selectedCourse() ??
      QUICK_CM_COURSES.find((c) => c.course_id === fallbackCmCourseId) ??
      QUICK_CM_COURSES[0]!
  );

  const activeCmCourseLabel = $derived(
    `${trackName(activeCmCourse.race_track_id)} ${describeCourse(activeCmCourse)}`
  );

  const activeAceTargetLabel = $derived.by(() => {
    if (isTeamTrials) {
      const count = activeTtPool.length;
      const goalLabel =
        TT_GOAL_OPTIONS.find((opt) => opt.value === aceTtGoal)?.label ?? 'TT Points';
      return count > 0
        ? `${MODE_LABELS[aceMode]} (${count} tracks, ${goalLabel})`
        : `${MODE_LABELS[aceMode]} (${goalLabel})`;
    }
    return activeCmCourseLabel;
  });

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
    for (const hint of buyableSkills) {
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

  const aceOffers = $derived(
    buildAceSkillOffers({
      cardId: career.cardId,
      learnedSkillIds: learnedSkills.map((s) => s.skillId),
      skillHints: buyableSkills,
      skillLookup: aceSkillLookup,
      released: releasedSkillIds,
      hasFastLearner,
      lockedIds: aceLockedIds,
      skippedIds: aceSkippedIds
    })
  );

  const acePricedBundle = $derived(aceOffers.bundle);
  const aceAllDisplayOffers = $derived(aceOffers.displayOffers);
  const aceSkippedByBaseIds = $derived(aceOffers.skippedByBaseIds);

  const aceTotalOfferCost = $derived(
    aceAllDisplayOffers
      .filter((o) => !aceSkippedIds.has(o.skillId) && !aceSkippedByBaseIds.has(o.skillId))
      .reduce((sum, o) => sum + o.cost, 0)
  );

  const aceInputKey = $derived(
    JSON.stringify([
      aceMode,
      aceRunningStyle,
      isTeamTrials ? aceTtGoal : activeCmCourse.course_id,
      ...(isTeamTrials
        ? []
        : [
            simulatorSession.ground,
            simulatorSession.weather,
            simulatorSession.season,
            simulatorSession.startTime
          ]),
      aceDebuffCount,
      aceDebuffPercent,
      activeTtPool.map((c) => c.course_id),
      career.skillPoints,
      acePricedBundle.priced.map((o) => o.skillId),
      [...aceLockedIds].sort(),
      [...aceSkippedIds].sort()
    ])
  );

  const aceSampleResult = $derived<SampleAceOptimizerOutput | null>(
    !aceBackendRun && isSample
      ? buildSampleAceOptimizerPreview({
          mode: aceMode,
          ttGoal: aceTtGoal,
          targetLabel: activeAceTargetLabel,
          spBudget: career.skillPoints,
          offers: aceAllDisplayOffers.map((o) => {
            const skipped = aceSkippedIds.has(o.skillId) || aceSkippedByBaseIds.has(o.skillId);
            return {
              skillId: o.skillId,
              name: o.skill.name,
              icon: skillIcon(o.skill.icon),
              cost: o.cost,
              locked: !skipped && aceLockedIds.has(o.skillId),
              skipped
            };
          })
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

  const acePickedOffers = $derived.by<PricedOffer[]>(() => {
    if (acePickBuild && aceBackendRun) {
      const { offers } = aceBackendRun;
      return acePickBuild.finalist.build.purchases.flatMap((index) => offers[index] ?? []);
    }

    return (aceSampleResult?.pickedSkills ?? []).flatMap(
      (row) => sampleOfferById.get(row.skillId) ?? []
    );
  });
  const acePickedSkillIds = $derived(new Set(acePickedOffers.map((offer) => offer.skillId)));

  const plannedSkills = $derived.by(() => {
    if (purpose === 'ace') {
      return acePickedOffers.map(({ skillId, skill }) => ({
        skillId,
        name: skill.name,
        rarity: skillRarityFromData(skill)
      }));
    }

    const recommendedIds = new Set(
      parentPlan.candidates.filter((c) => c.recommended).map((c) => c.skillId)
    );
    return buyableSkills.filter((skill) => recommendedIds.has(skill.skillId));
  });

  const ratingAfterBuys = $derived(
    estimateRatingAfterBuys({
      currentScore: ratingFloor,
      learnedSkills,
      plannedSkills,
      skillsCatalog: aceSkillLookup,
      aptitudes: rawAptitudes
    })
  );
  const nextRank = $derived(ratingAfterBuys?.nextRank ?? nextRankProgress(ratingFloor));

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

  function selectPreset(presetId: string): void {
    activePresetId = presetId;
    presetProvider.saveActivePresetId(presetId);
    parentLockedIds = new Set();
    parentSkippedIds = new Set();
  }

  function handleImportPreset(decoded: SparkSkillPreset): void {
    const nextUsers = [...userPresets.filter((p) => p.name !== decoded.name), decoded];
    userPresets = nextUsers;
    presetProvider.saveUserPresets(nextUsers);
    selectPreset(decoded.id);
  }

  function deleteUserPreset(presetId: string): void {
    const nextUsers = userPresets.filter((p) => p.id !== presetId);
    userPresets = nextUsers;
    presetProvider.saveUserPresets(nextUsers);
    if (activePresetId === presetId) {
      selectPreset('loop-pace');
    }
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

  const acePlannedSummary = $derived.by(() => {
    if (aceBackendRun && acePickBuild) {
      const gainText =
        acePickBuild.value !== undefined
          ? valueText(
              acePickBuild.value,
              acePickBuild.unit,
              acePickBuild.unit === 'points' || acePickBuild.unit === 'rating' ? 0 : 2
            )
          : '';
      return {
        spentSp: acePickBuild.finalist.sp_cost,
        budget: aceBackendRun.budget,
        count: acePickBuild.count,
        gainText
      };
    }
    if (aceSampleResult) {
      return {
        spentSp: aceSampleResult.spentSp,
        budget: career.skillPoints,
        count: aceSampleResult.pickedSkills.length,
        gainText:
          aceSampleResult.unitLabel === 'L'
            ? `+${aceSampleResult.totalGain.toFixed(2)} L`
            : `+${aceSampleResult.totalGain.toLocaleString('en-US')} ${aceSampleResult.unitLabel}`
      };
    }
    return null;
  });

  function toggleAceCandidate(skillId: number): void {
    const next = nextAceOfferOverrides({
      skillId,
      lockedIds: aceLockedIds,
      skippedIds: aceSkippedIds,
      unboughtEvoBaseById: aceOffers.unboughtEvoBaseById
    });
    aceLockedIds = next.lockedIds;
    aceSkippedIds = next.skippedIds;
  }

  function resetAceOverrides(): void {
    aceLockedIds = new Set();
    aceSkippedIds = new Set();
  }

  async function handleRunAceOptimizer(): Promise<void> {
    if (aceBusy) return;
    if (acePricedBundle.purchases.length === 0) {
      aceError = 'No skills available to optimize.';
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

      const uma = buildCareerSimulatorUma(career, aceRunningStyle);
      const seed = Math.floor(Date.now() % 2147483647);
      const races = buildRaces({
        her: uma,
        seed,
        course: isTeamTrials ? undefined : activeCmCourse,
        pool: isTeamTrials ? ttPool : undefined,
        weights: isTeamTrials ? poolWeights(ttPool, aceMode as TeamTrialsMode) : undefined,
        ttGoal: isTeamTrials ? aceTtGoal : undefined,
        setup: {
          raceInstanceId: isTeamTrials ? 0 : selectedRaceInstanceId(),
          raceType: isTeamTrials ? TEAM_TRIALS_RACE_TYPE : 0,
          season: isTeamTrials ? 1 : Number(simulatorSession.season),
          weather: isTeamTrials ? 1 : Number(simulatorSession.weather),
          ground: isTeamTrials ? 1 : Number(simulatorSession.ground),
          startTimeType: isTeamTrials ? 2 : Number(simulatorSession.startTime)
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
        ttGoal: isTeamTrials ? aceTtGoal : undefined,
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
    const tab = openTab();
    try {
      const path = await buildCareerOptimizerUrl(career, {
        runningStyle: aceRunningStyle,
        courseId: isTeamTrials ? undefined : activeCmCourse.course_id,
        mode: aceMode,
        ttGoal: isTeamTrials ? aceTtGoal : undefined,
        tracks: isTeamTrials ? activeTtPool.map((course) => course.course_id) : undefined,
        racedef: isTeamTrials
          ? undefined
          : {
              ground: Number(simulatorSession.ground),
              weather: Number(simulatorSession.weather),
              season: Number(simulatorSession.season),
              time: Number(simulatorSession.startTime)
            },
        debuffs: {
          count: aceDebuffCount,
          percent: aceDebuffPercent
        },
        lockedSkillIds: aceLockedIds,
        skippedSkillIds: aceSkippedIds
      });
      const url = new URL(path, window.location.origin).href;
      if (tab) tab.location.replace(url);
      else openWithoutTab(url);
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
    if (isEvoSkill(skill)) return 'evolved';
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
    return val > 0 ? `+${formatChance(val)}` : '0%';
  }

  function formatChance(pct: number): string {
    return `${Number(pct.toFixed(1))}%`;
  }

  function hintPriceText(hintLevel: number, baseCost: number): string {
    const level = Math.max(0, Math.trunc(hintLevel));
    let levelText = `Hint Lv.${level}`;
    if (level === 0) levelText = 'No hint';
    else if (level >= 5) levelText = 'Max hint';

    const discount = discountPct(hintLevel);
    return discount > 0 ? `${levelText}, ${discount}% off ${baseCost} SP` : levelText;
  }

  function offerNeedsText(offer: PricedOffer): string {
    if (offer.buildsOn?.owned) return `upgrades ${offer.buildsOn.skill.name}`;
    if (offer.buildsOn) return `needs ${offer.buildsOn.skill.name}`;
    if (offer.bundled?.length) return `includes ${offer.bundled.map((s) => s.name).join(', ')}`;
    return '';
  }

  function offerTitleText(offer: PricedOffer, needsText: string): string {
    if (isFreeEvoOffer(offer)) {
      return needsText ? `Evolution, 0 SP, ${needsText}` : 'Evolution, 0 SP';
    }

    return `${hintPriceText(offer.hint, offer.base)}${needsText ? `, ${needsText}` : ''}`;
  }
</script>

{#snippet parentTargetRow(row: ParentPresetTargetStatus)}
  {@const linkedCandidate = parentCandidateBySparkKey.get(row.sparkKey)}
  <div
    class="target-row"
    class:is-planned={row.status === 'planned' && effectiveSkillListTab === 'needed'}
    class:is-planned-nice={row.status === 'planned' && effectiveSkillListTab === 'nice'}
    class:is-owned={row.status === 'owned'}
    class:is-clickable={Boolean(linkedCandidate)}
  >
    {#if linkedCandidate}
      <button
        type="button"
        class="target-main-btn"
        onclick={() => toggleParentCandidate(linkedCandidate.skillId)}
        title={`Click to cycle Auto, Lock, or Drop for ${linkedCandidate.name}`}
      >
        <span class="chip-wrap target-chip-wrap">
          <SkillChip
            name={row.name}
            icon={row.icon}
            rarity={row.plannedTier === 'gold' || row.ownedTier === 'gold' ? 'gold' : 'normal'}
            variant="row"
          />
        </span>
        {#if row.isKey}
          <span class="sk-tag is-key">Key</span>
        {:else if row.tierTag && row.tierTag !== 'T0'}
          <span class="sk-tag">{row.tierTag}</span>
        {/if}
      </button>
    {:else}
      <span class="target-main-static">
        <span class="chip-wrap target-chip-wrap">
          <SkillChip
            name={row.name}
            icon={row.icon}
            rarity={row.plannedTier === 'gold' || row.ownedTier === 'gold' ? 'gold' : 'normal'}
            variant="row"
          />
        </span>
        {#if row.isKey}
          <span class="sk-tag is-key">Key</span>
        {:else if row.tierTag && row.tierTag !== 'T0'}
          <span class="sk-tag">{row.tierTag}</span>
        {/if}
      </span>
    {/if}
    <button
      type="button"
      class="lineage-chip"
      class:is-stacked={row.lineageCount >= 3}
      onclick={(e) => cycleLineageCount(row.sparkKey, row.lineageCount, e)}
      aria-label={`Parent lineage copies for ${row.name}: ${row.lineageCount} of 6`}
      title={`Parent lineage copies: ${row.lineageCount}/6 (base% x 1.1^${row.lineageCount}). Click to adjust.`}
    >
      {row.lineageCount > 0 ? `${row.lineageCount}/6` : '-'}
    </button>
    <span class="target-end">
      {#if row.status === 'planned'}
        <span
          class="status-pill"
          class:is-planned={effectiveSkillListTab === 'needed'}
          class:is-planned-nice={effectiveSkillListTab === 'nice'}
        >
          {row.ownedTier
            ? `${tierLabelText(row.ownedTier)} to ${tierLabelText(row.plannedTier)}`
            : row.plannedTier === 'white'
              ? 'Buy'
              : `Buy ${tierLabelText(row.plannedTier)}`}
        </span>
        <strong
          class="chance-val"
          class:is-gold={row.plannedChancePct >= 40}
          class:is-good={row.plannedChancePct >= 25 && row.plannedChancePct < 40}
        >
          {formatChance(row.plannedChancePct)}
        </strong>
      {:else if row.status === 'owned'}
        <span class="status-pill is-owned">Bought {tierLabelText(row.ownedTier)}</span>
        <strong class="chance-val">{formatChance(row.currentChancePct)}</strong>
      {:else if row.status === 'hinted'}
        <span class="status-pill is-hinted">{row.bestHintCost ?? 0} SP</span>
      {/if}
    </span>
  </div>
{/snippet}

{#snippet priceDetails(
  price: {
    name: string;
    base: number;
    hint: number;
    cost: number;
    extra?: string;
    freeEvo?: boolean;
  },
  candidate?: ParentSkillBuyCandidate
)}
  <InspectPopover
    label={`Cost for ${price.name}, ${price.cost} SP`}
    align="end"
    openOnHover
  >
    {#snippet trigger()}
      <strong class="cost-cell">{price.cost.toLocaleString('en-US')}</strong>
    {/snippet}
    {#if price.freeEvo}
      <p class="formula-help">
        {price.name} is an evolution and costs
        <strong>0 SP</strong>
        {price.extra ? `on top of its gold skill (${price.extra}).` : 'on top of its gold skill.'}
      </p>
    {:else}
      <p class="formula-help">
        {price.name} costs
        <strong>{price.cost} SP</strong>
        {price.hint > 0 ? `with hint level ${price.hint}` : 'without a hint'}. Base price {price.base}
        SP.
        {#if price.extra}{price.extra}{/if}
      </p>
    {/if}
    {#if candidate}
      <div class="price-lineage">
        <button
          type="button"
          class="lineage-chip"
          onclick={(event) => cycleLineageCount(candidate.sparkKey, candidate.lineageCount, event)}
        >
          Lineage {candidate.lineageCount}/6
        </button>
        <span>{candidate.tierLabel} roll {candidate.finalChancePct.toFixed(1)}%</span>
      </div>
    {/if}
  </InspectPopover>
{/snippet}

{#snippet lockHelp()}
  <InspectPopover label="How to change the plan">
    {#snippet trigger()}
      <InfoIcon />
    {/snippet}
    <p class="formula-help">
      Click a skill to lock it into the plan. Click again to drop it, and once more to undo.
    </p>
  </InspectPopover>
{/snippet}

{#snippet parentBuyTable(rows: readonly ParentSkillBuyCandidate[])}
  <table class="buy-table">
    <thead>
      <tr>
        <th
          scope="col"
          class="col-skill"
        >
          Skill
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
        <tr
          class:is-picked={row.recommended && row.bucket === 'needed'}
          class:is-picked-nice={row.recommended && row.bucket === 'nice'}
          class:is-skipped={!row.recommended}
          tabindex="0"
          onclick={(e) => {
            if (e.target instanceof Element && e.target.closest('button, [popover]')) return;

            toggleParentCandidate(row.skillId);
          }}
          onkeydown={(e) => {
            if (e.target !== e.currentTarget) return;

            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleParentCandidate(row.skillId);
            }
          }}
          title={`${hintPriceText(row.hintLevel, row.baseCost)}. ${row.tierLabel} base ${row.baseChancePct}% x 1.1^${row.lineageCount} = ${row.finalChancePct.toFixed(1)}%`}
        >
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
              {#if row.locked}
                <span class="sk-tag is-key">Locked</span>
              {:else if row.skipped}
                <span class="sk-tag is-avoid">Dropped</span>
              {:else if !row.recommended && row.bucket !== 'avoid'}
                <span class="sk-tag">No buy</span>
              {/if}
              {#if row.tier === 'gold'}
                <span class="sk-tag is-upgrade">Gold</span>
              {/if}
              {#if row.bucket === 'needed'}
                <span class="sk-tag is-need">{skillTier.needed}</span>
              {:else if row.bucket === 'nice'}
                <span class="sk-tag is-nice">{skillTier.nice}</span>
              {:else if row.bucket === 'avoid'}
                <span class="sk-tag is-avoid">{skillTier.avoid}</span>
              {/if}
              {#if row.upgradesOwnedTier}
                <span class="sk-tag is-upgrade">Upgrade</span>
              {/if}
            </div>
          </td>
          <td class="col-lineage">
            <button
              type="button"
              class="lineage-chip"
              class:is-stacked={row.lineageCount >= 3}
              onclick={(e) => cycleLineageCount(row.sparkKey, row.lineageCount, e)}
              aria-label={`Parent lineage copies for ${row.name}: ${row.lineageCount} of 6`}
              title={`Parent lineage copies: ${row.lineageCount}/6. Click to cycle 0/6 to 6/6.`}
            >
              {row.lineageCount > 0 ? `${row.lineageCount}/6` : '-'}
            </button>
          </td>
          <td class="col-chance">
            <div class="chance-cell">
              <strong
                class="chance-val"
                class:is-gold={row.finalChancePct >= 40}
                class:is-good={row.finalChancePct >= 25 && row.finalChancePct < 40}
              >
                {formatChance(row.finalChancePct)}
              </strong>
              {#if row.upgradesOwnedTier}
                <span class="chance-delta">{formatDeltaPct(row.marginalChancePct)}</span>
              {/if}
            </div>
          </td>
          <td class="col-cost">
            {@render priceDetails(
              {
                name: row.name,
                base: row.baseCost,
                hint: row.hintLevel,
                cost: row.totalCostWithPrereq,
                extra: row.totalCostWithPrereq > row.spCost ? 'Includes prerequisites.' : undefined
              },
              row
            )}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/snippet}

{#snippet boughtSkillsSection(expanded: boolean, ontoggle: () => void)}
  <div class="learned-foot">
    <div class="pane-head">
      <div class="pane-head-left">
        <h3>Already Bought ({learnedSkills.length})</h3>
        {#if newlyBoughtSkillIds && newlyBoughtSkillIds.size > 0}
          <Badge tone="success">{newlyBoughtSkillIds.size} new</Badge>
        {/if}
      </div>
      <Button
        variant="secondary"
        size="sm"
        onclick={ontoggle}
      >
        {expanded ? 'Hide' : 'Show'}
      </Button>
    </div>
    {#if expanded}
      {#if learnedSkills.length > 0}
        <div class="learned-compact-grid">
          {#each learnedSkills as sk (`learned-${sk.skillId}`)}
            <div
              class="bought-chip-item"
              class:is-new={newlyBoughtSkillIds?.has(sk.skillId)}
              title={sk.level > 1 ? `${sk.name} (Lv.${sk.level})` : sk.name}
            >
              <SkillChip
                name={sk.name}
                icon={sk.icon}
                rarity={sk.rarity}
                variant="row"
                fill
              />
            </div>
          {/each}
        </div>
      {:else}
        <div class="empty-pane-msg">No skills bought yet.</div>
      {/if}
    {/if}
  </div>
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
        {#if ratingAfterBuys}
          <span aria-hidden="true">→</span>
          <span class="sr-only">to</span>
          <span
            class="finish-rating-after"
            title="Estimated rank after the planned buys"
          >
            <RankBadge
              score={ratingAfterBuys.score}
              size="sm"
            />
            <strong>{ratingAfterBuys.score.toLocaleString('en-US')}</strong>
          </span>
        {/if}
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
        <LoopPresetPicker
          builtInPresets={effectiveBuiltInPresets}
          userPresets={customUserPresets}
          {activePreset}
          showGeneral={false}
          onselect={selectPreset}
          onimport={handleImportPreset}
          ondelete={deleteUserPreset}
        />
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

  <div
    class="statline-strip"
    aria-label="Final trainee stats"
  >
    {#each readiness.perStatTiers as st (st.statIndex)}
      {@const statRank = getStatRankInfo(st.value)}
      <div
        class="statline-cell"
        title={`${STAT_SHORT_LABELS[st.statIndex]} ${st.value} (${statRank.label}, ${st.threeStarChancePct}% 3-star blue tier)`}
      >
        <span class="statline-top">
          <span class="statline-label">{STAT_SHORT_LABELS[st.statIndex]}</span>
          <span class="statline-rank">{statRank.label}</span>
        </span>
        <span class="statline-bottom">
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
        </span>
      </div>
    {/each}
  </div>

  <div class="plan-strip">
    <div class="plan-strip-facts">
      <span class="sp-bank-box">
        <SkillPoints
          value={purpose === 'parent'
            ? parentPlan.spentSp
            : (acePlannedSummary?.spentSp ?? career.skillPoints)}
          budget={purpose === 'parent' ? parentPlan.budget : acePlannedSummary?.budget}
          emphasis
        />
        {#if hasFastLearner}
          <Badge tone="success">-10%</Badge>
        {/if}
      </span>

      {#if purpose === 'parent'}
        <span
          class="plan-fact"
          title={`${parentPlan.pickedCount} buys planned`}
        >
          {parentPlan.remainingSp} left
        </span>
        {#if activePreset.group !== 'general'}
          <span class="plan-fact plan-impact">
            Avg
            <strong>
              {parentPlan.beforeExpectedNeeded.toFixed(1)} to {parentPlan.afterExpectedNeeded.toFixed(
                1
              )}
            </strong>
            {skillTier.needed}
            <strong class:is-good={parentPlan.afterAnyNeededPct >= 50}>
              ({parentPlan.afterAnyNeededPct.toFixed(0)}% 1+)
            </strong>
          </span>
        {:else}
          <span class="plan-fact plan-impact">
            Avg <strong>
              {parentPlan.beforeExpectedWhites} to {parentPlan.afterExpectedWhites}
            </strong>
            whites
          </span>
        {/if}
      {:else if acePlannedSummary}
        <span
          class="plan-fact"
          title={`${acePlannedSummary.count} buys planned`}
        >
          {Math.max(0, acePlannedSummary.budget - acePlannedSummary.spentSp)} left
        </span>
        {#if acePlannedSummary.gainText}
          <span class="plan-fact plan-impact">
            <strong class="is-good">{acePlannedSummary.gainText}</strong>
          </span>
        {/if}
      {/if}

      {#if nextRank.nextRankLabel}
        <span
          class="plan-fact"
          data-testid="points-to-next-rank"
          title={ratingAfterBuys
            ? 'Rating points to the next rank after the planned buys'
            : 'Rating points to the next rank'}
        >
          {nextRank.pointsToNext.toLocaleString('en-US')} to {nextRank.nextRankLabel}
        </span>
      {/if}
    </div>

    <div class="plan-strip-actions">
      {#if purpose === 'parent'}
        <span
          class="overview-blue-chip"
          title={readiness.eligiblePinkKeys.map((k) => PINK_APTITUDE_LABELS[k]).join(', ')}
        >
          3★ Blue {formatChance(readiness.any3StarBluePct)}
        </span>
        <InspectPopover
          label="Looping spark calculation"
          align="end"
        >
          {#snippet trigger()}
            <InfoIcon />
          {/snippet}
          <p class="formula-help">
            Each purchased skill rolls its white spark at base% x 1.1^n, where base% is 20% for
            White (○), 25% for Double Circle (◎), and 40% for Gold, and n (0 to 6) is how many
            parents and grandparents carry that spark. Avg {skillTier.needed} adds the roll chance of
            every bought and planned {skillTier.needed} skill on your active list.
          </p>
        </InspectPopover>
      {:else}
        {#if isTeamTrials}
          <InspectPopover
            label="Team Trials randomized race conditions"
            align="end"
          >
            {#snippet trigger()}
              <InfoIcon />
            {/snippet}
            <p class="formula-help">
              Team Trials draws season, weather, and ground per race at real game rates: Spring 40%,
              Summer 20%, Autumn 20%, Winter 20%. Sunny 59%, Cloudy 30%, Rainy 10%, Snowy 1%. Firm
              77%, Good 12%, Soft 6%, Heavy 5%.
            </p>
          </InspectPopover>
        {/if}
        <Button
          variant="primary"
          size="sm"
          icon="play"
          disabled={aceBusy}
          onclick={handleRunAceOptimizer}
        >
          {aceBusy ? 'Planning...' : aceResultStale ? 'Re-plan' : 'Plan skills'}
        </Button>
      {/if}
    </div>
  </div>

  {#if purpose === 'parent'}
    <div class="finish-body-grid">
      <div
        class="finish-pane finish-pane--primary"
        style:--list-rows={Math.max(2, visibleParentCandidates.length)}
      >
        <div class="pane-head">
          <div class="pane-head-left">
            <h3>Buyable Skills ({visibleParentCandidates.length})</h3>
            {@render lockHelp()}
          </div>
          <div class="pane-actions">
            {#if parentLockedIds.size > 0 || parentSkippedIds.size > 0 || lineageOverrides.size > 0}
              <Button
                variant="secondary"
                size="sm"
                onclick={resetParentOverrides}
              >
                Reset
              </Button>
            {/if}
            {#if otherParentCandidates.length > 0}
              <Button
                variant="secondary"
                size="sm"
                onclick={() => (showOtherParentHints = !showOtherParentHints)}
              >
                {showOtherParentHints
                  ? `Hide Other (${otherParentCandidates.length})`
                  : `Show Other (${otherParentCandidates.length})`}
              </Button>
            {/if}
          </div>
        </div>

        <div class="buy-table-scroll">
          {#if visibleParentCandidates.length > 0}
            {@render parentBuyTable(visibleParentCandidates)}
          {:else}
            <div class="empty-pane-msg">No skills left to buy.</div>
          {/if}
        </div>
      </div>

      <div class="finish-pane finish-pane--secondary">
        <div class="pane-head">
          <div class="pane-head-left">
            {#if activePreset.group !== 'general'}
              <SegmentedControl
                label="Skill list bucket"
                compact
                options={skillListTabOptions}
                value={effectiveSkillListTab}
                onchange={(next) => (skillListTab = next as 'needed' | 'nice')}
              />
            {:else}
              <h3>Skill List</h3>
            {/if}
          </div>
        </div>

        <div class="target-list-body">
          {#if activePreset.group === 'general'}
            <div class="empty-pane-msg">
              Pick a Loop or Generics list above to track target skills and lineage roll odds.
            </div>
          {:else}
            <div class="sub-bar">
              <span>Available</span>
              <span>Lineage, Roll %</span>
            </div>
            {#if actionableSkillListTargets.length > 0}
              {#each actionableSkillListTargets as row (row.id)}
                {@render parentTargetRow(row)}
              {/each}
            {:else}
              <div class="empty-pane-msg">
                No {skillTier[effectiveSkillListTab]} skills available or bought yet.
              </div>
            {/if}

            {#if missingSkillListTargets.length > 0}
              <div class="sub-bar sub-bar--action">
                <span>Not Hinted ({missingSkillListTargets.length})</span>
                <Button
                  variant="secondary"
                  size="sm"
                  onclick={() => (showMissingSkillTargets = !showMissingSkillTargets)}
                >
                  {showMissingSkillTargets ? 'Hide' : 'Show'}
                </Button>
              </div>
              {#if showMissingSkillTargets}
                <div class="missing-targets-grid">
                  {#each missingSkillListTargets as row (row.id)}
                    <div
                      class="missing-target-chip"
                      title={`${row.name} (not hinted in this run)`}
                    >
                      <span class="chip-wrap target-chip-wrap">
                        <SkillChip
                          name={row.name}
                          icon={row.icon}
                          rarity="normal"
                          variant="row"
                          fill
                        />
                      </span>
                      {#if row.isKey}
                        <span class="sk-tag is-key">Key</span>
                      {/if}
                    </div>
                  {/each}
                </div>
              {/if}
            {/if}
          {/if}
        </div>

        {@render boughtSkillsSection(showLearnedDrawer, () => {
          showLearnedDrawer = !showLearnedDrawer;
        })}
      </div>
    </div>
  {:else}
    <div class="ace-goal-bar">
      <div class="ace-goal-controls">
        <SegmentedControl
          label="Optimization format"
          compact
          options={ACE_FORMAT_OPTIONS}
          value={isTeamTrials ? 'tt' : 'cm'}
          onchange={(next) => {
            aceMode = next === 'cm' ? 'cm' : lastTtMode;
          }}
        />

        {#if !isTeamTrials}
          <SegmentedControl
            label="Running style"
            compact
            options={runningStyleOptions}
            value={aceRunningStyle}
            onchange={(next) => {
              aceRunningStyleOverride = next as RunningStyle;
            }}
          />

          <button
            type="button"
            class="topbar-trigger"
            onclick={() => (cmPresetsDialogOpen = true)}
            aria-label="Open Champions Meeting presets"
          >
            <Icon
              name="calendar"
              size={12}
            />
            <span>CM presets</span>
          </button>

          <button
            type="button"
            class="topbar-trigger ace-course-trigger"
            onclick={() => (courseDialogOpen = true)}
            aria-label="Select Champions Meeting course"
            title={activeCmCourseLabel}
          >
            <Icon
              name="course"
              size={12}
            />
            <strong class="trigger-val">{activeCmCourseLabel}</strong>
            <Icon
              name="chevron"
              size={11}
            />
          </button>

          <button
            type="button"
            class="topbar-trigger ace-cond-trigger"
            onclick={() => (conditionsDialogOpen = true)}
            aria-label="Edit race conditions"
            title="Edit ground, weather, season, time of day, and HP debuffs"
          >
            <span class="ace-cond-ground">{activeGroundLabel}</span>
            <span class="ace-cond-icons">
              <img
                src={activeWeatherOption.image}
                alt={activeWeatherOption.label}
                title={activeWeatherOption.label}
                width="16"
                height="16"
              />
              <img
                src={activeSeasonOption.image}
                alt={activeSeasonOption.label}
                title={activeSeasonOption.label}
                width="16"
                height="16"
              />
              <img
                src={activeTimeOption.image}
                alt={activeTimeOption.label}
                title={activeTimeOption.label}
                width="16"
                height="16"
              />
            </span>
            {#if activeDebuffNum > 0}
              <span class="ace-cond-debuff">{activeDebuffNum}×{aceDebuffPercent}%</span>
            {/if}
            <Icon
              name="tune"
              size={12}
            />
          </button>
        {:else}
          <SegmentedControl
            label="Team Trials distance"
            compact
            options={TT_DISTANCE_OPTIONS}
            value={aceMode}
            onchange={(next) => {
              const mode = next as TeamTrialsMode;
              lastTtMode = mode;
              aceMode = mode;
            }}
          />

          <SegmentedControl
            label="Running style"
            compact
            options={runningStyleOptions}
            value={aceRunningStyle}
            onchange={(next) => {
              aceRunningStyleOverride = next as RunningStyle;
            }}
          />

          <SegmentedControl
            label="Optimize for"
            compact
            options={TT_GOAL_OPTIONS}
            value={aceTtGoal}
            onchange={(next) => {
              aceTtGoal = next as TeamTrialsGoal;
            }}
          />

          <button
            type="button"
            class="topbar-trigger"
            onclick={() => (trackPoolDialogOpen = true)}
            aria-label="Select Team Trials track pool"
          >
            <Icon
              name="course"
              size={12}
            />
            <span>{ttTracksButtonLabel}</span>
          </button>

          <button
            type="button"
            class="topbar-trigger"
            onclick={() => (debuffsDialogOpen = true)}
            aria-label="Edit HP debuffs"
          >
            <Icon
              name="tune"
              size={12}
            />
            <span>
              {activeDebuffNum > 0
                ? `HP debuffs ${activeDebuffNum}×${aceDebuffPercent}%`
                : 'HP debuffs'}
            </span>
          </button>
        {/if}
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
          {#if activeAceAptitudes.length > 0}
            <span class="ace-apt-readout">
              {#each activeAceAptitudes as apt (apt.label)}
                <span
                  class="ace-apt-item"
                  class:is-s={apt.grade === 'S'}
                  class:is-low={apt.grade !== 'S' && apt.grade !== 'A' && apt.grade !== 'B'}
                >
                  {apt.label}
                  <strong>{apt.grade}</strong>
                </span>
              {/each}
            </span>
          {/if}
        </div>

        <div class="ace-result-body">
          {#if aceBusy}
            <div class="ace-status-strip">
              <strong>Planning optimal build...</strong>
              <span>
                {acePricedBundle.purchases.length} skills within {career.skillPoints} SP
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
            <div class="ace-native-columns">
              <BuildColumns
                builds={aceTheorized.builds.slice(0, 2)}
                skillUnit={aceTheorized.skillUnit}
                phaseBounds={aceTheorized.phaseBounds}
                field={aceBackendRun.result.objective === 'field_place'}
                realFields={Boolean(aceBackendRun.result.fields)}
                objective={aceBackendRun.result.objective}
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
            <div class="sub-bar">
              <span>Recommended Buys ({aceSampleResult.pickedSkills.length})</span>
              <span>
                SP / {aceSampleResult.unitLabel === 'L'
                  ? 'Gain'
                  : aceSampleResult.unitLabel === 'rating'
                    ? 'Rating'
                    : 'Pts'}
              </span>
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
              <span>Press Plan skills to find the best buys for your SP.</span>
            </div>
          {/if}
        </div>
      </div>

      <div
        class="finish-pane finish-pane--secondary"
        style:--list-rows={Math.max(2, aceAllDisplayOffers.length)}
      >
        <div class="pane-head">
          <div class="pane-head-left">
            <h3>Skills on Offer ({aceAllDisplayOffers.length})</h3>
            <span class="pane-meta">
              <SkillPoints value={aceTotalOfferCost} /> total
            </span>
            {@render lockHelp()}
          </div>
          {#if aceLockedIds.size > 0 || aceSkippedIds.size > 0}
            <Button
              variant="secondary"
              size="sm"
              onclick={resetAceOverrides}
            >
              Reset
            </Button>
          {/if}
        </div>

        <div class="ace-offers-scroll">
          <table class="buy-table buy-table--ace">
            <thead>
              <tr>
                <th
                  scope="col"
                  class="col-skill"
                >
                  Skill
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
              {#each aceAllDisplayOffers as offer (offer.skillId)}
                {@const isSkipped =
                  aceSkippedIds.has(offer.skillId) || aceSkippedByBaseIds.has(offer.skillId)}
                {@const isLocked = !isSkipped && aceLockedIds.has(offer.skillId)}
                {@const isPicked = acePickedSkillIds.has(offer.skillId)}
                {@const needsText = offerNeedsText(offer)}
                {@const freeEvo = isFreeEvoOffer(offer)}
                <tr
                  class:is-picked={isPicked && !isSkipped}
                  class:is-skipped={isSkipped}
                  tabindex="0"
                  onclick={(e) => {
                    if (e.target instanceof Element && e.target.closest('button, [popover]'))
                      return;

                    toggleAceCandidate(offer.skillId);
                  }}
                  onkeydown={(e) => {
                    if (e.target !== e.currentTarget) return;

                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleAceCandidate(offer.skillId);
                    }
                  }}
                  title={offerTitleText(offer, needsText)}
                >
                  <td class="col-skill">
                    <div class="skill-cell">
                      <span class="chip-wrap">
                        <SkillChip
                          name={offer.skill.name}
                          icon={skillIcon(offer.skill.icon)}
                          rarity={skillRarityFromData(offer.skill)}
                          variant="row"
                        />
                      </span>
                      {#if isLocked}
                        <span class="sk-tag is-key">Locked</span>
                      {:else if isSkipped}
                        <span class="sk-tag is-avoid">Dropped</span>
                      {:else if isPicked}
                        <span class="sk-tag is-need">Buy</span>
                      {/if}
                      {#if offer.buildsOn?.owned}
                        <span
                          class="sk-tag is-upgrade"
                          title={needsText}
                        >
                          Upgrade
                        </span>
                      {/if}
                    </div>
                  </td>
                  <td class="col-cost">
                    {@render priceDetails({
                      name: offer.skill.name,
                      base: offer.base,
                      hint: offer.hint,
                      cost: offer.cost,
                      extra: needsText,
                      freeEvo
                    })}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>

        {@render boughtSkillsSection(showAceBoughtDrawer, () => {
          showAceBoughtDrawer = !showAceBoughtDrawer;
        })}
      </div>
    </div>

    <SimulatorCmPresets bind:open={cmPresetsDialogOpen} />

    <Dialog
      bind:open={courseDialogOpen}
      title="Select Course"
      icon="course"
      maxWidth="500px"
      maxHeight="76dvh"
      contentPadding="10px 12px"
      mobileContentPadding="8px 10px"
      compact
    >
      <div class="race-setup-dialog">
        {#if simulatorCourseData.courses.size > 0}
          <div class="dialog-course-head">
            <span class="dialog-section-label">Champions Meeting Course</span>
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
            <div class="dialog-course-head">
              <span class="dialog-section-label">Track & Course</span>
              <Button
                variant="secondary"
                size="sm"
                icon="calendar"
                onclick={() => {
                  courseDialogOpen = false;
                  cmPresetsDialogOpen = true;
                }}
              >
                CM presets
              </Button>
            </div>
            <div class="quick-course-grid">
              {#each QUICK_CM_COURSES as presetCourse (presetCourse.course_id)}
                <button
                  type="button"
                  class="quick-course-btn"
                  class:is-active={activeCmCourse.course_id === presetCourse.course_id}
                  onclick={() => {
                    fallbackCmCourseId = presetCourse.course_id;
                    courseDialogOpen = false;
                  }}
                >
                  <strong>{trackName(presetCourse.race_track_id)}</strong>
                  <span>{describeCourse(presetCourse)}</span>
                </button>
              {/each}
            </div>
          </div>
        {/if}
      </div>

      {#snippet actions()}
        <Button
          variant="primary"
          size="sm"
          onclick={() => (courseDialogOpen = false)}
        >
          Done
        </Button>
      {/snippet}
    </Dialog>

    <Dialog
      bind:open={conditionsDialogOpen}
      title="Race Conditions"
      icon="tune"
      maxWidth="500px"
      maxHeight="76dvh"
      contentPadding="10px 12px"
      mobileContentPadding="8px 10px"
      compact
    >
      <div class="race-setup-dialog">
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
          onclick={() => (conditionsDialogOpen = false)}
        >
          Done
        </Button>
      {/snippet}
    </Dialog>

    {#if isTeamTrials}
      <Dialog
        bind:open={debuffsDialogOpen}
        title="HP Debuffs"
        icon="tune"
        maxWidth="500px"
        maxHeight="76dvh"
        contentPadding="10px 12px"
        mobileContentPadding="8px 10px"
        compact
      >
        <div class="race-setup-dialog">
          <div class="dialog-conditions-grid">
            <TextField
              id="finish-tt-debuffs"
              label="HP debuffs"
              type="number"
              min={0}
              max={256}
              bind:value={aceDebuffCount}
            />
            <TextField
              id="finish-tt-debuff-pct"
              label="% HP each"
              type="number"
              min={0.1}
              max={100}
              step={0.5}
              bind:value={aceDebuffPercent}
            />
          </div>
          <p class="formula-help">
            Season, weather, and ground are drawn automatically per Team Trials race: Spring 40%,
            Summer 20%, Autumn 20%, Winter 20%. Sunny 59%, Cloudy 30%, Rainy 10%, Snowy 1%. Firm
            77%, Good 12%, Soft 6%, Heavy 5%.
          </p>
        </div>

        {#snippet actions()}
          <Button
            variant="primary"
            size="sm"
            onclick={() => (debuffsDialogOpen = false)}
          >
            Done
          </Button>
        {/snippet}
      </Dialog>

      <Dialog
        bind:open={trackPoolDialogOpen}
        title={`${MODE_LABELS[aceMode]} Tracks`}
        icon="course"
        maxWidth="500px"
        maxHeight="76dvh"
        contentPadding="10px 12px"
        mobileContentPadding="8px 10px"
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

        {#snippet actions()}
          <Button
            variant="primary"
            size="sm"
            onclick={() => (trackPoolDialogOpen = false)}
          >
            Done
          </Button>
        {/snippet}
      </Dialog>
    {/if}
  {/if}
</section>

<style>
  @import './career-end-skill-buy-view.css';
</style>
