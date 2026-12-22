<script lang="ts">
  import { onMount } from 'svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import { HttpError } from '@/services/http/http-client';
  import type { MeetingCatalog } from '@/lib/game-data/profile/profile-catalog';
  import type { MeetingResult } from '../results';
  import { matchRecording, savedRaces, type SavedRace } from './meeting-repository';
  import { type LobbyOutcome, sameLobby } from './win-rates';

  interface Props {
    accountId: string;
    cup: MeetingResult | null;
    catalog: MeetingCatalog;
    rates: LobbyOutcome[];
    onresult: (result: LobbyOutcome) => void;
    onclose: () => void;
  }

  let { accountId, cup, catalog, rates, onresult, onclose }: Props = $props();
  const controller = new AbortController();
  const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'medium' });
  let rows = $state.raw<SavedRace[]>([]);
  let next = $state<number | null>(0);
  let loading = $state(false);
  let loadFailed = $state(false);
  let running = $state(false);
  let error = $state('');
  let message = $state('');
  let selected = $state('');
  let meeting = $state('');
  let round = $state('');
  let race = $state('');

  const available = $derived.by(() => {
    const matched = new Set(rates.map((row) => row.replayId));
    return rows.filter(
      (row) => !matched.has(row.id) && (!cup || !row.meeting || row.meeting === cup.id)
    );
  });
  const replay = $derived(available.find((row) => row.id === selected) ?? available[0]);
  const cupId = $derived(cup?.id ?? replay?.meeting ?? Number(meeting));
  const roundId = $derived(replay?.round ?? Number(round));
  const raceId = $derived(replay?.race ?? Number(race));
  const lobby = $derived({ meeting: cupId, round: roundId, race: raceId });
  const maximum = $derived(roundId === 3 ? 1 : 40);
  const taken = $derived(rates.some((row) => sameLobby(row, lobby)));
  const valid = $derived(
    cupId > 0 && roundId >= 1 && roundId <= 3 && raceId >= 1 && raceId <= maximum && !taken
  );
  const cupOptions = $derived(
    Array.from(catalog, ([id, course]) => ({ value: String(id), label: course.name })).reverse()
  );
  const raceOptions = $derived(
    Array.from({ length: maximum }, (_, i) => ({
      value: String(i + 1),
      label: 'Race ' + (i + 1),
      disabled: rates.some((row) => sameLobby(row, { meeting: cupId, round: roundId, race: i + 1 }))
    }))
  );

  async function load() {
    if (next === null || loading) return;
    const { signal } = controller;
    loading = true;
    loadFailed = false;

    try {
      const page = await savedRaces(accountId, next, signal);
      if (signal.aborted) return;

      rows = [...rows, ...page.rows];
      next = page.next;
    } catch {
      if (!signal.aborted) loadFailed = true;
    } finally {
      if (!signal.aborted) loading = false;
    }
  }

  function choose(id: string) {
    selected = id;
    meeting = '';
    round = '';
    race = '';
    error = '';
    message = '';
  }

  function explain(reason: unknown) {
    if (reason instanceof HttpError) {
      switch (reason.status) {
        case 400:
          return 'Check the cup and race. A replay needs all nine builds and the race result.';
        case 403:
          return 'Only the owner of the linked trainer can match recordings.';
        case 404:
          return 'This recording is no longer available.';
        case 409:
          return 'This recording or race is already matched. Refresh the report to see the latest results.';
        case 429:
          return 'The simulator is busy. Please try again later.';
      }
    }

    return 'Could not calculate the win rate. Try again later.';
  }

  async function calculate() {
    if (!replay || running || !valid) return;
    const { signal } = controller;
    error = '';
    message = '';
    running = true;

    try {
      const result = await matchRecording(accountId, replay.id, lobby, signal);
      if (signal.aborted) return;

      onresult(result);
      choose('');
      message = 'Round ' + result.round + ' / Race ' + result.race + ' added to the report.';
    } catch (reason) {
      if (!signal.aborted) error = explain(reason);
    } finally {
      if (!signal.aborted) running = false;
    }
  }

  onMount(() => {
    void load();
    return () => controller.abort();
  });
</script>

<Dialog
  open
  placement="top"
  compact
  title={cup ? 'Match replays / ' + cup.title : 'Match CM replays'}
  {onclose}
>
  <div class="recordings">
    {#if message}<p role="status">{message}</p>{/if}
    {#if replay}
      <p>
        Choose the race for a saved replay. The simulator runs it 1,000 times and saves the win
        count.
      </p>
      <SelectField
        id="saved-cm-replay"
        label="Recording"
        value={replay.id}
        disabled={running}
        options={available.map((row) => ({
          value: row.id,
          label: date.format(new Date(row.recorded))
        }))}
        onchange={choose}
      />
      {#if !cup}
        {#if replay.meeting}
          <strong>{catalog.get(replay.meeting)?.name ?? 'Cup ' + replay.meeting}</strong>
        {:else}
          <SelectField
            id="saved-cm-cup"
            label="Cup"
            disabled={running}
            options={[{ value: '', label: 'Choose cup' }, ...cupOptions]}
            bind:value={meeting}
          />
        {/if}
      {/if}
      <div class="lobby">
        <SelectField
          id="saved-cm-round"
          label="Round"
          value={roundId ? String(roundId) : ''}
          disabled={running || replay.round != null}
          options={[
            { value: '', label: 'Choose round' },
            { value: '1', label: 'Round 1' },
            { value: '2', label: 'Round 2' },
            { value: '3', label: 'Final' }
          ]}
          onchange={(value) => {
            round = value;
            race = value === '3' ? '1' : '';
            error = '';
          }}
        />
        <SelectField
          id="saved-cm-race"
          label="Race"
          value={raceId ? String(raceId) : ''}
          disabled={running || !roundId || replay.race != null}
          options={[{ value: '', label: 'Choose race' }, ...raceOptions]}
          onchange={(value) => {
            race = value;
            error = '';
          }}
        />
      </div>
      {#if taken}
        <p role="alert">This race is already in the comparison.</p>
      {:else if error}
        <p role="alert">{error}</p>
      {/if}
    {:else if !loading && !loadFailed}
      <p>No unmatched CM recordings found{next !== null ? ' on this page' : ''}.</p>
    {/if}
    {#if loading}<Spinner label="Checking saved recordings" />
    {:else if loadFailed}<p role="alert">Could not load recordings.</p>{/if}
  </div>
  {#snippet actions()}
    {#if next !== null && !loading}
      <Button
        size="sm"
        variant="ghost"
        disabled={running}
        onclick={load}
      >
        {loadFailed ? 'Retry' : 'Load older'}
      </Button>
    {/if}
    <Button
      size="sm"
      variant="secondary"
      onclick={onclose}
    >
      Close
    </Button>
    {#if replay}<Button
        size="sm"
        disabled={running || !valid}
        onclick={calculate}
      >
        {running ? 'Calculating...' : 'Calculate WR'}
      </Button>{/if}
  {/snippet}
</Dialog>

<style>
  .recordings {
    display: grid;
    gap: var(--space-3);
    font-size: var(--font-sm);
  }
  .lobby {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-2);
  }
  p {
    margin: 0;
    color: var(--text-secondary);
  }
  [role='alert'] {
    color: var(--accent-warning);
  }
  [role='status'] {
    color: var(--accent-success);
  }
</style>
