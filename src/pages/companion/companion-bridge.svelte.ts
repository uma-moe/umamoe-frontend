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
import {
  CompanionIngestForwarder,
  type ActiveManualRunState,
  type IngestPoster
} from './companion-ingest-forwarder';

const PAIRING_STORAGE_KEY = 'uma:companion-pairing';
const MAX_ENVELOPE_LOG = 100;
const AUTO_PAIR_TIMEOUT_MS = 2500;
const AUTO_PAIR_RETRY_MS = 4000;

export const DEFAULT_COMPANION_WS_ENDPOINT = 'ws://127.0.0.1:42420/ws';

export interface CompanionBridgeConnectInput {
  endpoint: string;
  token: string;
  ttlMinutes: number;
}

type FetchLike = typeof fetch;

export class CompanionBridgeSession {
  active = $state(false);
  connectionState = $state<ClientConnectionState>('not-installed');
  lastError = $state('');
  lastEventAt = $state<string | null>(null);
  envelopes = $state<ClientEnvelope[]>([]);
  autoSyncEnabled = $state(true);
  activeRun = $state<ActiveManualRunState | null>(null);
  syncPendingCount = $state(0);
  syncUploadedCount = $state(0);
  syncFailedCount = $state(0);
  lastSyncAt = $state<string | null>(null);
  lastSyncError = $state('');

  readonly #transport: ClientTransport;
  readonly #bridge: ClientBridge;
  readonly #fetcher: FetchLike;
  readonly #forwarder: CompanionIngestForwarder;
  #unsubscribers: Array<() => void> = [];
  #autoPairTimer: ReturnType<typeof setTimeout> | undefined;
  #pairingInFlight = false;

  constructor(
    transport?: ClientTransport,
    autoReconnect = true,
    fetcher?: FetchLike,
    poster?: IngestPoster
  ) {
    this.#transport = transport ?? new LoopbackWebSocketTransport();
    this.#bridge = new ClientBridge(this.#transport, { autoReconnect });
    this.#fetcher = fetcher ?? ((input, init) => window.fetch(input, init));
    this.#forwarder = new CompanionIngestForwarder({ poster });
  }

  setAccountId(accountId: string): void {
    this.#forwarder.setAccountId(accountId);
  }

  setAutoSyncEnabled(enabled: boolean): void {
    this.autoSyncEnabled = enabled;
    this.#forwarder.setEnabled(enabled);
  }

  finalizeActiveRun(): boolean {
    return this.#forwarder.finalizeActiveRun();
  }

  async flushSync(): Promise<void> {
    await this.#forwarder.flush();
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
      }),
      this.#transport.subscribe((envelope) => {
        this.#forwarder.ingestEnvelope(envelope);
      }),
      this.#forwarder.subscribe((snap) => {
        this.autoSyncEnabled = snap.enabled;
        this.activeRun = snap.activeRun;
        this.syncPendingCount = snap.pendingCount;
        this.syncUploadedCount = snap.uploadedCount;
        this.syncFailedCount = snap.failedCount;
        this.lastSyncAt = snap.lastUploadedAt;
        this.lastSyncError = snap.lastError;
      })
    );

    const fromUrl = parsePairingFromSearch(search);
    if (fromUrl) {
      void this.connect(fromUrl).catch(() => undefined);
      return fromUrl;
    }

    const saved = readSavedPairing();
    if (saved) {
      void this.connect(saved).catch(() => {
        if (this.active) void this.autoPair(saved.endpoint);
      });
      return saved;
    }

    void this.autoPair(DEFAULT_COMPANION_WS_ENDPOINT);
    return null;
  }

  async autoPair(endpoint = DEFAULT_COMPANION_WS_ENDPOINT): Promise<boolean> {
    if (!this.active || this.#pairingInFlight) return false;
    this.#clearAutoPairTimer();
    this.#pairingInFlight = true;
    this.lastError = '';

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AUTO_PAIR_TIMEOUT_MS);

    try {
      const pairUrl = pairUrlFromWsEndpoint(endpoint);
      const origin = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1';
      const response = await this.#fetcher(pairUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ origin }),
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error(`Pairing handshake returned HTTP ${response.status}.`);
      }

      const data = (await response.json()) as {
        endpoint?: unknown;
        token?: unknown;
        expiresAt?: unknown;
        ttlMinutes?: unknown;
      };

      const resolvedEndpoint =
        typeof data.endpoint === 'string' && data.endpoint.trim()
          ? data.endpoint.trim()
          : endpoint.trim();
      const token = typeof data.token === 'string' ? data.token.trim() : '';
      const ttlMinutes =
        typeof data.ttlMinutes === 'number' && data.ttlMinutes > 0 ? data.ttlMinutes : 15;
      const expiresAt =
        typeof data.expiresAt === 'string' && Number.isFinite(Date.parse(data.expiresAt))
          ? data.expiresAt
          : new Date(Date.now() + ttlMinutes * 60_000).toISOString();

      const descriptor: ClientConnectionDescriptor = {
        endpoint: resolvedEndpoint,
        token,
        expiresAt
      };
      validateDescriptor(descriptor);
      savePairing({ endpoint: resolvedEndpoint, token, ttlMinutes });
      await this.#bridge.connect(descriptor);
      return true;
    } catch (reason: unknown) {
      clientConnection.set('not-installed');
      if (reason instanceof Error && reason.message.includes('device')) {
        this.lastError = reason.message;
      }
      if (this.active) {
        this.#autoPairTimer = setTimeout(() => {
          void this.autoPair(endpoint);
        }, AUTO_PAIR_RETRY_MS);
      }
      return false;
    } finally {
      clearTimeout(timer);
      this.#pairingInFlight = false;
    }
  }

  async connect(input: CompanionBridgeConnectInput): Promise<void> {
    if (!this.active) this.activate();
    this.#clearAutoPairTimer();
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
    this.#clearAutoPairTimer();
    this.lastError = '';
    this.#bridge.disconnect();
  }

  requestSnapshot(): void {
    this.#bridge.requestSnapshot();
  }

  useCloudFallback(): void {
    this.#clearAutoPairTimer();
    this.lastError = '';
    this.#bridge.useCloudFallback();
  }

  clearLog(): void {
    this.envelopes = [];
    clientLastEnvelope.set(null);
  }

  stop(): void {
    this.#clearAutoPairTimer();
    if (!this.active) return;
    this.active = false;
    this.#bridge.disconnect();
    for (const unsubscribe of this.#unsubscribers) unsubscribe();
    this.#unsubscribers = [];
    this.lastError = '';
  }

  #clearAutoPairTimer(): void {
    if (this.#autoPairTimer) clearTimeout(this.#autoPairTimer);
    this.#autoPairTimer = undefined;
  }
}

export function pairUrlFromWsEndpoint(wsEndpoint: string): string {
  const parsed = new URL(wsEndpoint.trim());
  if (!['ws:', 'wss:'].includes(parsed.protocol)) {
    throw new Error('Pairing endpoint must use WebSocket transport.');
  }
  if (!['127.0.0.1', '[::1]', 'localhost'].includes(parsed.hostname)) {
    throw new Error('Pairing endpoint must stay on this device.');
  }
  const httpProtocol = parsed.protocol === 'wss:' ? 'https:' : 'http:';
  return `${httpProtocol}//${parsed.host}/pair`;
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
