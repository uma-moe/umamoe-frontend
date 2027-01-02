import { get, writable } from 'svelte/store';
import type { UmapyonBridge } from '@/services/umapyon/umapyon-bridge';
import { authRepository } from './auth-repository';

export type UmapyonLoginStatus =
  | { kind: 'idle' }
  | { kind: 'waiting' }
  | { kind: 'finishing' }
  | { kind: 'failed'; message: string };

export const umapyonLoginStatus = writable<UmapyonLoginStatus>({ kind: 'idle' });

// Kept only in memory so only the Umapyon page that started this sign-in can trade its code.
let pendingVerifier: string | null = null;

function toBase64Url(bytes: Uint8Array): string {
  const base64 = btoa(String.fromCharCode(...bytes));
  return base64.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function randomBase64Url(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

// 32 random bytes as base64url, so Umapyon can match the browser's callback to this login.
export function createLoginNonce(): string {
  return randomBase64Url();
}

// 32 random bytes as base64url (43 chars), used as the PKCE code_verifier.
export function createCodeVerifier(): string {
  return randomBase64Url();
}

// RFC 7636 S256 challenge: base64url(SHA-256(verifier)).
export async function createCodeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return toBase64Url(new Uint8Array(digest));
}

export async function beginUmapyonLogin(
  provider: 'google' | 'discord',
  bridge: UmapyonBridge
): Promise<void> {
  umapyonLoginStatus.set({ kind: 'idle' });
  const nonce = createLoginNonce();
  const verifier = createCodeVerifier();
  const codeChallenge = await createCodeChallenge(verifier);
  const response = await authRepository.login(provider, {
    port: bridge.port,
    nonce,
    codeChallenge
  });

  pendingVerifier = verifier;
  bridge.openLogin(response.url, nonce);
  umapyonLoginStatus.set({ kind: 'waiting' });
}

function codeFromLoginEvent(event: Event): string | null {
  if (!(event instanceof CustomEvent)) return null;

  const detail: unknown = event.detail;
  if (typeof detail !== 'object' || detail === null || !('code' in detail)) return null;
  return typeof detail.code === 'string' && detail.code !== '' ? detail.code : null;
}

function isLoginFailureEvent(event: Event): boolean {
  if (!(event instanceof CustomEvent)) return false;

  const detail: unknown = event.detail;
  return (
    typeof detail === 'object' &&
    detail !== null &&
    'error' in detail &&
    typeof detail.error === 'string' &&
    detail.error !== ''
  );
}

// Umapyon dispatches `umapyon:login` once the system browser hands the one-time code back, or with an error after a failure.
export function listenForUmapyonLogin(
  finishLogin: (token: string) => Promise<void>,
  showFailure: () => void
): () => void {
  async function onLogin(event: Event) {
    const code = codeFromLoginEvent(event);
    if (code === null) {
      if (!isLoginFailureEvent(event)) return;
      pendingVerifier = null;
      if (get(umapyonLoginStatus).kind === 'waiting')
        umapyonLoginStatus.set({
          kind: 'failed',
          message: 'The sign-in was cancelled or did not work. Try again.'
        });
      return;
    }

    const verifier = pendingVerifier;
    pendingVerifier = null;
    if (verifier === null) {
      umapyonLoginStatus.set({
        kind: 'failed',
        message: 'This sign-in expired. Start the sign-in again.'
      });
      showFailure();
      return;
    }

    umapyonLoginStatus.set({ kind: 'finishing' });
    try {
      const { token } = await authRepository.exchangeLoopbackCode(code, verifier);
      await finishLogin(token);
      umapyonLoginStatus.set({ kind: 'idle' });
    } catch (reason) {
      const message =
        reason instanceof Error ? reason.message : 'The session could not be verified.';
      umapyonLoginStatus.set({ kind: 'failed', message });
      showFailure();
    }
  }

  window.addEventListener('umapyon:login', onLogin);
  return () => window.removeEventListener('umapyon:login', onLogin);
}
