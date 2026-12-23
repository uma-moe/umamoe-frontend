<script lang="ts">
  import type { CollectionViewer } from '../collection-access';
  import { getAbortSignal } from 'svelte';
  import { recordsRepository } from '../../records/records-repository';
  import type { CharacterData } from '@/lib/game-data/characters';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import RecordError from '../../records/RecordError.svelte';
  import { loadPullCatalog, loadPulls } from './pull-data';
  import PullTracker from './PullTracker.svelte';

  let {
    accountId,
    viewer,
    characters
  }: {
    viewer: CollectionViewer;
    accountId: string;
    characters: ReadonlyMap<number, CharacterData>;
  } = $props();
  let attempt = $state(0);
  let luckAttempt = $state(0);
  const request = $derived.by(() => {
    attempt;
    return Promise.all([
      loadPulls(accountId, getAbortSignal(), viewer),
      loadPullCatalog(characters)
    ]);
  });

  const luck = $derived.by(() => {
    attempt;
    luckAttempt;
    return recordsRepository.pullComparison(accountId, getAbortSignal(), viewer).then(
      (result) => ({ available: true, ...result }),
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
  <PullTracker
    {data}
    {catalog}
    {luck}
    retry={() => luckAttempt++}
    reload={() => attempt++}
  />
{:catch error}
  <RecordError
    {error}
    retry={() => attempt++}
  />
{/await}
