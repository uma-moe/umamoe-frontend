<script lang="ts">
  import { onDestroy } from 'svelte';
  import {
    distanceToPercent,
    formatMetres,
    normalizeTrackRange,
    ratioToDistance,
    updateTrackEdge,
    type TrackRangeEdge
  } from './track-range';

  interface Props {
    /** Names the range for assistive technology, such as "Activation distance". */
    label: string;
    /** The length the handles move along, in the unit `start` and `end` use. */
    distance: number;
    /** Where the range starts; nothing while it starts where the course does. */
    start?: number | undefined;
    /** Where the range ends; nothing while it ends where the course does. */
    end?: number | undefined;
    step?: number;
    /** The least the two handles keep apart. */
    minSpan?: number;
    /** How a handle's place is said, when `start` and `end` are not metres. */
    format?: (value: number) => string;
    onchange?: (start: number | undefined, end: number | undefined) => void;
    ondragstart?: () => void;
    ondragend?: (start: number | undefined, end: number | undefined) => void;
  }

  /**
   * The two handles of TrackRangeInput on their own, laid over a plot that already draws the course. The parent is
   * the positioned box they span; everything between them stays open to the pointer.
   */
  let {
    label,
    distance,
    start = $bindable<number | undefined>(undefined),
    end = $bindable<number | undefined>(undefined),
    step = 1,
    minSpan = 0,
    format = formatMetres,
    onchange,
    ondragstart,
    ondragend
  }: Props = $props();

  /** Shift moves a handle this many steps a key press. */
  const COARSE_STEPS = 5;

  let overlay = $state<HTMLDivElement>();
  let activeEdge = $state<TrackRangeEdge>('start');
  let dragging = $state<TrackRangeEdge | null>(null);
  let pointerFocused = $state<TrackRangeEdge | null>(null);
  let stopDrag: (() => void) | undefined;

  onDestroy(() => {
    stopDrag?.();
  });

  const maxDistance = $derived(Number.isFinite(distance) && distance > 0 ? distance : 0);
  const normalized = $derived(normalizeTrackRange({ start, end, distance: maxDistance }));
  const startPercent = $derived(distanceToPercent(normalized.start, maxDistance));
  const endPercent = $derived(distanceToPercent(normalized.end, maxDistance));

  // Handles that meet at an end of the course leave the one that can still move on top.
  const startOnTop = $derived.by(() => {
    if (normalized.start === normalized.end) {
      if (normalized.start >= maxDistance) return true;
      if (normalized.end <= 0) return false;
    }

    return activeEdge === 'start';
  });

  function moveEdge(edge: TrackRangeEdge, value: number) {
    const held =
      edge === 'start'
        ? Math.min(value, normalized.end - minSpan)
        : Math.max(value, normalized.start + minSpan);

    const next = updateTrackEdge({
      edge,
      value: held,
      start,
      end,
      distance: maxDistance,
      step,
      nullable: true
    });
    if (next.start === start && next.end === end) return;

    start = next.start;
    end = next.end;
    onchange?.(start, end);
  }

  function distanceAtClientX(clientX: number): number {
    if (!overlay || maxDistance <= 0) return 0;

    const box = overlay.getBoundingClientRect();
    return ratioToDistance((clientX - box.left) / Math.max(1, box.width), maxDistance, step);
  }

  function beginDrag(event: PointerEvent, edge: TrackRangeEdge) {
    if (event.button !== 0) return;

    stopDrag?.();
    const handle = event.currentTarget as HTMLElement;
    const pointerId = event.pointerId;
    event.preventDefault();
    event.stopPropagation();
    try {
      handle.setPointerCapture(pointerId);
    } catch {
      // Synthetic or cancelled pointers may not support capture; window listeners still track the drag.
    }
    pointerFocused = edge;
    handle.focus({ preventScroll: true });
    activeEdge = edge;
    dragging = edge;
    ondragstart?.();

    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return;
      moveEdge(edge, distanceAtClientX(move.clientX));
    };

    const cleanup = () => {
      dragging = null;
      stopDrag = undefined;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };

    const onEnd = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== pointerId) return;
      cleanup();
      ondragend?.(start, end);
    };

    stopDrag = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  }

  function nudge(event: KeyboardEvent, edge: TrackRangeEdge) {
    const current = edge === 'start' ? normalized.start : normalized.end;
    const delta = event.shiftKey ? step * COARSE_STEPS : step;
    const targets: Record<string, number> = {
      ArrowLeft: current - delta,
      ArrowDown: current - delta,
      ArrowRight: current + delta,
      ArrowUp: current + delta,
      Home: edge === 'start' ? 0 : normalized.start,
      End: edge === 'start' ? normalized.end : maxDistance
    };

    const target = targets[event.key];
    if (target === undefined) return;

    if (pointerFocused === edge) pointerFocused = null;
    event.preventDefault();
    event.stopPropagation();
    activeEdge = edge;
    moveEdge(edge, target);
  }
</script>

{#snippet handle(edge: TrackRangeEdge)}
  {@const value = edge === 'start' ? normalized.start : normalized.end}
  {@const percent = edge === 'start' ? startPercent : endPercent}
  <div
    class="track-handle {edge}"
    class:on-top={edge === 'start' ? startOnTop : !startOnTop}
    class:active={dragging === edge}
    class:pointer-focus={pointerFocused === edge}
    class:align-left={percent < 12}
    class:align-right={percent > 88}
    role="slider"
    tabindex="0"
    aria-label={label + ' ' + edge}
    aria-valuemin={edge === 'start' ? 0 : Math.min(maxDistance, normalized.start + minSpan)}
    aria-valuemax={edge === 'start' ? Math.max(0, normalized.end - minSpan) : maxDistance}
    aria-valuenow={value}
    aria-valuetext={format(value)}
    title={'Drag to set the ' + edge + ' (' + format(value) + ')'}
    style:left={percent + '%'}
    onpointerdown={(event) => beginDrag(event, edge)}
    onkeydown={(event) => nudge(event, edge)}
    onfocus={() => (activeEdge = edge)}
    onblur={() => {
      if (pointerFocused === edge) pointerFocused = null;
    }}
  >
    <span
      class="handle-grip"
      aria-hidden="true"
    ></span>
    <span
      class="handle-readout"
      aria-hidden="true"
    >
      {format(value)}
    </span>
  </div>
{/snippet}

<div
  class="track-overlay"
  bind:this={overlay}
>
  {#if normalized.narrowed}
    <div
      class="track-scrim"
      style:left="0"
      style:width={startPercent + '%'}
    ></div>
    <div
      class="track-scrim"
      style:left={endPercent + '%'}
      style:right="0"
    ></div>
  {/if}
  {@render handle('start')}
  {@render handle('end')}
</div>

<style>
  @import './track-range-handles.css';
</style>
