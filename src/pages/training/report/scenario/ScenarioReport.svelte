<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { signed, statNames } from '../../logs/compare';
  import type { CareerStep } from '../turns';
  import Grandmasters from './Grandmasters.svelte';

  let {
    steps,
    scenarioId,
    inspect
  }: { steps: CareerStep[]; scenarioId: number; inspect: (turn: number) => void } = $props();

  let filter = $state('all');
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
  const offers = $derived(snapshots.filter((s) => s.offers.length));
  const taken = $derived(offers.filter((s) => s.offers.some((o) => o.taken)));
  const displayed = $derived.by(() => {
    if (filter === 'taken') return taken;
    if (filter === 'offers') return offers;

    return snapshots;
  });
</script>

{#if scenarioId === 5}
  <Grandmasters
    {steps}
    {inspect}
  />
{:else}
  <div class="mechanics">
    <Card padding="sm">
      <header><h3>{scenarioLabel(scenarioId)} / {snapshots.length} recorded turns</h3></header>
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
      {/if}
      {#if offers.length}
        <header class="filters">
          <h3>Scenario training</h3>
          <SegmentedControl
            compact
            label="Scenario turns"
            options={[
              { value: 'all', label: 'All ' + snapshots.length },
              { value: 'offers', label: 'Offered ' + offers.length },
              { value: 'taken', label: 'Chosen ' + taken.length }
            ]}
            bind:value={filter}
          />
        </header>
      {/if}
      {#each displayed as s}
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
      {:else}<p>No matching scenario turns.</p>{/each}
    </Card>
  </div>
{/if}

<style>
  .mechanics {
    font-size: var(--font-sm);
    container-type: inline-size;
    font-variant-numeric: tabular-nums;
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    margin-block: var(--space-2);
  }
  .filters h3 {
    margin: 0;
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
