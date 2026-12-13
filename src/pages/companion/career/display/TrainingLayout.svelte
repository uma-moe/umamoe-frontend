<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { CompanionStageLayout } from '../../companion-scale';
  import { trainingRows, type TrainingBlock } from './training-layout';

  interface Props {
    layout: CompanionStageLayout;
    order: TrainingBlock[];
    blocks: Record<TrainingBlock, Snippet | undefined>;
  }

  let { layout, order, blocks }: Props = $props();

  const rows = $derived(
    trainingRows({ layout, order, visible: (block) => Boolean(blocks[block]) })
  );
</script>

{#each rows as row (row[0])}
  <div
    class="training-row"
    class:docked={layout === 'tall'}
    class:stacked={layout === 'tall' && row.length === 3}
  >
    {#each row as block (block)}
      <div data-training-block={block}>
        {@render blocks[block]?.()}
      </div>
    {/each}
  </div>
{/each}

<style>
  @import './training-layout.css';
</style>
