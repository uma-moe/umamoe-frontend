export const CONNECT_RESULT_PATH = '/auth/connect';

export interface ConnectFailure {
  status: 'failed';
  message: string;
  /** What the user can do about it themselves, when there is something. */
  advice?: string;
}

export type ConnectResult = { status: 'connected'; provider: string } | ConnectFailure;

const ALREADY_LINKED = 'This SSO account is already linked to another user';

/** Signing in with a login creates an account for it, which then holds that login. */
const LOGIN_HAS_OWN_ACCOUNT: ConnectFailure = {
  status: 'failed',
  message: 'That login already has its own uma.moe account, so it was not connected here.',
  advice:
    'To move it, sign in with that login and use Delete Account in Account Settings. Then sign in to this account again and connect it.'
};

/** Reads the result the backend appends when it redirects a finished connect back to the site. */
export function readConnectResult(url: URL): ConnectResult | undefined {
  if (url.pathname !== CONNECT_RESULT_PATH) return undefined;

  const error = url.searchParams.get('error');
  if (error === ALREADY_LINKED) return LOGIN_HAS_OWN_ACCOUNT;
  if (error !== null) return { status: 'failed', message: error };

  const provider = url.searchParams.get('success');
  if (provider !== null) return { status: 'connected', provider };

  return undefined;
}
