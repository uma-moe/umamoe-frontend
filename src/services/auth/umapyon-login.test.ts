import { get } from 'svelte/store';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appHttp } from '@/services/http/app-http';
import { authRepository } from './auth-repository';
import {
  beginUmapyonLogin,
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
    umapyonLoginStatus.set({ kind: 'idle' });
  });

  it('creates a base64url nonce from 32 random bytes', () => {
    const nonces = [createLoginNonce(), createLoginNonce()];

    for (const nonce of nonces) expect(nonce).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(nonces[0]).not.toBe(nonces[1]);
  });

  it('asks for a loopback login and opens it in the system browser with the same nonce', async () => {
    const request = vi
      .spyOn(appHttp, 'request')
      .mockResolvedValue({ url: 'https://accounts.example/authorize' });
    const openLogin = vi.fn();

    await beginUmapyonLogin('discord', { port: 42421, openLogin, openExternal: vi.fn() });

    const [path, options] = request.mock.calls[0] ?? [];
    const [openedUrl, openedNonce] = openLogin.mock.calls[0] ?? [];
    expect(path).toBe('/api/auth/login/discord');
    expect(options?.query).toMatchObject({ loopback_port: 42421, nonce: openedNonce });
    expect(openedUrl).toBe('https://accounts.example/authorize');
    expect(get(umapyonLoginStatus)).toEqual({ kind: 'waiting' });
  });

  it('keeps the regular login request free of loopback params', async () => {
    const request = vi.spyOn(appHttp, 'request').mockResolvedValue({ url: '' });

    await authRepository.login('google');

    expect(request.mock.calls[0]?.[1]?.query).toMatchObject({
      loopback_port: undefined,
      nonce: undefined
    });
  });

  it('finishes login with the token from the umapyon:login event', async () => {
    const finishLogin = vi.fn(async () => undefined);
    const stop = listenForUmapyonLogin(finishLogin, vi.fn());

    dispatchLogin({ token: 'session-token' });
    await vi.waitFor(() => expect(get(umapyonLoginStatus)).toEqual({ kind: 'idle' }));
    stop();

    expect(finishLogin).toHaveBeenCalledWith('session-token');
  });

  it('ignores events without a token and stops listening when cleaned up', () => {
    const finishLogin = vi.fn(async () => undefined);
    const stop = listenForUmapyonLogin(finishLogin, vi.fn());

    dispatchLogin({});
    dispatchLogin({ token: '' });
    stop();
    dispatchLogin({ token: 'late-token' });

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

  it('reports a failed session check', async () => {
    const showFailure = vi.fn();
    const stop = listenForUmapyonLogin(async () => {
      throw new Error('Session expired.');
    }, showFailure);

    dispatchLogin({ token: 'session-token' });
    await vi.waitFor(() =>
      expect(get(umapyonLoginStatus)).toEqual({ kind: 'failed', message: 'Session expired.' })
    );
    expect(showFailure).toHaveBeenCalledOnce();
    stop();
  });
});
