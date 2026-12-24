<script lang="ts">
  import { untrack } from 'svelte';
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
  import { mergeMeetingFields } from '../race-fields';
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
    type MoodView
  } from './win-rates';
  import MeetingPerformance from './MeetingPerformance.svelte';
  import { meetingFinal } from './final/meeting-final';
  import MeetingFinal from './final/MeetingFinal.svelte';
  import MeetingReplays from './MeetingReplays.svelte';
  import MeetingAnalysis from './MeetingAnalysis.svelte';
  import { RaceLauncher } from '../../collection/replays/race-launcher.svelte';
  import MeetingRecordings from './MeetingRecordings.svelte';
  import SavedRaces from './SavedRaces.svelte';
  import MeetingComparison from './MeetingComparison.svelte';

  interface Props {
    phases: CompetitionPhase[];
    onrefresh: (event: number) => void;
    reload: () => void;
    roundsUnavailable: boolean;
    isOwner: boolean;
    teamName: string;
    accountId: string;
    characters: ReadonlyMap<number, CharacterData>;
    meetings: MeetingResult[];
    catalog: MeetingCatalog;
    runnerName: (r: Runner) => string;
    runnerCard: (r: Runner) => number | undefined;
    veteranCards: ReadonlyMap<number, number>;
    onrunner: (event: RaceResult, runner: Runner) => void;
    initialEventId?: number;
    reportEventId?: number;
  }

  let {
    isOwner,
    phases,
    onrefresh,
    reload,
    roundsUnavailable,
    teamName,
    accountId,
    characters,
    meetings,
    catalog,
    runnerName,
    runnerCard,
    onrunner,
    veteranCards,
    initialEventId,
    reportEventId
  }: Props = $props();
  let rates = $state.raw<LobbyOutcome[]>([]);
  let loadState = $state<'loading' | 'ready' | 'error'>('loading');
  let retry = $state(0);
  let selectedLobby = $state<Lobby>();
  let raceHistory = $state<RaceFields>();
  let matching = $state<MeetingResult | null>();
  const launcher = new RaceLauncher();
  let preferredMood = $state<MoodView>('dealt');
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

  function selectOdds(lobby: Lobby | undefined) {
    selectedLobby = lobby;
    if (lobby) raceHistory?.revealLobby(lobby);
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
  {#if loadState === 'loading'}
    <p role="status">Checking uploaded races...</p>
  {:else if isOwner}
    {#key accountId}
      <MeetingRecordings
        {accountId}
        {characters}
        {catalog}
        {roundsUnavailable}
        onrefresh={reload}
        onmatch={loadState === 'ready' ? () => (matching = null) : undefined}
      />
    {/key}
  {:else}
    <Card padding="sm">
      <EmptyState
        title="No meetings recorded"
        icon="trophy"
        description="No Champions Meeting results have been shared."
      />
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
    onrunner={isOwner ? onrunner : undefined}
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
    {#snippet report(item, summary, runnerHistory)}
      {#if item.kind === 'cm'}
        {#key item.id}
          <MeetingReplays
            {accountId}
            {isOwner}
            {characters}
            {catalog}
            meeting={item}
            showAdditional={!runnerHistory}
            outcomes={rates.filter((row) => row.meeting === item.id)}
          >
            {#snippet children(outcomes, recordings, overview)}
              {@const moods = cupMoods(outcomes, preferredMood)}
              {@const recorded = recordings.length
                ? mergeMeetingFields([item.fields, recordings])
                : item.fields}
              {@const fields = meetingFields(recorded, outcomes, moods.mode)}
              {@const event = { ...item, fields }}
              {#if runnerHistory}
                {@render runnerHistory(event)}
              {:else}
                {@const final = meetingFinal({ meeting: event, outcomes, overview })}
                {@const onlyFinal = final?.field != null && fields.length === 1}
                {@const phase = final ? undefined : livePhase(item)}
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
                <Card padding="sm">
                  {@render summary()}
                </Card>
                {#snippet performance()}
                  <MeetingPerformance
                    {isOwner}
                    {teamName}
                    meeting={event}
                    {characters}
                    {runnerName}
                    {runnerCard}
                    onrunner={isOwner ? onrunner : undefined}
                    lookupCard={(veteran) =>
                      item.runners.find((r) => r.veteran === veteran)?.card ??
                      veteranCards.get(veteran)}
                  />
                {/snippet}
                {@render offline()}
                {#if loadState === 'loading'}
                  <small role="status">Loading win rates...</small>
                {:else if outcomes.length}
                  <MeetingComparison
                    {teamName}
                    {performance}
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
                    inlineLineup={raceHistory?.hasLocalHistory()}
                    bind:selection={() => selectedLobby, selectOdds}
                    onwatch={(race) => launcher.meeting(race, accountId, characters)}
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

                {#if loadState === 'loading' || !outcomes.length}
                  {@render performance()}
                {/if}
                {#if final}
                  <MeetingFinal
                    result={final}
                    {teamName}
                    {characters}
                    {catalog}
                    {accountId}
                    showTeams={!onlyFinal || !isOwner}
                    onwatch={(race) => launcher.meeting(race, accountId, characters)}
                  />
                {/if}
                {#if launcher.error}
                  <p role="alert">{launcher.error}</p>
                {/if}
                {#if isOwner || (fields.length && !onlyFinal)}
                  <RaceFields
                    {teamName}
                    bind:this={raceHistory}
                    bind:lobby={
                      () =>
                        selectedLobby?.meeting === item.id
                          ? selectedLobby
                          : mostUnexpected(
                              moods.sample.filter((row) => row.detailsVisible),
                              moods.mode
                            ),
                      (value) => (selectedLobby = value)
                    }
                    {fields}
                    rounds={item.rounds}
                    totalRaces={item.record?.races}
                    {accountId}
                    {characters}
                    meeting={item.id}
                    canImport={isOwner}
                    onwatch={(race) => launcher.meeting(race, accountId, characters)}
                  />
                {/if}
              {/if}
            {/snippet}
          </MeetingReplays>
        {/key}
      {/if}
    {/snippet}
  </CompetitionHistory>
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
