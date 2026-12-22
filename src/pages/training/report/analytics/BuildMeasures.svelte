<script lang="ts">
  import Icon from '@/components/Icon.svelte';
  import { SKILL_POINTS_ICON, statIcon } from '@/lib/game-assets/art-links';
  import { difference, signed } from '../../logs/compare';
  import { buildMetrics, ranks, type BuildMetric } from '../benchmarks';
  import { buildValue, type FinalBuild } from './recent-runs';
  import { buildBand, cutoffPosition, distribution, number, type Cohort } from './cohorts';

  interface Props {
    main: Cohort;
    comparison?: Cohort;
    run: FinalBuild | null;
    sp: number | null;
    loading: boolean;
    metric: BuildMetric;
    selectMetric: (measure: BuildMetric) => void;
  }

  let { main, comparison, run, sp, loading, metric, selectMetric }: Props = $props();

  const id = $props.id();
  const primary = $derived(distribution(main, metric));
  const value = $derived(run ? buildValue(run, metric, sp) : null);
  const position = $derived(value !== null && primary ? cutoffPosition(primary, value) : null);
  const tiedRanks = $derived(ranks.filter((_, index) => primary?.scores[index] === value));

  function display(value: number | undefined | null) {
    return value == null ? '-' : number(value);
  }

  function measureValues(name: BuildMetric) {
    const median = main.builds[name]?.[2] ?? null;
    const other = comparison?.builds[name]?.[2] ?? null;
    const current = run ? buildValue(run, name, sp) : median;
    const gap = difference(current, run ? median : other);
    const waiting = loading && name === 'Effective SP';
    const result = waiting ? '...' : display(current);

    const description = [main.label + ' median ' + display(median)];
    if (run) description.unshift('This run ' + result);
    if (comparison) description.push(comparison.label + ' median ' + display(other));
    if (gap !== null) description.push('Difference ' + signed(gap));

    const scores = main.builds[name];
    const band =
      run && !waiting && current !== null && scores ? buildBand({ scores }, current) : null;
    if (band) description.push('Run percentile ' + band);

    return { result, gap, band, description: description.join('. ') };
  }
</script>

<div
  class="measures"
  role="group"
  aria-label="Select a final build distribution"
>
  {#each buildMetrics as name, index (name)}
    {@const descriptionId = id + '-build-' + index}
    {@const data = measureValues(name)}
    {@const summary = name === 'Total stats' || name === 'Effective SP'}
    <button
      type="button"
      class:summary
      aria-label={name}
      aria-describedby={descriptionId}
      title={name + '. ' + data.description}
      aria-pressed={metric === name}
      onclick={() => selectMetric(name)}
    >
      <span class="label">
        {#if name === 'Total stats'}
          <Icon
            name="chart"
            size={17}
          />
        {:else}
          <img
            src={name === 'Effective SP' ? SKILL_POINTS_ICON : statIcon(name)}
            alt=""
            width="18"
            height="18"
          />
        {/if}
        <span>{name}</span>
      </span>
      <span class="value">
        <strong>{data.result}</strong>
        {#if data.gap !== null}
          <span
            class="gap"
            class:positive={data.gap > 0}
            class:negative={data.gap < 0}
          >
            {signed(data.gap)}
          </span>
        {/if}
      </span>
      {#if run}<span class="band">{data.band ?? '-'}</span>{/if}
    </button>
    <span
      hidden
      id={descriptionId}
    >
      {data.description}
    </span>
  {/each}
</div>

{#if primary}
  <div
    class="reading"
    aria-live="polite"
  >
    <strong>{metric}</strong>
    {#if position}
      {#if tiedRanks.length > 1}
        <b>Matches P{tiedRanks[0]} through P{tiedRanks.at(-1)}</b>
      {:else}
        <b>{position.band}</b>
      {/if}
      {#if position.next}
        <span class="next">{number(position.next.gap)} to P{position.next.rank}</span>
      {/if}
    {/if}
    <span class="middle">
      Middle 50% <strong>{display(primary.scores[1])} to {display(primary.scores[3])}</strong>
    </span>
  </div>
{/if}

<style>
  @import './build-measures.css';
</style>
