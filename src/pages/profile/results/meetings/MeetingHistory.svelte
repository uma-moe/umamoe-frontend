<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Card from '@/components/cards/Card.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { CompetitionPhase, MeetingCatalog } from '@/lib/game-data/profile/profile-catalog';
  import type { Runner } from '../../records/records-data';
  import { loadCmScores } from '../cm-scores.svelte';
  import {
    activeCompetitions,
    activePhase,
    competitionTime,
    reportProgress
  } from '../competition-progress';
  import { nextLobby } from './race-forecast';
  import CupWinOdds from './CupWinOdds.svelte';
  import CompetitionHistory from '../CompetitionHistory.svelte';
  import RaceFields from '../RaceFields.svelte';
  import { meetingResults, type MeetingResult, type RaceResult } from '../results';
  import { winRates } from './meeting-repository';
  import { createMoodDraws } from './mood-draws.svelte';
  import {
    cupMoods,
    meetingFields,
    mostUnexpected,
    replayFor,
    sameLobby,
    type Lobby,
    type LobbyOutcome,
    type MoodMode
  } from './win-rates';
  import MeetingAnalysis from './MeetingAnalysis.svelte';
  import MeetingReplay from './MeetingReplay.svelte';
  import type { MeetingReplayRef } from './meeting-replay';
  import SavedRaces from './SavedRaces.svelte';
  import MeetingComparison from './MeetingComparison.svelte';

  interface Props {
    phases: CompetitionPhase[];
    onrefresh: (event: number) => void;
    isOwner: boolean;
    accountId: string;
    characters: ReadonlyMap<number, CharacterData>;
    meetings: MeetingResult[];
    catalog: MeetingCatalog;
    runnerName: (r: Runner) => string;
    runnerCard: (r: Runner) => number | undefined;
    veteranCards: ReadonlyMap<number, number>;
    runnerStats: Snippet<[RaceResult]>;
    onrunner: (event: RaceResult, runner: Runner) => void;
    initialEventId?: number;
    reportEventId?: number;
  }

  let {
    isOwner,
    phases,
    onrefresh,
    accountId,
    characters,
    meetings,
    catalog,
    runnerName,
    runnerCard,
    runnerStats,
    onrunner,
    veteranCards,
    initialEventId,
    reportEventId
  }: Props = $props();
  let rates = $state.raw<LobbyOutcome[]>([]);
  let loadState = $state<'loading' | 'ready' | 'error'>('loading');
  let retry = $state(0);
  let selectedLobby = $state<Lobby>();
  let matching = $state<MeetingResult | null>();
  let watching = $state.raw<MeetingReplayRef>();
  let preferredMood = $state<MoodMode>('dealt');
  const moodDraws = createMoodDraws(() => accountId, addResult);
  const scores = loadCmScores(() => true);
  const items = $derived.by(() => {
    const savedCups = Array.from(new Set(rates.map((row) => row.meeting))).filter(
      (id) => !meetings.some((item) => item.id === id)
    );
    if (!savedCups.length) return meetings;

    return [
      ...meetings,
      ...meetingResults([], [], catalog, {
        uploads: savedCups,
        region: meetings[0]?.meeting.region
      })
    ].sort((a, b) => b.id - a.id);
  });

  const current = $derived(activeCompetitions(phases, 'cm', $competitionTime));

  function livePhase(item: MeetingResult) {
    if (reportProgress(item).finished) return undefined;

    return activePhase(current, item.id, item.meeting.region)?.phase;
  }

  function runnerReport(item: RaceResult, runner: Runner) {
    const outcomes = rates.filter((row) => row.meeting === item.id);
    const moods = cupMoods(outcomes, preferredMood);
    onrunner({ ...item, fields: meetingFields(item.fields, outcomes, moods.mode) }, runner);
  }

  function addResult(result: LobbyOutcome) {
    rates = [...rates.filter((row) => !sameLobby(row, result)), result].sort(
      (a, b) => a.round - b.round || a.race - b.race
    );
  }

  $effect(() => {
    retry;
    meetings;
    const beforeRefresh = untrack(() => rates);
    const controller = new AbortController();
    const signal = controller.signal;
    if (untrack(() => loadState) === 'error') loadState = 'loading';
    winRates(accountId, signal).then(
      (response) => {
        if (signal.aborted) return;
        // A newly matched race or completed mood draw may have overtaken the refresh.
        if (rates !== beforeRefresh) {
          retry++;
          return;
        }

        rates = response;
        loadState = 'ready';
      },
      () => {
        if (!signal.aborted) loadState = 'error';
      }
    );
    return () => controller.abort();
  });
</script>

{#snippet offline()}
  {#if loadState === 'error'}
    <div
      class="offline"
      role="status"
    >
      Calculated WR unavailable
      <Button
        variant="ghost"
        size="sm"
        icon="refresh"
        onclick={() => retry++}
      >
        Retry
      </Button>
    </div>
  {/if}
{/snippet}

{#if !items.length && reportEventId === undefined}
  {#if loadState === 'loading'}<p role="status">Checking uploaded races...</p>
  {:else}
    <Card padding="sm">
      <EmptyState
        title={isOwner ? 'No CM rounds synced' : 'No meetings recorded'}
        icon="trophy"
        description={isOwner
          ? 'Companion syncs completed races from the current round. Older races may be saved as replays.'
          : 'No Champions Meeting results have been shared.'}
      >
        {#snippet actions()}
          {#if isOwner}
            <Button
              size="sm"
              variant="secondary"
              icon="play"
              href={'/profile/' + accountId + '/replays?source=cm'}
            >
              View CM replays
            </Button>
          {/if}
          {#if isOwner && loadState === 'ready'}
            <Button
              size="sm"
              variant="secondary"
              onclick={() => (matching = null)}
            >
              Match replays
            </Button>
          {/if}
        {/snippet}
      </EmptyState>
      {@render offline()}
    </Card>
  {/if}
{:else}
  <CompetitionHistory
    {items}
    {scores}
    {phases}
    {onrefresh}
    {characters}
    {runnerName}
    {runnerCard}
    onrunner={runnerReport}
    {reportEventId}
    {initialEventId}
  >
    {#snippet actions(item)}
      {#if item.kind === 'cm'}
        {@const outcomes = rates.filter((row) => row.meeting === item.id)}
        {@const fullyMatched = item.record && outcomes.length === item.record.races}
        {@const replays = outcomes.flatMap((row) => {
          const replay = replayFor(row);
          return replay ? [replay] : [];
        })}
        {#if replays.length}
          {#key item.id}
            <MeetingAnalysis
              {accountId}
              {characters}
              races={replays}
              title={item.title}
            />
          {/key}
        {/if}
        {#if isOwner && loadState === 'ready' && !fullyMatched}
          <Button
            size="sm"
            variant="secondary"
            onclick={() => (matching = item)}
          >
            Match replays
          </Button>
        {/if}
      {/if}
    {/snippet}
    {#snippet report(item)}
      {#if item.kind === 'cm'}
        {@const outcomes = rates.filter((row) => row.meeting === item.id)}
        {@const moods = cupMoods(outcomes, preferredMood)}
        {@const fields = meetingFields(item.fields, outcomes, moods.mode)}
        {@const phase = livePhase(item)}
        {@const upcoming =
          isOwner && loadState === 'ready'
            ? nextLobby({
                account: accountId,
                meeting: item.id,
                region: item.meeting.region,
                phase,
                rounds: item.rounds,
                outcomes
              })
            : undefined}
        {@render offline()}
        {#if loadState === 'loading'}
          <small role="status">Loading win rates...</small>
        {:else if outcomes.length}
          <MeetingComparison
            {outcomes}
            {moods}
            draws={isOwner ? moodDraws : undefined}
            onmood={(mode) => (preferredMood = mode)}
            {fields}
            record={item.record}
            {phase}
            {upcoming}
            {accountId}
            {characters}
            bind:selection={selectedLobby}
            onwatch={(race) => (watching = { ...race, title: item.title })}
          />
        {:else if phase}
          <CupWinOdds
            {characters}
            {outcomes}
            {moods}
            {phase}
            {upcoming}
            record={item.record}
            onmood={(mode) => (preferredMood = mode)}
          />
        {/if}

        {#if item.runners.length}
          {@render runnerStats({ ...item, fields })}
        {/if}
        {#if fields.length || item.rounds.length || isOwner}
          {#key item.id}
            <RaceFields
              bind:lobby={
                () =>
                  selectedLobby?.meeting === item.id
                    ? selectedLobby
                    : mostUnexpected(outcomes, moods.mode),
                (value) => (selectedLobby = value)
              }
              {fields}
              rounds={item.rounds}
              totalRaces={item.record?.races}
              lookupCard={(veteran) =>
                item.runners.find((r) => r.veteran === veteran)?.card ?? veteranCards.get(veteran)}
              {accountId}
              {characters}
              meeting={item.id}
              canImport={isOwner}
              onwatch={(race) => (watching = { ...race, title: item.title })}
            />
          {/key}
        {/if}
      {/if}
    {/snippet}
  </CompetitionHistory>
{/if}

{#if watching}
  <MeetingReplay
    {accountId}
    {characters}
    race={watching}
    onclose={() => (watching = undefined)}
  />
{/if}

{#if matching !== undefined && isOwner}
  <SavedRaces
    {accountId}
    {catalog}
    {rates}
    cup={matching}
    onclose={() => (matching = undefined)}
    onresult={addResult}
  />
{/if}

<style>
  @import './meeting-history.css';
</style>
