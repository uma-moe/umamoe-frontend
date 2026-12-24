import type { ClientEnvelope } from './generated/client-envelope';
import type {
  ClientConnectionDescriptor,
  ClientTransport,
  ClientTransportStatus
} from './client-types';

const ALLOWED_ENVELOPE_TYPES = new Set<string>([
  'client.status',
  'account.context',
  'veterans.snapshot',
  'veterans.delta',
  'race.lifecycle',
  'race.data',
  'import.progress',
  'persistence.status',
  'error',
  'training.turn',
  'training.run',
  'career.packet',
  'career.event',
  'career.event_effects',
  'career.training_select',
  'career.factors',
  'career.race_preview',
  'career.race_result',
  'career.inspiration',
  'career.phase',
  'career.pre_career',
  'career.idle_training',
  'gacha.pull',
  'profile.sync',
  'support_roster.snapshot',
  'characters.snapshot',
  'cm.result',
  'cm.race_history',
  'team_trials.match',
  'achievements.snapshot',
  'titles.snapshot'
]);

const INVENTORY_SOURCES = new Set<unknown>(['memory', 'login']);

const ARRAY_PAYLOAD_TYPES = new Set<string>([
  'support_roster.snapshot',
  'characters.snapshot',
  'titles.snapshot',
  'achievements.snapshot'
]);

export class LoopbackWebSocketTransport implements ClientTransport {
  #socket: WebSocket | null = null;
  #listeners = new Set<(envelope: ClientEnvelope) => void>();
  #statusListeners = new Set<(status: ClientTransportStatus) => void>();
  #lastSequence = -1;
  #lastSessionKey: string | null = null;

  async connect(descriptor: ClientConnectionDescriptor): Promise<void> {
    const endpoint = new URL(descriptor.endpoint);
    if (!['127.0.0.1', '[::1]', 'localhost'].includes(endpoint.hostname))
      throw new Error('Client endpoint must use a loopback host.');
    if (!['ws:', 'wss:'].includes(endpoint.protocol))
      throw new Error('Client endpoint must use WebSocket transport.');
    if (!descriptor.token.trim()) throw new Error('Pairing token is required.');
    const expiresAt = Date.parse(descriptor.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now())
      throw new Error('Pairing descriptor has expired.');
    endpoint.searchParams.set('token', descriptor.token);
    this.#closeExistingSocket();
    this.#lastSequence = -1;
    this.#lastSessionKey = null;
    await new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(endpoint);
      const timeout = globalThis.setTimeout(() => {
        socket.close();
        reject(new Error('Local client connection timed out.'));
      }, 4000);

      socket.onopen = () => {
        globalThis.clearTimeout(timeout);
        this.#socket = socket;
        this.#emitStatus('open');
        resolve();
      };

      socket.onerror = () => {
        globalThis.clearTimeout(timeout);
        this.#emitStatus('error');
        reject(new Error('Could not connect to the local client.'));
      };

      socket.onmessage = (event) => this.#receive(event.data);
      socket.onclose = () => {
        if (this.#socket === socket) this.#socket = null;
        this.#emitStatus('closed');
      };
    });
  }

  disconnect(): void {
    this.#socket?.close(1000, 'Website disconnected');
    this.#socket = null;
    this.#lastSequence = -1;
    this.#lastSessionKey = null;
  }

  requestSnapshot(): void {
    this.#lastSequence = -1;
    this.send({ type: 'snapshot.request', afterSequence: -1 });
  }

  send(message: Record<string, unknown>): void {
    if (!this.#socket || this.#socket.readyState !== WebSocket.OPEN) return;
    this.#socket.send(JSON.stringify(message));
  }

  subscribe(listener: (envelope: ClientEnvelope) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  subscribeStatus(listener: (status: ClientTransportStatus) => void): () => void {
    this.#statusListeners.add(listener);
    return () => this.#statusListeners.delete(listener);
  }

  #closeExistingSocket(): void {
    const previous = this.#socket;
    if (!previous) return;
    this.#socket = null;
    previous.onopen = null;
    previous.onerror = null;
    previous.onmessage = null;
    previous.onclose = null;
    previous.close(1000, 'Reconnecting');
  }

  #receive(raw: unknown): void {
    if (typeof raw !== 'string') return;
    let envelope: unknown;
    try {
      envelope = JSON.parse(raw);
    } catch {
      return;
    }

    if (!isClientEnvelope(envelope)) return;

    const sessionKey = extractMessageSessionKey(envelope.messageId);
    if (sessionKey && this.#lastSessionKey && sessionKey !== this.#lastSessionKey) {
      this.#lastSequence = -1;
    }
    if (sessionKey) this.#lastSessionKey = sessionKey;

    if (envelope.sequence <= this.#lastSequence) return;
    if (this.#lastSequence >= 0 && envelope.sequence !== this.#lastSequence + 1)
      this.send({ type: 'snapshot.request', afterSequence: this.#lastSequence });
    this.#lastSequence = envelope.sequence;
    for (const listener of this.#listeners) listener(envelope);
  }

  #emitStatus(status: ClientTransportStatus): void {
    for (const listener of this.#statusListeners) listener(status);
  }
}

function extractMessageSessionKey(messageId: string): string | null {
  const dashIdx = messageId.lastIndexOf('-');
  if (dashIdx <= 0) return null;
  const suffix = messageId.slice(dashIdx + 1);
  if (!/^\d+$/.test(suffix)) return null;
  return messageId.slice(0, dashIdx);
}

function isClientEnvelope(value: unknown): value is ClientEnvelope {
  if (!isRecord(value)) return false;
  if (
    value.protocolVersion !== 1 ||
    typeof value.messageId !== 'string' ||
    typeof value.timestamp !== 'string'
  )
    return false;
  if (
    typeof value.sequence !== 'number' ||
    !Number.isSafeInteger(value.sequence) ||
    value.sequence < 0
  )
    return false;
  if (typeof value.type !== 'string' || !ALLOWED_ENVELOPE_TYPES.has(value.type)) return false;
  if (typeof value.mode !== 'string' || !['snapshot', 'delta', 'event'].includes(value.mode))
    return false;
  if (value.accountRef != null && typeof value.accountRef !== 'string') return false;
  if (value.source != null && typeof value.source !== 'string') return false;
  if (value.region != null && typeof value.region !== 'string') return false;
  if (value.inventorySource != null && !INVENTORY_SOURCES.has(value.inventorySource)) return false;
  if (ARRAY_PAYLOAD_TYPES.has(value.type)) {
    return Array.isArray(value.payload) || isRecord(value.payload);
  }
  return isRecord(value.payload);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
