<script lang="ts">
  import { tick } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import type { IconName } from '@/components/icon-types';
  import Menu from '@/components/navigation/Menu.svelte';
  import { verifiedTrainerOptions } from '@/lib/profile/trainer-name';
  import { authReady, authUser, recordsAccess } from '@/services/auth/auth-state';
  import type { LinkedAccount } from '@/services/auth/auth-types';
  import type { ClientConnectionState } from '@/services/client/client-types';
  import { isUmapyonWebview } from '@/services/umapyon/umapyon-webview';
  import { theme, toggleTheme } from '@/stores/theme';
  import type { DesktopCompanionStatus, DesktopWindowAction } from './companion-live-state';
  import type { CompanionRailSide } from './companion-rail-sync';
  import {
    COMPANION_TABS,
    connectionLabel,
    windowMenuItems,
    type CompanionTab
  } from './companion-navigation';

  interface Props {
    activeTab: CompanionTab;
    side: CompanionRailSide;
    /** Slides the sidebar off screen until the player points at the edge or uses the handle. */
    autoHide: boolean;
    liveTurnNumber: number | null;
    connectionState: ClientConnectionState;
    desktopStatus: DesktopCompanionStatus | null;
    verifiedAccounts: LinkedAccount[];
    selectedAccountId: string;
    canFloat: boolean;
    onSelectTab: (tab: CompanionTab) => void;
    onAppearance: () => void;
    onWindowAction: (action: DesktopWindowAction) => void;
    onFloat: () => void;
    onFeedback: () => void;
  }

  let {
    activeTab,
    side,
    autoHide,
    liveTurnNumber,
    connectionState,
    desktopStatus,
    verifiedAccounts,
    selectedAccountId = $bindable(),
    canFloat,
    onSelectTab,
    onAppearance,
    onWindowAction,
    onFloat,
    onFeedback
  }: Props = $props();

  const TAB_ICONS: Record<CompanionTab, IconName> = {
    career: 'gamepad',
    setup: 'clipboard',
    settings: 'tune',
    races: 'trophy',
    runs: 'chart',
    sync: 'refresh'
  };

  const EDGE_WIDTH = 6;
  /** Long enough to ignore a mouse on its way to the scrollbar or to the game. */
  const EDGE_DWELL_MS = 200;
  const LEAVE_DELAY_MS = 300;
  /** The sidebar stays this long when a career starts, so players see where it goes. */
  const FAREWELL_MS = 1600;

  /** Umapyon's own window only shows the Companion and sends the home page back to it. */
  const canOpenSite = !isUmapyonWebview();

  const id = $props.id();
  let nav = $state<HTMLElement>();
  let handle = $state<HTMLButtonElement>();
  let isOpen = $state(true);
  let edgeTimer: ReturnType<typeof setTimeout> | undefined;
  let closeTimer: ReturnType<typeof setTimeout> | undefined;

  const isShown = $derived(!autoHide || isOpen);
  const isConnected = $derived(connectionState === 'connected');
  const status = $derived.by(() => {
    if (!isConnected) return connectionLabel(connectionState, desktopStatus);

    return desktopStatus?.silentMode ? 'Silent' : null;
  });
  const canDock = $derived(isConnected && Boolean(desktopStatus?.capabilities.windowDocking));
  const tabs = $derived(COMPANION_TABS.filter((tab) => tab.id !== 'races' || $recordsAccess));
  const accounts = $derived(verifiedTrainerOptions(verifiedAccounts));
  const accountName = $derived(
    accounts.find((account) => account.value === selectedAccountId)?.label ?? 'Account'
  );

  $effect(() => {
    if (!autoHide) return;

    isOpen = true;
    closeAfter(FAREWELL_MS);
    return () => {
      cancelEdge();
      clearTimeout(closeTimer);
    };
  });

  function closeAfter(delay: number) {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => (isOpen = false), delay);
  }

  function keepOpen() {
    clearTimeout(closeTimer);
  }

  function open() {
    cancelEdge();
    keepOpen();
    isOpen = true;
  }

  function cancelEdge() {
    clearTimeout(edgeTimer);
    edgeTimer = undefined;
  }

  function watchEdge(event: PointerEvent) {
    if (!autoHide || isOpen || event.pointerType !== 'mouse') return;

    const distance = side === 'right' ? window.innerWidth - event.clientX : event.clientX;
    // A pressed button means that the player is dragging the scrollbar.
    if (distance > EDGE_WIDTH || event.buttons > 0) {
      cancelEdge();
      return;
    }

    edgeTimer ??= setTimeout(open, EDGE_DWELL_MS);
  }

  async function openFromHandle() {
    open();
    await tick();
    nav?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
  }

  async function closeWithEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !autoHide) return;

    event.stopPropagation();
    isOpen = false;
    await tick();
    handle?.focus();
  }

  function leaveWithFocus(event: FocusEvent) {
    const next = event.relatedTarget;
    if (next instanceof Node && !nav?.contains(next)) closeAfter(0);
  }

  function moveBetweenTabs(event: KeyboardEvent, index: number) {
    const targets: Partial<Record<string, number>> = {
      ArrowDown: (index + 1) % tabs.length,
      ArrowUp: (index - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1
    };
    const next = targets[event.key];
    if (next === undefined) return;

    event.preventDefault();
    nav?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  }

  /** Runs an action and gets the sidebar out of the way of what it opens. */
  function runAndClose(action: () => void) {
    action();
    if (autoHide) closeAfter(0);
  }
</script>

<svelte:window onpointermove={watchEdge} />
<svelte:document onpointerleave={cancelEdge} />

{#snippet item(icon: IconName, label: string)}
  <Icon
    name={icon}
    size={20}
  />
  <span class="label">{label}</span>
{/snippet}

{#if autoHide}
  <button
    bind:this={handle}
    type="button"
    class="handle"
    class:left={side === 'left'}
    class:disconnected={!isConnected}
    data-overlay-interactive
    hidden={isShown}
    aria-label={status ? `Open Companion menu, ${status}` : 'Open Companion menu'}
    aria-controls={id}
    aria-expanded={isShown}
    title="Menu"
    onclick={openFromHandle}
  >
    <Icon
      name="chevron"
      size={14}
    />
  </button>
{/if}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<nav
  bind:this={nav}
  {id}
  class="sidebar"
  class:left={side === 'left'}
  class:floating={autoHide}
  class:shown={isShown}
  data-overlay-interactive
  aria-label="Companion"
  inert={!isShown}
  onpointerenter={keepOpen}
  onpointerleave={() => autoHide && closeAfter(LEAVE_DELAY_MS)}
  onfocusout={(event) => autoHide && leaveWithFocus(event)}
  onkeydown={closeWithEscape}
>
  {#if status}
    <p
      class="status"
      class:disconnected={!isConnected}
      title={isConnected ? 'Silent Mode active' : `Desktop companion bridge: ${connectionState}`}
    >
      {status}
    </p>
  {/if}

  <div
    class="group"
    role="tablist"
    aria-label="Companion sections"
    aria-orientation="vertical"
  >
    {#each tabs as tab, index (tab.id)}
      <button
        type="button"
        class="item tab"
        role="tab"
        aria-selected={tab.id === activeTab}
        tabindex={tab.id === activeTab ? 0 : -1}
        title={tab.label}
        onclick={() => onSelectTab(tab.id)}
        onkeydown={(event) => moveBetweenTabs(event, index)}
      >
        {@render item(TAB_ICONS[tab.id], tab.id === 'career' ? 'Career' : tab.label)}
        {#if tab.id === 'career' && liveTurnNumber !== null}
          <small class="turn">T{liveTurnNumber}</small>
        {/if}
      </button>
    {/each}
  </div>

  <div class="group">
    {#if $authUser && accounts.length > 0}
      <Menu
        label={accountName}
        ariaLabel={`Trainer account, ${accountName}`}
        menuLabel="Trainer account"
        items={accounts.map(({ value, label }) => ({
          id: value,
          label,
          checked: value === selectedAccountId
        }))}
        onselect={(accountId) => (selectedAccountId = accountId)}
      >
        {#snippet trigger()}
          {@render item('user', accountName)}
        {/snippet}
      </Menu>
    {:else if $authUser}
      <a
        class="item"
        href="/settings"
        title="Link trainer account"
      >
        {@render item('user', 'Link')}
      </a>
    {:else if $authReady}
      <a
        class="item"
        href="/login?returnTo=/companion"
        title="Sign In"
      >
        {@render item('user', 'Sign In')}
      </a>
    {/if}
    {#if canDock}
      <Menu
        label="Window"
        ariaLabel="Window layout and game display options"
        menuLabel="Window and game display"
        items={windowMenuItems(desktopStatus)}
        onselect={(action) => onWindowAction(action as DesktopWindowAction)}
      >
        {#snippet trigger()}
          {@render item('crop', 'Window')}
        {/snippet}
      </Menu>
    {/if}
    {#if canFloat}
      <button
        type="button"
        class="item"
        aria-label="Float on top"
        title="Float on top"
        onclick={() => runAndClose(onFloat)}
      >
        {@render item('pin', 'Float')}
      </button>
    {/if}
    <button
      type="button"
      class="item"
      title="Appearance"
      onclick={() => runAndClose(onAppearance)}
    >
      {@render item('eye', 'Appearance')}
    </button>
    <button
      type="button"
      class="item"
      aria-label="Toggle theme"
      title={$theme === 'dark' ? 'Light theme' : 'Dark theme'}
      onclick={toggleTheme}
    >
      {@render item($theme === 'dark' ? 'sun' : 'moon', 'Theme')}
    </button>
    <button
      type="button"
      class="item"
      aria-label="Send feedback"
      title="Send feedback"
      onclick={() => runAndClose(onFeedback)}
    >
      {@render item('send', 'Feedback')}
    </button>
    {#if canOpenSite}
      <a
        class="item"
        href="/"
        aria-label="uma.moe site"
        title="uma.moe site"
      >
        {@render item('home', 'Site')}
      </a>
    {/if}
  </div>
</nav>

<style>
  @import './companion-nav-sidebar.css';
</style>
