<script lang="ts">
  import type { ActivityReport, ActivityScore, HeatmapCell } from '@/lib/activity/activity-types';
  import {
    buildCareerBuckets,
    buildDailyHighlights,
    decimalNumber,
    formatDuration,
    wholeNumber
  } from '@/lib/activity/activity';
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import LazyEChartsSurface from '@/components/charts/LazyEChartsSurface.svelte';
  import { theme } from '@/stores/theme';
  import { activityDailyChartOption } from './activity-daily-chart';

  interface Props {
    report: ActivityReport;
    score: ActivityScore;
  }

  let { report, score }: Props = $props();

  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const hours = Array.from({ length: 24 }, (_, hour) => hour);

  let dailyExpanded = $state(false);

  const careerBuckets = $derived(buildCareerBuckets(score));
  const hasBuckets = $derived(careerBuckets.some((bucket) => bucket.count || bucket.signalScore));
  const daily = $derived(report.daily ?? []);
  const dailyHighlights = $derived(buildDailyHighlights(daily));
  const dailyChartOption = $derived(activityDailyChartOption(daily, $theme === 'dark'));

  const heatmap = $derived.by(() => {
    const cells = new Map<number, HeatmapCell>();
    const hourly = hours.map(() => 0);
    let peak = 1;

    for (const cell of report.heatmap ?? []) {
      if (!cell.active_seconds && !cell.careers) continue;

      cells.set(cell.dow * 24 + cell.hour, cell);
      hourly[cell.hour] = (hourly[cell.hour] ?? 0) + cell.active_seconds;
      peak = Math.max(peak, cell.active_seconds);
    }

    return { cells, hourly, peak, hourlyPeak: Math.max(1, ...hourly) };
  });
</script>

<section class="patterns">
  <ChartFrame
    id="activity-weekly"
    title="Weekly activity heatmap"
    description={`Each cell shows active time in one UTC hour across ${score.days_observed} observed ${score.days_observed === 1 ? 'day' : 'days'}. The bars total each hour across the week. A slot counts if it has activity or a career finish.`}
    compact
    expandable={heatmap.cells.size > 0}
    state={heatmap.cells.size ? 'ready' : 'empty'}
    emptyTitle="No weekly activity"
    emptyDetail="No active time or career finishes were observed."
  >
    <table
      class="heatmap"
      aria-label="Active time and career finishes by weekday and hour in UTC"
    >
      <thead>
        <tr
          class="hour-profile"
          aria-hidden="true"
        >
          <td></td>
          {#each heatmap.hourly as total, hour}
            <td title={`${hour}:00 UTC, ${formatDuration(total)}`}>
              <span style:height={`${(total / heatmap.hourlyPeak) * 100}%`}></span>
            </td>
          {/each}
        </tr>
        <tr>
          <th scope="col">UTC</th>
          {#each hours as hour}
            <th scope="col">
              <span class:sr-only={hour % 3 !== 0}>{hour}</span>
            </th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each days as day, dow}
          <tr>
            <th scope="row">{day}</th>
            {#each hours as hour}
              {@const cell = heatmap.cells.get(dow * 24 + hour)}
              {@const duration = formatDuration(cell?.active_seconds)}
              {@const careers = cell?.careers ?? 0}
              {@const detail = `${duration}, ${careers} ${careers === 1 ? 'career' : 'careers'}`}
              <td
                title={`${day} ${hour}:00 UTC, ${detail}`}
                style:--heat={`${((cell?.active_seconds ?? 0) / heatmap.peak) * 100}%`}
              >
                <span class="sr-only">{detail}</span>
              </td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
    <div class="heat-legend">
      <span>{heatmap.cells.size} / 168 slots</span>
      Less
      {#each [0, 25, 50, 75, 100] as level}
        <i style:--heat={`${level}%`}></i>
      {/each}
      More
    </div>
  </ChartFrame>

  <ChartFrame
    id="activity-career-length"
    title="Career length buckets"
    description="Careers are grouped by estimated duration. Weight is the contribution of short high-fan careers to the short-fan score. Each column scales to its own maximum."
    compact
    expandable={hasBuckets}
    state={hasBuckets ? 'ready' : 'empty'}
    emptyTitle="No career lengths"
    emptyDetail="The available snapshots did not establish a career duration."
  >
    <table
      class="buckets"
      aria-label="Careers and short-fan weight by estimated duration"
    >
      <thead>
        <tr>
          <th scope="col">Length</th>
          <th scope="col">Careers</th>
          <th scope="col">Weight</th>
        </tr>
      </thead>
      <tbody>
        {#each careerBuckets as bucket}
          <tr class:short={bucket.isShortWindow}>
            <th
              scope="row"
              title={bucket.description}
            >
              {bucket.label}
            </th>
            <td>
              <div>
                <span><i style:width={`${bucket.countPercent}%`}></i></span>
                {wholeNumber(bucket.count)}
              </div>
            </td>
            <td>
              <div>
                <span><i style:width={`${bucket.signalPercent}%`}></i></span>
                {decimalNumber(bucket.signalScore)}
              </div>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </ChartFrame>
</section>

{#if daily.length}
  <section class="daily">
    <ChartFrame
      id="activity-daily"
      title="Daily fan gain"
      description={`Fan gain appears above zero and active time below for ${daily.length} UTC ${daily.length === 1 ? 'day' : 'days'}. Bias is the difference in percentage points between each day's share of peak fan gain and its share of peak active time.`}
      legend={[
        { label: 'Fan gain', color: 'var(--accent-warning)' },
        { label: 'Bias', color: 'var(--text-primary)' },
        { label: 'Active time', color: 'var(--accent-primary)' }
      ]}
      compact
      expandable
      bind:expanded={dailyExpanded}
    >
      <LazyEChartsSurface
        option={dailyChartOption}
        label="Daily fan gain and active time in UTC"
        height={dailyExpanded ? 400 : 220}
        zoomable={daily.length > 1}
        dismissTouchTooltip
      />
      <dl class="daily-highlights">
        {#each dailyHighlights as metric}
          <div>
            <dt>{metric.label}</dt>
            <dd>
              {metric.value}
              <small>{metric.hint}</small>
            </dd>
          </div>
        {/each}
      </dl>
    </ChartFrame>
  </section>
{/if}

<style>
  @import '../activity-metrics.css';
  @import './activity-report-patterns.css';
</style>
