import type { BrowserProofPort } from './http-client';
import type { TurnstileApi } from './browser-proof-challenge';
import { get, writable } from 'svelte/store';
import { runtimeConfig } from '@/services/runtime-config';

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const proofHeader = 'X-Browser-Proof';
const ttlHeader = 'X-Browser-Proof-TTL';
const sourceHeader = 'X-Browser-Proof-Source';
const siteKey = runtimeConfig.siteKey.trim();
const devToken = (import.meta.env.VITE_TURNSTILE_DEV_TOKEN ?? '').trim();
const enabled =
  typeof window !== 'undefined' && runtimeConfig.providersEnabled && Boolean(siteKey || devToken);

export const browserVerification = writable({ pending: false, error: '' });

interface CachedProof {
  token: string;
  expiresAt: number;
}

let cached: CachedProof | undefined;
let memoryOnly = false;
let refreshTask: Promise<string> | undefined;
let challengeModule: typeof import('./browser-proof-challenge') | undefined;
const proofStorageKey = 'uma-browser-proof-v1';
// Proofs live five minutes. Renewing in the last one keeps an active visitor from waiting on Turnstile.
const renewBeforeExpiryMs = 60_000;

function parseStoredProof(value: unknown): CachedProof | undefined {
  if (value === null || typeof value !== 'object') return;
  if (!('token' in value) || typeof value.token !== 'string' || !value.token.trim()) return;
  if (
    !('expiresAt' in value) ||
    typeof value.expiresAt !== 'number' ||
    !Number.isFinite(value.expiresAt)
  )
    return;
  return { token: value.token, expiresAt: value.expiresAt };
}

function readProof() {
  if (memoryOnly) return cached;
  try {
    const raw = localStorage.getItem(proofStorageKey);
    const value: unknown = raw ? JSON.parse(raw) : undefined;
    cached = parseStoredProof(value);
  } catch {
    /* Storage may be unavailable; retain the in-memory proof. */
  }

  return cached;
}

function usableProof(): CachedProof | undefined {
  const proof = readProof();
  if (!proof || proof.expiresAt - Date.now() <= 5000) return undefined;
  return proof;
}

function saveProof(token: string, ttlSeconds: number) {
  cached = { token, expiresAt: Date.now() + ttlSeconds * 1000 };

  // Persist only our reusable server proof, never the single-use Turnstile token.
  try {
    localStorage.setItem(proofStorageKey, JSON.stringify(cached));
    memoryOnly = false;
  } catch {
    memoryOnly = true;
  }
}

function runExchange(visible: boolean): Promise<string> {
  const start = (module: typeof import('./browser-proof-challenge')) =>
    module
      .exchangeBrowserProof({ siteKey, devToken, proofHeader, ttlHeader, visible })
      .then(({ token, ttlSeconds }) => {
        saveProof(token, ttlSeconds);
        return token;
      });

  if (challengeModule) return start(challengeModule);
  return import('./browser-proof-challenge').then((module) => {
    challengeModule = module;
    return start(module);
  });
}

function isFullProofSource(source?: string): boolean {
  if (!source) return true;
  const normalized = source.trim().toLowerCase();
  return normalized === 'turnstile' || normalized === 'trusted_crawler';
}

const port: BrowserProofPort = {
  proofHeader,
  ttlHeader,
  sourceHeader,
  getCached() {
    return usableProof()?.token;
  },
  prime() {
    if (refreshTask) return;

    const proof = usableProof();
    const expiresSoon = proof !== undefined && proof.expiresAt - Date.now() <= renewBeforeExpiryMs;
    if (proof === undefined || expiresSoon) void port.refresh().catch(() => undefined);
  },
  refresh(retryAfterFailure = false) {
    // Keep failures shared too, so parallel API calls cannot restart a blocked challenge.
    if (!refreshTask || (retryAfterFailure && get(browserVerification).error)) {
      browserVerification.set({ pending: true, error: '' });
      refreshTask = runExchange(retryAfterFailure).then(
        (token) => {
          refreshTask = undefined;
          browserVerification.set({ pending: false, error: '' });
          return token;
        },
        (error) => {
          browserVerification.set({
            pending: false,
            error: error instanceof Error ? error.message : 'Browser verification failed.'
          });

          throw error;
        }
      );
    }

    return refreshTask;
  },
  capture(token, ttlSeconds, source) {
    if (!isFullProofSource(source)) {
      port.prime();
      return;
    }

    if (token && Number.isFinite(ttlSeconds) && ttlSeconds > 0) saveProof(token, ttlSeconds);
  },
  invalidate(token) {
    readProof();
    if (!token || cached?.token === token) {
      cached = undefined;
      try {
        localStorage.removeItem(proofStorageKey);
        memoryOnly = false;
      } catch {
        memoryOnly = true;
      }
    }
  }
};

export const browserProofPort: BrowserProofPort | undefined = enabled ? port : undefined;
