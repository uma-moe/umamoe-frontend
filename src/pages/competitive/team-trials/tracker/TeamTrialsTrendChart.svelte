<script lang="ts">
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import LazyEChartsSurface from '@/components/charts/LazyEChartsSurface.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import { portrait } from '../../analysis-view';
  import {
    effectiveTeamTrialStats,
    type TeamTrialLeaderboard,
    type TeamTrialUmaEntry
  } from './team-trial-leaderboard';
  import { teamTrialTrendChart } from './team-trial-leaderboard-charts';

  let {
    leaderboard,
    dark = false,
    compact = false,
    oninspectuma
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

  const performers = $derived.by(() => {
    const pool = leaderboard.umas.filter((u) => u.inCurrentTeam);
    const source = pool.length >= 2 ? pool : leaderboard.umas;
    const ranked = [...source].sort(
      (a, b) =>
        effectiveTeamTrialStats(b).stats.avgScore - effectiveTeamTrialStats(a).stats.avgScore
    );
    const top = ranked.slice(0, 2);
    const topKeys = new Set(top.map((u) => u.key));
    const bottom = ranked
      .slice()
      .reverse()
      .filter((u) => !topKeys.has(u.key))
      .slice(0, 2);
    return { top, bottom };
  });

  function formatScore(uma: TeamTrialUmaEntry): string {
    return Math.round(effectiveTeamTrialStats(uma).stats.avgScore).toLocaleString('en-US');
  }

  function slotText(uma: TeamTrialUmaEntry): string {
    if (uma.currentTeamDistanceCategory) return uma.currentTeamDistanceCategory;
    const firstDist = Object.keys(uma.distanceStats)[0];
    return firstDist ?? '-';
  }
</script>

<div class="tt-trend-panel">
  <ChartFrame
    id={`${sectionId}-trend`}
    title="Daily score trend"
    description="Average team score per 5-race Team Trials match grouped by UTC day. Blue dots use verified capture timestamps from TT-YYYYMMDD_HHMMSS_mmm filenames. Amber dots include replays whose date fell back to the file save time."
    surface
    compact
    expandable
    state={trendChart ? 'ready' : 'empty'}
    emptyTitle="Need 2 or more days"
    emptyDetail="Capture at least 2 UTC days of Team Trials runs to plot the daily score trend."
  >
    {#if trendChart}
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
    {/if}
  </ChartFrame>

  {#if performers.top.length || performers.bottom.length}
    <div
      class="tt-performers"
      aria-label="Top and bottom performers"
    >
      {#if performers.top.length}
        <div class="tt-performer-group">
          <span class="tt-performer-heading">Top performers</span>
          <div class="tt-performer-list">
            {#each performers.top as uma (uma.key)}
              <button
                type="button"
                class="tt-jumper"
                onclick={() => oninspectuma?.(uma.key)}
              >
                {#if uma.cardId !== undefined}
                  <Artwork
                    src={portrait(uma.cardId)}
                    alt=""
                    size="xs"
                  />
                {/if}
                <span class="tt-jumper-name">{uma.name}</span>
                <span class="tt-jumper-slot">{slotText(uma)}</span>
                <span class="tt-jumper-score">{formatScore(uma)}</span>
              </button>
            {/each}
          </div>
        </div>
      {/if}

      {#if performers.bottom.length}
        <div class="tt-performer-group">
          <span class="tt-performer-heading">Lowest avg score</span>
          <div class="tt-performer-list">
            {#each performers.bottom as uma (uma.key)}
              <button
                type="button"
                class="tt-jumper"
                onclick={() => oninspectuma?.(uma.key)}
              >
                {#if uma.cardId !== undefined}
                  <Artwork
                    src={portrait(uma.cardId)}
                    alt=""
                    size="xs"
                  />
                {/if}
                <span class="tt-jumper-name">{uma.name}</span>
                <span class="tt-jumper-slot">{slotText(uma)}</span>
                <span class="tt-jumper-score">{formatScore(uma)}</span>
              </button>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  {/if}
</div>
