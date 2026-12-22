<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Card from '@/components/cards/Card.svelte';
  import DataTable from '@/components/data/DataTable.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import { type readEvents, recordDate, recordLabel } from '../records/records-data';

  const smallEvents = new MediaQuery('max-width: 620px');
  const eventFilters = [
    { value: 'rank', label: 'Ranked' },
    { value: 'wins', label: 'With wins' },
    { value: 'clears', label: 'Cleared' }
  ] as const;
  const eventMetrics = [
    { key: 'rank', label: 'Rank', numeric: true },
    { key: 'score', label: 'Score', numeric: true },
    { key: 'wins', label: 'Wins', numeric: true },
    { key: 'clears', label: 'Clears', numeric: true }
  ] as const;

  let { eventRows }: { eventRows: ReturnType<typeof readEvents> } = $props();

  let eventType = $state('');
  let eventView = $state('all');
  let query = $state('');

  const types = $derived([...new Set(eventRows.map((event) => event.type))]);
  const search = $derived(query.trim().toLowerCase());
  const matching = $derived(
    eventRows.filter((event) => {
      if (eventType && event.type !== eventType) return false;

      const label = recordLabel(event.type) + ' #' + event.id;
      return label.toLowerCase().includes(search);
    })
  );

  const views = $derived([
    { value: 'all', label: 'All', rows: matching },
    ...eventFilters
      .filter(({ value }) => eventRows.some((event) => (event[value] ?? 0) > 0))
      .map((filter) => ({
        ...filter,
        rows: matching.filter((event) => (event[filter.value] ?? 0) > 0)
      }))
  ]);
  const events = $derived(views.find((view) => view.value === eventView)?.rows ?? matching);
</script>

<Card padding="sm">
  <div class="toolbar">
    {#if views.length > 1 && eventRows.length > 1}
      <SegmentedControl
        label="Event results"
        compact
        options={views.map(({ value, label, rows }) => ({
          value,
          label: label + ' ' + rows.length
        }))}
        bind:value={eventView}
      />
    {:else}
      <h2>
        Event history <span aria-live="polite">{events.length}</span>
      </h2>
    {/if}
    {#if eventRows.length}
      <div class="search">
        <TextField
          id="result-search"
          label="Search results"
          type="search"
          hideLabel
          prefixIcon="search"
          placeholder="Name or ID"
          bind:value={query}
        />
      </div>
      {#if types.length > 1}
        <div class="type-filter">
          <SelectField
            id="event-type"
            label="Event type"
            hideLabel
            options={[
              { value: '', label: 'All types' },
              ...types.map((type) => ({ value: type, label: recordLabel(type) }))
            ]}
            bind:value={eventType}
          />
        </div>
      {/if}
    {/if}
  </div>
  {#if eventRows.length}
    <DataTable
      caption="Event results"
      emptyMessage="No matching events"
      plain
      compact
      columns={smallEvents.current
        ? [
            { key: 'event', label: 'Event' },
            { key: 'results', label: 'Results', numeric: true, sortable: false }
          ]
        : [
            { key: 'event', label: 'Event' },
            ...eventMetrics.filter(({ key }) => matching.some((event) => event[key] != null)),
            { key: 'date', label: 'Updated', numeric: true, sortValue: (row) => row.timestamp ?? 0 }
          ]}
      rows={events.map((event) => ({
        event: recordLabel(event.type),
        id: event.id,
        rank: event.rank ?? '-',
        score: event.score ?? '-',
        wins: event.wins ?? '-',
        clears: event.clears ?? '-',
        date: recordDate(event.date),
        timestamp: Date.parse(event.date) || 0
      }))}
    >
      {#snippet cell(row, column)}
        {#if column.key === 'event'}
          <div class="event-name">
            <strong>{row.event}</strong>
            <small>
              #{row.id}{smallEvents.current && row.date !== '-' ? ' / ' + row.date : ''}
            </small>
          </div>
        {:else if column.key === 'results'}
          <div class="event-results">
            {#if typeof row.rank === 'number'}<strong>
                Rank #{row.rank.toLocaleString('en-US')}
              </strong>{/if}
            {#if typeof row.score === 'number'}<span>
                {row.score.toLocaleString('en-US')} pts
              </span>{/if}
            {#if typeof row.wins === 'number'}<span>
                {row.wins}
                {row.wins === 1 ? 'win' : 'wins'}
              </span>{/if}
            {#if typeof row.clears === 'number'}<span>
                {row.clears}
                {row.clears === 1 ? 'clear' : 'clears'}
              </span>{/if}
            {#if eventMetrics.every(({ key }) => row[key] === '-')}<span>-</span>{/if}
          </div>
        {:else if column.key === 'rank' && typeof row.rank === 'number'}
          <strong class="event-rank">#{row.rank.toLocaleString('en-US')}</strong>
        {:else if typeof row[column.key] === 'number'}
          {Number(row[column.key]).toLocaleString('en-US')}
        {:else}
          {row[column.key]}
        {/if}
      {/snippet}
    </DataTable>
  {:else}
    <EmptyState
      title="No event results synced yet"
      icon="timeline"
      description="Event scores and placements will appear here after syncing."
    />
  {/if}
</Card>

<style>
  @import '../records/record-toolbar.css';
  @import './event-history.css';
</style>
