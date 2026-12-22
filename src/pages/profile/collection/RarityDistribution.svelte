<script lang="ts">
  import { percent } from '../records/records-data';

  interface Tier {
    rarity: number;
    label: string;
    count: number;
  }

  let { label, tiers }: { label: string; tiers: Tier[] } = $props();
  const total = $derived(tiers.reduce((sum, tier) => sum + tier.count, 0));
</script>

<div
  class="distribution"
  role="group"
  aria-label={label}
>
  {#if total > 0}
    <div
      class="bar"
      aria-hidden="true"
    >
      {#each tiers as tier}
        <i
          class="rarity-{tier.rarity}"
          style:flex-grow={tier.count}
        ></i>
      {/each}
    </div>
  {/if}
  <div class="legend">
    {#each tiers as tier}
      <span class="rarity-{tier.rarity}">
        <b>{tier.label}</b>
        <strong>{tier.count.toLocaleString()}</strong>
        <span>{percent(tier.count, total)}</span>
      </span>
    {/each}
  </div>
</div>

<style>
  @import './rarity-distribution.css';
</style>
