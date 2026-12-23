<script lang="ts">
  import Artwork from '@/components/game/Artwork.svelte';
  import { baseOutfitIcon, characterIcon } from '@/lib/game-assets/art-links';
  import type { CharacterNames } from '@/lib/game-data/characters';

  interface Props {
    trainees: number[];
    names: Promise<CharacterNames | null> | null;
  }

  let { trainees, names }: Props = $props();

  let width = $state(0);
  const portraitSlot = $derived(width < 185 ? 28 : 36);
  const capacity = $derived(Math.floor(width / portraitSlot));
  const limit = $derived(trainees.length <= capacity ? capacity : Math.max(0, capacity - 1));
</script>

<div
  class="portraits"
  style:--slot-width={portraitSlot + 'px'}
  bind:clientWidth={width}
>
  {#await names}
    <span class="sr-only">Loading trainees</span>
  {:then characters}
    {#each trainees.slice(0, limit) as id}
      {@const name = characters?.[id]?.name ?? 'Trainee #' + id}
      <div title={name}>
        <Artwork
          src={baseOutfitIcon(id)}
          fallbackSrc={characterIcon(id)}
          alt={name}
          size="xs"
          unframed
        />
      </div>
    {/each}
    {#if trainees.length > limit}
      +{trainees.length - limit}
    {/if}
  {/await}
</div>

<style>
  .portraits {
    display: flex;
    align-items: center;
    min-height: 32px;
    color: var(--text-secondary);
    font-size: var(--font-xs);
  }

  .portraits > div {
    flex: 0 0 var(--slot-width);
  }

  .portraits :global(.art) {
    width: calc(var(--slot-width) - 4px);
    height: calc(var(--slot-width) - 4px);
  }
</style>
