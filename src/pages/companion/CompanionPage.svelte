<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import Tabs from '@/components/navigation/Tabs.svelte';
  import PageFrame from '@/layouts/PageFrame.svelte';
  import { authRepository } from '@/services/auth/auth-repository';
  import { authReady, authUser } from '@/services/auth/auth-state';
  import { getAuthToken } from '@/services/auth/auth-token';
  import type { LinkedAccount } from '@/services/auth/auth-types';
  import { CompanionBridgeSession, DEFAULT_COMPANION_WS_ENDPOINT } from './companion-bridge.svelte';
  import CompanionBridgePanel from './CompanionBridgePanel.svelte';
  import CompanionRunsPanel from './CompanionRunsPanel.svelte';
  import CompanionSyncPanel from './CompanionSyncPanel.svelte';

  type CompanionTab = 'setup' | 'sync' | 'runs';

  function initialTabFromPath(pathname: string): CompanionTab {
    if (pathname === '/companion/sync') return 'sync';
    if (pathname === '/companion/runs') return 'runs';
    return 'setup';
  }

  let activeTab = $state<CompanionTab>(
    typeof window !== 'undefined' ? initialTabFromPath(window.location.pathname) : 'setup'
  );
  let verifiedAccounts = $state<LinkedAccount[]>([]);
  let selectedAccountId = $state('');
  let accountsError = $state('');

  let initialEndpoint = $state(DEFAULT_COMPANION_WS_ENDPOINT);
  let initialToken = $state('');
  let initialTtlMinutes = $state(15);

  const session = new CompanionBridgeSession();

  const tabItems = [
    { id: 'setup', label: 'Setup & Bridge' },
    { id: 'sync', label: 'Sync & Privacy' },
    { id: 'runs', label: 'Runs & Ingest Test' }
  ];

  onMount(() => {
    const search = typeof window !== 'undefined' ? window.location.search : '';
    const initialPairing = session.activate(search);
    if (initialPairing) {
      initialEndpoint = initialPairing.endpoint;
      initialToken = initialPairing.token;
      initialTtlMinutes = initialPairing.ttlMinutes;
    }

    return () => {
      session.stop();
    };
  });

  let companionToken = $state<string | null>(null);

  $effect(() => {
    session.setAccountId(selectedAccountId);
  });

  $effect(() => {
    session.setAuthTokens({
      companionToken,
      bearerToken: $authUser ? (getAuthToken() ?? null) : null
    });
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

  function selectTab(next: string): void {
    const tab = next as CompanionTab;
    activeTab = tab;
    if (typeof window === 'undefined') return;
    const nextPath =
      tab === 'sync' ? '/companion/sync' : tab === 'runs' ? '/companion/runs' : '/companion';
    const search = window.location.search;
    window.history.replaceState(null, '', `${nextPath}${search}`);
  }
</script>

<svelte:head>
  <title>Companion Setup - uma.moe</title>
  <meta
    name="robots"
    content="noindex, nofollow"
  />
</svelte:head>

<PageFrame
  routeId="companion"
  pageTitle="Companion Setup"
  width="wide"
  adsEnabled={false}
  labelledby="companion-page-title"
>
  <main class="companion-shell">
    <header class="companion-intro">
      <div>
        <h1 id="companion-page-title">
          Companion Setup & Bridge <span class="companion-badge">hidden</span>
        </h1>
        <p>
          Direct-access page for testing the local loopback WebSocket bridge, backend sync
          preferences, and ingest endpoints.
        </p>
      </div>

      <div class="companion-status-bar">
        <span
          class="companion-pill"
          class:companion-pill--connected={session.connectionState === 'connected'}
        >
          WS Bridge: {session.connectionState}
        </span>

        {#if $authUser}
          {#if verifiedAccounts.length > 0}
            <div class="companion-account-picker">
              <label for="companion-account-select">Trainer account</label>
              <select
                id="companion-account-select"
                class="companion-select"
                bind:value={selectedAccountId}
              >
                {#each verifiedAccounts as account (account.account_id)}
                  <option value={account.account_id}>
                    {account.trainer_name || 'Trainer'} ({account.account_id})
                  </option>
                {/each}
              </select>
            </div>
          {:else}
            <Button
              variant="secondary"
              size="sm"
              href="/settings"
            >
              Link Account in Settings
            </Button>
          {/if}
        {:else if $authReady}
          <Button
            variant="secondary"
            size="sm"
            href="/login"
          >
            Sign in to Test API
          </Button>
        {/if}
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

    <Tabs
      items={tabItems}
      value={activeTab}
      variant="segmented"
      label="Companion sections"
      onchange={selectTab}
    />

    {#if activeTab === 'setup'}
      <CompanionBridgePanel
        {session}
        accountId={selectedAccountId}
        isSignedIn={Boolean($authUser)}
        verifiedAccountIds={verifiedAccounts.map((account) => account.account_id)}
        onTokenChanged={(token) => (companionToken = token)}
        onAccountVerified={handleAccountVerified}
        {initialEndpoint}
        {initialToken}
        {initialTtlMinutes}
      />
    {:else if activeTab === 'sync'}
      <CompanionSyncPanel accountId={selectedAccountId} />
    {:else}
      <CompanionRunsPanel accountId={selectedAccountId} />
    {/if}
  </main>
</PageFrame>

<style>
  @import './companion.css';
</style>
