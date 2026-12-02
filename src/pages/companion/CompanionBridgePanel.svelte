<script lang="ts">
  import { onDestroy } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import { copyText } from '@/lib/clipboard';
  import { authRepository } from '@/services/auth/auth-repository';
  import type { LinkedAccount } from '@/services/auth/auth-types';
  import { CompanionBridgeSession, DEFAULT_COMPANION_WS_ENDPOINT } from './companion-bridge.svelte';
  import { companionRepository, type HeartbeatResponse } from './companion-repository';
  import CompanionSessionsPanel from './CompanionSessionsPanel.svelte';

  interface Props {
    session: CompanionBridgeSession;
    accountId: string;
    isSignedIn: boolean;
    verifiedAccountIds?: string[];
    onTokenChanged?: (token: string | null) => void;
    onAccountVerified?: (accountId: string) => Promise<void> | void;
    initialEndpoint?: string;
    initialToken?: string;
    initialTtlMinutes?: number;
  }

  let {
    session,
    accountId,
    isSignedIn,
    verifiedAccountIds = [],
    onTokenChanged,
    onAccountVerified,
    initialEndpoint = DEFAULT_COMPANION_WS_ENDPOINT,
    initialToken = '',
    initialTtlMinutes = 15
  }: Props = $props();

  let linkAccountIdInput = $state('');
  let linkingAccount = $state<LinkedAccount | null>(null);
  let linkBusy = $state(false);
  let verifyBusy = $state(false);
  let linkFeedback = $state('');
  let linkError = $state('');
  let verifyCooldownSeconds = $state(0);
  let verifyCooldownTimer: ReturnType<typeof setInterval> | null = null;

  const detectedAccountCandidate = $derived(
    session.accountNotLinked?.accountId ?? session.detectedTrainerId ?? ''
  );

  const showInlineLinkCard = $derived(
    isSignedIn &&
      (!accountId ||
        Boolean(session.accountNotLinked) ||
        Boolean(
          session.detectedTrainerId && !verifiedAccountIds.includes(session.detectedTrainerId)
        ))
  );

  $effect(() => {
    if (!linkAccountIdInput && detectedAccountCandidate) {
      linkAccountIdInput = detectedAccountCandidate;
    }
  });

  onDestroy(() => {
    if (verifyCooldownTimer) {
      clearInterval(verifyCooldownTimer);
      verifyCooldownTimer = null;
    }
  });

  function startVerifyCooldown(seconds = 5): void {
    if (verifyCooldownTimer) {
      clearInterval(verifyCooldownTimer);
    }
    verifyCooldownSeconds = seconds;
    verifyCooldownTimer = setInterval(() => {
      if (verifyCooldownSeconds <= 1) {
        verifyCooldownSeconds = 0;
        if (verifyCooldownTimer) {
          clearInterval(verifyCooldownTimer);
          verifyCooldownTimer = null;
        }
      } else {
        verifyCooldownSeconds -= 1;
      }
    }, 1000);
  }

  async function handleLinkAccount(): Promise<void> {
    const trimmed = linkAccountIdInput.trim();
    if (!/^\d{9,12}$/.test(trimmed)) {
      linkError = 'Enter a valid Trainer ID (9-12 digits).';
      return;
    }
    linkBusy = true;
    linkError = '';
    linkFeedback = '';
    try {
      const linked = await authRepository.linkAccount(trimmed);
      linkingAccount = linked;
      if (linked.verification_status === 'verified') {
        linkFeedback = `Trainer ID ${linked.account_id} is already verified.`;
        await onAccountVerified?.(linked.account_id);
      } else {
        linkFeedback =
          'Put the verification token in your in-game profile comment, then click Verify.';
      }
    } catch (reason: unknown) {
      linkError = reason instanceof Error ? reason.message : 'Failed to start Trainer ID linking.';
    } finally {
      linkBusy = false;
    }
  }

  async function handleVerifyAccount(): Promise<void> {
    const targetId = (linkingAccount?.account_id ?? linkAccountIdInput).trim();
    if (!targetId) {
      linkError = 'Link a Trainer ID first before verifying.';
      return;
    }
    verifyBusy = true;
    linkError = '';
    linkFeedback = '';
    try {
      const result = await authRepository.verifyAccount(targetId);
      if ('account_id' in result) {
        linkingAccount = result;
        if (result.verification_status === 'verified') {
          linkFeedback = `Verified Trainer ID ${result.account_id}.`;
          await onAccountVerified?.(result.account_id);
          return;
        }
      } else if (result.status === 'verified') {
        linkFeedback = `Verified Trainer ID ${targetId}.`;
        await onAccountVerified?.(targetId);
        return;
      }
      linkError =
        'message' in result && result.message
          ? result.message
          : 'Verification comment not found yet. Wait a few seconds and try again.';
      startVerifyCooldown(5);
    } catch (reason: unknown) {
      linkError = reason instanceof Error ? reason.message : 'Verification request failed.';
      startVerifyCooldown(5);
    } finally {
      verifyBusy = false;
    }
  }

  async function handleCopyVerificationToken(token: string): Promise<void> {
    const copied = await copyText(token);
    if (copied) {
      linkFeedback = 'Verification token copied to clipboard.';
    }
  }

  let endpoint = $state(DEFAULT_COMPANION_WS_ENDPOINT);
  let token = $state('');
  let ttlMinutes = $state(15);
  let connecting = $state(false);
  let heartbeatBusy = $state(false);
  let heartbeatError = $state('');
  let heartbeatResult = $state<HeartbeatResponse | null>(null);

  $effect(() => {
    if (initialEndpoint) endpoint = initialEndpoint;
    if (initialToken) token = initialToken;
    if (initialTtlMinutes) ttlMinutes = initialTtlMinutes;
  });

  async function handleAutoPair(): Promise<void> {
    if (connecting) return;
    connecting = true;
    try {
      await session.autoPair(endpoint);
    } finally {
      connecting = false;
    }
  }

  async function handleManualConnect(): Promise<void> {
    if (connecting) return;
    connecting = true;
    try {
      await session.connect({ endpoint, token, ttlMinutes });
    } catch {
      /* session.lastError holds the validation or transport failure. */
    } finally {
      connecting = false;
    }
  }

  async function handleHeartbeat(): Promise<void> {
    if (!accountId || heartbeatBusy) return;
    heartbeatBusy = true;
    heartbeatError = '';
    heartbeatResult = null;
    try {
      heartbeatResult = await companionRepository.heartbeat(accountId);
    } catch (reason: unknown) {
      heartbeatError = reason instanceof Error ? reason.message : 'Heartbeat request failed.';
    } finally {
      heartbeatBusy = false;
    }
  }
</script>

<section
  class="companion-card"
  aria-labelledby="companion-checklist-heading"
>
  <h2 id="companion-checklist-heading">Setup checklist</h2>
  <ol class="companion-steps">
    <li class="companion-step">
      <strong>1. Trainer account</strong>
      <span>
        {#if !isSignedIn}
          Sign in on uma.moe to test authenticated backend and ingest calls.
        {:else if !accountId}
          Link and verify a trainer account in Account Settings first.
        {:else}
          Using verified trainer account {accountId}.
        {/if}
      </span>
    </li>
    <li class="companion-step">
      <strong>2. Local WebSocket bridge</strong>
      <span>
        {#if session.connectionState === 'connected'}
          Auto-paired and connected on {endpoint}.
        {:else}
          Auto-pairing with local client on {endpoint} (state: {session.connectionState}).
        {/if}
      </span>
    </li>
    <li class="companion-step">
      <strong>3. Ingest heartbeat</strong>
      <span>
        {#if heartbeatResult}
          Reachable (server time: {heartbeatResult.server_time}).
        {:else}
          Verify /ingest/companion/heartbeat with the active account.
        {/if}
      </span>
    </li>
  </ol>
</section>

<div class="companion-grid companion-grid--2col">
  <section
    class="companion-card"
    aria-labelledby="ws-bridge-heading"
  >
    <h2 id="ws-bridge-heading">Local WebSocket bridge</h2>
    <p class="companion-muted">
      Auto-pairs with http://127.0.0.1:42420/pair on entering /companion and disconnects cleanly
      when leaving this route.
    </p>

    {#if session.lastError}
      <Banner
        title="Bridge error"
        tone="danger"
        reportable={false}
      >
        {session.lastError}
      </Banner>
    {/if}

    <div class="companion-actions">
      <Button
        variant="primary"
        loading={connecting}
        onclick={() => void handleAutoPair()}
      >
        Auto-Pair Now
      </Button>
      <Button
        variant="secondary"
        onclick={() => session.disconnect()}
      >
        Disconnect
      </Button>
      <Button
        variant="ghost"
        disabled={session.connectionState !== 'connected'}
        onclick={() => session.requestSnapshot()}
      >
        Request Snapshot
      </Button>
      <Button
        variant="ghost"
        onclick={() => session.useCloudFallback()}
      >
        Cloud Fallback
      </Button>
    </div>

    <details class="companion-manual">
      <summary>Manual pairing override</summary>
      <div class="companion-manual-fields">
        <div class="companion-field">
          <label for="ws-endpoint">Loopback WebSocket endpoint</label>
          <input
            id="ws-endpoint"
            class="companion-input"
            type="text"
            bind:value={endpoint}
            placeholder="ws://127.0.0.1:42420/ws"
          />
        </div>

        <div class="companion-field">
          <label for="ws-token">Short-lived pairing token</label>
          <input
            id="ws-token"
            class="companion-input"
            type="text"
            bind:value={token}
            placeholder="Enter pairing code shown by desktop client"
          />
        </div>

        <div class="companion-field">
          <label for="ws-ttl">Pairing TTL (minutes)</label>
          <input
            id="ws-ttl"
            class="companion-input"
            type="number"
            min="1"
            max="1440"
            bind:value={ttlMinutes}
          />
        </div>

        <div class="companion-actions">
          <Button
            variant="secondary"
            loading={connecting}
            onclick={() => void handleManualConnect()}
          >
            Manual Connect
          </Button>
        </div>
      </div>
    </details>

    <p class="companion-muted">
      Last envelope timestamp: {session.lastEventAt ?? '-'}
    </p>

    <div class="companion-sync-box">
      <div class="companion-run-header">
        <strong>Live ingest auto-forwarder</strong>
        <Button
          variant={session.autoSyncEnabled ? 'secondary' : 'ghost'}
          size="sm"
          onclick={() => session.setAutoSyncEnabled(!session.autoSyncEnabled)}
        >
          {session.autoSyncEnabled ? 'Auto-Sync: On' : 'Auto-Sync: Off'}
        </Button>
      </div>
      <p class="companion-muted">
        Uploaded: {session.syncUploadedCount} | Queued: {session.syncPendingCount} | Failed:{' '}
        {session.syncFailedCount}
        {#if session.lastSyncAt}
          | Last upload: {session.lastSyncAt}
        {/if}
      </p>
      {#if session.activeRun}
        <p class="companion-muted">
          Active manual run ({session.activeRun.region.toUpperCase()}):{' '}
          {session.activeRun.runId} - turn {session.activeRun.lastTurn} (
          {session.activeRun.uploadedTurns.length} turn file(s))
        </p>
        <div class="companion-actions">
          <Button
            variant="ghost"
            size="sm"
            onclick={() => session.finalizeActiveRun()}
          >
            Finalize Active Run
          </Button>
        </div>
      {/if}
      {#if session.standbyOtherTab}
        <p class="companion-muted">
          Another uma.moe tab is currently the active companion uploader.
        </p>
      {/if}
      {#if session.lastSyncError}
        <Banner
          title="Auto-sync upload error"
          tone="warning"
          reportable={false}
        >
          {session.lastSyncError}
        </Banner>
      {/if}
    </div>

    <div class="companion-actions">
      <Button
        variant="secondary"
        loading={heartbeatBusy}
        disabled={!accountId}
        onclick={() => void handleHeartbeat()}
      >
        Test Ingest Heartbeat
      </Button>
    </div>

    {#if heartbeatError}
      <Banner
        title="Heartbeat failed"
        tone="danger"
        reportable={false}
      >
        {heartbeatError}
      </Banner>
    {/if}

    {#if heartbeatResult}
      <pre class="companion-pre">{JSON.stringify(heartbeatResult, null, 2)}</pre>
    {/if}
  </section>

  <CompanionSessionsPanel
    {isSignedIn}
    sessionUnauthorized={session.sessionUnauthorized}
    {onTokenChanged}
  />

  {#if showInlineLinkCard}
    <section
      class="companion-card"
      aria-labelledby="inline-link-trainer-heading"
    >
      <div class="companion-run-header">
        <div>
          <h2 id="inline-link-trainer-heading">Link &amp; Verify Trainer Account</h2>
          <p class="companion-muted">
            {#if session.accountNotLinked}
              Ingest rejected uploads for Trainer ID {session.accountNotLinked.accountId} until it is
              linked and verified on this account.
            {:else if detectedAccountCandidate}
              Detected Trainer ID {detectedAccountCandidate} from the live companion stream. Link and
              verify it to enable automatic uploads.
            {:else}
              Link and verify your Uma Musume Trainer ID to attribute live companion runs to your
              account.
            {/if}
          </p>
        </div>
      </div>

      <div class="companion-actions">
        <input
          type="text"
          inputmode="numeric"
          placeholder="Trainer ID (e.g. 123456789012)"
          aria-label="Trainer ID to link"
          bind:value={linkAccountIdInput}
        />
        <Button
          variant="primary"
          size="sm"
          disabled={linkBusy || verifyBusy}
          onclick={() => void handleLinkAccount()}
        >
          {linkBusy ? 'Linking...' : 'Link Trainer ID'}
        </Button>
        {#if linkingAccount && linkingAccount.verification_status !== 'verified'}
          <Button
            variant="secondary"
            size="sm"
            disabled={verifyBusy || verifyCooldownSeconds > 0}
            onclick={() => void handleVerifyAccount()}
          >
            {#if verifyBusy}
              Verifying...
            {:else if verifyCooldownSeconds > 0}
              Retry in {verifyCooldownSeconds}s
            {:else}
              Verify Comment
            {/if}
          </Button>
        {/if}
      </div>

      {#if linkingAccount?.verification_token && linkingAccount.verification_status !== 'verified'}
        <div class="companion-sync-box">
          <p class="companion-muted">
            Add this code to your in-game Trainer Profile comment, wait a few seconds, then click
            <strong>Verify Comment</strong>
            :
          </p>
          <div class="companion-actions">
            <code>{linkingAccount.verification_token}</code>
            <Button
              variant="ghost"
              size="sm"
              onclick={() =>
                void handleCopyVerificationToken(linkingAccount?.verification_token ?? '')}
            >
              Copy code
            </Button>
          </div>
        </div>
      {/if}

      {#if linkFeedback}
        <p class="companion-muted">{linkFeedback}</p>
      {/if}
      {#if linkError}
        <Banner
          title="Trainer verification"
          tone="warning"
          reportable={false}
        >
          {linkError}
        </Banner>
      {/if}
    </section>
  {/if}

  <section
    class="companion-card"
    aria-labelledby="ws-stream-heading"
  >
    <div class="companion-run-header">
      <h2 id="ws-stream-heading">Live ClientEnvelope stream ({session.envelopes.length})</h2>
      <Button
        variant="ghost"
        size="sm"
        disabled={!session.envelopes.length}
        onclick={() => session.clearLog()}
      >
        Clear log
      </Button>
    </div>

    {#if !session.envelopes.length}
      <p class="companion-muted">
        No envelopes received yet. Waiting for local companion handshake or snapshot events.
      </p>
    {:else}
      <div class="companion-log">
        {#each session.envelopes as envelope (`${envelope.messageId}-${envelope.sequence}`)}
          <div class="companion-log-item">
            <div class="companion-log-meta">
              <span>{envelope.type} ({envelope.mode})</span>
              <span>
                seq {envelope.sequence} - {envelope.byteSize >= 1024
                  ? `${(envelope.byteSize / 1024).toFixed(1)} KB`
                  : `${envelope.byteSize} B`} - {envelope.timestamp}
              </span>
            </div>
            <pre class="companion-pre">{envelope.preview}</pre>
          </div>
        {/each}
      </div>
    {/if}
  </section>
</div>

<style>
  .companion-grid {
    display: grid;
    gap: var(--space-4);
    align-items: start;
  }

  @media (min-width: 960px) {
    .companion-grid--2col {
      grid-template-columns: minmax(320px, 440px) minmax(0, 1fr);
    }
  }

  .companion-card {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface-2);
  }

  .companion-card h2 {
    margin: 0;
    font-size: var(--font-md);
  }

  .companion-muted {
    margin: 0;
    color: var(--color-text-muted);
    font-size: var(--font-sm);
  }

  .companion-steps {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  @media (min-width: 720px) {
    .companion-steps {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  .companion-step {
    padding: var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--factor-field-bg);
  }

  .companion-step strong {
    display: block;
    font-size: var(--font-sm);
  }

  .companion-step span {
    display: block;
    margin-top: 4px;
    color: var(--color-text-muted);
    font-size: var(--font-xs);
  }

  .companion-manual {
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--factor-field-bg);
  }

  .companion-manual summary {
    cursor: pointer;
    font-size: var(--font-xs);
    font-weight: 600;
    color: var(--color-text-muted);
  }

  .companion-manual-fields {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin-top: var(--space-3);
  }

  .companion-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .companion-field label {
    font-size: var(--font-xs);
    font-weight: 600;
    color: var(--color-text);
  }

  .companion-input {
    width: 100%;
    box-sizing: border-box;
    padding: 8px 10px;
    border: 1px solid var(--factor-field-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-2);
    color: var(--factor-field-text);
    font-family: inherit;
    font-size: var(--font-sm);
  }

  .companion-input:focus-visible {
    border-color: var(--factor-field-focus-border);
    outline: none;
  }

  .companion-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }

  .companion-run-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .companion-log {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    max-height: 360px;
    overflow-y: auto;
  }

  .companion-log-item {
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--factor-field-bg);
  }

  .companion-log-meta {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-2);
    font-size: var(--font-xs);
    font-weight: 600;
  }

  .companion-pre {
    margin: var(--space-2) 0 0;
    padding: var(--space-2);
    border-radius: var(--radius-sm);
    background: var(--color-surface-2);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: var(--font-xs);
    overflow-x: auto;
    white-space: pre-wrap;
    word-break: break-word;
  }

  .companion-sync-box {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--factor-field-bg);
  }
</style>
