<script lang="ts">
  import { onDestroy, tick, type Snippet } from 'svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import Menu from '@/components/navigation/Menu.svelte';
  import type { CompanionStageLayout } from '../../companion-scale';
  import { isWidgetId, type HudWidget } from '../widgets/widget';
  import { blockStyle, isBlockTranslucent } from './block-style';
  import { getHudCanvas, type CanvasSurface, type Point } from './hud-canvas.svelte';
  import { isHudPart, partDefinition, type HudPart } from './hud-parts';
  import { growRow, levelRow, levelRows, rowOf, snapToRow } from './hud-rows';
  import TrainingPanelContent from './TrainingPanelContent.svelte';
  import TrainingPlacement from './TrainingPlacement.svelte';
  import type { TrainingCards } from './training-display';
  import {
    GRID_COLUMN_STEPS,
    GRID_ROW_HEIGHT,
    GRID_ROW_STEPS,
    MAX_GRID_ROWS,
    addGridBlock,
    bringPanelToFront,
    clampGridRect,
    dockPart,
    gridColumns,
    initialBlockSize,
    overlappingBlocks,
    overlaps as rectsOverlap,
    populateTrainingGrid,
    retainHiddenBlocks,
    sendPanelToBack,
    type GridRect,
    type TrainingGrid
  } from './training-grid';
  import { adjustPanel, RESIZE_HANDLES, type GridHandle } from './training-grid-handles';
  import {
    TRAINING_BLOCKS,
    blockLabel,
    isStatBlock,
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
    names: Partial<Record<TrainingBlock, string>>;
    rows: TrainingSection[][];
    blocks: Record<TrainingSection, Snippet | undefined>;
    /** Parts that stand alone in this window shape. */
    parts: HudPart[];
    partCell: Snippet<[HudPart]>;
    headerWithoutStats: boolean;
    widgets: HudWidget[];
    widgetCell: Snippet<[HudWidget]>;
    draw: Snippet<[BuiltInBlock]>;
    summaries: Partial<Record<TrainingBlock, string | undefined>>;
    editing: boolean;
    grid: TrainingGrid | undefined;
    /** Where the automatic layout had the panels when editing started. */
    measured: TrainingGrid | undefined;
    onselect: (block: TrainingBlock | undefined) => void;
    onedit: () => void;
    ongridchange: (grid: TrainingGrid | undefined, placed?: TrainingBlock) => void;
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
    /** A part under the pointer that comes out of the selected panel instead of moving it. */
    part?: HudPart;
  }

  let {
    layout,
    cards,
    backdrop = 100,
    hudScale = 100,
    selected,
    names,
    rows,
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
    measured,
    onselect,
    onedit,
    ongridchange,
    onhide,
    oncancel
  }: Props = $props();

  const patternId = $props.id();
  const canvas = getHudCanvas();
  let root: HTMLDivElement;
  let gridWidth = $state(0);
  let drag = $state.raw<Drag | null>(null);
  let target = $state.raw<GridRect | null>(null);
  let keyboard = $state.raw<{ block: TrainingBlock; handle: GridHandle } | null>(null);
  let hovered = $state<TrainingBlock>();
  let partOutline = $state.raw<{ part: HudPart; x: number; y: number; w: number; h: number }>();
  let revealed = $state<TrainingBlock | null>(null);
  let translation = $state({ x: 0, y: 0 });
  let readout = $state({ x: 0, y: 0, above: true });
  let announcement = $state('');
  let ghost = $state.raw<{ block: TrainingBlock; rect: GridRect }>();
  let scrollFrame = 0;
  let moved = $state(false);
  let pickedPart = false;
  let needed = new Map<TrainingBlock, number>();
  let pointerX = 0;
  let pointerY = 0;
  let trainingRows = $state(0);

  const columns = $derived(gridColumns(layout));
  const rowHeight = GRID_ROW_HEIGHT;
  const widgetById = $derived(new Map(widgets.map((widget) => [widget.id, widget])));
  const widgetIds = $derived([...widgetById.keys()]);
  const visible = $derived<TrainingBlock[]>([...rows.flat(), ...parts, ...widgetIds]);
  const source = $derived(grid ?? (editing ? measured : undefined));
  const base = $derived(
    levelRows(
      populateTrainingGrid({ rows, layout, grid: source, gridWidth, parts, widgets: widgetIds }),
      visible
    )
  );
  const overlaps = $derived(overlappingBlocks(base));
  const headerCovered = $derived.by(() => {
    const header = base.header;
    if (!header) return false;

    return overlaps.some((id) => {
      const rect = base[id];
      if (!rect || id === 'header') return false;

      return (rect.layer ?? 0) > (header.layer ?? 0) && rectsOverlap(rect, header);
    });
  });
  // A part that is still inside its panel keeps the panel active.
  const active = $derived(
    selected && isHudPart(selected) && !visible.includes(selected)
      ? partDefinition(selected).panel
      : selected
  );
  const layerItems = $derived(overlaps.map((id) => ({ id, label: panelName(id) })));
  // Some turns have taller training offers than the turn the layout was saved on.
  const trainingCanGrow = $derived(!editing && cards.training?.detail !== 'full');
  const shown = $derived(
    trainingCanGrow && base.training && trainingRows > base.training.h
      ? growRow(base, 'training', trainingRows, visible)
      : base
  );
  const lifting = $derived(drag?.handle === 'move' && !drag.part);
  // The rest of a row follows while one of its blocks is resized.
  const drawn = $derived(
    drag && target && !drag.part && !lifting ? level(drag.block, target, base) : shown
  );
  const guideHeight = rowHeight * GRID_ROW_STEPS;
  const rowCount = $derived(Math.max(0, ...Object.values(base).map((rect) => rect.y + rect.h)));

  function panelName(block: TrainingBlock) {
    if (isWidgetId(block)) return widgetById.get(block)?.name ?? names[block] ?? 'Widget';

    return names[block] ?? blockLabel(block);
  }

  function current() {
    return retainHiddenBlocks(base, grid);
  }

  function level(block: TrainingBlock, rect: GridRect, grid: TrainingGrid) {
    const blocks = visible.includes(block) ? visible : [...visible, block];
    const after = { ...grid, [block]: { ...grid[block], ...rect } };
    return levelRow({ before: base, after, block, blocks });
  }

  function settle(block: TrainingBlock, rect: GridRect) {
    const target = clampGridRect(block, rect, layout);
    return bringPanelToFront(level(block, target, current()), block);
  }

  function landing(block: TrainingBlock, point: Point): GridRect | undefined {
    const underPointer = document.elementFromPoint(point.x, point.y);
    const viewport = root.closest('.companion-viewport');
    if (!underPointer || !viewport?.contains(underPointer)) return;

    const area = root.getBoundingClientRect();
    if (point.x < area.left || point.x > area.right) return;

    const scale = area.width / root.offsetWidth;
    const { w, h } = grid?.[block] ?? initialBlockSize(block, layout, gridWidth);
    const x = ((point.x - area.x) * columns) / area.width - w / 2;
    const y = (point.y - area.y) / scale / rowHeight - h / 2;
    const rect = clampGridRect(block, { x, y, w, h }, layout);
    return snapToRow({ grid: base, block, rect, blocks: visible, layout });
  }

  function scrollNearEdge(point: Point) {
    const viewport = root.closest<HTMLElement>('.companion-viewport');
    if (!viewport) return;

    const { top, bottom } = viewport.getBoundingClientRect();
    if (point.y > bottom - 40) viewport.scrollTop += 12;
    else if (point.y < top + 40) viewport.scrollTop -= 12;
  }

  function preview(block: TrainingBlock, point: Point) {
    scrollNearEdge(point);
    const rect = landing(block, point);
    ghost = rect && { block, rect };
    return rect !== undefined;
  }

  function place(block: TrainingBlock, rect: GridRect) {
    const isNew = !grid?.[block];
    ongridchange(settle(block, rect), block);
    onselect(block);
    if (isNew && isHudPart(block)) void growToContent(block);
    announcement = `${panelName(block)} placed at column ${rect.x + 1}, row ${rect.y + 1}.`;
  }

  async function focusBlock(block: TrainingBlock) {
    await tick();
    const panel = root.querySelector<HTMLElement>(`[data-training-block="${block}"]`);
    panel?.querySelector<HTMLButtonElement>('.panel-handle')?.focus({ preventScroll: true });
    panel?.scrollIntoView({ block: 'nearest' });
  }

  const surface: CanvasSurface = {
    get placed() {
      return visible;
    },
    get columns() {
      return columns;
    },
    get draw() {
      return draw;
    },
    rect: (block) => base[block],
    preview,
    drop(block, point) {
      ghost = undefined;
      const rect = landing(block, point);
      if (!rect) return false;

      place(block, rect);
      return true;
    },
    clearPreview: () => (ghost = undefined),
    add(block) {
      const size = initialBlockSize(block, layout, gridWidth);
      const known = grid?.[block];
      const rect = known ?? addGridBlock(current(), block, layout, size)[block];
      if (!rect) return;

      ongridchange(settle(block, rect), block);
      onselect(block);
      if (!known && isHudPart(block)) void growToContent(block);
      void focusBlock(block);
    },
    move: (block, rect) => commit(block, clampGridRect(block, rect, layout)),
    toFront: (block) => ongridchange(bringPanelToFront(current(), block)),
    toBack: (block) => ongridchange(sendPanelToBack(current(), block)),
    fitHeight,
    refit
  };

  /** Rows the content of a block needs at its current width. */
  function contentRows(block: TrainingBlock) {
    const panel = root.querySelector<HTMLElement>(`[data-training-block="${block}"]`);
    const content = panel?.querySelector<HTMLElement>('.panel-content');
    const frame = panel?.querySelector<HTMLElement>('.panel-viewport');
    if (!panel || !content || !frame) return;

    // Lists stretch into the free height, so measure them without it.
    content.style.flex = '0 0 auto';
    const scale = panel.getBoundingClientRect().height / panel.offsetHeight;
    const needed = content.getBoundingClientRect().height / scale;
    content.style.flex = '';
    const edges = panel.offsetHeight - frame.offsetHeight;
    return Math.ceil((needed + edges) / rowHeight);
  }

  function fitHeight(block: TrainingBlock) {
    const rect = base[block];
    const h = Math.max(...rowOf(base, block, visible).map((id) => contentRows(id) ?? 0));
    if (rect && h) commit(block, { ...rect, h });
  }

  /** Rows that the content of a row of parts needs. Stats scale with their block instead. */
  function measureRows() {
    const result = new Map<TrainingBlock, number>();
    for (const block of visible) {
      if (!isHudPart(block) || isStatBlock(block) || result.has(block)) continue;

      const row = rowOf(base, block, visible);
      const h = Math.max(...row.map((id) => contentRows(id) ?? 0));
      for (const id of row) result.set(id, h);
    }

    return result;
  }

  async function refit() {
    const before = needed;
    await tick();
    if (!root) return;

    needed = measureRows();
    let next = current();
    let changed = false;
    for (const [block, h] of needed) {
      const rect = next[block];
      const previous = before.get(block);
      if (!rect || !previous || h === rect.h || h === previous) continue;

      // A row with a height of its own keeps it for as long as everything fits.
      if (previous > rect.h || (previous < rect.h && h < rect.h)) continue;

      next =
        h > rect.h
          ? growRow(next, block, h, visible)
          : level(block, clampGridRect(block, { ...rect, h }, layout), next);
      changed = true;
    }

    if (changed) ongridchange(next);
  }

  /** How much a reading shows depends on the turn, so a new block starts tall enough for it. */
  async function growToContent(block: TrainingBlock) {
    await tick();
    const rect = base[block];
    const h = contentRows(block);
    if (rect && h && h > rect.h) ongridchange(growRow(current(), block, h, visible));
  }

  async function hide(block: TrainingBlock) {
    const index = visible.indexOf(block);
    const name = panelName(block);
    onhide(block);
    onselect(undefined);
    announcement = `${name} moved to the sidebar.`;
    await focusBlock(visible[index] ?? 'header');
  }

  function dock(part: HudPart) {
    const { panel } = partDefinition(part);
    ongridchange(dockPart(current(), part));
    onselect(panel);
    announcement = `${panelName(part)} is back in ${blockLabel(panel)}.`;
  }

  async function revealPanel(id: string) {
    const block = overlaps.find((item) => item === id);
    if (!block) return;

    revealed = block;
    await tick();
    const panel = root.querySelector<HTMLElement>(`[data-training-block="${block}"]`);
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView({ block: 'nearest' });
    announcement = `${panelName(block)} brought to front.`;
  }

  function commit(block: TrainingBlock, rect: GridRect) {
    const start = base[block];
    if (!start) return;
    if (rect.x === start.x && rect.y === start.y && rect.w === start.w && rect.h === start.h)
      return;

    ongridchange(settle(block, rect));
    announcement = `${panelName(block)}, column ${rect.x + 1}, row ${rect.y + 1}, ${rect.w} columns by ${rect.h} rows.`;
  }

  function adjustWithKey(event: KeyboardEvent, block: TrainingBlock, handle: GridHandle) {
    const start = base[block];
    if (drag || !start) return;

    if (handle === 'move' && (event.key === 'Delete' || event.key === 'Backspace')) {
      event.preventDefault();
      if (block !== 'header') void hide(block);
      return;
    }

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

  /** The smallest part of `block` under the pointer. */
  function partAt(block: TrainingBlock, point: Point) {
    const panel = root.querySelector<HTMLElement>(`[data-training-block="${block}"]`);
    if (!panel) return;

    let best: { part: HudPart; rect: DOMRect } | undefined;
    for (const element of panel.querySelectorAll<HTMLElement>('[data-part]')) {
      const part = element.dataset.part;
      const rect = element.getBoundingClientRect();
      const inside =
        point.x >= rect.left &&
        point.x <= rect.right &&
        point.y >= rect.top &&
        point.y <= rect.bottom;
      if (!inside || !isHudPart(part) || part === block) continue;
      if (!best || rect.width * rect.height < best.rect.width * best.rect.height)
        best = { part, rect };
    }

    return best;
  }

  function outlinePart(event: PointerEvent, block: TrainingBlock) {
    if (drag) return;

    hovered = block;
    const found =
      active === block ? partAt(block, { x: event.clientX, y: event.clientY }) : undefined;
    if (!found) {
      partOutline = undefined;
      return;
    }

    const area = root.getBoundingClientRect();
    const zoom = area.width / root.offsetWidth;
    partOutline = {
      part: found.part,
      x: (found.rect.left - area.left) / zoom,
      y: (found.rect.top - area.top) / zoom,
      w: found.rect.width / zoom,
      h: found.rect.height / zoom
    };
  }

  function startDrag(
    event: PointerEvent & { currentTarget: HTMLButtonElement },
    block: TrainingBlock,
    handle: GridHandle
  ) {
    const start = base[block];
    if (!start || drag || !event.isPrimary || event.button !== 0) return;

    event.preventDefault();
    window.getSelection?.()?.removeAllRanges();
    const bounds = root.getBoundingClientRect();
    const zoom = bounds.width / root.offsetWidth;
    const point = { x: event.clientX, y: event.clientY };
    const part = handle === 'move' && active === block ? partAt(block, point)?.part : undefined;
    keyboard = null;
    moved = false;
    pickedPart = false;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag = {
      block,
      handle,
      start,
      part,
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
    if (drag.handle === 'move' && !moved) {
      if (distance < 4) return;
      moved = true;
      partOutline = undefined;
    }

    if (drag.part) {
      const rect = landing(drag.part, { x: pointerX, y: pointerY });
      ghost = rect && { block: drag.part, rect };
      return;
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
    const rect = adjustPanel({
      block,
      handle,
      start,
      layout,
      dx: Math.round(dx),
      dy: Math.round(dy)
    });
    target =
      handle === 'move' ? snapToRow({ grid: base, block, rect, blocks: visible, layout }) : rect;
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
    ghost = undefined;
    translation.x = 0;
    translation.y = 0;
    cancelAnimationFrame(scrollFrame);
    scrollFrame = 0;
    if (button.hasPointerCapture(pointer)) button.releasePointerCapture(pointer);
  }

  function drop(event: PointerEvent) {
    if (drag?.pointer !== event.pointerId) return;

    trackDrag(event);
    const { block, part } = drag;
    const landed = ghost;
    const next = target;
    cancelDrag();
    if (part) {
      if (landed) place(part, landed.rect);
      else if (!moved) {
        pickedPart = true;
        onselect(part);
      }

      return;
    }

    if (next && moved) onselect(block);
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
    if (!editing) return;

    base;
    void tick().then(() => {
      if (root) needed = measureRows();
    });
  });

  $effect(() => {
    if (!trainingCanGrow || !visible.includes('training')) return;

    base;
    gridWidth;
    const panel = root.querySelector<HTMLElement>('[data-training-block="training"]');
    if (!panel) return;

    function measureTraining() {
      const isSummary = panel?.querySelector('.compact-panel') !== null;
      trainingRows = isSummary ? 0 : (contentRows('training') ?? 0);
    }

    measureTraining();
    const observer = new MutationObserver(measureTraining);
    observer.observe(panel, { childList: true, characterData: true, subtree: true });

    return () => observer.disconnect();
  });

  $effect(() => {
    if (!editing) return;

    canvas.surface = surface;
    return () => {
      canvas.surface = undefined;
      ghost = undefined;
      partOutline = undefined;
      hovered = undefined;
    };
  });

  onDestroy(cancelDrag);
</script>

<svelte:window
  onblur={cancelDrag}
  onkeydown={handleEscape}
/>

{#if !editing && headerCovered}
  <div class="layout-toolbar">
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
  </div>
{/if}

<div
  bind:this={root}
  bind:clientWidth={gridWidth}
  class="panel-grid"
  role="group"
  aria-label="Career panels"
  class:editing
  class:dragging={drag !== null && moved}
  style:--panel-count={TRAINING_BLOCKS.length}
  style:grid-template-columns={`repeat(${columns}, minmax(0, 1fr))`}
  style:grid-auto-rows={`${rowHeight}px`}
  style:height={drag ? `${drag.height}px` : undefined}
  style:min-height={editing ? `${(rowCount + 24) * rowHeight}px` : undefined}
  onpointermove={trackDrag}
  onpointerup={drop}
  onpointercancel={cancelDrag}
  onlostpointercapture={cancelDrag}
  ondragstart={(event) => editing && event.preventDefault()}
  onselectstart={(event) => editing && event.preventDefault()}
  onpointerleave={() => {
    hovered = undefined;
    partOutline = undefined;
  }}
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
        <circle
          cx="1"
          cy="1"
          r="1"
          fill="currentColor"
        />
      </pattern>
      <rect
        width="100%"
        height="100%"
        fill={`url(#${patternId})`}
      />
    </svg>
    <button
      type="button"
      class="deselect"
      tabindex="-1"
      aria-label="Deselect"
      onclick={() => onselect(undefined)}
    ></button>
    {#if ghost}
      <TrainingPlacement
        block={ghost.block}
        {panelName}
        target={ghost.rect}
        grid={base}
        lifting
        {columns}
        {rowHeight}
      />
    {:else if target && drag && !drag.part}
      <TrainingPlacement
        block={drag.block}
        {panelName}
        start={drag.start}
        {target}
        grid={base}
        {lifting}
        {readout}
        zoom={drag.zoom}
        {columns}
        {rowHeight}
      />
    {:else if keyboard}
      {@const rect = base[keyboard.block]}
      {#if rect}
        <TrainingPlacement
          block={keyboard.block}
          {panelName}
          target={rect}
          grid={base}
          lifting={keyboard.handle === 'move'}
          {columns}
          {rowHeight}
        />
      {/if}
    {/if}
  {/if}
  {#each visible as block (block)}
    {@const moving = drag?.block === block && !drag.part}
    {@const rect = drawn[block]}
    {@const name = panelName(block)}
    {@const card = cards[block]}
    {#if rect}
      <div
        data-training-block={block}
        data-heading={card?.heading}
        data-translucent={isBlockTranslucent(card, backdrop) ? '' : undefined}
        class:selected={editing && active === block}
        data-grid-x={rect.x}
        data-grid-y={rect.y}
        data-grid-w={rect.w}
        data-grid-h={rect.h}
        tabindex="-1"
        style={blockStyle(card)}
        style:grid-column={`${rect.x + 1} / span ${rect.w}`}
        style:grid-row={`${rect.y + 1} / span ${rect.h}`}
        style:--panel-layer={base[block]?.layer ?? 0}
        class:stat-panel={!isWidgetId(block) && isStatBlock(block)}
        class:revealed={revealed === block}
        class:moving
        class:lifted={moving && lifting && moved}
        style:--move-x={moving ? `${translation.x}px` : undefined}
        style:--move-y={moving ? `${translation.y}px` : undefined}
      >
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
            {card}
            headerWithoutStats={block === 'header' && headerWithoutStats}
            {editing}
            {onedit}
            summary={summaries[block]}
            savedHeight={(base[block]?.h ?? rect.h) * rowHeight}
          >
            {#if isHudPart(block)}
              {@render partCell(block)}
            {:else}
              {@render blocks[block]?.()}
            {/if}
          </TrainingPanelContent>
        {/if}
        {#if editing}
          <button
            type="button"
            class="panel-handle"
            aria-label={`Move ${name}`}
            aria-pressed={active === block}
            aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Delete"
            title={`${name}. Click for settings, drag to move.`}
            onclick={(event) => {
              if (event.detail === 0 || (!moved && !pickedPart)) onselect(block);
            }}
            onpointerdown={(event) => startDrag(event, block, 'move')}
            onpointermove={(event) => outlinePart(event, block)}
            onkeydown={(event) => adjustWithKey(event, block, 'move')}
            onblur={() => (keyboard = null)}
          ></button>
          {#if !drag && (active === block || hovered === block)}
            {@const blockScale = Math.round(((card?.size ?? 100) * hudScale) / 100)}
            <div
              class="block-tag"
              class:inside={rect.y * rowHeight < 26}
            >
              <span>{name}</span>
              {#if active === block}
                {#if isHudPart(block)}
                  <IconButton
                    icon="back"
                    size="sm"
                    label={`Return ${name} to ${blockLabel(partDefinition(block).panel)}`}
                    onclick={() => isHudPart(block) && dock(block)}
                  />
                {/if}
                {#if block !== 'header'}
                  <IconButton
                    icon="eye-off"
                    size="sm"
                    label={`Hide ${name}`}
                    onclick={() => hide(block)}
                  />
                {/if}
              {/if}
            </div>
            <div
              class="block-metrics"
              class:inside={rect.y * rowHeight < 26}
              data-block-metrics
              aria-hidden="true"
            >
              <span>X {rect.x + 1} Y {rect.y + 1}</span>
              <span>{rect.w}×{rect.h}</span>
              <span>{blockScale}%</span>
            </div>
          {/if}
          {#each RESIZE_HANDLES as side (side)}
            <button
              class="resize"
              type="button"
              data-resize={side}
              aria-keyshortcuts={side === 'se'
                ? 'ArrowLeft ArrowRight ArrowUp ArrowDown'
                : undefined}
              aria-label={side === 'se' ? `Resize ${name}` : `Resize ${name} (${side})`}
              title={`Drag to resize ${name}`}
              tabindex={side === 'se' ? 0 : -1}
              onpointerdown={(event) => startDrag(event, block, side)}
              onkeydown={(event) => adjustWithKey(event, block, side)}
              onblur={() => (keyboard = null)}
            ></button>
          {/each}
        {/if}
      </div>
    {/if}
  {/each}
  {#if partOutline && !drag}
    <div
      class="part-outline"
      aria-hidden="true"
      style:left={`${partOutline.x}px`}
      style:top={`${partOutline.y}px`}
      style:width={`${partOutline.w}px`}
      style:height={`${partOutline.h}px`}
    >
      <span>Drag out {panelName(partOutline.part)}</span>
    </div>
  {/if}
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
  @import './panel-appearance.css';
</style>
