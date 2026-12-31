import type { UmapyonPageState } from './umapyon-title-bar';
import { isUmapyonWebview } from './umapyon-webview';

// Umapyon injects this before the page loads. Its fetch/WebSocket members are not used here.
export interface UmapyonBridge {
  port: number;
  openLogin(url: string, nonce: string): void;
  openExternal(url: string): void;
  /** Missing in versions without their own settings screen. */
  openSettings?(): void;
  /** Missing in versions without their own title bar. */
  publishPageState?(state: UmapyonPageState | null): void;
}

export function umapyonBridge(): UmapyonBridge | null {
  if (!isUmapyonWebview()) return null;

  const bridge = window.__umapyonBridge;
  if (typeof bridge !== 'object' || bridge === null) return null;
  if (!('port' in bridge) || typeof bridge.port !== 'number') return null;
  if (!('openLogin' in bridge) || typeof bridge.openLogin !== 'function') return null;

  if (!('openExternal' in bridge) || typeof bridge.openExternal !== 'function') return null;

  const { port, openLogin, openExternal } = bridge;
  const openSettings =
    'openSettings' in bridge && typeof bridge.openSettings === 'function'
      ? bridge.openSettings
      : null;
  const publishPageState =
    'publishPageState' in bridge && typeof bridge.publishPageState === 'function'
      ? bridge.publishPageState
      : null;
  return {
    port,
    openLogin: (url, nonce) => openLogin.call(bridge, url, nonce),
    openExternal: (url) => openExternal.call(bridge, url),
    ...(openSettings && { openSettings: () => openSettings.call(bridge) }),
    ...(publishPageState && {
      publishPageState: (state: UmapyonPageState | null) => publishPageState.call(bridge, state)
    })
  };
}

// Umapyon refuses new tabs, but on Windows the page can still get a dead window back, so do not ask for one there.
export function openTab(): Window | null {
  return isUmapyonWebview() ? null : window.open('', '_blank');
}

// Loads a page when there is no tab for it. In Umapyon it opens the default browser.
export function openWithoutTab(url: string): void {
  const bridge = umapyonBridge();
  if (bridge) bridge.openExternal(url);
  else window.location.assign(url);
}

const WINDOW_PATHS = /^\/(?:companion|login|signin)(?:\/|$)/;

// Umapyon's window only holds the companion and sign-in. Links to the rest of the site open in the default browser.
export function openSiteLinksOutside(bridge: UmapyonBridge, goHome: () => void): () => void {
  function onClick(event: MouseEvent) {
    if (event.defaultPrevented || event.button !== 0 || !(event.target instanceof Element)) return;

    const link = event.target.closest<HTMLAnchorElement>('a[href]');
    if (!link || link.hasAttribute('download') || link.origin !== location.origin) return;
    if (WINDOW_PATHS.test(link.pathname) || link.getAttribute('href')?.startsWith('#')) return;

    event.preventDefault();
    skipRouter(link);
    if (link.pathname === '/') goHome();
    else bridge.openExternal(link.href);
  }

  document.addEventListener('click', onClick);
  return () => document.removeEventListener('click', onClick);
}

// The router ignores preventDefault but skips links with a target. Open menus still need this click to close.
function skipRouter(link: HTMLAnchorElement): void {
  const target = link.getAttribute('target');
  link.setAttribute('target', target ?? '_blank');
  if (target === null) setTimeout(() => link.removeAttribute('target'));
}
