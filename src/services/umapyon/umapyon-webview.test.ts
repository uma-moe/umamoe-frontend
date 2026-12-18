import { afterEach, describe, expect, it, vi } from 'vitest';
import { isUmapyonWebview, umapyonBridge } from './umapyon-webview';

describe('Umapyon webview detection', () => {
  afterEach(() => {
    delete window.__umapyonBridge;
  });

  it('reports a regular browser without the injected bridge', () => {
    expect(isUmapyonWebview()).toBe(false);
    expect(umapyonBridge()).toBeNull();
  });

  it('reads the port and calls openLogin on the injected bridge', () => {
    const openLogin = vi.fn();
    window.__umapyonBridge = { port: 42420, openLogin };

    const bridge = umapyonBridge();
    bridge?.openLogin('https://accounts.example', 'nonce');

    expect(isUmapyonWebview()).toBe(true);
    expect(bridge?.port).toBe(42420);
    expect(openLogin).toHaveBeenCalledWith('https://accounts.example', 'nonce');
  });

  it('detects the webview but returns no bridge when its login members are missing', () => {
    window.__umapyonBridge = { port: '42420' };

    expect(isUmapyonWebview()).toBe(true);
    expect(umapyonBridge()).toBeNull();
  });
});
