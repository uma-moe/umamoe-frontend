<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import type { Requirement, Summary, TeamDistributionResponse } from '../../hakuraku-types';
  import { hasRequirement } from '../../hakuraku-query';
  import { cmGet, snapshotPath, pct, number } from '../cm-data';
  import {
    EXPANDED_FIELD_GRID,
    EXPANDED_PERCENTILE_GRID,
    INLINE_FIELD_GRID,
    INLINE_PERCENTILE_GRID,
    fieldChart,
    inlineFieldChart,
    inlinePercentileChart,
    percentileChart
  } from './archetype-field-chart';
  import {
    FIELD_BIN_COUNT,
    binEdgePercent,
    formatBinEdge,
    formatFieldRange,
    formatPercentileBand,
    formatPercentileDelta,
    formatPercentileEdge,
    lowerBoundBin,
    normalizeFieldRange,
    panFieldRange,
    percentileAt,
    percentileOfBinEdge,
    resolveBellCurve,
    resolvePercentileCurve,
    summarizeFieldRange,
    sweepFieldRange,
    type FieldRange
  } from './field-range';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import LazyEChartsSurface from '@/components/charts/LazyEChartsSurface.svelte';
  import TrackRangeHandles from '@/components/controls/track-range/TrackRangeHandles.svelte';
  import { theme } from '@/stores/theme';

  interface Props {
    data: Summary;
    parsed: { slots: Requirement[]; error: string };
    mode: string;
    sort: string;
    attempt: number;
    distribution?: TeamDistributionResponse;
    range?: FieldRange;
    onretry: () => void;
  }

  const SWEEP_THRESHOLD_PX = 6;
  const KEYBOARD_COMMIT_MS = 250;
  const EMPTY_BASELINE_SLOTS = JSON.stringify([{}, {}, {}]);
  const CHART_VIEW_OPTIONS = [
    { value: 'field', label: 'Matching field', short: 'Field' },
    { value: 'percentiles', label: 'Percentile ranking', short: 'Percentiles' }
  ];

  let {
    data,
    parsed,
    mode,
    sort,
    attempt,
    distribution = $bindable<TeamDistributionResponse | undefined>(undefined),
    range = $bindable<FieldRange | undefined>(undefined),
    onretry
  }: Props = $props();

  let chartView = $state<'field' | 'percentiles'>('field'),
    baselineDistribution = $state<TeamDistributionResponse | undefined>(undefined),
    distributionError = $state(''),
    distributionExpanded = $state(false),
    mobileTraining = $state(false),
    draftRange = $state<FieldRange | undefined>(undefined),
    draggingHandles = $state(false),
    draggingBand = $state(false),
    sweeping = $state(false);

  const baselineCache = new Map<string, TeamDistributionResponse>();
  let overlayEl = $state<HTMLDivElement>();
  let commitTimer: ReturnType<typeof setTimeout> | undefined;
  let stopPointerDrag: (() => void) | undefined;
  let lastExternalRange: FieldRange | undefined = undefined;

  const isFiltered = $derived(parsed.slots.some(hasRequirement));
  const chartTitle = $derived(chartView === 'field' ? 'Matching field' : 'Percentile ranking');
  const activeRange = $derived(draftRange);
  const canDrag = $derived(
    Boolean(distribution && distribution.totalTeams > 0 && distribution.bins.length > 0)
  );
  const interacting = $derived(draggingHandles || draggingBand || sweeping);
  const plotGrid = $derived(
    chartView === 'field'
      ? distributionExpanded
        ? EXPANDED_FIELD_GRID
        : INLINE_FIELD_GRID
      : distributionExpanded
        ? EXPANDED_PERCENTILE_GRID
        : INLINE_PERCENTILE_GRID
  );

  const population = $derived(
    parsed.slots.length === 3 &&
      parsed.slots.every(
        (s) => s.style && !s.card && !s.chara && !s.anyOf && !s.exclude && !s.details?.length
      )
      ? data.archetypes.find(
          (r) =>
            r.key ===
            parsed.slots
              .map((s) => s.style)
              .sort((a, b) => a! - b!)
              .join('-')
        )
      : undefined
  );

  const chart = $derived(
    fieldChart(
      distribution,
      population,
      $theme === 'dark',
      mobileTraining,
      activeRange,
      !interacting
    )
  );
  const inlineChart = $derived(inlineFieldChart(chart));
  const matchingCurve = $derived(resolvePercentileCurve(distribution));
  const baselineCurve = $derived(isFiltered ? resolvePercentileCurve(baselineDistribution) : null);
  const matchingBell = $derived(resolveBellCurve(distribution));
  const baselineBell = $derived(isFiltered ? resolveBellCurve(baselineDistribution) : null);
  const percentileOption = $derived(
    percentileChart(
      matchingBell,
      baselineBell,
      matchingCurve,
      baselineCurve,
      isFiltered,
      $theme === 'dark',
      mobileTraining,
      activeRange,
      !interacting
    )
  );
  const inlinePercentileOption = $derived(inlinePercentileChart(percentileOption));
  const activeChartOption = $derived(
    chartView === 'field'
      ? distributionExpanded
        ? chart
        : inlineChart
      : distributionExpanded
        ? percentileOption
        : inlinePercentileOption
  );
  const activeChartLabel = $derived(
    chartView === 'field'
      ? 'Number of teams at each reliable win rate'
      : 'Bell curve of team share and percentile ranking by reliable win rate'
  );
  const rangeSummary = $derived(summarizeFieldRange(distribution, activeRange));

  const p90 = $derived(percentileAt(matchingCurve, 90));
  const p95 = $derived(percentileAt(matchingCurve, 95));
  const p99 = $derived(percentileAt(matchingCurve, 99));
  const p90Delta = $derived(
    isFiltered ? formatPercentileDelta(p90, percentileAt(baselineCurve, 90)) : null
  );
  const p95Delta = $derived(
    isFiltered ? formatPercentileDelta(p95, percentileAt(baselineCurve, 95)) : null
  );
  const p99Delta = $derived(
    isFiltered ? formatPercentileDelta(p99, percentileAt(baselineCurve, 99)) : null
  );
  const selectedStartP = $derived(
    activeRange ? percentileOfBinEdge(distribution, activeRange.start) : 0
  );
  const selectedEndP = $derived(
    activeRange ? percentileOfBinEdge(distribution, activeRange.end) : 100
  );
  const selectedPercentileBand = $derived(
    activeRange ? formatPercentileBand(selectedStartP, selectedEndP) : ''
  );
  const selectedMidP = $derived(Math.round((selectedStartP + selectedEndP) / 2));
  const selectedMidRate = $derived(percentileAt(matchingCurve, selectedMidP));
  const selectedMidDelta = $derived(
    isFiltered
      ? formatPercentileDelta(selectedMidRate, percentileAt(baselineCurve, selectedMidP))
      : null
  );
  const topDecileRange = $derived(
    p90 === null ? undefined : normalizeFieldRange(lowerBoundBin(p90), FIELD_BIN_COUNT)
  );
  const topDecileActive = $derived(
    Boolean(topDecileRange && sameRange(activeRange, topDecileRange))
  );

  const bandStartPercent = $derived(activeRange ? binEdgePercent(activeRange.start) : 0);
  const bandWidthPercent = $derived(
    activeRange ? binEdgePercent(activeRange.end) - binEdgePercent(activeRange.start) : 100
  );

  function sameRange(a: FieldRange | undefined, b: FieldRange | undefined): boolean {
    return a?.start === b?.start && a?.end === b?.end;
  }

  function clearCommitTimer() {
    if (commitTimer !== undefined) {
      clearTimeout(commitTimer);
      commitTimer = undefined;
    }
  }

  function commitRange(next: FieldRange | undefined) {
    clearCommitTimer();
    draftRange = next;
    lastExternalRange = next;
    if (!sameRange(range, next)) {
      range = next;
    }
  }

  function scheduleKeyboardCommit(next: FieldRange | undefined) {
    clearCommitTimer();
    commitTimer = setTimeout(() => {
      commitTimer = undefined;
      lastExternalRange = next;
      if (!sameRange(range, next)) {
        range = next;
      }
    }, KEYBOARD_COMMIT_MS);
  }

  function handleRangeChange(start: number | undefined, end: number | undefined) {
    const next = normalizeFieldRange(start, end);
    draftRange = next;

    if (!draggingHandles) {
      scheduleKeyboardCommit(next);
    }
  }

  function handleDragEnd(start: number | undefined, end: number | undefined) {
    draggingHandles = false;
    commitRange(normalizeFieldRange(start, end));
  }

  function resetRange() {
    commitRange(undefined);
  }

  function edgeAtClientX(clientX: number): number {
    if (!overlayEl) return 0;

    const box = overlayEl.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - box.left) / Math.max(1, box.width)));
    return Math.round(ratio * FIELD_BIN_COUNT);
  }

  function beginBandPan(event: PointerEvent) {
    if (event.button !== 0 || !activeRange || !overlayEl || !canDrag) return;

    stopPointerDrag?.();
    const band = event.currentTarget as HTMLElement;
    const pointerId = event.pointerId;
    const anchor = { ...activeRange };
    const originX = event.clientX;
    const plotWidth = Math.max(1, overlayEl.getBoundingClientRect().width);

    event.preventDefault();
    event.stopPropagation();
    clearCommitTimer();
    try {
      band.setPointerCapture(pointerId);
    } catch {
      // Synthetic or cancelled pointers may not support capture; window listeners still track the drag.
    }
    draggingBand = true;

    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return;
      const deltaBins = ((move.clientX - originX) / plotWidth) * FIELD_BIN_COUNT;
      draftRange = panFieldRange(anchor, deltaBins);
    };

    const cleanup = () => {
      draggingBand = false;
      stopPointerDrag = undefined;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };

    const onEnd = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== pointerId) return;
      cleanup();
      commitRange(draftRange);
    };

    stopPointerDrag = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  }

  function beginPlotSweep(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || event.button !== 0 || !overlayEl || !canDrag) return;

    const box = overlayEl.getBoundingClientRect();
    const insidePlot =
      event.clientX >= box.left &&
      event.clientX <= box.right &&
      event.clientY >= box.top &&
      event.clientY <= box.bottom;
    if (!insidePlot) return;

    stopPointerDrag?.();
    const host = event.currentTarget as HTMLElement;
    const pointerId = event.pointerId;
    const originX = event.clientX;
    const anchorEdge = edgeAtClientX(originX);
    let started = false;

    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return;
      if (!started && Math.abs(move.clientX - originX) < SWEEP_THRESHOLD_PX) return;

      if (!started) {
        started = true;
        sweeping = true;
        clearCommitTimer();
        try {
          host.setPointerCapture(pointerId);
        } catch {
          // Window listeners remain active if pointer capture is unavailable.
        }
      }

      draftRange = sweepFieldRange(anchorEdge, edgeAtClientX(move.clientX));
    };

    const cleanup = () => {
      sweeping = false;
      stopPointerDrag = undefined;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };

    const onEnd = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== pointerId) return;
      const didSweep = started;
      cleanup();
      if (didSweep) {
        commitRange(draftRange);
      }
    };

    stopPointerDrag = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  }

  function handleGraphKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && activeRange) {
      event.preventDefault();
      event.stopPropagation();
      resetRange();
    }
  }

  $effect(() => {
    if (sameRange(range, lastExternalRange)) return;

    clearCommitTimer();
    lastExternalRange = range;
    draftRange = range;
  });

  onMount(() => {
    const mobile = matchMedia('(max-width:767px)');
    const adaptTraining = () => (mobileTraining = mobile.matches);
    adaptTraining();
    mobile.addEventListener('change', adaptTraining);
    return () => mobile.removeEventListener('change', adaptTraining);
  });

  $effect(() => {
    if (!canDrag) stopPointerDrag?.();
  });

  onDestroy(() => {
    clearCommitTimer();
    stopPointerDrag?.();
  });

  $effect(() => {
    const id = data.snapshotId;
    const unfiltered = !parsed.slots.some(hasRequirement);
    const baselineKey = `${id}:${mode}:${sort}`;
    const params = new URLSearchParams({
      slots: JSON.stringify(parsed.slots),
      players: mode,
      sort
    });

    attempt;
    distribution = undefined;
    distributionError = '';
    if (parsed.error) return;
    const controller = new AbortController();
    cmGet<TeamDistributionResponse>(
      snapshotPath(id, 'team-distribution?' + params),
      controller.signal,
      id
    )
      .then((v) => {
        if (!controller.signal.aborted) {
          distribution = v;
          if (unfiltered) {
            baselineCache.set(baselineKey, v);
            baselineDistribution = v;
          }
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          distributionError = e.message;
          commitRange(undefined);
        }
      });

    return () => controller.abort();
  });

  $effect(() => {
    const id = data.snapshotId;
    const filtered = isFiltered;
    const view = chartView;
    const baselineKey = `${id}:${mode}:${sort}`;

    attempt;
    if (!filtered) {
      baselineDistribution = distribution;
      return;
    }

    const cached = baselineCache.get(baselineKey);
    if (cached) {
      baselineDistribution = cached;
      return;
    }

    if (view !== 'percentiles' || parsed.error) {
      baselineDistribution = undefined;
      return;
    }

    baselineDistribution = undefined;
    const controller = new AbortController();
    const params = new URLSearchParams({
      slots: EMPTY_BASELINE_SLOTS,
      players: mode,
      sort
    });

    cmGet<TeamDistributionResponse>(
      snapshotPath(id, 'team-distribution?' + params),
      controller.signal,
      id
    )
      .then((v) => {
        if (!controller.signal.aborted) {
          baselineCache.set(baselineKey, v);
          baselineDistribution = v;
        }
      })
      .catch(() => {
        // Keep the matching percentile curve visible even if the full-field baseline fails to load.
      });

    return () => controller.abort();
  });
</script>

<section class="field-panel">
  <ChartFrame
    plain
    compact
    maximize
    id="cm-team-distribution"
    title={chartTitle}
    expandable
    bind:expanded={distributionExpanded}
    state={distributionError ? 'error' : distribution ? 'ready' : 'loading'}
  >
    {#snippet actions()}
      <SegmentedControl
        compact
        label="Chart view"
        options={CHART_VIEW_OPTIONS}
        bind:value={chartView}
      />
      {#if activeRange && canDrag}
        <span class="range-indicator">
          {chartView === 'percentiles' ? selectedPercentileBand : formatFieldRange(activeRange)}
        </span>
        <Button
          size="sm"
          variant="secondary"
          ariaLabel="Reset Matching field range"
          onclick={resetRange}
        >
          Reset
        </Button>
      {/if}
      {#if distributionError}
        <Button
          size="sm"
          variant="secondary"
          onclick={onretry}
        >
          Retry distribution
        </Button>
      {/if}
    {/snippet}
    {#if distribution}
      <div
        class="field-content"
        class:expanded={distributionExpanded}
      >
        {#if distributionExpanded}
          <div class="field-expanded-tabs">
            <SegmentedControl
              compact
              label="Expanded chart view"
              options={CHART_VIEW_OPTIONS}
              bind:value={chartView}
            />
          </div>
        {/if}
        <!-- svelte-ignore a11y_no_static_element_interactions (Keyboard focus lives on the slider handles inside.) -->
        <div
          class="field-graph"
          class:expanded={distributionExpanded}
          class:sweeping
          class:interacting
          onpointerdown={beginPlotSweep}
          onkeydown={handleGraphKeydown}
        >
          <LazyEChartsSurface
            option={activeChartOption}
            label={activeChartLabel}
            height={144}
          />
          {#if canDrag}
            <div
              class="field-range-overlay"
              bind:this={overlayEl}
              style:--plot-top={`${plotGrid.top}px`}
              style:--plot-right={`${plotGrid.right}px`}
              style:--plot-bottom={`${plotGrid.bottom}px`}
              style:--plot-left={`${plotGrid.left}px`}
            >
              {#if activeRange}
                <div
                  class="field-range-band"
                  class:dragging={draggingBand}
                  style:left={`${bandStartPercent}%`}
                  style:width={`${bandWidthPercent}%`}
                  title={chartView === 'field'
                    ? 'Drag to move the win-rate window'
                    : 'Drag to move the percentile window'}
                  onpointerdown={beginBandPan}
                >
                  {#if activeRange.end - activeRange.start >= 3}
                    <span
                      class="band-grip"
                      aria-hidden="true"
                    ></span>
                  {/if}
                </div>
              {/if}
              <TrackRangeHandles
                label={chartView === 'field'
                  ? 'Matching field win-rate range'
                  : 'Percentile ranking range'}
                distance={FIELD_BIN_COUNT}
                start={activeRange?.start}
                end={activeRange?.end}
                minSpan={1}
                format={chartView === 'field'
                  ? formatBinEdge
                  : (edge) => formatPercentileEdge(distribution, edge)}
                onchange={handleRangeChange}
                ondragstart={() => {
                  draggingHandles = true;
                  clearCommitTimer();
                }}
                ondragend={handleDragEnd}
              />
            </div>
          {/if}
        </div>
        <dl class="field-stats">
          {#if chartView === 'percentiles' && activeRange}
            <div>
              <dt>Selected slice</dt>
              <dd>{selectedPercentileBand}</dd>
            </div>
            <div>
              <dt>Teams in range</dt>
              <dd class="stat-with-delta">
                <span>{number(rangeSummary.count)}</span>
                {#if rangeSummary.share !== null}
                  <small class="stat-delta neutral">{pct(rangeSummary.share)}</small>
                {/if}
              </dd>
            </div>
            <div>
              <dt>Slice median (P{selectedMidP})</dt>
              <dd class="stat-with-delta">
                <span>{selectedMidRate === null ? '-' : pct(selectedMidRate)}</span>
                {#if selectedMidDelta}
                  <small class="stat-delta {selectedMidDelta.tone}">{selectedMidDelta.text}</small>
                {/if}
              </dd>
            </div>
          {:else if chartView === 'percentiles'}
            <div>
              <dt>Top 10% (P90)</dt>
              <dd class="stat-with-delta">
                <span>{p90 === null ? '-' : pct(p90)}</span>
                {#if p90Delta}
                  <small class="stat-delta {p90Delta.tone}">{p90Delta.text}</small>
                {/if}
              </dd>
            </div>
            <div>
              <dt>Top 5% (P95)</dt>
              <dd class="stat-with-delta">
                <span>{p95 === null ? '-' : pct(p95)}</span>
                {#if p95Delta}
                  <small class="stat-delta {p95Delta.tone}">{p95Delta.text}</small>
                {/if}
              </dd>
            </div>
            <div>
              <dt>Top 1% (P99)</dt>
              <dd class="stat-with-delta">
                <span>{p99 === null ? '-' : pct(p99)}</span>
                {#if p99Delta}
                  <small class="stat-delta {p99Delta.tone}">{p99Delta.text}</small>
                {/if}
              </dd>
            </div>
          {:else if activeRange}
            <div>
              <dt>Teams in range</dt>
              <dd>{number(rangeSummary.count)}</dd>
            </div>
            <div>
              <dt>Share of field</dt>
              <dd>{rangeSummary.share === null ? '-' : pct(rangeSummary.share)}</dd>
            </div>
            <div>
              <dt>Observed wins</dt>
              <dd class="stat-range">
                {rangeSummary.observedRange
                  ? `${pct(rangeSummary.observedRange[0])} - ${pct(rangeSummary.observedRange[1])}`
                  : '-'}
              </dd>
            </div>
          {:else}
            <div>
              <dt>{mode === 'unique' ? 'Player-best teams' : 'Matching teams'}</dt>
              <dd>{number(distribution.totalTeams)}</dd>
            </div>
            <div>
              <dt>Typical team</dt>
              <dd>{distribution.median === null ? '-' : pct(distribution.median)}</dd>
            </div>
            <div>
              <dt>Top 10% from</dt>
              <dd>{distribution.topDecile === null ? '-' : pct(distribution.topDecile)}</dd>
            </div>
          {/if}
        </dl>
      </div>
      {#if chartView === 'field' && distributionExpanded && population}
        <p class="field-help">
          Gold line: this style lineup’s average ({pct(population.team)}).
        </p>
      {/if}
      <div
        class="field-footer"
        class:expanded={distributionExpanded}
      >
        <p class="field-help">
          {#if chartView === 'percentiles'}
            {#if activeRange}
              Filtering {selectedPercentileBand} ({formatFieldRange(activeRange)} lower win-rate estimate).
            {:else if isFiltered && baselineBell}
              Solid: matching bell curve. Dashed: full field. Drag handles to filter.
            {:else if canDrag}
              Bell curve of team share by reliable win rate. Drag handles to filter.
            {:else}
              Bell curve of team share by reliable win rate.
            {/if}
          {:else if activeRange}
            Filtering teams with a {formatFieldRange(activeRange)} lower win-rate estimate.
          {:else if canDrag}
            Win rates use the low end of each team’s estimate. Drag handles to narrow.
          {:else}
            Win rates use the low end of each team’s estimate.
          {/if}
        </p>
        {#if chartView === 'percentiles' && topDecileRange && !activeRange}
          <Button
            size="sm"
            variant="secondary"
            onclick={() => commitRange(topDecileRange)}
          >
            Filter top 10%
          </Button>
        {:else if distributionExpanded && activeRange}
          <Button
            size="sm"
            variant="secondary"
            ariaLabel="Reset Matching field range"
            onclick={resetRange}
          >
            {topDecileActive ? 'Clear top 10%' : 'Reset range'}
          </Button>
        {/if}
      </div>
    {/if}
  </ChartFrame>
</section>

<style>
  @import './archetype-text.css';
  @import './cm-archetype-field.css';
</style>
