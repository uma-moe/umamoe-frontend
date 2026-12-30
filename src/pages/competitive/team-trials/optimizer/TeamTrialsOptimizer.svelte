<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import { activeWorkspace } from '@/lib/workspaces/workspace-state';
  import type { ProfileResponse } from '@/pages/profile/profile-repository';
  import type { CourseData } from '../../race-analysis/replay/replay-course';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SelectFieldSlim from '@/components/controls/SelectFieldSlim.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';
  import Tabs, { type TabItem } from '@/components/navigation/Tabs.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import SessionKpis from '../../sessions/SessionKpis.svelte';
  import type { SessionKpi } from '../../sessions/session-kpis';
  import {
    assignSlot,
    clearSlot,
    cloneLineup,
    createEmptyLineup,
    inferActiveLineup,
    isLineupModified,
    setCategoryAce,
    setSlotRunningStyle,
    slotEffectiveCandidate,
    toggleSlotLock,
    type TtLineupState,
    type TtSlotIndex
  } from './tt-lineup-inference';
  import {
    createEmptyMetricsMatrix,
    DEFAULT_TT_SIMULATIONS,
    prepareEvaluationPlan,
    ttOptimizerClient,
    TtOptimizerClientError,
    type EvaluateStage2CategoryComparison,
    type TtEvaluationBatchProgress,
    type TtEvaluationPlan,
    type TtMetricsMatrix
  } from './tt-optimizer-client';
  import {
    auditAllCategories,
    buildActualPerformanceIndex,
    lookupActualPerformance
  } from './tt-optimizer-insights';
  import {
    computeLineupSummary,
    computeSlotSwapAdvice,
    solveOptimalLineup,
    type TtCrossSlotSwapSuggestion
  } from './tt-optimizer-solver';
  import {
    deduplicateVeteranCandidates,
    mergeVeteranSources,
    TT_CATEGORIES,
    TT_CATEGORY_META,
    type RunningStyleCode,
    type TtCategory,
    type TtVeteranCandidate
  } from './tt-veterans';
  import TtLineupGrid from './TtLineupGrid.svelte';
  import TtSlotSwapDrawer from './TtSlotSwapDrawer.svelte';
  import TtVeteranPickerDialog from './TtVeteranPickerDialog.svelte';

  let {
    captures = [],
    courses,
    characters,
    skillNames,
    skillCatalog,
    companionOrigin = null,
    sharedVeterans,
    sharedProfile,
    sharedSourceCounts,
    sharedRosterLoading,
    onrefreshroster
  }: {
    captures?: ParsedRaceCapture[];
    courses?: CourseData;
    characters?: Map<number, CharacterData>;
    skillNames?: Map<number, string>;
    skillCatalog?: Map<number, SkillData>;
    companionOrigin?: string | null;
    sharedVeterans?: readonly TtVeteranCandidate[];
    sharedProfile?: ProfileResponse | null;
    sharedSourceCounts?: { profile: number; companion: number; local: number };
    sharedRosterLoading?: boolean;
    onrefreshroster?: () => void;
  } = $props();

  // The simulator endpoint is not deployed yet, so evaluation is opt-in per build.
  const evaluationEnabled = import.meta.env.VITE_TT_EVALUATION === 'true';

  const controlId = $props.id();
  const compactToolbarQuery = new MediaQuery('max-width: 1023px');

  let localRosterLoading = $state(false);
  let localVeterans = $state.raw<TtVeteranCandidate[]>([]);
  let extraCandidates = $state.raw<TtVeteranCandidate[]>([]);
  let localProfile = $state.raw<ProfileResponse | null>(null);
  let localSourceCounts = $state({ profile: 0, companion: 0, local: 0 });

  const usesSharedRoster = $derived(onrefreshroster !== undefined);
  const veterans = $derived(usesSharedRoster ? (sharedVeterans ?? []) : localVeterans);
  const profile = $derived(usesSharedRoster ? (sharedProfile ?? null) : localProfile);
  const sourceCounts = $derived(
    usesSharedRoster
      ? (sharedSourceCounts ?? { profile: 0, companion: 0, local: 0 })
      : localSourceCounts
  );
  const rosterLoading = $derived(
    usesSharedRoster ? Boolean(sharedRosterLoading) : localRosterLoading
  );

  let baselineLineup = $state<TtLineupState>(createEmptyLineup('empty'));
  let activeLineup = $state<TtLineupState>(createEmptyLineup('empty'));
  let manualDirty = $state(false);

  let simulationsChoice = $state(String(DEFAULT_TT_SIMULATIONS));
  let includeOffAptitude = $state(false);
  let preferUniqueStyles = $state(false);
  let supportCardBonusInput = $state('0');
  let selfEvaluateInput = $state('0');
  let opponentEvaluateInput = $state('0');
  let paramsDirty = $state(false);

  let evaluating = $state(false);
  let evaluatingCategory = $state<TtCategory | null>(null);
  let batchProgress = $state<Pick<
    TtEvaluationBatchProgress,
    'completedBatches' | 'totalBatches' | 'completedPairs' | 'totalPairs' | 'category'
  > | null>(null);
  let verifying = $state(false);
  let elapsedSec = $state(0);
  let statusText = $state('');
  let errorText = $state('');
  let hasEvaluated = $state(false);
  let selectedCategory = $state<'all' | TtCategory>('all');

  let metricsMatrix = $state.raw<TtMetricsMatrix>(createEmptyMetricsMatrix());
  let evaluatedPlan = $state.raw<TtEvaluationPlan | null>(null);
  let stage2Results = $state.raw<EvaluateStage2CategoryComparison[] | null>(null);
  let engineMeta = $state<{
    engineBuild: string | null;
    cacheHits: number;
    simulatedPairs: number;
  } | null>(null);

  let drawerOpen = $state(false);
  let drawerTarget = $state<{ category: TtCategory; slotIndex: TtSlotIndex } | null>(null);
  let pickerOpen = $state(false);
  let pickerTarget = $state<{ category: TtCategory; slotIndex: TtSlotIndex } | null>(null);

  let evalAbort: AbortController | undefined;
  let elapsedTimer: ReturnType<typeof setInterval> | undefined;
  let alive = true;
  let rosterEpoch = 0;
  let inferenceEpoch = 0;

  const allCandidates = $derived(deduplicateVeteranCandidates([...veterans, ...extraCandidates]));

  const currentPlan = $derived(
    prepareEvaluationPlan({
      veterans: allCandidates,
      lineup: activeLineup,
      extraCandidates,
      includeOffAptitude
    })
  );

  const effectiveEligibleByCategory = $derived(
    evaluatedPlan?.eligibleByCategory ?? currentPlan.eligibleByCategory
  );

  const actualIndex = $derived(
    buildActualPerformanceIndex(captures, {
      skillNames,
      skillCatalog
    })
  );

  const auditsByCategory = $derived(
    auditAllCategories({
      lineup: activeLineup,
      metrics: metricsMatrix,
      actualIndex,
      eligibleByCategory: effectiveEligibleByCategory,
      skillCatalog
    })
  );

  const hasAnyEvaluation = $derived(
    hasEvaluated || TT_CATEGORIES.some((category) => metricsMatrix[category].size > 0)
  );

  const currentSummary = $derived(computeLineupSummary(activeLineup, metricsMatrix));

  const optimalResult = $derived(
    hasEvaluated
      ? solveOptimalLineup({
          eligibleByCategory: effectiveEligibleByCategory,
          metrics: metricsMatrix,
          baseLineup: activeLineup,
          preferUniqueStyles
        })
      : null
  );

  const adviceByCategory = $derived(
    hasAnyEvaluation
      ? computeSlotSwapAdvice({
          lineup: activeLineup,
          eligibleByCategory: effectiveEligibleByCategory,
          metrics: metricsMatrix,
          preferUniqueStyles
        })
      : null
  );

  const upgradeSlotCount = $derived.by(() => {
    if (!adviceByCategory) return 0;
    let count = 0;
    for (const category of TT_CATEGORIES) {
      for (const item of adviceByCategory[category]) {
        if (item.hasUpgradeHighlight) count += 1;
      }
    }
    return count;
  });

  const preSimStats = $derived.by(() => {
    let actualTotal = 0;
    let actualMatchedSlots = 0;
    let styleCollisions = 0;
    let aceSwaps = 0;
    let cleanCategories = 0;
    let totalBench = 0;
    for (const category of TT_CATEGORIES) {
      const audit = auditsByCategory[category];
      if (audit.actualTotal !== null) {
        actualTotal += audit.actualTotal;
        actualMatchedSlots += audit.actualMatchedCount;
      }
      if (audit.hasStyleCollision) styleCollisions += 1;
      else if (audit.filledSlots >= 2) cleanCategories += 1;
      if (audit.aceSuggestion) aceSwaps += 1;
      totalBench += audit.benchCandidates.length;
    }
    return {
      actualTotal,
      actualMatchedSlots,
      styleCollisions,
      aceSwaps,
      cleanCategories,
      totalBench
    };
  });

  const optimizerKpis = $derived.by((): SessionKpi[] => {
    const eligibleDetail =
      currentPlan.droppedBuilds > 0
        ? `${currentPlan.totalUniqueBuilds} total, capped at 150`
        : includeOffAptitude
          ? `All aptitudes · ${allCandidates.length} synced`
          : `A/S proficient · ${allCandidates.length} synced`;

    const currentVal = hasEvaluated
      ? formatInt(currentSummary.totalScore)
      : preSimStats.actualMatchedSlots > 0
        ? `~${formatInt(preSimStats.actualTotal)}`
        : `${currentSummary.filledCount}/15`;

    const currentDetail =
      !hasEvaluated && preSimStats.actualMatchedSlots > 0
        ? `${currentSummary.filledCount}/15 slots filled · Actual replay avg`
        : `${currentSummary.filledCount}/15 slots filled`;

    const optimalVal = optimalResult
      ? formatInt(optimalResult.summary.totalScore)
      : preSimStats.styleCollisions > 0
        ? `${preSimStats.styleCollisions}/5 style overlap`
        : `${preSimStats.cleanCategories}/5 unique styles`;

    const unsolvedDetail = evaluationEnabled
      ? 'Run Evaluate Roster to solve'
      : 'Roster evaluation is not available yet';

    const optimalDetail = optimalResult
      ? optimalResult.netDelta > 0
        ? `${formatSignedInt(optimalResult.netDelta)} pts across ${optimalResult.changedSlots.length} slots`
        : 'Already optimal for current locks'
      : unsolvedDetail;

    const upgradeVal = hasAnyEvaluation
      ? String(upgradeSlotCount)
      : preSimStats.aceSwaps > 0
        ? `${preSimStats.aceSwaps} Ace ${preSimStats.aceSwaps === 1 ? 'swap' : 'swaps'}`
        : `${preSimStats.totalBench} bench`;

    const upgradeDetail = hasAnyEvaluation
      ? 'Free upgrades of +50 pts or more'
      : preSimStats.aceSwaps > 0
        ? `Higher scorer in #2/#3 · ${preSimStats.totalBench} bench builds`
        : 'A/S unslotted builds across categories';

    return [
      {
        id: 'tt-opt-eligible',
        label: 'Eligible Builds',
        value: String(currentPlan.selectedCandidates.length),
        detail: eligibleDetail
      },
      {
        id: 'tt-opt-current',
        label: 'Current Lineup',
        value: currentVal,
        detail: currentDetail
      },
      {
        id: 'tt-opt-optimal',
        label: 'Optimal Lineup',
        value: optimalVal,
        tone:
          optimalResult && optimalResult.netDelta > 0
            ? 'over'
            : !optimalResult && preSimStats.styleCollisions > 0
              ? 'under'
              : undefined,
        detail: optimalDetail
      },
      {
        id: 'tt-opt-upgrades',
        label: 'Upgrade Slots',
        value: upgradeVal,
        tone: hasAnyEvaluation && upgradeSlotCount > 0 ? 'over' : undefined,
        detail: upgradeDetail
      }
    ];
  });

  const categoryTabs = $derived.by((): TabItem[] => [
    { id: 'all', label: 'All', badge: String(currentSummary.filledCount) },
    ...TT_CATEGORIES.map((category) => {
      const benchCount = auditsByCategory[category].benchCandidates.length;
      return {
        id: category,
        label: TT_CATEGORY_META[category].shortLabel,
        badge: benchCount > 0 ? String(benchCount) : undefined
      };
    })
  ]);

  const visibleCategories = $derived<readonly TtCategory[]>(
    selectedCategory === 'all' ? TT_CATEGORIES : [selectedCategory]
  );

  const batchProgressPct = $derived.by(() => {
    if (!batchProgress || batchProgress.totalPairs <= 0) return null;
    return Math.min(
      100,
      Math.round((batchProgress.completedPairs / batchProgress.totalPairs) * 100)
    );
  });

  const lineupDirty = $derived(manualDirty || isLineupModified(activeLineup, baselineLineup));

  const activeDrawerSlot = $derived(
    drawerTarget ? activeLineup.slots[drawerTarget.category][drawerTarget.slotIndex] : null
  );
  const activeDrawerAdvice = $derived(
    drawerTarget && adviceByCategory
      ? adviceByCategory[drawerTarget.category][drawerTarget.slotIndex]
      : null
  );
  const activeDrawerAudit = $derived(drawerTarget ? auditsByCategory[drawerTarget.category] : null);
  const activeDrawerActual = $derived(
    drawerTarget && activeDrawerSlot
      ? lookupActualPerformance(
          actualIndex,
          slotEffectiveCandidate(activeDrawerSlot),
          drawerTarget.category
        )
      : null
  );

  const pickerOtherStyles = $derived.by(() => {
    const out = new Set<RunningStyleCode>();
    if (!pickerTarget) return out;
    const slots = activeLineup.slots[pickerTarget.category];
    for (let i = 0; i < 3; i += 1) {
      if (i === pickerTarget.slotIndex) continue;
      const slot = slots[i]!;
      if (!slot.candidate) continue;
      out.add(slot.runningStyleOverride ?? slot.candidate.runningStyle);
    }
    return out;
  });

  const inferenceDescription = $derived.by(() => {
    if (activeLineup.inferenceSource === 'replay') {
      const datePart = activeLineup.matchDate ? ` (${activeLineup.matchDate})` : '';
      return `Inferred from latest replay${datePart}`;
    }
    if (activeLineup.inferenceSource === 'profile') {
      return 'Inferred from saved Team Trials profile';
    }
    return 'Empty editable 15-slot lineup';
  });

  const canVerifyMatchups = $derived.by(() => {
    if (!hasEvaluated || !optimalResult) return false;
    return TT_CATEGORIES.some((category) => {
      const curFilled = activeLineup.slots[category].every((s) =>
        Boolean(slotEffectiveCandidate(s))
      );
      const optFilled = optimalResult.lineup.slots[category].every((s) =>
        Boolean(slotEffectiveCandidate(s))
      );
      return curFilled || optFilled;
    });
  });

  const mobileActionMenu = $derived<MenuItem[]>([
    { id: 'refresh', label: 'Refresh roster', icon: 'refresh', disabled: rosterLoading },
    ...(optimalResult && optimalResult.changedSlots.length > 0 && optimalResult.netDelta > 0
      ? [{ id: 'apply-optimal', label: 'Apply full recommendation', icon: 'check' as const }]
      : []),
    ...(hasEvaluated
      ? [
          {
            id: 'verify',
            label: 'Verify team matchups',
            icon: 'chart' as const,
            disabled: evaluating || verifying || !canVerifyMatchups
          }
        ]
      : []),
    ...(lineupDirty
      ? [{ id: 'reset', label: 'Reset lineup', icon: 'restart' as const, separator: true }]
      : [])
  ]);

  function startElapsedClock() {
    stopElapsedClock();
    const startedAt = Date.now();
    elapsedSec = 0;
    elapsedTimer = setInterval(() => {
      elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
    }, 250);
  }

  function stopElapsedClock() {
    if (elapsedTimer !== undefined) {
      clearInterval(elapsedTimer);
      elapsedTimer = undefined;
    }
  }

  function formatElapsed(sec: number): string {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${mins}:${String(rem).padStart(2, '0')}`;
  }

  function parseNonNegInt(raw: string): number {
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : 0;
  }

  function formatInt(value: number): string {
    return Math.round(value).toLocaleString('en-US');
  }

  function formatSignedInt(value: number): string {
    const rounded = Math.round(value);
    return `${rounded >= 0 ? '+' : ''}${rounded.toLocaleString('en-US')}`;
  }

  function formatPct(value: number): string {
    return `${Math.round(value * 100)}%`;
  }

  async function refreshRoster() {
    if (onrefreshroster) {
      onrefreshroster();
      return;
    }
    const epoch = ++rosterEpoch;
    localRosterLoading = true;
    try {
      const workspace = $activeWorkspace;
      const result = await mergeVeteranSources({
        accountId: workspace.kind === 'account' ? workspace.accountId : null,
        companionOrigin,
        workspaceId: workspace.id,
        characters
      });
      if (!alive || epoch !== rosterEpoch) return;
      localVeterans = result.veterans;
      localProfile = result.profile;
      localSourceCounts = result.sourceCounts;
    } finally {
      if (alive && epoch === rosterEpoch) localRosterLoading = false;
    }
  }

  $effect(() => {
    if (usesSharedRoster) return;
    companionOrigin;
    characters;
    $activeWorkspace.id;
    $activeWorkspace.accountId;
    void refreshRoster();
  });

  $effect(() => {
    const currentCaptures = captures;
    const currentVeterans = veterans;
    const currentProfile = profile;
    const currentChars = characters;
    const currentCourses = courses;
    const epoch = ++inferenceEpoch;

    void inferActiveLineup({
      captures: currentCaptures,
      veterans: currentVeterans,
      profile: currentProfile,
      characters: currentChars,
      courses: currentCourses
    }).then((result) => {
      if (!alive || epoch !== inferenceEpoch) return;
      extraCandidates = result.extraCandidates;
      baselineLineup = result.lineup;
      if (!manualDirty) {
        activeLineup = cloneLineup(result.lineup);
      }
      if (!paramsDirty) {
        supportCardBonusInput = String(result.lineup.supportCardBonus);
        selfEvaluateInput = String(result.lineup.selfEvaluate);
        opponentEvaluateInput = String(result.lineup.opponentEvaluate);
      }
    });
  });

  function cancelEvaluation() {
    evalAbort?.abort();
    evalAbort = undefined;
    stopElapsedClock();
    evaluating = false;
    evaluatingCategory = null;
    batchProgress = null;
    verifying = false;
    statusText = 'Evaluation cancelled (completed batches kept)';
  }

  async function runEvaluation(onlyCategory?: TtCategory) {
    if (evaluating || verifying) return;
    if (allCandidates.length === 0) {
      errorText = 'Load veterans from Companion or Team Trials replays before evaluating.';
      return;
    }

    evalAbort?.abort();
    const controller = new AbortController();
    evalAbort = controller;
    evaluating = true;
    evaluatingCategory = onlyCategory ?? null;
    batchProgress = null;
    errorText = '';
    statusText = onlyCategory
      ? `Preparing ${TT_CATEGORY_META[onlyCategory].label} A/S candidates...`
      : 'Preparing A/S candidate batches...';
    stage2Results = null;
    startElapsedClock();

    try {
      const plan = prepareEvaluationPlan({
        veterans: allCandidates,
        lineup: activeLineup,
        extraCandidates,
        includeOffAptitude
      });

      const result = await ttOptimizerClient.evaluateCategories({
        plan,
        categories: onlyCategory ? [onlyCategory] : undefined,
        settings: {
          simulationsPerCandidate: Number(simulationsChoice) || DEFAULT_TT_SIMULATIONS,
          supportCardBonus: parseNonNegInt(supportCardBonusInput),
          selfEvaluate: parseNonNegInt(selfEvaluateInput),
          opponentEvaluate: parseNonNegInt(opponentEvaluateInput)
        },
        signal: controller.signal,
        onStatus: (msg) => {
          if (alive && evalAbort === controller) statusText = msg;
        },
        onBatchProgress: (progress) => {
          if (!alive || evalAbort !== controller) return;
          batchProgress = {
            completedBatches: progress.completedBatches,
            totalBatches: progress.totalBatches,
            completedPairs: progress.completedPairs,
            totalPairs: progress.totalPairs,
            category: progress.category
          };
          evaluatedPlan = plan;
          if (onlyCategory) {
            metricsMatrix = {
              ...metricsMatrix,
              [onlyCategory]: new Map(progress.metrics[onlyCategory])
            };
          } else {
            metricsMatrix = progress.metrics;
          }
          if (progress.engineBuild) {
            engineMeta = {
              engineBuild: progress.engineBuild,
              cacheHits: engineMeta?.cacheHits ?? 0,
              simulatedPairs: progress.completedPairs
            };
          }
        }
      });

      if (!alive || controller.signal.aborted) return;
      evaluatedPlan = plan;
      if (onlyCategory) {
        metricsMatrix = {
          ...metricsMatrix,
          [onlyCategory]: new Map(result.metrics[onlyCategory])
        };
        if (TT_CATEGORIES.every((cat) => metricsMatrix[cat].size > 0)) {
          hasEvaluated = true;
        }
        const meta = TT_CATEGORY_META[onlyCategory];
        statusText = `Evaluated ${meta.label} (${result.simulatedPairs} simulated, ${result.cacheHits} cached)`;
      } else {
        metricsMatrix = result.metrics;
        hasEvaluated = true;
        statusText = `Evaluated ${plan.selectedCandidates.length} builds (${result.simulatedPairs} simulated, ${result.cacheHits} cached)`;
      }
      if (result.engineBuild) {
        engineMeta = {
          engineBuild: result.engineBuild,
          cacheHits: result.cacheHits,
          simulatedPairs: result.simulatedPairs
        };
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      if (!alive) return;
      if (error instanceof TtOptimizerClientError) {
        errorText = error.message;
      } else {
        errorText = error instanceof Error ? error.message : 'Simulation evaluation failed.';
      }
      statusText = '';
    } finally {
      if (evalAbort === controller) {
        evaluating = false;
        evaluatingCategory = null;
        batchProgress = null;
        stopElapsedClock();
      }
    }
  }

  const evaluateCategory = evaluationEnabled
    ? (category: TtCategory) => void runEvaluation(category)
    : undefined;

  async function verifyTeamMatchups() {
    if (evaluating || verifying || !optimalResult) return;
    evalAbort?.abort();
    const controller = new AbortController();
    evalAbort = controller;
    verifying = true;
    errorText = '';
    startElapsedClock();

    try {
      const matchups = TT_CATEGORIES.flatMap((category) => {
        const cur = activeLineup.slots[category].map((s) => slotEffectiveCandidate(s));
        const opt = optimalResult.lineup.slots[category].map((s) => slotEffectiveCandidate(s));
        const currentTrios = cur.every((c): c is TtVeteranCandidate => c !== null)
          ? ([cur[0]!, cur[1]!, cur[2]!] as [
              TtVeteranCandidate,
              TtVeteranCandidate,
              TtVeteranCandidate
            ])
          : null;
        const optimalTrios = opt.every((c): c is TtVeteranCandidate => c !== null)
          ? ([opt[0]!, opt[1]!, opt[2]!] as [
              TtVeteranCandidate,
              TtVeteranCandidate,
              TtVeteranCandidate
            ])
          : null;
        if (!currentTrios && !optimalTrios) return [];
        return [{ category, currentTrios, optimalTrios }];
      });

      const results = await ttOptimizerClient.evaluateTeamMatchups({
        matchups,
        settings: {
          simulationsPerCandidate: Number(simulationsChoice) || DEFAULT_TT_SIMULATIONS,
          supportCardBonus: parseNonNegInt(supportCardBonusInput),
          selfEvaluate: parseNonNegInt(selfEvaluateInput),
          opponentEvaluate: parseNonNegInt(opponentEvaluateInput)
        },
        signal: controller.signal,
        onStatus: (msg) => {
          if (alive && evalAbort === controller) statusText = msg;
        }
      });

      if (!alive || controller.signal.aborted) return;
      stage2Results = results;
      statusText = `Verified ${results.length} category team matchups`;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      if (!alive) return;
      errorText = error instanceof Error ? error.message : 'Team matchup verification failed.';
    } finally {
      if (evalAbort === controller) {
        verifying = false;
        stopElapsedClock();
      }
    }
  }

  function applyFreeSwap(
    category: TtCategory,
    slotIndex: TtSlotIndex,
    candidate: TtVeteranCandidate
  ) {
    activeLineup = assignSlot(activeLineup, category, slotIndex, candidate, {
      swapWithConflict: false
    });
    manualDirty = true;
    stage2Results = null;
  }

  function applyCrossSwap(suggestion: TtCrossSlotSwapSuggestion) {
    if (!suggestion.resultingLineup) return;
    activeLineup = cloneLineup(suggestion.resultingLineup);
    manualDirty = true;
    stage2Results = null;
    drawerOpen = false;
  }

  function applyFullRecommendation() {
    if (!optimalResult) return;
    activeLineup = cloneLineup(optimalResult.lineup);
    manualDirty = true;
    stage2Results = null;
  }

  function resetLineup() {
    activeLineup = cloneLineup(baselineLineup);
    manualDirty = false;
    stage2Results = null;
  }

  function handleMenuAction(id: string) {
    if (id === 'refresh') void refreshRoster();
    else if (id === 'apply-optimal') applyFullRecommendation();
    else if (id === 'verify') void verifyTeamMatchups();
    else if (id === 'reset') resetLineup();
  }

  onMount(() => {
    alive = true;
  });

  onDestroy(() => {
    alive = false;
    stopElapsedClock();
    evalAbort?.abort();
  });
</script>

<div class="tt-optimizer">
  <SessionKpis
    label="Optimizer summary"
    kpis={optimizerKpis}
  />

  {#if errorText}
    <Banner
      title="Optimizer notice"
      tone="warning"
      reportable={false}
      dismissible
      ondismiss={() => (errorText = '')}
    >
      <p>{errorText}</p>
    </Banner>
  {/if}

  {#if allCandidates.length === 0}
    <Banner
      title="No veterans synced yet"
      tone="info"
      reportable={false}
    >
      <p>
        Start Companion to load your veteran roster, upload Team Trials replays, or sign in to a
        linked profile. You can still inspect and edit the 15-slot grid below.
      </p>
    </Banner>
  {/if}

  {#if activeLineup.warnings.length > 0}
    <Banner
      title="Lineup inference notes"
      tone="warning"
      reportable={false}
    >
      <ul class="tt-opt-warning-list">
        {#each activeLineup.warnings as warning (warning)}
          <li>{warning}</li>
        {/each}
      </ul>
    </Banner>
  {/if}

  {#if hasEvaluated && optimalResult && (optimalResult.changedSlots.length > 0 || stage2Results)}
    <section
      class="tt-opt-comparison"
      aria-label="Current vs optimal comparison"
    >
      <div class="tt-opt-comparison-head">
        <h3>Current vs Optimal Lineup</h3>
        <div class="tt-opt-comparison-summary">
          <span>{`Current ${formatInt(currentSummary.totalScore)}`}</span>
          <span>{`Optimal ${formatInt(optimalResult.summary.totalScore)}`}</span>
          <span
            class={optimalResult.netDelta > 0 ? 'tt-opt-delta-positive' : 'tt-opt-delta-neutral'}
          >
            {`${formatSignedInt(optimalResult.netDelta)} pts`}
          </span>
          {#if optimalResult.changedSlots.length > 0 && optimalResult.netDelta > 0}
            <Button
              size="sm"
              variant="primary"
              icon="check"
              onclick={applyFullRecommendation}
            >
              Apply Full Recommendation
            </Button>
          {/if}
        </div>
      </div>

      <div class="tt-opt-table-scroll">
        <table class="tt-opt-table">
          <thead>
            <tr>
              <th>Category</th>
              <th class="num">Current Score</th>
              <th class="num">Optimal Score</th>
              <th class="num">Delta</th>
              {#if stage2Results}
                <th class="num">Current Trio</th>
                <th class="num">Optimal Trio</th>
                <th class="num">Team Win%</th>
              {/if}
            </tr>
          </thead>
          <tbody>
            {#each TT_CATEGORIES as category (category)}
              {@const meta = TT_CATEGORY_META[category]}
              {@const curCat = currentSummary.categoryScores[category]}
              {@const optCat = optimalResult.summary.categoryScores[category]}
              {@const diff = optCat - curCat}
              {@const s2 = stage2Results?.find((entry) => entry.category === category)}
              <tr>
                <td>{meta.label}</td>
                <td class="num">{formatInt(curCat)}</td>
                <td class="num">{formatInt(optCat)}</td>
                <td
                  class="num"
                  class:tt-opt-delta-positive={diff > 0}
                  class:tt-opt-delta-negative={diff < 0}
                >
                  {formatSignedInt(diff)}
                </td>
                {#if stage2Results}
                  <td class="num">
                    {s2?.current ? formatInt(s2.current.total_mean_score) : '-'}
                  </td>
                  <td class="num">
                    {s2?.optimal ? formatInt(s2.optimal.total_mean_score) : '-'}
                  </td>
                  <td class="num">
                    {s2?.current && s2?.optimal
                      ? `${formatPct(s2.current.team_win_rate)} -> ${formatPct(s2.optimal.team_win_rate)}`
                      : s2?.optimal
                        ? formatPct(s2.optimal.team_win_rate)
                        : '-'}
                  </td>
                {/if}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

      {#if optimalResult.changedSlots.length > 0}
        <Disclosure
          id={`${controlId}-changes`}
          title="Changed slots"
          description={`${optimalResult.changedSlots.length} slot updates in optimal assignment`}
          compact
          open={false}
        >
          <div class="tt-opt-diff-list">
            {#each optimalResult.changedSlots as change (`${change.category}-${change.slotIndex}`)}
              {@const meta = TT_CATEGORY_META[change.category]}
              <div class="tt-opt-diff-item">
                <span>
                  {`${meta.label} ${change.slotIndex === 0 ? 'Ace' : `#${change.slotIndex + 1}`}: ${change.before?.name ?? 'Empty'} -> ${change.after?.name ?? 'Empty'}`}
                </span>
                <span
                  class={change.deltaScore >= 0 ? 'tt-opt-delta-positive' : 'tt-opt-delta-negative'}
                >
                  {formatSignedInt(change.deltaScore)} pts
                </span>
              </div>
            {/each}
          </div>
        </Disclosure>
      {/if}
    </section>
  {/if}

  <section
    class="tt-opt-panel"
    aria-label="Lineup optimizer controls"
  >
    <header class="tt-opt-toolbar-head">
      <div class="tt-opt-head-left">
        <h2 class="tt-opt-title">Lineup Optimizer</h2>
        <span class="tt-opt-meta">
          {allCandidates.length} veterans ({sourceCounts.companion} Companion, {sourceCounts.profile}
          Profile, {sourceCounts.local} Local)
        </span>
        <span class="tt-opt-meta">{inferenceDescription}</span>
      </div>

      <div class="tt-opt-primary-actions">
        {#if evaluationEnabled}
          <Button
            variant="primary"
            size="sm"
            icon="chart"
            loading={evaluating && evaluatingCategory === null}
            disabled={evaluating || verifying || allCandidates.length === 0}
            onclick={() => void runEvaluation()}
          >
            {evaluating && evaluatingCategory === null
              ? 'Evaluating...'
              : hasEvaluated
                ? 'Re-evaluate'
                : 'Evaluate Roster'}
          </Button>
        {/if}

        {#if evaluating || verifying}
          <Button
            variant="secondary"
            size="sm"
            icon="close"
            onclick={cancelEvaluation}
          >
            Cancel
          </Button>
        {/if}

        {#if !compactToolbarQuery.current}
          {#if optimalResult && optimalResult.changedSlots.length > 0 && optimalResult.netDelta > 0}
            <Button
              variant="secondary"
              size="sm"
              icon="check"
              onclick={applyFullRecommendation}
            >
              Apply Full Recommendation
            </Button>
          {/if}

          {#if hasEvaluated}
            <Button
              variant="secondary"
              size="sm"
              loading={verifying}
              disabled={evaluating || !canVerifyMatchups}
              onclick={() => void verifyTeamMatchups()}
            >
              {verifying ? 'Verifying...' : 'Verify Team Matchups'}
            </Button>
          {/if}

          <Button
            variant="ghost"
            size="sm"
            icon="refresh"
            loading={rosterLoading}
            onclick={() => void refreshRoster()}
          >
            Refresh roster
          </Button>

          {#if lineupDirty}
            <Button
              variant="ghost"
              size="sm"
              icon="restart"
              onclick={resetLineup}
            >
              Reset Lineup
            </Button>
          {/if}
        {:else}
          <Menu
            label="Optimizer actions"
            icon="more"
            iconOnly
            items={mobileActionMenu}
            onselect={handleMenuAction}
          />
        {/if}
      </div>
    </header>

    {#if evaluationEnabled}
      <div class="tt-opt-controls-row">
        <div class="tt-opt-sims">
          <SelectFieldSlim
            id={`${controlId}-sims`}
            label="Simulations"
            hideLabel
            options={[
              { value: '100', label: '100 runs' },
              { value: '150', label: '150 runs' },
              { value: '250', label: '250 runs' },
              { value: '500', label: '500 runs' }
            ]}
            bind:value={simulationsChoice}
          />
        </div>
        <div class="tt-opt-num-field">
          <span
            class="tt-opt-num-label"
            aria-hidden="true"
          >
            Support bonus %
          </span>
          <span class="tt-opt-num-input">
            <TextField
              id={`${controlId}-support`}
              label="Support bonus %"
              hideLabel
              type="number"
              inputmode="numeric"
              min={0}
              max={5000}
              bind:value={supportCardBonusInput}
              oninput={() => (paramsDirty = true)}
            />
          </span>
        </div>
        <div class="tt-opt-num-field">
          <span
            class="tt-opt-num-label"
            aria-hidden="true"
          >
            Self eval
          </span>
          <span class="tt-opt-num-input is-wide">
            <TextField
              id={`${controlId}-self-eval`}
              label="Self eval"
              hideLabel
              type="number"
              inputmode="numeric"
              min={0}
              max={1000000}
              bind:value={selfEvaluateInput}
              oninput={() => (paramsDirty = true)}
            />
          </span>
        </div>
        <div class="tt-opt-num-field">
          <span
            class="tt-opt-num-label"
            aria-hidden="true"
          >
            Opponent eval
          </span>
          <span class="tt-opt-num-input is-wide">
            <TextField
              id={`${controlId}-opp-eval`}
              label="Opponent eval"
              hideLabel
              type="number"
              inputmode="numeric"
              min={0}
              max={1000000}
              bind:value={opponentEvaluateInput}
              oninput={() => (paramsDirty = true)}
            />
          </span>
        </div>
        {#if !evaluating && !verifying && (statusText || engineMeta?.engineBuild)}
          <span
            class="tt-opt-status-line"
            aria-live="polite"
          >
            {#if statusText}
              {statusText}
              {#if currentPlan.droppedBuilds > 0}
                {` (${currentPlan.selectedCandidates.length}/${currentPlan.totalUniqueBuilds})`}
              {/if}
            {/if}
            {#if engineMeta?.engineBuild}
              {statusText ? ' · ' : ''}{`Simulator ${engineMeta.engineBuild}`}
            {/if}
          </span>
        {/if}
      </div>
    {/if}

    {#if evaluating || verifying}
      <div
        class="tt-opt-progress-wrap"
        aria-live="polite"
      >
        <div class="tt-opt-progress-meta">
          <span>
            {statusText || 'Running Team Trials simulation...'}
            {#if batchProgress}
              {` (${batchProgress.completedPairs}/${batchProgress.totalPairs})`}
            {/if}
          </span>
          <span class="tt-opt-elapsed">{formatElapsed(elapsedSec)}</span>
        </div>
        <div
          class="tt-opt-progress-track"
          role="progressbar"
          aria-label="Simulation progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={batchProgressPct ?? undefined}
        >
          {#if batchProgressPct !== null}
            <div
              class="tt-opt-progress-fill is-determinate"
              style:width={`${batchProgressPct}%`}
            ></div>
          {:else}
            <div class="tt-opt-progress-fill"></div>
          {/if}
        </div>
      </div>
    {/if}

    <div class="tt-opt-cat-nav">
      <Tabs
        variant="pills"
        compact
        label="Team Trials distance categories"
        items={categoryTabs}
        value={selectedCategory}
        onchange={(value) => {
          selectedCategory = value as 'all' | TtCategory;
        }}
      />
      <div class="tt-opt-checks">
        <Checkbox
          id={`${controlId}-off-apt`}
          label="Include off-aptitude"
          bind:checked={includeOffAptitude}
        />
        {#if evaluationEnabled}
          <Checkbox
            id={`${controlId}-unique-styles`}
            label="Unique styles"
            bind:checked={preferUniqueStyles}
          />
        {/if}
      </div>
    </div>

    <TtLineupGrid
      categories={visibleCategories}
      singleFocus={selectedCategory !== 'all'}
      lineup={activeLineup}
      metrics={metricsMatrix}
      {adviceByCategory}
      {auditsByCategory}
      {actualIndex}
      {skillCatalog}
      evaluated={hasAnyEvaluation}
      optimalCategoryScores={optimalResult?.summary.categoryScores ?? null}
      {evaluating}
      {evaluatingCategory}
      oninspectslot={(category, slotIndex) => {
        drawerTarget = { category, slotIndex };
        drawerOpen = true;
      }}
      onreplaceslot={(category, slotIndex) => {
        pickerTarget = { category, slotIndex };
        pickerOpen = true;
      }}
      ontogglelock={(category, slotIndex) => {
        activeLineup = toggleSlotLock(activeLineup, category, slotIndex);
        manualDirty = true;
      }}
      onsetace={(category, slotIndex) => {
        activeLineup = setCategoryAce(activeLineup, category, slotIndex);
        manualDirty = true;
        stage2Results = null;
      }}
      onclearslot={(category, slotIndex) => {
        activeLineup = clearSlot(activeLineup, category, slotIndex);
        manualDirty = true;
        stage2Results = null;
      }}
      onchangestyle={(category, slotIndex, style) => {
        activeLineup = setSlotRunningStyle(activeLineup, category, slotIndex, style);
        manualDirty = true;
        stage2Results = null;
      }}
      onapplybench={(category, slotIndex, candidate) => {
        applyFreeSwap(category, slotIndex, candidate);
      }}
      onevalcategory={evaluateCategory}
    />
  </section>
</div>

<TtSlotSwapDrawer
  bind:open={drawerOpen}
  slot={activeDrawerSlot}
  advice={activeDrawerAdvice}
  audit={activeDrawerAudit}
  actualPerf={activeDrawerActual}
  {skillCatalog}
  evaluated={Boolean(
    drawerTarget && (hasEvaluated || metricsMatrix[drawerTarget.category].size > 0)
  )}
  evaluating={evaluating || verifying}
  onclose={() => {
    drawerOpen = false;
  }}
  onapplyfree={applyFreeSwap}
  onapplycross={applyCrossSwap}
  onchangestyle={(category, slotIndex, style) => {
    activeLineup = setSlotRunningStyle(activeLineup, category, slotIndex, style);
    manualDirty = true;
    stage2Results = null;
  }}
  onopenpicker={(category, slotIndex) => {
    drawerOpen = false;
    pickerTarget = { category, slotIndex };
    pickerOpen = true;
  }}
  onevalcategory={evaluateCategory}
/>

<TtVeteranPickerDialog
  bind:open={pickerOpen}
  category={pickerTarget?.category ?? null}
  slotIndex={pickerTarget?.slotIndex ?? null}
  lineup={activeLineup}
  veterans={allCandidates}
  metrics={metricsMatrix}
  {actualIndex}
  {skillCatalog}
  otherCategoryStyles={pickerOtherStyles}
  onclose={() => {
    pickerOpen = false;
  }}
  onselect={(category, slotIndex, candidate, swapWithConflict) => {
    activeLineup = assignSlot(activeLineup, category, slotIndex, candidate, { swapWithConflict });
    manualDirty = true;
    stage2Results = null;
    pickerOpen = false;
  }}
/>

<style>
  @import './tt-optimizer.css';
</style>
