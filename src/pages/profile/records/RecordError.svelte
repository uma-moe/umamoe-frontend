<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import { HttpError } from '@/services/http/http-client';
  let { error, retry }: { error: unknown; retry: () => void } = $props();
</script>

{#if error instanceof HttpError && error.status === 403}
  <EmptyState
    icon="lock"
    title="Not sharing"
    description="This trainer is not sharing this section."
  />
{:else}
  <EmptyState
    icon="warning"
    title="Records unavailable"
    description="Could not load this trainer’s records."
  >
    {#snippet actions()}
      <Button
        variant="secondary"
        size="sm"
        icon="refresh"
        onclick={retry}
      >
        Retry
      </Button>
    {/snippet}
  </EmptyState>
{/if}
