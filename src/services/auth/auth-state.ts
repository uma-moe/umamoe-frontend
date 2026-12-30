import { trainerWorkspaces } from '@/lib/profile/trainer-name';
import { authReady, authUser } from './auth-session';
export { authReady, authUser, recordsAccess } from './auth-session';
import { authRepository } from './auth-repository';
import { clearAuthToken, getAuthToken } from './auth-token';
import type { AuthUser } from './auth-types';
import { setAccountWorkspaces } from '@/lib/workspaces/workspace-state';
import { HttpError } from '@/services/http/http-client';
import { homePath } from '@/services/umapyon/umapyon-webview';

export async function loadSignedInUser(): Promise<AuthUser> {
  const userRequest = authRepository.me();
  const accountsRequest = authRepository.linkedAccounts().catch(() => []);
  const user = await userRequest;
  authUser.set(user);

  const accounts = await accountsRequest;
  setAccountWorkspaces(trainerWorkspaces(accounts));

  return user;
}

export async function initializeAuth(): Promise<void> {
  if (!getAuthToken()) {
    authUser.set(null);
    authReady.set(true);
    return;
  }

  try {
    await loadSignedInUser();
  } catch (error) {
    if (error instanceof HttpError && [401, 403, 404].includes(error.status)) clearAuthToken();
    authUser.set(null);
    setAccountWorkspaces([]);
  } finally {
    authReady.set(true);
  }
}

export function logout(): void {
  authUser.set(null);
  clearAuthToken();
  window.location.assign(homePath());
}
