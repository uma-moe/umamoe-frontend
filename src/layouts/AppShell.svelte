<script lang="ts">
  import type { Snippet } from 'svelte';
  import { onMount } from 'svelte';
  import { searchParams } from 'sv-router';
  import { tourAudience } from '@/components/tours/tour-state';
  import {
    availableFindSources,
    findRequested,
    findSources,
    isFindShortcut
  } from '@/lib/find-loaded';
  import { router, pendingRoute } from '@/routes/router';
  import { navigationForPath, routeDefinitionForPath } from '@/routes/route-manifest';
  import { theme, toggleTheme } from '@/stores/theme';
  import { authUser, authReady, recordsAccess, logout } from '@/services/auth/auth-state';
  import { activeWorkspace, workspaces } from '@/lib/workspaces/workspace-state';
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import LogoMark from '@/components/LogoMark.svelte';
  import NavigationTree from '@/components/navigation/NavigationTree.svelte';
  import MoeFooter from './MoeFooter.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import ServiceNotices from './ServiceNotices.svelte';
  import { afterPageReady } from '@/routes/after-page-paint';
  import { browserProofPort } from '@/services/http/browser-proof';
  import type { ShellDecorationTargets } from './christmas/decorate-shell';
  import { syncAdPlaceholders } from '@/services/ads/ad-placeholders';
  import { isUmapyonWebview } from '@/services/umapyon/umapyon-webview';
  import { listenForUmapyonLogin } from '@/services/auth/umapyon-login';
  import { finishLogin } from '@/pages/auth/finish-login';

  interface Props {
    children: Snippet;
  }

  let { children }: Props = $props();

  let menuOpen = $state(false);
  let loadedAvatar = $state('');

  let utilityBar = $state<HTMLElement>();
  let mobileMenu: HTMLElement;

  let menuTop = $state(60);
  let PageTour = $state<typeof import('@/components/tours/PageTour.svelte').default>();
  let TourErrorDialog = $state<typeof import('@/components/overlays/Dialog.svelte').default>();
  let tourRequest = $state(0);
  let tourLoadError = $state(false);

  let tourLoading: Promise<void> | undefined;

  // The find bar stays out of the base shell until it is first asked for, from the footer or by Ctrl+F.
  let FindLoadedResults = $state<typeof import('./FindLoadedResults.svelte').default>();
  let findLoading: Promise<void> | undefined;

  // The feedback dialog, form and HTTP client load on first open to stay out of the base shell budget.
  let SuggestionDialog =
    $state<typeof import('@/components/feedback/SuggestionDialog.svelte').default>();
  let feedbackOpen = $state(false);

  let viewport: HTMLElement;
  let rail: HTMLElement;
  let routeContent: HTMLElement;

  function readInitialCompanionRail(): 'left' | 'right' | null {
    if (typeof window === 'undefined') return null;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('companion') === '1' && !sessionStorage.getItem('uma:companion-rail')) {
        sessionStorage.setItem('uma:companion-rail', 'right');
      }
      const railSide = sessionStorage.getItem('uma:companion-rail');
      if (railSide === 'left' || railSide === 'right') {
        document.documentElement.dataset.companionRail = railSide;
        return railSide;
      }
    } catch {
      return null;
    }
    return null;
  }

  let ChristmasToggle = $state<typeof import('./christmas/ChristmasToggle.svelte').default>();
  let StickyFooterAd = $state<typeof import('./ads/StickyFooterAd.svelte').default>();
  let CompanionShellHost =
    $state<typeof import('@/pages/companion/CompanionShellHost.svelte').default>();
  let companionRailActive = $state(readInitialCompanionRail() !== null);
  let companionHeaderHeight = $state(0);

  function shellTargets(): ShellDecorationTargets {
    return { viewport, header: utilityBar, rail, routeContent };
  }

  function loadTour(): Promise<void> {
    if (PageTour) return Promise.resolve();
    return (tourLoading ??= import('@/components/tours/PageTour.svelte')
      .then((module) => {
        PageTour = module.default;
        tourLoadError = false;
      })
      .catch(() => {
        tourLoadError = true;
        void import('@/components/overlays/Dialog.svelte').then((module) => {
          TourErrorDialog = module.default;
        });
      })
      .finally(() => {
        tourLoading = undefined;
      }));
  }

  function loadFindBar(): Promise<void> {
    return (findLoading ??= import('./FindLoadedResults.svelte')
      .then((module) => {
        FindLoadedResults = module.default;
      })
      .catch((error: unknown) => {
        console.warn('Find could not be loaded. Asking for it again will retry.', error);
      })
      .finally(() => {
        findLoading = undefined;
      }));
  }

  // Once loaded, the find bar handles its own shortcuts; until then this asks for it in the same cases it would open.
  function requestFindFromShortcut(event: KeyboardEvent): void {
    if (FindLoadedResults || event.defaultPrevented || event.isComposing) return;
    if (!isFindShortcut(event) || document.querySelector('dialog[open]')) return;
    if (!availableFindSources($findSources).length) return;

    event.preventDefault();
    findRequested.update((value) => value + 1);
  }

  const currentRoute = $derived(routeDefinitionForPath(router.route.pathname));
  const isCompanion = $derived(router.route.pathname.startsWith('/companion'));
  const showCompanionRail = $derived(isCompanion || companionRailActive);
  const navigation = $derived(
    navigationForPath(
      router.route.pathname,
      searchParams.toURLSearchParams().toString(),
      $recordsAccess
    )
  );

  const profiles = $derived($workspaces.filter((workspace) => workspace.kind === 'account'));
  const ownProfile = $derived(
    profiles.find((profile) => profile.id === $activeWorkspace.id) ?? profiles[0]
  );

  const accountName = $derived($authUser?.display_name.trim() || 'Account');
  const accountInitials = $derived(
    accountName
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => Array.from(word)[0])
      .join('')
      .toLocaleUpperCase()
  );

  const accountItems: MenuItem[] = $derived([
    ownProfile
      ? {
          id: 'profile',
          label: 'My profile',
          icon: 'user',
          href: `/profile/${ownProfile.accountId}`
        }
      : { id: 'link', label: 'Link game account', icon: 'connect', href: '/settings' },
    ...profiles
      .filter((profile) => profile !== ownProfile)
      .map((profile) => ({
        id: profile.id,
        label: `Profile: ${profile.label}`,
        icon: 'user' as const,
        href: `/profile/${profile.accountId}`
      })),
    { id: 'settings', label: 'Settings', icon: 'tune', href: '/settings' },
    { id: 'companion', label: 'Companion', icon: 'gamepad', href: '/companion' },
    { id: 'logout', label: 'Sign out', icon: 'arrow-right', separator: true }
  ]);

  function closeNavigation(): void {
    if (mobileMenu?.matches(':popover-open')) mobileMenu.hidePopover();
  }

  function startGuidedTour(): void {
    tourRequest++;
    void loadTour();
  }

  onMount(() => {
    if (tourAudience() === 'new') void loadTour();
    const initialRail = readInitialCompanionRail();
    if (initialRail) companionRailActive = true;
    void import('./christmas/ChristmasToggle.svelte')
      .then((module) => {
        ChristmasToggle = module.default;
      })
      .catch((error: unknown) => {
        console.warn('The Christmas toggle could not be loaded.', error);
      });
  });

  // Analytics loads after the first paint to keep it out of the base shell; the page-view effect below sends the
  // current page once it has.
  let analytics = $state.raw<typeof import('@/services/analytics/analytics')>();

  onMount(() => {
    let stop: (() => void) | undefined;
    let destroyed = false;
    void import('@/services/analytics/analytics').then((module) => {
      if (destroyed) return;
      stop = module.startAnalytics();
      analytics = module;
    });

    return () => {
      destroyed = true;
      stop?.();
    };
  });

  onMount(() => {
    let destroyed = false;
    void Promise.all([
      import('./ads/StickyFooterAd.svelte'),
      import('@/services/ads/fuse-ads')
    ]).then(([footerModule, fuseModule]) => {
      if (destroyed) return;
      StickyFooterAd = footerModule.default;
      fuseModule.syncFusePage();
    });

    return () => {
      destroyed = true;
    };
  });

  async function openFeedback(): Promise<void> {
    try {
      SuggestionDialog ??= (await import('@/components/feedback/SuggestionDialog.svelte')).default;
      feedbackOpen = true;
    } catch (error: unknown) {
      console.warn('Feedback could not be loaded. Opening it again will retry.', error);
    }
  }

  onMount(() => {
    if (!isUmapyonWebview()) return;
    return listenForUmapyonLogin(finishLogin);
  });

  onMount(() => {
    const port = browserProofPort;
    if (!port) return;
    let active = true;
    void afterPageReady().then(() => {
      if (active) port.prime();
    });

    return () => {
      active = false;
    };
  });

  onMount(() => {
    if (!('modelContext' in document) && !('modelContext' in navigator)) return;
    const controller = new AbortController();
    void import('@/services/agent-tools')
      .then(({ registerAgentTools }) => registerAgentTools(controller.signal))
      .catch((error) => {
        if (!controller.signal.aborted)
          console.warn('Browser agent tools could not be registered.', error);
      });

    return () => controller.abort();
  });

  $effect(() => {
    router.route.pathname;
    searchParams.toURLSearchParams().toString();
    syncAdPlaceholders();
  });

  $effect(() => {
    analytics?.trackPageView(router.route.pathname);
  });

  $effect(() => {
    if ($findRequested && !FindLoadedResults) void loadFindBar();
  });

  $effect(() => {
    router.route.pathname;
    if (isCompanion) return undefined;
    let railSide: string | null = null;
    try {
      if (searchParams.get('companion') === '1' && !sessionStorage.getItem('uma:companion-rail')) {
        sessionStorage.setItem('uma:companion-rail', 'right');
      }
      railSide = sessionStorage.getItem('uma:companion-rail');
    } catch {
      railSide = null;
    }
    const active = railSide === 'left' || railSide === 'right';
    companionRailActive = active;
    if (!active) return undefined;
    document.documentElement.dataset.companionRail = railSide!;
    if (!CompanionShellHost) {
      let cancelled = false;
      void import('@/pages/companion/CompanionShellHost.svelte').then((module) => {
        if (!cancelled) CompanionShellHost = module.default;
      });
      return () => {
        cancelled = true;
      };
    }
    return undefined;
  });
</script>

<svelte:window
  onkeydown={requestFindFromShortcut}
  onresize={closeNavigation}
  onscroll={() => {
    if (menuOpen && utilityBar) menuTop = utilityBar.getBoundingClientRect().bottom;
  }}
/>

<div
  bind:this={viewport}
  class="app-viewport"
  data-app-shell
>
  <div
    class="app-shell"
    data-companion={isCompanion ? '' : undefined}
  >
    {#if !showCompanionRail}
      <header
        bind:this={utilityBar}
        class="utility-bar"
        data-shell-utility
      >
        <div class="mobile-heading">
          <button
            class="menu-toggle"
            type="button"
            aria-label="Open navigation"
            aria-expanded={menuOpen}
            popovertarget="app-mobile-navigation"
            onclick={() => {
              if (utilityBar) menuTop = utilityBar.getBoundingClientRect().bottom;
            }}
          >
            <Icon
              name={menuOpen ? 'close' : 'menu'}
              size={22}
            />
          </button>
          <a
            class="mobile-brand"
            href="/"
            aria-label="uma.moe home"
          >
            <LogoMark size={31} />
            <strong>uma.moe</strong>
          </a>
        </div>
        <div class="route-context">
          <strong>{currentRoute?.title ?? 'uma.moe'}</strong>
          <span>uma.moe</span>
        </div>
        <nav
          class="header-navigation"
          aria-label="Quick navigation"
        >
          <a
            class="account-action veterans-action"
            href="/veterans"
            data-preload="hover"
            aria-current={router.route.pathname.startsWith('/veterans') ? 'page' : undefined}
          >
            <Icon
              name="veterans"
              size={18}
            />
            <span>Veterans</span>
          </a>
        </nav>
        <div class="utility-actions">
          <button
            class="account-action feedback-action"
            type="button"
            aria-label="Send feedback"
            title="Send feedback"
            onclick={openFeedback}
          >
            <Icon
              name="send"
              size={18}
            />
          </button>
          <button
            class="account-action"
            type="button"
            aria-label="Start guided tour"
            onclick={startGuidedTour}
          >
            <Icon
              name="help"
              size={18}
            />
          </button>
          <span class="christmas-toggle-wrap">
            {#if ChristmasToggle}
              <ChristmasToggle {shellTargets} />
            {/if}
          </span>
          <IconButton
            icon={$theme === 'dark' ? 'sun' : 'moon'}
            label="Toggle theme"
            onclick={toggleTheme}
          />
          {#if $authUser}
            <div class="signed-in-account">
              <Menu
                label={`Account menu for ${accountName}`}
                menuLabel="Your account"
                items={accountItems}
                onselect={(id) => {
                  if (id === 'logout') logout();
                }}
              >
                {#snippet trigger()}
                  <span class="account-trigger">
                    <span
                      class="account-avatar"
                      aria-hidden="true"
                    >
                      {accountInitials}{#if $authUser.avatar_url}
                        <img
                          src={$authUser.avatar_url}
                          alt=""
                          class:ready={loadedAvatar === $authUser.avatar_url}
                          loading="eager"
                          decoding="async"
                          onload={(event) =>
                            (loadedAvatar = event.currentTarget.getAttribute('src') ?? '')}
                          onerror={() => (loadedAvatar = '')}
                        />
                      {/if}
                    </span>
                    <span class="account-name">{accountName}</span>
                    <Icon
                      name="chevron"
                      size={12}
                    />
                  </span>
                {/snippet}
                {#snippet header()}
                  <div class="account-identity">
                    <small>Signed in as</small>
                    <strong>{accountName}</strong>
                    {#if ownProfile}
                      <span>{ownProfile.label}</span>
                    {/if}
                  </div>
                {/snippet}
              </Menu>
            </div>
          {:else if !$authReady}
            <span class="account-action">
              <Spinner
                size={18}
                label="Checking sign-in"
              />
            </span>
          {:else}
            <a
              class="account-action"
              href="/login"
              aria-label="Sign in"
            >
              <Icon
                name="user"
                size={18}
              />
            </a>
          {/if}
        </div>
      </header>
    {/if}

    <aside
      bind:this={rail}
      class="side-rail"
      data-shell-rail
    >
      <a
        class="rail-brand"
        href="/"
        aria-label="uma.moe home"
      >
        <LogoMark size={38} />
        <span>
          <strong>uma.moe</strong>
          <small>Global companion</small>
        </span>
      </a>
      <div class="rail-scroll">
        <a
          class="rail-companion-link"
          href="/companion/career"
          title="Companion"
          aria-label="Companion"
          aria-current={isCompanion ? 'page' : undefined}
        >
          <Icon
            name="gamepad"
            size={18}
          />
        </a>
        <NavigationTree
          items={navigation.main}
          label="Main navigation"
        />
      </div>
      {#if showCompanionRail}
        <div class="rail-feedback">
          <Button
            variant="ghost"
            icon="send"
            ariaLabel="Send feedback"
            title="Send Companion feedback"
            onclick={openFeedback}
          >
            Feedback
          </Button>
        </div>
      {/if}
    </aside>

    <div
      bind:this={routeContent}
      class="route-content"
    >
      {#if companionRailActive && !isCompanion}
        {#if CompanionShellHost}
          <CompanionShellHost bind:height={companionHeaderHeight} />
        {:else}
          <div
            class="companion-chrome-placeholder"
            aria-hidden="true"
          ></div>
        {/if}
      {/if}
      <div
        class="route-view"
        style:--utility-height={companionRailActive && !isCompanion && companionHeaderHeight
          ? `${companionHeaderHeight}px`
          : undefined}
        aria-busy={$pendingRoute !== null}
      >
        {@render children()}
      </div>
      {#if !showCompanionRail}
        <MoeFooter />
      {/if}
    </div>
  </div>
</div>

<div
  bind:this={mobileMenu}
  id="app-mobile-navigation"
  class="mobile-navigation"
  popover="auto"
  style:--menu-top={`${menuTop}px`}
  ontoggle={(event) => (menuOpen = event.newState === 'open')}
>
  {#if menuOpen}
    <NavigationTree
      items={navigation.main}
      label="Mobile navigation"
      variant="sheet"
      onnavigate={closeNavigation}
    />
    <button
      type="button"
      class="sheet-feedback"
      onclick={() => {
        closeNavigation();
        void openFeedback();
      }}
    >
      <Icon
        name="send"
        size={18}
      />
      <span>Send feedback</span>
    </button>
  {/if}
</div>

{#if PageTour}
  <PageTour startRequest={tourRequest} />
{/if}
<ServiceNotices />
{#if SuggestionDialog}
  <SuggestionDialog
    bind:open={feedbackOpen}
    companion={showCompanionRail}
  />
{/if}
{#if FindLoadedResults}
  <FindLoadedResults />
{/if}
{#if StickyFooterAd && !showCompanionRail}
  <StickyFooterAd />
{/if}
{#if tourLoadError && TourErrorDialog}
  <TourErrorDialog
    open
    title="Tour unavailable"
    onclose={() => (tourLoadError = false)}
  >
    <p>
      The guided tour could not be loaded. Reload this page, then use the help button to try again.
    </p>
    <button
      type="button"
      class="account-action"
      style="width:auto;padding:0 12px;"
      onclick={() => location.reload()}
    >
      Reload page
    </button>
  </TourErrorDialog>
{/if}

<style>
  @import './app-shell.css';
</style>
