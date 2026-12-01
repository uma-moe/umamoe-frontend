import {
  createSnowPile,
  drawSnowPile,
  shakeSnowPile,
  type SnowPile,
  type SnowPuffSpawn
} from './snow-piles';
import {
  capForSurface,
  classifySurface,
  findSnowSurfaces,
  isFooterUnderStatisticsStrip,
  isSurfaceLargeEnough
} from './snow-surfaces';

export interface AnchoredSnowCaps {
  setLight(light: boolean): void;
  /** Shakes snow off a surface's cap and returns the puffs in viewport coordinates. */
  shake(surface: Element): SnowPuffSpawn[];
  destroy(): void;
}

interface AnchoredCap {
  surface: Element;
  pile: SnowPile;
  maxHeight: number;
  canvas: HTMLCanvasElement;
  drawnWidth: number;
  drawnLight: boolean;
  roomAbove: number;
  x: number;
  y: number;
}

// Room for the drift's shadow blur, icicles and crest glint around the surface's top edge, in CSS pixels.
const SIDE_ROOM = 8;
const ROOM_ABOVE_CREST = 7;
const ROOM_BELOW = 22;
// Caps exist only for surfaces within a screen of the viewport, so long lists keep a handful of canvases.
const NEARBY_MARGIN = '100% 0px';
const REFRESH_INTERVAL_MS = 150;

/**
 * Draws each surface's snow cap once into its own canvas inside a layer that scrolls with the page. Touch scrolling
 * runs off the main thread, so caps redrawn on the fixed canvas every frame trail their cards and cost every frame.
 */
export function mountAnchoredSnowCaps(host: HTMLElement, initialLight: boolean): AnchoredSnowCaps {
  const layer = document.createElement('div');
  layer.className = 'christmas-snow-caps';
  layer.setAttribute('aria-hidden', 'true');
  host.append(layer);

  const piles = new WeakMap<Element, SnowPile>();
  const pinnedSurfaces = new WeakMap<Element, boolean>();
  const caps = new Map<Element, AnchoredCap>();
  let watchedSurfaces = new Set<Element>();
  let light = initialLight;
  let nextPileSeed = 1;
  let syncFrame: number | undefined;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;

  const nearby = new IntersectionObserver(handleNearbyChange, { rootMargin: NEARBY_MARGIN });
  const resizes = new ResizeObserver(scheduleSync);
  const mutations = new MutationObserver(handleMutations);

  function pileFor(surface: Element, maxHeight: number): SnowPile {
    let pile = piles.get(surface);
    if (!pile) {
      pile = createSnowPile(nextPileSeed++, { maxHeight, kind: classifySurface(surface) });
      piles.set(surface, pile);
    }

    return pile;
  }

  function addCap(surface: Element): void {
    if (caps.has(surface)) return;

    const maxHeight = capForSurface(classifySurface(surface), window.innerWidth);
    const canvas = document.createElement('canvas');
    canvas.className = 'christmas-snow-cap';
    layer.append(canvas);
    caps.set(surface, {
      surface,
      pile: pileFor(surface, maxHeight),
      maxHeight,
      canvas,
      drawnWidth: -1,
      drawnLight: light,
      roomAbove: 0,
      x: Number.NaN,
      y: Number.NaN
    });
    resizes.observe(surface);
  }

  function removeCap(surface: Element): void {
    const cap = caps.get(surface);
    if (!cap) return;

    // A zero-sized canvas hands its backing store back right away.
    cap.canvas.width = 0;
    cap.canvas.height = 0;
    cap.canvas.remove();
    resizes.unobserve(surface);
    caps.delete(surface);
  }

  function drawCap(cap: AnchoredCap, surfaceWidth: number): void {
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const roomAbove = Math.ceil(cap.maxHeight) + ROOM_ABOVE_CREST;
    const width = surfaceWidth + SIDE_ROOM * 2;
    const height = roomAbove + ROOM_BELOW;

    cap.canvas.width = Math.round(width * pixelRatio);
    cap.canvas.height = Math.round(height * pixelRatio);
    cap.canvas.style.width = `${width}px`;
    cap.canvas.style.height = `${height}px`;
    cap.drawnWidth = surfaceWidth;
    cap.drawnLight = light;
    cap.roomAbove = roomAbove;

    const context = cap.canvas.getContext('2d');
    if (!context) return;

    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    drawSnowPile(context, cap.pile, new DOMRect(SIDE_ROOM, roomAbove, surfaceWidth, 0), light);
  }

  function placeCap(cap: AnchoredCap, origin: DOMRect): void {
    const rect = cap.surface.getBoundingClientRect();
    const shown = isSurfaceLargeEnough(rect) && !isFooterUnderStatisticsStrip(cap.surface, rect);
    cap.canvas.hidden = !shown;
    if (!shown) return;

    if (rect.width !== cap.drawnWidth || cap.drawnLight !== light) drawCap(cap, rect.width);

    const x = rect.left - origin.left - SIDE_ROOM;
    const y = rect.top - origin.top - cap.roomAbove;
    if (x === cap.x && y === cap.y) return;

    cap.canvas.style.transform = `translate(${x}px, ${y}px)`;
    cap.x = x;
    cap.y = y;
  }

  function sync(): void {
    syncFrame = undefined;
    if (!caps.size) return;

    const origin = layer.getBoundingClientRect();
    for (const cap of caps.values()) placeCap(cap, origin);
  }

  function scheduleSync(): void {
    syncFrame ??= requestAnimationFrame(sync);
  }

  /** Sticky and fixed surfaces move against the page while it scrolls, so a cap on the page would slide off them. */
  function isPinned(surface: Element): boolean {
    const known = pinnedSurfaces.get(surface);
    if (known !== undefined) return known;

    let pinned = false;
    for (let node: Element | null = surface; node && node !== host; node = node.parentElement) {
      const { position } = getComputedStyle(node);
      if (position === 'sticky' || position === 'fixed') {
        pinned = true;
        break;
      }
    }

    pinnedSurfaces.set(surface, pinned);
    return pinned;
  }

  function refreshSurfaces(): void {
    refreshTimer = undefined;
    const surfaces = new Set(findSnowSurfaces(host).filter((surface) => !isPinned(surface)));

    for (const surface of watchedSurfaces) {
      if (surfaces.has(surface)) continue;
      nearby.unobserve(surface);
      removeCap(surface);
    }

    for (const surface of surfaces) {
      if (!watchedSurfaces.has(surface)) nearby.observe(surface);
    }

    watchedSurfaces = surfaces;
    scheduleSync();
  }

  function handleNearbyChange(entries: IntersectionObserverEntry[]): void {
    for (const entry of entries) {
      if (entry.isIntersecting) addCap(entry.target);
      else removeCap(entry.target);
    }

    scheduleSync();
  }

  function handleMutations(records: MutationRecord[]): void {
    const ownChangesOnly = records.every((record) => layer.contains(record.target));
    if (ownChangesOnly) return;

    // Throttled rather than debounced, so pages that change every frame still pick up new surfaces.
    refreshTimer ??= setTimeout(refreshSurfaces, REFRESH_INTERVAL_MS);
  }

  function handleNestedScroll(event: Event): void {
    // The layer scrolls with the page itself, so only scrolling inside an inner container moves surfaces against it.
    if (event.target instanceof Element) scheduleSync();
  }

  resizes.observe(host);
  mutations.observe(host, { childList: true, subtree: true });
  window.addEventListener('resize', scheduleSync, { passive: true });
  document.addEventListener('scroll', handleNestedScroll, { capture: true, passive: true });
  document.addEventListener('transitionend', scheduleSync, { capture: true, passive: true });
  document.addEventListener('animationend', scheduleSync, { capture: true, passive: true });
  refreshSurfaces();

  return {
    setLight(next) {
      if (next === light) return;
      light = next;
      scheduleSync();
    },
    shake(surface) {
      const cap = caps.get(surface);
      if (!cap || cap.canvas.hidden) return [];

      const rect = surface.getBoundingClientRect();
      const puffs = shakeSnowPile(cap.pile, rect, 0.52);
      drawCap(cap, rect.width);
      return puffs;
    },
    destroy() {
      if (syncFrame !== undefined) cancelAnimationFrame(syncFrame);
      clearTimeout(refreshTimer);
      nearby.disconnect();
      resizes.disconnect();
      mutations.disconnect();
      window.removeEventListener('resize', scheduleSync);
      document.removeEventListener('scroll', handleNestedScroll, { capture: true });
      document.removeEventListener('transitionend', scheduleSync, { capture: true });
      document.removeEventListener('animationend', scheduleSync, { capture: true });
      for (const surface of [...caps.keys()]) removeCap(surface);
      layer.remove();
    }
  };
}
