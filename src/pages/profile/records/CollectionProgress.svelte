<script lang="ts">
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Button from '@/components/controls/Button.svelte';
  import { percent } from './records-data';
  import type { OwnershipFilter, Population } from './collection-progress';

  interface Props {
    summary: { owned: number; total: number };
    population: Population;
    retry: () => void;
    filter: OwnershipFilter;
    change: (filter: OwnershipFilter) => void;
    awards?: boolean;
  }

  let { summary, population, retry, filter, change, awards = false }: Props = $props();
  const ownedLabel = $derived(awards ? 'Earned' : 'Owned');
</script>

<div class="progress-summary">
  <div class="completion">
    <strong>{summary.owned} / {summary.total}</strong>
    <progress
      aria-label="Catalog progress"
      value={summary.owned}
      max={summary.total || 1}
    ></progress>
    <span>{percent(summary.owned, summary.total)}</span>
  </div>
  <SegmentedControl
    compact
    label="Collection filter"
    options={[
      { value: 'owned', label: ownedLabel },
      { value: 'missing', label: 'Missing ' + (summary.total - summary.owned) },
      { value: 'all', label: 'All' }
    ]}
    value={filter}
    onchange={(value) => {
      if (value === 'all' || value === 'missing' || value === 'owned') change(value);
    }}
  />
</div>
<div class="sample">
  <span>{awards ? 'Global catalog and synced awards' : 'Regional catalog and synced cards'}</span>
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
  .progress-summary,
  .completion,
  .sample {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--font-sm);
    font-variant-numeric: tabular-nums;
  }
  .progress-summary,
  .sample {
    justify-content: space-between;
    flex-wrap: wrap;
    margin-bottom: var(--space-2);
  }
  .completion {
    flex: 1 1 190px;
    max-width: 440px;
    white-space: nowrap;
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
    font-size: var(--font-xs);
    gap: var(--space-1);
  }
  @media (max-width: 520px) {
    .completion {
      flex-basis: 100%;
      max-width: none;
    }
    .sample > span:first-child {
      display: none;
    }
  }
</style>
