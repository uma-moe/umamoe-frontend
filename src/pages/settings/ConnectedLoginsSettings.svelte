<script lang="ts">
  import { onMount } from 'svelte';
  import type { AuthIdentity } from '@/services/auth/auth-types';
  import Banner from '@/components/feedback/Banner.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import { settingsErrorMessage as message } from './settings-errors';
  import {
    completionFailureMessage,
    loginConnections,
    type ConnectCompletion,
    type OtherAccount
  } from './login-connections';
  import {
    LOGIN_ACCOUNT_HAS_SAVED_DATA,
    readConnectResult,
    type ConnectFailure
  } from './connect-result';

  interface LoginMove {
    token: string;
    provider: string;
    otherAccount: OtherAccount;
  }

  let { onerror }: { onerror: (message: string) => void } = $props();

  let identities = $state<AuthIdentity[]>([]);
  let loading = $state(true);
  let loadError = $state('');
  let connectedProvider = $state('');
  let connectFailure = $state<ConnectFailure | null>(null);
  let finishingConnect = $state(false);
  let loginMove = $state<LoginMove | null>(null);
  let moveDialogOpen = $state(false);

  let identitiesRequest = 0;

  const busy = $state<Record<string, boolean>>({});

  function providerLabel(provider: string): string {
    return provider ? provider.charAt(0).toUpperCase() + provider.slice(1) : 'Provider';
  }

  async function loadIdentities(): Promise<void> {
    const request = ++identitiesRequest;
    loading = true;
    loadError = '';
    try {
      const result = await loginConnections.list();
      if (request === identitiesRequest) identities = result;
    } catch (reason) {
      if (request === identitiesRequest) loadError = message(reason);
    } finally {
      if (request === identitiesRequest) loading = false;
    }
  }

  async function connect(provider: 'google' | 'discord'): Promise<void> {
    if (busy[`connect:${provider}`]) return;
    onerror('');
    busy[`connect:${provider}`] = true;
    try {
      window.location.assign((await loginConnections.start(provider)).url);
    } catch (reason) {
      onerror(message(reason));
      delete busy[`connect:${provider}`];
    }
  }

  async function disconnectIdentity(identity: AuthIdentity): Promise<void> {
    if (identities.length <= 1 || busy[`disconnect:${identity.provider}`]) return;
    onerror('');
    busy[`disconnect:${identity.provider}`] = true;
    try {
      await loginConnections.disconnect(identity.provider);
      await loadIdentities();
    } catch (reason) {
      onerror(message(reason));
    } finally {
      delete busy[`disconnect:${identity.provider}`];
    }
  }

  function showCompletion(token: string, completion: ConnectCompletion): void {
    switch (completion.status) {
      case 'connected':
        moveDialogOpen = false;
        connectedProvider = completion.provider;
        void loadIdentities();
        return;
      case 'needs_confirmation':
        loginMove = {
          token,
          provider: completion.provider,
          otherAccount: completion.other_account
        };
        moveDialogOpen = true;
        return;
      case 'blocked':
        moveDialogOpen = false;
        connectFailure = LOGIN_ACCOUNT_HAS_SAVED_DATA;
        return;
      default:
        completion satisfies never;
    }
  }

  async function finishConnect(token: string, moveLogin: boolean): Promise<void> {
    if (finishingConnect) return;

    finishingConnect = true;
    try {
      showCompletion(token, await loginConnections.complete(token, moveLogin));
    } catch (reason) {
      moveDialogOpen = false;
      connectFailure = { status: 'failed', message: completionFailureMessage(reason) };
    } finally {
      finishingConnect = false;
    }
  }

  function confirmMove(): void {
    if (loginMove) void finishConnect(loginMove.token, true);
  }

  function showConnectResult(): void {
    const result = readConnectResult(new URL(window.location.href));
    if (!result) return;

    history.replaceState(history.state, '', '/settings');
    if (result.status === 'connected') connectedProvider = result.provider;
    else if (result.status === 'pending') void finishConnect(result.token, false);
    else connectFailure = result;
  }

  onMount(() => {
    showConnectResult();
    void loadIdentities();
  });
</script>

<section class="settings-card">
  <header class="card-header">
    <Icon
      name="connect"
      size={20}
    />
    <h2>Connected Logins</h2>
  </header>
  <div class="card-body">
    {#if loading || (finishingConnect && !moveDialogOpen)}
      <Spinner
        centered
        minHeight="120px"
        label={finishingConnect ? 'Connecting login…' : 'Loading connected logins…'}
      />
    {:else if loadError}
      <Banner
        title="Connected logins unavailable"
        tone="danger"
      >
        {loadError}<Button
          variant="secondary"
          onclick={loadIdentities}
        >
          Retry connected logins
        </Button>
      </Banner>
    {:else}
      {#if connectFailure}
        <Banner
          title={connectFailure.message}
          tone="danger"
          dismissible
          reportable={connectFailure.advice === undefined}
        >
          {#if connectFailure.advice}
            <p>{connectFailure.advice}</p>
          {/if}
        </Banner>
      {/if}
      {#if connectedProvider}
        <Banner
          title="{providerLabel(connectedProvider)} connected"
          tone="success"
          dismissible
        />
      {/if}
      <div class="identity-list">
        {#each identities as identity (`${identity.provider}:${identity.provider_id}`)}
          <div class="identity-row">
            <div class="identity-info">
              <Icon
                name={identity.provider === 'google' ? 'google' : 'discord'}
                size={18}
              />
              <strong>{providerLabel(identity.provider)}</strong>
              {#if identity.display_name}
                <span>{identity.display_name}</span>
              {/if}
            </div>
            <Button
              variant="danger"
              size="sm"
              ariaLabel="Disconnect"
              disabled={identities.length <= 1}
              loading={busy[`disconnect:${identity.provider}`]}
              onclick={() => disconnectIdentity(identity)}
            >
              <Icon
                name="close"
                size={14}
              />
            </Button>
          </div>
        {/each}
        <div class="connect-buttons">
          {#if !identities.some((item) => item.provider === 'google')}
            <Button
              icon="google"
              variant="secondary"
              loading={busy['connect:google']}
              onclick={() => connect('google')}
            >
              Connect Google
            </Button>
          {/if}{#if !identities.some((item) => item.provider === 'discord')}
            <Button
              icon="discord"
              variant="secondary"
              loading={busy['connect:discord']}
              onclick={() => connect('discord')}
            >
              Connect Discord
            </Button>
          {/if}
        </div>
      </div>
    {/if}
  </div>
</section>

<Dialog
  bind:open={moveDialogOpen}
  title="Move this login here?"
  icon="connect"
  maxWidth="480px"
>
  {#if loginMove}
    <p class="move-login-details">
      {#if loginMove.otherAccount === 'unused'}
        {providerLabel(loginMove.provider)} already has its own uma.moe account, which is what signing
        in with it once creates. That account has nothing saved, so it will be removed and
        {providerLabel(loginMove.provider)} will sign in to this account instead.
      {:else}
        {providerLabel(loginMove.provider)} is connected to another uma.moe account. Moving it here removes
        it from that account, which keeps its other login and everything saved to it.
      {/if}
    </p>
  {/if}
  {#snippet actions()}
    <Button
      variant="secondary"
      disabled={finishingConnect}
      onclick={() => (moveDialogOpen = false)}
    >
      Cancel
    </Button>
    <Button
      icon="connect"
      loading={finishingConnect}
      onclick={confirmMove}
    >
      Move login
    </Button>
  {/snippet}
</Dialog>
