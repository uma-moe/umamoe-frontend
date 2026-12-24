<script lang="ts">
  import { trainerDisplayName } from '@/lib/profile/trainer-name';
  import { getAbortSignal } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import RunnerPerformance from './runners/RunnerPerformance.svelte';
  import RunnerReport from './runners/RunnerReport.svelte';
  import Card from '@/components/cards/Card.svelte';
  import MeetingHistory from './meetings/MeetingHistory.svelte';
  import LeagueRaces from './leagues/LeagueRaces.svelte';
  import LeagueExtra from './leagues/LeagueExtra.svelte';
  import RaceFields from './RaceFields.svelte';
  import { loadCompetition, type CompetitionResults } from './load-competition';
  import EventHistory from './EventHistory.svelte';
  import CompetitionHistory from './CompetitionHistory.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { ProfileResponse } from '../profile-repository';
  import type { Runner } from '../records/records-data';
  import { recordsRepository } from '../records/records-repository';
  import RecordError from '../records/RecordError.svelte';
  import type { RaceResult } from './results';

  interface Props {
    isOwner: boolean;
    accountId: string;
    mode: 'cm' | 'loh' | 'events';
    characters: ReadonlyMap<number, CharacterData>;
    profile: ProfileResponse;
    initialEventId?: number;
    reportEventId?: number;
    tracker?: { results: CompetitionResults; refresh: () => void };
  }

  let {
    isOwner,
    accountId,
    mode,
    characters,
    profile,
    initialEventId,
    reportEventId,
    tracker
  }: Props = $props();
  let attempt = $state(0);
  let refreshed = $state<{ mode: Props['mode']; event: number }>();
  let selected = $state.raw<{ event: RaceResult; runner: Runner }>();

  const teamName = $derived(isOwner ? 'You' : trainerDisplayName(profile.trainer.name, accountId));
  const currentEventId = $derived(refreshed?.mode === mode ? refreshed.event : initialEventId);
  const request = $derived.by(() => {
    attempt;
    return tracker?.results ?? load(mode, accountId);
  });
  const veteranCards = $derived.by(() => {
    const cards = new Map<number, number>();
    for (const veteran of profile.veterans ?? []) {
      if (veteran.trained_chara_id != null && veteran.card_id != null) {
        cards.set(veteran.trained_chara_id, veteran.card_id);
      }
    }

    return cards;
  });

  async function load(section: Props['mode'], id: string) {
    if (section === 'events') {
      return { kind: 'events' as const, events: await recordsRepository.events(id) };
    }

    const ownCM = section === 'cm' && isOwner && profile.trainer.account_id === id;
    const ownerRounds = ownCM ? (profile.highlights?.meetings ?? []) : undefined;
    return loadCompetition(section, id, { signal: getAbortSignal(), ownerRounds });
  }

  function retryResults() {
    if (tracker) return tracker.refresh();

    attempt++;
  }

  function refresh(event: number) {
    if (tracker) return tracker.refresh();

    refreshed = { mode, event };
    attempt++;
  }

  const canInspectRunner = $derived(isOwner || mode !== 'cm');

  function onrunner(event: RaceResult, runner: Runner) {
    if (!canInspectRunner) return;

    selected = { event, runner };
  }

  function runnerCard(runner: Runner) {
    return runner.card ?? veteranCards.get(runner.veteran) ?? undefined;
  }

  function runnerName(runner: Runner) {
    const card = runnerCard(runner);
    if (!card) return 'Veteran #' + runner.veteran;

    return characters.get(card)?.name ?? 'Uma #' + card;
  }
</script>

{#await request}
  <Spinner
    centered
    label="Loading results"
  />
{:then data}
  {@const calendarError = data.kind !== 'events' && data.unavailable && !tracker}
  {@const runnerError = data.kind === 'meetings' && data.runnersUnavailable}
  {@const snapshot = data.kind === 'meetings' && data.source === 'profile'}
  {@const roundError = data.kind === 'meetings' && data.source === 'unavailable'}
  {#if calendarError || runnerError || snapshot || roundError}
    <div
      class="results-error"
      role="status"
    >
      {#if calendarError}
        Event calendar unavailable
      {/if}
      {#if snapshot}
        Showing the last rounds saved on your profile
      {:else if roundError}
        Round results unavailable
      {/if}
      {#if runnerError}
        Runner stats unavailable
      {/if}
      <Button
        variant="ghost"
        size="sm"
        icon="refresh"
        onclick={retryResults}
      >
        Retry
      </Button>
    </div>
  {/if}
  {#if data.kind === 'events'}
    <EventHistory eventRows={data.events} />
  {:else if data.kind === 'meetings'}
    <MeetingHistory
      {teamName}
      reload={retryResults}
      roundsUnavailable={data.source === 'unavailable'}
      {isOwner}
      {accountId}
      {characters}
      initialEventId={currentEventId}
      phases={data.phases}
      onrefresh={refresh}
      {reportEventId}
      catalog={data.catalog}
      meetings={data.items}
      {runnerName}
      {runnerCard}
      {onrunner}
      {veteranCards}
    />
  {:else if !data.items.length && reportEventId === undefined}
    <Card padding="sm">
      <EmptyState
        icon="trophy"
        description="Placements and runner results will appear here after syncing."
        title="No results synced yet"
      />
    </Card>
  {:else}
    {#key mode}
      <CompetitionHistory
        items={data.items}
        {runnerName}
        {runnerCard}
        {onrunner}
        {characters}
        initialEventId={currentEventId}
        phases={data.phases}
        onrefresh={refresh}
        {reportEventId}
      >
        {#snippet report(item, summary, runnerHistory)}
          {#if runnerHistory}
            {@render runnerHistory(item)}
          {:else}
            <Card padding="sm">
              {@render summary()}
            </Card>
            {#if item.kind === 'loh' && item.league?.extra}
              <LeagueExtra
                result={item.league.extra}
                {teamName}
                {accountId}
                {characters}
              />
            {/if}
            {#if item.runners.length}
              <Card padding="sm">
                <RunnerPerformance
                  event={item}
                  {runnerName}
                  {runnerCard}
                  {onrunner}
                />
              </Card>
            {/if}
            {#key item.id}
              <LeagueRaces
                runners={item.runners}
                {runnerName}
                {runnerCard}
              />
            {/key}
            {#if item.fields.length}
              {#key item.id}
                <RaceFields
                  league
                  {teamName}
                  fields={item.fields}
                  totalRaces={item.record?.races}
                  rounds={item.rounds}
                  {accountId}
                  {characters}
                  meeting={item.id}
                  canImport={false}
                />
              {/key}
            {/if}
          {/if}
        {/snippet}
      </CompetitionHistory>
    {/key}
  {/if}
{:catch error}
  <Card padding="sm">
    <RecordError
      {error}
      retry={retryResults}
    />
  </Card>
{/await}

{#if selected && canInspectRunner}
  {@const { event, runner } = selected}
  <RunnerReport
    {event}
    {runner}
    {accountId}
    {characters}
    card={runnerCard(runner)}
    name={runnerName(runner)}
    veteran={profile.veterans?.find(
      (row) =>
        row.trained_chara_id === runner.veteran &&
        (runner.card == null || runner.card === row.card_id)
    )}
    onclose={() => (selected = undefined)}
  />
{/if}

<style>
  @import './profile-results.css';
</style>
