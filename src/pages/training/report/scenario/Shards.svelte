<script lang="ts">
  import { statIcon } from '@/lib/game-assets/art-links';
  import { shardName } from './grandmasters';
  import type { Shard } from './snapshot';

  let {
    slots,
    showContenders = false
  }: { slots: (Shard | null)[] | null; showContenders?: boolean } = $props();
  const icons = ['speed', 'stamina', 'power', 'guts', 'wit'] as const;
</script>

{#if slots}
  <span class="shards">
    {#each slots as shard, i}
      {@const name = shard ? shardName(shard) : 'Empty'}
      {@const icon = shard?.stat == null ? null : icons[shard.stat]}
      <span
        data-color={shard?.color}
        class:split={i === 4}
        class:contender={showContenders && (i === 0 || i === 4)}
        title={name}
      >
        {#if icon}<img
            src={statIcon(icon)}
            alt={name}
          />{:else}
          <span class="sr-only">{name}</span>
          <span aria-hidden="true">
            {shard?.stat === 5 ? 'SP' : (shard?.color.charAt(0).toUpperCase() ?? '')}
          </span>
        {/if}
      </span>
    {/each}
  </span>
{:else}<span>-</span>{/if}

<style>
  .shards {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    vertical-align: middle;
  }
  .shards > span {
    display: grid;
    place-items: center;
    width: var(--shard-size, 20px);
    height: var(--shard-size, 20px);
    background: var(--surface-2);
    border-radius: 3px;
    font-size: 10px;
    font-weight: 700;
  }
  .shards > span[data-color] {
    background: color-mix(in srgb, currentColor 35%, var(--surface-2));
  }
  [data-color='red'] {
    color: var(--color-danger);
  }
  [data-color='blue'] {
    color: var(--color-accent);
  }
  [data-color='yellow'] {
    color: var(--color-warning);
  }
  .split {
    margin-left: 3px;
  }
  .contender {
    box-shadow: 0 3px 0 currentColor;
  }
  img {
    width: calc(var(--shard-size, 20px) - 5px);
  }
</style>
