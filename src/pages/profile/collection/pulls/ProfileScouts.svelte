<script lang="ts">
  import { getAbortSignal } from 'svelte';
  import { recordsRepository } from '../../records/records-repository';
  import type { CharacterData } from '@/lib/game-data/characters';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Button from '@/components/controls/Button.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import RecordError from '../../records/RecordError.svelte';
  import { loadPullCatalog, loadPulls } from './pull-data';
  import PullTracker from './PullTracker.svelte';

  let {
    accountId,
    characters
  }: { accountId: string; characters: ReadonlyMap<number, CharacterData> } = $props();
  let attempt = $state(0);
  let luckAttempt = $state(0);
  const request = $derived.by(() => {
    attempt;
    return Promise.all([loadPulls(accountId, getAbortSignal()), loadPullCatalog(characters)]);
  });

  const luck = $derived.by(() => {
    attempt;
    luckAttempt;
    return recordsRepository.luck(accountId, 'pulls', getAbortSignal()).then(
      (samples) => ({ available: true, samples }),
      () => ({ available: false, samples: [] })
    );
  });
</script>

{#await request}
  <Spinner
    centered
    label="Loading pull history"
  />
{:then [data, catalog]}
  {#if !data.total}
    <EmptyState
      title="No pulls synced yet"
      icon="star"
      description="Sync your scout history in Companion to see your trainees and support cards."
    >
      {#snippet actions()}<Button
          size="sm"
          variant="secondary"
          href="/companion/sync"
        >
          Open Companion sync
        </Button>{/snippet}
    </EmptyState>
  {:else}
    <PullTracker
      {data}
      {catalog}
      {luck}
      retry={() => luckAttempt++}
      reload={() => attempt++}
    />
  {/if}
{:catch error}
  <RecordError
    {error}
    retry={() => attempt++}
  />
{/await}
