<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import LogoMark from '@/components/LogoMark.svelte';
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';
  import Tabs, { type TabItem } from '@/components/navigation/Tabs.svelte';
  import { authReady, authUser, recordsAccess } from '@/services/auth/auth-state';
  import type { LinkedAccount } from '@/services/auth/auth-types';
  import type { ClientConnectionState } from '@/services/client/client-types';
  import { theme, toggleTheme } from '@/stores/theme';
  import {
    formatDesktopWindowLayout,
    type DesktopCompanionStatus,
    type DesktopWindowAction
  } from './companion-live-state';

  export type CompanionTab = 'settings' | 'career' | 'setup' | 'races' | 'runs' | 'sync';

  interface Props {
    activeTab?: CompanionTab | '';
    hasLiveCareer?: boolean;
    liveTurnNumber?: number | null;
    connectionState?: ClientConnectionState;
    desktopStatus?: DesktopCompanionStatus | null;
    verifiedAccounts?: LinkedAccount[];
    selectedAccountId?: string;
    headingId?: string;
    isPrimaryHeading?: boolean;
    returnTo?: string;
    compact?: boolean;
    navigationLinks?: boolean;
    showFloatControl?: boolean;
    onSelectTab?: (tab: CompanionTab) => void;
    onAppearance?: () => void;
    onWindowAction?: (action: DesktopWindowAction) => void;
    onAccountChange?: (accountId: string) => void;
    onFloat?: () => void;
  }

  let {
    activeTab = '',
    hasLiveCareer = false,
    liveTurnNumber = null,
    connectionState = 'connected',
    desktopStatus = null,
    verifiedAccounts = [],
    selectedAccountId = $bindable(''),
    headingId,
    isPrimaryHeading = false,
    returnTo = '/companion',
    compact = false,
    navigationLinks = false,
    showFloatControl = false,
    onSelectTab,
    onAppearance,
    onWindowAction,
    onAccountChange,
    onFloat
  }: Props = $props();

  const navTabs: ReadonlyArray<{ id: CompanionTab; label: string; href: string }> = [
    { id: 'career', label: 'Career Helper', href: '/companion/career' },
    { id: 'setup', label: 'Setup', href: '/companion/setup' },
    { id: 'settings', label: 'Settings', href: '/companion/settings' },
    { id: 'races', label: 'Races', href: '/companion/races' },
    { id: 'runs', label: 'Runs', href: '/companion/runs' },
    { id: 'sync', label: 'Sync', href: '/companion/sync' }
  ];

  let headerWidth = $state(0);

  const companionTabItems = $derived<TabItem[]>(
    navTabs
      .filter((tab) => tab.id !== 'races' || $recordsAccess)
      .map((tab) => ({
        id: tab.id,
        label: tab.id === 'career' && headerWidth > 0 && headerWidth < 360 ? 'Career' : tab.label,
        href: navigationLinks ? tab.href : undefined,
        badge:
          tab.id === 'career' && hasLiveCareer && liveTurnNumber !== null
            ? `T${liveTurnNumber}`
            : undefined
      }))
  );

  const condensed = $derived(headerWidth > 0 && headerWidth < 890);
  const singleRowWidth = $derived(
    (verifiedAccounts.length || desktopStatus?.silentMode ? 635 : 555) +
      ($recordsAccess ? 55 : 0) +
      (showFloatControl ? 90 : 0)
  );
  const narrow = $derived(headerWidth > 0 && headerWidth < singleRowWidth);

  const careerSlotSupported = $derived(desktopStatus?.capabilities.careerSlot ?? true);
  const gameDisplaySupported = $derived(desktopStatus?.capabilities.gameDisplay ?? true);
  const alwaysOnTopSupported = $derived(desktopStatus?.capabilities.alwaysOnTop ?? true);

  const showStatusPill = $derived(connectionState !== 'connected');

  const connectionLabel = $derived.by(() => {
    switch (connectionState) {
      case 'connected':
        return desktopStatus?.pluginConnected ? 'Live' : 'Connected';
      case 'pairing':
        return 'Pairing';
      case 'reconnecting':
        return 'Reconnecting';
      case 'cloud-fallback':
        return 'Cloud';
      default:
        return 'Offline';
    }
  });

  const allDockPresetOptions = [
    {
      value: 'career-slot',
      label: 'Career Slot',
      title: "Overlay inside Uma Musume's right Career Profile pane"
    },
    {
      value: 'beside-game',
      label: 'Side-by-Side',
      title: 'Tile game left and companion flush right'
    }
  ];

  const dockPresetOptions = $derived(
    careerSlotSupported
      ? allDockPresetOptions
      : allDockPresetOptions.filter((option) => option.value !== 'career-slot')
  );

  const windowMenuItems = $derived.by<MenuItem[]>(() => {
    const items: MenuItem[] = [];
    if (careerSlotSupported) {
      items.push({
        id: 'career-slot',
        label: 'Career Profile Slot',
        description: 'Overlay inside landscape Uma Musume right pane',
        icon: 'grid',
        checked: desktopStatus?.windowLayout === 'career-slot'
      });
    }
    items.push(
      {
        id: 'beside-game',
        label: 'Tile Beside Game',
        description: 'Dock game left and companion flush right',
        icon: 'crop',
        checked: desktopStatus?.windowLayout === 'beside-game'
      },
      {
        id: 'pop-out',
        label: 'Pop-out Window',
        description: 'Detached always-on-top floating window',
        icon: 'expand',
        checked: desktopStatus?.windowLayout === 'pop-out'
      },
      {
        id: 'right-third',
        label: 'Right 1/3 Sidebar',
        checked: desktopStatus?.windowLayout === 'right-third',
        separator: true
      },
      {
        id: 'right-half',
        label: 'Right 1/2 Screen',
        checked: desktopStatus?.windowLayout === 'right-half'
      },
      {
        id: 'full',
        label: 'Full Screen',
        checked: desktopStatus?.windowLayout === 'full'
      }
    );
    if (gameDisplaySupported) {
      items.push(
        {
          id: 'game-windowed',
          label: 'Game: Windowed',
          checked: desktopStatus?.gameDisplayMode === 'windowed',
          separator: true
        },
        {
          id: 'game-bordered-full',
          label: 'Game: Bordered Fullscreen',
          checked: desktopStatus?.gameDisplayMode === 'bordered-full'
        },
        {
          id: 'game-borderless',
          label: 'Game: Borderless Fullscreen',
          checked: desktopStatus?.gameDisplayMode === 'borderless'
        }
      );
    }
    if (alwaysOnTopSupported) {
      items.push({
        id: 'toggle-topmost',
        label: 'Keep Companion on Top',
        toggle: true,
        checked: Boolean(desktopStatus?.alwaysOnTop),
        separator: true
      });
    }
    items.push({
      id: 'open_browser',
      label: 'Open in New Browser Tab',
      icon: 'external',
      separator: !alwaysOnTopSupported
    });
    return items;
  });

  const accountOptions = $derived(
    verifiedAccounts.map((account) => ({
      value: account.account_id,
      label: account.trainer_name || account.account_id,
      description: account.account_id
    }))
  );
</script>

<header
  class="companion-chrome-bar"
  bind:clientWidth={headerWidth}
  class:is-narrow={narrow}
  class:is-condensed={condensed}
  class:is-compact={compact}
>
  <div class="companion-chrome-left">
    <a
      class="companion-brand"
      href="/companion/career"
      title="uma.moe Companion"
      aria-label="uma.moe Companion"
    >
      <LogoMark size={20} />
      {#if isPrimaryHeading}
        <h1 id={headingId}>Companion</h1>
      {:else}
        <span class="companion-brand-label">Companion</span>
      {/if}
    </a>

    <div class="companion-tabs-wrap">
      <Tabs
        items={companionTabItems}
        value={activeTab}
        variant="pills"
        compact
        label="Companion sections"
        onchange={(next) => onSelectTab?.(next as CompanionTab)}
      />
    </div>

    {#if showStatusPill}
      <span
        class="companion-pill"
        title={`Desktop companion bridge: ${connectionState}`}
      >
        <span
          class="status-dot"
          class:status-dot--pairing={connectionState === 'pairing' ||
            connectionState === 'reconnecting'}
        ></span>
        <span>{connectionLabel}</span>
      </span>
    {/if}
    {#if desktopStatus?.silentMode}
      <span
        class="companion-pill"
        title="Silent Mode active"
      >
        <span class="status-dot status-dot--silent"></span>
        <span>Silent</span>
      </span>
    {/if}
  </div>

  <div class="companion-controls">
    {#if connectionState === 'connected' && desktopStatus?.capabilities.windowDocking && onWindowAction}
      <div
        class="companion-dock-controls"
        aria-label="Window docking presets"
      >
        {#if dockPresetOptions.length >= 2}
          <div class="dock-preset-swap">
            <SegmentedControl
              label="Window docking mode"
              compact
              options={dockPresetOptions}
              value={desktopStatus.windowLayout}
              onchange={(next) => onWindowAction(next as DesktopWindowAction)}
            />
          </div>
        {/if}
        <div class="companion-layout-menu">
          <Menu
            label={desktopStatus.windowLayout === 'career-slot' ||
            desktopStatus.windowLayout === 'beside-game'
              ? 'Layouts'
              : formatDesktopWindowLayout(desktopStatus.windowLayout)}
            ariaLabel="Window layout and game display options"
            menuLabel="Window & game display"
            icon="crop"
            iconOnly={condensed}
            items={windowMenuItems}
            onselect={(id) => onWindowAction(id as DesktopWindowAction)}
          />
        </div>
      </div>
    {/if}

    {#if showFloatControl && onFloat}
      <div class="companion-float-control">
        <Button
          variant="secondary"
          size="sm"
          icon="pin"
          ariaLabel="Float on top"
          title="Float on top"
          onclick={onFloat}
        >
          <span class="companion-float-label">Float on top</span>
        </Button>
      </div>
    {/if}

    <div class="companion-account-group">
      {#if $authUser}
        {#if verifiedAccounts.length > 0}
          <div class="companion-account-select">
            <SelectField
              id="companion-account-select"
              label="Trainer account"
              hideLabel
              prefixIcon="user"
              options={accountOptions}
              bind:value={selectedAccountId}
              onchange={(next) => onAccountChange?.(next)}
            />
          </div>
        {:else}
          <Button
            variant="secondary"
            size="sm"
            href="/settings"
          >
            Link
          </Button>
        {/if}
      {:else if $authReady}
        <Button
          variant="secondary"
          size="sm"
          href={`/login?returnTo=${encodeURIComponent(returnTo)}`}
        >
          Sign In
        </Button>
      {/if}

      {#if onAppearance}
        <IconButton
          icon="tune"
          size="sm"
          label="Appearance"
          title="Appearance"
          onclick={onAppearance}
        />
      {/if}
      <IconButton
        icon={$theme === 'dark' ? 'sun' : 'moon'}
        size="sm"
        label="Toggle theme"
        title="Toggle dark / light theme"
        onclick={toggleTheme}
      />
    </div>
  </div>
</header>

<style>
  @import './companion-chrome-header.css';
</style>
