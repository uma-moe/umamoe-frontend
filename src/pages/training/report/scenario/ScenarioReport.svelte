<script lang="ts">
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { signed, statNames } from '../../logs/compare';
  import type { CareerStep } from '../turns';
  import Grandmasters from './Grandmasters.svelte';

  let {
    steps,
    scenarioId,
    inspect
  }: { steps: CareerStep[]; scenarioId: number; inspect: (turn: number) => void } = $props();

  const snapshots = $derived(
    steps.flatMap((step) => {
      const data = step.row.scenario;
      if (!data) return [];

      const offers = [...data.facilities].map(([i, n]) => ({
        name: statNames[i],
        detail: n,
        taken: step.chosen?.facility === i
      }));
      return [{ step, offers, values: data.values }];
    })
  );
  const metrics = $derived([...new Set(snapshots.flatMap((s) => Object.keys(s.values)))]);
  const hasOffers = $derived(snapshots.some((s) => s.offers.length));
</script>

{#if scenarioId === 5}
  <Grandmasters
    {steps}
    {inspect}
  />
{:else}
  <div class="mechanics">
    <header><h3>{scenarioLabel(scenarioId)} / {snapshots.length} recorded turns</h3></header>
    {#if hasOffers}
      <p>
        Selected {snapshots.filter((s) => s.offers.some((o) => o.taken)).length} of {snapshots.filter(
          (s) => s.offers.length
        ).length} turns with scenario training. A check marks the chosen facility.
      </p>
    {/if}
    {#if metrics.length}
      <div class="metrics">
        {#each metrics as name}
          {@const facts = snapshots.flatMap((s) => s.values[name] ?? [])}
          <div>
            {name}
            <strong>{facts[0]} → {facts.at(-1)}</strong>
            <small>Peak {Math.max(...facts)}</small>
          </div>
        {/each}
      </div>
      <p>
        First and last recorded values. Each turn shows the value before the action and the change
        by the next snapshot.
      </p>
    {/if}
    {#each snapshots as s}
      <button onclick={() => inspect(s.step.row.turn)}>
        <strong>T{s.step.row.turn}</strong>
        <span>{s.step.action}{s.step.row.inferred ? ' (est.)' : ''}</span>
        <span class="values">
          {#each Object.entries(s.values) as [key, value]}
            {@const next = s.step.next?.scenario?.values[key]}
            <span>
              {key}
              <b>{value}</b>
              {#if next != null && next !== value}
                ({signed(Math.round((next - value) * 10) / 10)}){/if}
            </span>
          {/each}
          {#each s.offers as o}
            <span class:taken={o.taken}>{o.taken ? '✓ ' : ''}{o.name} / {o.detail}</span>
          {/each}
        </span>
      </button>
    {/each}
  </div>
{/if}

<style>
  .mechanics {
    font-size: var(--font-sm);
    container-type: inline-size;
    font-variant-numeric: tabular-nums;
  }
  h3 {
    margin: 0 0 12px;
    font-size: var(--font-base);
  }
  .metrics {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(95px, 1fr));
    gap: 10px;
  }
  .metrics strong {
    display: block;
    color: var(--color-text);
    font-size: var(--font-base);
  }
  .metrics,
  p {
    color: var(--color-text-muted);
  }
  button {
    cursor: pointer;
    display: grid;
    grid-template-columns: 32px 1fr 5fr;
    gap: 8px;
    align-items: center;
    width: 100%;
    padding: 8px 4px;
    background: none;
    border: 0;
    border-top: 1px solid var(--border-subtle);
    font: inherit;
    text-align: left;
    color: inherit;
  }
  button:hover {
    background: var(--surface-2);
  }
  .values {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    font-size: var(--font-xs);
  }
  .taken,
  button strong {
    color: var(--color-accent);
  }
  @container (max-width:500px) {
    button {
      grid-template-columns: 32px 1fr;
    }
    .values {
      grid-column: span 2;
    }
  }
</style>
