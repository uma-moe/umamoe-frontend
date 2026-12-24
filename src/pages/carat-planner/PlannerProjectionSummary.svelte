<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { PlannerIncomeProjection } from './income/planner-income-edits';
  import { itemIcon } from '@/lib/game-assets/art-links';
  import { availableCrystals, type PlanProjection } from '@/lib/carat-planner/carat-planner';
  import Icon from '@/components/Icon.svelte';

  interface CrystalBalance {
    item: number;
    rarity: 'SSR' | 'SR';
    crystals: number;
    shards: number;
  }

  interface Props {
    projection: PlanProjection;
    startingCarats: number;
    income: PlannerIncomeProjection;
    lastPull: string;
    loading: boolean;
    expanded: boolean;
    children: Snippet;
  }

  let { projection, startingCarats, income, lastPull, loading, expanded, children }: Props =
    $props();

  const shortDate = $derived(
    new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
      new Date(income.through + 'T00:00:00Z')
    )
  );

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
    class="budget"
    class:preview={income.preview}
  >
    <div class="figures">
      <div>
        <strong>{startingCarats.toLocaleString('en-US')}</strong>
        <small>Starting Carats</small>
      </div>
      <div class="income">
        <strong>
          {#if loading}
            -
          {:else}
            {income.carats.toLocaleString('en-US', { signDisplay: 'exceptZero' })}
          {/if}
        </strong>
        <small>
          {#if income.preview}
            30-day income preview
          {:else}
            Income by
            <time
              datetime={income.through}
              title={lastPull}
            >
              <span class="full-date">{lastPull}</span>
              <span class="short-date">{shortDate}</span>
            </time>
          {/if}
        </small>
      </div>
      {#if !income.preview}
        <div>
          <strong>{projection.plannedPulls.toLocaleString('en-US')}</strong>
          <small>Planned pulls</small>
        </div>
      {/if}
    </div>
    {#if !income.preview}
      <div
        class="funding"
        class:short={totalShortfall > 0}
      >
        {#if loading}
          <small>Updating budget…</small>
        {:else if totalShortfall > 0}
          <Icon
            name="warning"
            size={17}
          />
          <span>
            <strong>{totalShortfall.toLocaleString('en-US')}</strong>
            <small>Carats short in total</small>
            {#if paidShortfall > 0}
              <small class="paid">Includes {paidShortfall.toLocaleString('en-US')} paid</small>
            {/if}
          </span>
        {:else}
          <Icon
            name="check"
            size={17}
          />
          <span>
            <strong>{balances.freeJewels.toLocaleString('en-US')}</strong>
            <small>Free Carats left</small>
            {#if balances.paidJewels > 0}
              <small class="paid">{balances.paidJewels.toLocaleString('en-US')} paid left</small>
            {/if}
          </span>
        {/if}
      </div>
    {/if}
    {@render children()}
  </div>
  {#if expanded}
    <div class="resources">
      <strong>{income.preview ? 'Available' : 'After pulls'}</strong>
      {#if totalShortfall > 0}
        <span>
          {balances.freeJewels.toLocaleString('en-US')} free Carats,
          {balances.paidJewels.toLocaleString('en-US')} paid
        </span>
      {/if}
      <span>
        <Icon
          name="ticket"
          size={15}
        />
        {(balances.umaTickets + balances.supportTickets).toLocaleString('en-US')} tickets
      </span>
      <span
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
      </span>
    </div>
  {/if}
</div>

<style>
  @import './planner-projection-summary.css';
</style>
