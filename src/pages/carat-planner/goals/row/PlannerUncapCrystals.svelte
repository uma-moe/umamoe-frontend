<script lang="ts">
  import {
    availableCrystals,
    type PlannerTarget,
    type TargetProjection
  } from '@/lib/carat-planner/carat-planner';
  import { itemIcon } from '@/lib/game-assets/art-links';
  import TextField from '@/components/controls/TextField.svelte';

  type CrystalKey = 'rainbowCrystalsPlanned' | 'goldCrystalsPlanned';

  interface Props {
    target: PlannerTarget;
    projection?: TargetProjection;
    onupdate: (mutator: (target: PlannerTarget) => void) => void;
  }

  let { target, projection, onupdate }: Props = $props();

  const maxPlanned = 20;
  const balance = $derived(projection?.balanceBefore);
  const crystals = $derived([
    {
      name: 'Rainbow',
      rarity: 'SSR',
      icon: 144,
      key: 'rainbowCrystalsPlanned',
      available: balance && availableCrystals(balance.rainbowFullCrystals, balance.rainbowCrystals),
      used: projection?.rainbowCrystalsUsed ?? 0
    },
    {
      name: 'Gold',
      rarity: 'SR',
      icon: 145,
      key: 'goldCrystalsPlanned',
      available: balance && availableCrystals(balance.goldFullCrystals, balance.goldCrystals),
      used: projection?.goldCrystalsUsed ?? 0
    }
  ] as const);

  function setPlanned(key: CrystalKey, event: Event) {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) return;

    const count = Math.min(maxPlanned, Math.max(0, Math.trunc(Number(input.value))));
    if (input.value !== '' && input.valueAsNumber !== count) input.value = String(count);

    onupdate((value) => (value[key] = count));
  }
</script>

<div
  class="crystal-plan"
  role="group"
  aria-label="Uncap Crystals to use on this banner"
>
  {#each crystals as { name, rarity, icon, key, available, used } (key)}
    {@const planned = target[key] ?? 0}
    {@const inputId = key + '-' + target.id}
    {@const description =
      available === undefined
        ? 'No projected balance for this banner.'
        : `${available} ${name} Uncap Crystals available before this pull, including complete sets of 20 shards. ${used} applied to extra copies.`}
    <div
      class="crystal-control"
      title={description}
    >
      <span class="rarity">
        {rarity}
        <span>uncap</span>
      </span>
      <div
        class="crystal-input"
        class:large-balance={available !== undefined && available >= 100}
      >
        <TextField
          id={inputId}
          label={`${name} Uncap Crystals planned`}
          ariaDescribedby={inputId + '-balance'}
          prefixImage={itemIcon(icon)}
          hideLabel
          type="number"
          inputmode="numeric"
          value={String(planned)}
          min={0}
          max={maxPlanned}
          oninput={(event) => setPlanned(key, event)}
        />
        <label
          for={inputId}
          class="available"
          class:short={available !== undefined && planned > available}
          aria-hidden="true"
        >
          / {available ?? '-'}
        </label>
      </div>
      <span
        class="sr-only"
        id={inputId + '-balance'}
      >
        {description}
      </span>
    </div>
  {/each}
</div>

<style>
  @import './planner-uncap-crystals.css';
</style>
