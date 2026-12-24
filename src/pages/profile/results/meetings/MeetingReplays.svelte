<script lang="ts">
  import { getAbortSignal, type Snippet } from 'svelte';
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { MeetingCatalog } from '@/lib/game-data/profile/profile-catalog';
  import { HttpError } from '@/services/http/http-client';
  import ReplayList from '../../collection/replays/ReplayList.svelte';
  import { publicReplays } from '../../collection/replays/public-replays';
  import type { ReplayListEntry } from '../../collection/replays/replay-summary';
  import type { Field } from '../race-fields';
  import type { MeetingResult } from '../results';
  import { linkMeetingReplays } from './public-meeting';
  import { separateFinalReplay } from './final/meeting-final';
  import type { LobbyOutcome } from './win-rates';

  interface Props {
    meeting: MeetingResult;
    accountId: string;
    isOwner: boolean;
    catalog: MeetingCatalog;
    characters: ReadonlyMap<number, CharacterData>;
    showAdditional: boolean;
    outcomes: LobbyOutcome[];
    children: Snippet<[LobbyOutcome[], Field[], ReplayListEntry | undefined]>;
  }

  let {
    meeting,
    accountId,
    isOwner,
    catalog,
    characters,
    outcomes,
    showAdditional,
    children
  }: Props = $props();

  let attempt = $state(0);
  let rows = $state.raw<ReplayListEntry[]>([]);
  let loadState = $state<'loading' | 'ready' | 'error'>('ready');
  let sortKey = $state('recorded');
  let sortDirection = $state<'ascending' | 'descending'>('ascending');
  const linked = $derived(linkMeetingReplays(outcomes, rows));
  const replays = $derived(separateFinalReplay(linked.additional, linked.outcomes));

  $effect(() => {
    attempt;
    rows = [];
    if (isOwner) {
      loadState = 'ready';
      return;
    }

    const signal = getAbortSignal();
    const id = meeting.id;
    loadState = 'loading';
    publicReplays({ accountId, meeting: id, source: '', offset: 0, limit: 200, signal }).then(
      (page) => {
        if (signal.aborted) return;

        rows = page.filter(
          (row) =>
            row.cm_id === id && (row.race_kind === 'cm' || row.race_kind === 'champions_meeting')
        );
        loadState = 'ready';
      },
      (error: unknown) => {
        if (signal.aborted) return;

        loadState =
          error instanceof HttpError && [403, 404].includes(error.status) ? 'ready' : 'error';
      }
    );
  });
</script>

{@render children(linked.outcomes, linked.recordings, replays.overview)}

{#if showAdditional && replays.additional.length}
  <Card padding="sm">
    <h3>Public replays</h3>
    <ReplayList
      rows={replays.additional}
      meetings={catalog}
      {characters}
      cupView
      bind:sortKey
      bind:sortDirection
    />
  </Card>
{:else if loadState === 'error'}
  <div role="status">
    Public replays unavailable
    <Button
      size="sm"
      variant="ghost"
      icon="refresh"
      onclick={() => attempt++}
    >
      Retry
    </Button>
  </div>
{:else if loadState === 'loading'}
  <small role="status">Loading public replays...</small>
{/if}

<style>
  h3 {
    font-size: var(--font-md);
    margin: 0 0 var(--space-2);
  }
  [role='status'] {
    color: var(--text-secondary);
    font-size: var(--font-xs);
  }
</style>
