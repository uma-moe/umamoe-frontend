import { describe, expect, it } from 'vitest';
import { readConnectResult } from './connect-result';

describe('readConnectResult', () => {
  it('reads a connected provider', () => {
    const result = readConnectResult(new URL('https://uma.moe/auth/connect?success=discord'));

    expect(result).toEqual({ status: 'connected', provider: 'discord' });
  });

  it('says how to free a login that already has its own account', () => {
    const url = new URL('https://uma.moe/auth/connect');
    url.searchParams.set('error', 'This SSO account is already linked to another user');

    const result = readConnectResult(url);

    expect(result).toEqual({
      status: 'failed',
      message: 'That login already has its own uma.moe account, so it was not connected here.',
      advice:
        'To move it, sign in with that login and use Delete Account in Account Settings. Then sign in to this account again and connect it.'
    });
  });

  it('hands a verified login on to be finished by the site', () => {
    const url = new URL('https://uma.moe/auth/connect?pending=connect-token&provider=discord');

    const result = readConnectResult(url);

    expect(result).toEqual({ status: 'pending', token: 'connect-token' });
  });

  it('passes other backend errors through without advice', () => {
    const result = readConnectResult(new URL('https://uma.moe/auth/connect?error=Nope'));

    expect(result).toEqual({ status: 'failed', message: 'Nope' });
  });

  it('ignores other pages and a bare connect address', () => {
    expect(readConnectResult(new URL('https://uma.moe/settings?error=Nope'))).toBeUndefined();
    expect(readConnectResult(new URL('https://uma.moe/auth/connect'))).toBeUndefined();
  });
});
