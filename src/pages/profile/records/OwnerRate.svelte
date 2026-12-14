<script lang="ts">
  import { ownerRate, type Population } from './collection-progress';
  let { population, id }: { population: Population; id: number } = $props();
  const ownership = $derived(ownerRate(population, id));
</script>

{#if ownership}
  <span
    class="ownership"
    title={ownership.label}
    aria-label={ownership.label}
  >
    <strong>{ownership.rate}</strong>
    <span>{ownership.count}</span>
  </span>
{/if}

<style>
  .ownership {
    display: grid;
    text-align: right;
    min-width: 48px;
    font-variant-numeric: tabular-nums;
    color: var(--color-text-muted);
    font-size: var(--font-xs);
  }
  strong {
    color: var(--color-accent);
  }
</style>
