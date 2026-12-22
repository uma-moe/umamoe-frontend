<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import { percent } from './records-data';
  import type { Population } from './collection-progress';

  interface Props {
    summary: { owned: number; total: number };
    population: Population;
    retry: () => void;
  }

  let { summary, population, retry }: Props = $props();
</script>

<div class="completion">
  <strong>{summary.owned} / {summary.total}</strong>
  <progress
    aria-label="Catalog progress"
    value={summary.owned}
    max={summary.total || 1}
  ></progress>
  <span>{percent(summary.owned, summary.total)}</span>
</div>
<div class="sample">
  {#if population.status === 'ready'}
    <span>Ownership across {population.trainers.toLocaleString('en-US')} synced trainers</span>
  {:else if population.status === 'loading'}
    <span>Loading ownership rates...</span>
  {:else if population.status === 'small'}
    <span>Rates need 10 synced trainers</span>
  {:else}
    <span>
      Rates unavailable <Button
        size="sm"
        variant="ghost"
        onclick={retry}
      >
        Retry
      </Button>
    </span>
  {/if}
</div>

<style>
  .completion,
  .sample {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--font-xs);
    white-space: nowrap;
  }
  .completion {
    flex: 1 1 190px;
    max-width: 440px;
  }
  progress {
    flex: 1;
    min-width: 48px;
    height: 6px;
    border-radius: var(--radius-sm);
    accent-color: var(--color-accent);
  }
  progress::-webkit-progress-bar {
    background: var(--border-primary);
    border-radius: var(--radius-sm);
  }
  progress::-webkit-progress-value {
    background: var(--color-accent);
    border-radius: var(--radius-sm);
  }
  .sample {
    color: var(--color-text-muted);
  }
  @media (max-width: 520px) {
    .completion {
      flex-basis: 100%;
      max-width: none;
    }
  }
</style>
