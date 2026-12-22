<script lang="ts">
  import { getAbortSignal } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import AppPage from '@/layouts/AppPage.svelte';
  import { loadCharacters } from '@/lib/game-data/characters';
  import { router } from '@/routes/router';
  import { HttpError } from '@/services/http/http-client';
  import RecordedReplay from './RecordedReplay.svelte';
  import { getSharedReplay } from './replay-sharing';

  let attempt = $state(0);
  const request = $derived.by(() => {
    attempt;
    const shareId = router.route.params.shareId ?? '';
    return load(shareId, getAbortSignal());
  });

  async function load(shareId: string, signal: AbortSignal) {
    const [shared, characters] = await Promise.all([
      getSharedReplay(shareId, signal),
      loadCharacters()
    ]);

    return { shared, characters };
  }
</script>

<svelte:head>
  <title>Shared replay - uma.moe</title>
  <meta
    name="robots"
    content="noindex"
  />
</svelte:head>

<AppPage
  routeId="race-analysis"
  title="Shared replay"
  width="wide"
  adsEnabled={false}
  heading={false}
>
  {#await request}
    <Spinner
      centered
      label="Loading shared replay"
    />
  {:then result}
    {#key result.shared}
      <RecordedReplay
        shared={result.shared}
        characters={result.characters}
      />
    {/key}
  {:catch error}
    {#if error instanceof HttpError && [401, 403, 404].includes(error.status)}
      <EmptyState
        icon="lock"
        title="Replay unavailable"
        description="This replay is private or has been removed."
      />
    {:else}
      <EmptyState
        icon="warning"
        title="Could not load the shared replay"
      >
        {#snippet actions()}
          <Button
            size="sm"
            variant="secondary"
            icon="refresh"
            onclick={() => attempt++}
          >
            Retry
          </Button>
        {/snippet}
      </EmptyState>
    {/if}
  {/await}
</AppPage>
