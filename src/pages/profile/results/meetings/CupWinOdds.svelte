<script lang="ts">
  import type { CharacterData } from '@/lib/game-data/characters';
  import RaceStandings from '../RaceStandings.svelte';
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import SessionKpis from '@/pages/competitive/sessions/SessionKpis.svelte';
  import {
    compareWins,
    comparisonKpis,
    signed,
    type CupMoods,
    type LobbyOutcome,
    type MoodMode
  } from './win-rates';
  import type { SessionKpi } from '@/pages/competitive/sessions/session-kpis';
  import { cupForecast, type RaceForecast, type UpcomingRace } from './race-forecast';
  import type { TeamRecord } from '../team-record';
  import type { MoodDraws } from './mood-draws.svelte';
  import MatchupLineup from './MatchupLineup.svelte';
  import { createMatchupForecast } from './matchup-forecast.svelte';
  import WinDistribution from './WinDistribution.svelte';

  let {
    outcomes,
    moods,
    record,
    phase,
    upcoming,
    characters,
    full = false,
    onmood,
    draws
  }: {
    outcomes: LobbyOutcome[];
    moods: CupMoods;
    record?: TeamRecord | null;
    phase?: number;
    upcoming?: UpcomingRace;
    characters: ReadonlyMap<number, CharacterData>;
    full?: boolean;
    onmood: (mode: MoodMode) => void;
    draws?: MoodDraws;
  } = $props();

  const matchup = createMatchupForecast(() => upcoming);
  const overviewId = $props.id();
  let expandedCup = $state<number>();
  let container = $state<HTMLDivElement>();
  const total = $derived(record?.races);
  const projection = $derived(cupForecast({ phase, record, outcomes }));
  const summary = $derived(compareWins(outcomes, moods.mode));
  const cup = $derived(outcomes[0]?.meeting);
  const status = $derived(draws?.status);

  const expanded = $derived(cup != null && expandedCup === cup);
  const wide = $derived(full || expanded);
  const metricLabel = $derived(wide ? 'Matched win rates' : 'Matched races');
  const tiles = $derived.by(() => {
    const kpis = summary ? comparisonKpis(summary) : [];
    if (projection) {
      const tile = forecastTile(projection);
      kpis.push(projection.target === 'next' ? matchup.tile(tile) : tile);
    }

    return kpis;
  });

  function forecastTile({ target, wins, races, rate }: RaceForecast): SessionKpi {
    const live = target === 'next';
    const history = live ? 'synced' : 'matched';
    let detail = races ? wins + 'W / ' + (races - wins) + 'L so far' : 'Equal teams';
    if (!live) {
      detail = target.round === 3 ? 'Before final' : 'Before R' + target.round + ' #' + target.race;
    }

    return {
      id: 'forecast',
      label: live ? 'Next race WR' : 'Pre-race WR',
      value: rate,
      detail,
      description:
        `This estimate uses earlier ${history} races in this cup (${wins}W / ${races - wins}L). ` +
        'It starts with one win per team, then adds the recorded results. The matchup, moods and gates are unknown.'
    };
  }

  function toggleAggregate(event: MouseEvent) {
    if (event.currentTarget instanceof HTMLButtonElement) {
      event.currentTarget.focus({ preventScroll: true });
    }

    expandedCup = expanded ? undefined : cup;
  }

  function collapse(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || !expanded) return;
    if (!(event.target instanceof Element) || !container?.contains(event.target)) return;

    expandedCup = undefined;
    container.querySelector<HTMLButtonElement>('.aggregate-toggle button')?.focus();
  }

  function selectMood(value: string) {
    if (value === 'captured' || value === 'dealt') onmood(value);
  }
</script>

<svelte:window onkeydown={collapse} />

{#if tiles.length}
  <div
    class="forecast"
    bind:this={container}
    class:full={wide}
  >
    {#if summary}
      <div class="controls">
        <SegmentedControl
          label="Simulation moods"
          compact
          options={[
            { value: 'dealt', label: 'Random moods', short: 'Random', disabled: !moods.paired },
            { value: 'captured', label: 'Recorded moods', short: 'Recorded' }
          ]}
          value={moods.mode}
          onchange={selectMood}
        />
        <InspectPopover label="How mood draws work">
          {#snippet trigger()}<InfoIcon />{/snippet}
          <div class="help">
            <strong>1,000 simulations per race and mood setting</strong>
            <p>
              Random moods give each runner a fresh draw in each qualifying simulation. Recorded
              moods use the mood each runner had in that race. The lineup, gates and course stay the
              same. Finals always use recorded moods.
            </p>
            <p>
              Mood effect is recorded WR minus random WR. A positive value means the recorded moods
              favored your team. Small differences can come from simulation noise. Older races use a
              new set of seeds if the original simulation seeds were unavailable.
            </p>
            <p>
              Both views use the same matched races. Win totals combine their individual
              probabilities, assuming independent races.
            </p>
          </div>
        </InspectPopover>
        {#if moods.moodGap != null}
          <div class="mood-detail">
            <span
              class="mode-summary"
              aria-live="polite"
            >
              {moods.mode === 'dealt'
                ? 'New moods each simulation.'
                : 'Each runner keeps their original mood.'}
              {#if outcomes.some((row) => row.round === 3)}
                Finals use recorded moods.
              {:else}
                <span class="gates">Gates stay fixed.</span>
              {/if}
            </span>
            <span class="effect">
              <span>Recorded mood effect</span>
              <strong
                class:positive={moods.moodGap > 0}
                class:negative={moods.moodGap < 0}
              >
                {signed(moods.moodGap)} pp
              </strong>
            </span>
          </div>
        {:else if !moods.qualifying}
          <span>Finals use recorded moods.</span>
        {:else if draws && status?.kind === 'running' && status.meeting === cup}
          <span role="status">Drawing moods {status.completed} / {status.total}</span>
          <Button
            size="sm"
            variant="secondary"
            onclick={draws.cancel}
          >
            Stop
          </Button>
        {:else}
          {#if status?.kind === 'failed' && status.meeting === cup}
            <span role="alert">{status.message}</span>
          {:else}
            <span>
              {#if moods.pending.length}
                {moods.missing}
                {moods.missing === 1 ? 'race needs' : 'races need'} mood draws
              {:else}
                Mood draws unavailable for {moods.missing}
                {moods.missing === 1 ? 'race' : 'races'}
              {/if}
            </span>
          {/if}
          {#if draws && moods.pending.length}
            <Button
              size="sm"
              variant="secondary"
              disabled={status?.kind === 'running'}
              onclick={() => draws.calculate(moods.pending)}
            >
              {status?.kind === 'failed' && status.meeting === cup
                ? 'Retry mood draws'
                : 'Calculate mood draws'}
            </Button>
          {/if}
        {/if}
        {#if full || (expanded && total !== summary.races)}
          <span class="coverage">
            {summary.races}{total && total >= summary.races ? ' of ' + total : ''} with simulations
          </span>
        {/if}
        {#if !full}
          <div class="aggregate-toggle">
            <Button
              size="sm"
              variant="secondary"
              ariaExpanded={expanded}
              ariaControls={overviewId}
              icon="chart"
              onclick={toggleAggregate}
            >
              {expanded ? 'Collapse' : 'Aggregated WR'}
            </Button>
          </div>
        {/if}
      </div>
    {/if}
    <div
      id={overviewId}
      class="overview"
      class:solo={!summary}
      class:owner={upcoming != null}
    >
      <SessionKpis
        label={summary ? metricLabel : 'Race forecast'}
        kpis={tiles}
      />
      {#if summary}
        {#key cup}
          <WinDistribution
            {summary}
            full={wide}
          />
        {/key}
      {/if}
    </div>
    {#if upcoming}
      <span
        class="sr-only"
        role="status"
      >
        {#if matchup.status.kind === 'running'}
          Simulating the upcoming matchup
        {:else if matchup.status.kind === 'ready'}
          Matchup win rate {tiles.at(-1)?.value}
        {/if}
      </span>
    {/if}
    {#if upcoming && matchup.field}
      <Card padding="sm">
        <section
          class="live"
          aria-label="Upcoming teams"
        >
          <strong>Upcoming matchup</strong>
          <RaceStandings
            teamsOnly
            accountId={upcoming.account}
            {characters}
            race={matchup.field}
            name={(card) => characters.get(card)?.name ?? 'Uma #' + card}
          />
        </section>
      </Card>
    {/if}
    {#if upcoming && matchup.dialog}
      <MatchupLineup
        race={upcoming}
        onsubmit={matchup.simulate}
        onclose={matchup.close}
      />
    {/if}
    {#if matchup.status.kind === 'invalid'}
      <div
        class="controls"
        role="alert"
      >
        Could not read the Companion lineup. Showing the cup estimate.
      </div>
    {:else if matchup.status.kind === 'failed'}
      {@const { message } = matchup.status}
      <div
        class="controls"
        role="alert"
      >
        {message}
        <Button
          size="sm"
          variant="secondary"
          onclick={matchup.retry}
        >
          Retry
        </Button>
      </div>
    {/if}
  </div>
{/if}

<style>
  @import './cup-win-odds.css';
</style>
