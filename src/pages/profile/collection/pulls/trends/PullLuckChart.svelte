<script lang="ts">
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import LazyEChartsSurface from '@/components/charts/LazyEChartsSurface.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import { theme } from '@/stores/theme';
  import type { PullCatalog } from '../pull-data';
  import type { Pull, Samples } from '../pull-history';
  import { chanceLabel, pullDistribution, pullOutcomes, pullTrend } from './pull-luck';
  import { distributionOption, luckOption } from './pull-charts';

  let { pulls, samples, catalog }: { pulls: Pull[]; samples: Samples; catalog: PullCatalog } =
    $props();
  const id = $props.id();
  let expanded = $state(false);
  let mode = $state('total');
  let timeline = $state(false);
  const recent = $derived(mode === 'recent');
  const outcomes = $derived(pullOutcomes(pulls, samples, catalog.banners));
  const distribution = $derived(pullDistribution(outcomes, recent));
  const trend = $derived(pullTrend(outcomes, recent));
  const last = $derived(trend.points.at(-1));
  const description = $derived.by(() => {
    if (timeline)
      return '3★ trainees and SSR supports, oldest first. Rolling shows each 50-pull window. The dashed line stops when a pull has no reference rate.';
    if (!distribution)
      return 'A curve needs known rarity and a community or standard banner rate. Use the timeline to see recorded hits.';
    const { base, community, count } = distribution;
    return (
      'The curve estimates the chance of each number of 3★ or SSR hits in ' +
      count.toLocaleString() +
      ' pulls. The gold marker is your result. The dashed line is the average. Below average, the percentage shows the chance of this many hits or fewer. Otherwise it counts this many or more. ' +
      community.toLocaleString() +
      ' pulls use community rates and ' +
      base.toLocaleString() +
      ' use standard odds. The model assumes independent pulls and cannot account for individual guarantees.'
    );
  });
</script>

<ChartFrame
  {id}
  title="Luck"
  {description}
  expandable
  bind:expanded
  compact
>
  {#snippet actions()}
    {#if outcomes.length > 50}
      <SegmentedControl
        compact
        label="Luck window"
        options={[
          { value: 'total', label: 'Total' },
          { value: 'recent', label: timeline ? 'Rolling 50' : 'Last 50' }
        ]}
        bind:value={mode}
      />
    {/if}
    <IconButton
      icon="trending-up"
      label="Luck timeline"
      title={timeline ? 'Show probability curve' : 'Show luck timeline'}
      selected={timeline}
      onclick={() => (timeline = !timeline)}
    />
  {/snippet}
  {#if timeline && last}
    <div class="summary">
      <span class="observed">
        <b>{last.hits.toLocaleString()}</b>
        3★ / SSR
      </span>
      {#if last.expected !== null}<span class="expected">
          <b>{last.expected.toFixed(1)}</b>
          expected
        </span>{/if}
      <span>{((100 * last.hits) / last.count).toFixed(1)}% hit rate</span>
    </div>
    <LazyEChartsSurface
      option={luckOption(trend, $theme === 'dark')}
      height={expanded ? 380 : 154}
      label="3★ and SSR hits by pull number"
      dismissTouchTooltip
    />
  {:else if distribution}
    {@const result = distribution.actual}
    <div class="summary">
      <span class="observed">
        <b>{result.hits.toLocaleString()}</b>
        3★ / SSR
      </span>
      <span class="expected">
        <b>{distribution.expected.toFixed(1)}</b>
        expected
      </span>
      <span>
        <b>{chanceLabel(distribution.chance)}</b>
        for {distribution.below ? '≤' + result.hits : result.hits + '+'}
      </span>
    </div>
    <LazyEChartsSurface
      option={distributionOption(distribution, $theme === 'dark')}
      height={expanded ? 380 : 154}
      label={'Probability of 3★ or SSR hits in ' +
        distribution.count +
        ' pulls. You got ' +
        result.hits +
        (distribution.below
          ? '. Chance of at most this many is '
          : '. Chance of at least this many is ') +
        chanceLabel(distribution.chance) +
        '.'}
      dismissTouchTooltip
    />
    {#if distribution.excluded}
      <p>
        Based on {distribution.count.toLocaleString()} pulls with known odds. {distribution.excluded.toLocaleString()}
        excluded.
      </p>
    {/if}
  {:else if last}
    <p>
      {last.hits} hits in {last.count.toLocaleString()} pulls. Odds unavailable for this selection.
    </p>
    <p>Open the timeline to see your results in pull order.</p>
  {:else}
    <p>No pulls with known rarity.</p>
  {/if}
</ChartFrame>

<style>
  @import './chart-summary.css';
  .observed::before,
  .expected::before {
    content: '';
    display: inline-block;
    vertical-align: middle;
    width: 12px;
    margin-right: var(--space-1);
    border-top: 2px solid var(--color-warning);
  }
  .expected::before {
    border-top: 2px dashed var(--color-text-muted);
  }
</style>
