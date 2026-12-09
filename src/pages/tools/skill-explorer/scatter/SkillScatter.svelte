<script lang="ts">
  import { onDestroy, type Snippet } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import Icon from '@/components/Icon.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import ToggleButton from '@/components/controls/ToggleButton.svelte';
  import SkillDialog from './SkillDialog.svelte';
  import { placeIcons } from './icon-layout';
  import { placeLabels } from './label-layout';
  import { buildGaussianViolin, CI95_Z, type ViolinGeometry } from './distribution-overlay';
  import {
    linearPercent,
    linearValueAt,
    niceTicks,
    rootAt,
    valueAxis,
    valuePercent,
    valueTicks,
    type LinearAxis
  } from './scatter-scale';
  import {
    MAX_ZOOM,
    WHOLE_PLOT,
    inView,
    isZoomed,
    panBy,
    zoomAt,
    zoomOf,
    type PlotWindow,
    type ViewPoint
  } from './scatter-zoom';

  export interface PlottedSkill {
    skillId: number;
    name: string;
    image?: string;
    tier: 'white' | 'gold' | 'evolved' | 'inherited' | 'personal';
    x: number;
    /** Lengths or win points, as `format` shows them. */
    y: number;
    /** 95% confidence or model interval half-width in the same units as `y`. */
    yError?: number;
    /** True when `y` came from direct paired races rather than the model alone. */
    raced?: boolean;
    xLabel: string;
    /** Dimmed when a search leaves it out. */
    matches: boolean;
    searchMatch: boolean;
    /** Needs a ground, weather or season the day lacks somewhere, so it is valued as if the day held there. */
    forced: boolean;
    /** Waits on other skills and is valued at its best timing: in the Optimal view, or where no setup reaches. */
    optimal: boolean;
    /** Waits on other skills, and its value comes with the cheap skills bought to trigger it. */
    setUp: boolean;
  }

  export interface QuadrantLabels {
    topLeft: string;
    topRight: string;
    bottomLeft: string;
    bottomRight: string;
  }

  /** How horizontal values read: multiplied by `scale`, then followed by `suffix` (" m", "%", " SP"). */
  export interface AxisUnit {
    scale: number;
    suffix: string;
  }

  /** A stretch of the horizontal axis tinted behind the skills, such as a phase of the race. */
  export interface PlotBand {
    from: number;
    to: number;
    label: string;
    /** Any CSS colour; the band takes a faint tint of it. */
    color: string;
  }

  /** A labelled line across the plot at `at` on the horizontal axis, such as where the final spurt can begin. */
  export interface PlotMark {
    at: number;
    label: string;
    color: string;
  }

  interface Props {
    /** Most valuable first: those keep their exact point and their name when space runs short. */
    points: PlottedSkill[];
    xAxis: LinearAxis;
    xUnit: AxisUnit;
    xTitle: string;
    /** Where the plot divides left from right, and strong from weaker. */
    xSplit: number;
    ySplit: number;
    yTitle: string;
    /** Optional suffix shown on the median tick and skill aria-labels (e.g. `'/ 100 SP'`). */
    yUnitSuffix?: string;
    /** Optional ±buffer added above the highest and below the lowest displayed skill on the vertical axis. */
    yBuffer?: number;
    format: (value: number) => string;
    quadrants: QuadrantLabels;
    bands?: readonly PlotBand[];
    marks?: readonly PlotMark[];
    /** Changes when the axes come to mean something else; the zoom then returns to the whole plot. */
    viewKey: string;
    /** A skill's details, opened beside the selected icon. */
    details: Snippet<[number]>;
    comparedSkillIds: ReadonlySet<number>;
    oncompare: (skillId: number) => void;
    onclearcomparison: () => void;
    /** Evolved skills currently revealed from base skill cards ("Display evo"). */
    revealedEvoIds?: ReadonlySet<number>;
    onclearevos?: () => void;
    /** For a base gold skill with evolved versions: count, whether displayed, and toggle handler. */
    evoToggle?: (
      skillId: number
    ) => { count: number; shown: boolean; toggle: () => void } | undefined;
  }

  let {
    points,
    xAxis,
    xUnit,
    xTitle,
    xSplit,
    ySplit,
    yTitle,
    yUnitSuffix,
    yBuffer,
    format,
    quadrants,
    bands = [],
    marks = [],
    viewKey,
    details,
    comparedSkillIds,
    oncompare,
    onclearcomparison,
    revealedEvoIds,
    onclearevos,
    evoToggle
  }: Props = $props();

  const detailsId = $props.id();
  const LABEL_HEIGHT = 18;
  /** A quadrant's name shows only while this much of it is in view. */
  const QUADRANT_LABEL_ROOM = { width: 110, height: 32 };
  /** Pointer travel, in pixels, past which a press is a drag rather than a click. */
  const DRAG_THRESHOLD = 4;
  const ZOOM_STEP = 1.6;
  /** Pixels a tick label keeps from the median's label on the value axis. */
  const MEDIAN_CLEARANCE = 22;
  /** Value labels sit above their line at the right edge, clear of the top corner's quadrant name... */
  const TOP_NAME_ROOM = 32;
  /** ...and of the bottom corner's, above the distance labels: the pixels from the bottom it spans. */
  const BOTTOM_NAME_ROOM = { from: 10, to: 38 };
  /** Distance labels run right of their line and stop this far from the right edge, where the lowest value is. */
  const X_LABEL_ROOM = 64;
  /** A band names itself only while this many pixels of it are in view: its name runs along its left line. */
  const BAND_LABEL_ROOM = 18;

  let viewportWidth = $state(0);
  let viewportHeight = $state(0);
  let plotWindow = $state<PlotWindow>(WHOLE_PLOT);
  let pinnedId = $state<number>();
  let previewId = $state<number>();
  let hoveredId = $state<number>();
  let selectedButton = $state<HTMLButtonElement>();
  let dragging = $state(false);
  let labelFont = $state('');

  let viewport: HTMLDivElement;
  let measureContext: CanvasRenderingContext2D | null = null;
  const labelWidths = new Map<string, number>();
  const pointers = new Map<number, ViewPoint>();
  let pressTravel = 0;
  let pressOnIcon = false;
  let previewCloseTimer: ReturnType<typeof setTimeout> | undefined;

  const iconSize = $derived(viewportWidth < 600 ? 22 : 30);
  const zoom = $derived(zoomOf(plotWindow));
  const zoomed = $derived(isZoomed(plotWindow));
  const yAxis = $derived(
    valueAxis(
      points.map((point) => point.y),
      yBuffer
    )
  );

  const onScreen = $derived(
    points.flatMap((point) => {
      const x = screenX(linearPercent(point.x, xAxis) / 100);
      const y = screenY(valuePercent(point.y, yAxis) / 100);
      const visible = x >= 0 && x <= viewportWidth && y >= 0 && y <= viewportHeight;
      return visible ? [{ point, x, y }] : [];
    })
  );
  const pointsById = $derived(new Map(points.map((point) => [point.skillId, point])));
  const placed = $derived(
    viewportWidth > 0 && viewportHeight > 0
      ? placeIcons(
          onScreen.map(({ point, x, y }) => ({ id: point.skillId, x, y })),
          { width: viewportWidth, height: viewportHeight, size: iconSize, gap: 3 }
        )
      : []
  );
  const labels = $derived(
    labelFont === ''
      ? []
      : placeLabels(
          placed
            .map((icon) => ({
              id: icon.id,
              x: icon.x,
              y: icon.y,
              labelWidth: labelWidth(labelText(pointsById.get(icon.id))),
              priority: highlighted(icon.id)
            }))
            .sort((left, right) => highlightRank(right.id) - highlightRank(left.id)),
          {
            width: viewportWidth,
            height: viewportHeight,
            iconSize,
            labelHeight: LABEL_HEIGHT,
            gap: 3
          }
        )
  );

  const yTicks = $derived(
    valueTicks(rootAt(plotWindow.bottom, yAxis), rootAt(plotWindow.top, yAxis)).map((value) => ({
      value,
      y: screenY(valuePercent(value, yAxis) / 100)
    }))
  );
  const xTicks = $derived.by(() => {
    const from = Math.max(linearValueAt(plotWindow.left, xAxis), xAxis.min);
    const to = Math.min(linearValueAt(plotWindow.right, xAxis), xAxis.max);
    const count = viewportWidth < 600 ? 4 : 6;
    return niceTicks({ min: from * xUnit.scale, max: to * xUnit.scale }, count).map((tick) => ({
      label: `${tick}${xUnit.suffix}`,
      x: screenX(linearPercent(tick / xUnit.scale, xAxis) / 100)
    }));
  });

  /** Bands in view, clipped to the plot. */
  const shownBands = $derived(
    bands.flatMap((band) => {
      const left = clamp(screenX(linearPercent(band.from, xAxis) / 100), 0, viewportWidth);
      const right = clamp(screenX(linearPercent(band.to, xAxis) / 100), 0, viewportWidth);
      return right > left ? [{ ...band, left, width: right - left }] : [];
    })
  );
  const shownMarks = $derived(
    marks.flatMap((mark) => {
      const x = screenX(linearPercent(mark.at, xAxis) / 100);
      return x >= 0 && x <= viewportWidth ? [{ ...mark, x }] : [];
    })
  );

  /** Where the horizontal axis's values begin and end on screen: the quadrant names stay between them. */
  const domainLeft = $derived(
    clamp(screenX(linearPercent(xAxis.min, xAxis) / 100), 0, viewportWidth)
  );
  const domainRight = $derived(
    clamp(screenX(linearPercent(xAxis.max, xAxis) / 100), 0, viewportWidth)
  );
  const splitX = $derived(clamp(screenX(linearPercent(xSplit, xAxis) / 100), 0, viewportWidth));
  const splitY = $derived(clamp(screenY(valuePercent(ySplit, yAxis) / 100), 0, viewportHeight));
  const medianVisible = $derived(splitY > 0 && splitY < viewportHeight);
  /** Tick values give way to the median's where they would touch it, and to the quadrant names in the corners. */
  const yTickLabels = $derived(
    yTicks.filter((tick) => {
      if (medianVisible && Math.abs(tick.y - splitY) <= MEDIAN_CLEARANCE) return false;
      if (tick.y < TOP_NAME_ROOM) return false;

      const fromBottom = viewportHeight - tick.y;
      return fromBottom < BOTTOM_NAME_ROOM.from || fromBottom > BOTTOM_NAME_ROOM.to;
    })
  );
  const xTickLabels = $derived(xTicks.filter((tick) => tick.x <= viewportWidth - X_LABEL_ROOM));
  const quadrantShown = $derived({
    topLeft: roomFor(splitX - domainLeft, splitY),
    topRight: roomFor(domainRight - splitX, splitY),
    bottomLeft: roomFor(splitX - domainLeft, viewportHeight - splitY),
    bottomRight: roomFor(domainRight - splitX, viewportHeight - splitY)
  });

  const activeId = $derived(pinnedId ?? previewId);
  const activeIcon = $derived(
    activeId === undefined ? undefined : placed.find((icon) => icon.id === activeId)
  );

  interface DistributionOverlay {
    id: number;
    dimmed: boolean;
    x: number;
    y: number;
    raced: boolean;
    compared: boolean;
    focused: boolean;
    violin: ViolinGeometry;
    highLabel: string;
    lowLabel: string;
  }

  /** Foreground vertical Gaussian WR violins for hovered, pinned, and compared skills. */
  const overlays = $derived(
    placed.flatMap((icon): DistributionOverlay[] => {
      const point = pointsById.get(icon.id);
      if (!point || point.yError === undefined || point.yError <= 0) return [];

      const compared = comparedSkillIds.has(icon.id);
      const focused = icon.id === hoveredId || icon.id === activeId;
      if (!focused && !compared) return [];

      const rawY = screenY(valuePercent(point.y, yAxis) / 100);
      const dy = icon.y - rawY;
      const sigma = point.yError / CI95_Z;
      const violin = buildGaussianViolin(
        icon.x,
        (z) => screenY(valuePercent(point.y + z * sigma, yAxis) / 100) + dy,
        iconSize / 2 + 12,
        4,
        Math.max(4, viewportHeight - 4)
      );
      return [
        {
          id: icon.id,
          dimmed: isDimmed(point),
          x: icon.x,
          y: icon.y,
          raced: point.raced === true,
          compared,
          focused,
          violin,
          highLabel: format(point.y + point.yError),
          lowLabel: format(point.y - point.yError)
        }
      ];
    })
  );

  function highlightRank(skillId: number): number {
    if (pointsById.get(skillId)?.searchMatch) return 2;
    if (comparedSkillIds.has(skillId) || revealedEvoIds?.has(skillId)) return 1;
    return 0;
  }

  function highlighted(skillId: number): boolean {
    return highlightRank(skillId) > 0;
  }

  function isDimmed(point: PlottedSkill): boolean {
    return !point.matches && !highlighted(point.skillId);
  }

  // Keep the dialog anchored when comparison moves a marker into the foreground layer.
  function followActiveMarker(skillId: number): Attachment<HTMLButtonElement> {
    return (element) => {
      if (skillId === activeId) selectedButton = element;
    };
  }

  function labelText(point: PlottedSkill | undefined): string {
    if (!point) return '';
    const flags = [
      point.forced ? 'forced' : '',
      point.optimal ? 'optimal' : '',
      point.searchMatch ? 'search match' : '',
      comparedSkillIds.has(point.skillId) ? 'compared' : ''
    ].filter(Boolean);

    return flags.length ? point.name + ' (' + flags.join(', ') + ')' : point.name;
  }

  function clamp(value: number, low: number, high: number): number {
    return Math.min(Math.max(value, low), high);
  }

  function screenX(share: number): number {
    return inView(share, plotWindow.left, plotWindow.right) * viewportWidth;
  }

  function screenY(share: number): number {
    return inView(share, plotWindow.top, plotWindow.bottom) * viewportHeight;
  }

  function roomFor(width: number, height: number): boolean {
    return width >= QUADRANT_LABEL_ROOM.width && height >= QUADRANT_LABEL_ROOM.height;
  }

  /** A name's label width in pixels: its text in the label font, plus the label's padding. */
  function labelWidth(name: string): number {
    const known = labelWidths.get(name);
    if (known !== undefined) return known;

    measureContext ??= document.createElement('canvas').getContext('2d');
    if (measureContext === null) return Infinity;

    measureContext.font = labelFont;
    const width = Math.ceil(measureContext.measureText(name).width) + 12;
    labelWidths.set(name, width);
    return width;
  }

  /** Where an event happened in the view, as shares of its width and height. */
  function viewPointOf(event: { clientX: number; clientY: number }): ViewPoint {
    const bounds = viewport.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) / Math.max(1, bounds.width),
      y: (event.clientY - bounds.top) / Math.max(1, bounds.height)
    };
  }

  function zoomBy(factor: number, focus: ViewPoint = { x: 0.5, y: 0.5 }) {
    plotWindow = zoomAt(plotWindow, focus, factor);
  }

  function showWholePlot() {
    plotWindow = WHOLE_PLOT;
  }

  function togglePinned(skillId: number, event: MouseEvent) {
    event.preventDefault();
    // A press that moved the plot is a drag, not a tap on the icon under it; a key press (detail 0) always counts.
    if (event.detail > 0 && pressTravel > DRAG_THRESHOLD) return;

    keepPreview();
    previewId = undefined;
    selectedButton = event.currentTarget as HTMLButtonElement;
    pinnedId = pinnedId === skillId ? undefined : skillId;
  }

  function hoverSkill(skillId: number, event: PointerEvent) {
    if (event.pointerType === 'mouse' && !dragging) {
      hoveredId = skillId;
    }

    previewSkill(skillId, event);
  }

  function unhoverSkill(skillId: number) {
    if (hoveredId === skillId) hoveredId = undefined;
    leavePreview();
  }

  function previewSkill(skillId: number, event: PointerEvent) {
    if (event.pointerType !== 'mouse' || pinnedId !== undefined || dragging) return;
    if (!matchMedia('(min-width: 768px) and (hover: hover)').matches) return;

    keepPreview();
    selectedButton = event.currentTarget as HTMLButtonElement;
    previewId = skillId;
  }

  function keepPreview() {
    clearTimeout(previewCloseTimer);
  }

  function leavePreview() {
    keepPreview();
    if (pinnedId !== undefined) return;

    // Leave time to cross the gap from the icon into its dialog.
    previewCloseTimer = setTimeout(() => (previewId = undefined), 180);
  }

  function closeDetails() {
    keepPreview();
    pinnedId = undefined;
    previewId = undefined;
  }

  function startPress(event: PointerEvent) {
    if (event.button !== 0) return;

    pointers.set(event.pointerId, viewPointOf(event));
    pressTravel = 0;
    pressOnIcon = event.target instanceof Element && event.target.closest('.skill-dot') !== null;
  }

  /** Keep the chart in the remaining page height as controls and viewport size change. */
  const fitAvailableHeight: Attachment<HTMLDivElement> = (element) => {
    let frame = 0;

    function fit() {
      const pageTop = element.getBoundingClientRect().top + window.scrollY;
      const minimum = matchMedia('(max-width: 767px)').matches ? 360 : 420;
      const height = Math.max(minimum, window.innerHeight - pageTop - 24);
      element.style.setProperty('--chart-height', height + 'px');
    }

    function scheduleFit() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    }

    const observer = new ResizeObserver(scheduleFit);
    const page = element.closest('figure')?.parentElement;
    if (page) observer.observe(page);

    window.addEventListener('resize', scheduleFit);
    fit();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', scheduleFit);
    };
  };

  /** One pointer drags the zoomed plot; two pinch it, the plot under them staying under them. */
  function movePress(event: PointerEvent) {
    const previous = pointers.get(event.pointerId);
    if (previous === undefined) return;

    const current = viewPointOf(event);
    if (pointers.size === 2) {
      const [, other] = [...pointers].find(([id]) => id !== event.pointerId)!;
      // Finger spread in pixels: shares of a wide plot's width and height are not the same length.
      const spread = (point: ViewPoint) =>
        Math.hypot((point.x - other.x) * viewportWidth, (point.y - other.y) * viewportHeight);
      const before = spread(previous);
      const from = { x: (previous.x + other.x) / 2, y: (previous.y + other.y) / 2 };
      const to = { x: (current.x + other.x) / 2, y: (current.y + other.y) / 2 };
      if (before > 0) {
        const zoomedIn = zoomAt(plotWindow, from, spread(current) / before);
        plotWindow = panBy(zoomedIn, { x: to.x - from.x, y: to.y - from.y });
      }
    } else if (zoomed) {
      plotWindow = panBy(plotWindow, { x: current.x - previous.x, y: current.y - previous.y });
    }

    pressTravel += Math.hypot(
      (current.x - previous.x) * viewportWidth,
      (current.y - previous.y) * viewportHeight
    );
    pointers.set(event.pointerId, current);
    // Captured only once it is a drag: capturing a tap would take its click away from the icon under it.
    if (!dragging && pressTravel > DRAG_THRESHOLD) {
      dragging = true;
      previewId = undefined;
      hoveredId = undefined;
      viewport.setPointerCapture(event.pointerId);
    }
  }

  /** A tap on the background lets go of the pinned skill; a tap on an icon is its own click. */
  function endPress(event: PointerEvent) {
    if (!pointers.delete(event.pointerId)) return;

    if (!pressOnIcon && pressTravel <= DRAG_THRESHOLD) closeDetails();
    if (pointers.size === 0) dragging = false;
  }

  /** The browser took the press over to scroll the page: it was no tap, so the open skill stays open. */
  function cancelPress(event: PointerEvent) {
    pointers.delete(event.pointerId);
    if (pointers.size === 0) dragging = false;
  }

  function zoomIntoPoint(event: MouseEvent) {
    if (event.target instanceof Element && event.target.closest('.skill-dot')) return;

    zoomBy(2, viewPointOf(event));
  }

  function handleKeys(event: KeyboardEvent) {
    if (event.target instanceof Element && event.target.closest('[popover], dialog')) return;

    if (event.key === '+' || event.key === '=') zoomBy(ZOOM_STEP);
    else if (event.key === '-') zoomBy(1 / ZOOM_STEP);
    else if (event.key === '0') showWholePlot();
    else return;

    event.preventDefault();
  }

  /**
   * Two fingers, or one moving on the zoomed plot, move the plot and never the page: a page scroll would cancel the
   * gesture halfway. `touch-action` alone cannot, as the page decides at the first finger, before the second lands.
   * A single finger's touchstart passes, so a tap on an icon still clicks it.
   */
  const holdTouches: Attachment<HTMLDivElement> = (element) => {
    function onStart(event: TouchEvent) {
      if (event.touches.length > 1) event.preventDefault();
    }

    function onMove(event: TouchEvent) {
      if (event.touches.length > 1 || zoomed) event.preventDefault();
    }

    element.addEventListener('touchstart', onStart, { passive: false });
    element.addEventListener('touchmove', onMove, { passive: false });
    return () => {
      element.removeEventListener('touchstart', onStart);
      element.removeEventListener('touchmove', onMove);
    };
  };

  /** The wheel and trackpad pinch zoom around the pointer while it is over the plot. */
  const wheelZoom: Attachment<HTMLDivElement> = (element) => {
    labelFont = `600 11px ${getComputedStyle(element).fontFamily}`;

    function onWheel(event: WheelEvent) {
      event.preventDefault();
      const perStep = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 0.05 : 0.0025;
      zoomBy(Math.exp(-event.deltaY * perStep), viewPointOf(event));
    }

    element.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      element.removeEventListener('wheel', onWheel);
    };
  };

  // New axes mean the old window shows something else: start again from the whole plot.
  $effect(() => {
    void viewKey;
    plotWindow = WHOLE_PLOT;
    closeDetails();
  });

  onDestroy(keepPreview);
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<figure
  class="skill-scatter"
  style:--icon-size={`${iconSize}px`}
  onkeydown={handleKeys}
>
  <div class="toolbar">
    <p class="hint">
      <span class="with-hover">Hover for details, click to pin, scroll to zoom.</span>
      <span class="with-touch">Tap for details, pinch to zoom.</span>
      {#if zoomed}
        Drag to pan.
      {/if}
    </p>
    <div class="toolbar-right">
      {#if comparedSkillIds.size > 0 || (revealedEvoIds && revealedEvoIds.size > 0 && onclearevos)}
        <div class="toolbar-chips">
          {#if comparedSkillIds.size > 0}
            <button
              type="button"
              class="plot-chip compare"
              aria-label={`Clear ${comparedSkillIds.size} compared`}
              title="Clear comparison"
              onclick={onclearcomparison}
            >
              <span
                class="chip-dot"
                aria-hidden="true"
              ></span>
              <span>{comparedSkillIds.size} compared</span>
              <Icon
                name="close"
                size={12}
              />
            </button>
          {/if}
          {#if revealedEvoIds && revealedEvoIds.size > 0 && onclearevos}
            <button
              type="button"
              class="plot-chip evo"
              aria-label={`Hide ${revealedEvoIds.size} revealed ${revealedEvoIds.size === 1 ? 'evo' : 'evos'}`}
              title="Hide revealed evolved skills"
              onclick={onclearevos}
            >
              <Icon
                name="star"
                size={11}
              />
              <span>{revealedEvoIds.size} {revealedEvoIds.size === 1 ? 'evo' : 'evos'}</span>
              <Icon
                name="close"
                size={12}
              />
            </button>
          {/if}
        </div>
        <span
          class="toolbar-sep"
          aria-hidden="true"
        ></span>
      {/if}
      <div
        class="zoom"
        role="group"
        aria-label="Zoom"
      >
        <IconButton
          icon="minus"
          size="sm"
          label="Zoom out"
          disabled={!zoomed}
          onclick={() => zoomBy(1 / ZOOM_STEP)}
        />
        <output aria-live="polite">{zoom.toFixed(1)}×</output>
        <IconButton
          icon="add"
          size="sm"
          label="Zoom in"
          disabled={zoom >= MAX_ZOOM - 0.001}
          onclick={() => zoomBy(ZOOM_STEP)}
        />
        <IconButton
          icon="refresh"
          size="sm"
          label="Show the whole plot"
          disabled={!zoomed}
          onclick={showWholePlot}
        />
      </div>
    </div>
  </div>

  <div
    class="plot-area"
    style:--domain-left={`${domainLeft}px`}
    style:--domain-right={`${viewportWidth - domainRight}px`}
    style:--split-left={`${splitX}px`}
    style:--split-top={`${splitY}px`}
    {@attach fitAvailableHeight}
  >
    <div
      class="quadrants"
      aria-hidden="true"
    >
      {#if quadrantShown.topLeft}
        <span class="quadrant top-left">{quadrants.topLeft}</span>
      {/if}
      {#if quadrantShown.topRight}
        <span class="quadrant top-right">{quadrants.topRight}</span>
      {/if}
      {#if quadrantShown.bottomLeft}
        <span class="quadrant bottom-left">{quadrants.bottomLeft}</span>
      {/if}
      {#if quadrantShown.bottomRight}
        <span class="quadrant bottom-right">{quadrants.bottomRight}</span>
      {/if}
    </div>

    <div
      class="viewport"
      class:zoomed
      class:dragging
      role="group"
      aria-label={`${points.length} skills by ${xTitle.toLowerCase()} and ${yTitle.toLowerCase()}`}
      bind:this={viewport}
      bind:clientWidth={viewportWidth}
      bind:clientHeight={viewportHeight}
      onpointerdown={startPress}
      onpointermove={movePress}
      onpointerup={endPress}
      onpointercancel={cancelPress}
      ondblclick={zoomIntoPoint}
      {@attach wheelZoom}
      {@attach holdTouches}
    >
      {#each shownBands as band (band.label)}
        <div
          class="band"
          style:left={`${band.left}px`}
          style:width={`${band.width}px`}
          style:--band-color={band.color}
          aria-hidden="true"
        >
          {#if band.width >= BAND_LABEL_ROOM}
            <span class="band-label">{band.label}</span>
          {/if}
        </div>
      {/each}

      {#each shownMarks as mark (mark.label)}
        <div
          class="mark"
          style:left={`${mark.x}px`}
          style:--mark-color={mark.color}
          aria-hidden="true"
        >
          <span class="mark-label">{mark.label}</span>
        </div>
      {/each}

      {#each yTicks as tick (tick.value)}
        <div
          class="grid-row"
          class:zero={tick.value === 0}
          style:top={`${tick.y}px`}
          aria-hidden="true"
        ></div>
      {/each}

      {#each xTicks as tick (tick.label)}
        <div
          class="grid-column"
          style:left={`${tick.x}px`}
          aria-hidden="true"
        ></div>
      {/each}

      {#if medianVisible}
        <div
          class="median-line"
          style:top={`${splitY}px`}
          aria-hidden="true"
        ></div>
      {/if}

      {#each yTickLabels as tick (tick.value)}
        <span
          class="y-tick"
          style:top={`${tick.y}px`}
          aria-hidden="true"
        >
          {format(tick.value)}
        </span>
      {/each}
      {#if medianVisible}
        <span
          class="y-tick median"
          style:top={`${splitY}px`}
          aria-hidden="true"
        >
          {format(ySplit)}{yUnitSuffix ? ` ${yUnitSuffix}` : ''}
          <small>median</small>
        </span>
      {/if}
      {#each xTickLabels as tick (tick.label)}
        <span
          class="x-tick"
          style:left={`${tick.x}px`}
          aria-hidden="true"
        >
          {tick.label}
        </span>
      {/each}

      {#each [true, false] as dimmed (dimmed)}
        <div
          class="skill-layer"
          class:dimmed
        >
          {#each overlays as overlay (overlay.id)}
            {#if overlay.dimmed === dimmed}
              <div
                class="ci-overlay"
                class:focused={overlay.focused}
                class:compared={overlay.compared}
                class:model={!overlay.raced}
                style:transform-origin={`${overlay.x}px ${overlay.y}px`}
                aria-hidden="true"
              >
                <svg
                  class="ci-svg"
                  width={viewportWidth}
                  height={viewportHeight}
                  viewBox={`0 0 ${viewportWidth} ${viewportHeight}`}
                >
                  <path
                    class="violin-full"
                    d={overlay.violin.fullPath}
                  />
                  <path
                    class="violin-iqr"
                    d={overlay.violin.iqrPath}
                  />
                  <line
                    class="violin-stem"
                    x1={overlay.x}
                    x2={overlay.x}
                    y1={overlay.violin.topY}
                    y2={overlay.violin.bottomY}
                  />
                  <line
                    class="violin-iqr-tick"
                    x1={overlay.x - overlay.violin.q3HalfWidth}
                    x2={overlay.x + overlay.violin.q3HalfWidth}
                    y1={overlay.violin.q3Y}
                    y2={overlay.violin.q3Y}
                  />
                  <line
                    class="violin-iqr-tick"
                    x1={overlay.x - overlay.violin.q1HalfWidth}
                    x2={overlay.x + overlay.violin.q1HalfWidth}
                    y1={overlay.violin.q1Y}
                    y2={overlay.violin.q1Y}
                  />
                  <line
                    class="violin-cap"
                    x1={overlay.x - 5}
                    x2={overlay.x + 5}
                    y1={overlay.violin.topY}
                    y2={overlay.violin.topY}
                  />
                  <line
                    class="violin-cap"
                    x1={overlay.x - 5}
                    x2={overlay.x + 5}
                    y1={overlay.violin.bottomY}
                    y2={overlay.violin.bottomY}
                  />
                </svg>

                {#if overlay.violin.bottomY - overlay.violin.topY >= 16}
                  <span
                    class="ci-bound high"
                    style:left={`${overlay.x}px`}
                    style:top={`${overlay.violin.topY}px`}
                  >
                    {overlay.highLabel}
                  </span>
                  <span
                    class="ci-bound low"
                    style:left={`${overlay.x}px`}
                    style:top={`${overlay.violin.bottomY}px`}
                  >
                    {overlay.lowLabel}
                  </span>
                {/if}
              </div>
            {/if}
          {/each}

          {#each labels as label (label.id)}
            {@const point = pointsById.get(label.id)}
            {#if point && isDimmed(point) === dimmed}
              <span
                class="name"
                class:dimmed
                class:search-match={point.searchMatch}
                class:compared={comparedSkillIds.has(point.skillId)}
                class:active={label.id === activeId}
                style:left={`${label.x}px`}
                style:top={`${label.y}px`}
                aria-hidden="true"
              >
                <span class="label-name">{point.name}</span>
                {#if point.forced}
                  <small class="forced-tag">Forced</small>
                {:else if point.optimal}
                  <small class="optimal-tag">Optimal</small>
                {:else if point.setUp}
                  <small class="setup-tag">Set up</small>
                {/if}
                {#if point.searchMatch}
                  <small class="search-tag">Search match</small>
                {/if}
                {#if comparedSkillIds.has(point.skillId)}
                  <small class="compare-tag">Compare</small>
                {/if}
              </span>
            {/if}
          {/each}

          {#each placed as icon (icon.id)}
            {@const point = pointsById.get(icon.id)}
            {#if point && isDimmed(point) === dimmed}
              <button
                type="button"
                class={`skill-dot tier-${point.tier}`}
                class:dimmed
                class:search-match={point.searchMatch}
                class:compared={comparedSkillIds.has(point.skillId)}
                class:forced={point.forced}
                class:optimal={point.optimal}
                class:active={icon.id === activeId}
                class:pinned={icon.id === pinnedId}
                style:left={`${icon.x}px`}
                style:top={`${icon.y}px`}
                aria-label={`${point.name}: ${format(point.y)}${yUnitSuffix ? ` ${yUnitSuffix}` : ''}${point.yError !== undefined ? ` (±${point.yError.toFixed(1)}%${yUnitSuffix ? ` ${yUnitSuffix}` : ''} 95% CI)` : ''}, ${point.xLabel}${point.forced ? ', forced to proc' : point.optimal ? ', at its optimal timing' : point.setUp ? ', set up with skills that trigger it' : ''}${point.searchMatch ? ', search match' : ''}${comparedSkillIds.has(point.skillId) ? ', compared' : ''}`}
                aria-haspopup="dialog"
                aria-expanded={icon.id === activeId}
                aria-controls={icon.id === activeId ? detailsId : undefined}
                popovertarget={icon.id === activeId ? detailsId : undefined}
                onpointerenter={(event) => hoverSkill(icon.id, event)}
                onpointerleave={() => unhoverSkill(icon.id)}
                onclick={(event) => togglePinned(icon.id, event)}
                {@attach followActiveMarker(icon.id)}
              >
                {#if point.image}
                  <img
                    src={point.image}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    draggable="false"
                  />
                {:else}
                  <span class="fallback">{point.name.slice(0, 1)}</span>
                {/if}
                {#if point.searchMatch}
                  <span
                    class="marker-mark search-mark"
                    aria-hidden="true"
                  >
                    <Icon
                      name="search"
                      size={10}
                    />
                  </span>
                {:else if comparedSkillIds.has(point.skillId)}
                  <span
                    class="marker-mark compare-mark"
                    aria-hidden="true"
                  >
                    <Icon
                      name="swap"
                      size={10}
                    />
                  </span>
                {/if}
              </button>
            {/if}
          {/each}
        </div>
      {/each}
    </div>

    {#if activeIcon && selectedButton}
      {@const selectedId = activeIcon.id}
      {#key selectedId}
        <SkillDialog
          id={detailsId}
          label={`${pointsById.get(activeIcon.id)?.name ?? 'Skill'} details`}
          anchor={selectedButton}
          anchorPosition={activeIcon}
          persistent={pinnedId === selectedId}
          onpointerenter={keepPreview}
          onpointerleave={leavePreview}
          onclose={() => {
            if (activeId === selectedId) closeDetails();
          }}
        >
          {#snippet headerActions()}
            {@const evo = evoToggle?.(selectedId)}
            {#if evo}
              <ToggleButton
                label={evo.count === 1 ? 'Display evo' : `Display evos (${evo.count})`}
                icon="star"
                size="sm"
                pressed={evo.shown}
                onclick={evo.toggle}
              />
            {/if}
            <ToggleButton
              label="Compare"
              icon="swap"
              size="sm"
              pressed={comparedSkillIds.has(selectedId)}
              onclick={() => oncompare(selectedId)}
            />
          {/snippet}
          {@render details(activeIcon.id)}
        </SkillDialog>
      {/key}
    {/if}
  </div>
</figure>

<style>
  @import './skill-scatter.css';
</style>
