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
import { LoopbackWebSocketTransport } from '@/services/client/websocket-transport';
import {
  extractDetectedTrainerId,
  MAX_ENVELOPE_LOG,
  summarizeEnvelope,
  type CompanionEnvelopeSummary
} from './companion-envelope-summary';
import {
  CompanionIngestForwarder,
  writeStoredActiveRun,
  type AccountNotLinkedNotice,
  type ActiveManualRunState,
  type BatchIngestPoster,
  type IngestForwarderSnapshot,
  type IngestPoster
} from './companion-ingest-forwarder';
import type { WorkerInboundMessage, WorkerOutboundMessage } from './companion-worker';

const PAIRING_STORAGE_KEY = 'uma:companion-pairing';
const LEADER_LOCK_NAME = 'uma:companion-bridge-leader';
const LEADER_CHANNEL_NAME = 'uma:companion-bridge';
const AUTO_PAIR_TIMEOUT_MS = 2500;
const AUTO_PAIR_RETRY_MS = 4000;

export const DEFAULT_COMPANION_WS_ENDPOINT = 'ws://127.0.0.1:42420/ws';

export interface CompanionBridgeConnectInput {
  endpoint: string;
  token: string;
  ttlMinutes: number;
}

export interface CompanionAuthTokens {
  companionToken: string | null;
  bearerToken: string | null;
}

type FetchLike = typeof fetch;

export class CompanionBridgeSession {
  active = $state(false);
  connectionState = $state<ClientConnectionState>('not-installed');
  lastError = $state('');
  lastEventAt = $state<string | null>(null);
  envelopes = $state.raw<CompanionEnvelopeSummary[]>([]);
  autoSyncEnabled = $state(true);
  activeRun = $state<ActiveManualRunState | null>(null);
  detectedTrainerId = $state<string | null>(null);
  accountNotLinked = $state<AccountNotLinkedNotice | null>(null);
  sessionUnauthorized = $state(false);
  isBackgroundWorkerActive = $state(false);
  standbyOtherTab = $state(false);
  syncPendingCount = $state(0);
  syncUploadedCount = $state(0);
  syncFailedCount = $state(0);
  lastSyncAt = $state<string | null>(null);
  lastSyncError = $state('');

  readonly #transport: ClientTransport | null;
  readonly #bridge: ClientBridge | null;
  readonly #fetcher: FetchLike;
  readonly #forwarder: CompanionIngestForwarder | null;
  readonly #useWorkerMode: boolean;

  #worker: Worker | null = null;
  #leaderChannel: BroadcastChannel | null = null;
  #releaseLeaderLock: (() => void) | null = null;
  #flushCounter = 0;
  #flushWaiters = new Map<number, () => void>();
  #accountId = '';
  #authTokens: CompanionAuthTokens = { companionToken: null, bearerToken: null };
  #unsubscribers: Array<() => void> = [];
  #autoPairTimer: ReturnType<typeof setTimeout> | undefined;
  #pairingInFlight = false;
  #initialSearch = '';

  constructor(
    transport?: ClientTransport,
    autoReconnect = true,
    fetcher?: FetchLike,
    poster?: IngestPoster,
    batchPoster?: BatchIngestPoster
  ) {
    this.#fetcher = fetcher ?? ((input, init) => window.fetch(input, init));
    const canUseWorker = !transport && !poster && !batchPoster && typeof Worker !== 'undefined';
    this.#useWorkerMode = canUseWorker;

    if (canUseWorker) {
      this.#transport = null;
      this.#bridge = null;
      this.#forwarder = null;
    } else {
      this.#transport = transport ?? new LoopbackWebSocketTransport();
      this.#bridge = new ClientBridge(this.#transport, { autoReconnect });
      this.#forwarder = new CompanionIngestForwarder({
        poster,
        batchPoster,
        onSessionUnauthorized: () => {
          this.sessionUnauthorized = true;
        }
      });
    }
  }

  setAccountId(accountId: string): void {
    const clean = accountId.trim();
    this.#accountId = clean;
    this.accountNotLinked = null;

    if (this.#forwarder) {
      this.#forwarder.setAccountId(clean);
      return;
    }

    if (this.#worker) {
      this.#postToWorker({
        type: 'set-account',
        accountId: clean,
        activeRun: readStoredActiveRunFromSession(clean)
      });
    }
  }

  setAuthTokens(tokens: CompanionAuthTokens): void {
    this.#authTokens = {
      companionToken: tokens.companionToken?.trim() || null,
      bearerToken: tokens.bearerToken?.trim() || null
    };
    if (this.#authTokens.companionToken) {
      this.sessionUnauthorized = false;
    }
    this.#postToWorker({
      type: 'set-auth',
      companionToken: this.#authTokens.companionToken,
      bearerToken: this.#authTokens.bearerToken
    });
  }

  setAutoSyncEnabled(enabled: boolean): void {
    this.autoSyncEnabled = enabled;
    if (this.#forwarder) {
      this.#forwarder.setEnabled(enabled);
      return;
    }
    this.#postToWorker({ type: 'set-auto-sync', enabled });
  }

  clearAccountNotLinked(): void {
    this.accountNotLinked = null;
    if (this.#forwarder) {
      this.#forwarder.clearAccountNotLinked();
      return;
    }
    this.#postToWorker({ type: 'clear-account-not-linked' });
  }

  finalizeActiveRun(): boolean {
    if (this.#forwarder) {
      return this.#forwarder.finalizeActiveRun();
    }
    if (!this.#worker || !this.activeRun || this.activeRun.uploadedTurns.length === 0) {
      return false;
    }
    this.#postToWorker({ type: 'finalize-run' });
    return true;
  }

  async flushSync(): Promise<void> {
    if (this.#forwarder) {
      await this.#forwarder.flush();
      return;
    }
    if (!this.#worker) return;
    const requestId = ++this.#flushCounter;
    await new Promise<void>((resolve) => {
      this.#flushWaiters.set(requestId, resolve);
      this.#postToWorker({ type: 'flush', requestId });
    });
  }

  activate(search = ''): CompanionBridgeConnectInput | null {
    if (this.active) return readSavedPairing();
    this.active = true;
    this.lastError = '';
    this.#initialSearch = search;

    if (this.#useWorkerMode) {
      this.#setupLeaderChannel();
      void this.#acquireLeaderAndBoot();
      return parsePairingFromSearch(search) ?? readSavedPairing();
    }

    if (this.#transport && this.#forwarder) {
      this.#unsubscribers.push(
        clientConnection.subscribe((value) => {
          this.connectionState = value;
        }),
        clientLastEvent.subscribe((value) => {
          this.lastEventAt = value;
        }),
        this.#transport.subscribe((envelope) => {
          const detected = extractDetectedTrainerId(envelope);
          if (detected) this.detectedTrainerId = detected;
          this.#recordEnvelopeSummary(summarizeEnvelope(envelope));
          this.#forwarder?.ingestEnvelope(envelope);
          clientLastEnvelope.set(null);
        }),
        this.#forwarder.subscribe((snap) => this.#applyForwarderSnapshot(snap))
      );
    }

    return this.#startPairingFromSearchOrSaved(search);
  }

  async autoPair(endpoint = DEFAULT_COMPANION_WS_ENDPOINT): Promise<boolean> {
    if (!this.active || this.#pairingInFlight) return false;
    if (this.standbyOtherTab) return false;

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
      await this.#connectDescriptor(descriptor);
      return true;
    } catch (reason: unknown) {
      this.#setConnectionState('not-installed');
      if (reason instanceof Error && reason.message.includes('device')) {
        this.lastError = reason.message;
      }
      if (this.active && !this.standbyOtherTab) {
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
      await this.#connectDescriptor(descriptor);
    } catch (reason: unknown) {
      this.lastError =
        reason instanceof Error ? reason.message : 'Could not connect to local companion.';
      throw reason;
    }
  }

  disconnect(): void {
    this.#clearAutoPairTimer();
    this.lastError = '';
    if (this.#bridge) {
      this.#bridge.disconnect();
    } else if (this.#worker) {
      this.#postToWorker({ type: 'disconnect' });
    }
  }

  requestSnapshot(): void {
    if (this.#bridge) {
      this.#bridge.requestSnapshot();
    } else {
      this.#postToWorker({ type: 'request-snapshot' });
    }
  }

  useCloudFallback(): void {
    this.#clearAutoPairTimer();
    this.lastError = '';
    if (this.#bridge) {
      this.#bridge.useCloudFallback();
    } else {
      this.#postToWorker({ type: 'use-cloud-fallback' });
    }
  }

  clearLog(): void {
    this.envelopes = [];
    clientLastEnvelope.set(null);
  }

  stop(): void {
    this.#clearAutoPairTimer();
    if (!this.active) return;
    this.active = false;

    if (this.#bridge) {
      this.#bridge.disconnect();
    }

    for (const unsubscribe of this.#unsubscribers) unsubscribe();
    this.#unsubscribers = [];

    if (this.#worker) {
      this.#postToWorker({ type: 'disconnect' });
      this.#worker.terminate();
      this.#worker = null;
      this.isBackgroundWorkerActive = false;
    }

    for (const resolve of this.#flushWaiters.values()) resolve();
    this.#flushWaiters.clear();

    if (this.#releaseLeaderLock) {
      this.#releaseLeaderLock();
      this.#releaseLeaderLock = null;
      try {
        this.#leaderChannel?.postMessage({ type: 'leader-released' });
      } catch {
        /* BroadcastChannel may already be closing. */
      }
    }

    this.#leaderChannel?.close();
    this.#leaderChannel = null;
    this.standbyOtherTab = false;
    this.envelopes = [];
    clientLastEnvelope.set(null);
    this.lastError = '';
  }

  #startPairingFromSearchOrSaved(search: string): CompanionBridgeConnectInput | null {
    const fromUrl = parsePairingFromSearch(search);
    if (fromUrl) {
      void this.connect(fromUrl).catch(() => undefined);
      return fromUrl;
    }

    const saved = readSavedPairing();
    if (saved) {
      void this.connect(saved).catch(() => {
        if (this.active && !this.standbyOtherTab) void this.autoPair(saved.endpoint);
      });
      return saved;
    }

    void this.autoPair(DEFAULT_COMPANION_WS_ENDPOINT);
    return null;
  }

  async #connectDescriptor(descriptor: ClientConnectionDescriptor): Promise<void> {
    if (this.#bridge) {
      await this.#bridge.connect(descriptor);
      return;
    }
    this.#postToWorker({ type: 'connect', descriptor });
  }

  #setupLeaderChannel(): void {
    if (typeof BroadcastChannel === 'undefined' || this.#leaderChannel) return;
    this.#leaderChannel = new BroadcastChannel(LEADER_CHANNEL_NAME);
    this.#leaderChannel.onmessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type === 'leader-released' && this.active && this.standbyOtherTab) {
        void this.#acquireLeaderAndBoot();
      }
    };
  }

  async #acquireLeaderAndBoot(): Promise<void> {
    if (!this.active) return;

    if (typeof navigator !== 'undefined' && navigator.locks?.request) {
      await navigator.locks.request(LEADER_LOCK_NAME, { ifAvailable: true }, async (lock) => {
        if (!lock) {
          this.standbyOtherTab = true;
          this.isBackgroundWorkerActive = false;
          return;
        }

        if (!this.active) return;
        this.standbyOtherTab = false;
        this.#startWorker();

        await new Promise<void>((resolve) => {
          this.#releaseLeaderLock = resolve;
        });
      });
      return;
    }

    this.standbyOtherTab = false;
    this.#startWorker();
  }

  #startWorker(): void {
    if (this.#worker || !this.active) return;
    const worker = new Worker(new URL('./companion-worker.ts', import.meta.url), {
      type: 'module'
    });
    this.#worker = worker;
    this.isBackgroundWorkerActive = true;

    worker.onmessage = (event: MessageEvent<WorkerOutboundMessage>) => {
      const msg = event.data;
      switch (msg.type) {
        case 'connection':
          this.#setConnectionState(msg.state);
          if (msg.timestamp) {
            this.lastEventAt = msg.timestamp;
            clientLastEvent.set(msg.timestamp);
          }
          break;
        case 'envelope-summary':
          this.#recordEnvelopeSummary(msg.summary);
          this.lastEventAt = msg.summary.timestamp;
          clientLastEvent.set(msg.summary.timestamp);
          break;
        case 'detected-trainer':
          this.detectedTrainerId = msg.accountId;
          break;
        case 'sync-snapshot':
          this.#applyForwarderSnapshot(msg.snapshot);
          if (this.#accountId) {
            writeStoredActiveRun(this.#accountId, msg.snapshot.activeRun);
          }
          break;
        case 'session-unauthorized':
          this.sessionUnauthorized = true;
          break;
        case 'error':
          this.lastError = msg.message;
          break;
        case 'flushed': {
          const resolve = this.#flushWaiters.get(msg.requestId);
          if (resolve) {
            this.#flushWaiters.delete(msg.requestId);
            resolve();
          }
          break;
        }
      }
    };

    worker.onerror = (event) => {
      this.lastError = event.message || 'Companion background worker failed.';
    };

    this.#postToWorker({
      type: 'set-auth',
      companionToken: this.#authTokens.companionToken,
      bearerToken: this.#authTokens.bearerToken
    });
    this.#postToWorker({ type: 'set-auto-sync', enabled: this.autoSyncEnabled });
    if (this.#accountId) {
      this.#postToWorker({
        type: 'set-account',
        accountId: this.#accountId,
        activeRun: readStoredActiveRunFromSession(this.#accountId)
      });
    }

    this.#startPairingFromSearchOrSaved(this.#initialSearch);
  }

  #postToWorker(message: WorkerInboundMessage): void {
    this.#worker?.postMessage(message);
  }

  #setConnectionState(next: ClientConnectionState): void {
    this.connectionState = next;
    clientConnection.set(next);
  }

  #recordEnvelopeSummary(summary: CompanionEnvelopeSummary): void {
    const alreadyLogged = this.envelopes.some(
      (item) => item.messageId === summary.messageId && item.sequence === summary.sequence
    );
    if (!alreadyLogged) {
      this.envelopes = [summary, ...this.envelopes].slice(0, MAX_ENVELOPE_LOG);
    }
  }

  #applyForwarderSnapshot(snap: IngestForwarderSnapshot): void {
    this.autoSyncEnabled = snap.enabled;
    this.activeRun = snap.activeRun;
    if (snap.detectedAccountId) {
      this.detectedTrainerId = snap.detectedAccountId;
    }
    this.accountNotLinked = snap.accountNotLinked;
    this.syncPendingCount = snap.pendingCount;
    this.syncUploadedCount = snap.uploadedCount;
    this.syncFailedCount = snap.failedCount;
    this.lastSyncAt = snap.lastUploadedAt;
    this.lastSyncError = snap.lastError;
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

function readStoredActiveRunFromSession(accountId: string): ActiveManualRunState | null {
  if (!accountId || typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(`uma:companion-active-run:${accountId}`);
    return raw ? (JSON.parse(raw) as ActiveManualRunState) : null;
  } catch {
    return null;
  }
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
