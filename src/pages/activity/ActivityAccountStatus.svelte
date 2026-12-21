<script lang="ts">
  import type { ActivityScore } from '@/lib/activity/activity-types';
  import Badge from '@/components/Badge.svelte';

  let { score }: { score: ActivityScore } = $props();
</script>

{#if score.is_banned || score.is_abandoned}
  <span class="account-status">
    {#if score.is_banned}
      <Badge tone="warning">Banned/deleted</Badge>
    {/if}
    {#if score.is_abandoned}
      <Badge>Inactive 14d+</Badge>
    {/if}
  </span>
{/if}

<style>
  .account-status {
    display: inline-flex;
    gap: var(--space-1);
    flex-wrap: wrap;
  }

  .account-status :global(.badge) {
    padding: 2px 6px;
    min-height: 18px;
    font-weight: 600;
    background: var(--surface-3);
    white-space: nowrap;
  }

  .account-status :global(.badge--warning) {
    background: var(--color-warning-soft);
  }
</style>
