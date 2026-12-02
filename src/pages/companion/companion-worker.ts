import { LoopbackWebSocketTransport } from '@/services/client/websocket-transport';
import type {
  ClientConnectionDescriptor,
  ClientConnectionState,
  ClientTransportStatus
} from '@/services/client/client-types';
import { postIngestBatchDirect } from './companion-batch-client';
import {
  extractDetectedTrainerId,
  summarizeEnvelope,
  type CompanionEnvelopeSummary
} from './companion-envelope-summary';
import {
  CompanionIngestForwarder,
  type ActiveManualRunState,
  type IngestForwarderSnapshot
} from './companion-ingest-forwarder';

export type WorkerInboundMessage =
  | { type: 'connect'; descriptor: ClientConnectionDescriptor }
  | { type: 'disconnect' }
  | { type: 'request-snapshot' }
  | { type: 'use-cloud-fallback' }
  | { type: 'set-account'; accountId: string; activeRun?: ActiveManualRunState | null }
  | { type: 'set-auto-sync'; enabled: boolean }
  | { type: 'set-auth'; companionToken: string | null; bearerToken: string | null }
  | { type: 'clear-account-not-linked' }
  | { type: 'finalize-run'; overrides?: Record<string, unknown> }
  | { type: 'flush'; requestId: number };

export type WorkerOutboundMessage =
  | { type: 'connection'; state: ClientConnectionState; timestamp?: string }
  | { type: 'envelope-summary'; summary: CompanionEnvelopeSummary }
  | { type: 'detected-trainer'; accountId: string }
  | { type: 'sync-snapshot'; snapshot: IngestForwarderSnapshot }
  | { type: 'session-unauthorized' }
  | { type: 'error'; message: string }
  | { type: 'flushed'; requestId: number };

const RECONNECT_DELAY_MS = 1200;

let companionToken: string | null = null;
let bearerToken: string | null = null;
let currentDescriptor: ClientConnectionDescriptor | null = null;
let manualDisconnect = false;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let connectingPromise: Promise<void> | null = null;

function post(message: WorkerOutboundMessage): void {
  self.postMessage(message);
}

const transport = new LoopbackWebSocketTransport();
const forwarder = new CompanionIngestForwarder({
  batchPoster: (items, accountId) =>
    postIngestBatchDirect(items, accountId, {
      companionToken,
      bearerToken
    }),
  onSessionUnauthorized: () => post({ type: 'session-unauthorized' })
});

forwarder.subscribe((snapshot) => {
  post({ type: 'sync-snapshot', snapshot });
});

transport.subscribe((envelope) => {
  forwarder.ingestEnvelope(envelope);
  const detected = extractDetectedTrainerId(envelope);
  if (detected) {
    post({ type: 'detected-trainer', accountId: detected });
  }
  post({ type: 'envelope-summary', summary: summarizeEnvelope(envelope) });
  if (
    envelope.type === 'error' &&
    !Array.isArray(envelope.payload) &&
    envelope.payload.code === 'PROTOCOL_VERSION'
  ) {
    post({ type: 'connection', state: 'version-incompatible', timestamp: envelope.timestamp });
  } else {
    post({ type: 'connection', state: 'connected', timestamp: envelope.timestamp });
  }
});

transport.subscribeStatus((status: ClientTransportStatus) => {
  if (status === 'open') {
    post({ type: 'connection', state: 'connected' });
    return;
  }
  if (status !== 'closed' || manualDisconnect) return;

  if (!currentDescriptor || Date.parse(currentDescriptor.expiresAt) <= Date.now()) {
    post({ type: 'connection', state: 'detected' });
    return;
  }

  post({ type: 'connection', state: 'reconnecting' });
  clearReconnect();
  reconnectTimer = setTimeout(() => {
    if (!currentDescriptor || manualDisconnect) return;
    void connectDescriptor(currentDescriptor).catch(() => undefined);
  }, RECONNECT_DELAY_MS);
});

function clearReconnect(): void {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = undefined;
}

async function connectDescriptor(descriptor: ClientConnectionDescriptor): Promise<void> {
  if (connectingPromise) return connectingPromise;
  currentDescriptor = descriptor;
  manualDisconnect = false;
  clearReconnect();
  post({ type: 'connection', state: 'pairing' });

  connectingPromise = transport
    .connect(descriptor)
    .then(() => post({ type: 'connection', state: 'connected' }))
    .catch((reason: unknown) => {
      const msg =
        reason instanceof Error ? reason.message : 'Could not connect to local companion.';
      post({ type: 'connection', state: 'not-installed' });
      post({ type: 'error', message: msg });
      throw reason;
    })
    .finally(() => {
      connectingPromise = null;
    });

  return connectingPromise;
}

self.onmessage = (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data;
  switch (msg.type) {
    case 'connect':
      void connectDescriptor(msg.descriptor).catch(() => undefined);
      break;
    case 'disconnect':
      manualDisconnect = true;
      clearReconnect();
      transport.disconnect();
      post({ type: 'connection', state: currentDescriptor ? 'detected' : 'not-installed' });
      break;
    case 'request-snapshot':
      transport.requestSnapshot();
      break;
    case 'use-cloud-fallback':
      manualDisconnect = true;
      clearReconnect();
      transport.disconnect();
      post({ type: 'connection', state: 'cloud-fallback' });
      break;
    case 'set-account':
      forwarder.setAccountId(msg.accountId);
      if (msg.activeRun) {
        forwarder.setActiveRun(msg.activeRun);
      }
      break;
    case 'set-auto-sync':
      forwarder.setEnabled(msg.enabled);
      break;
    case 'set-auth':
      companionToken = msg.companionToken;
      bearerToken = msg.bearerToken;
      break;
    case 'clear-account-not-linked':
      forwarder.clearAccountNotLinked();
      break;
    case 'finalize-run':
      forwarder.finalizeActiveRun(msg.overrides);
      break;
    case 'flush':
      void forwarder.flush().finally(() => {
        post({ type: 'flushed', requestId: msg.requestId });
      });
      break;
  }
};
