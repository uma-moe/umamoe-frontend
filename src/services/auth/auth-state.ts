import { writable } from 'svelte/store';
import { authRepository } from './auth-repository';
import { clearAuthToken, getAuthToken, setAuthToken } from './auth-token';
import type { AuthUser } from './auth-types';
import { setAccountWorkspaces } from '@/lib/workspaces/workspace-state';
import { HttpError } from '@/services/http/http-client';

export const authUser = writable<AuthUser | null>(null);
export const authReady = writable(false);

/**
 * Local development stand-in for the OAuth login. The backend mints a session for a seeded user
 * when DEBUG_MODE is on, and answers 404 otherwise, so a dev server pointed at production simply
 * falls through to the normal sign-in.
 */
async function devSessionToken(): Promise<string | undefined> {
  if (!import.meta.env.DEV) return undefined;
  try {
    const response = await fetch('/api/auth/dev-session', {
      headers: { Accept: 'application/json' }
    });
    if (!response.ok) return undefined;
    const body: unknown = await response.json();
    const token = body !== null && typeof body === 'object' && 'token' in body ? body.token : null;
    return typeof token === 'string' && token ? token : undefined;
  } catch {
    return undefined;
  }
}

export async function initializeAuth(): Promise<void> {
  if (!getAuthToken()) {
    const devToken = await devSessionToken();
    if (!devToken) {
      authReady.set(true);
      return;
    }
    setAuthToken(devToken);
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

export async function beginLogin(provider: 'google' | 'discord'): Promise<void> {
  const response = await authRepository.login(provider);
  try {
    const returnTo = new URLSearchParams(window.location.search).get('returnTo');
    if (returnTo === '/veterans' || returnTo === '/companion')
      sessionStorage.setItem('auth_return_to', returnTo);
    else sessionStorage.removeItem('auth_return_to');
  } catch {
    /* Sign-in still works when session storage is unavailable. */
  }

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
  // The fresh page resets stores; clearing them here races protected-route redirects with this navigation.
  window.location.assign('/');
}
