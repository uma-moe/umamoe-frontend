<script lang="ts">
  import { statIcon, supportCardHalf } from '@/lib/game-assets/art-links';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { statNames, signed, groupGains, type Grouping, type ComparedTurn } from './compare';
  import type { Catalog } from './log-repository';

  let { rows, catalog }: { rows: ComparedTurn[]; catalog: Catalog } = $props();
  let group = $state<Grouping>('choice');
  const entries = $derived(groupGains(rows, group));
  const heading = { choice: 'Decision', phase: 'Year', support: 'Support card' };
  const largest = $derived(
    Math.max(1, ...entries.flatMap((entry) => entry.runs.map((run) => Math.abs(run.total ?? 0))))
  );
</script>

<div class="toolbar">
  <h2>Stat contributions</h2>
  <SegmentedControl
    compact
    label="Group gains"
    options={[
      { value: 'choice', label: 'By decision' },
      { value: 'phase', label: 'By year' },
      { value: 'support', label: 'With card' }
    ]}
    value={group}
    onchange={(value) => {
      if (value === 'choice' || value === 'phase' || value === 'support') group = value;
    }}
  />
</div>
{#if group === 'support'}
  <p>
    Each row counts the full stat change on turns trained with that card. Teammates share turns, so
    the rows overlap.
  </p>
{:else}
  <p>Changes between consecutive turns include events. Counts show measured turns only.</p>
{/if}
{#if entries.length}
  <div class="table">
    <div class="row heading table-heading">
      <span>{heading[group]}</span>
      <span>Run</span>
      <span>Turns</span>
      {#each statNames as stat}
        <span
          class="stat"
          style:--tone={'var(--stat-' + stat.toLowerCase() + ')'}
          title={stat}
        >
          <img
            alt={stat}
            src={statIcon(stat)}
            width="16"
            height="16"
          />
          <span>{stat}</span>
        </span>
      {/each}
      <span>Total gain</span>
    </div>
    {#each entries as entry}
      <div class="pair">
        {#each entry.runs as run, i}
          <div
            class="row"
            class:b={i === 1}
          >
            <strong class="name">
              {#if i === 0}
                {#if typeof entry.name === 'number'}
                  <img
                    src={supportCardHalf(entry.name)}
                    alt=""
                    width="31"
                    height="31"
                  />
                  {catalog.supports.get(entry.name)?.name ?? 'Support #' + entry.name}
                {:else}
                  {entry.name}
                {/if}
              {/if}
            </strong>
            <strong class="run">{i === 0 ? 'A' : 'B'}</strong>
            <span>{run.count}</span>
            {#each statNames as stat}
              <span
                class="stat"
                style:--tone={'var(--stat-' + stat.toLowerCase() + ')'}
              >
                {signed(run.values.get(stat) ?? null)}
              </span>
            {/each}
            <strong
              class="bar"
              style:--fill={(Math.abs(run.total ?? 0) / largest) * 100 + '%'}
            >
              {signed(run.total)}
            </strong>
          </div>
        {/each}
      </div>
    {/each}
  </div>
{:else}
  <p>No measured turns for this group.</p>
{/if}

<style>
  @import './contribution-table.css';
  @import '@/components/data/table-heading.css';
</style>
