import { withVerificationTiming } from '@/services/sentry/sentry';

export interface TurnstileApi {
  render(
    container: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      theme: 'auto';
      appearance: 'interaction-only' | 'always';
      execution: 'execute';
      retry: 'never';
      'refresh-expired': 'never';
      callback: (token: string) => void;
      'error-callback': (code?: string) => boolean;
      'expired-callback': () => void;
      'timeout-callback': () => void;
      'unsupported-callback': () => void;
    }
  ): string;
  execute(widgetId: string): void;
  remove(widgetId: string): void;
}

export interface BrowserProofExchangeOptions {
  siteKey: string;
  devToken: string;
  proofHeader: string;
  ttlHeader: string;
  visible: boolean;
}

export interface BrowserProofExchangeResult {
  token: string;
  ttlSeconds: number;
}

const challengeHeader = 'X-Turnstile-Token';
const exchangePath = '/api/auth/browser-proof';
const action = 'api_request';

let scriptTask: Promise<TurnstileApi> | undefined;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (scriptTask) return scriptTask;
  scriptTask = new Promise<TurnstileApi>((resolve, reject) => {
    const existing = document.getElementById('cf-turnstile-api') as HTMLScriptElement | null;
    const script = existing ?? document.createElement('script');
    const finish = () => {
      window.clearTimeout(timeout);
      script.removeEventListener('load', finish);
      script.removeEventListener('error', finish);
      if (window.turnstile) resolve(window.turnstile);
      else {
        script.remove();
        reject(
          new Error('Browser verification could not load. Check your connection and try again.')
        );
      }
    };

    const timeout = window.setTimeout(finish, 15_000);
    script.addEventListener('load', finish, { once: true });
    script.addEventListener('error', finish, { once: true });
    if (existing) return;
    script.id = 'cf-turnstile-api';
    script.async = true;
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    document.head.append(script);
  }).catch((error) => {
    scriptTask = undefined;
    throw error;
  });

  return scriptTask;
}

async function challengeToken(siteKey: string, devToken: string, visible = false): Promise<string> {
  if (devToken) return devToken;
  const turnstile = await loadTurnstile();
  const container = document.createElement('div');
  container.id = `cf-turnstile-api-proof-${crypto.randomUUID()}`;
  // Turnstile may ask for interaction. A hidden container makes that impossible.
  container.style.cssText =
    'position:fixed;bottom:16px;right:16px;z-index:2147483647;max-width:calc(100vw - 32px)';
  // Requests also originate inside native modal pickers. Keep the challenge in
  // the active top layer, where it can receive keyboard and pointer input.
  ([...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body).append(container);
  let widgetId = '';
  return new Promise<string>((resolve, reject) => {
    let settled = false;
    const finish = (token?: string, error?: Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      if (token) resolve(token);
      else reject(error ?? new Error('Turnstile challenge failed.'));
    };

    const timeout = window.setTimeout(
      () => finish(undefined, new Error('Turnstile challenge timed out.')),
      visible ? 180_000 : 45_000
    );

    try {
      widgetId = turnstile.render(container, {
        sitekey: siteKey,
        action,
        theme: 'auto',
        appearance: visible ? 'always' : 'interaction-only',
        execution: 'execute',
        retry: 'never',
        'refresh-expired': 'never',
        callback: (token) => finish(token),
        'error-callback': (code) => {
          finish(
            undefined,
            new Error(
              `Browser verification failed${code ? ` (${code})` : ''}. Retry verification. If it keeps failing, try a browser profile without extensions or another network.`
            )
          );
          // The verification notice handles this failure and provides an explicit retry.
          return true;
        },
        'expired-callback': () => finish(undefined, new Error('Turnstile challenge expired.')),
        'timeout-callback': () => finish(undefined, new Error('Turnstile challenge timed out.')),
        'unsupported-callback': () =>
          finish(undefined, new Error('Browser verification is not supported in this browser.'))
      });

      turnstile.execute(widgetId);
    } catch (error) {
      finish(undefined, error instanceof Error ? error : new Error('Browser verification failed.'));
    }
  })
    .finally(() => {
      // Turnstile can reset after invoking a callback. Let its handler finish first.
      if (widgetId) turnstile.remove(widgetId);
      container.remove();
    })
    .catch((error) => {
      // Give the visitor one visible attempt before failing all waiting requests.
      if (visible) throw error;
      return challengeToken(siteKey, devToken, true);
    });
}

export async function exchangeBrowserProof(
  options: BrowserProofExchangeOptions
): Promise<BrowserProofExchangeResult> {
  const challenge = await withVerificationTiming('challenge', () =>
    challengeToken(options.siteKey, options.devToken, options.visible)
  );

  return withVerificationTiming('exchange', async () => {
    const response = await fetch(exchangePath, {
      method: 'POST',
      credentials: 'omit',
      signal: AbortSignal.timeout(15_000),
      headers: { [challengeHeader]: challenge, accept: 'application/json, text/plain, */*' }
    });

    const token = response.headers.get(options.proofHeader)?.trim() ?? '';
    const ttlSeconds = Number(response.headers.get(options.ttlHeader) ?? 0);
    if (!response.ok || !token || !Number.isFinite(ttlSeconds) || ttlSeconds <= 0)
      throw new Error(`Browser proof exchange failed (${response.status}).`);
    return { token, ttlSeconds };
  });
}
