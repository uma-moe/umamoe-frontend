import {
  parseDesktopCompanionStatus,
  toDesktopWireWindowAction,
  type DesktopCompanionStatus,
  type DesktopWindowAction,
  type DesktopWindowLayout
} from './companion-live-state';
import type { ClientConnectionState } from '@/services/client/client-types';

export type CompanionRailSide = 'left' | 'right';

export const COMPANION_RAIL_STORAGE_KEY = 'uma:companion-rail';
const PAIRING_STORAGE_KEY = 'uma:companion-pairing';
const LEADER_CHANNEL_NAME = 'uma:companion-bridge';
const DEFAULT_WS_ENDPOINT = 'ws://127.0.0.1:42420/ws';
const RECONNECT_DELAY_MS = 4000;
const PAIR_TIMEOUT_MS = 2500;

export interface CompanionChromeBridgeState {
  connectionState: ClientConnectionState;
  desktopStatus: DesktopCompanionStatus | null;
  liveTurnNumber: number | null;
}

export interface CompanionChromeBridgeController {
  sendWindowAction: (action: DesktopWindowAction) => boolean;
  stop: () => void;
}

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
      return;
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
      return { endpoint: url.toString(), token };
    }
    return { endpoint: url.toString(), token };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractTurnNumber(payload: unknown): number | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const rec = payload as Record<string, unknown>;
  if (rec.kind === 'static') return null;
  const turn = typeof rec.turn === 'number' && Number.isFinite(rec.turn) ? Math.trunc(rec.turn) : 0;
  return turn > 0 ? turn : null;
}

export function createCompanionChromeBridge(deps?: {
  fetcher?: typeof fetch;
  createWebSocket?: (url: string) => WebSocket;
  onState?: (state: CompanionChromeBridgeState) => void;
}): CompanionChromeBridgeController {
  let stopped = false;
  let socket: WebSocket | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let channel: BroadcastChannel | null = null;

  let currentState: CompanionChromeBridgeState = {
    connectionState: 'pairing',
    desktopStatus: null,
    liveTurnNumber: null
  };

  const emitState = (patch: Partial<CompanionChromeBridgeState>): void => {
    currentState = { ...currentState, ...patch };
    deps?.onState?.(currentState);
  };

  const fetcher =
    deps?.fetcher ??
    ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init));
  const createWebSocket = deps?.createWebSocket ?? ((url: string) => new WebSocket(url));

  const applyStatusPayload = (payload: unknown): void => {
    const parsed = parseDesktopCompanionStatus(payload);
    if (!parsed) return;
    applyCompanionRailSide(railSideFromWindowLayout(parsed.windowLayout), true);
    emitState({ connectionState: 'connected', desktopStatus: parsed });
  };

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(LEADER_CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent) => {
        if (stopped) return;
        const msg = event.data as {
          type?: string;
          state?: {
            connectionState?: ClientConnectionState;
            desktopStatus?: DesktopCompanionStatus | null;
            livePacket?: { kind?: string; turn?: number } | null;
            liveTurn?: { turn?: number } | null;
          };
        } | null;
        if (msg?.type === 'state-sync' && msg.state) {
          const status = msg.state.desktopStatus ?? null;
          if (status?.windowLayout) {
            applyCompanionRailSide(railSideFromWindowLayout(status.windowLayout), true);
          }
          const packetTurn =
            msg.state.livePacket &&
            msg.state.livePacket.kind !== 'static' &&
            typeof msg.state.livePacket.turn === 'number' &&
            msg.state.livePacket.turn > 0
              ? msg.state.livePacket.turn
              : null;
          const memTurn =
            typeof msg.state.liveTurn?.turn === 'number' && msg.state.liveTurn.turn > 0
              ? msg.state.liveTurn.turn
              : null;
          emitState({
            connectionState: msg.state.connectionState ?? currentState.connectionState,
            desktopStatus: status ?? currentState.desktopStatus,
            liveTurnNumber: packetTurn ?? memTurn
          });
        }
      };
      channel.postMessage({ type: 'request-state' });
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
      if (currentState.connectionState !== 'connected') {
        emitState({ connectionState: 'not-installed' });
      }
      scheduleReconnect();
      return;
    }

    const wsUrl = new URL(pairing.endpoint);
    wsUrl.searchParams.set('token', pairing.token);

    try {
      const ws = createWebSocket(wsUrl.toString());
      socket = ws;
      ws.onopen = () => {
        if (stopped || socket !== ws) return;
        emitState({ connectionState: 'connected' });
      };
      ws.onmessage = (event: MessageEvent) => {
        if (stopped || typeof event.data !== 'string') return;
        try {
          const envelope = JSON.parse(event.data) as { type?: unknown; payload?: unknown };
          if (envelope.type === 'client.status') {
            applyStatusPayload(envelope.payload);
          } else if (envelope.type === 'career.packet' || envelope.type === 'training.turn') {
            const turn = extractTurnNumber(envelope.payload);
            if (turn !== null) {
              emitState({ liveTurnNumber: turn });
            }
          }
        } catch {
          return;
        }
      };
      ws.onerror = () => {
        if (socket === ws) {
          socket = null;
        }
        try {
          ws.close();
        } catch {
          return;
        }
        scheduleReconnect();
      };
      ws.onclose = () => {
        if (socket === ws) {
          socket = null;
        }
        if (currentState.connectionState === 'connected') {
          emitState({ connectionState: 'reconnecting' });
        }
        scheduleReconnect();
      };
    } catch {
      scheduleReconnect();
    }
  };

  void connectLoop();

  const sendWindowAction = (action: DesktopWindowAction): boolean => {
    const command = {
      type: 'companion.window',
      action: toDesktopWireWindowAction(action)
    };
    if (currentState.desktopStatus) {
      const next = { ...currentState.desktopStatus };
      if (
        action === 'right-half' ||
        action === 'right-third' ||
        action === 'full' ||
        action === 'beside-game' ||
        action === 'career-slot' ||
        action === 'pop-out'
      ) {
        next.windowLayout = action;
        applyCompanionRailSide(railSideFromWindowLayout(action), true);
      } else if (action === 'game-windowed') {
        next.gameDisplayMode = 'windowed';
      } else if (action === 'game-bordered-full') {
        next.gameDisplayMode = 'bordered-full';
      } else if (action === 'game-borderless') {
        next.gameDisplayMode = 'borderless';
      } else if (action === 'toggle-topmost') {
        next.alwaysOnTop = !next.alwaysOnTop;
      } else if (action === 'topmost-on') {
        next.alwaysOnTop = true;
      } else if (action === 'topmost-off') {
        next.alwaysOnTop = false;
      }
      emitState({ desktopStatus: next });
    }
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(command));
      return true;
    }
    if (channel) {
      try {
        channel.postMessage({ type: 'proxy-command', command });
        return true;
      } catch {
        return false;
      }
    }
    return false;
  };

  const stop = (): void => {
    stopped = true;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = undefined;
    }
    if (socket) {
      const activeSocket = socket;
      socket = null;
      activeSocket.onopen = null;
      activeSocket.onmessage = null;
      activeSocket.onerror = null;
      activeSocket.onclose = null;
      try {
        activeSocket.close();
      } catch {
        return;
      }
    }
    if (channel) {
      try {
        channel.close();
      } catch {
        return;
      }
      channel = null;
    }
  };

  return { sendWindowAction, stop };
}

export function startCompanionRailSync(deps?: {
  fetcher?: typeof fetch;
  createWebSocket?: (url: string) => WebSocket;
}): () => void {
  const controller = createCompanionChromeBridge(deps);
  return controller.stop;
}
