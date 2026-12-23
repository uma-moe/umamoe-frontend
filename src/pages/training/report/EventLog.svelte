<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import { statIcon } from '@/lib/game-assets/art-links';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { watchFactors, factorLoadingState } from '@/lib/game-data/factors/factors';
  import type { InheritanceEvent } from './inheritance/activations';
  import { signed, statNames } from '../logs/compare';
  import { eventLog, filterEvents, type EventFilters } from './events';
  import TextField from '@/components/controls/TextField.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import type { CareerStep } from './turns';

  let {
    steps,
    filters = $bindable(),
    inheritance = [],
    conditionName,
    skillName,
    cardName,
    inspect
  }: {
    steps: CareerStep[];
    filters: EventFilters;
    inheritance?: InheritanceEvent[];
    conditionName: (id: number) => string;
    skillName: (id: number) => string;
    cardName: (id: number) => string;
    inspect: (n: number) => void;
  } = $props();
  const id = $props.id();
  const events = $derived.by(() => {
    if (inheritance.length) $factorLoadingState;
    return eventLog(steps, { conditionName, skillName, cardName, inheritance });
  });
  const years = $derived([...new Set(steps.map((s) => s.row.phase))]);
  const filtered = $derived(filterEvents(events, filters));
  const types = $derived.by(() => {
    const kinds = new Set(events.flatMap((turn) => turn.details.map((detail) => detail.kind)));
    if (steps.some((step) => step.row.action === 'race')) kinds.add('Race');
    if (steps.some((step) => step.failure)) kinds.add('Failed training');

    return [...kinds].sort();
  });
  const metrics = ['Stats', 'SP', 'Energy'] as const;
  const actionIcons = {
    rest: 'moon',
    recreation: 'heart',
    race: 'flag',
    infirmary: 'monitor-heart'
  } as const;

  onMount(() => (inheritance.length ? watchFactors() : undefined));
</script>

<div class="filters">
  <div class="title">
    <h3>Events</h3>
    <span role="status">{filtered.length} / {events.length} turns</span>
    <InspectPopover label="How to read the event log">
      {#snippet trigger()}<InfoIcon />{/snippet}
      <p>
        Each row shows the net change to the next recorded turn. Select a turn to see how much came
        from training, events, inheritance and races.
      </p>
    </InspectPopover>
  </div>
  <TextField
    id="career-event-query"
    label="Find events"
    hideLabel
    placeholder="Search events"
    type="search"
    prefixIcon="search"
    bind:value={filters.query}
  />
  <SelectField
    id="career-event-type"
    label="Event type"
    hideLabel
    options={[
      { value: '', label: 'All events' },
      ...types.map((value) => ({ value, label: value }))
    ]}
    value={filters.type}
    onchange={(value) => (filters.type = value)}
  />
  <SelectField
    id="career-event-year"
    label="Event year"
    hideLabel
    options={[
      { value: '', label: 'All years' },
      ...years.map((value) => ({ value, label: value }))
    ]}
    value={filters.year}
    onchange={(value) => (filters.year = value)}
  />
</div>
<div class="rows">
  <div class="columns table-heading">
    <span>Turn</span>
    <span>Action</span>
    <span class="detail-heading">Events</span>
    {#each metrics as metric}<span class="number">{metric}</span>{/each}
  </div>
  {#each filtered as turn (turn.step.row.turn)}
    {@const step = turn.step}
    {@const { action, facility } = step.row}
    {@const stat = action === 'training' && facility !== null ? statNames[facility] : undefined}
    {@const detailsId = id + '-events-' + step.row.turn}
    <button
      type="button"
      onclick={() => inspect(step.row.turn)}
      aria-describedby={turn.details.length ? detailsId : undefined}
      aria-label={'Inspect turn ' + step.row.turn + ', ' + turn.actionText}
    >
      <span
        class="date"
        title={step.row.calendarLabel}
      >
        <strong>
          T{step.row.turn}<Icon
            name="chevron"
            size={14}
          />
        </strong>
        <small>{step.row.calendarLabel}</small>
      </span>
      <span class="action">
        <b class:failed={step.failure}>
          {#if stat}
            <img
              src={statIcon(stat)}
              width="16"
              height="16"
              alt=""
            />
          {:else if action !== 'training' && action !== 'unknown'}
            <Icon
              name={actionIcons[action]}
              size={16}
            />
          {/if}
          {step.action}
        </b>
        {#if turn.actionNotes}<small>{turn.actionNotes}</small>{/if}
      </span>
      <span
        class="details"
        id={detailsId}
      >
        {#each turn.details as detail}
          <span>
            <small class:matched={detail.kind === filters.type}>{detail.kind}</small>
            <span>{detail.text}</span>
          </span>
        {/each}
      </span>
      {#each metrics as metric}
        {@const value = step.gain(metric)}
        <span
          class="number"
          class:quiet={value === 0 || value === null}
          class:increase={value !== null && value > 0}
          class:failed={value !== null && value < 0 && metric !== 'Energy'}
        >
          {signed(value)}
        </span>
      {/each}
    </button>
  {:else}
    <p>No events match this search.</p>
  {/each}
</div>

<style>
  @import './event-log.css';
  @import '@/components/data/table-heading.css';
</style>
