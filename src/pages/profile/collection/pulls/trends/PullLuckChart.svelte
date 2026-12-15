<script lang="ts">
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import LazyEChartsSurface from '@/components/charts/LazyEChartsSurface.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { theme } from '@/stores/theme';
  import type { PullCatalog } from '../pull-data';
  import type { Pull, Samples } from '../pull-history';
  import { pullTrend } from './pull-stats';
  import { luckOption } from './pull-charts';

  let { pulls, samples, catalog }: { pulls: Pull[]; samples: Samples; catalog: PullCatalog } =
    $props();
  const id = $props.id();
  let expanded = $state(false);
  let mode = $state('total');
  const trend = $derived(pullTrend(pulls, samples, catalog.banners, mode === 'rolling'));
  const last = $derived(trend.points.at(-1));
  const option = $derived(luckOption(trend, $theme === 'dark'));
  const description = $derived(
    '3★ trainees and SSR supports in pull order, oldest first. Rolling shows each 50-pull window. Unknown rarities are excluded. ' +
      trend.community.toLocaleString() +
      ' pulls use community rates and ' +
      trend.base.toLocaleString() +
      ' use standard banner odds. The expected line stops where odds are unknown.'
  );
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
    {#if trend.known > 50}
      <SegmentedControl
        compact
        label="Luck window"
        options={[
          { value: 'total', label: 'Total' },
          { value: 'rolling', label: 'Rolling 50' }
        ]}
        bind:value={mode}
      />
    {/if}
  {/snippet}
  {#if last}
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
      {option}
      height={expanded ? 380 : 154}
      label="3★ and SSR hits by pull number"
      dismissTouchTooltip
    />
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
    width: 14px;
    margin-right: var(--space-1);
    border-top: 2px solid var(--color-warning);
  }
  .expected::before {
    border-top: 2px dashed var(--color-text-muted);
  }
</style>
