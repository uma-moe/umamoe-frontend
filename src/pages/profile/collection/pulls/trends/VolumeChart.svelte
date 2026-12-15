<script lang="ts">
  import { innerHeight } from 'svelte/reactivity/window';
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import LazyEChartsSurface from '@/components/charts/LazyEChartsSurface.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { theme } from '@/stores/theme';
  import { standardPrice, type Bucket, type Volume, type Unit } from './pull-stats';
  import { volumeOption } from './pull-charts';

  interface Props {
    buckets: Bucket[];
    total: Volume;
    period: 'day' | 'month' | 'banner';
    undated?: number;
    unit?: Unit;
    selectMonth?: (key: string) => void;
  }
  let {
    buckets,
    total,
    period,
    undated = 0,
    unit = $bindable('pulls'),
    selectMonth
  }: Props = $props();
  const id = $props.id();
  let expanded = $state(false);
  const height = $derived(
    expanded ? Math.max(180, Math.floor((innerHeight.current ?? 800) * 0.94) - 224) : 230
  );
  let bars = $state(false);
  const matched = $derived(period === 'banner');
  const community = $derived(selectMonth !== undefined);
  const perPeriod = $derived(bars || matched || buckets.length === 1);
  const option = $derived(
    volumeOption({ buckets, unit, dark: $theme === 'dark', matched, community, bars })
  );
  const details = $derived(
    matched
      ? 'All pulls at full price, including tickets and free pulls. This comparison covers only banners you pulled on.'
      : 'Each pull counts as ' +
          standardPrice +
          ' carats unless recorded as free. Tickets, discounts and missing free flags can inflate the estimate. Purchases are not recorded. Dates use UTC. ' +
          (community
            ? 'Gaps indicate months without published data.'
            : 'Days or months without synced pulls count as zero.') +
          (undated ? ' ' + undated + ' undated pulls count toward the totals only.' : '')
  );

  function selectBucket(index: number) {
    const bucket = buckets[Math.round(index)];
    if (bucket?.pulls) selectMonth?.(bucket.key);
  }
</script>

<ChartFrame
  {id}
  title="Volume"
  compact
  description={details}
  expandable
  bind:expanded
>
  {#snippet actions()}
    <SegmentedControl
      label="Volume unit"
      compact
      options={[
        { value: 'pulls', label: 'Pulls' },
        { value: 'carats', label: 'Carats' }
      ]}
      value={unit}
      onchange={(value) => (unit = value === 'carats' ? 'carats' : 'pulls')}
    />
    {#if !matched && buckets.length > 1}<IconButton
        icon="chart"
        label="Volume bars"
        title={bars ? 'Show running total' : 'Show volume per ' + period}
        selected={bars}
        onclick={() => (bars = !bars)}
      />{/if}
  {/snippet}
  {#if buckets.length}
    <LazyEChartsSurface
      {option}
      {height}
      label={(perPeriod ? 'Bar chart' : 'Running total and breakdown') +
        ' of ' +
        (unit === 'carats' ? 'estimated carats' : 'pulls') +
        ' by ' +
        period}
      dismissTouchTooltip
      onaxisclick={selectMonth ? selectBucket : undefined}
    />
    {#if !matched}
      <div
        class="legend"
        class:carats={unit === 'carats'}
      >
        {#if !perPeriod}<span class="line">Running total</span>{/if}
        <span class="bar">Per {period}</span>
        <span>
          {buckets[0]?.label}{#if buckets.length > 1}
            - {buckets.at(-1)?.label}{/if}
        </span>
      </div>
    {/if}
  {:else}
    <p>Pull dates unavailable</p>
  {/if}
  <div class="summary">
    <span class:active={unit === 'pulls'}>
      <b>{total.pulls.toLocaleString()}</b>
      Pulls
    </span>
    <span class:carats={unit === 'carats'}>
      <b>{total.carats.toLocaleString()}</b>
      {matched ? 'Full-price carats' : 'Est. carats'}
    </span>
    {#if !matched}<span>
        <b>{total.free.toLocaleString()}</b>
        Free
      </span>{/if}
  </div>
</ChartFrame>

<style>
  @import './chart-summary.css';
</style>
