<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import LogoMark from '@/components/LogoMark.svelte';
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';
  import Tabs, { type TabItem } from '@/components/navigation/Tabs.svelte';
  import PageFrame from '@/layouts/PageFrame.svelte';
  import { authRepository } from '@/services/auth/auth-repository';
  import { authReady, authUser } from '@/services/auth/auth-state';
  import { getAuthToken } from '@/services/auth/auth-token';
  import type { LinkedAccount } from '@/services/auth/auth-types';
  import { theme, toggleTheme } from '@/stores/theme';
  import CareerHelperPanel from './career/CareerHelperPanel.svelte';
  import CareerPlannerPanel from './career/CareerPlannerPanel.svelte';
  import { CompanionBridgeSession, DEFAULT_COMPANION_WS_ENDPOINT } from './companion-bridge.svelte';
  import { formatDesktopWindowLayout, type DesktopWindowAction } from './companion-live-state';
  import {
    chooseCompanionStageLayout,
    COMPANION_DESIGN_WIDTH,
    COMPANION_TALL_DESIGN_WIDTH,
    computeCompanionStageGeometry,
    createStageHeightStabilizer,
    createViewportWidthStabilizer
  } from './companion-scale';
  import {
    applyCompanionRailSide,
    clearCompanionRailSide,
    railSideFromWindowLayout,
    readStoredCompanionRailSide
  } from './companion-rail-sync';
  import { readStoredCompanionSession } from './companion-sessions';
  import CompanionBridgePanel from './CompanionBridgePanel.svelte';
  import CompanionRunsPanel from './CompanionRunsPanel.svelte';
  import CompanionSyncPanel from './CompanionSyncPanel.svelte';

  type CompanionTab = 'setup' | 'career' | 'planner' | 'runs' | 'sync';

  function initialTabFromUrl(
    pathname: string,
    search: string
  ): {
    tab: CompanionTab;
    explicit: boolean;
  } {
    const params = new URLSearchParams(search);
    if (params.get('setup') === '1') return { tab: 'setup', explicit: true };
    if (pathname === '/companion/career') return { tab: 'career', explicit: true };
    if (pathname === '/companion/planner') return { tab: 'planner', explicit: true };
    if (pathname === '/companion/runs') return { tab: 'runs', explicit: true };
    if (pathname === '/companion/sync') return { tab: 'sync', explicit: true };
    if (pathname === '/companion/setup') return { tab: 'setup', explicit: true };
    return { tab: 'career', explicit: false };
  }

  const initialRoute =
    typeof window !== 'undefined'
      ? initialTabFromUrl(window.location.pathname, window.location.search)
      : { tab: 'setup' as CompanionTab, explicit: false };

  let activeTab = $state<CompanionTab>(initialRoute.tab);
  let userSelectedTab = $state(initialRoute.explicit);
  let autoJumpedToCareer = $state(false);
  let verifiedAccounts = $state<LinkedAccount[]>([]);
  let selectedAccountId = $state('');
  let accountsError = $state('');
  let companionToken = $state<string | null>(readStoredCompanionSession()?.token ?? null);

  let initialEndpoint = $state(DEFAULT_COMPANION_WS_ENDPOINT);
  let initialToken = $state('');
  let initialTtlMinutes = $state(15);

  let viewportEl = $state<HTMLDivElement>();
  let stageEl = $state<HTMLElement>();
  let availWidth = $state(COMPANION_DESIGN_WIDTH);
  let availHeight = $state(1000);
  let stageNaturalHeight = $state(900);
  let careerCockpitActive = $state(false);
  let sparkFullscreenActive = $state(false);

  const session = new CompanionBridgeSession();

  const hasLiveCareer = $derived(
    Boolean(
      session.liveTurn ||
        (session.livePacket && session.livePacket.kind !== 'static' && session.livePacket.turn > 0) ||
        session.liveFactors
    )
  );
  const liveTurnNumber = $derived(
    session.livePacket && session.livePacket.kind !== 'static' && session.livePacket.turn > 0
      ? session.livePacket.turn
      : (session.liveTurn?.turn ?? null)
  );
  const fitViewportHeight = $derived(
    activeTab === 'career' && (hasLiveCareer || careerCockpitActive)
  );
  const stageLayout = $derived(
    chooseCompanionStageLayout(availWidth, availHeight, fitViewportHeight)
  );
  const stageMinDesignWidth = $derived(
    stageLayout === 'tall' ? COMPANION_TALL_DESIGN_WIDTH : COMPANION_DESIGN_WIDTH
  );

  const stageGeometry = $derived(
    computeCompanionStageGeometry({
      availWidth,
      availHeight,
      naturalHeight: stageNaturalHeight + 2,
      fitHeight: fitViewportHeight,
      designWidth: stageMinDesignWidth
    })
  );
  const stageScale = $derived(stageGeometry.scale);
  const stageWidth = $derived(stageGeometry.stageWidth);

  const heightStabilizer = createStageHeightStabilizer(900);
  const widthStabilizer = createViewportWidthStabilizer(COMPANION_DESIGN_WIDTH);

  function currentWindowKey(): string {
    if (typeof window === 'undefined') return '0x0';
    return `${window.innerWidth}x${window.innerHeight}`;
  }

  function measureViewport(): void {
    const winW = typeof window !== 'undefined' ? window.innerWidth : 0;
    const winH = typeof window !== 'undefined' ? window.innerHeight : 0;
    const winKey = `${winW}x${winH}`;
    const rawW =
      viewportEl && viewportEl.clientWidth > 0
        ? viewportEl.clientWidth
        : winW > 0
          ? Math.max(320, winW - 52)
          : availWidth;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const nextW = widthStabilizer.reconcile(rawW, now, winKey);
    if (nextW !== availWidth) {
      availWidth = nextW;
    }
    const nextH =
      viewportEl && viewportEl.clientHeight > 0 && fitViewportHeight
        ? viewportEl.clientHeight
        : winH > 0
          ? winH
          : availHeight;
    if (nextH !== availHeight) {
      availHeight = nextH;
    }
  }

  function measureStage(): void {
    if (stageEl && stageEl.offsetHeight > 0) {
      let overlayHeight = 0;
      const overlays = stageEl.querySelectorAll<HTMLElement>('[data-companion-overlay]');
      for (const overlay of overlays) {
        overlayHeight += overlay.offsetHeight + 6;
      }
      const next = Math.max(480, stageEl.offsetHeight - overlayHeight);
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const contextKey = `${currentWindowKey()}|${stageLayout}|${activeTab}|${fitViewportHeight ? 1 : 0}|${sparkFullscreenActive ? 1 : 0}`;
      const stabilized = heightStabilizer.reconcile(next, now, contextKey);
      if (stabilized !== stageNaturalHeight) {
        stageNaturalHeight = stabilized;
      }
    }
  }

  const navTabs: ReadonlyArray<{ id: CompanionTab; label: string; title: string }> = [
    {
      id: 'career',
      label: 'Career Helper',
      title: 'Live turn cockpit, training offers, SP planner, and event effects'
    },
    {
      id: 'planner',
      label: 'Planner',
      title: 'Plan the deck, targets, parents and race schedule before Start Career'
    },
    {
      id: 'setup',
      label: 'Setup',
      title: 'Desktop companion pairing, game hook status, and docking preferences'
    },
    {
      id: 'runs',
      label: 'Runs',
      title: 'Saved career history, analytics rollups, and Team Trials data'
    },
    {
      id: 'sync',
      label: 'Sync',
      title: 'Cloud sync toggles, privacy preferences, and export controls'
    }
  ];

  const companionTabItems = $derived<TabItem[]>(
    navTabs.map((tab) => ({
      id: tab.id,
      label: tab.label,
      badge:
        tab.id === 'career' && hasLiveCareer && liveTurnNumber !== null
          ? `T${liveTurnNumber}`
          : undefined
    }))
  );

  const showStatusPill = $derived(session.connectionState !== 'connected');

  const dockPresetOptions = [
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

  const windowMenuItems = $derived<MenuItem[]>([
    {
      id: 'career-slot',
      label: 'Career Profile Slot',
      description: 'Overlay inside landscape Uma Musume right pane',
      icon: 'grid',
      checked: session.desktopStatus?.windowLayout === 'career-slot'
    },
    {
      id: 'beside-game',
      label: 'Tile Beside Game',
      description: 'Dock game left and companion flush right',
      icon: 'crop',
      checked: session.desktopStatus?.windowLayout === 'beside-game'
    },
    {
      id: 'pop-out',
      label: 'Pop-out Window',
      description: 'Detached always-on-top floating window',
      icon: 'expand',
      checked: session.desktopStatus?.windowLayout === 'pop-out'
    },
    {
      id: 'right-third',
      label: 'Right 1/3 Sidebar',
      checked: session.desktopStatus?.windowLayout === 'right-third',
      separator: true
    },
    {
      id: 'right-half',
      label: 'Right 1/2 Screen',
      checked: session.desktopStatus?.windowLayout === 'right-half'
    },
    {
      id: 'full',
      label: 'Full Screen',
      checked: session.desktopStatus?.windowLayout === 'full'
    },
    {
      id: 'game-windowed',
      label: 'Game: Windowed',
      checked: session.desktopStatus?.gameDisplayMode === 'windowed',
      separator: true
    },
    {
      id: 'game-bordered-full',
      label: 'Game: Bordered Fullscreen',
      checked: session.desktopStatus?.gameDisplayMode === 'bordered-full'
    },
    {
      id: 'game-borderless',
      label: 'Game: Borderless Fullscreen',
      checked: session.desktopStatus?.gameDisplayMode === 'borderless'
    },
    {
      id: 'toggle-topmost',
      label: 'Keep Companion on Top',
      toggle: true,
      checked: Boolean(session.desktopStatus?.alwaysOnTop),
      separator: true
    },
    {
      id: 'open_browser',
      label: 'Open in New Browser Tab',
      icon: 'external'
    }
  ]);

  const accountOptions = $derived(
    verifiedAccounts.map((account) => ({
      value: account.account_id,
      label: account.trainer_name || account.account_id,
      description: account.account_id
    }))
  );

  const connectionLabel = $derived.by(() => {
    switch (session.connectionState) {
      case 'connected':
        return session.desktopStatus?.pluginConnected ? 'Live' : 'Connected';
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

  onMount(() => {
    const search = typeof window !== 'undefined' ? window.location.search : '';
    const initialPairing = session.activate(search);
    if (initialPairing) {
      initialEndpoint = initialPairing.endpoint;
      initialToken = initialPairing.token;
      initialTtlMinutes = initialPairing.ttlMinutes;
    }

    measureViewport();
    measureStage();

    const ro = new ResizeObserver(() => {
      measureViewport();
      measureStage();
    });
    if (viewportEl) ro.observe(viewportEl);
    if (stageEl) ro.observe(stageEl);

    const handleWindowResize = (): void => {
      measureViewport();
      measureStage();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', handleWindowResize);
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', handleWindowResize);
      }
      ro.disconnect();
      session.stop();
      if (!readStoredCompanionRailSide()) {
        clearCompanionRailSide();
      }
    };
  });

  $effect(() => {
    stageLayout;
    sparkFullscreenActive;
    if (typeof requestAnimationFrame === 'undefined') return;
    const raf = requestAnimationFrame(() => measureStage());
    return () => cancelAnimationFrame(raf);
  });

  $effect(() => {
    if (typeof document === 'undefined') return;
    if (session.desktopStatus) {
      applyCompanionRailSide(railSideFromWindowLayout(session.desktopStatus.windowLayout), true);
      return;
    }
    // Preserve an already-established companion session side (e.g. 'left' while popped out)
    // until desktopStatus arrives, and do not hijack normal web browsers on other tabs.
    const existing = readStoredCompanionRailSide();
    applyCompanionRailSide(existing ?? 'right', false);
  });

  $effect(() => {
    session.setAccountId(selectedAccountId);
  });

  $effect(() => {
    session.setAuthTokens({
      companionToken,
      bearerToken: $authUser ? (getAuthToken() ?? null) : null
    });
  });

  $effect(() => {
    if (userSelectedTab) return;
    if (session.desktopStatus?.silentMode) {
      activeTab = 'setup';
    } else if (session.desktopStatus && !session.desktopStatus.setupCompleted && !hasLiveCareer) {
      activeTab = 'setup';
    }
  });

  $effect(() => {
    if (!hasLiveCareer) {
      autoJumpedToCareer = false;
      return;
    }
    if (userSelectedTab) return;
    if (!autoJumpedToCareer) {
      autoJumpedToCareer = true;
      if (activeTab !== 'career') {
        activeTab = 'career';
        if (typeof window !== 'undefined') {
          const params = new URLSearchParams(window.location.search);
          params.delete('setup');
          const query = params.toString();
          window.history.replaceState(
            null,
            '',
            query ? `/companion/career?${query}` : '/companion/career'
          );
        }
      }
    }
  });

  async function reloadLinkedAccounts(preferredAccountId?: string): Promise<void> {
    if (!$authUser) {
      verifiedAccounts = [];
      selectedAccountId = '';
      accountsError = '';
      return;
    }

    const accounts = await authRepository.linkedAccounts(true);
    const verified = accounts.filter((account) => account.verification_status === 'verified');
    verifiedAccounts = verified;
    if (
      preferredAccountId &&
      verified.some((account) => account.account_id === preferredAccountId)
    ) {
      selectedAccountId = preferredAccountId;
    } else if (!verified.some((account) => account.account_id === selectedAccountId)) {
      selectedAccountId = verified[0]?.account_id ?? '';
    }
    accountsError = '';
  }

  async function handleAccountVerified(accountId: string): Promise<void> {
    try {
      await reloadLinkedAccounts(accountId);
      session.clearAccountNotLinked();
    } catch (reason: unknown) {
      accountsError =
        reason instanceof Error ? reason.message : 'Could not load linked trainer accounts.';
    }
  }

  $effect(() => {
    if (!$authReady) return;
    if (!$authUser) {
      verifiedAccounts = [];
      selectedAccountId = '';
      accountsError = '';
      return;
    }

    let cancelled = false;
    void reloadLinkedAccounts().catch((reason: unknown) => {
      if (cancelled) return;
      accountsError =
        reason instanceof Error ? reason.message : 'Could not load linked trainer accounts.';
    });

    return () => {
      cancelled = true;
    };
  });

  function selectTab(next: CompanionTab): void {
    userSelectedTab = true;
    activeTab = next;
    if (typeof window === 'undefined') return;
    const nextPath =
      next === 'career'
        ? '/companion/career'
        : next === 'planner'
          ? '/companion/planner'
          : next === 'runs'
            ? '/companion/runs'
            : next === 'sync'
              ? '/companion/sync'
              : '/companion';
    const params = new URLSearchParams(window.location.search);
    if (next !== 'setup') params.delete('setup');
    const query = params.toString();
    window.history.replaceState(null, '', query ? `${nextPath}?${query}` : nextPath);
  }
</script>

<svelte:window onresize={measureViewport} />

<svelte:head>
  <title>Companion - uma.moe</title>
</svelte:head>

<PageFrame
  routeId="companion"
  pageTitle="Companion"
  width="wide"
  fullBleed
  fill
  adsEnabled={false}
  labelledby="companion-page-title"
>
  <div
    bind:this={viewportEl}
    class="companion-viewport"
    class:companion-viewport--fit={fitViewportHeight}
  >
    <main
      bind:this={stageEl}
      class="companion-shell"
      data-companion-stage
      data-stage-layout={stageLayout}
      data-scale={stageScale}
      style:width={`${stageWidth}px`}
      style:zoom={stageScale}
    >
      <header class="companion-chrome-bar">
        <div class="companion-chrome-left">
          <a
            class="companion-brand"
            href="/"
            title="uma.moe home"
            aria-label="uma.moe home"
          >
            <LogoMark size={20} />
            <h1 id="companion-page-title">Companion</h1>
          </a>

          <div class="companion-tabs-wrap">
            <Tabs
              items={companionTabItems}
              value={activeTab}
              variant="pills"
              compact
              label="Companion sections"
              onchange={(next) => selectTab(next as CompanionTab)}
            />
          </div>

          {#if showStatusPill}
            <span
              class="companion-pill"
              title={`Desktop companion bridge: ${session.connectionState}`}
            >
              <span
                class="status-dot"
                class:status-dot--pairing={session.connectionState === 'pairing' ||
                  session.connectionState === 'reconnecting'}
              ></span>
              <span>{connectionLabel}</span>
            </span>
          {/if}
          {#if session.desktopStatus?.silentMode}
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
          {#if session.connectionState === 'connected' && session.desktopStatus?.capabilities.windowDocking}
            <div
              class="companion-dock-controls"
              aria-label="Window docking presets"
            >
              <div class="dock-preset-swap">
                <SegmentedControl
                  label="Window docking mode"
                  compact
                  options={dockPresetOptions}
                  value={session.desktopStatus.windowLayout}
                  onchange={(next) => session.sendWindowAction(next as DesktopWindowAction)}
                />
              </div>
              <div class="companion-layout-menu">
                <Menu
                  label={session.desktopStatus.windowLayout === 'career-slot' ||
                  session.desktopStatus.windowLayout === 'beside-game'
                    ? 'Layouts'
                    : formatDesktopWindowLayout(session.desktopStatus.windowLayout)}
                  ariaLabel="Window layout and game display options"
                  menuLabel="Window & game display"
                  icon="crop"
                  items={windowMenuItems}
                  onselect={(id) => session.sendWindowAction(id as DesktopWindowAction)}
                />
              </div>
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
                href="/login?returnTo=/companion"
              >
                Sign In
              </Button>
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

      {#if accountsError}
        <Banner
          title="Account lookup failed"
          tone="warning"
          reportable={false}
        >
          {accountsError}
        </Banner>
      {/if}

      {#if hasLiveCareer && activeTab !== 'career'}
        <div class="companion-live-bar">
          <span>
            Live career active{liveTurnNumber !== null ? ` (Turn ${liveTurnNumber})` : ''}.
          </span>
          <Button
            variant="primary"
            size="sm"
            icon="gamepad"
            onclick={() => selectTab('career')}
          >
            Open Career Helper
          </Button>
        </div>
      {/if}

      {#if activeTab === 'setup'}
        <CompanionBridgePanel
          {session}
          accountId={selectedAccountId}
          isSignedIn={Boolean($authUser)}
          {companionToken}
          verifiedAccountIds={verifiedAccounts.map((account) => account.account_id)}
          onTokenChanged={(token) => (companionToken = token)}
          onAccountVerified={handleAccountVerified}
          onOpenCareerHelper={() => selectTab('career')}
          {initialEndpoint}
          {initialToken}
          {initialTtlMinutes}
        />
      {:else if activeTab === 'planner'}
        <CareerPlannerPanel
          accountId={selectedAccountId}
          isSignedIn={Boolean($authUser)}
          onOpenSetup={() => selectTab('setup')}
          {session}
        />
      {:else if activeTab === 'career'}
        <CareerHelperPanel
          {session}
          accountId={selectedAccountId}
          {stageLayout}
          onOpenSetup={() => selectTab('setup')}
          onCockpitActiveChange={(active) => (careerCockpitActive = active)}
          onSparkFullscreenChange={(active) => (sparkFullscreenActive = active)}
        />
      {:else if activeTab === 'runs'}
        <CompanionRunsPanel
          accountId={selectedAccountId}
          isSignedIn={Boolean($authUser)}
          onOpenSetup={() => selectTab('setup')}
        />
      {:else}
        <CompanionSyncPanel
          accountId={selectedAccountId}
          isSignedIn={Boolean($authUser)}
          onOpenSetup={() => selectTab('setup')}
        />
      {/if}
    </main>
  </div>
</PageFrame>

<style>
  @import './companion.css';
</style>
