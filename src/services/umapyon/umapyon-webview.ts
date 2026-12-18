// Umapyon injects this before the page loads. Its fetch/WebSocket members are not used here.
export interface UmapyonBridge {
  port: number;
  openLogin(url: string, nonce: string): void;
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

  const { port, openLogin } = bridge;
  return { port, openLogin: (url, nonce) => openLogin.call(bridge, url, nonce) };
}
