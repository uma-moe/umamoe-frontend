declare global {
  interface Window {
    __umapyonBridge?: unknown;
  }
}

export function isUmapyonWebview(): boolean {
  return typeof window !== 'undefined' && '__umapyonBridge' in window;
}

export function homePath(): '/' | '/companion' {
  return isUmapyonWebview() ? '/companion' : '/';
}
