<script
  lang="ts"
  module
>
  import type { GachaRarity } from '@/lib/gacha-simulator/gacha-draw';

  export interface GachaPickup {
    id: number;
    name: string;
    thumbImage: string;
    rarity: GachaRarity;
  }
</script>

<script lang="ts">
  import type { GachaKind } from '@/lib/gacha-simulator/gacha-draw';
  import GachaRarityMark from './GachaRarityMark.svelte';

  interface Props {
    pickup: GachaPickup;
    kind: GachaKind;
    value: string;
    /** Greys the value out, for a pickup that has nothing to show yet. */
    muted?: boolean;
  }

  let { pickup, kind, value, muted = false }: Props = $props();
</script>

<li>
  <img
    class="art"
    src={pickup.thumbImage}
    alt=""
    loading="lazy"
  />
  <span class="rarity">
    <GachaRarityMark
      {kind}
      rarity={pickup.rarity}
      size={26}
    />
  </span>
  <span
    class="name"
    title={pickup.name}
  >
    {pickup.name}
  </span>
  <b class:muted>{value}</b>
</li>

<style>
  li {
    min-width: 0;
    min-height: 38px;
    display: grid;
    grid-template-columns: 32px 28px minmax(0, 1fr) auto;
    align-items: center;
    gap: 8px;
    padding-block: 3px;
  }
  li:not(:first-child) {
    border-top: 1px solid var(--border-subtle);
  }
  .art {
    width: 32px;
    height: 32px;
    display: block;
    object-fit: cover;
    object-position: top center;
    border-radius: var(--radius-xs);
    background: var(--surface-2);
  }
  .rarity {
    display: flex;
    justify-content: center;
  }
  .name {
    min-width: 0;
    overflow: hidden;
    font-size: var(--font-xs);
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  b {
    color: var(--color-accent);
    font-size: var(--font-xs);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  b.muted {
    color: var(--text-muted);
    font-weight: 600;
  }
  @media (min-width: 768px) {
    .name,
    b {
      font-size: var(--font-sm);
    }
  }
</style>
