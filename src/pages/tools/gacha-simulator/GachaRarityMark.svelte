<script lang="ts">
  import type { GachaKind, GachaRarity } from '@/lib/gacha-simulator/gacha-draw';
  import { supportRarityIcon } from '@/lib/game-assets/art-links';

  interface Props {
    kind: GachaKind;
    rarity: GachaRarity;
    /** The emblem's edge in pixels. Stars take half of it as their type size. */
    size: number;
  }

  let { kind, rarity, size }: Props = $props();

  const SUPPORT_RARITY_NAMES = { 3: 'SSR', 2: 'SR', 1: 'R' } as const;
</script>

{#if kind === 'support'}
  <img
    class="emblem"
    src={supportRarityIcon(SUPPORT_RARITY_NAMES[rarity])}
    alt={SUPPORT_RARITY_NAMES[rarity]}
    width={size}
    height={size}
  />
{:else}
  <span
    class="stars"
    style:font-size={`${size / 2}px`}
  >
    <span aria-hidden="true">{'★'.repeat(rarity)}</span>
    <span class="sr-only">{rarity} star</span>
  </span>
{/if}

<style>
  .emblem {
    display: block;
    flex: none;
    object-fit: contain;
  }
  .stars {
    color: var(--color-gold);
    letter-spacing: -1px;
    line-height: 1;
    white-space: nowrap;
  }
</style>
