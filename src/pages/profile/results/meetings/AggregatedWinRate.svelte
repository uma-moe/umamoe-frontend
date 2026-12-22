<script lang="ts">
  import Dialog from '@/components/overlays/Dialog.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import MeetingComparison from './MeetingComparison.svelte';
  import MeetingReplay from './MeetingReplay.svelte';
  import type { MeetingReplayRef } from './meeting-replay';
  import CupWinOdds from './CupWinOdds.svelte';
  import { createMoodDraws } from './mood-draws.svelte';
  import type { TeamRecord } from '../team-record';
  import { winRates } from './meeting-repository';
  import {
    cupMoods,
    meetingFields,
    sameLobby,
    type LobbyOutcome,
    type MoodMode
  } from './win-rates';

  let {
    title,
    event,
    phase,
    record,
    account,
    characters = new Map(),
    onclose
  }: {
    title: string;
    event: number;
    phase?: number;
    record: TeamRecord | null;
    account: string;
    characters?: ReadonlyMap<number, CharacterData>;
    onclose: () => void;
  } = $props();

  type FeedState =
    { kind: 'loading' } | { kind: 'ready'; rows: LobbyOutcome[] } | { kind: 'error' };

  let watching = $state.raw<MeetingReplayRef>();
  let retry = $state(0);
  let feed = $state.raw<FeedState>({ kind: 'loading' });
  let preferredMood = $state<MoodMode>('dealt');
  const feedDraws = createMoodDraws(
    () => account,
    (result) => {
      if (feed.kind !== 'ready') return;

      const rows = feed.rows.map((row) => (sameLobby(row, result) ? result : row));
      feed = { kind: 'ready', rows };
    }
  );

  $effect(() => {
    if (!account) return;

    retry;
    const controller = new AbortController();
    const { signal } = controller;
    feed = { kind: 'loading' };
    winRates(account, signal, event).then(
      (rows) => {
        if (!signal.aborted) feed = { kind: 'ready', rows };
      },
      () => {
        if (!signal.aborted) feed = { kind: 'error' };
      }
    );

    return () => controller.abort();
  });
</script>

{#snippet comparison(rows: LobbyOutcome[])}
  {@const matched = rows.filter((row) => row.meeting === event)}
  {@const moods = cupMoods(matched, preferredMood)}
  {#if matched.length}
    <MeetingComparison
      outcomes={matched}
      {moods}
      draws={feedDraws}
      onmood={(mode) => (preferredMood = mode)}
      {record}
      {phase}
      full
      {characters}
      accountId={account}
      fields={meetingFields([], matched, moods.mode)}
      onwatch={(race) => (watching = { ...race, title })}
    />
  {:else}
    <CupWinOdds
      outcomes={matched}
      {moods}
      {characters}
      {record}
      {phase}
      onmood={(mode) => (preferredMood = mode)}
      full
    />
    <p>No matched races yet. Calculated WR and win odds need race simulations.</p>
  {/if}
{/snippet}

<Dialog
  open
  title="Aggregated WR"
  compact
  placement="top"
  maxWidth="1160px"
  {onclose}
>
  <div class="aggregate">
    <div class="cup">
      <strong>{title}</strong>
      {#if record}
        <span>{record.label}</span>
        <strong>{record.rate} WR</strong>
      {/if}
    </div>
    {#if feed.kind === 'ready'}
      {@render comparison(feed.rows)}
    {:else if feed.kind === 'loading'}
      <Spinner
        centered
        label="Loading win rates"
      />
    {:else}
      <div
        class="scope"
        role="status"
      >
        Calculated WR unavailable
        <Button
          size="sm"
          variant="secondary"
          icon="refresh"
          onclick={() => retry++}
        >
          Retry
        </Button>
      </div>
    {/if}
  </div>
</Dialog>

{#if watching}
  <MeetingReplay
    accountId={account}
    {characters}
    race={watching}
    onclose={() => (watching = undefined)}
  />
{/if}

<style>
  .aggregate {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
    font-size: var(--font-sm);
    font-variant-numeric: tabular-nums;
    container-type: inline-size;
  }
  .cup,
  .scope {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex-wrap: wrap;
  }
  .cup strong:first-child {
    margin-right: auto;
  }
  .cup strong {
    font-size: var(--font-lg);
  }
  span,
  p {
    color: var(--text-secondary);
  }
  @container (max-width: 630px) {
    .cup strong:first-child {
      flex-basis: 100%;
    }
  }
</style>
