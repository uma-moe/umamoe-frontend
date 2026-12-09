<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import { finalSpurtSection, FINAL_SPURT_HELP } from '@/lib/race/final-spurt';
  import {
    clampDistance,
    commitTypedDistance,
    describeTrackPosition,
    distanceToPercent,
    formatMetres,
    normalizeTrackRange,
    panTrackRange,
    ratioToDistance,
    sweepTrackRange,
    trackPhases,
    trackSections,
    trackSlopes,
    updateTrackEdge,
    type TrackRangeCourse,
    type TrackRangeEdge
  } from './track-range';

  interface Props {
    id?: string;
    label: string;
    distance: number;
    course?: TrackRangeCourse;
    start?: number | undefined;
    end?: number | undefined;
    step?: number;
    nullable?: boolean;
    startLabel?: string;
    endLabel?: string;
    disabled?: boolean;
    onchange?: (start: number | undefined, end: number | undefined) => void;
  }

  let {
    id,
    label,
    distance,
    course,
    start = $bindable<number | undefined>(undefined),
    end = $bindable<number | undefined>(undefined),
    step = 1,
    nullable = false,
    startLabel = 'Start',
    endLabel = 'End',
    disabled = false,
    onchange
  }: Props = $props();

  const generatedId = $props.id();
  const baseId = $derived(id ?? generatedId);
  const startInputId = $derived(baseId + '-start');
  const endInputId = $derived(baseId + '-end');

  let plot = $state<HTMLDivElement>();
  let activeEdge = $state<TrackRangeEdge>('start');
  let dragging = $state<'start' | 'end' | 'pan' | 'sweep' | null>(null);
  let pointerFocused = $state<TrackRangeEdge | null>(null);
  let hoverDistance = $state<number | undefined>(undefined);
  let editingEdge = $state<TrackRangeEdge | null>(null);
  let startDraft = $state('');
  let endDraft = $state('');

  const maxDistance = $derived(
    Number.isFinite(distance) && distance > 0 ? Math.round(distance) : 0
  );
  const effectiveDisabled = $derived(disabled || maxDistance <= 0);
  const normalized = $derived(normalizeTrackRange({ start, end, distance: maxDistance }));

  const startPercent = $derived(distanceToPercent(normalized.start, maxDistance));
  const endPercent = $derived(distanceToPercent(normalized.end, maxDistance));
  const hoverPercent = $derived(
    hoverDistance === undefined ? undefined : distanceToPercent(hoverDistance, maxDistance)
  );

  const phases = $derived(trackPhases(maxDistance));
  const sections = $derived(trackSections(course));
  const slopes = $derived(trackSlopes(course));
  const spurtPercent = $derived(
    maxDistance > 0 ? distanceToPercent(finalSpurtSection(maxDistance).start, maxDistance) : 0
  );

  const startInputValue = $derived(
    editingEdge === 'start'
      ? startDraft
      : start === undefined
        ? nullable
          ? ''
          : String(Math.round(normalized.start))
        : String(Math.round(start))
  );

  const endInputValue = $derived(
    editingEdge === 'end'
      ? endDraft
      : end === undefined
        ? nullable
          ? ''
          : String(Math.round(normalized.end))
        : String(Math.round(end))
  );

  const startOnTop = $derived.by(() => {
    if (normalized.start === normalized.end) {
      if (normalized.start >= maxDistance) return true;
      if (normalized.end <= 0) return false;
    }

    return activeEdge === 'start';
  });

  const activeDistance = $derived.by(() => {
    if (dragging === 'start') return normalized.start;
    if (dragging === 'end') return normalized.end;
    if (hoverDistance !== undefined && dragging === null) return hoverDistance;

    return undefined;
  });

  const statusText = $derived.by(() => {
    if (maxDistance <= 0) return 'No course distance';

    if (activeDistance !== undefined) {
      const place = describeTrackPosition(activeDistance, maxDistance, course);
      return place ? formatMetres(activeDistance) + ', ' + place : formatMetres(activeDistance);
    }

    if (normalized.narrowed) {
      const span = Math.round(normalized.end - normalized.start);
      return (
        Math.round(normalized.start).toLocaleString('en-US') +
        ' - ' +
        formatMetres(normalized.end) +
        ' (' +
        span.toLocaleString('en-US') +
        ' m)'
      );
    }

    return 'Full course (' + formatMetres(maxDistance) + ')';
  });

  function applyRange(next: { start: number | undefined; end: number | undefined }) {
    if (next.start === start && next.end === end) return;
    start = next.start;
    end = next.end;
    onchange?.(start, end);
  }

  function distanceAtClientX(clientX: number): number {
    if (!plot || maxDistance <= 0) return 0;

    const box = plot.getBoundingClientRect();
    const ratio = (clientX - box.left) / Math.max(1, box.width);
    return ratioToDistance(ratio, maxDistance, step);
  }

  function rawDistanceAtClientX(clientX: number): number {
    if (!plot || maxDistance <= 0) return 0;

    const box = plot.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - box.left) / Math.max(1, box.width)));
    return ratio * maxDistance;
  }

  function beginEdgeDrag(event: PointerEvent, edge: TrackRangeEdge) {
    if (effectiveDisabled || event.button !== 0) return;

    const handle = event.currentTarget as HTMLElement;
    event.preventDefault();
    event.stopPropagation();
    handle.setPointerCapture(event.pointerId);
    pointerFocused = edge;
    handle.focus({ preventScroll: true });

    activeEdge = edge;
    dragging = edge;
    editingEdge = null;
    hoverDistance = undefined;

    const onMove = (move: PointerEvent) => {
      applyRange(
        updateTrackEdge({
          edge,
          value: distanceAtClientX(move.clientX),
          start,
          end,
          distance: maxDistance,
          step,
          nullable
        })
      );
    };

    const onEnd = () => {
      dragging = null;
      hoverDistance = undefined;
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onEnd);
      handle.removeEventListener('pointercancel', onEnd);
    };

    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onEnd);
    handle.addEventListener('pointercancel', onEnd);
  }

  function beginWindowPan(event: PointerEvent) {
    if (effectiveDisabled || !normalized.narrowed || event.button !== 0) return;

    const surface = event.currentTarget as HTMLElement;
    event.preventDefault();
    event.stopPropagation();
    surface.setPointerCapture(event.pointerId);

    const originDistance = rawDistanceAtClientX(event.clientX);
    const anchorStart = normalized.start;
    const anchorEnd = normalized.end;
    dragging = 'pan';
    editingEdge = null;
    hoverDistance = undefined;

    const onMove = (move: PointerEvent) => {
      const delta = rawDistanceAtClientX(move.clientX) - originDistance;
      applyRange(
        panTrackRange({
          delta,
          anchorStart,
          anchorEnd,
          distance: maxDistance,
          step,
          nullable
        })
      );
    };

    const onEnd = () => {
      dragging = null;
      hoverDistance = undefined;
      surface.removeEventListener('pointermove', onMove);
      surface.removeEventListener('pointerup', onEnd);
      surface.removeEventListener('pointercancel', onEnd);
    };

    surface.addEventListener('pointermove', onMove);
    surface.addEventListener('pointerup', onEnd);
    surface.addEventListener('pointercancel', onEnd);
  }

  function beginPlotPointer(event: PointerEvent) {
    if (effectiveDisabled || event.button !== 0) return;

    const surface = event.currentTarget as HTMLElement;
    event.preventDefault();
    surface.setPointerCapture(event.pointerId);
    editingEdge = null;
    hoverDistance = undefined;

    const clicked = distanceAtClientX(event.clientX);

    if (normalized.narrowed) {
      const targetEdge: TrackRangeEdge =
        clicked <= normalized.start
          ? 'start'
          : clicked >= normalized.end
            ? 'end'
            : Math.abs(clicked - normalized.start) <= Math.abs(clicked - normalized.end)
              ? 'start'
              : 'end';

      activeEdge = targetEdge;
      dragging = targetEdge;
      applyRange(
        updateTrackEdge({
          edge: targetEdge,
          value: clicked,
          start,
          end,
          distance: maxDistance,
          step,
          nullable
        })
      );

      const onMove = (move: PointerEvent) => {
        applyRange(
          updateTrackEdge({
            edge: targetEdge,
            value: distanceAtClientX(move.clientX),
            start,
            end,
            distance: maxDistance,
            step,
            nullable
          })
        );
      };

      const onEnd = () => {
        dragging = null;
        hoverDistance = undefined;
        surface.removeEventListener('pointermove', onMove);
        surface.removeEventListener('pointerup', onEnd);
        surface.removeEventListener('pointercancel', onEnd);
      };

      surface.addEventListener('pointermove', onMove);
      surface.addEventListener('pointerup', onEnd);
      surface.addEventListener('pointercancel', onEnd);
      return;
    }

    // On an unfiltered track, sweeping draws a new window; a single click moves the nearer edge.
    const originX = event.clientX;
    let swept = false;
    dragging = 'sweep';

    const onMove = (move: PointerEvent) => {
      if (!swept && Math.abs(move.clientX - originX) < 5) return;
      swept = true;
      const current = distanceAtClientX(move.clientX);
      activeEdge = current >= clicked ? 'end' : 'start';
      applyRange(
        sweepTrackRange({
          anchor: clicked,
          current,
          distance: maxDistance,
          step,
          nullable
        })
      );
    };

    const onEnd = () => {
      if (!swept) {
        const edge: TrackRangeEdge = clicked <= maxDistance / 2 ? 'start' : 'end';
        activeEdge = edge;
        applyRange(
          updateTrackEdge({
            edge,
            value: clicked,
            start,
            end,
            distance: maxDistance,
            step,
            nullable
          })
        );
      }

      dragging = null;
      hoverDistance = undefined;
      surface.removeEventListener('pointermove', onMove);
      surface.removeEventListener('pointerup', onEnd);
      surface.removeEventListener('pointercancel', onEnd);
    };

    surface.addEventListener('pointermove', onMove);
    surface.addEventListener('pointerup', onEnd);
    surface.addEventListener('pointercancel', onEnd);
  }

  function nudgeEdge(event: KeyboardEvent, edge: TrackRangeEdge) {
    if (effectiveDisabled) return;

    const current = edge === 'start' ? normalized.start : normalized.end;
    const baseStep = Math.max(step, 10);
    const delta = event.shiftKey ? Math.max(baseStep * 5, 100) : baseStep;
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
    applyRange(
      updateTrackEdge({
        edge,
        value: target,
        start,
        end,
        distance: maxDistance,
        step,
        nullable
      })
    );
  }

  function focusInput(edge: TrackRangeEdge) {
    editingEdge = edge;
    activeEdge = edge;
    if (edge === 'start') {
      startDraft =
        start === undefined
          ? nullable
            ? ''
            : String(Math.round(normalized.start))
          : String(Math.round(start));
    } else {
      endDraft =
        end === undefined
          ? nullable
            ? ''
            : String(Math.round(normalized.end))
          : String(Math.round(end));
    }
  }

  function typeInput(edge: TrackRangeEdge, raw: string) {
    editingEdge = edge;
    activeEdge = edge;

    if (edge === 'start') startDraft = raw;
    else endDraft = raw;

    const trimmed = raw.trim();
    if (!trimmed) {
      if (nullable) {
        applyRange({
          start: edge === 'start' ? undefined : start,
          end: edge === 'end' ? undefined : end
        });
      }
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > maxDistance) return;

    const rounded = Math.round(clampDistance(parsed, maxDistance));
    if (edge === 'start' && rounded <= normalized.end) {
      applyRange({ start: rounded, end });
    } else if (edge === 'end' && rounded >= normalized.start) {
      applyRange({ start, end: rounded });
    }
  }

  function commitInput(edge: TrackRangeEdge) {
    const raw = edge === 'start' ? startDraft : endDraft;
    editingEdge = null;
    const committed = commitTypedDistance({
      edge,
      raw,
      start,
      end,
      distance: maxDistance,
      nullable
    });

    if (committed.valid) {
      applyRange({ start: committed.start, end: committed.end });
    }
  }

  function inputKeydown(event: KeyboardEvent, edge: TrackRangeEdge) {
    if (event.key === 'Enter') {
      commitInput(edge);
      (event.currentTarget as HTMLInputElement).blur();
    } else if (event.key === 'Escape') {
      editingEdge = null;
      (event.currentTarget as HTMLInputElement).blur();
    }
  }

  function resetRange() {
    editingEdge = null;
    if (nullable) {
      applyRange({ start: undefined, end: undefined });
    } else {
      applyRange({ start: 0, end: maxDistance });
    }
  }

  function handleHoverMove(event: PointerEvent) {
    if (effectiveDisabled || dragging !== null) return;
    hoverDistance = Math.round(rawDistanceAtClientX(event.clientX));
  }

  function clearHover() {
    hoverDistance = undefined;
  }
</script>

<div
  class="track-range"
  class:disabled={effectiveDisabled}
  class:narrowed={normalized.narrowed}
  class:dragging={dragging !== null}
  role="group"
  aria-labelledby={baseId + '-label'}
>
  <div class="track-range-header">
    <div class="track-range-heading">
      <span
        id={baseId + '-label'}
        class="track-range-title"
      >
        {label}
      </span>
      <span
        class="track-range-status"
        class:active={activeDistance !== undefined || normalized.narrowed}
      >
        {statusText}
      </span>
    </div>

    <div class="track-range-inputs">
      <label
        class="distance-field"
        for={startInputId}
      >
        <span class="field-prefix">{startLabel}</span>
        <input
          id={startInputId}
          type="number"
          inputmode="numeric"
          min="0"
          max={maxDistance}
          {step}
          disabled={effectiveDisabled}
          placeholder="0"
          aria-label={label + ' ' + startLabel.toLowerCase() + ' in metres'}
          value={startInputValue}
          onfocus={() => focusInput('start')}
          oninput={(event) => typeInput('start', event.currentTarget.value)}
          onblur={() => commitInput('start')}
          onkeydown={(event) => inputKeydown(event, 'start')}
        />
        <span
          class="field-unit"
          aria-hidden="true"
        >
          m
        </span>
      </label>

      <span
        class="range-separator"
        aria-hidden="true"
      >
        -
      </span>

      <label
        class="distance-field"
        for={endInputId}
      >
        <span class="field-prefix">{endLabel}</span>
        <input
          id={endInputId}
          type="number"
          inputmode="numeric"
          min="0"
          max={maxDistance}
          {step}
          disabled={effectiveDisabled}
          placeholder={String(maxDistance)}
          aria-label={label + ' ' + endLabel.toLowerCase() + ' in metres'}
          value={endInputValue}
          onfocus={() => focusInput('end')}
          oninput={(event) => typeInput('end', event.currentTarget.value)}
          onblur={() => commitInput('end')}
          onkeydown={(event) => inputKeydown(event, 'end')}
        />
        <span
          class="field-unit"
          aria-hidden="true"
        >
          m
        </span>
      </label>

      {#if normalized.narrowed}
        <Button
          variant="ghost"
          size="sm"
          icon="refresh"
          ariaLabel={'Reset ' + label.toLowerCase() + ' to full course'}
          onclick={resetRange}
        >
          Reset
        </Button>
      {/if}
    </div>
  </div>

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="track-plot"
    bind:this={plot}
    onpointerdown={beginPlotPointer}
    onpointermove={handleHoverMove}
    onpointerleave={clearHover}
    ondblclick={resetRange}
  >
    <div
      class="track-bands"
      aria-hidden="true"
    >
      <div class="band-row phases">
        {#each phases as phase}
          <span
            class="band-segment"
            style:left={distanceToPercent(phase.start, maxDistance) + '%'}
            style:width={distanceToPercent(phase.end - phase.start, maxDistance) + '%'}
            style:--segment-color={phase.color}
          >
            <span class="seg-long">{phase.label}</span>
            {#if phase.short}
              <span class="seg-short">{phase.short}</span>
            {/if}
          </span>
        {/each}
      </div>

      {#if sections.length > 0}
        <div class="band-row sections">
          {#each sections as section}
            <span
              class="band-segment"
              class:unspecified={section.kind === 'unspecified'}
              style:left={distanceToPercent(section.start, maxDistance) + '%'}
              style:width={distanceToPercent(section.end - section.start, maxDistance) + '%'}
              style:--segment-color={section.color}
            >
              <span class="seg-long">{section.label}</span>
              {#if section.short}
                <span class="seg-short">{section.short}</span>
              {/if}
            </span>
          {/each}
        </div>
      {/if}

      {#if slopes.length > 0}
        <div class="band-row slopes">
          {#each slopes as slope}
            <span
              class="band-segment"
              class:flat={slope.kind === 'flat'}
              style:left={distanceToPercent(slope.start, maxDistance) + '%'}
              style:width={distanceToPercent(slope.end - slope.start, maxDistance) + '%'}
              style:--segment-color={slope.color}
            >
              {#if slope.kind !== 'flat' && slope.short}
                <span class="seg-short">{slope.short}</span>
              {/if}
            </span>
          {/each}
        </div>
      {/if}

      {#if maxDistance > 0}
        <span
          class="spurt-marker"
          style:left={spurtPercent + '%'}
          title={FINAL_SPURT_HELP}
        ></span>
      {/if}
    </div>

    <div class="track-overlay">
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

      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="selection-window"
        class:pannable={normalized.narrowed}
        style:left={startPercent + '%'}
        style:width={Math.max(0, endPercent - startPercent) + '%'}
        title={normalized.narrowed ? 'Drag to shift range along the course' : undefined}
        onpointerdown={beginWindowPan}
      ></div>

      {#if hoverPercent !== undefined && dragging === null}
        <span
          class="hover-cursor"
          style:left={hoverPercent + '%'}
          aria-hidden="true"
        ></span>
      {/if}

      <div
        class="track-handle start"
        class:on-top={startOnTop}
        class:active={dragging === 'start'}
        class:pointer-focus={pointerFocused === 'start'}
        class:align-left={startPercent < 12}
        class:align-right={startPercent > 88}
        role="slider"
        tabindex={effectiveDisabled ? -1 : 0}
        aria-label={label + ' ' + startLabel.toLowerCase()}
        aria-valuemin={0}
        aria-valuemax={normalized.end}
        aria-valuenow={normalized.start}
        aria-valuetext={formatMetres(normalized.start)}
        aria-disabled={effectiveDisabled}
        title={'Drag to set ' +
          startLabel.toLowerCase() +
          ' (' +
          formatMetres(normalized.start) +
          ')'}
        style:left={startPercent + '%'}
        onpointerdown={(event) => beginEdgeDrag(event, 'start')}
        onkeydown={(event) => nudgeEdge(event, 'start')}
        onfocus={() => (activeEdge = 'start')}
        onblur={() => {
          if (pointerFocused === 'start') pointerFocused = null;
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
          {formatMetres(normalized.start)}
        </span>
      </div>

      <div
        class="track-handle end"
        class:on-top={!startOnTop}
        class:active={dragging === 'end'}
        class:pointer-focus={pointerFocused === 'end'}
        class:align-left={endPercent < 12}
        class:align-right={endPercent > 88}
        role="slider"
        tabindex={effectiveDisabled ? -1 : 0}
        aria-label={label + ' ' + endLabel.toLowerCase()}
        aria-valuemin={normalized.start}
        aria-valuemax={maxDistance}
        aria-valuenow={normalized.end}
        aria-valuetext={formatMetres(normalized.end)}
        aria-disabled={effectiveDisabled}
        title={'Drag to set ' + endLabel.toLowerCase() + ' (' + formatMetres(normalized.end) + ')'}
        style:left={endPercent + '%'}
        onpointerdown={(event) => beginEdgeDrag(event, 'end')}
        onkeydown={(event) => nudgeEdge(event, 'end')}
        onfocus={() => (activeEdge = 'end')}
        onblur={() => {
          if (pointerFocused === 'end') pointerFocused = null;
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
          {formatMetres(normalized.end)}
        </span>
      </div>
    </div>
  </div>

  {#if maxDistance > 0}
    <div
      class="track-axis"
      aria-hidden="true"
    >
      {#each [0, 0.25, 0.5, 0.75, 1] as fraction, index}
        <span
          class:minor={index === 1 || index === 3}
          style:left={fraction * 100 + '%'}
        >
          {formatMetres(maxDistance * fraction)}
        </span>
      {/each}
    </div>
  {/if}
</div>

<style>
  @import './track-range.css';
  @import './track-range-handles.css';
</style>
