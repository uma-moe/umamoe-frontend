<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import RunningStyle from './RunningStyle.svelte';
  import { runnerFinish, runnerStarts } from './runners/runner-starts';
  import { percent, type Runner } from '../records/records-data';
  import type { CompetitionPhase } from '@/lib/game-data/profile/profile-catalog';
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { CmScores } from './cm-scores.svelte';
  import {
    activeCompetitions,
    activePhase,
    competitionTime,
    reportProgress
  } from './competition-progress';
  import CompetitionSummary from './CompetitionSummary.svelte';
  import type { RaceResult } from './results';
  import { combinedRecord } from './team-record';

  interface Props {
    items: RaceResult[];
    runnerName: (r: Runner) => string;
    runnerCard: (r: Runner) => number | undefined;
    onrunner?: (event: RaceResult, runner: Runner) => void;
    initialEventId?: number;
    reportEventId?: number;
    characters: ReadonlyMap<number, CharacterData>;
    scores?: CmScores;
    phases: CompetitionPhase[];
    onrefresh: (event: number) => void;
    actions?: Snippet<[RaceResult]>;
    report: Snippet<[RaceResult, Snippet, Snippet<[RaceResult]> | undefined]>;
  }

  let {
    items,
    characters,
    scores,
    phases,
    onrefresh,
    actions: eventActions,
    runnerName,
    runnerCard,
    onrunner,
    initialEventId,
    reportEventId,
    report
  }: Props = $props();

  let selectedEvent = $state<number>();
  let view = $state('events');
  let query = $state('');
  let eventStrip = $state<HTMLDivElement>();
  const embedded = $derived(reportEventId != null);
  const overall = $derived(combinedRecord(items));
  const recorded = $derived(items.filter((item) => item.record).length);
  const current = $derived(activeCompetitions(phases, items[0]?.kind ?? 'cm', $competitionTime));
  const search = $derived(query.trim().toLowerCase());
  const matches = $derived(
    items.filter((item) => {
      if (!search || view === 'runners') return true;
      const terms = [item.title, item.subtitle, ...item.runners.map(runnerName)];
      return terms.some((term) => term.toLowerCase().includes(search));
    })
  );
  const selectedId = $derived(reportEventId ?? selectedEvent ?? initialEventId);
  const active = $derived.by(() => {
    if (selectedId === undefined) {
      return (
        matches.find((item) =>
          activePhase(
            current,
            item.id,
            item.kind === 'loh' ? item.league?.region : item.meeting.region
          )
        ) ?? matches[0]
      );
    }

    const selected = matches.find((item) => item.id === selectedId);
    if (!selected && search) return matches[0];

    return selected;
  });
  const runners = $derived(
    (active?.runners ?? [])
      .filter((runner) => runnerName(runner).toLowerCase().includes(search))
      .toSorted((a, b) => (b.races ?? 0) - (a.races ?? 0))
  );
  const hasRunners = $derived(Boolean(active?.runners.length) || view === 'runners');
  const multiple = $derived(!embedded && items.length > 1);
  const showPicker = $derived(!embedded && (multiple || (!active && items.length > 0)));
  const leagueHistory = $derived(items[0]?.kind === 'loh');

  function inspect(id: number) {
    selectedEvent = id;
    query = '';

    const url = new URL(location.href);
    url.searchParams.set('event', String(id));
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }

  function changeView(next: string) {
    query = '';
    view = next;
  }

  function shortName(item: RaceResult) {
    if (item.kind === 'loh') return 'LoH #' + item.id;

    if (item.title.startsWith('Champions Meeting #')) return 'CM #' + item.id;
    return item.title;
  }

  $effect(() => {
    if (!active || !eventStrip) return;

    const target = eventStrip.querySelector<HTMLElement>('[data-event="' + active.id + '"]');
    if (!target) return;

    const left = target.offsetLeft;
    const right = left + target.offsetWidth;
    if (left < eventStrip.scrollLeft) eventStrip.scrollLeft = left;
    else if (right > eventStrip.scrollLeft + eventStrip.clientWidth)
      eventStrip.scrollLeft = right - eventStrip.clientWidth;
  });
</script>

{#snippet selection(item: RaceResult)}
  {@const selected = active?.id === item.id}
  {@const league = item.kind === 'loh' ? item.league : undefined}
  {@const points = league?.score?.toLocaleString('en-US')}
  {@const rank = league?.rank?.toLocaleString('en-US')}
  {@const result = [
    points && points + ' points',
    rank && 'Rank #' + rank,
    item.record && item.record.rate + ' win rate, ' + item.record.label
  ]
    .filter(Boolean)
    .join(' / ')}
  {@const snapshot = reportProgress(item)}
  {@const live = !snapshot.finished && activePhase(current, item.id, snapshot.region)}
  <div
    class="summary-choice"
    data-event={item.id}
  >
    <Button
      variant="secondary"
      size="sm"
      ariaLabel={'Open ' +
        item.title +
        (live ? ' / In progress' : '') +
        ' / ' +
        (result || 'No team record')}
      ariaPressed={selected}
      title={[item.title, item.subtitle, result].filter(Boolean).join(' / ')}
      onclick={() => inspect(item.id)}
    >
      <span class="team">
        {#each item.runners.slice(0, 3) as runner}
          {@const card = runnerCard(runner)}
          {#if card}
            <Artwork
              size="xs"
              shape="circle"
              src={umaPortrait(card)}
              alt=""
            />
          {/if}
        {/each}
        {#if item.runners.length > 3}
          <small>+{item.runners.length - 3}</small>
        {/if}
      </span>
      <span class="competition-name">
        <span>{shortName(item)}</span>
        {#if live}
          <small class="in-progress">In progress</small>
        {:else if item.subtitle}
          <small>{item.subtitle}</small>
        {/if}
      </span>
      <span class="results">
        {#if item.kind === 'loh'}
          <strong>{points ?? '-'}</strong>
          {#if rank}
            <small>Rank #{rank}</small>
          {:else if item.record}
            <small>{item.record.rate} WR</small>
          {/if}
        {:else if item.record}
          <strong>{item.record.rate}</strong>
          <small>{item.record.label}</small>
        {:else}
          <strong>-</strong>
          <small>No team record</small>
        {/if}
      </span>
      <span class="pick-indicator">
        <Icon
          name={selected ? 'check' : 'arrow-right'}
          size={15}
        />
      </span>
    </Button>
  </div>
{/snippet}

<section aria-label="Competition history">
  {#if showPicker}
    <Card padding="sm">
      <div class="tools">
        {#if leagueHistory}
          <div
            class="totals"
            role="group"
            aria-label="Team totals"
          >
            <h2>League points</h2>
            {#if overall}
              <span>
                Team WR {overall.rate} across
                {recorded === items.length ? recorded : recorded + ' of ' + items.length}
                {items.length === 1 ? 'event' : 'events'}
              </span>
            {/if}
          </div>
        {:else if overall && multiple}
          <div
            class="totals"
            role="group"
            aria-label="Team totals"
          >
            <strong>All cups / {overall.rate} WR</strong>
            <span>{overall.label}</span>
            <span>{overall.races} {overall.races === 1 ? 'race' : 'races'}</span>
            <span>
              {recorded === items.length ? recorded : recorded + ' of ' + items.length} events
            </span>
          </div>
        {:else}
          <h2>Champions Meeting</h2>
        {/if}
        {#if multiple}
          <div class="search">
            <TextField
              id="result-search"
              label="Search results"
              type="search"
              hideLabel
              prefixIcon="search"
              placeholder={view === 'runners' ? 'Find runner' : 'Find event'}
              bind:value={query}
            />
          </div>
        {/if}
      </div>
      {#if matches.length}
        <div
          class="competition-selector"
          bind:this={eventStrip}
          role="group"
          aria-label={leagueHistory ? 'League points by event' : 'Win rate by event'}
        >
          {#each matches as item (item.id)}
            {@render selection(item)}
          {/each}
        </div>
      {/if}
    </Card>
  {/if}

  {#snippet summary()}
    {#if active}
      <CompetitionSummary
        item={active}
        {current}
        {characters}
        {scores}
        {onrefresh}
      >
        {#snippet actions(item)}
          {@render eventActions?.(item)}
          {#if hasRunners}
            <SegmentedControl
              compact
              label="Competition history"
              options={[
                { value: 'events', label: 'Overview' },
                { value: 'runners', label: 'Runners' }
              ]}
              value={view}
              onchange={changeView}
            />
          {/if}
        {/snippet}
      </CompetitionSummary>
    {/if}
  {/snippet}

  {#if active}
    {@render report(active, summary, view === 'runners' ? runnerHistory : undefined)}
  {:else}
    <Card padding="sm">
      {#if search}
        <EmptyState
          title="No matching events"
          description="Try a different search."
          icon="search"
        />
      {:else}
        <EmptyState
          title="Report unavailable"
          description="This event is no longer available for this trainer."
          icon="trophy"
        />
      {/if}
    </Card>
  {/if}

  {#snippet runnerHistory(event: RaceResult)}
    <Card padding="sm">
      {@render summary()}
    </Card>
    {@const hasFinishes = event.runners.some((runner) => runner.finishes.length > 0)}
    <Card padding="sm">
      <div class="runner-history">
        {#if !multiple}
          <div class="runner-search">
            <TextField
              id="runner-search"
              label="Search results"
              type="search"
              hideLabel
              prefixIcon="search"
              placeholder="Find runner"
              bind:value={query}
            />
          </div>
        {/if}
        {#each runners as row}
          {@const card = runnerCard(row)}
          {@const finish = runnerFinish(row, runnerStarts(event, row, card))}
          <div class="runner-line">
            <div class="runner">
              {#if card}<Artwork
                  size="md"
                  shape="circle"
                  alt=""
                  src={umaPortrait(card)}
                />{/if}
              <div>
                <strong title={runnerName(row)}>{runnerName(row)}</strong>
                <small>
                  {#if row.style}
                    <RunningStyle style={row.style} />
                  {:else}
                    Runner
                  {/if}
                  / #{row.veteran}
                </small>
                {#if finish}
                  <small class="average">
                    Avg. finish <strong>{finish.average.toFixed(1)}</strong>
                    {#if finish.count !== row.races}({finish.count} recorded){/if}
                  </small>
                {/if}
              </div>
            </div>
            <div class="runner-wins">
              <strong>{percent(row.wins, row.races)}</strong>
              <small>
                {row.races != null ? row.wins + ' / ' + row.races + ' wins' : 'Starts unknown'}
              </small>
            </div>
            <div class="podium">
              <strong>{percent(row.wins + row.second + row.third, row.races)}</strong>
              <small>Top 3</small>
            </div>
            <div class="places">
              {#each [row.wins, row.second, row.third] as count, index}
                <span>
                  <strong>{count}</strong>
                  <small>{['1st', '2nd', '3rd'][index]}</small>
                </span>
              {/each}
            </div>
            {#if hasFinishes}
              <div class="finishes">
                {#if row.finishes.length}
                  <div
                    class="ranks"
                    aria-label="Finishing positions"
                  >
                    {#each row.finishes as rank, index}
                      <b
                        title={'Start ' + (index + 1) + ' / Place ' + rank}
                        class:win={rank === 1}
                        class:placed={rank === 2 || rank === 3}
                      >
                        {rank}
                      </b>
                    {/each}
                  </div>
                {:else}
                  <small>Finish order unavailable</small>
                {/if}
              </div>
            {/if}
            {#if onrunner}
              <Button
                variant="row-accent"
                size="sm"
                icon="enter"
                title={'Details for ' + runnerName(row)}
                ariaLabel={'Details for ' + runnerName(row)}
                onclick={() => onrunner(event, row)}
              />
            {/if}
          </div>
        {:else}
          <EmptyState
            title="No matching runners"
            icon="search"
            description="Try another runner or event."
          />
        {/each}
      </div>
    </Card>
  {/snippet}
</section>

<style>
  @import './competition-history.css';
</style>
