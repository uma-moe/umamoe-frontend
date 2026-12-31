import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import type { ComponentProps } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import CompanionSidebar from './CompanionSidebar.svelte';
import { parseDesktopCompanionStatus } from './companion-live-state';

const isUmapyonWebview = vi.hoisted(() => vi.fn(() => false));
vi.mock('@/services/umapyon/umapyon-webview', () => ({ isUmapyonWebview }));

afterEach(cleanup);

function renderSidebar(props: Partial<ComponentProps<typeof CompanionSidebar>> = {}) {
  render(CompanionSidebar, {
    activeTab: 'career',
    side: 'right',
    autoHide: false,
    liveTurnNumber: null,
    connectionState: 'not-installed',
    desktopStatus: null,
    verifiedAccounts: [],
    selectedAccountId: '',
    canFloat: false,
    onSelectTab: vi.fn(),
    onAppearance: vi.fn(),
    onWindowAction: vi.fn(),
    onFloat: vi.fn(),
    onFeedback: vi.fn(),
    ...props
  });

  return screen.getByRole('navigation', { name: 'Companion' });
}

function desktopStatus(windowDocking: boolean) {
  return parseDesktopCompanionStatus({
    companion_version: '0.4.0',
    window_layout: 'right_half',
    capabilities: { window_docking: windowDocking }
  });
}

it('offers Float on top only where the browser supports it', async () => {
  renderSidebar();
  expect(screen.queryByRole('button', { name: 'Float on top' })).toBeNull();

  cleanup();
  const onFloat = vi.fn();
  renderSidebar({ canFloat: true, onFloat });
  await fireEvent.click(screen.getByRole('button', { name: 'Float on top' }));
  expect(onFloat).toHaveBeenCalledOnce();
});

it('offers window layouts only when the desktop app can dock its window', () => {
  const windowMenu = 'Window layout and game display options';
  renderSidebar({ connectionState: 'connected', desktopStatus: desktopStatus(false) });
  expect(screen.queryByRole('button', { name: windowMenu })).toBeNull();

  cleanup();
  renderSidebar({
    connectionState: 'connected',
    desktopStatus: desktopStatus(true)
  });
  expect(screen.getByRole('button', { name: windowMenu })).toBeTruthy();
  const layouts = screen.getByRole('menu', { name: 'Window and game display' });
  expect(within(layouts).getByText('Tile Beside Game')).toBeTruthy();
});

it('shows the live turn and the connection problem', () => {
  const sidebar = renderSidebar({ liveTurnNumber: 32 });

  expect(within(sidebar).getByText('T32')).toBeTruthy();
  expect(within(sidebar).getByText('Offline')).toBeTruthy();
});

it('sits on the left when the window is on that side', () => {
  expect(renderSidebar({ side: 'left' }).classList.contains('left')).toBe(true);
});

it('links to the site, except in the window of Umapyon, which only shows the Companion', () => {
  renderSidebar();
  expect(screen.getByRole('link', { name: 'uma.moe site' })).toBeTruthy();

  cleanup();
  isUmapyonWebview.mockReturnValueOnce(true);
  renderSidebar();
  expect(screen.queryByRole('link', { name: 'uma.moe site' })).toBeNull();
});
