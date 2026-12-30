import { get, writable } from 'svelte/store';
import type { UmapyonBridge } from '@/services/umapyon/umapyon-bridge';
import { authRepository } from './auth-repository';

export type UmapyonLoginStatus =
  | { kind: 'idle' }
  | { kind: 'waiting' }
  | { kind: 'finishing' }
  | { kind: 'failed'; message: string };

export const umapyonLoginStatus = writable<UmapyonLoginStatus>({ kind: 'idle' });

// 32 random bytes as base64url, so Umapyon can match the browser's token to this login.
export function createLoginNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const base64 = btoa(String.fromCharCode(...bytes));
  return base64.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export async function beginUmapyonLogin(
  provider: 'google' | 'discord',
  bridge: UmapyonBridge
): Promise<void> {
  umapyonLoginStatus.set({ kind: 'idle' });
  const nonce = createLoginNonce();
  const response = await authRepository.login(provider, { port: bridge.port, nonce });

  bridge.openLogin(response.url, nonce);
  umapyonLoginStatus.set({ kind: 'waiting' });
}

function tokenFromLoginEvent(event: Event): string | null {
  if (!(event instanceof CustomEvent)) return null;

  const detail: unknown = event.detail;
  if (typeof detail !== 'object' || detail === null || !('token' in detail)) return null;
  return typeof detail.token === 'string' && detail.token !== '' ? detail.token : null;
}

// Umapyon dispatches `umapyon:login` once the system browser hands the token back, or without one after a failure.
export function listenForUmapyonLogin(
  finishLogin: (token: string) => Promise<void>,
  showFailure: () => void
): () => void {
  async function onLogin(event: Event) {
    const token = tokenFromLoginEvent(event);
    if (token === null) {
      if (get(umapyonLoginStatus).kind === 'waiting')
        umapyonLoginStatus.set({
          kind: 'failed',
          message: 'The sign-in was cancelled or did not work. Try again.'
        });
      return;
    }

    umapyonLoginStatus.set({ kind: 'finishing' });
    try {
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
