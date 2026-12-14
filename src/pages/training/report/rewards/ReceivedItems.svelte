<script lang="ts">
  import Artwork from '@/components/game/Artwork.svelte';
  import { itemIcon } from '@/lib/game-assets/art-links';
  import { type RewardResult, itemLabel } from './receipts';
  let { rows }: { rows: RewardResult[] } = $props();
  const totals = $derived.by(() => {
    const items = new Map<number, number>();
    for (const row of rows)
      for (const [id, n] of row.items) items.set(id, (items.get(id) ?? 0) + n);
    return items;
  });
</script>

<div class="items">
  {#each totals as [id, n]}
    <span>
      <Artwork
        src={itemIcon(id)}
        size="xs"
        alt=""
      />{itemLabel(id)}
      <b>×{n.toLocaleString('en-US')}</b>
    </span>
  {:else}
    <span>No items received</span>
  {/each}
</div>

<style>
  .items,
  span {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    min-width: 0;
    gap: 4px 12px;
    font-size: var(--font-xs);
  }
  span {
    flex-wrap: nowrap;
    gap: 4px;
    overflow-wrap: anywhere;
  }
  span :global(.art) {
    flex: none;
  }
  b {
    color: var(--color-text);
    white-space: nowrap;
  }
</style>
