import { parseDesktopCompanionStatus, type DesktopWindowLayout } from './companion-live-state';

export type CompanionRailSide = 'left' | 'right';

export const COMPANION_RAIL_STORAGE_KEY = 'uma:companion-rail';
const PAIRING_STORAGE_KEY = 'uma:companion-pairing';
const LEADER_CHANNEL_NAME = 'uma:companion-bridge';
const DEFAULT_WS_ENDPOINT = 'ws://127.0.0.1:42420/ws';
const RECONNECT_DELAY_MS = 4000;
const PAIR_TIMEOUT_MS = 2500;

export function railSideFromWindowLayout(
  layout: DesktopWindowLayout | string | null | undefined
): CompanionRailSide {
  return layout === 'pop-out' || layout === 'pop_out' ? 'left' : 'right';
}

export function readStoredCompanionRailSide(): CompanionRailSide | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const val = sessionStorage.getItem(COMPANION_RAIL_STORAGE_KEY);
    return val === 'left' || val === 'right' ? val : null;
  } catch {
    return null;
  }
}

export function applyCompanionRailSide(side: CompanionRailSide, persist = true): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.companionRail = side;
  }
  if (persist && typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.setItem(COMPANION_RAIL_STORAGE_KEY, side);
    } catch {
      /* Ignore storage errors. */
    }
  }
}

export function clearCompanionRailSide(): void {
  if (typeof document !== 'undefined') {
    delete document.documentElement.dataset.companionRail;
  }
}

interface StoredPairing {
  endpoint: string;
  token: string;
}

function readValidSavedPairing(): StoredPairing | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(PAIRING_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      endpoint?: unknown;
      token?: unknown;
      ttlMinutes?: unknown;
      savedAt?: unknown;
    };
    if (
      typeof parsed.endpoint !== 'string' ||
      typeof parsed.token !== 'string' ||
      !parsed.token.trim()
    ) {
      return null;
    }
    const url = new URL(parsed.endpoint.trim());
    if (
      !['ws:', 'wss:'].includes(url.protocol) ||
      !['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
    ) {
      return null;
    }
    const ttlMinutes =
      typeof parsed.ttlMinutes === 'number' && parsed.ttlMinutes > 0 ? parsed.ttlMinutes : 15;
    if (typeof parsed.savedAt === 'number' && Date.now() > parsed.savedAt + ttlMinutes * 60_000) {
      return null;
    }
    return { endpoint: url.toString(), token: parsed.token.trim() };
  } catch {
    return null;
  }
}

async function fetchFreshPairing(fetcher: typeof fetch): Promise<StoredPairing | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PAIR_TIMEOUT_MS);
  try {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1';
    const response = await fetcher('http://127.0.0.1:42420/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ origin }),
      signal: controller.signal
    });
    if (!response.ok) return null;
    const data = (await response.json()) as {
      endpoint?: unknown;
      token?: unknown;
      ttlMinutes?: unknown;
    };
    const endpoint =
      typeof data.endpoint === 'string' && data.endpoint.trim()
        ? data.endpoint.trim()
        : DEFAULT_WS_ENDPOINT;
    const token = typeof data.token === 'string' ? data.token.trim() : '';
    if (!token) return null;
    const url = new URL(endpoint);
    if (
      !['ws:', 'wss:'].includes(url.protocol) ||
      !['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
    ) {
      return null;
    }
    const ttlMinutes =
      typeof data.ttlMinutes === 'number' && data.ttlMinutes > 0 ? data.ttlMinutes : 15;
    try {
      sessionStorage.setItem(
        PAIRING_STORAGE_KEY,
        JSON.stringify({ endpoint: url.toString(), token, ttlMinutes, savedAt: Date.now() })
      );
    } catch {
      /* Ignore storage errors. */
    }
    return { endpoint: url.toString(), token };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Keeps `data-companion-rail` synced live with the desktop companion's window layout
 * (`pop-out` -> left rail, all docked modes -> right rail) while the user is browsing
 * non-companion routes (`/training`, `/database`, etc.) inside the companion browser window.
 */
export function startCompanionRailSync(deps?: {
  fetcher?: typeof fetch;
  createWebSocket?: (url: string) => WebSocket;
}): () => void {
  let stopped = false;
  let socket: WebSocket | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let channel: BroadcastChannel | null = null;

  const fetcher =
    deps?.fetcher ??
    ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init));
  const createWebSocket = deps?.createWebSocket ?? ((url: string) => new WebSocket(url));

  const applyStatusPayload = (payload: unknown): void => {
    const parsed = parseDesktopCompanionStatus(payload);
    if (!parsed) return;
    applyCompanionRailSide(railSideFromWindowLayout(parsed.windowLayout), true);
  };

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(LEADER_CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent) => {
        if (stopped) return;
        const msg = event.data as {
          type?: string;
          state?: { desktopStatus?: { windowLayout?: string } | null };
        } | null;
        if (msg?.type === 'state-sync' && msg.state?.desktopStatus?.windowLayout) {
          applyCompanionRailSide(
            railSideFromWindowLayout(msg.state.desktopStatus.windowLayout),
            true
          );
        }
      };
    } catch {
      channel = null;
    }
  }

  const scheduleReconnect = (): void => {
    if (stopped || retryTimer) return;
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      void connectLoop();
    }, RECONNECT_DELAY_MS);
  };

  const connectLoop = async (): Promise<void> => {
    if (stopped || typeof WebSocket === 'undefined') return;
    const pairing = readValidSavedPairing() ?? (await fetchFreshPairing(fetcher));
    if (stopped) return;
    if (!pairing) {
      scheduleReconnect();
      return;
    }

    const wsUrl = new URL(pairing.endpoint);
    wsUrl.searchParams.set('token', pairing.token);

    try {
      const ws = createWebSocket(wsUrl.toString());
      socket = ws;
      ws.onmessage = (event: MessageEvent) => {
        if (stopped || typeof event.data !== 'string') return;
        try {
          const envelope = JSON.parse(event.data) as { type?: unknown; payload?: unknown };
          if (envelope.type === 'client.status') {
            applyStatusPayload(envelope.payload);
          }
        } catch {
          /* Ignore malformed frames. */
        }
      };
      ws.onerror = () => {
        if (socket === ws) {
          socket = null;
        }
        try {
          ws.close();
        } catch {
          /* Ignore close errors. */
        }
        scheduleReconnect();
      };
      ws.onclose = () => {
        if (socket === ws) {
          socket = null;
        }
        scheduleReconnect();
      };
    } catch {
      scheduleReconnect();
    }
  };

  void connectLoop();

  return () => {
    stopped = true;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = undefined;
    }
    if (socket) {
      const activeSocket = socket;
      socket = null;
      activeSocket.onmessage = null;
      activeSocket.onerror = null;
      activeSocket.onclose = null;
      try {
        activeSocket.close(1000, 'Rail sync stopped');
      } catch {
        /* Ignore close errors. */
      }
    }
    channel?.close();
    channel = null;
  };
}
