import type { SnowSurfaceKind } from './snow-piles';

// Top-level surfaces across the site where snow naturally lands and piles up.
export const SNOW_SURFACE_SELECTOR = [
  '.quick-link',
  '.filter-shell > header',
  '.card',
  '.inheritance-card',
  '.circle-card',
  '.settings-card',
  '.workbench-panel',
  '.policy-content',
  '.reader-main',
  '.statistics-strip',
  '.site-footer'
].join(', ');

export const HOVER_SHAKE_SELECTOR =
  '.quick-link, .card--interactive, .note-link > .card, .circle-card, .filter-shell > header';

const EXCLUDED_ANCESTOR_SELECTOR = 'dialog, [popover], .modal, .menu-panel, .popover';
const MIN_SURFACE_WIDTH = 110;
const MIN_SURFACE_HEIGHT = 34;
const STACKED_BAND_GAP = 10;

/** Snow-catching surfaces in document order, leaving out nested ones so drifts never double-stack. */
export function findSnowSurfaces(root: ParentNode): Element[] {
  const surfaces: Element[] = [];
  for (const element of root.querySelectorAll(SNOW_SURFACE_SELECTOR)) {
    if (element.closest(EXCLUDED_ANCESTOR_SELECTOR)) continue;
    if (element.parentElement?.closest(SNOW_SURFACE_SELECTOR)) continue;
    surfaces.push(element);
  }

  return surfaces;
}

export function classifySurface(element: Element): SnowSurfaceKind {
  if (element.classList.contains('quick-link')) return 'hero-card';
  if (element.classList.contains('statistics-strip') || element.classList.contains('site-footer')) {
    return 'strip';
  }

  if (
    element.classList.contains('inheritance-card') ||
    (element.classList.contains('circle-card') && element.classList.contains('row'))
  ) {
    return 'compact-card';
  }

  return 'panel';
}

export function capForSurface(kind: SnowSurfaceKind, viewportWidth: number): number {
  const mobile = viewportWidth < 768;
  if (kind === 'hero-card') return mobile ? 8.5 : 13.5;
  if (kind === 'strip') return mobile ? 5.5 : 8.5;
  if (kind === 'compact-card') return mobile ? 4.5 : 6.5;
  return mobile ? 5.5 : 9;
}

export function isSurfaceLargeEnough(rect: DOMRect): boolean {
  return rect.width >= MIN_SURFACE_WIDTH && rect.height >= MIN_SURFACE_HEIGHT;
}

/** The footer keeps no snowbank right under a statistics strip, so the two bands do not stack. */
export function isFooterUnderStatisticsStrip(element: Element, rect: DOMRect): boolean {
  if (!element.classList.contains('site-footer')) return false;

  const strip = document.querySelector('.statistics-strip');
  if (!strip) return false;

  return Math.abs(rect.top - strip.getBoundingClientRect().bottom) < STACKED_BAND_GAP;
}
