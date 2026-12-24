<script lang="ts">
  import { onMount } from 'svelte';
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import { loadCharacters } from '@/lib/game-data/characters';
  import { HttpError } from '@/services/http/http-client';
  import { profileRepository } from '@/pages/profile/profile-repository';
  import RecordError from '@/pages/profile/records/RecordError.svelte';
  import ProfileResults from '@/pages/profile/results/ProfileResults.svelte';
  import {
    loadCompetition,
    type CompetitionResults
  } from '@/pages/profile/results/load-competition';
  import {
    competitionTime,
    phaseLabel,
    scheduleTime
  } from '@/pages/profile/results/competition-progress';
  import { meetingResults } from '@/pages/profile/results/results';
  import type { Competition } from '../competition';
  import { eventSchedule, remainingTime, stageResult } from './event-schedule';

  let { kind, accountId }: { kind: Competition; accountId: string } = $props();

  let results = $state.raw<CompetitionResults>();
  let error = $state.raw<unknown>();
  let checking = $state(false);
  let checked = $state(0);
  let historyId = $state('');
  let retry = $state(0);
  let request: AbortController | undefined;

  const resources = $derived.by(() => {
    retry;
    return Promise.all([profileRepository.loadCurrent(accountId), loadCharacters()]);
  });
  const calendar = $derived(results && eventSchedule(results, $competitionTime));
  const now = $derived(calendar?.current);
  const event = $derived(now?.id ?? (historyId ? Number(historyId) : undefined));
  const logsHref = $derived.by(() => {
    const params = new URLSearchParams();
    if (event) params.set('event', String(event));
    if (kind === 'cm' && calendar?.region === 'jp') params.set('region', 'jp');

    return '/logs/' + kind + (params.size ? '?' + params : '');
  });
  const item = $derived(results?.items.find((row) => row.id === event));
  const tracker = $derived.by(() => {
    if (!results || !event) return;
    if (item) return { results, refresh };
    if (results.kind !== 'meetings' || !now) return;
    return {
      results: {
        ...results,
        items: meetingResults([], [], results.catalog, { uploads: [event], region: now.region })
      },
      refresh
    };
  });
  const checkedAt = $derived(
    new Date(checked).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  );

  async function refresh() {
    if (request) return;

    const controller = new AbortController();
    request = controller;
    checking = true;

    try {
      const updated = await loadCompetition(kind, accountId, { signal: controller.signal });
      if (controller.signal.aborted) return;

      results = updated;
      checked = Date.now();
      error = undefined;
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (reason instanceof HttpError && [401, 403].includes(reason.status)) results = undefined;

      error = reason;
    } finally {
      checking = false;
      request = undefined;
    }
  }

  onMount(() => {
    void refresh();

    function checkForRaces() {
      if (document.hidden || Date.now() - checked < 55000) return;
      void refresh();
    }

    const timer = setInterval(checkForRaces, 60000);
    document.addEventListener('visibilitychange', checkForRaces);

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', checkForRaces);
      request?.abort();
    };
  });
</script>

{#if results && calendar}
  {@const upcoming = calendar.next}
  {@const phases = calendar.stages}
  <Card padding="sm">
    <section aria-label="Event schedule">
      <div class="toolbar">
        {#if now}
          <strong title={'Ends ' + scheduleTime(now.end + 1)}>
            {phaseLabel(kind, now.phase)} ends in {remainingTime(now.end + 1 - $competitionTime)}
          </strong>
        {:else if upcoming}
          <strong>{phaseLabel(kind, upcoming.phase)} starts {scheduleTime(upcoming.start)}</strong>
        {:else}
          <strong>
            {results.unavailable ? 'Event schedule' : 'No active event on the calendar'}
          </strong>
        {/if}
        <span class="region">{calendar.region.toUpperCase()}</span>
        <span
          class="checked"
          role="status"
          title="Checks for new results every minute while this page is visible"
        >
          {checking ? 'Checking...' : 'Checked ' + checkedAt}
        </span>
        <Button
          size="sm"
          variant="secondary"
          icon="users"
          href={logsHref}
        >
          {event ? 'Event logs' : 'Community'}
        </Button>
        {#if !tracker}
          <IconButton
            variant="toolbar"
            icon="refresh"
            label="Refresh results"
            size="sm"
            disabled={checking}
            onclick={refresh}
          />
        {/if}
      </div>
      {#if phases.length > 1}
        <ol>
          {#each phases as phase}
            {@const actual = stageResult(results, phase)}
            {@const future = phase.start > $competitionTime}
            <li
              class:active={phase === now}
              aria-current={phase === now ? 'step' : undefined}
            >
              <span>{phaseLabel(kind, phase.phase)}</span>
              <small>
                {#if actual}
                  {actual}
                {:else if future}
                  {scheduleTime(phase.start)}
                {:else if phase === now}
                  In progress
                {:else}
                  Ended
                {/if}
              </small>
            </li>
          {/each}
        </ol>
      {/if}
      {#if !now && results.items.length}
        <div class="follow">
          <SelectField
            id="track-past-event"
            label="Follow a synced event"
            bind:value={historyId}
            options={[
              { value: '', label: 'Choose event' },
              ...results.items.map((row) => ({ value: String(row.id), label: row.title }))
            ]}
          />
        </div>
      {/if}
      {#if error || results.unavailable}
        <div
          class="notice"
          role="status"
        >
          {error
            ? 'Refresh failed. Showing the last synced results.'
            : 'Could not check the event schedule.'}
          <Button
            variant="secondary"
            size="sm"
            disabled={checking}
            onclick={refresh}
          >
            Retry
          </Button>
        </div>
      {:else if now && !item}
        <div
          class="notice"
          role="status"
        >
          {kind === 'cm'
            ? 'Waiting for your first synced race.'
            : 'Waiting for League of Heroes #' + now.id + ' results.'}
          <Button
            variant="secondary"
            size="sm"
            href="/companion/sync"
          >
            Check sync
          </Button>
        </div>
      {/if}
    </section>
  </Card>
  {#if tracker && event}
    {#await resources}
      <Spinner
        centered
        label="Loading trainer"
      />
    {:then [profile, characters]}
      {#key event}
        <ProfileResults
          mode={kind}
          isOwner
          {accountId}
          {characters}
          {profile}
          reportEventId={event}
          {tracker}
        />
      {/key}
    {:catch reason}
      <RecordError
        error={reason}
        retry={() => retry++}
      />
    {/await}
  {/if}
{:else if error && !checking}
  <RecordError
    {error}
    retry={refresh}
  />
{:else}
  <Spinner
    centered
    label="Checking event results"
  />
{/if}

<style>
  @import './event-tracker.css';
</style>
