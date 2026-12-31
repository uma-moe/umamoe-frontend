<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { CompanionStageLayout } from '../../companion-scale';
  import type { HudWidget } from '../widgets/widget';
  import TrainingPanelGrid from './TrainingPanelGrid.svelte';
  import TrainingPanelContent from './TrainingPanelContent.svelte';
  import type { TrainingCards } from './training-display';
  import { blockStyle, isBlockTranslucent } from './block-style';
  import type { HudPart } from './hud-parts';
  import type { TrainingGrid } from './training-grid';
  import {
    separateSummaries,
    trainingRows,
    type BuiltInBlock,
    type TrainingBlock,
    type TrainingSection
  } from './training-layout';

  interface Props {
    layout: CompanionStageLayout;
    cards: TrainingCards;
    backdrop?: number;
    hudScale?: number;
    selected?: TrainingBlock;
    onselect: (block: TrainingBlock | undefined) => void;
    names: Partial<Record<TrainingBlock, string>>;
    order: TrainingSection[];
    blocks: Record<TrainingSection, Snippet | undefined>;
    parts: HudPart[];
    partCell: Snippet<[HudPart]>;
    headerWithoutStats: boolean;
    widgets: HudWidget[];
    widgetCell: Snippet<[HudWidget]>;
    draw: Snippet<[BuiltInBlock]>;
    summaries: Partial<Record<TrainingBlock, string | undefined>>;
    onedit: () => void;
    editing: boolean;
    grid: TrainingGrid | undefined;
    measured: TrainingGrid | undefined;
    ongridchange: (grid: TrainingGrid | undefined, placed?: TrainingBlock) => void;
    onhide: (block: TrainingBlock) => void;
    oncancel: () => void;
  }

  let {
    layout,
    cards,
    backdrop = 100,
    hudScale = 100,
    selected,
    onselect,
    names,
    order,
    blocks,
    parts,
    partCell,
    headerWithoutStats,
    widgets,
    widgetCell,
    draw,
    summaries,
    editing,
    grid,
    onedit,
    measured,
    ongridchange,
    onhide,
    oncancel
  }: Props = $props();

  const visibleWidgets = $derived(widgets.filter((widget) => widget.visible));
  const useGrid = $derived(editing || grid !== undefined || visibleWidgets.length > 0);
  const rows = $derived(
    trainingRows({ layout, order, editing: useGrid, visible: (block) => Boolean(blocks[block]) })
  );
  const automaticRows = $derived(
    separateSummaries(rows, (block) => cards[block]?.detail === 'summary')
  );
</script>

{#if useGrid}
  <TrainingPanelGrid
    {layout}
    {cards}
    {backdrop}
    {hudScale}
    {selected}
    {onselect}
    {names}
    {rows}
    {blocks}
    {parts}
    {partCell}
    {headerWithoutStats}
    widgets={visibleWidgets}
    {widgetCell}
    {draw}
    {summaries}
    {onedit}
    {editing}
    {grid}
    {measured}
    {ongridchange}
    {onhide}
    {oncancel}
  />
{:else}
  {#each automaticRows as row (row[0])}
    <div
      class="training-row"
      data-companion-overlay={row[0] === 'spotlight' ? 'spotlight' : undefined}
      class:docked={layout === 'tall'}
    >
      {#each row as block (block)}
        {@const card = cards[block]}
        <div
          data-training-block={block}
          data-heading={card?.heading}
          data-translucent={isBlockTranslucent(card, backdrop) ? '' : undefined}
          style={blockStyle(card)}
          class:bordered={card?.borderWidth !== undefined || card?.borderColor !== undefined}
          class:summary={card?.detail === 'summary'}
        >
          {#if card?.detail === 'summary'}
            <TrainingPanelContent
              {block}
              {card}
              {onedit}
              editing={false}
              summary={summaries[block]}
            >
              {@render blocks[block]?.()}
            </TrainingPanelContent>
          {:else}
            <div
              class="panel-body"
              data-card-text={card?.size}
              style:--hud-spacing={`${card?.spacing ?? 0}px`}
              style:--hud-group-gap={card?.groupGap === undefined
                ? undefined
                : `${card.groupGap}px`}
              style:--timeline-thickness={card?.trackHeight === undefined
                ? undefined
                : `${card.trackHeight}px`}
              style:--card-text-scale={card?.size === undefined ? undefined : card.size / 100}
            >
              {@render blocks[block]?.()}
            </div>
          {/if}
        </div>
      {/each}
    </div>
  {/each}
{/if}

<style>
  @import './training-layout.css';
  @import './panel-appearance.css';
</style>
