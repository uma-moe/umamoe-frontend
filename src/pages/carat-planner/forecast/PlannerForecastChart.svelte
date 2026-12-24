<script
  module
  lang="ts"
>
  const forecastDate = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  });

  const FORECAST_PREFS_KEY = 'carat-planner-forecast-v1';

  export type PlannerForecastPlacement = 'above' | 'below';

  interface ForecastPrefs {
    open: boolean;
    placement: PlannerForecastPlacement;
    mode: 'carats' | 'pulls';
    showLabels: boolean;
    showMilestones: boolean;
  }

  const DEFAULT_PREFS: ForecastPrefs = {
    open: false,
    placement: 'above',
    mode: 'carats',
    showLabels: true,
    showMilestones: true
  };

  export function loadForecastPrefs(): ForecastPrefs {
    try {
      const raw = localStorage.getItem(FORECAST_PREFS_KEY);
      if (!raw) return { ...DEFAULT_PREFS };
      const parsed = JSON.parse(raw) as Partial<ForecastPrefs>;
      return {
        open: typeof parsed.open === 'boolean' ? parsed.open : DEFAULT_PREFS.open,
        placement: parsed.placement === 'below' ? 'below' : 'above',
        mode: parsed.mode === 'pulls' ? 'pulls' : 'carats',
        showLabels:
          typeof parsed.showLabels === 'boolean' ? parsed.showLabels : DEFAULT_PREFS.showLabels,
        showMilestones:
          typeof parsed.showMilestones === 'boolean'
            ? parsed.showMilestones
            : DEFAULT_PREFS.showMilestones
      };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  export function saveForecastPrefs(prefs: ForecastPrefs): void {
    try {
      localStorage.setItem(FORECAST_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage access failures in private/restricted browsers.
    }
  }
</script>

<script lang="ts">
  import type { TimelineAnniversary } from '@/lib/timeline/board/timeline-layout';
  import type { TimelineRecord } from '@/pages/timeline/timeline-repository';
  import type {
    CaratPlan,
    PlannerDataBundle,
    PlanProjection
  } from '@/lib/carat-planner/carat-planner';
  import {
    buildPlannerForecast,
    buildPlannerForecastOption,
    findNearestForecastBanner,
    findNearestForecastPoint,
    forecastChartColors,
    formatCompactCarats,
    type PlannerForecastMode
  } from '@/lib/carat-planner/presentation/planner-forecast-chart';
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import LazyEChartsSurface from '@/components/charts/LazyEChartsSurface.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Icon from '@/components/Icon.svelte';
  import { theme } from '@/stores/theme';

  interface Props {
    plan: CaratPlan;
    bundle: PlannerDataBundle;
    projection: PlanProjection;
    events: TimelineRecord[];
    anniversaries?: TimelineAnniversary[];
    placement: PlannerForecastPlacement;
    onplacementchange: (placement: PlannerForecastPlacement) => void;
    onselecttarget?: (targetId: string) => void;
  }

  let {
    plan,
    bundle,
    projection,
    events,
    anniversaries = [],
    placement,
    onplacementchange,
    onselecttarget
  }: Props = $props();

  const initialPrefs = loadForecastPrefs();

  let open = $state(initialPrefs.open);
  let mode = $state<PlannerForecastMode>(initialPrefs.mode);
  let showFree = $state(true);
  let showPaidOverride = $state<boolean | null>(null);
  let showUma = $state(true);
  let showSupport = $state(true);
  let showLabels = $state(initialPrefs.showLabels);
  let showMilestones = $state(initialPrefs.showMilestones);
  let chartExpanded = $state(false);
  let hoveredTimestamp = $state<number | undefined>(undefined);
  let containerWidth = $state(1024);

  const forecast = $derived(buildPlannerForecast(plan, bundle, projection, events, anniversaries));

  const dark = $derived($theme === 'dark');
  const compact = $derived(containerWidth < 600);
  const colors = $derived(forecastChartColors(dark));
  const showPaidToggle = $derived(mode === 'carats' && Boolean(forecast?.hasPaidActivity));
  const showPaid = $derived(
    showPaidToggle ? (showPaidOverride ?? Boolean(forecast?.hasPaidActivity)) : false
  );
  const hasBanners = $derived(Boolean(forecast?.banners.length));
  const hasMilestones = $derived(Boolean(forecast?.milestones.length));

  const inspectedPoint = $derived(
    forecast ? (findNearestForecastPoint(forecast, hoveredTimestamp) ?? forecast.ending) : undefined
  );

  const inspectedBanner = $derived(
    forecast && hoveredTimestamp !== undefined
      ? findNearestForecastBanner(forecast, hoveredTimestamp)
      : undefined
  );

  const seriesToggleCount = $derived(mode === 'carats' ? (showPaidToggle ? 2 : 1) : 2);
  const legendCount = $derived(seriesToggleCount + (hasBanners ? 1 : 0) + (hasMilestones ? 1 : 0));

  const chartOption = $derived(
    forecast
      ? buildPlannerForecastOption({
          forecast,
          mode,
          dark,
          compact: compact && !chartExpanded,
          showFree,
          showPaid,
          showUma,
          showSupport,
          showLabels: showLabels && hasBanners,
          showMilestones: showMilestones && hasMilestones
        })
      : undefined
  );

  const plotHeight = $derived.by(() => {
    if (chartExpanded) return 460;
    return compact ? 174 : 208;
  });

  const throughDate = $derived(forecast ? forecastDate.format(forecast.endTimestamp) : '');

  const shortfallSummary = $derived.by(() => {
    const first = forecast?.firstShortfall;
    if (!forecast || !first) return undefined;

    const amount = Math.max(
      first.shortfallJewels,
      first.paidOnly
        ? Math.abs(Math.min(0, first.paidAfter))
        : Math.abs(Math.min(0, first.freeAfter))
    );
    const unit = first.paidOnly ? 'paid Carats' : 'Carats';

    return {
      amount: amount.toLocaleString('en-US') + ' ' + unit,
      banner: first.title,
      otherBanners: forecast.shortfallBannerCount - 1
    };
  });

  const chartLabel = $derived(
    forecast
      ? `Carat forecast from ${forecast.startDate} to ${forecast.endDate}, ending at ${forecast.ending.freeCarats.toLocaleString('en-US')} free Carats across ${forecast.banners.length} banners`
      : 'Carat forecast'
  );

  const freeReading = $derived(
    inspectedPoint
      ? compact
        ? formatCompactCarats(inspectedPoint.freeCarats)
        : `${inspectedPoint.freeCarats.toLocaleString('en-US')} Carats`
      : '-'
  );

  const paidReading = $derived(
    inspectedPoint
      ? compact
        ? formatCompactCarats(inspectedPoint.paidCarats)
        : `${inspectedPoint.paidCarats.toLocaleString('en-US')} paid`
      : '-'
  );

  const umaReading = $derived(
    inspectedPoint
      ? compact
        ? `${inspectedPoint.umaPulls.toLocaleString('en-US')}`
        : `${inspectedPoint.umaPulls.toLocaleString('en-US')} pulls`
      : '-'
  );

  const supportReading = $derived(
    inspectedPoint
      ? compact
        ? `${inspectedPoint.supportPulls.toLocaleString('en-US')}`
        : `${inspectedPoint.supportPulls.toLocaleString('en-US')} pulls`
      : '-'
  );

  function persist(overrides?: Partial<ForecastPrefs>): void {
    saveForecastPrefs({
      open,
      placement,
      mode,
      showLabels,
      showMilestones,
      ...overrides
    });
  }

  function toggleOpen(): void {
    open = !open;
    persist({ open });
  }

  function setMode(value: string): void {
    if (value !== 'carats' && value !== 'pulls') return;
    mode = value;
    persist({ mode: value });
  }

  function togglePlacement(): void {
    const next: PlannerForecastPlacement = placement === 'above' ? 'below' : 'above';
    persist({ placement: next });
    onplacementchange(next);
  }

  function toggleFree(checked: boolean): void {
    if (!checked && !showPaidToggle) {
      showFree = true;
      return;
    }

    showFree = checked;
    if (!checked && !showPaid) showPaidOverride = true;
  }

  function togglePaid(checked: boolean): void {
    showPaidOverride = checked;
    if (!checked && !showFree) showFree = true;
  }

  function toggleUma(checked: boolean): void {
    showUma = checked;
    if (!checked && !showSupport) showSupport = true;
  }

  function toggleSupport(checked: boolean): void {
    showSupport = checked;
    if (!checked && !showUma) showUma = true;
  }

  function toggleLabels(checked: boolean): void {
    showLabels = checked;
    persist({ showLabels: checked });
  }

  function toggleMilestones(checked: boolean): void {
    showMilestones = checked;
    persist({ showMilestones: checked });
  }

  function handleAxisClick(timestamp: number): void {
    if (!forecast || !onselecttarget) return;
    const target = findNearestForecastBanner(forecast, timestamp);
    if (!target) return;
    if (chartExpanded) chartExpanded = false;
    onselecttarget(target.targetId);
  }
</script>

{#snippet firstShortfall()}
  {#if shortfallSummary}
    <span
      class="forecast-shortfall"
      title={shortfallSummary.banner}
    >
      <span>First shortfall</span>
      <strong>{shortfallSummary.amount}</strong>
      <span class="shortfall-banner">at {shortfallSummary.banner}</span>
      {#if shortfallSummary.otherBanners > 0}
        <span class="other-banners">+{shortfallSummary.otherBanners} more</span>
      {/if}
    </span>
  {/if}
{/snippet}

{#if forecast && chartOption}
  <section
    class="forecast"
    class:open
    aria-label="Carat forecast"
    bind:clientWidth={containerWidth}
  >
    {#if !open}
      <button
        type="button"
        class="forecast-collapsed-bar"
        aria-expanded="false"
        onclick={toggleOpen}
      >
        <span class="forecast-collapsed-title">
          <Icon
            name="trending-up"
            size={16}
          />
          <strong>Carat forecast</strong>
          <span class="forecast-date">Through {throughDate}</span>
        </span>
        <span class="forecast-collapsed-summary">
          {#if shortfallSummary}
            {@render firstShortfall()}
          {:else}
            <strong>{forecast.ending.freeCarats.toLocaleString('en-US')} free Carats</strong>
            <span>
              {forecast.banners.length}
              {forecast.banners.length === 1 ? 'banner' : 'banners'}
            </span>
          {/if}
        </span>
        <Icon
          name="chevron"
          size={16}
        />
      </button>
    {:else}
      <ChartFrame
        id="carat-forecast"
        title="Carat forecast"
        description="The chart assumes you make every planned pull. Negative balances show what you would need to cover. Select a banner dot to see its plan. Pulls mode counts free Carats and matching tickets, excluding banner-specific free pulls."
        plain
        compact
        expandable
        maximize
        bind:expanded={chartExpanded}
      >
        {#snippet titleActions()}
          <span class="forecast-date">Through {throughDate}</span>
          {@render firstShortfall()}
        {/snippet}
        {#snippet actions()}
          <div class="forecast-mode">
            <SegmentedControl
              label="Forecast unit"
              compact
              options={[
                { value: 'carats', label: 'Carats' },
                { value: 'pulls', label: 'Pulls' }
              ]}
              value={mode}
              onchange={setMode}
            />
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon="swap"
            title={placement === 'above'
              ? 'Move Carat forecast below pull plan'
              : 'Move Carat forecast above pull plan'}
            ariaLabel={placement === 'above'
              ? 'Move Carat forecast below pull plan'
              : 'Move Carat forecast above pull plan'}
            onclick={togglePlacement}
          >
            <span class="placement-label">
              {placement === 'above' ? 'Below plan' : 'Above plan'}
            </span>
          </Button>
          {#if !chartExpanded}
            <Button
              variant="secondary"
              size="sm"
              icon="chevron"
              title="Collapse Carat forecast"
              ariaLabel="Collapse Carat forecast"
              onclick={toggleOpen}
            />
          {/if}
        {/snippet}
        <div class="forecast-body">
          <div class="forecast-plot">
            <LazyEChartsSurface
              option={chartOption}
              label={chartLabel}
              height={plotHeight}
              dismissTouchTooltip
              onaxishover={(value) => (hoveredTimestamp = value)}
              onaxisclick={handleAxisClick}
            />
          </div>
          <div
            class="forecast-legend"
            data-count={legendCount}
            role="group"
            aria-label="Forecast series and overlays"
          >
            {#if mode === 'carats'}
              <div
                class="legend-item"
                style:--color-accent={colors.free}
              >
                <Checkbox
                  id="forecast-series-free"
                  label={compact ? 'Free' : 'Free Carats'}
                  description={freeReading}
                  checked={showFree}
                  onchange={toggleFree}
                />
              </div>
              {#if showPaidToggle}
                <div
                  class="legend-item"
                  style:--color-accent={colors.paid}
                >
                  <Checkbox
                    id="forecast-series-paid"
                    label={compact ? 'Paid' : 'Paid Carats'}
                    description={paidReading}
                    checked={showPaid}
                    onchange={togglePaid}
                  />
                </div>
              {/if}
            {:else}
              <div
                class="legend-item"
                style:--color-accent={colors.uma}
              >
                <Checkbox
                  id="forecast-series-uma"
                  label={compact ? 'Uma' : 'Uma pulls'}
                  description={umaReading}
                  checked={showUma}
                  onchange={toggleUma}
                />
              </div>
              <div
                class="legend-item"
                style:--color-accent={colors.support}
              >
                <Checkbox
                  id="forecast-series-support"
                  label={compact ? 'Support' : 'Support pulls'}
                  description={supportReading}
                  checked={showSupport}
                  onchange={toggleSupport}
                />
              </div>
            {/if}
            {#if hasBanners}
              <div class="legend-item">
                <Checkbox
                  id="forecast-overlay-labels"
                  label={compact ? 'Counts' : mode === 'carats' ? 'Carat counts' : 'Pull counts'}
                  description={inspectedBanner
                    ? inspectedBanner.title
                    : `${forecast.banners.length} ${forecast.banners.length === 1 ? 'banner' : 'banners'}`}
                  checked={showLabels}
                  onchange={toggleLabels}
                />
              </div>
            {/if}
            {#if hasMilestones}
              <div
                class="legend-item"
                style:--color-accent={colors.milestone}
              >
                <Checkbox
                  id="forecast-overlay-milestones"
                  label="Milestones"
                  description={`${forecast.milestones.length} ${forecast.milestones.length === 1 ? 'era' : 'eras'}`}
                  checked={showMilestones}
                  onchange={toggleMilestones}
                />
              </div>
            {/if}
          </div>
        </div>
      </ChartFrame>
    {/if}
  </section>
{/if}

<style>
  @import './planner-forecast-chart.css';
</style>
