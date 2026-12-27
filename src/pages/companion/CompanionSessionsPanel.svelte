<script lang="ts">
  import { hideRecords, recheckRecordsAccess } from '@/services/auth/records-access';
  import { onMount } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import { companionRepository, type CompanionSessionSummary } from './companion-repository';
  import {
    clearStoredCompanionSession,
    readStoredCompanionSession,
    type StoredCompanionSession
  } from './companion-sessions';

  interface Props {
    isSignedIn: boolean;
    showOpenCompanionLink?: boolean;
    onTokenChanged?: (token: string | null) => void;
  }

  let { isSignedIn, showOpenCompanionLink = false, onTokenChanged }: Props = $props();

  const initialStoredSession = readStoredCompanionSession();

  let sessions = $state<CompanionSessionSummary[]>([]);
  let storedSession = $state<StoredCompanionSession | null>(initialStoredSession);
  let loading = $state(false);
  let loadError = $state('');
  let actionError = $state('');
  let busy = $state<Record<string, boolean>>({});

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
      loadError = reason instanceof Error ? reason.message : 'Could not load your connected PCs.';
    } finally {
      loading = false;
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
      actionError = reason instanceof Error ? reason.message : 'Could not remove this PC.';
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
      onTokenChanged?.(null);
      await refreshSessions();
    } catch (reason: unknown) {
      actionError = reason instanceof Error ? reason.message : 'Could not remove your PCs.';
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
      <h2 id="cmp-sessions-heading">Connected PCs</h2>
      <p class="cmp-sessions-muted">
        Every Umapyon that is connected to your account signs its uploads with its own key. Remove a
        PC to stop its uploads.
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
          Remove all
        </Button>
      {/if}
    </div>
  </header>

  {#if !isSignedIn}
    <p class="cmp-sessions-muted">
      Sign in with your uma.moe account to see the PCs that upload for you.
    </p>
  {:else if loading}
    <Spinner
      centered
      minHeight="96px"
      label="Loading connected PCs"
    />
  {:else}
    {#if loadError}
      <Banner
        title="Could not load your PCs"
        tone="warning"
        reportable={false}
      >
        {loadError}
      </Banner>
    {/if}

    {#if actionError}
      <Banner
        title="Could not remove the PC"
        tone="danger"
        reportable={false}
      >
        {actionError}
      </Banner>
    {/if}

    {#if sessions.length > 0}
      <div class="cmp-sessions-list">
        {#each sessions as item (item.session_id)}
          <div class="cmp-session-row">
            <div class="cmp-session-info">
              <div class="cmp-session-title">
                <strong>{item.device_name}</strong>
                <code>{item.token_prefix}</code>
                {#if storedSession?.sessionId === item.session_id}
                  <Badge tone="accent">Token of this browser</Badge>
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
              Remove
            </Button>
          </div>
        {/each}
      </div>
    {:else}
      <p class="cmp-sessions-muted">
        No PC is connected yet. Open the Companion page on the PC where Umapyon runs.
      </p>
    {/if}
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
