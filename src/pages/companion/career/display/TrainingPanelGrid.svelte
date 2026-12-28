<script lang="ts">
  import { onDestroy, tick, type Snippet } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import type { CareerStatKey } from '@/components/game/career-types';
  import Menu from '@/components/navigation/Menu.svelte';
  import type { CompanionStageLayout } from '../../companion-scale';
  import { getWidgetDrop } from '../widgets/widget-drop';
  import { isWidgetId, type HudWidget, type WidgetId } from '../widgets/widget';
  import TrainingPanelContent from './TrainingPanelContent.svelte';
  import TrainingPlacement from './TrainingPlacement.svelte';
  import type { TrainingCards } from './training-display';
  import {
    GRID_COLUMN_STEPS,
    GRID_ROW_STEPS,
    GRID_ROW_HEIGHT,
    MAX_GRID_ROWS,
    clampGridRect,
    bringPanelToFront,
    gridColumns,
    groupStats,
    hasSplitStats,
    overlappingBlocks,
    placeGridBlock,
    populateTrainingGrid,
    retainHiddenBlocks,
    splitStats,
    type GridRect,
    type TrainingGrid
  } from './training-grid';
  import { adjustPanel, RESIZE_HANDLES, type GridHandle } from './training-grid-handles';
  import {
    TRAINING_BLOCK_LABELS,
    TRAINING_BLOCKS,
    isStatBlock,
    type BuiltInBlock,
    type TrainingBlock,
    type TrainingSection
  } from './training-layout';

  interface Props {
    layout: CompanionStageLayout;
    cards: TrainingCards;
    selectedPanel?: BuiltInBlock | 'panels';
    oncard: (block: TrainingBlock) => void;
    actions: Snippet;
    rows: TrainingSection[][];
    blocks: Record<TrainingSection, Snippet | undefined>;
    stats: CareerStatKey[];
    statCell: Snippet<[CareerStatKey]>;
    widgets: HudWidget[];
    widgetCell: Snippet<[HudWidget]>;
    summaries: Partial<Record<TrainingBlock, string | undefined>>;
    onedit: () => void;
    editing: boolean;
    grid: TrainingGrid | undefined;
    ongridchange: (grid: TrainingGrid) => void;
    onreset?: () => void;
    onhide: (block: TrainingBlock) => void;
    oncancel: () => void;
  }

  interface Drag {
    block: TrainingBlock;
    handle: GridHandle;
    start: GridRect;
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
    cards,
    selectedPanel,
    oncard,
    actions,
    rows,
    blocks,
    stats,
    statCell,
    widgets,
    widgetCell,
    summaries,
    onedit,
    editing,
    grid,
    ongridchange,
    onreset,
    onhide,
    oncancel
  }: Props = $props();

  const patternId = $props.id();
  let root: HTMLDivElement;
  let gridWidth = $state(0);
  let drag = $state.raw<Drag | null>(null);
  let target = $state.raw<GridRect | null>(null);
  let keyboard = $state.raw<{ block: TrainingBlock; handle: GridHandle } | null>(null);
  let revealed = $state<TrainingBlock | null>(null);
  let translation = $state({ x: 0, y: 0 });
  let readout = $state({ x: 0, y: 0, above: true });
  let announcement = $state('');
  let scrollFrame = 0;
  let movedTitle = false;
  let pointerX = 0;
  let pointerY = 0;
  const widgetDrop = getWidgetDrop();
  let ghost = $state<GridRect>();
  let previousWidgets: WidgetId[] | undefined;

  const columns = $derived(gridColumns(layout));
  const rowHeight = GRID_ROW_HEIGHT;
  const split = $derived(hasSplitStats(grid));
  const detached = $derived(split ? stats : []);
  const widgetById = $derived(new Map(widgets.map((widget) => [widget.id, widget])));
  const widgetIds = $derived([...widgetById.keys()]);
  const visible = $derived([
    ...rows
      .flat()
      .flatMap<TrainingBlock>((block) => (block === 'header' ? [block, ...detached] : [block])),
    ...widgetIds
  ]);
  const base = $derived(
    populateTrainingGrid({ rows, layout, grid, gridWidth, stats: detached, widgets: widgetIds })
  );
  const overlaps = $derived(overlappingBlocks(base));
  const layerItems = $derived(overlaps.map((id) => ({ id, label: panelName(id) })));
  const lifting = $derived(drag?.handle === 'move');
  const guideHeight = rowHeight * GRID_ROW_STEPS;

  function panelName(block: TrainingBlock) {
    if (isWidgetId(block)) return widgetById.get(block)?.name ?? 'Widget';

    return TRAINING_BLOCK_LABELS[block];
  }

  function previewWidget(id: WidgetId, point: { x: number; y: number }) {
    ghost = undefined;
    const underPointer = document.elementFromPoint(point.x, point.y);
    if (!underPointer || !root.contains(underPointer)) return;

    const area = root.getBoundingClientRect();
    const scale = area.width / root.offsetWidth;
    const { w, h } = grid?.[id] ?? { w: 6 * GRID_COLUMN_STEPS, h: 6 * GRID_ROW_STEPS };
    const x = ((point.x - area.x) * columns) / area.width - w / 2;
    const y = (point.y - area.y) / scale / rowHeight - h / 2;
    ghost = clampGridRect(id, { x, y, w, h }, layout);
    return placeGridBlock({ grid: retainHiddenBlocks(base, grid), block: id, rect: ghost, layout });
  }

  function toggleStats() {
    const current = retainHiddenBlocks(base, grid);
    announcement = split
      ? 'Stats moved back into the turn header.'
      : 'Stats can now be moved individually.';
    ongridchange(split ? groupStats(current) : splitStats(current, layout));
  }

  async function hide(block: TrainingBlock) {
    const index = visible.indexOf(block);
    const name = panelName(block);
    onhide(block);
    await tick();

    announcement = isWidgetId(block)
      ? `${name} returned to the widget library.`
      : `${name} hidden. Use Visibility to restore it.`;
    const next = visible[index] ?? 'header';
    root.querySelector<HTMLButtonElement>(`[data-training-block="${next}"] .panel-handle`)?.focus();
  }

  async function revealPanel(id: string) {
    const block = overlaps.find((item) => item === id);
    if (!block) return;

    if (editing) {
      ongridchange(bringPanelToFront(retainHiddenBlocks(base, grid), block));
    } else {
      revealed = block;
    }

    await tick();
    const panel = root.querySelector<HTMLElement>(`[data-training-block="${block}"]`);
    const control = editing ? panel?.querySelector<HTMLButtonElement>('.panel-handle') : panel;
    control?.focus({ preventScroll: true });
    control?.scrollIntoView({ block: 'nearest' });
    announcement = `${panelName(block)} brought to front.`;
  }

  function commit(block: TrainingBlock, rect: GridRect) {
    const start = base[block];
    if (!start) return;
    if (rect.x === start.x && rect.y === start.y && rect.w === start.w && rect.h === start.h)
      return;

    const current = retainHiddenBlocks(base, grid);
    ongridchange(placeGridBlock({ grid: current, block, rect, layout }));
    announcement = `${panelName(block)}, column ${rect.x + 1}, row ${rect.y + 1}, ${rect.w} columns by ${rect.h} rows.`;
  }

  function adjustWithKey(event: KeyboardEvent, block: TrainingBlock, handle: GridHandle) {
    const start = base[block];
    if (drag || !start) return;

    const dx = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft');
    const dy = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp');
    if (!dx && !dy) return;

    event.preventDefault();
    keyboard = { block, handle };
    const rect = adjustPanel({
      block,
      handle,
      start,
      layout,
      dx: event.shiftKey ? dx * GRID_COLUMN_STEPS : dx,
      dy: event.shiftKey ? dy * GRID_ROW_STEPS : dy
    });
    commit(block, rect);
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
    keyboard = null;
    const rowCount = Math.max(...Object.values(base).map((rect) => rect.y + rect.h));
    movedTitle = false;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag = {
      block,
      handle,
      start,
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
    const distance = Math.hypot(
      pointerX - bounds.left - drag.originX,
      pointerY - bounds.top - drag.originY
    );
    if (drag.handle === 'move' && !movedTitle) {
      if (distance < 4) return;
      movedTitle = true;
    }

    const dx = (pointerX - bounds.left - drag.originX) / drag.cellWidth;
    const dy = (pointerY - bounds.top - drag.originY) / drag.cellHeight;
    const viewportTop = drag.viewport?.getBoundingClientRect().top ?? 0;
    readout.x = (pointerX - bounds.left) / drag.zoom;
    readout.y = (pointerY - bounds.top) / drag.zoom;
    readout.above = pointerY - viewportTop > 120 * drag.zoom;
    if (drag.handle === 'move') {
      const { x, y, w, h } = drag.start;
      const moveX = Math.max(-x, Math.min(dx, columns - x - w));
      const moveY = Math.max(-y, Math.min(dy, MAX_GRID_ROWS - y - h));
      translation.x = (moveX * drag.cellWidth) / drag.zoom;
      translation.y = (moveY * drag.cellHeight) / drag.zoom;
    }

    // The lifted panel follows the pointer while the drop outline snaps to the grid.
    const { block, handle, start } = drag;
    target = adjustPanel({ block, handle, start, layout, dx: Math.round(dx), dy: Math.round(dy) });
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
    target = null;
    translation.x = 0;
    translation.y = 0;
    cancelAnimationFrame(scrollFrame);
    scrollFrame = 0;
    if (button.hasPointerCapture(pointer)) button.releasePointerCapture(pointer);
  }

  function drop(event: PointerEvent) {
    if (drag?.pointer !== event.pointerId) return;

    trackDrag(event);
    const { block } = drag;
    const next = target;
    cancelDrag();
    if (next) commit(block, next);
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
    if (revealed && (editing || !overlaps.includes(revealed))) revealed = null;
  });

  $effect(() => {
    if (!drag) return;
    if (!editing || drag.layout !== layout || !visible.includes(drag.block)) cancelDrag();
  });

  $effect(() => {
    if (keyboard && (!editing || !visible.includes(keyboard.block))) keyboard = null;
  });

  $effect(() => {
    const previous = previousWidgets;
    previousWidgets = widgetIds;
    if (!editing || !previous) return;

    const added = widgetIds.find((id) => !previous.includes(id));
    if (!added) return;

    const panel = root.querySelector<HTMLElement>(`[data-training-block="${added}"]`);
    panel?.querySelector<HTMLButtonElement>('.panel-handle')?.focus({ preventScroll: true });
    panel?.scrollIntoView({ block: 'nearest' });
    announcement = `${panelName(added)} visible. Drag its title or use the arrow keys to move it.`;
  });

  $effect(() => {
    if (!editing) return;

    widgetDrop.preview = previewWidget;
    widgetDrop.clear = () => (ghost = undefined);
    return () => {
      widgetDrop.preview = undefined;
      widgetDrop.clear = undefined;
      ghost = undefined;
    };
  });

  onDestroy(cancelDrag);
</script>

<svelte:window
  onblur={cancelDrag}
  onkeydown={handleEscape}
/>

{#if editing || overlaps.length > 0}
  <div
    class="layout-toolbar"
    class:arranging={editing}
  >
    {#if overlaps.length > 0}
      <Menu
        label={`Overlaps (${overlaps.length})`}
        ariaLabel="Overlapping panels"
        menuLabel="Bring to front"
        icon="copy"
        items={layerItems}
        onselect={revealPanel}
      >
        {#snippet header()}Bring to front{/snippet}
      </Menu>
      <span>Select a panel to bring it to the front.</span>
    {:else}
      <span>Select a title to edit. Drag it to move or drag an edge to resize.</span>
    {/if}
    {#if editing}
      <Button
        variant="secondary"
        size="sm"
        ariaLabel={split ? 'Group stats' : 'Split stats'}
        disabled={!split && !stats.length}
        title={split
          ? 'Return the five stats to the turn header'
          : 'Move and resize each stat independently'}
        onclick={toggleStats}
      >
        {split ? 'Group' : 'Split'}
        <span class="action-detail">{' stats'}</span>
      </Button>
      <Button
        variant="ghost"
        size="sm"
        ariaLabel="Reset layout"
        title={`Restore automatic layout for ${layout} windows`}
        disabled={!onreset}
        onclick={onreset}
      >
        Reset
        <span class="action-detail">{' layout'}</span>
      </Button>
      {@render actions()}
    {/if}
  </div>
{/if}

<div
  bind:this={root}
  bind:clientWidth={gridWidth}
  class="panel-grid"
  role="group"
  aria-label="Career panels"
  class:editing
  class:dragging={drag !== null}
  style:--panel-count={TRAINING_BLOCKS.length}
  style:grid-template-columns={`repeat(${columns}, minmax(0, 1fr))`}
  style:grid-auto-rows={`${rowHeight}px`}
  style:height={drag ? `${drag.height}px` : undefined}
  onpointermove={trackDrag}
  onpointerup={drop}
  onpointercancel={cancelDrag}
  onlostpointercapture={cancelDrag}
>
  {#if editing}
    {#if ghost}
      <div
        class="drop-preview"
        style:grid-column={`${ghost.x + 1} / span ${ghost.w}`}
        style:grid-row={`${ghost.y + 1} / span ${ghost.h}`}
      ></div>
    {/if}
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
  {#if drag && target}
    <TrainingPlacement
      grid={base}
      block={drag.block}
      {panelName}
      start={drag.start}
      {lifting}
      {target}
      {readout}
      zoom={drag.zoom}
      {columns}
      {rowHeight}
    />
  {:else if keyboard}
    {@const rect = base[keyboard.block]}
    {#if rect}
      <TrainingPlacement
        grid={base}
        block={keyboard.block}
        {panelName}
        lifting={keyboard.handle === 'move'}
        target={rect}
        {columns}
        {rowHeight}
      />
    {/if}
  {/if}
  {#each visible as block (block)}
    {@const moving = drag?.block === block}
    {@const rect = moving && !lifting && target ? target : base[block]}
    {@const name = panelName(block)}
    {#if rect}
      <div
        data-training-block={block}
        class:customizing={selectedPanel === block}
        data-grid-x={rect.x}
        data-grid-y={rect.y}
        data-grid-w={rect.w}
        data-grid-h={rect.h}
        tabindex="-1"
        style:grid-column={`${rect.x + 1} / span ${rect.w}`}
        style:grid-row={`${rect.y + 1} / span ${rect.h}`}
        style:--panel-layer={base[block]?.layer ?? 0}
        class:overlapping={overlaps.includes(block)}
        class:stat-panel={isStatBlock(block)}
        class:revealed={revealed === block}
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
              title={`Select to edit. Drag to move ${name} or use the arrow keys. Hold Shift for larger steps.`}
              onclick={(event) => {
                if (!movedTitle || event.detail === 0) oncard(block);
              }}
              onpointerdown={(event) => startDrag(event, block, 'move')}
              onkeydown={(event) => adjustWithKey(event, block, 'move')}
              onblur={() => (keyboard = null)}
            >
              <Icon
                name="menu"
                size={16}
              />
              <span>{name}</span>
            </button>
            <span class="size">{rect.w} × {rect.h}</span>
            <Button
              icon="tune"
              variant="ghost"
              size="sm"
              ariaLabel={`Customize ${name}`}
              ariaPressed={selectedPanel === block}
              title={`Customize ${name}`}
              onclick={() => oncard(block)}
            />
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
              onblur={() => (keyboard = null)}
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
        {#if isWidgetId(block)}
          {@const widget = widgetById.get(block)}
          {#if widget}
            <div
              class="widget-viewport"
              inert={editing}
            >
              {@render widgetCell(widget)}
            </div>
          {/if}
        {:else}
          <TrainingPanelContent
            {block}
            card={cards[block]}
            headerWithoutStats={block === 'header' && (split || !stats.length)}
            {editing}
            {onedit}
            summary={summaries[block]}
          >
            {#if isStatBlock(block)}
              {@render statCell(block)}
            {:else}
              {@render blocks[block]?.()}
            {/if}
          </TrainingPanelContent>
        {/if}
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
  @import './layout-toolbar.css';
  @import './training-panel-grid.css';
</style>
