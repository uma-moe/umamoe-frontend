<script lang="ts">
  import { getAbortSignal, onDestroy } from 'svelte';
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { MeetingCatalog } from '@/lib/game-data/profile/profile-catalog';
  import { companionRepository } from '@/pages/companion/companion-repository';
  import ReplayList from '../../collection/replays/ReplayList.svelte';
  import ReplaySharePrompt from '../../collection/replays/ReplaySharePrompt.svelte';
  import { ReplaySharing } from '../../collection/replays/replay-access.svelte';
  import type { ReplayListEntry } from '../../collection/replays/replay-summary';
  import OpenHistory from '../OpenHistory.svelte';
  import RaceFields from '../RaceFields.svelte';
  import { opponentResults, type Field } from '../race-fields';
  import { teamRecord } from '../team-record';
  import MeetingAnalysis from './MeetingAnalysis.svelte';
  import MeetingReplay from './MeetingReplay.svelte';
  import type { ReplaySource } from './meeting-replay';
  import { readFinishes, recentRecordings, recordedResults } from './recorded-results';

  interface Props {
    accountId: string;
    characters: ReadonlyMap<number, CharacterData>;
    catalog: MeetingCatalog;
    onmatch?: () => void;
    onrefresh: () => void;
    roundsUnavailable: boolean;
  }

  let { accountId, characters, catalog, onmatch, onrefresh, roundsUnavailable }: Props = $props();

  let history = $state.raw<{ meeting: number | null; fields: Field[] }>();
  let watching = $state.raw<ReplaySource & { title?: string }>();

  let sortKey = $state('recorded');
  let sortDirection = $state<'ascending' | 'descending'>('descending');
  let reading = $state.raw<AbortController>();
  let progress = $state(0);
  let checked = $state.raw<Map<string, ReplayListEntry>>();
  let failed = $state(0);

  const outcomes = new Map<string, never>();
  const sharing = $derived(new ReplaySharing(accountId));
  const prefs = $derived(
    companionRepository.getPrefs(accountId, getAbortSignal()).then((value) => {
      if (value?.account_id !== accountId || typeof value.sync_cm_results !== 'boolean')
        throw new Error('Invalid sync settings.');
      return value.sync_cm_results;
    })
  );
  const request = $derived(recentRecordings(accountId, getAbortSignal()));

  const localRecord = $derived.by(() => {
    if (!history) return null;
    const { recorded, losses } = opponentResults(history.fields);
    return teamRecord(recorded - losses, losses);
  });

  async function checkFinishes(rows: ReplayListEntry[]) {
    if (reading || !rows.length) return;

    const controller = new AbortController();
    reading = controller;
    progress = 0;
    failed = 0;

    try {
      const result = await readFinishes({
        rows,
        accountId,
        characters,
        signal: controller.signal,
        onprogress: (count) => (progress = count)
      });
      if (controller.signal.aborted) return;

      checked = new Map([...(checked ?? []), ...result.results]);
      failed = result.failed;
    } catch {
      if (!controller.signal.aborted) failed = rows.length;
    } finally {
      if (reading === controller) reading = undefined;
    }
  }

  onDestroy(() => reading?.abort());
</script>

{#snippet controls()}
  <OpenHistory
    {accountId}
    onopen={(archive) => (history = archive)}
  />
  <Button
    size="sm"
    variant="secondary"
    icon="play"
    href={'/profile/' + accountId + '/replays?source=cm'}
  >
    View CM replays
  </Button>
  {#if onmatch}
    <Button
      size="sm"
      variant="secondary"
      icon="connect"
      onclick={onmatch}
    >
      Match replays
    </Button>
  {/if}
{/snippet}

{#snippet refresh()}
  <IconButton
    size="sm"
    icon="refresh"
    label="Refresh"
    title="Refresh CM results"
    onclick={onrefresh}
  />
{/snippet}

{#snippet syncHelp(title: string)}
  <header>
    <h3>{title}</h3>
    {@render refresh()}
  </header>
  {#await prefs then sync}
    {#if !sync}
      <p>
        Champions Meeting results sync is off for this trainer. <a href="/companion/sync">
          Sync settings
        </a>
      </p>
    {:else}
      <p>Open the current round in the game with Companion running, then refresh.</p>
    {/if}
  {:catch}
    <p>
      Could not check CM sync. <a href="/companion/sync">Sync settings</a>
    </p>
  {/await}
  <p>
    Open <strong>race-history.json</strong>
    from your cup folder in Documents / uma-moe / cm. The file stays in this browser.
  </p>
  <footer>{@render controls()}</footer>
{/snippet}

{#if history}
  {@const cup = history.meeting == null ? undefined : catalog.get(history.meeting)}
  <header>
    <h3>{cup?.name ?? 'Champions Meeting'}</h3>
    <span>Local history</span>
    {#if localRecord}
      <strong>{localRecord.rate} WR</strong>
      <span>{localRecord.label}</span>
    {/if}
    <Button
      size="sm"
      variant="secondary"
      icon="close"
      onclick={() => (history = undefined)}
    >
      Close file
    </Button>
  </header>
  <RaceFields
    fields={history.fields}
    rounds={[]}
    lookupCard={() => undefined}
    {accountId}
    {characters}
    meeting={history.meeting ?? 0}
    canImport={false}
    onwatch={(race) => (watching = { ...race, title: cup?.name })}
  />
{:else}
  <Card padding="sm">
    <section aria-label="CM recordings">
      {#await request}
        <Spinner
          centered
          showLabel
          label="Looking for CM recordings"
        />
      {:then recordings}
        {#if recordings.length}
          {@const rows = recordings.map((row) => checked?.get(row.replay_id) ?? row)}
          {@const { record, missing } = recordedResults(rows)}
          <header>
            <h3>Recent CM replays</h3>
            {#if record}
              <strong>{record.rate} WR</strong>
              <span>{record.label}</span>
            {/if}
            <span>{record?.races ?? 0} of {rows.length} results known</span>
            {#if missing.length && (!checked || failed)}
              <Button
                size="sm"
                variant="secondary"
                icon="search"
                loading={!!reading}
                title="Read the original replays in this browser to check your team's placements."
                onclick={() => checkFinishes(missing)}
              >
                {#if reading}
                  Reading {progress} / {missing.length}
                {:else if failed}
                  Retry finishes
                {:else}
                  Read finishes
                {/if}
              </Button>
            {/if}
            <MeetingAnalysis
              {accountId}
              {characters}
              replayIds={rows.map((entry) => entry.replay_id).reverse()}
              title="Recent CM replays"
            />
            {@render refresh()}
          </header>
          {#if checked && missing.length && !reading}
            <p role="status">
              {#if failed}{failed} could not be opened.{/if}
              {#if missing.length > failed}Your team's finish could not be verified in {missing.length -
                  failed}
                {missing.length - failed === 1 ? 'recording' : 'recordings'}.{/if}
            </p>
          {/if}
          <ReplayList
            {rows}
            {sharing}
            meetings={catalog}
            {characters}
            {outcomes}
            open={(replayId, title) => (watching = { replayId, title })}
            bind:sortKey
            bind:sortDirection
          />
          <footer>
            <span>Results from saved replays only.</span>
            {#await prefs then sync}
              {#if !sync}
                <a href="/companion/sync">CM sync is off</a>
              {/if}
            {:catch}
              <a href="/companion/sync">Check CM sync</a>
            {/await}
            {@render controls()}
          </footer>
        {:else}
          {@render syncHelp(
            roundsUnavailable ? 'No saved CM replays' : 'No CM rounds or replays synced'
          )}
        {/if}
      {:catch}
        {@render syncHelp('Could not load CM recordings')}
      {/await}
    </section>
  </Card>
  <ReplaySharePrompt {sharing} />
{/if}

{#if watching}
  <MeetingReplay
    {accountId}
    {characters}
    race={watching}
    onclose={() => (watching = undefined)}
  />
{/if}

<style>
  @import './meeting-recordings.css';
</style>
