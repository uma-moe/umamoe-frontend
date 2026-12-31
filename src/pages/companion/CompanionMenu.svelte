<script lang="ts">
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';
  import { requestFeedback } from '@/layouts/feedback-request';
  import { verifiedTrainerOptions } from '@/lib/profile/trainer-name';
  import { authReady, authUser, recordsAccess } from '@/services/auth/auth-state';
  import type { LinkedAccount } from '@/services/auth/auth-types';
  import type { ClientConnectionState } from '@/services/client/client-types';
  import { theme, toggleTheme } from '@/stores/theme';
  import type { DesktopCompanionStatus, DesktopWindowAction } from './companion-live-state';
  import {
    COMPANION_TABS,
    connectionLabel,
    windowMenuItems,
    type CompanionTab
  } from './companion-navigation';
  import { sidebarHidden, toggleSidebar } from './companion-sidebar';

  interface Props {
    activeTab: CompanionTab;
    connectionState: ClientConnectionState;
    desktopStatus: DesktopCompanionStatus | null;
    verifiedAccounts: LinkedAccount[];
    selectedAccountId: string;
    canFloat: boolean;
    onSelectTab: (tab: CompanionTab) => void;
    onAppearance: () => void;
    onWindowAction: (action: DesktopWindowAction) => void;
    onFloat: () => void;
  }

  let {
    activeTab,
    connectionState,
    desktopStatus,
    verifiedAccounts,
    selectedAccountId = $bindable(),
    canFloat,
    onSelectTab,
    onAppearance,
    onWindowAction,
    onFloat
  }: Props = $props();

  type MenuEntry = MenuItem & { run?: () => void };

  const isConnected = $derived(connectionState === 'connected');
  const canDock = $derived(isConnected && Boolean(desktopStatus?.capabilities.windowDocking));

  const tabEntries = $derived<MenuEntry[]>(
    COMPANION_TABS.filter((tab) => tab.id !== 'races' || $recordsAccess).map((tab) => ({
      id: `tab-${tab.id}`,
      label: tab.label,
      checked: tab.id === activeTab,
      run: () => onSelectTab(tab.id)
    }))
  );
  const accountEntries = $derived.by<MenuEntry[]>(() => {
    if (!$authReady) return [];
    if (!$authUser) {
      return [
        { id: 'sign-in', label: 'Sign In', icon: 'user', href: '/login?returnTo=/companion' }
      ];
    }
    if (!verifiedAccounts.length) {
      return [{ id: 'link', label: 'Link trainer account', icon: 'user', href: '/settings' }];
    }

    return verifiedTrainerOptions(verifiedAccounts).map(({ value, label }) => ({
      id: `account-${value}`,
      label,
      icon: 'user',
      checked: value === selectedAccountId,
      run: () => (selectedAccountId = value)
    }));
  });
  const windowEntries = $derived<MenuEntry[]>(
    canDock
      ? windowMenuItems(desktopStatus).map((item) => ({
          ...item,
          run: () => onWindowAction(item.id as DesktopWindowAction)
        }))
      : []
  );
  const displayEntries = $derived.by<MenuEntry[]>(() => {
    const entries: MenuEntry[] = [
      { id: 'appearance', label: 'Appearance', icon: 'tune', run: onAppearance },
      {
        id: 'theme',
        label: $theme === 'dark' ? 'Light theme' : 'Dark theme',
        icon: $theme === 'dark' ? 'sun' : 'moon',
        run: toggleTheme
      }
    ];
    if (canFloat)
      entries.unshift({ id: 'float', label: 'Float on top', icon: 'pin', run: onFloat });

    return entries;
  });
  // The sidebar has these while it is visible.
  const siteEntries = $derived<MenuEntry[]>([
    {
      id: 'sidebar',
      label: 'Hide sidebar',
      toggle: true,
      checked: $sidebarHidden,
      run: toggleSidebar
    },
    ...($sidebarHidden
      ? [
          { id: 'home', label: 'uma.moe home', icon: 'home', href: '/' } as const,
          { id: 'feedback', label: 'Send feedback', icon: 'send', run: requestFeedback } as const
        ]
      : [])
  ]);
  const entries = $derived(
    [tabEntries, accountEntries, displayEntries, siteEntries, windowEntries].flatMap(
      (group, groupIndex) =>
        group.map((entry, index) =>
          groupIndex > 0 && index === 0 ? { ...entry, separator: true } : entry
        )
    )
  );
</script>

<div
  class="companion-menu"
  class:disconnected={!isConnected}
>
  <Menu
    label="Menu"
    ariaLabel={isConnected
      ? 'Companion menu'
      : `Companion menu, ${connectionLabel(connectionState, desktopStatus)}`}
    menuLabel="Companion"
    icon="menu"
    iconOnly
    items={entries}
    onselect={(id) => entries.find((entry) => entry.id === id)?.run?.()}
  >
    {#snippet header()}
      <span>{connectionLabel(connectionState, desktopStatus)}</span>
      {#if desktopStatus?.silentMode}
        <span>, Silent</span>
      {/if}
    {/snippet}
  </Menu>
</div>

<style>
  .companion-menu {
    position: relative;
    flex: none;
  }

  .disconnected::after {
    content: '';
    position: absolute;
    top: -2px;
    right: -2px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--color-warning);
    pointer-events: none;
  }
</style>
