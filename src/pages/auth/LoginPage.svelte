<script lang="ts">
  import { trainerDisplayName } from '@/lib/profile/trainer-name';
  import { onDestroy, onMount } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Icon from '@/components/Icon.svelte';
  import PageFrame from '@/layouts/PageFrame.svelte';
  import { router } from '@/routes/router';
  import { authRepository } from '@/services/auth/auth-repository';
  import { beginLogin, completeLogin, safeAuthReturnTo } from '@/services/auth/auth-login';
  import type { DevLoginAccount } from '@/services/auth/auth-types';
  import { umapyonLoginStatus } from '@/services/auth/umapyon-login';
  import { isUmapyonWebview } from '@/services/umapyon/umapyon-webview';

  let loading = $state<'google' | 'discord' | 'dev' | ''>('');
  let error = $state('');
  let devLoginAvailable = $state(false);
  let devQuery = $state('');
  let devAccounts = $state.raw<DevLoginAccount[]>([]);
  let devSearching = $state(false);

  async function login(provider: 'google' | 'discord'): Promise<void> {
    loading = provider;
    error = '';
    try {
      await beginLogin(provider);
      // The webview stays on this page while the system browser signs in.
      if (isUmapyonWebview()) loading = '';
    } catch (reason) {
      error =
        reason instanceof Error ? reason.message : 'The sign-in service could not be reached.';
      loading = '';
    }
  }

  async function loadDevAccounts(query = ''): Promise<void> {
    if (!import.meta.env.DEV) return;
    devSearching = true;
    try {
      devAccounts = await authRepository.devLoginAccounts(query);
      devLoginAvailable = true;
    } catch {
      if (!devLoginAvailable) devAccounts = [];
    } finally {
      devSearching = false;
    }
  }

  async function signInLocal(payload: { account_id?: string; user_id?: string }): Promise<void> {
    if (!import.meta.env.DEV || loading) return;
    loading = 'dev';
    error = '';
    try {
      const response = await authRepository.devLogin(payload);
      await completeLogin(response.token);
      const destination =
        safeAuthReturnTo(new URLSearchParams(window.location.search).get('returnTo')) ??
        '/companion/setup';
      await router.navigate(destination as '/', { replace: true });
    } catch (reason) {
      error = reason instanceof Error ? reason.message : 'Local sign-in failed.';
      loading = '';
    }
  }

  function submitDevQuery(event: SubmitEvent): void {
    event.preventDefault();
    const trimmed = devQuery.trim();
    if (/^\d{6,}$/.test(trimmed)) {
      void signInLocal({ account_id: trimmed });
      return;
    }
    void loadDevAccounts(trimmed);
  }

  // A sign-in left behind must not greet the next visit to this page.
  onDestroy(() => umapyonLoginStatus.set({ kind: 'idle' }));

  onMount(() => {
    if (!import.meta.env.DEV) return;
    void loadDevAccounts();
  });

  $effect(() => {
    if (!import.meta.env.DEV || !devLoginAvailable) return;
    const query = devQuery;
    const timer = setTimeout(() => {
      void loadDevAccounts(query);
    }, 180);
    return () => clearTimeout(timer);
  });
</script>

<svelte:head>
  <title>Sign in - uma.moe</title>
  <meta
    name="robots"
    content="noindex"
  />
</svelte:head>

<PageFrame
  routeId="login"
  pageTitle="Sign in"
  width="normal"
  adsEnabled={false}
>
  <div class="login-page">
    <div class="login-card">
      <h2>Sign in to uma.moe</h2>
      <p class="subtitle">Connect with your preferred account</p>

      {#if error}
        <p
          class="error"
          role="alert"
        >
          {error}
        </p>
      {:else if $umapyonLoginStatus.kind === 'failed'}
        <p
          class="error"
          role="alert"
        >
          {$umapyonLoginStatus.message}
        </p>
      {:else if $umapyonLoginStatus.kind === 'waiting'}
        <p
          class="browser-status"
          role="status"
        >
          Finish signing in in your browser.
        </p>
      {:else if $umapyonLoginStatus.kind === 'finishing'}
        <p
          class="browser-status"
          role="status"
        >
          Signing you in...
        </p>
      {/if}

      <div class="provider-buttons">
        <button
          class="provider-btn google"
          type="button"
          disabled={!!loading || $umapyonLoginStatus.kind === 'finishing'}
          onclick={() => login('google')}
        >
          {#if loading === 'google'}
            <Spinner size={20} />
          {:else}
            <span class="provider-icon">
              <Icon
                name="google"
                size={20}
              />
            </span>
          {/if}
          <span>Sign in with Google</span>
        </button>

        <button
          class="provider-btn discord"
          type="button"
          disabled={!!loading || $umapyonLoginStatus.kind === 'finishing'}
          onclick={() => login('discord')}
        >
          {#if loading === 'discord'}
            <Spinner size={20} />
          {:else}
            <span class="provider-icon">
              <Icon
                name="discord"
                size={20}
              />
            </span>
          {/if}
          <span>Sign in with Discord</span>
        </button>
      </div>

      {#if import.meta.env.DEV && devLoginAvailable}
        <div class="dev-login">
          <div class="dev-login__divider">
            <span>Local dev account</span>
          </div>
          <form
            class="dev-login__form"
            onsubmit={submitDevQuery}
          >
            <div class="dev-login__input">
              <TextField
                id="dev-login-query"
                label="Trainer ID or name"
                hideLabel
                type="search"
                prefixIcon="search"
                placeholder="Trainer ID or name"
                bind:value={devQuery}
              />
            </div>
            {#if /^\d{6,}$/.test(devQuery.trim())}
              <Button
                variant="primary"
                size="sm"
                type="submit"
                disabled={!!loading}
              >
                Sign in
              </Button>
            {/if}
          </form>
          {#if devAccounts.length > 0}
            <ul class="dev-login__list">
              {#each devAccounts as account (`${account.user_id}:${account.account_id}`)}
                <li>
                  <button
                    class="dev-login__row"
                    type="button"
                    disabled={!!loading}
                    onclick={() => void signInLocal({ user_id: account.user_id })}
                  >
                    <span class="dev-login__name">
                      {trainerDisplayName(
                        account.trainer_name || account.display_name,
                        account.account_id
                      )}
                    </span>
                  </button>
                </li>
              {/each}
            </ul>
          {:else if !devSearching}
            <p class="dev-login__empty">No matching verified accounts in local database.</p>
          {/if}
        </div>
      {/if}

      {#if isUmapyonWebview()}
        <div class="back">
          <Button
            variant="ghost"
            size="sm"
            href="/companion"
          >
            Back to Companion
          </Button>
        </div>
      {/if}
    </div>
  </div>
</PageFrame>

<style>
  .login-page {
    min-height: calc(100dvh - var(--utility-height, 60px) - 92px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px 5px;
  }

  .login-card {
    width: min(100%, 420px);
    padding: 2rem;
    border: 1px solid var(--border-primary);
    border-radius: 12px;
    background: var(--bg-secondary, var(--surface-1));
    box-shadow: var(--shadow-md);
    text-align: center;
  }

  h2 {
    margin: 0 0 0.5rem;
    color: var(--text-primary);
    font-size: 1.5rem;
  }
  .subtitle {
    margin: 0 0 1.5rem;
    color: var(--text-secondary);
    font-size: 0.875rem;
  }
  .error {
    margin: -0.75rem 0 1rem;
    color: var(--accent-error);
    font-size: 0.75rem;
  }
  .browser-status {
    margin: -0.75rem 0 1rem;
    color: var(--text-secondary);
    font-size: 0.875rem;
  }
  .provider-buttons {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .provider-btn {
    min-height: 44px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.75rem;
    padding: 0.75rem 1.5rem;
    border: 0;
    border-radius: 8px;
    cursor: pointer;
    font-family: inherit;
    font-size: 0.9rem;
    font-weight: 500;
    transition:
      background-color 0.2s ease,
      box-shadow 0.2s ease,
      opacity 0.2s ease;
  }
  .provider-btn:disabled {
    opacity: 0.6;
    cursor: wait;
  }
  .provider-btn.google {
    background: #fff;
    color: #333;
  }
  .provider-btn.google:hover:not(:disabled) {
    background: #f1f1f1;
    box-shadow: 0 2px 8px rgb(0 0 0 / 0.2);
  }
  .provider-btn.discord {
    background: #5865f2;
    color: #fff;
  }
  .provider-btn.discord:hover:not(:disabled) {
    background: #4752c4;
    box-shadow: 0 2px 8px rgb(88 101 242 / 0.4);
  }
  .provider-icon {
    flex: 0 0 auto;
  }
  .back {
    margin-top: 1rem;
  }
  .dev-login {
    margin-top: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
    text-align: left;
  }
  .dev-login__divider {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    color: var(--text-muted);
    font-size: 0.75rem;
  }
  .dev-login__divider::before,
  .dev-login__divider::after {
    content: '';
    flex: 1;
    height: 1px;
    background: var(--border-subtle);
  }
  .dev-login__form {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .dev-login__input {
    flex: 1 1 auto;
    min-width: 0;
  }
  .dev-login__list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
    max-height: 14rem;
    overflow-y: auto;
  }
  .dev-login__row {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.5rem 0.625rem;
    border: 1px solid var(--border-subtle);
    border-radius: 6px;
    background: var(--surface-2);
    color: var(--text-primary);
    font: inherit;
    font-size: 0.8125rem;
    cursor: pointer;
    text-align: left;
  }
  .dev-login__row:hover:not(:disabled) {
    border-color: var(--border-primary);
    background: var(--surface-3, var(--bg-tertiary));
  }
  .dev-login__row:disabled {
    opacity: 0.6;
    cursor: wait;
  }
  .dev-login__name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 500;
  }
  .dev-login__empty {
    margin: 0;
    color: var(--text-muted);
    font-size: 0.75rem;
    text-align: center;
  }
  @media (max-width: 480px) {
    .login-card {
      padding: 1.5rem 1rem;
    }
  }
</style>
