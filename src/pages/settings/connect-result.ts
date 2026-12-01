export const CONNECT_RESULT_PATH = '/auth/connect';

export interface ConnectFailure {
  status: 'failed';
  message: string;
  /** What the user can do about it themselves, when there is something. */
  advice?: string;
}

/** The provider verified the login, and the site still has to finish connecting it. */
export interface PendingConnect {
  status: 'pending';
  token: string;
}

export type ConnectResult =
  { status: 'connected'; provider: string } | PendingConnect | ConnectFailure;

const ALREADY_LINKED = 'This SSO account is already linked to another user';

const FREE_THE_LOGIN_ADVICE =
  'To move it, sign in with that login and use Delete Account in Account Settings. Then sign in to this account again and connect it.';

/** Signing in with a login creates an account for it, which then holds that login. */
const LOGIN_HAS_OWN_ACCOUNT: ConnectFailure = {
  status: 'failed',
  message: 'That login already has its own uma.moe account, so it was not connected here.',
  advice: FREE_THE_LOGIN_ADVICE
};

/** Moving the login would leave that account's saved data without any way to sign in. */
export const LOGIN_ACCOUNT_HAS_SAVED_DATA: ConnectFailure = {
  status: 'failed',
  message: 'That login has its own uma.moe account with saved data, so it was not moved here.',
  advice: FREE_THE_LOGIN_ADVICE
};

/** Reads the result the backend appends when it redirects a finished connect back to the site. */
export function readConnectResult(url: URL): ConnectResult | undefined {
  if (url.pathname !== CONNECT_RESULT_PATH) return undefined;

  const error = url.searchParams.get('error');
  if (error === ALREADY_LINKED) return LOGIN_HAS_OWN_ACCOUNT;
  if (error !== null) return { status: 'failed', message: error };

  const token = url.searchParams.get('pending');
  if (token) return { status: 'pending', token };

  const provider = url.searchParams.get('success');
  if (provider !== null) return { status: 'connected', provider };

  return undefined;
}
