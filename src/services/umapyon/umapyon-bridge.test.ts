import { afterEach, describe, expect, it, vi } from 'vitest';
import { openSiteLinksOutside, openTab, umapyonBridge } from './umapyon-bridge';
import { isUmapyonWebview } from './umapyon-webview';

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

  it('offers the settings screen only when Umapyon has one', () => {
    const openSettings = vi.fn();
    const olderBridge = { port: 42420, openLogin: vi.fn(), openExternal: vi.fn() };

    window.__umapyonBridge = olderBridge;
    expect(umapyonBridge()?.openSettings).toBeUndefined();

    window.__umapyonBridge = { ...olderBridge, openSettings };
    umapyonBridge()?.openSettings?.();
    expect(openSettings).toHaveBeenCalledOnce();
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
    delete window.__umapyonBridge;
    vi.restoreAllMocks();
  });

  function clickLink(href: string) {
    const openExternal = vi.fn();
    const goHome = vi.fn();
    // The router takes every click on a link without a target.
    const routed = vi.fn();
    const onWindowClick = vi.fn((event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      if (!link?.hasAttribute('target')) routed();
      event.preventDefault();
    });
    window.addEventListener('click', onWindowClick);
    const stop = openSiteLinksOutside({ port: 42420, openLogin: vi.fn(), openExternal }, goHome);
    document.body.innerHTML = `<a href="${href}"><span>Open</span></a>`;

    document.querySelector('span')?.click();
    stop();
    window.removeEventListener('click', onWindowClick);
    return { openExternal, goHome, routed, onWindowClick };
  }

  it.each(['/settings', '/profile/123?visibility=1', '/companions'])(
    '%s opens in the default browser',
    async (href) => {
      const { openExternal, routed, onWindowClick } = clickLink(href);

      expect(openExternal.mock.calls).toEqual([[new URL(href, location.href).href]]);
      expect(routed).not.toHaveBeenCalled();
      // Open menus close on this click.
      expect(onWindowClick).toHaveBeenCalledOnce();
      await vi.waitFor(() =>
        expect(document.querySelector('a')?.hasAttribute('target')).toBe(false)
      );
    }
  );

  it.each(['/companion/setup', '/login?returnTo=/companion/runs', '#top'])(
    '%s stays in the window',
    (href) => {
      const { openExternal, routed } = clickLink(href);

      expect(openExternal).not.toHaveBeenCalled();
      expect(routed).toHaveBeenCalledOnce();
    }
  );

  it('takes the logo to the companion', () => {
    const { openExternal, goHome, routed } = clickLink('/');

    expect(goHome).toHaveBeenCalledOnce();
    expect(openExternal).not.toHaveBeenCalled();
    expect(routed).not.toHaveBeenCalled();
  });

  it('asks for a new tab only in a browser', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);

    openTab();
    expect(open).toHaveBeenCalledOnce();
    window.__umapyonBridge = {};
    expect(openTab()).toBeNull();
    expect(open).toHaveBeenCalledOnce();
  });
});
