<script lang="ts">
  import { onDestroy, type Snippet } from 'svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import { getHudCanvas } from './hud-canvas.svelte';
  import type { TrainingBlock } from './training-layout';

  interface Props {
    block: TrainingBlock;
    name: string;
    /** Size the content is drawn at before it is scaled into the card. */
    width: number;
    height: number;
    /** Runs before the block is placed, for a widget that is not saved yet. */
    onplace?: () => void;
    onedit?: () => void;
    children: Snippet;
  }

  let { block, name, width, height, onplace, onedit, children }: Props = $props();

  const canvas = getHudCanvas();
  const MAX_HEIGHT = 104;

  let card: HTMLButtonElement;
  let boxWidth = $state(0);
  let seen = $state(false);
  let drag = $state<{ id: number; x: number; y: number }>();
  let pointer = $state({ x: 0, y: 0, over: false });
  let dragging = $state(false);
  let suppressClick = false;

  // Small readings may grow a little, so a row of cards looks even.
  const scale = $derived(Math.min(1.3, boxWidth / width));
  const boxHeight = $derived(Math.min(MAX_HEIGHT, height * scale));

  function place(action: () => void) {
    onplace?.();
    action();
  }

  function start(event: PointerEvent) {
    suppressClick = false;
    if (event.pointerType === 'touch' || !event.isPrimary || event.button !== 0) return;

    card.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function track(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    if (!dragging && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;

    dragging = true;
    suppressClick = true;
    const point = { x: event.clientX, y: event.clientY };
    pointer = { ...point, over: canvas.surface?.preview(block, point) ?? false };
  }

  function cancel() {
    if (dragging) canvas.surface?.clearPreview();
    dragging = false;
    drag = undefined;
  }

  function finish(event: PointerEvent) {
    if (drag?.id !== event.pointerId || !dragging) return;

    const point = { x: event.clientX, y: event.clientY };
    const lands = canvas.surface?.preview(block, point);
    cancel();
    if (lands) place(() => canvas.surface?.drop(block, point));
  }

  // Dozens of live previews would slow the HUD down, so each one starts when it scrolls into view.
  $effect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) seen = true;
      },
      { rootMargin: '160px' }
    );
    observer.observe(card);

    return () => observer.disconnect();
  });

  onDestroy(cancel);
</script>

<svelte:window onblur={cancel} />

<div
  class="palette-card"
  class:wide={width > 280}
>
  <button
    bind:this={card}
    type="button"
    class="source"
    class:dragging
    aria-label={`Add ${name}`}
    title={`Drag ${name} onto the HUD, or click to add it`}
    onpointerdown={start}
    onpointermove={track}
    onpointerup={finish}
    onlostpointercapture={cancel}
    onclick={(event) => {
      if (!suppressClick || event.detail === 0) place(() => canvas.surface?.add(block));
    }}
  >
    <span
      bind:clientWidth={boxWidth}
      class="box"
      style:height={`${boxHeight}px`}
    >
      {#if seen}
        <span
          class="drawing"
          inert
          aria-hidden="true"
          style:width={`${width}px`}
          style:height={`${height}px`}
          style:zoom={scale}
        >
          {@render children()}
        </span>
      {/if}
    </span>
    <span class="name">{name}</span>
  </button>
  {#if onedit}
    <span class="edit">
      <IconButton
        icon="edit"
        size="sm"
        label={`Edit ${name}`}
        onclick={onedit}
      />
    </span>
  {/if}
</div>

{#if dragging && !pointer.over}
  <span
    class="drag-chip"
    style:left={`${pointer.x + 12}px`}
    style:top={`${pointer.y + 12}px`}
  >
    {name}
  </span>
{/if}

<style>
  .palette-card {
    position: relative;
    min-width: 0;
  }

  .source {
    display: block;
    width: 100%;
    padding: 0;
    overflow: hidden;
    border: 1px solid var(--border-primary);
    border-radius: var(--radius-sm);
    background: var(--card-surface-bg);
    color: var(--text-primary);
    font: inherit;
    text-align: left;
    cursor: grab;
    user-select: none;
  }

  .source:hover {
    border-color: var(--border-strong);
  }

  .source:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 1px;
  }

  .source.dragging {
    opacity: 0.5;
    cursor: grabbing;
  }

  .palette-card.wide {
    grid-column: 1 / -1;
  }

  .box {
    display: flex;
    align-items: safe center;
    justify-content: center;
    overflow: hidden;
    min-height: 36px;
  }

  .drawing {
    flex: none;
    display: flex;
    flex-direction: column;
    justify-content: center;
    pointer-events: none;
  }

  .name {
    display: block;
    padding: 3px 7px 4px;
    overflow: hidden;
    border-top: 1px solid var(--border-subtle);
    background: var(--card-surface-bg);
    font-size: var(--font-xs);
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .edit {
    position: absolute;
    right: 0;
    bottom: 0;
  }

  .edit :global(.icon-button) {
    width: 25px;
    height: 25px;
  }

  .edit :global(svg) {
    width: 14px;
    height: 14px;
  }

  .palette-card:has(.edit) .name {
    padding-right: 28px;
  }

  .drag-chip {
    position: fixed;
    z-index: 40;
    padding: 4px 8px;
    border-radius: var(--radius-xs);
    background: var(--color-accent);
    color: var(--button-primary-text);
    font-size: var(--font-xs);
    font-weight: 700;
    pointer-events: none;
  }
</style>
