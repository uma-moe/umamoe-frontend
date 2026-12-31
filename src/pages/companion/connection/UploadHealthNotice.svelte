<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import { dismissUploads, retryUploads } from './umapyon-uploads-client';
  import { summarizeUploadHealth, type UploadHealth } from './upload-health';

  interface Props {
    health: UploadHealth | null;
    origin?: string;
    fetcher?: typeof fetch;
    onUpdated?: (health: UploadHealth) => void;
  }

  let { health, origin, fetcher, onUpdated }: Props = $props();

  let busyAction = $state<'retry' | 'dismiss' | null>(null);
  let actionError = $state('');

  const summary = $derived(summarizeUploadHealth(health));

  async function handleRetry(): Promise<void> {
    if (busyAction) return;

    busyAction = 'retry';
    actionError = '';
    try {
      const result = await retryUploads(undefined, { origin, fetcher });
      if (!result) {
        actionError = 'Could not reach Umapyon to retry uploads.';
        return;
      }

      onUpdated?.(result.health);
    } finally {
      busyAction = null;
    }
  }

  async function handleDismiss(): Promise<void> {
    if (busyAction) return;

    busyAction = 'dismiss';
    actionError = '';
    try {
      const result = await dismissUploads(undefined, { origin, fetcher });
      if (!result) {
        actionError = 'Could not reach Umapyon to dismiss notices.';
        return;
      }

      onUpdated?.(result.health);
    } finally {
      busyAction = null;
    }
  }
</script>

{#if summary}
  <Banner
    title={summary.title}
    tone="warning"
    reportable={false}
  >
    {#each summary.details as detail (detail)}
      <p>{detail}</p>
    {/each}

    {#if summary.items.length > 0}
      <ul class="problem-list">
        {#each summary.items as item (item.seq)}
          <li>
            <span class="problem-kind">{item.kindLabel}</span>
            <span class="problem-reason">{item.detail}</span>
          </li>
        {/each}
        {#if summary.overflowCount > 0}
          <li class="problem-more">and {summary.overflowCount} more</li>
        {/if}
      </ul>
    {/if}

    {#if actionError}
      <p
        class="action-error"
        role="alert"
      >
        {actionError}
      </p>
    {/if}

    {#if summary.canRetry || summary.canDismiss}
      <div class="actions">
        {#if summary.canRetry}
          <Button
            variant="primary"
            size="sm"
            loading={busyAction === 'retry'}
            disabled={busyAction !== null}
            onclick={() => void handleRetry()}
          >
            Retry
          </Button>
        {/if}
        {#if summary.canDismiss}
          <Button
            variant="secondary"
            size="sm"
            loading={busyAction === 'dismiss'}
            disabled={busyAction !== null}
            onclick={() => void handleDismiss()}
          >
            Dismiss
          </Button>
        {/if}
      </div>
    {/if}
  </Banner>
{/if}

<style>
  p {
    margin: var(--space-1) 0 0;
  }

  .problem-list {
    list-style: none;
    margin: var(--space-2) 0 0;
    padding: 0;
    display: grid;
    gap: var(--space-1);
    font-size: var(--font-xs);
  }

  .problem-list li {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-1) var(--space-2);
  }

  .problem-kind {
    font-weight: 700;
    white-space: nowrap;
  }

  .problem-reason {
    opacity: 0.9;
  }

  .problem-more {
    opacity: 0.8;
  }

  .action-error {
    font-size: var(--font-xs);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }
</style>
