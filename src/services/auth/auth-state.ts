import { authReady, authUser } from './auth-session';
export { authReady, authUser, recordsAccess } from './auth-session';
import { authRepository } from './auth-repository';
import { clearAuthToken, getAuthToken, setAuthToken } from './auth-token';
import type { AuthUser } from './auth-types';
import { setAccountWorkspaces } from '@/lib/workspaces/workspace-state';
import { HttpError } from '@/services/http/http-client';

let accessRevision = 0;

export function hideRecords(): void {
  accessRevision += 1;
  authUser.update((user) => (user?.records_access ? { ...user, records_access: false } : user));
}

export async function recheckRecordsAccess(): Promise<void> {
  const token = getAuthToken();
  hideRecords();
  const revision = accessRevision;
  if (!token) return;

  try {
    const current = await authRepository.me();
    if (revision !== accessRevision || getAuthToken() !== token) return;

    authUser.update((user) => (user?.id === current.id ? current : user));
  } catch {
    // Stay locked until the next successful sign-in or refresh.
    if (revision === accessRevision) hideRecords();
  }
}

export async function initializeAuth(): Promise<void> {
  if (!getAuthToken()) {
    authUser.set(null);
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
  '/logs',
  '/logs/cm',
  '/logs/loh',
  '/logs/cm/current',
  '/logs/loh/current',
  '/training',
  '/rankings/runs',
  '/rankings/achievements',
  '/veterans',
  '/companion',
  '/companion/career',
  '/companion/planner',
  '/companion/races',
  '/companion/runs',
  '/companion/sync',
  '/companion/setup',
  '/companion/settings'
]);

export function safeAuthReturnTo(raw: string | null): string | null {
  if (!raw) return null;
  if (/^\/replays\/[a-zA-Z0-9_-]{1,128}$/.test(raw)) return raw;
  if (/^\/logs\/(cm|loh)\/\d{1,20}\/[1-9]\d{0,9}$/.test(raw)) return raw;
  if (
    /^\/profile\/\d+\/(?:cm|loh|events|achievements|titles|missions|collection|supports|scouts|runs|replays|run\/[\w.-]+)$/.test(
      raw
    )
  )
    return raw;
  if (/^\/training\/runs\/[\w-]+$/.test(raw)) return raw;

  return SAFE_RETURN_PATHS.has(raw) ? raw : null;
}

export async function beginLogin(provider: 'google' | 'discord'): Promise<void> {
  const response = await authRepository.login(provider);
  try {
    const returnTo = safeAuthReturnTo(new URLSearchParams(window.location.search).get('returnTo'));
    if (returnTo) sessionStorage.setItem('auth_return_to', returnTo);
    else sessionStorage.removeItem('auth_return_to');
  } catch {
    void 0;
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
  authUser.set(null);
  clearAuthToken();
  window.location.assign('/');
}
