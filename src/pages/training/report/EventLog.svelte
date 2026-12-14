<script lang="ts">
  import { signed } from '../logs/compare';
  import { eventLog } from './events';
  import TextField from '@/components/controls/TextField.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';

  import type { CareerStep } from './turns';
  let {
    steps,
    conditionName,
    skillName,
    cardName,
    inspect
  }: {
    steps: CareerStep[];
    conditionName: (id: number) => string;
    skillName: (id: number) => string;
    cardName: (id: number) => string;
    inspect: (n: number) => void;
  } = $props();
  let query = $state('');
  let type = $state('');
  let year = $state('');
  const events = $derived(eventLog(steps, { conditionName, skillName, cardName }));
  const years = $derived([...new Set(steps.map((s) => s.row.phase))]);
  const filtered = $derived(
    events.filter(
      (e) =>
        (!type || e.kind === type) &&
        (!year || year === e.step.row.phase) &&
        e.search.includes(query.trim().toLowerCase())
    )
  );
  const types = $derived([...new Set(events.map((e) => e.kind))]);
</script>

<div class="filters">
  <TextField
    id="career-event-query"
    label="Find events"
    hideLabel
    placeholder="Turn, skill, support or action"
    type="search"
    prefixIcon="search"
    bind:value={query}
  />
  <SelectField
    id="career-event-type"
    label="Event type"
    hideLabel
    options={[
      { value: '', label: 'All events' },
      ...types.map((value) => ({ value, label: value }))
    ]}
    value={type}
    onchange={(value) => (type = value)}
  />
  <SelectField
    id="career-event-year"
    label="Event year"
    hideLabel
    options={[
      { value: '', label: 'All years' },
      ...years.map((value) => ({ value, label: value }))
    ]}
    value={year}
    onchange={(value) => (year = value)}
  />
</div>
<p>
  {filtered.length} events. Changes are totals for the turn and repeat across its events. Select any row
  to inspect that turn.
</p>
<div class="rows">
  <div class="columns">
    <span>Turn</span>
    <span>Event</span>
    <span>Details</span>
    <span>Stats</span>
    <span>SP</span>
    <span>Energy</span>
  </div>
  {#each filtered as e}
    <button onclick={() => inspect(e.step.row.turn)}>
      <strong>T{e.step.row.turn}</strong>
      <b>{e.kind}</b>
      <span>{e.text}</span>
      {#each ['Stats', 'SP', 'Energy'] as metric}<span>
          {signed(e.step.gain(metric === 'SP' || metric === 'Energy' ? metric : 'Stats'))}
        </span>{/each}
    </button>
  {:else}<p>No events match this search.</p>
  {/each}
</div>

<style>
  .filters {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 165px 130px;
    gap: 6px;
  }
  .rows {
    max-height: 68vh;
    overflow: auto;
    font-variant-numeric: tabular-nums;
  }
  .columns,
  button {
    display: grid;
    grid-template-columns: 48px 120px minmax(0, 1fr) 58px 54px 58px;
    text-align: left;
    gap: 5px;
    width: 100%;
    background: transparent;
    color: inherit;
    font: inherit;
    border: 0;
    border-bottom: 1px solid var(--border-primary);
    padding: 7px;
    align-items: center;
    font-size: var(--font-sm);
  }
  .columns {
    position: sticky;
    top: 0;
    background: var(--surface-2);
  }
  span:nth-last-child(-n + 3) {
    text-align: right;
  }
  button {
    cursor: pointer;
  }
  button:hover {
    background: var(--surface-3);
  }
  strong {
    color: var(--color-accent);
  }
  p {
    font-size: var(--font-sm);
    color: var(--color-text-muted);
    margin: 8px 0;
  }
  @container (max-width:670px) {
    .filters {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .filters :global(.field:first-child) {
      grid-column: span 2;
    }
    .columns,
    button {
      grid-template-columns: 32px minmax(0, 1fr) 36px 32px 42px;
      font-size: var(--font-xs);
      padding: 6px 2px;
      gap: 3px;
    }
    button span:nth-child(3) {
      grid-column: 2/-1;
      grid-row: 2;
      color: var(--color-text-muted);
    }
    .columns span:nth-child(3) {
      display: none;
    }
  }
</style>
