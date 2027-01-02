import { get } from 'svelte/store';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appHttp } from '@/services/http/app-http';
import { authRepository } from './auth-repository';
import {
  beginUmapyonLogin,
  createCodeChallenge,
  createCodeVerifier,
  createLoginNonce,
  listenForUmapyonLogin,
  umapyonLoginStatus
} from './umapyon-login';

function dispatchLogin(detail: unknown) {
  window.dispatchEvent(new CustomEvent('umapyon:login', { detail }));
}

describe('Umapyon webview login', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    // Clear any in-memory pending verifier left by a test.
    const stop = listenForUmapyonLogin(vi.fn(), vi.fn());
    dispatchLogin({ error: 'failed' });
    stop();
    umapyonLoginStatus.set({ kind: 'idle' });
  });

  it('creates a base64url nonce and verifier from 32 random bytes', () => {
    const nonces = [createLoginNonce(), createLoginNonce()];
    const verifiers = [createCodeVerifier(), createCodeVerifier()];

    for (const value of [...nonces, ...verifiers]) expect(value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(nonces[0]).not.toBe(nonces[1]);
    expect(verifiers[0]).not.toBe(verifiers[1]);
  });

  it('hashes the code verifier with SHA-256 base64url (RFC 7636 S256)', async () => {
    // RFC 7636 Appendix B test vector.
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    await expect(createCodeChallenge(verifier)).resolves.toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
    );
  });

  it('asks for a loopback login with a code challenge and opens it in the system browser', async () => {
    const request = vi
      .spyOn(appHttp, 'request')
      .mockResolvedValue({ url: 'https://accounts.example/authorize' });
    const openLogin = vi.fn();

    await beginUmapyonLogin('discord', { port: 42421, openLogin, openExternal: vi.fn() });

    const [path, options] = request.mock.calls[0] ?? [];
    const [openedUrl, openedNonce] = openLogin.mock.calls[0] ?? [];
    expect(path).toBe('/api/auth/login/discord');
    expect(options?.query).toMatchObject({ loopback_port: 42421, nonce: openedNonce });
    expect(options?.query?.code_challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(openedUrl).toBe('https://accounts.example/authorize');
    expect(get(umapyonLoginStatus)).toEqual({ kind: 'waiting' });
  });

  it('keeps the regular login request free of loopback params', async () => {
    const request = vi.spyOn(appHttp, 'request').mockResolvedValue({ url: '' });

    await authRepository.login('google');

    expect(request.mock.calls[0]?.[1]?.query).toMatchObject({
      loopback_port: undefined,
      nonce: undefined,
      code_challenge: undefined
    });
  });

  it('exchanges the one-time code with the saved verifier and finishes login', async () => {
    const request = vi
      .spyOn(appHttp, 'request')
      .mockResolvedValueOnce({ url: 'https://accounts.example/authorize' })
      .mockResolvedValueOnce({ token: 'session-token' });
    const finishLogin = vi.fn(async () => undefined);
    const stop = listenForUmapyonLogin(finishLogin, vi.fn());

    await beginUmapyonLogin('google', {
      port: 42421,
      openLogin: vi.fn(),
      openExternal: vi.fn()
    });
    const sentChallenge = request.mock.calls[0]?.[1]?.query?.code_challenge;

    dispatchLogin({ code: 'one-time-code' });
    await vi.waitFor(() => expect(get(umapyonLoginStatus)).toEqual({ kind: 'idle' }));
    stop();

    const [exchangePath, exchangeOptions] = request.mock.calls[1] ?? [];
    expect(exchangePath).toBe('/api/auth/loopback/exchange');
    expect(exchangeOptions?.method).toBe('POST');
    const body = exchangeOptions?.body as { code: string; code_verifier: string };
    expect(body.code).toBe('one-time-code');
    await expect(createCodeChallenge(body.code_verifier)).resolves.toBe(sentChallenge);
    expect(finishLogin).toHaveBeenCalledWith('session-token');
  });

  it('rejects a code when no login verifier is pending', async () => {
    const request = vi.spyOn(appHttp, 'request');
    const finishLogin = vi.fn(async () => undefined);
    const showFailure = vi.fn();
    const stop = listenForUmapyonLogin(finishLogin, showFailure);

    dispatchLogin({ code: 'unexpected-code' });
    await vi.waitFor(() => expect(get(umapyonLoginStatus).kind).toBe('failed'));
    stop();

    expect(request).not.toHaveBeenCalled();
    expect(finishLogin).not.toHaveBeenCalled();
    expect(showFailure).toHaveBeenCalledOnce();
  });

  it('ignores malformed events and stops listening when cleaned up', () => {
    const finishLogin = vi.fn(async () => undefined);
    const stop = listenForUmapyonLogin(finishLogin, vi.fn());

    dispatchLogin({});
    dispatchLogin({ code: '' });
    stop();
    dispatchLogin({ code: 'late-code' });

    expect(finishLogin).not.toHaveBeenCalled();
  });

  it('reports a cancelled sign-in while the page waits for one', () => {
    const stop = listenForUmapyonLogin(vi.fn(), vi.fn());

    dispatchLogin({ error: 'failed' });
    expect(get(umapyonLoginStatus)).toEqual({ kind: 'idle' });

    umapyonLoginStatus.set({ kind: 'waiting' });
    dispatchLogin({ error: 'failed' });
    expect(get(umapyonLoginStatus)).toMatchObject({ kind: 'failed' });
    stop();
  });

  it('reports a failed code exchange or session check', async () => {
    vi.spyOn(appHttp, 'request')
      .mockResolvedValueOnce({ url: 'https://accounts.example/authorize' })
      .mockRejectedValueOnce(new Error('Invalid or expired sign-in code'));
    const showFailure = vi.fn();
    const stop = listenForUmapyonLogin(vi.fn(), showFailure);

    await beginUmapyonLogin('discord', {
      port: 42421,
      openLogin: vi.fn(),
      openExternal: vi.fn()
    });
    dispatchLogin({ code: 'expired-code' });

    await vi.waitFor(() =>
      expect(get(umapyonLoginStatus)).toEqual({
        kind: 'failed',
        message: 'Invalid or expired sign-in code'
      })
    );
    expect(showFailure).toHaveBeenCalledOnce();
    stop();
  });
});
