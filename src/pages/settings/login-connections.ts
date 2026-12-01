import type { AuthIdentity, AuthLoginResponse } from '@/services/auth/auth-types';
import { appHttp } from '@/services/http/app-http';
import { backendErrorMessage, HttpError } from '@/services/http/http-client';

/** How the other account would be left if the login moved away from it. */
export type OtherAccount = 'unused' | 'has_other_logins';

export type ConnectCompletion =
  | { status: 'connected'; provider: string }
  | { status: 'needs_confirmation'; provider: string; other_account: OtherAccount }
  | { status: 'blocked'; provider: string };

export const loginConnections = {
  list: () => appHttp.request<AuthIdentity[]>('/api/auth/identities'),

  /** Starts a connect that the site finishes itself once the provider redirects back. */
  start: (provider: string) =>
    appHttp.request<AuthLoginResponse>(`/api/auth/connect/${encodeURIComponent(provider)}`, {
      query: { origin: window.location.origin, finish_in_app: true }
    }),

  /**
   * Finishes a connect the provider has verified. `moveLogin` is the user's answer to
   * `needs_confirmation` and takes the login from the account that holds it.
   */
  complete: (token: string, moveLogin: boolean) =>
    appHttp.request<ConnectCompletion>('/api/auth/connect/complete', {
      method: 'POST',
      body: { token, move_login: moveLogin }
    }),

  disconnect: (provider: string) =>
    appHttp.request<void>(`/api/auth/disconnect/${encodeURIComponent(provider)}`, {
      method: 'DELETE'
    })
};

export function completionFailureMessage(reason: unknown): string {
  if (!(reason instanceof HttpError))
    return 'The login could not be connected. Check your connection and try again.';

  return backendErrorMessage(reason.body) ?? 'The login could not be connected. Please try again.';
}
