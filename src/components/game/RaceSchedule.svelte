<script lang="ts">
  import Dialog from '../overlays/Dialog.svelte';
  import Button from '../controls/Button.svelte';
  import Icon from '../Icon.svelte';
  import RaceBadge from './RaceBadge.svelte';
  import type { RaceBadgeData, RaceScheduleYear, RaceScheduleSlot } from './race-types';

  export interface RaceGoalSlotInfo {
    name: string;
    grade: string;
  }

  interface Props {
    years: RaceScheduleYear[];
    label?: string;
    selectable?: boolean;
    selectedIds?: string[];
    selectedKeys?: string[];
    goalSlots?: ReadonlyMap<string, RaceGoalSlotInfo>;
    onselect?: (race: RaceBadgeData, slotId: string, yearId: string) => void;
  }

  let {
    years,
    label = 'Race schedule',
    selectable = false,
    selectedIds = [],
    selectedKeys = [],
    goalSlots,
    onselect
  }: Props = $props();

  let picker = $state<{ year: RaceScheduleYear; slot: RaceScheduleSlot }>();
  let pickerOpen = $state(false);

  const instanceId = $props.id();

  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec'
  ];

  const pickerRaces = $derived(picker?.slot.races ?? []);
  const pickerGoal = $derived(picker ? goalSlots?.get(picker.slot.id) : undefined);
  const pickerMaxWidth = $derived(
    pickerRaces.length <= 1 ? '440px' : pickerRaces.length <= 4 ? '540px' : '640px'
  );

  function selected(race: RaceBadgeData, slot: RaceScheduleSlot): boolean {
    return selectedIds.includes(race.id) || selectedKeys.includes(`${slot.id}:${race.id}`);
  }

  function cellSlots(year: RaceScheduleYear, month: number, half: number): RaceScheduleSlot[] {
    return year.slots.filter(
      (slot) =>
        slot.id === `${year.id}-${month}-${half}` ||
        slot.id.startsWith(`${year.id}-${month}-${half}-`)
    );
  }

  function openSlot(year: RaceScheduleYear, slot: RaceScheduleSlot): void {
    picker = { year, slot };
    pickerOpen = true;
  }

  function distanceClass(meters: number): string {
    if (meters <= 1400) return 'Sprint';
    if (meters <= 1800) return 'Mile';
    if (meters <= 2400) return 'Medium';
    return 'Long';
  }

  function raceDetails(race: RaceBadgeData): string[] {
    const parts: string[] = [];
    if (race.distance) {
      parts.push(
        race.surface
          ? `${race.distance}m ${distanceClass(race.distance)} ${race.surface}`
          : `${race.distance}m ${distanceClass(race.distance)}`
      );
    } else if (race.surface) {
      parts.push(race.surface);
    }
    if (race.fans) parts.push(`+${race.fans.toLocaleString('en-US')} fans`);
    if (race.needFans) parts.push(`Need ${race.needFans.toLocaleString('en-US')} fans`);
    if (race.hasG1Spark) parts.push('G1 Spark');
    if (race.fillyOnly) parts.push('Fillies only');
    return parts;
  }
</script>

{#snippet openRace(race: RaceBadgeData, slot: RaceScheduleSlot, year: RaceScheduleYear)}
  {#if onselect}
    <button
      class="race-open"
      type="button"
      aria-label={`Open ${race.name}`}
      onclick={() => onselect?.(race, slot.id, year.id)}
    >
      <RaceBadge
        {race}
        compact
      />
    </button>
  {:else}
    <RaceBadge
      {race}
      compact
    />
  {/if}
{/snippet}

<div
  class="race-schedule-container"
  class:selectable
>
  <section
    class="race-schedule"
    aria-label={label}
  >
    {#each years as year (year.id)}
      <section class="year year--{year.id}">
        <h4>{year.label}</h4>
        {#if selectable}
          <div
            class="calendar-head"
            aria-hidden="true"
          >
            <span>Month</span>
            <span>Early</span>
            <span>Late</span>
          </div>
        {/if}
        <div class="calendar">
          {#each months as monthName, index}
            {#if selectable}
              <span class="month-label">{monthName}</span>
            {/if}
            {#each [1, 2] as half}
              {@const slots = cellSlots(year, index + 1, half)}
              {@const slot = slots[0]}
              {@const slotKey = `${year.id}-${index + 1}-${half}`}
              {@const goalInfo = goalSlots?.get(slotKey)}
              {@const hasSelected = Boolean(slot?.races.some((race) => selected(race, slot)))}
              <div class="calendar-cell">
                <div
                  class="cell-races"
                  class:unavailable={selectable && !slot?.races.length && !goalInfo}
                >
                  {#each slots as entry (entry.id)}
                    {#each entry.races.filter((race) => !selectable || selected(race, entry)) as race (race.id)}
                      {#if selectable}
                        <div
                          class="selected-slot-wrap"
                          class:is-swappable={entry.races.length > 1}
                        >
                          {#if entry.races.length > 1}
                            <button
                              type="button"
                              class="slot-selected-trigger race-grade-cell--{race.grade
                                .toLowerCase()
                                .replace('-', '')}"
                              title={`${race.name} (${race.grade}), click to swap race`}
                              aria-label={`Swap ${race.name} in ${year.label}, ${monthName} ${half === 1 ? 'Early' : 'Late'}`}
                              onclick={() => openSlot(year, entry)}
                            >
                              <small>{race.grade}</small>
                              <strong>{race.shortName ?? race.name}</strong>
                            </button>
                            <button
                              type="button"
                              class="slot-remove-btn"
                              aria-label={`Remove ${race.name}`}
                              onclick={() => onselect?.(race, entry.id, year.id)}
                            >
                              <Icon
                                name="close"
                                size={12}
                              />
                            </button>
                          {:else}
                            <RaceBadge
                              {race}
                              compact
                              presentation="inline"
                              removable
                              onremove={() => onselect?.(race, entry.id, year.id)}
                            />
                          {/if}
                        </div>
                      {:else}
                        {@render openRace(race, entry, year)}
                      {/if}
                    {/each}
                  {/each}
                  {#if selectable && goalInfo && !hasSelected}
                    <span
                      class="goal-slot-badge"
                      title={`Mandatory career goal: ${goalInfo.name}`}
                    >
                      <small>{goalInfo.grade}</small>
                      <strong>{goalInfo.name}</strong>
                    </span>
                  {:else if selectable && slot?.races.length && !hasSelected}
                    <span class="add-race">
                      <Button
                        variant="secondary"
                        size="sm"
                        icon="add"
                        ariaLabel={`Add race: ${year.label}, ${monthName} ${half === 1 ? 'Early' : 'Late'}`}
                        onclick={() => openSlot(year, slot)}
                      />
                    </span>
                  {:else if selectable && !slot?.races.length}
                    <span
                      class="unavailable-mark"
                      aria-label="No races available"
                    >
                      -
                    </span>
                  {/if}
                </div>
                {#if !selectable}
                  <time>{monthName} {half === 1 ? 'Early' : 'Late'}</time>
                {/if}
              </div>
            {/each}
          {/each}
        </div>
        {#if !selectable}
          <div class="mobile-races">
            {#each year.slots as slot (slot.id)}
              {#each slot.races as race (race.id)}
                <div class="mobile-race">
                  <div>
                    <time>{slot.label}</time>
                    <strong>{race.name}</strong>
                  </div>
                  {@render openRace(race, slot, year)}
                </div>
              {/each}
            {/each}
          </div>
        {/if}
      </section>
    {/each}
  </section>
</div>

<Dialog
  id={`${instanceId}-race-slot-picker`}
  bind:open={pickerOpen}
  title={picker ? `${picker.year.label}, ${picker.slot.label}` : 'Choose a race'}
  description={picker
    ? `${pickerRaces.length} ${pickerRaces.length === 1 ? 'race' : 'races'} available`
    : undefined}
  compact
  maxWidth={pickerMaxWidth}
>
  {#if pickerGoal}
    <div class="picker-goal-note">
      <strong>Mandatory goal</strong>
      <span>{pickerGoal.name}</span>
    </div>
  {/if}
  <div
    class="race-options"
    class:single={pickerRaces.length === 1}
  >
    {#each pickerRaces as race (race.id)}
      {@const isPicked = picker ? selected(race, picker.slot) : false}
      {@const details = raceDetails(race)}
      <button
        type="button"
        class="race-option-row"
        class:is-picked={isPicked}
        aria-label={`Select ${race.name}`}
        aria-pressed={isPicked}
        onclick={() => {
          if (picker) onselect?.(race, picker.slot.id, picker.year.id);
          pickerOpen = false;
        }}
      >
        <span class="race-option-banner">
          <RaceBadge
            {race}
            compact
          />
        </span>
        <span class="race-option-copy">
          <span class="race-option-head">
            <strong>{race.name}</strong>
            <small
              class="race-grade-tag race-grade-tag--{race.grade.toLowerCase().replace('-', '')}"
            >
              {race.grade}
            </small>
          </span>
          {#if details.length > 0}
            <span class="race-option-meta">{details.join(', ')}</span>
          {/if}
        </span>
        <span class="race-option-state">
          <Icon
            name={isPicked ? 'check' : 'add'}
            size={15}
          />
        </span>
      </button>
    {/each}
  </div>
</Dialog>

<style>
  .race-schedule-container {
    min-width: 0;
    container: race-schedule / inline-size;
  }
  .race-schedule {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    min-width: 0;
  }
  .year {
    min-width: 0;
  }
  h4 {
    margin: 0 0 8px;
    text-align: center;
    font-size: var(--font-xs);
    font-weight: 700;
  }
  .year--junior {
    --year-color: var(--accent-primary);
  }
  .year--classic {
    --year-color: var(--accent-warning);
  }
  .year--senior {
    --year-color: var(--accent-secondary);
  }
  .year h4 {
    color: var(--year-color);
  }
  .selectable .year + .year {
    border-left: 1px solid var(--border-subtle);
    padding-left: 12px;
  }
  .selectable h4 {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 0 10px;
    border-bottom: 2px solid color-mix(in srgb, var(--year-color) 45%, transparent);
    font-size: 14px;
    text-align: left;
  }
  .calendar-head {
    display: grid;
    grid-template-columns: 42px repeat(2, minmax(0, 1fr));
    gap: 4px;
    margin-bottom: 6px;
    font-size: 11px;
    color: var(--color-text-muted);
    text-align: center;
  }
  .calendar-head > span:first-child {
    text-align: left;
  }
  .month-label {
    display: flex;
    align-items: center;
    font-size: 11px;
    color: var(--color-text-muted);
  }
  .calendar {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px 4px;
  }
  .calendar-cell {
    min-width: 0;
    display: grid;
    gap: 3px;
  }
  .cell-races {
    min-height: 44px;
    aspect-ratio: 2/1;
    display: grid;
    gap: 3px;
    background: var(--surface-2);
    border: 1px solid var(--border-subtle);
    border-radius: 4px;
    position: relative;
  }
  .cell-races:has(:global(.race)) {
    aspect-ratio: auto;
    background: transparent;
    border: 0;
  }
  .unavailable {
    opacity: 0.35;
  }
  .selectable .calendar {
    grid-template-columns: 42px repeat(2, minmax(0, 1fr));
    gap: 4px;
  }
  .selectable .cell-races {
    aspect-ratio: auto;
    min-height: 28px;
    background: transparent;
    border: 0;
    border-radius: var(--radius-sm);
  }
  .selectable .unavailable {
    opacity: 1;
  }
  .unavailable-mark {
    display: grid;
    place-items: center;
    color: var(--color-text-subtle);
    font-size: var(--font-xs);
  }
  .selected-slot-wrap {
    display: flex;
    align-items: center;
    min-width: 0;
  }
  .selected-slot-wrap.is-swappable {
    border: 1px solid var(--border-primary);
    border-radius: var(--radius-sm);
    background: var(--card-surface-bg);
    overflow: hidden;
  }
  .selected-slot-wrap > :global(.race) {
    flex: 1 1 auto;
    min-width: 0;
  }
  .slot-selected-trigger {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 26px;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 2px 4px 2px 6px;
    border: 0;
    background: transparent;
    color: var(--color-text);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .slot-selected-trigger:hover {
    background: var(--surface-overlay);
  }
  .slot-selected-trigger small {
    flex: none;
    font-size: var(--font-xs);
    font-weight: 800;
    color: var(--text-secondary);
  }
  .race-grade-cell--g1 small {
    color: var(--race-g1);
  }
  .race-grade-cell--g2 small {
    color: var(--race-g2);
  }
  .race-grade-cell--g3 small {
    color: var(--race-g3);
  }
  .slot-selected-trigger strong {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--font-xs);
    font-weight: 600;
  }
  .slot-remove-btn {
    flex: none;
    width: 22px;
    height: 26px;
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-left: 1px solid var(--border-subtle);
    background: transparent;
    color: var(--color-text-muted);
    cursor: pointer;
  }
  .slot-remove-btn:hover {
    background: var(--color-accent-soft);
    color: var(--color-text);
  }
  .goal-slot-badge {
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: 28px;
    min-width: 0;
    padding: 2px 6px;
    border: 1px solid var(--border-primary);
    border-radius: var(--radius-sm);
    background: var(--bg-secondary);
    color: var(--text-secondary);
    font-size: var(--font-xs);
    white-space: nowrap;
  }
  .goal-slot-badge small {
    flex: none;
    font-size: var(--font-xs);
    font-weight: 800;
    color: var(--accent-warning);
  }
  .goal-slot-badge strong {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-weight: 600;
  }
  .add-race {
    display: flex;
  }
  .add-race :global(.ui-button) {
    width: 100%;
    min-height: 28px;
    padding: 3px;
    border-radius: var(--radius-sm);
  }
  .add-race :global(svg) {
    width: 14px;
    height: 14px;
    color: var(--accent-primary);
  }
  .add-race :global(.ui-button:hover) {
    border-color: var(--border-secondary);
    background: var(--color-accent-soft);
  }
  time {
    display: block;
    text-align: center;
    color: var(--color-text-subtle);
    font-size: var(--font-xs);
    white-space: nowrap;
  }
  .picker-goal-note {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 10px;
    padding: 8px 10px;
    border: 1px solid var(--border-primary);
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--accent-warning) 10%, var(--factor-field-bg));
    font-size: var(--font-xs);
  }
  .picker-goal-note strong {
    color: var(--accent-warning);
    white-space: nowrap;
  }
  .race-options {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
  }
  .race-option-row {
    width: 100%;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px;
    border: 1px solid var(--border-primary);
    border-radius: var(--radius-md);
    background: var(--factor-field-bg);
    color: var(--color-text);
    text-align: left;
    font: inherit;
    cursor: pointer;
    transition:
      background var(--duration-fast) ease,
      border-color var(--duration-fast) ease;
  }
  .race-option-row:hover {
    border-color: var(--border-secondary);
    background: var(--surface-overlay);
  }
  .race-option-row.is-picked {
    background: var(--color-accent-soft);
  }
  .race-option-row:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 1px;
  }
  .race-option-banner {
    width: 104px;
    flex: 0 0 104px;
  }
  .race-option-copy {
    min-width: 0;
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .race-option-head {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
  .race-option-head strong {
    font-size: 13px;
    font-weight: 600;
    color: var(--text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .race-grade-tag {
    flex: none;
    padding: 1px 5px;
    border-radius: var(--radius-xs);
    background: var(--bg-tertiary);
    font-size: var(--font-xs);
    font-weight: 800;
    color: var(--text-secondary);
  }
  .race-grade-tag--g1 {
    color: var(--race-g1);
  }
  .race-grade-tag--g2 {
    color: var(--race-g2);
  }
  .race-grade-tag--g3 {
    color: var(--race-g3);
  }
  .race-option-meta {
    font-size: 11px;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }
  .race-option-state {
    flex: none;
    width: 28px;
    height: 28px;
    display: grid;
    place-items: center;
    border-radius: var(--radius-sm);
    background: var(--bg-secondary);
    color: var(--text-muted);
  }
  .race-option-row.is-picked .race-option-state {
    color: var(--color-accent);
  }
  .race-open {
    display: block;
    width: 100%;
    min-width: 0;
    padding: 0;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    cursor: pointer;
  }
  .race-open:focus-visible {
    outline: 2px solid var(--accent-primary);
    outline-offset: 2px;
  }
  .mobile-races {
    display: none;
  }
  .mobile-race {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 110px;
    align-items: center;
    gap: 8px;
    padding: 5px;
    background: var(--surface-2);
    border-radius: 4px;
  }
  .mobile-race time {
    text-align: left;
  }
  .mobile-race strong {
    font-size: 11px;
  }
  @container race-schedule (max-width:1120px) {
    .race-schedule-container:not(.selectable) .race-schedule {
      grid-template-columns: 1fr;
      gap: 16px;
    }
    .race-schedule-container:not(.selectable) .calendar {
      display: none;
    }
    .mobile-races {
      display: grid;
      gap: 5px;
    }
  }
  @container race-schedule (max-width:680px) {
    .race-schedule {
      grid-template-columns: 1fr;
      gap: 16px;
    }
    .selectable .year + .year {
      border-left: 0;
      padding-left: 0;
    }
    .calendar-cell time {
      font-size: var(--font-xs);
    }
  }
  @media (max-width: 600px) {
    .race-option-banner {
      width: 84px;
      flex-basis: 84px;
    }
  }
</style>
