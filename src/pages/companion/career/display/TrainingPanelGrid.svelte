<script lang="ts">
  import { onDestroy, tick, type Snippet } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import type { CompanionStageLayout } from '../../companion-scale';
  import TrainingPanelContent from './TrainingPanelContent.svelte';
  import {
    GRID_COLUMN_STEPS,
    GRID_ROW_STEPS,
    GRID_ROW_HEIGHT,
    MAX_GRID_ROWS,
    gridColumns,
    placeGridBlock,
    populateTrainingGrid,
    retainHiddenBlocks,
    type GridRect,
    type TrainingGrid
  } from './training-grid';
  import { adjustPanel, RESIZE_HANDLES, type GridHandle } from './training-grid-handles';
  import { TRAINING_BLOCK_LABELS, type TrainingBlock } from './training-layout';

  interface Props {
    layout: CompanionStageLayout;
    rows: TrainingBlock[][];
    blocks: Record<TrainingBlock, Snippet | undefined>;
    summaries: Partial<Record<TrainingBlock, string | undefined>>;
    onedit: () => void;
    editing: boolean;
    grid: TrainingGrid | undefined;
    ongridchange: (grid: TrainingGrid | undefined) => void;
    onhide: (block: TrainingBlock) => void;
    oncancel: () => void;
  }

  interface Operation {
    block: TrainingBlock;
    handle: GridHandle;
    start: GridRect;
    original: TrainingGrid;
  }

  interface Drag extends Operation {
    pointer: number;
    button: HTMLButtonElement;
    layout: CompanionStageLayout;
    originX: number;
    originY: number;
    zoom: number;
    cellWidth: number;
    cellHeight: number;
    height: number;
    viewport: HTMLElement | null;
  }

  let {
    layout,
    rows,
    blocks,
    summaries,
    onedit,
    editing,
    grid,
    ongridchange,
    onhide,
    oncancel
  }: Props = $props();

  const patternId = $props.id();
  let root: HTMLDivElement;
  let drag = $state.raw<Drag | null>(null);
  let preview = $state.raw<TrainingGrid | null>(null);
  let translation = $state({ x: 0, y: 0 });
  let announcement = $state('');
  let scrollFrame = 0;
  let pointerX = 0;
  let pointerY = 0;

  const columns = $derived(gridColumns(layout));
  // Give the editing handles room without adding empty space to the saved layout.
  const rowHeight = $derived(editing ? GRID_ROW_HEIGHT + 2 / GRID_ROW_STEPS : GRID_ROW_HEIGHT);
  const visible = $derived(rows.flat());
  const base = $derived(populateTrainingGrid({ rows, layout, grid }));
  const lifting = $derived(drag?.handle === 'move');
  const target = $derived(drag ? preview?.[drag.block] : undefined);
  const guideHeight = $derived(rowHeight * GRID_ROW_STEPS);

  async function hide(block: TrainingBlock) {
    const index = visible.indexOf(block);
    onhide(block);
    await tick();

    announcement = `${TRAINING_BLOCK_LABELS[block]} hidden. Use Visibility to restore it.`;
    const next = visible[index] ?? 'header';
    root.querySelector<HTMLButtonElement>(`[data-training-block="${next}"] .panel-handle`)?.focus();
  }

  function adjust(operation: Operation, dx: number, dy: number) {
    const { block, start, handle, original } = operation;
    const rect = adjustPanel({ block, start, handle, layout, dx, dy });
    if (rect.x === start.x && rect.y === start.y && rect.w === start.w && rect.h === start.h) {
      return original;
    }

    return placeGridBlock({ grid: original, block, rect, layout });
  }

  function commit(block: TrainingBlock, next: TrainingGrid) {
    const rect = next[block];
    if (!rect) return;

    ongridchange(retainHiddenBlocks(next, grid));
    announcement = `${TRAINING_BLOCK_LABELS[block]}, column ${rect.x + 1}, row ${rect.y + 1}, ${rect.w} columns by ${rect.h} rows.`;
  }

  function adjustWithKey(event: KeyboardEvent, block: TrainingBlock, handle: GridHandle) {
    const start = base[block];
    if (drag || !start) return;

    const dx = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft');
    const dy = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp');
    if (!dx && !dy) return;

    event.preventDefault();
    const next = adjust(
      { block, handle, start, original: base },
      event.shiftKey ? dx * GRID_COLUMN_STEPS : dx,
      event.shiftKey ? dy * GRID_ROW_STEPS : dy
    );
    if (next !== base) commit(block, next);
  }

  function startDrag(
    event: PointerEvent & { currentTarget: HTMLButtonElement },
    block: TrainingBlock,
    handle: GridHandle
  ) {
    const start = base[block];
    if (!start || drag || !event.isPrimary || event.button !== 0) return;

    const bounds = root.getBoundingClientRect();
    const zoom = bounds.width / root.offsetWidth;
    const rowCount = Math.max(...Object.values(base).map((rect) => rect.y + rect.h));
    event.currentTarget.setPointerCapture(event.pointerId);
    drag = {
      block,
      handle,
      start,
      original: base,
      pointer: event.pointerId,
      button: event.currentTarget,
      layout,
      originX: event.clientX - bounds.left,
      originY: event.clientY - bounds.top,
      zoom,
      cellWidth: bounds.width / columns,
      cellHeight: bounds.height / rowCount,
      height: root.offsetHeight,
      viewport: root.closest<HTMLElement>('.companion-viewport')
    };
  }

  function updatePreview() {
    if (!drag) return;

    const bounds = root.getBoundingClientRect();
    const dx = (pointerX - bounds.left - drag.originX) / drag.cellWidth;
    const dy = (pointerY - bounds.top - drag.originY) / drag.cellHeight;
    if (drag.handle === 'move') {
      const { x, y, w, h } = drag.start;
      const moveX = Math.max(-x, Math.min(dx, columns - x - w));
      const moveY = Math.max(-y, Math.min(dy, MAX_GRID_ROWS - y - h));
      translation.x = (moveX * drag.cellWidth) / drag.zoom;
      translation.y = (moveY * drag.cellHeight) / drag.zoom;
    }

    // Only the drop target snaps. Keep neighboring panels in their original positions until release.
    preview = adjust(drag, Math.round(dx), Math.round(dy));
  }

  function scrollAtEdge() {
    scrollFrame = 0;
    const viewport = drag?.viewport;
    if (!viewport) return;

    const { top, bottom } = viewport.getBoundingClientRect();
    const direction = Number(pointerY > bottom - 30) - Number(pointerY < top + 30);
    if (!direction) return;

    const previous = viewport.scrollTop;
    viewport.scrollTop += direction * 8;
    if (previous === viewport.scrollTop) return;

    updatePreview();
    scrollFrame = requestAnimationFrame(scrollAtEdge);
  }

  function trackDrag(event: PointerEvent) {
    if (drag?.pointer !== event.pointerId) return;

    pointerX = event.clientX;
    pointerY = event.clientY;
    updatePreview();
    if (!scrollFrame) scrollFrame = requestAnimationFrame(scrollAtEdge);
  }

  function cancelDrag() {
    if (!drag) return;

    const { button, pointer } = drag;
    drag = null;
    preview = null;
    translation.x = 0;
    translation.y = 0;
    cancelAnimationFrame(scrollFrame);
    scrollFrame = 0;
    if (button.hasPointerCapture(pointer)) button.releasePointerCapture(pointer);
  }

  function drop(event: PointerEvent) {
    if (drag?.pointer !== event.pointerId) return;

    trackDrag(event);
    const { block, original } = drag;
    const next = preview;
    cancelDrag();
    if (next && next !== original) commit(block, next);
  }

  function handleEscape(event: KeyboardEvent) {
    if (!editing || event.key !== 'Escape' || event.defaultPrevented) return;
    if (document.querySelector('dialog[open], :popover-open')) return;
    if (event.target instanceof Element && event.target.closest('[popover]')) return;

    event.preventDefault();
    if (drag) cancelDrag();
    else oncancel();
  }

  $effect(() => {
    if (!drag) return;
    if (!editing || drag.layout !== layout || !visible.includes(drag.block)) cancelDrag();
  });

  onDestroy(cancelDrag);
</script>

<svelte:window
  onblur={cancelDrag}
  onkeydown={handleEscape}
/>

<div
  bind:this={root}
  class="panel-grid"
  role="group"
  aria-label="Career panels"
  class:editing
  class:dragging={drag !== null}
  style:grid-template-columns={`repeat(${columns}, minmax(0, 1fr))`}
  style:grid-auto-rows={`${rowHeight}px`}
  style:height={drag ? `${drag.height}px` : undefined}
  onpointermove={trackDrag}
  onpointerup={drop}
  onpointercancel={cancelDrag}
  onlostpointercapture={cancelDrag}
>
  {#if editing}
    <svg
      class="guides"
      aria-hidden="true"
    >
      <pattern
        id={patternId}
        patternUnits="userSpaceOnUse"
        width={`${(100 * GRID_COLUMN_STEPS) / columns}%`}
        height={guideHeight}
      >
        <rect
          width="100%"
          height={guideHeight}
          fill="none"
          stroke="currentColor"
        />
      </pattern>
      <rect
        width="100%"
        height="100%"
        fill={`url(#${patternId})`}
      />
      <pattern
        id={`${patternId}-steps`}
        patternUnits="userSpaceOnUse"
        width={`${100 / columns}%`}
        height={rowHeight}
      >
        <circle
          cx="1"
          cy="1"
          r="0.85"
          fill="currentColor"
        />
      </pattern>
      <rect
        width="100%"
        height="100%"
        fill={`url(#${patternId}-steps)`}
      />
    </svg>
  {/if}
  {#if lifting && target}
    <div
      data-grid-drop
      aria-hidden="true"
      style:grid-column={`${target.x + 1} / span ${target.w}`}
      style:grid-row={`${target.y + 1} / span ${target.h}`}
    ></div>
  {/if}
  {#each visible as block (block)}
    {@const moving = drag?.block === block}
    {@const rect = moving && !lifting && target ? target : base[block]}
    {@const name = TRAINING_BLOCK_LABELS[block]}
    {#if rect}
      <div
        data-training-block={block}
        data-grid-x={rect.x}
        data-grid-y={rect.y}
        data-grid-w={rect.w}
        data-grid-h={rect.h}
        style:grid-column={`${rect.x + 1} / span ${rect.w}`}
        style:grid-row={`${rect.y + 1} / span ${rect.h}`}
        class:moving
        class:lifted={moving && lifting}
        style:--move-x={moving ? `${translation.x}px` : undefined}
        style:--move-y={moving ? `${translation.y}px` : undefined}
      >
        {#if editing}
          <div class="panel-tools">
            <button
              type="button"
              class="panel-handle"
              aria-label={`Move ${name}`}
              aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
              title={`Drag to move ${name} or use the arrow keys. Hold Shift for larger steps.`}
              onpointerdown={(event) => startDrag(event, block, 'move')}
              onkeydown={(event) => adjustWithKey(event, block, 'move')}
            >
              <Icon
                name="menu"
                size={16}
              />
              <span>{name}</span>
            </button>
            <span class="size">{rect.w} × {rect.h}</span>
            {#if block !== 'header'}
              <Button
                icon="eye-off"
                variant="ghost"
                size="sm"
                ariaLabel={`Hide ${name}`}
                title={`Hide ${name}`}
                onclick={() => hide(block)}
              />
            {/if}
          </div>
          {#each RESIZE_HANDLES as side (side)}
            <button
              class="resize"
              type="button"
              data-resize={side}
              aria-keyshortcuts={side === 'se'
                ? 'ArrowLeft ArrowRight ArrowUp ArrowDown'
                : undefined}
              aria-label={side === 'se' ? `Resize ${name}` : `Resize ${name} (${side})`}
              title={`Drag to resize ${name} or use the arrow keys. Hold Shift for larger steps.`}
              tabindex={side === 'se' ? 0 : -1}
              onpointerdown={(event) => startDrag(event, block, side)}
              onkeydown={(event) => adjustWithKey(event, block, side)}
            >
              {#if side === 'se'}
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 18 18"
                  aria-hidden="true"
                >
                  <path
                    d="M3 15 15 3M9 15 15 9"
                    stroke="currentColor"
                    stroke-width="2"
                  />
                </svg>
              {/if}
            </button>
          {/each}
        {/if}
        <TrainingPanelContent
          {block}
          {editing}
          {onedit}
          summary={summaries[block]}
        >
          {@render blocks[block]?.()}
        </TrainingPanelContent>
      </div>
    {/if}
  {/each}
  <span
    class="sr-only"
    role="status"
  >
    {announcement}
  </span>
</div>

<style>
  @import './training-panel-grid.css';
</style>
