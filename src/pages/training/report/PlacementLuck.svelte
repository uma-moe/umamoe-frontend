<script lang="ts">
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import RollPercentile from './RollPercentile.svelte';
  import { supportCardHalf, statIcon } from '@/lib/game-assets/art-links';
  import { statNames } from '../logs/compare';
  import Button from '@/components/controls/Button.svelte';
  import { chanceLabel as percent } from './rolls';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Icon from '@/components/Icon.svelte';
  import {
    defaultPreference,
    placementLuck,
    type LuckRow,
    type LuckMetric
  } from './placement-luck';
  import type { CareerStep } from './turns';
  import type { StatSupport } from './placement-luck';
  import type { SupportCardData } from '@/lib/game-data/support-cards/support-card-details';

  interface Props {
    cards: StatSupport[];
    placements: ReturnType<typeof placementLuck>;
    steps: CareerStep[];
    supports: ReadonlyMap<number, SupportCardData>;
    preference?: number;
    inspect: (turn: number) => void;
    openDeck?: () => void;
  }

  let {
    cards,
    placements,
    steps,
    supports,
    preference = $bindable(),
    inspect,
    openDeck
  }: Props = $props();
  const id = $props.id();
  let selected = $state('');
  let expanded = $state<LuckMetric>();
  let allTurns = $state(false);

  const card = $derived(cards.find((c) => String(c.position) === selected));
  const included = $derived(card ? [card] : cards);
  const preferred = $derived(preference ?? defaultPreference(cards));
  const report = $derived(card ? placementLuck({ steps, cards: included, preferred }) : placements);
  const estimated = $derived(included.some((c) => c.estimated));
  const heading = $derived<Record<LuckMetric, string>>({
    friendship: card ? 'Friendship' : 'Any friendship',
    preferred: statNames[preferred] + ' friendship',
    stack: 'Double or more',
    on: 'On stat',
    off: 'Off stat',
    absent: 'Absent'
  });
  const statOptions = statNames.map((name, i) => ({
    label: name,
    value: String(i),
    image: statIcon(name)
  }));
  const options = $derived([
    { label: 'All stat cards', value: '' },
    ...cards.map((c) => ({
      value: String(c.position),
      label: supports.get(c.id)?.name ?? 'Card #' + c.id,
      image: supportCardHalf(c.id),
      description: statNames[c.facility] + ' / Lv' + c.level + (c.estimated ? '*' : '')
    }))
  ]);

  function resetCard() {
    selected = '';
    expanded = undefined;
  }

  function isPlacement(metric: LuckMetric) {
    return metric === 'on' || metric === 'off' || metric === 'absent';
  }

  function turnList(row: LuckRow, showAll: boolean) {
    const byTurn = new Map<
      number,
      { turn: number; hits: number; chance: number; taken: boolean }
    >();
    for (const trial of row.trials) {
      const current = byTurn.get(trial.turn) ?? {
        turn: trial.turn,
        hits: 0,
        chance: 0,
        taken: false
      };
      current.chance += trial.chance;
      if (trial.hit) {
        current.hits++;
        if (trial.taken) current.taken = true;
      }
      byTurn.set(trial.turn, current);
    }

    return [...byTurn.values()].filter((t) => showAll || t.hits);
  }

  function toggle(metric: LuckMetric) {
    expanded = expanded === metric ? undefined : metric;
    allTurns = false;
  }
</script>

<section
  class="placements"
  aria-label="Support luck"
>
  <header>
    <h4>Support placements</h4>
    {#if openDeck}<button
        class="link"
        onclick={openDeck}
      >
        View deck <Icon
          name="arrow-right"
          size={14}
        />
      </button>{/if}
  </header>
  {#if !cards.length}
    <p>No stat cards with known placement odds in this deck.</p>
  {:else}
    <div
      class="filters"
      class:individual={Boolean(card)}
    >
      <SelectField
        id={id + '-support'}
        label="Support card"
        {options}
        bind:value={selected}
        onchange={() => (expanded = undefined)}
      />
      {#if card}
        <Button
          size="sm"
          variant="secondary"
          onclick={resetCard}
        >
          All cards
        </Button>
      {:else}
        <SelectField
          id={id + '-preferred'}
          label="Preferred stat"
          options={statOptions}
          value={String(preferred)}
          onchange={(value) => (preference = Number(value))}
        />
      {/if}
    </div>

    {#if report.measured}
      <div class="line heads table-heading">
        <span>Outcome</span>
        <span
          class="odds"
          title="Average chance per eligible turn or card"
        >
          Avg. odds
        </span>
        <span>Seen</span>
        <span>Expected</span>
        <span class="taken">Chosen</span>
        <span>Percentile</span>
        <span></span>
      </div>
      {#each report.rows as row (row.metric)}
        {@const available = row.trials.length > 0}
        {@const active = available && expanded === row.metric}
        <button
          class="line result"
          class:boundary={row.metric === 'on'}
          aria-expanded={active}
          disabled={!available}
          onclick={() => toggle(row.metric)}
        >
          <span>{heading[row.metric]}</span>
          <span class="odds">{available ? percent(row.expected / row.trials.length) : '-'}</span>
          <strong>{available ? row.hits.length : '-'}</strong>
          <span>{available ? row.expected.toFixed(1) : '-'}</span>
          <span class="taken">{available && row.metric !== 'absent' ? row.taken : '-'}</span>
          <RollPercentile
            value={available ? row.percentile : null}
            highlight={row.metric !== 'off' && row.metric !== 'absent'}
          />
          {#if available}<Icon
              name="chevron"
              size={14}
            />{/if}
        </button>
        {#if active}
          {@const multiple = isPlacement(row.metric) && !card}
          {@const varies = !multiple && row.trials.some((t) => t.chance !== row.trials[0]?.chance)}
          <div class="detail">
            <strong>
              {percent(row.tail)} chance of {row.hits.length} or {row.high ? 'more' : 'fewer'} in {row
                .trials.length}
              {isPlacement(row.metric) ? 'card placements' : 'eligible turns'}.
            </strong>
            <p>
              Average chance {percent(row.expected / row.trials.length)}. {#if row.metric !== 'absent'}{row.taken}
                chosen.
              {/if}
              {#if multiple}Counts show matching cards.{:else if varies}Percentages show the odds on
                each turn.{/if}
            </p>
            {#if row.hits.length && row.hits.length < row.trials.length}
              <label>
                <input
                  type="checkbox"
                  bind:checked={allTurns}
                />
                Include misses
              </label>
            {/if}
            <div class="turns">
              {#each turnList(row, allTurns || !row.hits.length) as entry}
                <button
                  class:miss={!entry.hits}
                  title={entry.hits ? 'Inspect match' : 'Inspect miss'}
                  class:chosen={entry.taken}
                  onclick={() => inspect(entry.turn)}
                  aria-label={'Inspect turn ' +
                    entry.turn +
                    ' / ' +
                    entry.hits +
                    ' matches' +
                    (entry.taken ? ' / chosen' : '')}
                >
                  T{entry.turn}
                  {#if multiple}<b>×{entry.hits}</b>{:else if varies}<b>
                      {percent(entry.chance)}
                    </b>{/if}
                  {#if entry.taken}<Icon
                      name="check"
                      size={13}
                    />{/if}
                </button>
              {/each}
            </div>
          </div>
        {/if}
      {/each}
      <p class="basis">
        {included.length} stat {included.length === 1 ? 'card' : 'cards'} / {report.measured} turns{estimated
          ? ' / Estimated levels'
          : ''}
      </p>
      {#if report.incomplete}<p>
          {report.incomplete} turns omitted for incomplete or ambiguous placements.
        </p>{/if}
      {#if !card && !cards.some((c) => c.facility === preferred)}<p>
          No {statNames[preferred]} cards in this deck. Choose a different preferred stat.
        </p>{/if}
      {#if report.forced}<p>
          Byerley Turk guaranteed friendship on {report.forced} turns. These count only toward placements.
        </p>{/if}
      {#if report.unknownBonds}<p>
          Missing bond on {report.unknownBonds} turns. Those turns count only for placements.
        </p>{/if}
      <Disclosure
        size="sm"
        title="How the odds work"
        icon="info"
      >
        <p>
          Friendship counts turns when a card at 80+ bond appears on its specialty. The preferred
          stat defaults to the most common specialty across the selected deck or decks. Doubles need
          two or more eligible cards together.
        </p>
        <p>
          On stat means the card landed on its own specialty. Off stat means a different facility.
          Absent means no facility. These counts include turns before 80 bond. Chosen counts matches
          on the facility you selected. A dash means no eligible rolls.
        </p>
        <p>
          Percentile ranks the number seen against independent rolls with the same odds, splitting
          ties evenly. A high off-stat or absence percentile means more of those outcomes.
        </p>
        <p>
          Base odds use specialty priority and its unique bonus. Scenario boosts, forced
          friendships, room limits, group cards and pals are outside this model.
        </p>
        {#if estimated}<p>
            * Level estimated at the limit break cap.{#if included.some((c) => c.assumedMax)}
              Missing limit breaks assume max level.{/if}
          </p>{/if}
        {#each included as c}
          <div class="source">
            <span>{supports.get(c.id)?.name ?? 'Card #' + c.id}</span>
            <span>Lv{c.level}{c.estimated ? '*' : ''}</span>
            <span>
              Priority {c.priority}{#if c.unique}
                / +{c.unique.priority}%{c.unique.bond ? ' at ' + c.unique.bond + ' bond' : ''}{/if}
            </span>
          </div>
        {/each}
      </Disclosure>
    {:else if !steps.length}
      <p>No recorded turns in this year.</p>
    {:else}
      <p>Placement odds need all five facilities and their support lists for the same turn.</p>
    {/if}
  {/if}
</section>

<style>
  @import './placement-luck.css';
  @import '@/components/data/table-heading.css';
</style>
