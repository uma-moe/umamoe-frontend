<script lang="ts">
  import { hideRecords, recheckRecordsAccess } from '@/services/auth/records-access';
  import { onMount } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import { copyText } from '@/lib/clipboard';
  import { companionRepository, type CompanionSessionSummary } from './companion-repository';
  import {
    clearStoredCompanionSession,
    defaultBrowserDeviceName,
    ensureCompanionSession,
    readStoredCompanionSession,
    type StoredCompanionSession
  } from './companion-sessions';

  interface Props {
    isSignedIn: boolean;
    sessionUnauthorized?: boolean;
    showOpenCompanionLink?: boolean;
    onTokenChanged?: (token: string | null) => void;
  }

  let {
    isSignedIn,
    sessionUnauthorized = false,
    showOpenCompanionLink = false,
    onTokenChanged
  }: Props = $props();

  const initialStoredSession = readStoredCompanionSession();

  let sessions = $state<CompanionSessionSummary[]>([]);
  let storedSession = $state<StoredCompanionSession | null>(initialStoredSession);
  let loading = $state(false);
  let loadError = $state('');
  let actionError = $state('');
  let busy = $state<Record<string, boolean>>({});
  let browserDeviceName = $state(initialStoredSession?.deviceName ?? defaultBrowserDeviceName());
  let externalDeviceName = $state('');
  let newlyMintedToken = $state<string | null>(null);
  let newlyMintedDevice = $state('');
  let copiedValue = $state('');

  function formatDateTime(value: string | null): string {
    if (!value) return 'Never used';
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(value));
  }

  async function copyValue(value: string): Promise<void> {
    if (!(await copyText(value))) {
      actionError = 'Could not copy token. Select and copy it manually.';
      return;
    }
    actionError = '';
    copiedValue = value;
    window.setTimeout(() => {
      if (copiedValue === value) copiedValue = '';
    }, 2000);
  }

  export async function refreshSessions(): Promise<void> {
    if (!isSignedIn) {
      sessions = [];
      onTokenChanged?.(null);
      return;
    }
    loading = true;
    loadError = '';
    try {
      const list = await companionRepository.listSessions(false);
      sessions = list;
      const local = readStoredCompanionSession();
      if (local && list.some((s) => s.session_id === local.sessionId && s.revoked_at === null)) {
        storedSession = local;
        onTokenChanged?.(local.token);
      } else {
        if (local) clearStoredCompanionSession();
        storedSession = null;
        onTokenChanged?.(null);
      }
    } catch (reason: unknown) {
      loadError =
        reason instanceof Error ? reason.message : 'Could not load companion device sessions.';
    } finally {
      loading = false;
    }
  }

  async function handleConnectBrowser(): Promise<void> {
    if (busy['connect'] || !isSignedIn) return;
    busy['connect'] = true;
    actionError = '';
    try {
      const result = await ensureCompanionSession({
        deviceName: browserDeviceName,
        forceRotate: sessionUnauthorized
      });
      storedSession = result.session;
      sessions = result.sessions;
      if (result.minted) {
        newlyMintedToken = result.session.token;
        newlyMintedDevice = result.session.deviceName;
      }
      onTokenChanged?.(result.session.token);
    } catch (reason: unknown) {
      actionError = reason instanceof Error ? reason.message : 'Could not mint companion session.';
    } finally {
      delete busy['connect'];
    }
  }

  async function handleMintExternalDevice(): Promise<void> {
    const cleanName = externalDeviceName.trim();
    if (!cleanName || busy['mint-external'] || !isSignedIn) return;
    busy['mint-external'] = true;
    actionError = '';
    try {
      const created = await companionRepository.createSession(cleanName);
      newlyMintedToken = created.token;
      newlyMintedDevice = created.device_name;
      externalDeviceName = '';
      await refreshSessions();
    } catch (reason: unknown) {
      actionError =
        reason instanceof Error ? reason.message : 'Could not create companion device token.';
    } finally {
      delete busy['mint-external'];
    }
  }

  async function handleRevoke(sessionId: string): Promise<void> {
    if (busy[`revoke:${sessionId}`]) return;
    busy[`revoke:${sessionId}`] = true;
    actionError = '';
    try {
      await companionRepository.revokeSession(sessionId);
      if (storedSession?.sessionId === sessionId) {
        clearStoredCompanionSession();
        storedSession = null;
        onTokenChanged?.(null);
      }
      await Promise.all([refreshSessions(), recheckRecordsAccess()]);
    } catch (reason: unknown) {
      actionError =
        reason instanceof Error ? reason.message : 'Could not revoke companion session.';
    } finally {
      delete busy[`revoke:${sessionId}`];
    }
  }

  async function handleRevokeAll(): Promise<void> {
    if (busy['revoke-all']) return;
    busy['revoke-all'] = true;
    actionError = '';
    try {
      await companionRepository.revokeAllSessions();
      hideRecords();
      clearStoredCompanionSession();
      storedSession = null;
      newlyMintedToken = null;
      onTokenChanged?.(null);
      await refreshSessions();
    } catch (reason: unknown) {
      actionError =
        reason instanceof Error ? reason.message : 'Could not revoke companion sessions.';
    } finally {
      delete busy['revoke-all'];
    }
  }

  onMount(() => {
    void refreshSessions();
  });

  $effect(() => {
    if (!isSignedIn) {
      sessions = [];
      onTokenChanged?.(null);
    }
  });
</script>

<section
  class="cmp-sessions-card"
  aria-labelledby="cmp-sessions-heading"
>
  <header class="cmp-sessions-header">
    <div>
      <h2 id="cmp-sessions-heading">Companion Sessions</h2>
      <p class="cmp-sessions-muted">
        Upload tokens scoped to companion ingest and read-only sync preferences. Existing tokens are
        reused automatically unless revoked.
      </p>
    </div>
    <div class="cmp-sessions-actions">
      {#if showOpenCompanionLink}
        <Button
          variant="secondary"
          size="sm"
          icon="gamepad"
          href="/companion"
        >
          Open Companion
        </Button>
      {/if}
      {#if isSignedIn && sessions.length > 0}
        <Button
          variant="danger"
          size="sm"
          loading={busy['revoke-all']}
          onclick={() => void handleRevokeAll()}
        >
          Revoke All
        </Button>
      {/if}
    </div>
  </header>

  {#if !isSignedIn}
    <p class="cmp-sessions-muted">
      Sign in with your uma.moe account to connect this device or manage active companion tokens.
    </p>
  {:else if loading}
    <Spinner
      centered
      minHeight="96px"
      label="Loading companion sessions"
    />
  {:else}
    {#if loadError}
      <Banner
        title="Could not load companion sessions"
        tone="warning"
        reportable={false}
      >
        {loadError}
      </Banner>
    {/if}

    {#if sessionUnauthorized}
      <Banner
        title="Stored companion token expired or revoked"
        tone="warning"
        reportable={false}
      >
        This device token returned 401 Unauthorized. Click Reconnect Companion to mint a replacement
        for this device.
      </Banner>
    {/if}

    {#if actionError}
      <Banner
        title="Companion session error"
        tone="danger"
        reportable={false}
      >
        {actionError}
      </Banner>
    {/if}

    <div class="cmp-local-box">
      {#if storedSession && !sessionUnauthorized}
        <div class="cmp-local-row">
          <div>
            <strong>This device connected</strong>
            <span class="cmp-sessions-muted">
              Reusing <code>{storedSession.tokenPrefix}...</code>
              ({storedSession.deviceName})
            </span>
          </div>
          <div class="cmp-sessions-actions">
            <Button
              variant="secondary"
              size="sm"
              icon={copiedValue === storedSession.token ? 'check' : 'copy'}
              onclick={() => void copyValue(storedSession?.token ?? '')}
            >
              {copiedValue === storedSession.token ? 'Copied' : 'Copy Token'}
            </Button>
          </div>
        </div>
      {:else}
        <form
          class="cmp-connect-form"
          onsubmit={(event) => {
            event.preventDefault();
            void handleConnectBrowser();
          }}
        >
          <div class="cmp-field-grow">
            <TextField
              id="cmp-browser-device"
              label="Device name"
              hideLabel
              maxlength={128}
              bind:value={browserDeviceName}
              placeholder="Browser Companion"
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            loading={busy['connect']}
          >
            {sessionUnauthorized ? 'Reconnect Companion' : 'Connect Companion'}
          </Button>
        </form>
      {/if}
    </div>

    {#if newlyMintedToken}
      <div class="cmp-new-token">
        <strong>Token ready for {newlyMintedDevice} (shown once)</strong>
        <div class="cmp-token-row">
          <code>{newlyMintedToken}</code>
          <Button
            variant="secondary"
            size="sm"
            icon={copiedValue === newlyMintedToken ? 'check' : 'copy'}
            onclick={() => void copyValue(newlyMintedToken ?? '')}
          >
            {copiedValue === newlyMintedToken ? 'Copied' : 'Copy'}
          </Button>
        </div>
      </div>
    {/if}

    {#if sessions.length > 0}
      <div class="cmp-sessions-list">
        {#each sessions as item (item.session_id)}
          <div class="cmp-session-row">
            <div class="cmp-session-info">
              <div class="cmp-session-title">
                <strong>{item.device_name}</strong>
                <code>{item.token_prefix}...</code>
                {#if storedSession?.sessionId === item.session_id}
                  <Badge tone="accent">This device</Badge>
                {/if}
              </div>
              <small class="cmp-sessions-muted">
                Last active: {formatDateTime(item.last_used_at)}, Created{' '}
                {formatDateTime(item.created_at)}
              </small>
            </div>
            <Button
              variant="danger"
              size="sm"
              loading={busy[`revoke:${item.session_id}`]}
              onclick={() => void handleRevoke(item.session_id)}
            >
              Revoke
            </Button>
          </div>
        {/each}
      </div>
    {:else}
      <p class="cmp-sessions-muted">No active companion sessions yet.</p>
    {/if}

    <Disclosure
      id="cmp-other-device-panel"
      title="Mint token for another device"
      description="Desktop PC or laptop"
      compact
    >
      <form
        class="cmp-connect-form"
        onsubmit={(event) => {
          event.preventDefault();
          void handleMintExternalDevice();
        }}
      >
        <div class="cmp-field-grow">
          <TextField
            id="cmp-external-device"
            label="Other device name"
            hideLabel
            maxlength={128}
            bind:value={externalDeviceName}
            placeholder="Gaming PC"
          />
        </div>
        <Button
          type="submit"
          variant="secondary"
          size="sm"
          loading={busy['mint-external']}
          disabled={!externalDeviceName.trim()}
        >
          Mint Device Token
        </Button>
      </form>
    </Disclosure>
  {/if}
</section>

<style>
  .cmp-sessions-card {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--card-surface-border);
    border-radius: var(--radius-lg);
    background: var(--card-surface-bg);
  }

  .cmp-sessions-header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: var(--space-2);
  }

  .cmp-sessions-header h2 {
    margin: 0;
    font-size: var(--font-md);
  }

  .cmp-sessions-muted {
    margin: 2px 0 0;
    color: var(--color-text-muted);
    font-size: var(--font-sm);
  }

  .cmp-local-box {
    padding: var(--space-3);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .cmp-local-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2);
  }

  .cmp-local-row strong {
    display: block;
    font-size: var(--font-sm);
  }

  .cmp-connect-form {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }

  .cmp-field-grow {
    flex: 1 1 200px;
    min-width: 0;
  }

  .cmp-new-token {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    font-size: var(--font-sm);
  }

  .cmp-token-row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
    justify-content: space-between;
  }

  .cmp-token-row code {
    word-break: break-all;
    font-size: var(--font-xs);
  }

  .cmp-sessions-list {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .cmp-session-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .cmp-session-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .cmp-session-title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--font-sm);
  }

  .cmp-sessions-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
</style>
