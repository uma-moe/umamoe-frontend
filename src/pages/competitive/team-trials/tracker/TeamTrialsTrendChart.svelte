<script lang="ts">
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import LazyEChartsSurface from '@/components/charts/LazyEChartsSurface.svelte';
  import type { TeamTrialLeaderboard } from './team-trial-leaderboard';
  import { teamTrialTrendChart } from './team-trial-leaderboard-charts';

  let {
    leaderboard,
    dark = false,
    compact = false,
    oninspectuma: _oninspectuma
  }: {
    leaderboard: TeamTrialLeaderboard;
    dark?: boolean;
    compact?: boolean;
    oninspectuma?: (umaKey: string) => void;
  } = $props();

  const sectionId = $props.id();

  const trendChart = $derived.by(() => {
    if (leaderboard.dailyTrend.length < 2) return undefined;
    return teamTrialTrendChart({
      days: leaderboard.dailyTrend,
      dark,
      compact
    });
  });

  const hasAssumedDates = $derived(leaderboard.dailyTrend.some((day) => day.hasAssumed));
</script>

{#if trendChart}
  <div class="tt-trend-panel">
    <ChartFrame
      id={`${sectionId}-trend`}
      title="Daily score trend"
      description="Average team score per 5-race Team Trials match grouped by UTC day. Blue dots use verified capture timestamps from TT-YYYYMMDD_HHMMSS_mmm filenames. Amber dots include replays whose date fell back to the file save time."
      plain
      surface
      expandable
      state="ready"
    >
      <div class="tt-trend-key">
        <span class="tt-key-item">
          <i class="tt-key-dot is-verified"></i>
          Capture timestamp
        </span>
        {#if hasAssumedDates}
          <span class="tt-key-item">
            <i class="tt-key-dot is-assumed"></i>
            Assumed from file time
          </span>
        {/if}
      </div>
      <LazyEChartsSurface
        option={trendChart.option}
        height={trendChart.height}
        label="Average Team Trials team score per match by UTC day"
      />
    </ChartFrame>
  </div>
{/if}
