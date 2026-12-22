<script lang="ts">
  import { ranks, type Measure } from './benchmarks';
  import { number, signed, cutoffPosition, type Distribution } from './analytics/cohorts';
  import { getParseTier } from '../training-analysis';

  interface Props {
    main: Distribution;
    measure: Measure;
    comparison?: Distribution | null;
    runValue: number | null;
  }

  let { main, comparison, measure, runValue }: Props = $props();
  let hovered = $state<number | null>(null);
  const position = $derived(runValue === null ? null : cutoffPosition(main, runValue));
  const active = $derived(hovered ?? position?.next?.rank ?? (position ? 99 : 50));
  const axis = $derived.by(() => {
    const samples = [...main.scores, ...(comparison?.scores ?? [])];
    if (runValue !== null) samples.push(runValue);

    const low = Math.min(...samples);
    const high = Math.max(...samples);
    const raw = Math.max(1, (high - low) / 4);
    const base = 10 ** Math.floor(Math.log10(raw));
    const step = Math.ceil(raw / base) * base;
    const floor = Math.max(0, Math.floor((low - step * 0.1) / step) * step);
    const top = Math.ceil((high + step * 0.1) / step) * step;
    const ticks = Array.from(
      { length: Math.round((top - floor) / step) + 1 },
      (_, i) => floor + step * i
    );

    return { floor, range: top - floor, ticks };
  });

  function x(index: number) {
    return (100 * ((ranks[index] ?? 10) - 10)) / 89;
  }

  function y(value: number) {
    return 100 - (100 * (value - axis.floor)) / axis.range;
  }

  function line(row: Distribution) {
    return row.scores.map((value, i) => x(i) + ',' + y(value)).join(' ');
  }

  function inspect(event: PointerEvent & { currentTarget: HTMLElement }) {
    const rect = event.currentTarget.getBoundingClientRect();
    const relative = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const percentile = 10 + relative * 89;
    hovered = ranks.reduce((best, rank) =>
      Math.abs(percentile - rank) < Math.abs(percentile - best) ? rank : best
    );
  }
</script>

<div class="comparison">
  <div
    class="chart"
    aria-hidden="true"
  >
    <div
      class="plot"
      role="presentation"
      onpointermove={inspect}
      onpointerleave={() => (hovered = null)}
    >
      {#each axis.ticks as tick}
        <div
          class="guide"
          style:top={y(tick) + '%'}
        >
          {#if runValue === null || Math.abs(y(tick) - y(runValue)) > 8}
            <span>{number(tick)}</span>
          {/if}
        </div>
      {/each}
      {#each ranks as rank, i}
        <div
          class="column"
          class:active={rank === active}
          style:left={x(i) + '%'}
        >
          <span>P{rank}</span>
        </div>
      {/each}
      {#if runValue !== null}
        <div
          class="reference"
          style:top={y(runValue) + '%'}
        >
          <span>{number(runValue)}</span>
        </div>
      {/if}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
      >
        {#if comparison}
          <polyline
            points={line(comparison)}
            class="secondary"
          />
        {/if}
        <polyline points={line(main)} />
      </svg>
      {#each main.scores as score, i}
        {@const other = comparison?.scores[i]}
        {#if other !== undefined}
          <i
            class="marker alternate"
            class:active={active === ranks[i]}
            style:left={x(i) + '%'}
            style:top={y(other) + '%'}
          ></i>
        {/if}
        <i
          class="marker"
          class:active={active === ranks[i]}
          style:left={x(i) + '%'}
          style:top={y(score) + '%'}
        ></i>
      {/each}
    </div>
  </div>
  <table>
    <caption class="sr-only">
      Community {measure} cutoffs for {main.group.label}{comparison
        ? ' compared with ' + comparison.group.label
        : ''}
    </caption>
    <thead class="table-heading">
      <tr>
        <th>
          <span>Percentile</span>
          <abbr title="Percentile">Pct.</abbr>
        </th>
        <th
          class="first"
          title={main.group.label}
        >
          <span>{main.group.name}</span>
          <small>{main.group.card === null ? 'Scenario' : 'Outfit'}</small>
        </th>
        {#if comparison}
          <th
            class="second"
            title={comparison.group.label}
          >
            <span>{comparison.group.name}</span>
            <small>
              {comparison.group.card === null && main.group.card !== null ? 'Scenario' : 'Compare'}
            </small>
          </th>
        {/if}
        {#if runValue !== null}
          <th title="Run value minus the first group's cutoff">Run gap</th>
        {:else if comparison}
          <th title="First group minus second group">Gap</th>
        {/if}
      </tr>
    </thead>
    <tbody onpointerleave={() => (hovered = null)}>
      {#each ranks as rank, i}
        {@const score = main.scores[i] ?? 0}
        {@const other = comparison?.scores[i]}
        {@const delta = runValue === null ? score - (other ?? 0) : runValue - score}
        <tr
          class:active={active === rank}
          onpointerenter={() => (hovered = rank)}
        >
          <th scope="row">
            <strong style:color={getParseTier(rank).color}>P{rank}</strong>
            <span>{rank === 50 ? 'Median' : 'Top ' + (100 - rank) + '%'}</span>
          </th>
          <td class="first">{number(score)}</td>
          {#if other !== undefined}
            <td class="second">{number(other)}</td>
          {/if}
          {#if runValue !== null || comparison}
            <td
              class:positive={delta > 0}
              class:negative={delta < 0}
            >
              {signed(delta)}
            </td>
          {/if}
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  @import './distribution-comparison.css';
  @import '@/components/data/table-heading.css';
</style>
