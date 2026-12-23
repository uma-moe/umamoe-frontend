<script lang="ts">
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { careerPath, type CollectionViewer } from './collection-access';
  import type { compareSparkRolls } from '@/pages/training/report/sparks';
  import { recordDate } from '../records/records-data';
  let {
    rows,
    account,
    viewer
  }: { viewer: CollectionViewer; rows: ReturnType<typeof compareSparkRolls>; account: string } =
    $props();
  let preference = $state('total');
  let active = $state<string>();
  const options = $derived([
    { label: 'Total stars', value: 'total', disabled: !rows.some((row) => row.total != null) },
    { label: 'Whites', value: 'count', disabled: !rows.some((row) => row.whiteCount != null) },
    {
      label: 'Quality',
      value: 'quality',
      disabled: !rows.some((row) => row.whiteCount && row.whiteStars != null)
    }
  ]);
  const metric = $derived(
    options.find((o) => o.value === preference && !o.disabled)?.value ??
      options.find((o) => !o.disabled)?.value
  );
  const series = $derived(
    rows.map((row) => {
      const { run, total, whiteStars, whiteCount } = row;
      let value = total;
      if (metric === 'count') value = whiteCount;
      if (metric === 'quality')
        value = whiteCount && whiteStars != null ? whiteStars / whiteCount : null;
      const detail = [
        total != null ? total + '★ total' : null,
        whiteCount != null ? whiteCount + ' whites' : null,
        whiteCount && whiteStars != null ? (whiteStars / whiteCount).toFixed(2) + '★ avg' : null
      ]
        .filter(Boolean)
        .join(' / ');
      const date = recordDate(run.completed_at ?? run.created_at, 'short');
      return { id: run.run_id, value, date, label: date + ' / ' + (detail || 'Incomplete roll') };
    })
  );
  const selected = $derived(series.find((p) => p.id === active));
  const numbers = $derived(series.flatMap((p) => p.value ?? []));
  const step = $derived(metric === 'quality' ? 0.25 : 1);
  const low = $derived(
    numbers.length ? Math.max(0, Math.floor(Math.min(...numbers) / step) * step - step) : 0
  );
  const high = $derived(numbers.length ? Math.ceil(Math.max(...numbers) / step) * step + step : 1);
  const mean = $derived(numbers.length ? numbers.reduce((s, n) => s + n, 0) / numbers.length : 0);
  const path = $derived.by(() => {
    let line = '';
    let start = true;
    for (const [i, p] of series.entries()) {
      if (p.value == null) {
        start = true;
        continue;
      }
      line += (start ? 'M' : 'L') + ((i + 0.5) * 1000) / series.length + ' ' + y(p.value);
      start = false;
    }
    return line;
  });
  function y(n: number) {
    return ((high - n) * 100) / (high - low);
  }
</script>

<div class="trend">
  <div class="control">
    <SegmentedControl
      compact
      label="Spark trend"
      {options}
      value={metric}
      onchange={(value) => (preference = value)}
    />
    {#if numbers.length}<span>
        Avg. <b>{mean.toFixed(metric === 'quality' ? 2 : 1)}</b>
      </span>{/if}
  </div>
  {#if numbers.length}
    <div class="plot">
      <div class="scale">
        <span>{high}</span>
        <span>{low}</span>
      </div>
      <div class="points">
        <svg
          viewBox="0 0 1000 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <line
            x1="0"
            x2="1000"
            y1={y(mean)}
            y2={y(mean)}
            stroke="currentColor"
            stroke-dasharray="3 4"
            vector-effect="non-scaling-stroke"
            opacity=".55"
          />
          <path
            d={path}
            fill="none"
            stroke="var(--color-accent)"
            stroke-width="1.75"
            vector-effect="non-scaling-stroke"
          />
        </svg>
        {#each series as p}
          <a
            href={careerPath(viewer, account, p.id) + '#build'}
            aria-label={p.label}
            onmouseenter={() => (active = p.id)}
            onmouseleave={() => (active = undefined)}
            onfocus={() => (active = p.id)}
            onblur={() => (active = undefined)}
          >
            {#if p.value != null}<i style:top={y(p.value) + '%'}></i>{:else}-{/if}
          </a>
        {/each}
      </div>
    </div>
    <div class="reading">
      {#if selected}<b>{selected.label}</b>{:else}<span>{series[0]?.date}</span>
        <span>{metric === 'quality' ? 'Stars per white' : 'Oldest first'}</span>
        <span>{series.at(-1)?.date}</span>{/if}
    </div>
  {:else}
    <span>No spark counts recorded for these runs.</span>
  {/if}
</div>

<style>
  @import './spark-trend.css';
</style>
