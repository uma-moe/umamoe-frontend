<script lang="ts">
  import { itemIcon } from '@/lib/game-assets/art-links';
  import { availableCrystals, type PlanProjection } from '@/lib/carat-planner/carat-planner';
  import Icon from '@/components/Icon.svelte';

  interface CrystalBalance {
    item: number;
    rarity: 'SSR' | 'SR';
    crystals: number;
    shards: number;
  }

  let { projection }: { projection: PlanProjection } = $props();

  const balances = $derived(projection.balances);
  const paidShortfall = $derived(projection.requiredPaidJewels);
  const totalShortfall = $derived(projection.totalShortfallJewels);
</script>

{#snippet crystalBalance({ item, rarity, crystals, shards }: CrystalBalance)}
  <span class="crystal">
    <img
      src={itemIcon(item)}
      alt=""
    />
    <b>{rarity}</b>
    <strong>{availableCrystals(crystals, shards)}</strong>
    <small>({Math.trunc(Math.max(0, shards)) % 20}/20)</small>
  </span>
{/snippet}

<div
  class="overview"
  role="group"
  aria-label="Projection summary"
>
  <div
    class="funding"
    class:short={totalShortfall > 0}
  >
    <Icon
      name={totalShortfall > 0 ? 'warning' : 'check'}
      size={19}
    />
    <span>
      {#if paidShortfall > 0}
        <strong>{paidShortfall.toLocaleString()}</strong>
        <small>Requires paid Carats</small>
        {#if totalShortfall > paidShortfall}
          <small>
            Plus {(totalShortfall - paidShortfall).toLocaleString()} for regular banners
          </small>
        {/if}
      {:else if totalShortfall > 0}
        <strong>{totalShortfall.toLocaleString()}</strong>
        <small>Carats short in total</small>
      {:else}
        <strong>Funded</strong>
        <small>Plan status</small>
      {/if}
    </span>
  </div>
  <div>
    <Icon
      name="diamond"
      size={18}
    />
    <span>
      <strong>{balances.freeJewels.toLocaleString()}</strong>
      <small>Free Carats left</small>
      {#if balances.paidJewels > 0}
        <small>{balances.paidJewels.toLocaleString()} paid left</small>
      {/if}
    </span>
  </div>
  <div>
    <Icon
      name="ticket"
      size={18}
    />
    <span>
      <strong>{(balances.umaTickets + balances.supportTickets).toLocaleString()}</strong>
      <small>Tickets left</small>
    </span>
  </div>
  <div
    class="crystals"
    role="group"
    aria-label="Uncap crystals"
    title="Uncap Crystals and shards toward the next crystal. Every 20 shards makes one crystal."
  >
    {@render crystalBalance({
      item: 144,
      rarity: 'SSR',
      crystals: balances.rainbowFullCrystals,
      shards: balances.rainbowCrystals
    })}
    {@render crystalBalance({
      item: 145,
      rarity: 'SR',
      crystals: balances.goldFullCrystals,
      shards: balances.goldCrystals
    })}
  </div>
  <div>
    <Icon
      name="timeline"
      size={18}
    />
    <span>
      <strong>{projection.plannedPulls.toLocaleString()}</strong>
      <small>Planned pulls</small>
    </span>
  </div>
</div>

<style>
  @import './planner-projection-summary.css';
</style>
