// Umapyon injects this before the page loads. Its fetch/WebSocket members are not used here.
export interface UmapyonBridge {
  port: number;
  openLogin(url: string, nonce: string): void;
  openExternal(url: string): void;
}

declare global {
  interface Window {
    __umapyonBridge?: unknown;
  }
}

export function isUmapyonWebview(): boolean {
  return typeof window !== 'undefined' && '__umapyonBridge' in window;
}

export function umapyonBridge(): UmapyonBridge | null {
  if (!isUmapyonWebview()) return null;

  const bridge = window.__umapyonBridge;
  if (typeof bridge !== 'object' || bridge === null) return null;
  if (!('port' in bridge) || typeof bridge.port !== 'number') return null;
  if (!('openLogin' in bridge) || typeof bridge.openLogin !== 'function') return null;

  if (!('openExternal' in bridge) || typeof bridge.openExternal !== 'function') return null;

  const { port, openLogin, openExternal } = bridge;
  return {
    port,
    openLogin: (url, nonce) => openLogin.call(bridge, url, nonce),
    openExternal: (url) => openExternal.call(bridge, url)
  };
}

export function homePath(): '/' | '/companion' {
  return isUmapyonWebview() ? '/companion' : '/';
}

// Loads a page after the browser refused a new tab. Umapyon refuses every tab, so there it opens the default browser.
export function openWithoutTab(url: string): void {
  const bridge = umapyonBridge();
  if (bridge) bridge.openExternal(url);
  else window.location.assign(url);
}

const WINDOW_PATHS = /^\/(?:companion|login|signin)(?:\/|$)/;

// Umapyon's window only holds the companion and sign-in. Links to the rest of the site open in the default browser.
export function openSiteLinksOutside(bridge: UmapyonBridge): () => void {
  function onClick(event: MouseEvent) {
    if (event.defaultPrevented || event.button !== 0 || !(event.target instanceof Element)) return;

    const link = event.target.closest<HTMLAnchorElement>('a[href]');
    if (!link || link.hasAttribute('download') || link.origin !== location.origin) return;
    if (WINDOW_PATHS.test(link.pathname) || link.getAttribute('href')?.startsWith('#')) return;

    // The router listens on window and ignores preventDefault, so the click must stop here.
    event.preventDefault();
    event.stopPropagation();
    bridge.openExternal(link.href);
  }

  document.addEventListener('click', onClick);
  return () => document.removeEventListener('click', onClick);
}
