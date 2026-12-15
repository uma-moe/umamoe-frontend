<script lang="ts">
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
  let bars = $state(false);
  const matched = $derived(period === 'banner');
  const community = $derived(selectMonth !== undefined);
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
    {#if !matched}<IconButton
        icon="chart"
        label="Volume bars"
        title={bars ? 'Show line plot' : 'Show bars'}
        selected={bars}
        onclick={() => (bars = !bars)}
      />{/if}
  {/snippet}
  <div class="summary">
    <span>
      <b>{total.pulls.toLocaleString()}</b>
      pulls
    </span>
    <span>
      <b>{total.carats.toLocaleString()}</b>
      {matched ? 'carats at full price' : 'est. carats'}
    </span>
    {#if total.free}<span>{total.free.toLocaleString()} free</span>{/if}
  </div>
  {#if buckets.length}
    <LazyEChartsSurface
      {option}
      height={expanded ? 380 : 154}
      label={(bars || matched ? 'Bar chart' : 'Line plot') +
        ' of ' +
        (unit === 'carats' ? 'estimated carats' : 'pull volume') +
        ' by ' +
        period}
      dismissTouchTooltip
      onaxisclick={selectMonth ? selectBucket : undefined}
    />
  {:else}
    <p>Pull dates unavailable</p>
  {/if}
</ChartFrame>

<style>
  @import './chart-summary.css';
</style>
