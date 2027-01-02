import { authReady } from './auth-session';
import { loadSignedInUser } from './auth-state';
import { authRepository } from './auth-repository';
import { clearAuthToken, setAuthToken } from './auth-token';
import type { AuthUser } from './auth-types';
import { HttpError } from '@/services/http/http-client';
import { umapyonBridge } from '@/services/umapyon/umapyon-bridge';
import { homePath } from '@/services/umapyon/umapyon-webview';
import { beginUmapyonLogin } from './umapyon-login';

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
  '/tools/setups',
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
  if (/^\/shares\/career-races\/[a-zA-Z0-9_-]{1,128}\/[a-zA-Z0-9_-]{1,128}$/.test(raw)) return raw;
  if (/^\/logs\/(cm|loh)\/\d{1,20}\/[1-9]\d{0,9}$/.test(raw)) return raw;
  if (
    /^\/profile\/\d+\/(?:cm|loh|events|achievements|titles|missions|collection|supports|scouts|runs|replays|run\/[\w.-]+)$/.test(
      raw
    )
  )
    return raw;
  if (/^\/(?:run|training\/runs)\/[\w-]{1,128}$/.test(raw)) return raw;

  return SAFE_RETURN_PATHS.has(raw) ? raw : null;
}

function rememberAuthReturnTo(): void {
  try {
    const returnTo = safeAuthReturnTo(new URLSearchParams(window.location.search).get('returnTo'));
    if (returnTo) sessionStorage.setItem('auth_return_to', returnTo);
    else sessionStorage.removeItem('auth_return_to');
  } catch {
    // Sign-in still works when the browser blocks session storage.
  }
}

// Reads and clears the page saved by beginLogin.
export function takeAuthReturnTo(): string {
  try {
    const returnTo = safeAuthReturnTo(sessionStorage.getItem('auth_return_to'));
    sessionStorage.removeItem('auth_return_to');
    return returnTo ?? homePath();
  } catch {
    return homePath();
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
    return await loadSignedInUser();
  } catch (error) {
    if (error instanceof HttpError && [401, 403, 404].includes(error.status)) clearAuthToken();
    throw error;
  } finally {
    authReady.set(true);
  }
}
