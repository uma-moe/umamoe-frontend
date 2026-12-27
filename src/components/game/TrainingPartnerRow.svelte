<script lang="ts">
  import type { Snippet } from 'svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import type { CareerPartnerPresence } from './career-types';

  interface Props {
    facility: string;
    hovered: boolean;
    countOnly: boolean;
    partners: CareerPartnerPresence[];
    portrait: Snippet<[CareerPartnerPresence]>;
  }

  let { facility, hovered, countOnly, partners, portrait }: Props = $props();

  const minPortraitWidth = 26;
  const gap = 2;
  let width = $state(0);
  const capacity = $derived(Math.max(2, Math.floor((width + gap) / (minPortraitWidth + gap))));
  const visible = $derived.by(() => {
    if (countOnly) return [];
    if (partners.length <= capacity) return partners;

    return partners.slice(0, capacity - 1);
  });
</script>

<div
  class="matrix-partners"
  class:count={countOnly}
  bind:clientWidth={width}
  style:--portrait-width={`${minPortraitWidth}px`}
  style:gap={`${gap}px`}
>
  {#each visible as partner (partner.id)}
    {@render portrait(partner)}
  {/each}
  {#if visible.length < partners.length}
    <InspectPopover
      label={`${facility} partners (${partners.length})`}
      openOnHover
      {hovered}
    >
      {#snippet trigger()}
        <span class="more">
          {countOnly ? partners.length : `+${partners.length - visible.length}`}
        </span>
      {/snippet}
      <div class="roster">
        {#each partners as partner (partner.id)}
          {@render portrait(partner)}
          <span>{partner.name}</span>
        {/each}
      </div>
    </InspectPopover>
  {/if}
</div>

<style>
  .matrix-partners {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(var(--portrait-width), 36px);
    justify-content: center;
  }

  .matrix-partners :global(.inspect) {
    --touch-target: var(--portrait-width);
    --inspect-popover-width: 248px;
    justify-content: center;
    align-items: stretch;
  }

  .more {
    display: grid;
    place-items: center;
    min-width: var(--portrait-width);
    height: 36px;
    border-radius: var(--radius-xs);
    background: var(--factor-field-bg);
    color: var(--accent-primary);
    font-size: var(--font-sm);
    font-weight: 700;
  }

  .count .more {
    height: 22px;
    font-size: var(--font-sm);
  }

  .roster {
    display: grid;
    grid-template-columns: 36px minmax(0, 1fr);
    gap: var(--space-2);
    align-items: center;
    text-align: left;
  }

  .roster > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
