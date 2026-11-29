import { router } from './router';
import { preloadRouteOnHover } from './route-preload';

type PagePath = Parameters<typeof router.preload>[0];

// A pointer resting this long on a link means intent, a pointer sweeping across the page does not.
const hoverIntentMs = 65;
// The page code and repository caches keep a preloaded link warm for at least this long.
const repeatAfterMs = 30_000;

let installed = false;

/**
 * Preloads the page code and first data of any internal link the visitor is about to open: after a short hover,
 * on keyboard focus, and on press (touch has no hover, and a press still starts before the click).
 */
export function installLinkPreload(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;

  const preloadedAt = new Map<string, number>();
  let hovered: HTMLAnchorElement | undefined;
  let hoverTimer: ReturnType<typeof setTimeout> | undefined;

  function cancelHover(): void {
    clearTimeout(hoverTimer);
    hovered = undefined;
    hoverTimer = undefined;
  }

  function preload(link: HTMLAnchorElement): void {
    const url = preloadableUrl(link);
    if (!url) return;

    const key = url.pathname + url.search;
    const lastPreload = preloadedAt.get(key);
    if (lastPreload !== undefined && Date.now() - lastPreload < repeatAfterMs) return;
    preloadedAt.set(key, Date.now());

    void router.preload(url.pathname as PagePath).catch(() => {});
    preloadRouteOnHover({ pathname: url.pathname, search: url.search.slice(1) });
  }

  document.addEventListener('pointerover', (event) => {
    if (event.pointerType === 'touch') return;
    const link = linkAt(event.target);
    if (link === hovered) return;

    cancelHover();
    if (!link) return;

    hovered = link;
    hoverTimer = setTimeout(() => {
      cancelHover();
      if (link.isConnected) preload(link);
    }, hoverIntentMs);
  });

  document.addEventListener('pointerout', (event) => {
    if (!hovered) return;
    const next = event.relatedTarget;
    if (next instanceof Node && hovered.contains(next)) return;
    cancelHover();
  });

  document.addEventListener(
    'pointerdown',
    (event) => {
      const link = linkAt(event.target);
      if (link) preload(link);
    },
    { passive: true }
  );

  document.addEventListener('focusin', (event) => {
    const link = linkAt(event.target);
    if (link) preload(link);
  });
}

function linkAt(target: EventTarget | null): HTMLAnchorElement | undefined {
  if (!(target instanceof Element)) return undefined;
  return target.closest<HTMLAnchorElement>('a[href]') ?? undefined;
}

/** The link's URL when it opens another page of this app in the same tab. */
function preloadableUrl(link: HTMLAnchorElement): URL | undefined {
  if (link.hasAttribute('download')) return undefined;
  if (link.target && link.target !== '_self') return undefined;

  const url = new URL(link.href, location.href);
  if (url.origin !== location.origin) return undefined;

  const isCurrentPage = url.pathname === location.pathname && url.search === location.search;
  if (isCurrentPage) return undefined;

  return url;
}
