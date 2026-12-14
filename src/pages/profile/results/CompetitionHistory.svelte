<script lang="ts">
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import type { Snippet } from 'svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Icon from '@/components/Icon.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import { runningStyleName } from '@/lib/profile/profile-display';
  import { percent, type Runner } from '../records/records-data';
  import { eventPerformance, runnerHistory, type RaceResult } from './results';
  let {
    items,
    mode,
    runnerName,
    runnerCard,
    focus,
    report,
    onfocus
  }: {
    items: RaceResult[];
    mode: 'cm' | 'loh';
    runnerName: (r: Runner) => string;
    runnerCard: (r: Runner) => number | undefined;
    focus: number | null;
    report: Snippet<[RaceResult]>;
    onfocus: (id: number) => void;
  } = $props();
  let limit = $state(8);
  let view = $state('events');
  const cm = $derived(mode === 'cm');
  const events = $derived(items.map((item) => eventPerformance(item, mode)));
  const active = $derived(items.find((i) => i.id === focus) ?? items[0]);
  const matches = $derived(events.reduce((n, e) => n + e.starts, 0));
  const wins = $derived(events.reduce((n, e) => n + e.wins, 0));
  const finals = $derived(items.filter((i) => i.finalRank === 1).length);
  const high = $derived(Math.max(0, ...items.map((i) => i.league?.score ?? 0)));
  const runners = $derived(runnerHistory(items, runnerCard));
</script>

<section aria-label="Competition history">
  <div class="top">
    <SegmentedControl
      compact
      label="Competition history"
      options={[
        { value: 'events', label: 'Events' },
        { value: 'runners', label: 'Runners' }
      ]}
      bind:value={view}
    />
    <div class="totals">
      {#if cm}<span>
          Final wins <b>{finals} / {items.filter((i) => i.finalRank && i.finalRank > 0).length}</b>
        </span>{:else}<span>
          Best score <b>{high ? high.toLocaleString('en-US') : '-'}</b>
        </span>{/if}
      <span>
        {cm ? 'Races' : 'Starts'}
        <b>{matches || '-'}</b>
      </span>
      <span>
        Wins <b>{matches ? wins : '-'}</b>
      </span>
      <span>
        Win rate <b>{percent(wins, matches)}</b>
      </span>
    </div>
  </div>

  {#if view === 'events' && active}
    <div
      class="results"
      class:solo={items.length === 1}
    >
      {#if items.length > 1}
        <div class="mobile-events">
          <SelectField
            id="race-event"
            label="Competition"
            hideLabel
            options={items.map((i) => ({
              value: String(i.id),
              label: i.title + ' / ' + i.outcome
            }))}
            value={String(active.id)}
            onchange={(value) => onfocus(Number(value))}
          />
        </div>
        <nav
          class="trend"
          aria-label="Select event"
        >
          {#each events.slice(0, limit) as event}
            <button
              title={event.item.subtitle}
              aria-label={'Inspect ' + event.item.title}
              aria-pressed={event.item.id === active.id}
              onclick={() => onfocus(event.item.id)}
            >
              <strong>{event.item.title}</strong>
              <b class:won={event.item.finalRank === 1}>
                {#if event.item.finalRank === 1}<Icon
                    name="trophy"
                    size={13}
                  />Won final{:else}{event.item.outcome}{/if}
              </b>
              <span>
                <i
                  style:width={Math.max(
                    0,
                    ((event.value ?? 0) / (cm ? 100 : Math.max(high, 1))) * 100
                  ) + '%'}
                ></i>
              </span>
              <small>
                {event.value === null
                  ? '-'
                  : event.value.toLocaleString('en-US') + (cm ? '% wins' : ' pts')}
              </small>
            </button>
          {/each}
          {#if events.length > limit}<button
              class="more"
              onclick={() => (limit += 8)}
            >
              Show {Math.min(8, events.length - limit)} more
            </button>{/if}
        </nav>
      {/if}
      {#key active.id}<div class="report">{@render report(active)}</div>{/key}
    </div>
  {:else}
    <p>Combined across matching events. Open a runner to review each recorded finish.</p>
    {#each runners as group}
      <Disclosure
        size="sm"
        title={runnerName(group.first)}
      >
        {#snippet heading()}<span class="entry-summary">
            <span class="runner">
              {#if group.card}<img
                  src={umaPortrait(group.card)}
                  alt=""
                  width="32"
                  height="32"
                />{/if}
              <strong>{runnerName(group.first)}</strong>
            </span>
            <span>{group.wins} / {group.starts} wins</span>
            <strong>{percent(group.wins, group.starts)}</strong>
          </span>{/snippet}
        <p>
          {group.podium} top three ({percent(group.podium, group.starts)}) / {group.starts -
            group.podium} unplaced
        </p>
        {#each group.rows as row}
          <div class="history">
            <button
              onclick={() => {
                onfocus(row.event);
                view = 'events';
              }}
            >
              {items.find((i) => i.id === row.event)?.title}
            </button>
            {#if row.style}<span>{runningStyleName(row.style)}</span>{/if}
            <span>{row.wins} wins / {row.races ?? '-'} starts</span>
            {#if row.finishes.length}
              <div
                class="ranks"
                aria-label="Finishing positions"
              >
                {#each row.finishes as rank}<b
                    class:win={rank === 1}
                    class:placed={rank === 2 || rank === 3}
                  >
                    {rank}
                  </b>{/each}
              </div>
            {/if}
          </div>
        {/each}
      </Disclosure>
    {:else}<p>No individual starts recorded.</p>
    {/each}
  {/if}
</section>

<style>
  @import './competition-history.css';
</style>
