import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  if (typeof globalThis.IntersectionObserver === 'undefined') {
    globalThis.IntersectionObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    } as unknown as typeof IntersectionObserver;
  }
});
import { authReady, authUser } from '@/services/auth/auth-state';
import { setTheme } from '@/stores/theme';
import { companionRepository } from './companion-repository';
import { ConnectedPcs } from './connected-pcs.svelte';
import { companionTabs } from './companion-navigation';
import CompanionPage from './CompanionPage.svelte';

const tabIds = () => companionTabs(true).map(({ id }) => id);

describe('Companion settings inside Umapyon', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      }
    );
    Element.prototype.scrollTo ??= () => {};
    window.history.replaceState(null, '', '/companion?setup=1');
  });

  afterEach(() => {
    cleanup();
    delete window.__umapyonBridge;
    window.history.replaceState(null, '', '/');
    authReady.set(false);
    setTheme('dark');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps the settings page in browsers and older Umapyon versions', () => {
    expect(tabIds()).toContain('settings');

    window.__umapyonBridge = { port: 42420, openLogin: vi.fn(), openExternal: vi.fn() };
    expect(tabIds()).toContain('settings');

    render(CompanionPage);
    expect(screen.queryByRole('heading', { name: 'Companion Settings' })).toBeTruthy();
  });

  it('leaves settings to Umapyon when it has its own screen', () => {
    window.__umapyonBridge = {
      port: 42420,
      openLogin: vi.fn(),
      openExternal: vi.fn(),
      openSettings: vi.fn()
    };
    expect(tabIds()).not.toContain('settings');

    render(CompanionPage);
    expect(screen.queryByRole('heading', { name: 'Companion Settings' })).toBeNull();
  });

  it('moves the sidebar to the title bar and runs its buttons from there', async () => {
    const publishPageState = vi.fn();
    window.__umapyonBridge = {
      port: 42420,
      openLogin: vi.fn(),
      openExternal: vi.fn(),
      openSettings: vi.fn(),
      publishPageState
    };
    authReady.set(true);
    authUser.set(null);

    const { unmount } = render(CompanionPage);
    expect(screen.queryByRole('navigation', { name: 'Companion' })).toBeNull();
    await vi.waitFor(() =>
      expect(publishPageState).toHaveBeenLastCalledWith({
        theme: 'dark',
        tabs: [
          { id: 'career', label: 'Career', selected: true, badge: null },
          { id: 'setup', label: 'Setup', selected: false, badge: null },
          { id: 'runs', label: 'Runs', selected: false, badge: null },
          { id: 'sync', label: 'Sync', selected: false, badge: null }
        ],
        status: expect.any(String),
        account: { kind: 'signed-out' },
        pcs: null
      })
    );

    const command = (detail: unknown) =>
      window.dispatchEvent(new CustomEvent('umapyon:command', { detail }));
    command({ action: 'remove-pc' });
    command({ action: 'select-tab', id: 'unknown' });
    command({ action: 'select-tab', id: 'runs' });
    command({ action: 'toggle-theme' });
    await vi.waitFor(() =>
      expect(publishPageState).toHaveBeenLastCalledWith(
        expect.objectContaining({
          theme: 'light',
          tabs: expect.arrayContaining([expect.objectContaining({ id: 'runs', selected: true })])
        })
      )
    );

    unmount();
    expect(publishPageState).toHaveBeenLastCalledWith(null);
  });

  it('publishes the connected PCs and removes the one Umapyon asks for', async () => {
    const pc = {
      session_id: 'a',
      device_name: 'Desk',
      token_prefix: 'x',
      scopes: [],
      last_used_at: null,
      revoked_at: null,
      created_at: '2026-01-01T00:00:00Z'
    };
    vi.spyOn(companionRepository, 'listSessions')
      .mockResolvedValueOnce([pc])
      .mockResolvedValueOnce([]);
    const revoke = vi
      .spyOn(companionRepository, 'revokeSession')
      .mockResolvedValue({ status: 'revoked', session_id: 'a' });

    const pcs = new ConnectedPcs(vi.fn());
    expect(pcs.published).toBeNull();
    await pcs.refresh();
    expect(pcs.published).toEqual({
      kind: 'ready',
      items: [{ id: 'a', name: 'Desk', lastUsed: 'Never used' }]
    });

    await pcs.remove('a');
    expect(revoke).toHaveBeenCalledWith('a');
    expect(pcs.published).toEqual({ kind: 'ready', items: [] });
  });
});
