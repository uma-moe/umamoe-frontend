import { ClientBridge, validateDescriptor } from '@/services/client/client-bridge';
import {
  clientConnection,
  clientLastEnvelope,
  clientLastEvent
} from '@/services/client/client-state';
import type {
  ClientConnectionDescriptor,
  ClientConnectionState,
  ClientTransport
} from '@/services/client/client-types';
import type { ClientEnvelope } from '@/services/client/generated/client-envelope';
import { LoopbackWebSocketTransport } from '@/services/client/websocket-transport';

const PAIRING_STORAGE_KEY = 'uma:companion-pairing';
const MAX_ENVELOPE_LOG = 50;

export const DEFAULT_COMPANION_WS_ENDPOINT = 'ws://127.0.0.1:42420/ws';

export interface CompanionBridgeConnectInput {
  endpoint: string;
  token: string;
  ttlMinutes: number;
}

export class CompanionBridgeSession {
  active = $state(false);
  connectionState = $state<ClientConnectionState>('not-installed');
  lastError = $state('');
  lastEventAt = $state<string | null>(null);
  envelopes = $state<ClientEnvelope[]>([]);

  readonly #transport: ClientTransport;
  readonly #bridge: ClientBridge;
  #unsubscribers: Array<() => void> = [];

  constructor(transport?: ClientTransport, autoReconnect = true) {
    this.#transport = transport ?? new LoopbackWebSocketTransport();
    this.#bridge = new ClientBridge(this.#transport, { autoReconnect });
  }

  activate(search = ''): CompanionBridgeConnectInput | null {
    if (this.active) return readSavedPairing();
    this.active = true;
    this.lastError = '';

    this.#unsubscribers.push(
      clientConnection.subscribe((value) => {
        this.connectionState = value;
      }),
      clientLastEvent.subscribe((value) => {
        this.lastEventAt = value;
      }),
      clientLastEnvelope.subscribe((envelope) => {
        if (!envelope) return;
        const alreadyLogged = this.envelopes.some(
          (item) => item.messageId === envelope.messageId && item.sequence === envelope.sequence
        );
        if (!alreadyLogged)
          this.envelopes = [envelope, ...this.envelopes].slice(0, MAX_ENVELOPE_LOG);
      })
    );

    const fromUrl = parsePairingFromSearch(search);
    if (fromUrl) {
      void this.connect(fromUrl).catch(() => undefined);
      return fromUrl;
    }

    const saved = readSavedPairing();
    if (saved) {
      void this.connect(saved).catch(() => undefined);
      return saved;
    }

    return null;
  }

  async connect(input: CompanionBridgeConnectInput): Promise<void> {
    if (!this.active) this.activate();
    this.lastError = '';

    const ttlMinutes = Math.max(1, Math.min(1440, Number(input.ttlMinutes) || 15));
    const descriptor: ClientConnectionDescriptor = {
      endpoint: input.endpoint.trim(),
      token: input.token.trim(),
      expiresAt: new Date(Date.now() + ttlMinutes * 60_000).toISOString()
    };

    try {
      validateDescriptor(descriptor);
      savePairing({ ...input, ttlMinutes });
      await this.#bridge.connect(descriptor);
    } catch (reason: unknown) {
      this.lastError =
        reason instanceof Error ? reason.message : 'Could not connect to local companion.';
      throw reason;
    }
  }

  disconnect(): void {
    this.lastError = '';
    this.#bridge.disconnect();
  }

  requestSnapshot(): void {
    this.#bridge.requestSnapshot();
  }

  useCloudFallback(): void {
    this.lastError = '';
    this.#bridge.useCloudFallback();
  }

  clearLog(): void {
    this.envelopes = [];
    clientLastEnvelope.set(null);
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.#bridge.disconnect();
    for (const unsubscribe of this.#unsubscribers) unsubscribe();
    this.#unsubscribers = [];
    this.lastError = '';
  }
}

export function parsePairingFromSearch(search: string): CompanionBridgeConnectInput | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const endpoint = params.get('endpoint')?.trim();
  const token = params.get('token')?.trim();
  if (!endpoint || !token) return null;
  const ttlRaw = Number(params.get('ttl') ?? 15);
  return {
    endpoint,
    token,
    ttlMinutes: Number.isFinite(ttlRaw) && ttlRaw > 0 ? ttlRaw : 15
  };
}

function readSavedPairing(): CompanionBridgeConnectInput | null {
  try {
    const raw = window.sessionStorage.getItem(PAIRING_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CompanionBridgeConnectInput> & { savedAt?: number };
    if (
      typeof parsed.endpoint !== 'string' ||
      typeof parsed.token !== 'string' ||
      !parsed.token.trim()
    )
      return null;
    const ttlMinutes =
      typeof parsed.ttlMinutes === 'number' && parsed.ttlMinutes > 0 ? parsed.ttlMinutes : 15;
    if (typeof parsed.savedAt === 'number' && Date.now() > parsed.savedAt + ttlMinutes * 60_000) {
      window.sessionStorage.removeItem(PAIRING_STORAGE_KEY);
      return null;
    }
    return { endpoint: parsed.endpoint, token: parsed.token, ttlMinutes };
  } catch {
    return null;
  }
}

function savePairing(input: CompanionBridgeConnectInput): void {
  try {
    window.sessionStorage.setItem(
      PAIRING_STORAGE_KEY,
      JSON.stringify({ ...input, savedAt: Date.now() })
    );
  } catch {
    /* Session storage may be disabled; pairing still works for this route mount. */
  }
}
