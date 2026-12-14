<script lang="ts">
  import type { GridRect, TrainingGrid } from './training-grid';
  import { placementGuides } from './training-guides';
  import type { TrainingBlock } from './training-layout';

  interface Props {
    block: TrainingBlock;
    panelName: (block: TrainingBlock) => string;
    start?: GridRect;
    target: GridRect;
    grid: TrainingGrid;
    lifting: boolean;
    readout?: { x: number; y: number; above: boolean };
    zoom?: number;
    columns: number;
    rowHeight: number;
  }

  let {
    block,
    panelName,
    start,
    target,
    grid,
    lifting,
    readout,
    zoom = 1,
    columns,
    rowHeight
  }: Props = $props();
  let labelWidth = $state(0);
  const guides = $derived(placementGuides({ grid, block, target }));
  const covered = $derived(guides.overlaps.map(panelName).join(', '));
  const anchorX = $derived(
    readout ? `${readout.x}px` : `${(100 * (target.x + target.w / 2)) / columns}%`
  );
  const anchorY = $derived(readout?.y ?? (target.y + target.h) * rowHeight);
</script>

{#if start}
  <div
    aria-hidden="true"
    class="origin"
    data-grid-origin
    style:grid-column={`${start.x + 1} / span ${start.w}`}
    style:grid-row={`${start.y + 1} / span ${start.h}`}
  >
    {#if lifting}
      <span>Start</span>
    {/if}
  </div>
{/if}
{#each guides.vertical as column (column)}
  <div
    aria-hidden="true"
    class="alignment vertical"
    style:left={`${(100 * column) / columns}%`}
    style:min-height={`${(target.y + target.h) * rowHeight}px`}
  ></div>
{/each}
{#each guides.horizontal as row (row)}
  <div
    aria-hidden="true"
    class="alignment horizontal"
    style:top={`${row * rowHeight}px`}
  ></div>
{/each}
<div
  aria-hidden="true"
  class="placement"
  data-grid-drop
  data-grid-x={target.x}
  data-grid-y={target.y}
  data-grid-w={target.w}
  data-grid-h={target.h}
  style:grid-column={`${target.x + 1} / span ${target.w}`}
  style:grid-row={`${target.y + 1} / span ${target.h}`}
></div>
{#each guides.overlaps as id (id)}
  {@const other = grid[id]}
  {#if other}
    <div
      class="intersection"
      aria-hidden="true"
      style:grid-column={`${Math.max(target.x, other.x) + 1} / ${Math.min(target.x + target.w, other.x + other.w) + 1}`}
      style:grid-row={`${Math.max(target.y, other.y) + 1} / ${Math.min(target.y + target.h, other.y + other.h) + 1}`}
    ></div>
  {/if}
{/each}
<div
  bind:offsetWidth={labelWidth}
  class="readout"
  class:above={readout?.above}
  data-grid-readout
  aria-hidden="true"
  style:font-size={`${Math.min(20, Math.max(14, 13 / zoom))}px`}
  style:left={`clamp(4px, ${anchorX} - ${labelWidth / 2}px, 100% - ${labelWidth + 4}px)`}
  style:top={`${anchorY + (readout ? 0 : 4)}px`}
  class:pointer={Boolean(readout)}
>
  <strong>{lifting ? 'Move' : 'Resize'} {panelName(block)}</strong>
  <span>X {target.x + 1} Y {target.y + 1}</span>
  <span>{target.w} × {target.h}</span>
  {#if covered}
    <span class="warning">Overlaps {covered}</span>
  {/if}
</div>

<style>
  @import './training-placement.css';
</style>
