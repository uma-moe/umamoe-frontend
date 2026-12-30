import { afterEach, describe, expect, it, vi } from 'vitest';
import { isUmapyonWebview, openSiteLinksOutside, umapyonBridge } from './umapyon-webview';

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
    window.__umapyonBridge = { port: 42420, openLogin, openExternal: vi.fn() };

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

describe('Links inside the Umapyon webview', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it.each([
    ['/settings', true],
    ['/profile/123?visibility=1', true],
    ['/companions', true],
    ['/companion/setup', false],
    ['/login?returnTo=/companion/runs', false],
    ['#top', false]
  ])('%s opens outside: %s', (href, outside) => {
    const openExternal = vi.fn();
    const onWindowClick = vi.fn((event: MouseEvent) => event.preventDefault());
    window.addEventListener('click', onWindowClick);
    const stop = openSiteLinksOutside({ port: 42420, openLogin: vi.fn(), openExternal });
    document.body.innerHTML = `<a href="${href}"><span>Open</span></a>`;

    document.querySelector('span')?.click();
    stop();
    window.removeEventListener('click', onWindowClick);

    expect(openExternal.mock.calls).toEqual(outside ? [[new URL(href, location.href).href]] : []);
    expect(onWindowClick).toHaveBeenCalledTimes(outside ? 0 : 1);
  });
});
