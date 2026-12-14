<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { CareerStatKey } from '@/components/game/career-types';
  import type { CompanionStageLayout } from '../../companion-scale';
  import TrainingPanelGrid from './TrainingPanelGrid.svelte';
  import type { TrainingGrid } from './training-grid';
  import { trainingRows, type TrainingBlock, type TrainingSection } from './training-layout';

  interface Props {
    layout: CompanionStageLayout;
    actions: Snippet;
    order: TrainingSection[];
    blocks: Record<TrainingSection, Snippet | undefined>;
    stats: CareerStatKey[];
    statCell: Snippet<[CareerStatKey]>;
    summaries: Partial<Record<TrainingBlock, string | undefined>>;
    onedit: () => void;
    editing: boolean;
    grid: TrainingGrid | undefined;
    ongridchange: (grid: TrainingGrid | undefined) => void;
    onhide: (block: TrainingBlock) => void;
    oncancel: () => void;
  }

  let {
    layout,
    actions,
    order,
    blocks,
    stats,
    statCell,
    summaries,
    editing,
    grid,
    onedit,
    ongridchange,
    onhide,
    oncancel
  }: Props = $props();

  const useGrid = $derived(editing || grid !== undefined);
  const rows = $derived(
    trainingRows({ layout, order, editing: useGrid, visible: (block) => Boolean(blocks[block]) })
  );
</script>

{#if useGrid}
  <TrainingPanelGrid
    {layout}
    {actions}
    {rows}
    {blocks}
    {stats}
    {statCell}
    {summaries}
    {onedit}
    {editing}
    {grid}
    {ongridchange}
    {onhide}
    {oncancel}
  />
{:else}
  {#each rows as row (row[0])}
    <div
      class="training-row"
      class:docked={layout === 'tall'}
      class:stacked={layout === 'tall' && row.length === 3}
    >
      {#each row as block (block)}
        <div data-training-block={block}>
          <div class="panel-body">
            {@render blocks[block]?.()}
          </div>
        </div>
      {/each}
    </div>
  {/each}
{/if}

<style>
  @import './training-layout.css';
</style>
