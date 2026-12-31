import type { MenuItem } from '@/components/navigation/Menu.svelte';
import { umapyonBridge } from '@/services/umapyon/umapyon-bridge';
import type { ClientConnectionState } from '@/services/client/client-types';
import type { DesktopCompanionStatus } from './companion-live-state';

export type CompanionTab = 'settings' | 'career' | 'setup' | 'races' | 'runs' | 'sync';

export const COMPANION_TABS: ReadonlyArray<{ id: CompanionTab; label: string; href: string }> = [
  { id: 'career', label: 'Career Helper', href: '/companion/career' },
  { id: 'setup', label: 'Setup', href: '/companion/setup' },
  { id: 'settings', label: 'Settings', href: '/companion/settings' },
  { id: 'races', label: 'Races', href: '/companion/races' },
  { id: 'runs', label: 'Runs', href: '/companion/runs' },
  { id: 'sync', label: 'Sync', href: '/companion/sync' }
];

/** Umapyon versions with their own settings screen do not show the Settings tab. */
export function companionTabs(recordsAccess: boolean): typeof COMPANION_TABS {
  const ownSettings = Boolean(umapyonBridge()?.openSettings);
  return COMPANION_TABS.filter(({ id }) => {
    if (id === 'races') return recordsAccess;
    return id !== 'settings' || !ownSettings;
  });
}

export function shortTabLabel(tab: { id: CompanionTab; label: string }): string {
  return tab.id === 'career' ? 'Career' : tab.label;
}

/** What the player should know about the connection. Null when all is well. */
export function companionStatus(
  state: ClientConnectionState,
  status: DesktopCompanionStatus | null
): string | null {
  if (state !== 'connected') return connectionLabel(state, status);

  return status?.silentMode ? 'Silent' : null;
}

export function connectionLabel(
  state: ClientConnectionState,
  status: DesktopCompanionStatus | null
): string {
  switch (state) {
    case 'connected':
      return status?.pluginConnected ? 'Live' : 'Connected';
    case 'pairing':
      return 'Pairing';
    case 'reconnecting':
      return 'Reconnecting';
    case 'cloud-fallback':
      return 'Cloud';
    default:
      return 'Offline';
  }
}

/** Window and game display actions the desktop app offers. Each ID is a `DesktopWindowAction`. */
export function windowMenuItems(status: DesktopCompanionStatus | null): MenuItem[] {
  const capabilities = status?.capabilities;
  const items: MenuItem[] = [];
  if (capabilities?.overlayTransparency) {
    items.push({
      id: 'game-overlay',
      label: 'Full Game Overlay (F7)',
      description: 'Transparent click-through HUD over the game',
      icon: 'eye',
      checked: status?.windowLayout === 'game-overlay'
    });
  }
  if (capabilities?.careerSlot ?? true) {
    items.push({
      id: 'career-slot',
      label: 'Career Profile Slot',
      description: 'Overlay inside landscape Uma Musume right pane',
      icon: 'grid',
      checked: status?.windowLayout === 'career-slot'
    });
  }
  items.push(
    {
      id: 'beside-game',
      label: 'Tile Beside Game',
      description: 'Dock game left and companion flush right',
      icon: 'crop',
      checked: status?.windowLayout === 'beside-game'
    },
    {
      id: 'pop-out',
      label: 'Pop-out Window',
      description: 'Detached always-on-top floating window',
      icon: 'expand',
      checked: status?.windowLayout === 'pop-out'
    },
    {
      id: 'right-third',
      label: 'Right 1/3 Sidebar',
      checked: status?.windowLayout === 'right-third',
      separator: true
    },
    {
      id: 'right-half',
      label: 'Right 1/2 Screen',
      checked: status?.windowLayout === 'right-half'
    },
    {
      id: 'full',
      label: 'Full Screen',
      checked: status?.windowLayout === 'full'
    }
  );
  if (capabilities?.gameDisplay ?? true) {
    items.push(
      {
        id: 'game-windowed',
        label: 'Game: Windowed',
        checked: status?.gameDisplayMode === 'windowed',
        separator: true
      },
      {
        id: 'game-bordered-full',
        label: 'Game: Bordered Fullscreen',
        checked: status?.gameDisplayMode === 'bordered-full'
      },
      {
        id: 'game-borderless',
        label: 'Game: Borderless Fullscreen',
        checked: status?.gameDisplayMode === 'borderless'
      }
    );
  }
  if (capabilities?.overlayTransparency && status?.windowLayout === 'game-overlay') {
    items.push({
      id: 'toggle-overlay-lock',
      label: 'Lock Overlay Click-through (F8)',
      toggle: true,
      checked: Boolean(status?.overlayClickThroughLocked),
      separator: true
    });
  }
  const canStayOnTop = capabilities?.alwaysOnTop ?? true;
  if (canStayOnTop) {
    items.push({
      id: 'toggle-topmost',
      label: 'Keep Companion on Top',
      toggle: true,
      checked: Boolean(status?.alwaysOnTop),
      separator: true
    });
  }
  items.push({
    id: 'open_browser',
    label: 'Open in New Browser Tab',
    icon: 'external',
    separator: !canStayOnTop
  });
  return items;
}
