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
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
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
    type TtEvaluationPlan,
    type TtMetricsMatrix
  } from './tt-optimizer-client';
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
    skillNames: _skillNames,
    skillCatalog: _skillCatalog,
    companionOrigin = null
  }: {
    captures?: ParsedRaceCapture[];
    courses?: CourseData;
    characters?: Map<number, CharacterData>;
    skillNames?: Map<number, string>;
    skillCatalog?: Map<number, SkillData>;
    companionOrigin?: string | null;
  } = $props();

  const controlId = $props.id();
  const compactToolbarQuery = new MediaQuery('max-width: 1023px');

  let rosterLoading = $state(false);
  let veterans = $state.raw<TtVeteranCandidate[]>([]);
  let extraCandidates = $state.raw<TtVeteranCandidate[]>([]);
  let profile = $state.raw<ProfileResponse | null>(null);
  let sourceCounts = $state({ profile: 0, companion: 0, local: 0 });

  let baselineLineup = $state<TtLineupState>(createEmptyLineup('empty'));
  let activeLineup = $state<TtLineupState>(createEmptyLineup('empty'));
  let manualDirty = $state(false);

  let simulationsChoice = $state(String(DEFAULT_TT_SIMULATIONS));
  let includeOffAptitude = $state(false);
  let supportCardBonusInput = $state('0');
  let selfEvaluateInput = $state('0');
  let opponentEvaluateInput = $state('0');
  let paramsDirty = $state(false);

  let evaluating = $state(false);
  let verifying = $state(false);
  let statusText = $state('');
  let errorText = $state('');
  let hasEvaluated = $state(false);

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

  const currentSummary = $derived(computeLineupSummary(activeLineup, metricsMatrix));

  const optimalResult = $derived(
    hasEvaluated
      ? solveOptimalLineup({
          eligibleByCategory: effectiveEligibleByCategory,
          metrics: metricsMatrix,
          baseLineup: activeLineup
        })
      : null
  );

  const adviceByCategory = $derived(
    hasEvaluated
      ? computeSlotSwapAdvice({
          lineup: activeLineup,
          eligibleByCategory: effectiveEligibleByCategory,
          metrics: metricsMatrix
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

  const lineupDirty = $derived(manualDirty || isLineupModified(activeLineup, baselineLineup));

  const activeDrawerSlot = $derived(
    drawerTarget ? activeLineup.slots[drawerTarget.category][drawerTarget.slotIndex] : null
  );
  const activeDrawerAdvice = $derived(
    drawerTarget && adviceByCategory
      ? adviceByCategory[drawerTarget.category][drawerTarget.slotIndex]
      : null
  );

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
    const epoch = ++rosterEpoch;
    rosterLoading = true;
    try {
      const workspace = $activeWorkspace;
      const result = await mergeVeteranSources({
        accountId: workspace.kind === 'account' ? workspace.accountId : null,
        companionOrigin,
        workspaceId: workspace.id,
        characters
      });
      if (!alive || epoch !== rosterEpoch) return;
      veterans = result.veterans;
      profile = result.profile;
      sourceCounts = result.sourceCounts;
    } finally {
      if (alive && epoch === rosterEpoch) rosterLoading = false;
    }
  }

  $effect(() => {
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

  async function runEvaluation() {
    if (evaluating || verifying) return;
    if (allCandidates.length === 0) {
      errorText = 'Load veterans from Companion or Team Trials replays before evaluating.';
      return;
    }

    evalAbort?.abort();
    const controller = new AbortController();
    evalAbort = controller;
    evaluating = true;
    errorText = '';
    statusText = 'Preparing candidate builds...';
    stage2Results = null;

    try {
      const plan = prepareEvaluationPlan({
        veterans: allCandidates,
        lineup: activeLineup,
        extraCandidates,
        includeOffAptitude
      });

      const result = await ttOptimizerClient.evaluateCategories({
        plan,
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
      evaluatedPlan = plan;
      metricsMatrix = result.metrics;
      hasEvaluated = true;
      engineMeta = {
        engineBuild: result.engineBuild,
        cacheHits: result.cacheHits,
        simulatedPairs: result.simulatedPairs
      };
      statusText = `Evaluated ${plan.selectedCandidates.length} builds (${result.simulatedPairs} simulated, ${result.cacheHits} cached)`;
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
      if (evalAbort === controller) evaluating = false;
    }
  }

  async function verifyTeamMatchups() {
    if (evaluating || verifying || !optimalResult) return;
    evalAbort?.abort();
    const controller = new AbortController();
    evalAbort = controller;
    verifying = true;
    errorText = '';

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
      if (evalAbort === controller) verifying = false;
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
    evalAbort?.abort();
  });
</script>

<div class="tt-optimizer">
  <section
    class="tt-opt-toolbar"
    aria-label="Lineup optimizer controls"
  >
    <div class="tt-opt-toolbar-head">
      <h2 class="tt-opt-title">Lineup Optimizer</h2>

      <div class="tt-opt-primary-actions">
        <Button
          variant="primary"
          size="sm"
          icon="chart"
          loading={evaluating}
          disabled={verifying || allCandidates.length === 0}
          onclick={() => void runEvaluation()}
        >
          {evaluating ? 'Evaluating...' : hasEvaluated ? 'Re-evaluate' : 'Evaluate Roster'}
        </Button>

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
    </div>

    <div class="tt-opt-toolbar-meta">
      <span class="tt-opt-meta">
        {allCandidates.length} veterans ({sourceCounts.companion} Companion, {sourceCounts.profile}
        Profile, {sourceCounts.local} Local)
      </span>
      <span class="tt-opt-meta">{inferenceDescription}</span>
    </div>

    <div class="tt-opt-controls-row">
      <SelectField
        id={`${controlId}-sims`}
        label="Simulations"
        options={[
          { value: '100', label: '100 runs' },
          { value: '150', label: '150 runs' },
          { value: '250', label: '250 runs' },
          { value: '500', label: '500 runs' }
        ]}
        bind:value={simulationsChoice}
      />
      <TextField
        id={`${controlId}-support`}
        label="Support bonus %"
        type="number"
        min={0}
        max={5000}
        bind:value={supportCardBonusInput}
        oninput={() => (paramsDirty = true)}
      />
      <TextField
        id={`${controlId}-self-eval`}
        label="Self eval"
        type="number"
        min={0}
        max={1000000}
        bind:value={selfEvaluateInput}
        oninput={() => (paramsDirty = true)}
      />
      <TextField
        id={`${controlId}-opp-eval`}
        label="Opponent eval"
        type="number"
        min={0}
        max={1000000}
        bind:value={opponentEvaluateInput}
        oninput={() => (paramsDirty = true)}
      />
      <Checkbox
        id={`${controlId}-off-apt`}
        label="Include off-aptitude"
        variant="field"
        bind:checked={includeOffAptitude}
      />
    </div>

    {#if statusText}
      <div
        class="tt-opt-status-line"
        aria-live="polite"
      >
        {statusText}
        {#if currentPlan.droppedBuilds > 0}
          {` (${currentPlan.selectedCandidates.length} of ${currentPlan.totalUniqueBuilds} builds sent within 150-build limit)`}
        {/if}
      </div>
    {/if}
  </section>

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

  <section
    class="tt-opt-kpis"
    aria-label="Optimizer summary"
  >
    <div class="tt-opt-kpi">
      <span class="tt-opt-kpi-label">Eligible Builds</span>
      <strong class="tt-opt-kpi-value">{currentPlan.selectedCandidates.length}</strong>
      <span class="tt-opt-kpi-note">
        {currentPlan.droppedBuilds > 0
          ? `${currentPlan.totalUniqueBuilds} total, capped at 150`
          : `Across ${allCandidates.length} synced veterans`}
      </span>
    </div>

    <div class="tt-opt-kpi">
      <span class="tt-opt-kpi-label">Current Lineup</span>
      <strong class="tt-opt-kpi-value">
        {hasEvaluated ? formatInt(currentSummary.totalScore) : '-'}
      </strong>
      <span class="tt-opt-kpi-note">
        {`${currentSummary.filledCount}/15 slots filled`}
      </span>
    </div>

    <div class="tt-opt-kpi">
      <span class="tt-opt-kpi-label">Optimal Lineup</span>
      <strong
        class="tt-opt-kpi-value"
        class:is-positive={Boolean(optimalResult && optimalResult.netDelta > 0)}
      >
        {optimalResult ? formatInt(optimalResult.summary.totalScore) : '-'}
      </strong>
      <span class="tt-opt-kpi-note">
        {#if optimalResult}
          {optimalResult.netDelta > 0
            ? `${formatSignedInt(optimalResult.netDelta)} pts across ${optimalResult.changedSlots.length} slots`
            : 'Already optimal for current locks'}
        {:else}
          Run Evaluate Roster to solve
        {/if}
      </span>
    </div>

    <div class="tt-opt-kpi">
      <span class="tt-opt-kpi-label">Upgrade Slots</span>
      <strong
        class="tt-opt-kpi-value"
        class:is-positive={upgradeSlotCount > 0}
      >
        {hasEvaluated ? upgradeSlotCount : '-'}
      </strong>
      <span class="tt-opt-kpi-note">
        {hasEvaluated ? 'Free upgrades of +50 pts or more' : 'Pending evaluation'}
      </span>
    </div>
  </section>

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

  <TtLineupGrid
    lineup={activeLineup}
    metrics={metricsMatrix}
    {adviceByCategory}
    evaluated={hasEvaluated}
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
  />

  {#if engineMeta?.engineBuild}
    <div class="tt-opt-meta">
      {`Simulator ${engineMeta.engineBuild}`}
    </div>
  {/if}
</div>

<TtSlotSwapDrawer
  bind:open={drawerOpen}
  slot={activeDrawerSlot}
  advice={activeDrawerAdvice}
  evaluated={hasEvaluated}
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
/>

<TtVeteranPickerDialog
  bind:open={pickerOpen}
  category={pickerTarget?.category ?? null}
  slotIndex={pickerTarget?.slotIndex ?? null}
  lineup={activeLineup}
  veterans={allCandidates}
  metrics={metricsMatrix}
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
