<script lang="ts">
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import LazyEChartsSurface from '@/components/charts/LazyEChartsSurface.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import {
    effectiveTeamTrialStats,
    SCORE_SLICES,
    type ScoreSliceId,
    type TeamTrialLeaderboard
  } from './team-trial-leaderboard';
  import { teamTrialOverviewChart } from './team-trial-leaderboard-charts';
  import { POINT_SOURCES, type PointSourceId, type TeamTrialPoints } from './team-trial-points';
  import { teamTrialPointsChart } from './team-trial-points-chart';

  let {
    leaderboard,
    pointsData,
    dark = false,
    compact = false,
    oninspectuma
  }: {
    leaderboard: TeamTrialLeaderboard;
    pointsData?: TeamTrialPoints;
    dark?: boolean;
    compact?: boolean;
    oninspectuma?: (umaKey: string) => void;
  } = $props();

  const sectionId = $props.id();

  let chartMode = $state<'slices' | 'bonus-split'>('slices');
  let hiddenSlices = $state<ScoreSliceId[]>([]);
  let hiddenBonusSources = $state<PointSourceId[]>([]);

  const sliceLabels: Record<ScoreSliceId, string> = {
    position: 'Position',
    white_skills: 'White',
    gold_skills: 'Gold',
    unique_skills: 'Unique',
    strong_start: 'Strong Start',
    bonuses: 'Bonuses'
  };

  const currentTeamRows = $derived(
    leaderboard.umas
      .filter((uma) => uma.inCurrentTeam && Object.keys(uma.scoreComponents).length > 0)
      .map((uma) => ({ uma, stats: effectiveTeamTrialStats(uma).stats }))
  );

  const overviewChart = $derived.by(() => {
    if (!currentTeamRows.length) return undefined;
    return teamTrialOverviewChart({
      team: currentTeamRows,
      hidden: hiddenSlices,
      dark,
      compact
    });
  });

  const bonusSplitChart = $derived.by(() => {
    if (!pointsData) return undefined;
    return teamTrialPointsChart({
      data: pointsData,
      hidden: hiddenBonusSources,
      dark,
      compact
    });
  });

  const earnedBonusSources = $derived.by(() => {
    if (!pointsData) return [];
    return POINT_SOURCES.filter(
      (source) =>
        !source.penalty && pointsData.runners.some((entry) => entry.meanBySource[source.id] !== 0)
    );
  });

  const activeMode = $derived<'slices' | 'bonus-split'>(
    chartMode === 'bonus-split' && bonusSplitChart
      ? 'bonus-split'
      : overviewChart
        ? 'slices'
        : bonusSplitChart
          ? 'bonus-split'
          : 'slices'
  );

  function toggleSlice(id: ScoreSliceId, shown: boolean) {
    hiddenSlices = shown ? hiddenSlices.filter((item) => item !== id) : [...hiddenSlices, id];
  }

  function toggleBonusSource(id: PointSourceId, shown: boolean) {
    hiddenBonusSources = shown
      ? hiddenBonusSources.filter((item) => item !== id)
      : [...hiddenBonusSources, id];
  }

  function handleBarClick(categoryIndex: number) {
    if (activeMode === 'slices') {
      const row = overviewChart?.rows[categoryIndex];
      if (row) oninspectuma?.(row.uma.key);
      return;
    }
    if (pointsData) {
      const entry = pointsData.runners.toReversed()[categoryIndex];
      if (entry) oninspectuma?.(entry.key);
    }
  }
</script>

<div class="tt-overview-panel">
  <ChartFrame
    id={`${sectionId}-overview`}
    title={activeMode === 'slices' ? 'Current team score' : 'Point breakdown by bonus'}
    description="Rows are ordered weakest average first so remake candidates sit at the top. Each bar splits average score across finishing position, white, gold, and unique skills, strong start (delay 0.02s or less), and bonuses. Under each bar, the line marks the 25th to 75th percentile, the tick marks the median, and the dots mark worst and best single races. Click any bar to inspect that Uma."
    surface
    compact
    expandable
    state={overviewChart || bonusSplitChart ? 'ready' : 'empty'}
    emptyTitle="No score breakdown recorded"
    emptyDetail="Score slices appear when captures include Team Trials scoring rows."
  >
    {#snippet actions()}
      {#if overviewChart && bonusSplitChart}
        <SegmentedControl
          compact
          label="Breakdown mode"
          options={[
            { value: 'slices', label: 'Skill rarities', short: 'Skills' },
            { value: 'bonus-split', label: 'Base vs bonuses', short: 'Bonuses' }
          ]}
          bind:value={chartMode}
        />
      {/if}
    {/snippet}

    {#if activeMode === 'slices' && overviewChart}
      <div
        class="tt-legend-grid tt-legend-slices"
        role="group"
        aria-label="Shown score slices"
      >
        {#each SCORE_SLICES as slice (slice.id)}
          <div
            class="tt-legend-item"
            style:--color-accent={slice.color}
          >
            <Checkbox
              id={`${sectionId}-slice-${slice.id}`}
              label={sliceLabels[slice.id]}
              checked={!hiddenSlices.includes(slice.id)}
              onchange={(shown) => toggleSlice(slice.id, shown)}
            />
          </div>
        {/each}
      </div>
      <div class="tt-clickable-chart">
        <LazyEChartsSurface
          option={overviewChart.option}
          height={overviewChart.height}
          label="Average Team Trials score per current team member split by source with score spread underneath"
          zoomable
          oncategoryclick={handleBarClick}
        />
      </div>
    {:else if bonusSplitChart}
      <div
        class="tt-legend-grid tt-legend-bonuses"
        role="group"
        aria-label="Shown point sources"
      >
        {#each earnedBonusSources as source (source.id)}
          <div
            class="tt-legend-item"
            style:--color-accent={source.color}
          >
            <Checkbox
              id={`${sectionId}-bonus-${source.id}`}
              label={source.label}
              checked={!hiddenBonusSources.includes(source.id)}
              onchange={(shown) => toggleBonusSource(source.id, shown)}
            />
          </div>
        {/each}
      </div>
      <div class="tt-clickable-chart">
        <LazyEChartsSurface
          option={bonusSplitChart.option}
          height={bonusSplitChart.height}
          label="Mean Team Trials points per race for each runner split by base items and bonuses"
          zoomable
          oncategoryclick={handleBarClick}
        />
      </div>
    {:else}
      <EmptyState
        compact
        icon="chart"
        title="No score breakdown recorded"
        description="Score slices appear when captures include Team Trials scoring rows."
      />
    {/if}
  </ChartFrame>
</div>
