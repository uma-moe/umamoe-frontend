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
    breakdown: (Volume & { label: string })[];
    period: 'day' | 'month';
    undated?: number;
  }

  let { buckets, total, breakdown, period, undated = 0 }: Props = $props();
  let unit = $state<Unit>('pulls');
  const id = $props.id();
  let expanded = $state(false);
  const height = $derived(
    expanded ? Math.max(180, Math.floor((innerHeight.current ?? 800) * 0.94) - 224) : 230
  );
  let bars = $state(false);
  const perPeriod = $derived(bars || buckets.length === 1);
  const option = $derived(volumeOption({ buckets, unit, dark: $theme === 'dark', bars }));
  const peak = $derived.by(() => {
    if (buckets.length < 2) return null;
    const highest = buckets.reduce((best, row) => (row[unit] > best[unit] ? row : best));
    if (highest[unit] === 0) return null;

    return highest;
  });
  const details = $derived(
    'The blue line tracks the running total on the left axis. Purple bars show each period on the right. In bars only mode, use the left axis. Each pull counts as ' +
      standardPrice +
      ' carats unless recorded as free. Tickets, discounts and missing free flags can inflate the estimate. Purchases are not recorded. Dates use UTC. Days or months without synced pulls count as zero.' +
      (undated ? ' ' + undated + ' undated pulls count toward the totals only.' : '')
  );
</script>

{#snippet amounts(row: Volume)}
  <td>{row.free.toLocaleString()}</td>
  <td class:active={unit === 'pulls'}>{row.pulls.toLocaleString()}</td>
  <td class:active={unit === 'carats'}>{row.carats.toLocaleString()}</td>
{/snippet}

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
    {#if buckets.length > 1}<IconButton
        variant="toolbar"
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
    />
    <div class="legend">
      {#if !perPeriod}<span class="line">Running total</span>{/if}
      {#if peak}
        <span class="peak">
          Peak <b>{peak.label}</b>
          <span>{peak[unit].toLocaleString()} {unit === 'pulls' ? 'pulls' : 'est. carats'}</span>
        </span>
      {:else}
        <span>{buckets[0]?.label}</span>
      {/if}
      <span class="bar">Per {period}</span>
    </div>
  {:else}
    <p class="empty">Pull dates unavailable</p>
  {/if}
  <table
    class="summary"
    aria-label="Volume by scout type"
  >
    <thead>
      <tr class="table-heading">
        <th scope="col">{breakdown.length === 1 ? 'Volume' : 'Scout'}</th>
        <th scope="col">Free</th>
        <th
          scope="col"
          class:active={unit === 'pulls'}
        >
          Pulls
        </th>
        <th
          scope="col"
          class:active={unit === 'carats'}
        >
          Est. carats
        </th>
      </tr>
    </thead>
    <tbody>
      {#if breakdown.length > 1}
        {#each breakdown as row (row.label)}
          <tr>
            <th scope="row">{row.label}</th>
            {@render amounts(row)}
          </tr>
        {/each}
      {:else if peak}
        <tr>
          <th scope="row">Peak {period}</th>
          {@render amounts(peak)}
        </tr>
      {/if}
    </tbody>
    <tfoot>
      <tr>
        <th scope="row">Total</th>
        {@render amounts(total)}
      </tr>
    </tfoot>
  </table>
  {#if undated > 0 && buckets.length}
    <p>
      {undated.toLocaleString()} undated {undated === 1 ? 'pull' : 'pulls'} included in the totals only.
    </p>
  {/if}
</ChartFrame>

<style>
  @import './chart-summary.css';
  @import '@/components/data/table-heading.css';
</style>
