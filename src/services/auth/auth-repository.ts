import { appHttp } from '@/services/http/app-http';
import type {
  ApiKey,
  AuthLoginResponse,
  AuthUser,
  DevLoginAccount,
  DevLoginResponse,
  LinkedAccount,
  LoopbackExchangeResponse,
  VerifyAccountResponse
} from './auth-types';
import { RequestCache } from '@/services/cache/request-cache';
import { getAuthToken } from './auth-token';

const accountsCache = new RequestCache();
let accountsToken: string | undefined;
function linkedAccounts(refresh = false): Promise<LinkedAccount[]> {
  const token = getAuthToken();
  if (token !== accountsToken) {
    accountsCache.invalidate();
    accountsToken = token;
  }

  return accountsCache.get(
    'accounts',
    30_000,
    () => appHttp.request<LinkedAccount[]>('/api/auth/accounts'),
    refresh
  );
}

function updateAccounts<T>(request: Promise<T>): Promise<T> {
  return request.finally(() => accountsCache.invalidate());
}

export const authRepository = {
  me: () => appHttp.request<AuthUser>('/api/auth/me'),
  deleteAccount: () =>
    appHttp.request<void>('/api/auth/me', { method: 'DELETE', signOutOnUnauthorized: false }),
  // A loopback login hands a one-time code to Umapyon on that port instead of redirecting this page.
  login: (provider: string, loopback?: { port: number; nonce: string; codeChallenge: string }) =>
    appHttp.request<AuthLoginResponse>(`/api/auth/login/${encodeURIComponent(provider)}`, {
      query: {
        origin: window.location.origin,
        loopback_port: loopback?.port,
        nonce: loopback?.nonce,
        code_challenge: loopback?.codeChallenge
      }
    }),
  exchangeLoopbackCode: (code: string, codeVerifier: string) =>
    appHttp.request<LoopbackExchangeResponse>('/api/auth/loopback/exchange', {
      method: 'POST',
      body: { code, code_verifier: codeVerifier },
      signOutOnUnauthorized: false
    }),
  linkedAccounts,
  linkAccount: (accountId: string) =>
    updateAccounts(
      appHttp.request<LinkedAccount>('/api/auth/link', {
        method: 'POST',
        body: { account_id: Number(accountId) }
      })
    ),
  verifyAccount: (accountId: string) =>
    updateAccounts(
      appHttp.request<VerifyAccountResponse>('/api/auth/verify', {
        method: 'POST',
        body: { account_id: accountId }
      })
    ),
  unlinkAccount: (accountId: string) =>
    updateAccounts(
      appHttp.request<void>(`/api/auth/link/${encodeURIComponent(accountId)}`, { method: 'DELETE' })
    ),
  apiKeys: () => appHttp.request<ApiKey[]>('/api/auth/api-keys'),
  createApiKey: (name: string) =>
    appHttp.request<ApiKey>('/api/auth/api-keys', { method: 'POST', body: { name } }),
  revokeApiKey: (id: string) =>
    appHttp.request<void>(`/api/auth/api-keys/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  devLoginAccounts: (q?: string) =>
    appHttp.request<DevLoginAccount[]>('/api/auth/dev-login/accounts', {
      query: q?.trim() ? { q: q.trim() } : undefined
    }),
  devLogin: (payload: { account_id?: string; user_id?: string }) =>
    appHttp.request<DevLoginResponse>('/api/auth/dev-login', {
      method: 'POST',
      body: payload
    })
};
