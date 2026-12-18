import { derived, writable } from 'svelte/store';
import { authRepository } from './auth-repository';
import { clearAuthToken, getAuthToken, setAuthToken } from './auth-token';
import type { AuthUser } from './auth-types';
import { setAccountWorkspaces } from '@/lib/workspaces/workspace-state';
import { HttpError } from '@/services/http/http-client';
import { umapyonBridge } from '@/services/umapyon/umapyon-webview';
import { beginUmapyonLogin } from './umapyon-login';

export const authUser = writable<AuthUser | null>(null);
export const authReady = writable(false);
export const recordsAccess = derived(
  [authReady, authUser],
  ([ready, user]) => ready && user?.records_access === true
);

export async function initializeAuth(): Promise<void> {
  if (!getAuthToken()) {
    authReady.set(true);
    return;
  }

  try {
    const userRequest = authRepository.me();
    const accountsRequest = authRepository.linkedAccounts().catch(() => []);
    authUser.set(await userRequest);
    const accounts = await accountsRequest;
    setAccountWorkspaces(
      accounts
        .filter((account) => account.verification_status === 'verified')
        .map((account) => ({
          accountId: account.account_id,
          label: account.trainer_name || account.account_id
        }))
    );
  } catch (error) {
    if (error instanceof HttpError && [401, 403, 404].includes(error.status)) clearAuthToken();
    authUser.set(null);
    setAccountWorkspaces([]);
  } finally {
    authReady.set(true);
  }
}

const SAFE_RETURN_PATHS = new Set([
  '/training',
  '/rankings/runs',
  '/rankings/achievements',
  '/veterans',
  '/companion',
  '/companion/career',
  '/companion/planner',
  '/companion/runs',
  '/companion/sync',
  '/companion/setup',
  '/companion/settings'
]);

export function safeAuthReturnTo(raw: string | null): string | null {
  if (!raw) return null;
  if (
    /^\/profile\/\d+\/(?:cm|loh|events|achievements|titles|missions|collection|supports|scouts|runs|replays|run\/[\w.-]+)$/.test(
      raw
    )
  )
    return raw;
  if (/^\/training\/runs\/[\w-]+$/.test(raw)) return raw;

  return SAFE_RETURN_PATHS.has(raw) ? raw : null;
}

function rememberAuthReturnTo(): void {
  try {
    const returnTo = safeAuthReturnTo(new URLSearchParams(window.location.search).get('returnTo'));
    if (returnTo) sessionStorage.setItem('auth_return_to', returnTo);
    else sessionStorage.removeItem('auth_return_to');
  } catch {
    // Storage can be blocked. Sign-in then returns to the home page.
  }
}

// Reads and clears the page saved by beginLogin.
export function takeAuthReturnTo(): string {
  try {
    const returnTo = safeAuthReturnTo(sessionStorage.getItem('auth_return_to'));
    sessionStorage.removeItem('auth_return_to');
    return returnTo ?? '/';
  } catch {
    return '/';
  }
}

export async function beginLogin(provider: 'google' | 'discord'): Promise<void> {
  const bridge = umapyonBridge();
  if (bridge) {
    rememberAuthReturnTo();
    await beginUmapyonLogin(provider, bridge);
    return;
  }

  const response = await authRepository.login(provider);
  rememberAuthReturnTo();
  window.location.assign(response.url);
}

export async function completeLogin(token: string): Promise<AuthUser> {
  authReady.set(false);
  setAuthToken(token);
  try {
    const userRequest = authRepository.me();
    const accountsRequest = authRepository.linkedAccounts().catch(() => []);
    const user = await userRequest;
    authUser.set(user);
    const accounts = await accountsRequest;
    setAccountWorkspaces(
      accounts
        .filter((account) => account.verification_status === 'verified')
        .map((account) => ({
          accountId: account.account_id,
          label: account.trainer_name || account.account_id
        }))
    );

    return user;
  } catch (error) {
    if (error instanceof HttpError && [401, 403, 404].includes(error.status)) clearAuthToken();
    throw error;
  } finally {
    authReady.set(true);
  }
}

export function logout(): void {
  clearAuthToken();
  window.location.assign('/');
}
