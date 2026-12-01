import { beforeEach, describe, expect, it } from 'vitest';
import {
  clientConnection,
  clientLastEnvelope,
  clientLastEvent
} from '@/services/client/client-state';
import type { ClientEnvelope } from '@/services/client/generated/client-envelope';
import type {
  ClientConnectionDescriptor,
  ClientTransport,
  ClientTransportStatus
} from '@/services/client/client-types';
import { CompanionBridgeSession, parsePairingFromSearch } from './companion-bridge.svelte';

class FakeTransport implements ClientTransport {
  connectCalls = 0;
  disconnectCalls = 0;
  snapshotCalls = 0;
  envelopes = new Set<(envelope: ClientEnvelope) => void>();
  statuses = new Set<(status: ClientTransportStatus) => void>();

  async connect(_descriptor: ClientConnectionDescriptor): Promise<void> {
    this.connectCalls += 1;
    for (const listener of this.statuses) listener('open');
  }

  disconnect(): void {
    this.disconnectCalls += 1;
    for (const listener of this.statuses) listener('closed');
  }

  requestSnapshot(): void {
    this.snapshotCalls += 1;
  }

  subscribe(listener: (envelope: ClientEnvelope) => void): () => void {
    this.envelopes.add(listener);
    return () => this.envelopes.delete(listener);
  }

  subscribeStatus(listener: (status: ClientTransportStatus) => void): () => void {
    this.statuses.add(listener);
    return () => this.statuses.delete(listener);
  }

  emit(envelope: ClientEnvelope): void {
    for (const listener of this.envelopes) listener(envelope);
  }
}

describe('CompanionBridgeSession', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    clientConnection.set('not-installed');
    clientLastEnvelope.set(null);
    clientLastEvent.set(null);
  });

  it('does not connect until activated on the companion route and disconnects on stop', async () => {
    const transport = new FakeTransport();
    const session = new CompanionBridgeSession(transport, false);

    expect(transport.connectCalls).toBe(0);
    expect(session.active).toBe(false);

    session.activate();
    expect(session.active).toBe(true);
    expect(transport.connectCalls).toBe(0);

    await session.connect({
      endpoint: 'ws://127.0.0.1:42420/ws',
      token: 'dev-pairing-code',
      ttlMinutes: 15
    });
    expect(transport.connectCalls).toBe(1);
    expect(session.connectionState).toBe('connected');

    transport.emit({
      protocolVersion: 1,
      messageId: 'msg-1',
      sequence: 1,
      timestamp: '2026-12-01T21:00:00.000Z',
      type: 'client.status',
      mode: 'event',
      payload: { version: '0.1.0' }
    });
    expect(session.envelopes).toHaveLength(1);
    expect(session.envelopes[0]?.messageId).toBe('msg-1');

    session.requestSnapshot();
    expect(transport.snapshotCalls).toBe(1);

    session.stop();
    expect(session.active).toBe(false);
    expect(transport.disconnectCalls).toBe(1);
  });

  it('rejects non-loopback WebSocket endpoints', async () => {
    const transport = new FakeTransport();
    const session = new CompanionBridgeSession(transport, false);
    session.activate();

    await expect(
      session.connect({
        endpoint: 'wss://evil.example/ws',
        token: 'abc',
        ttlMinutes: 10
      })
    ).rejects.toThrow('Pairing endpoint must stay on this device.');
    expect(transport.connectCalls).toBe(0);
    expect(session.lastError).toContain('stay on this device');
  });

  it('parses pairing parameters when launched from companion deep link', () => {
    const parsed = parsePairingFromSearch('?endpoint=ws://127.0.0.1:42420/ws&token=tok123&ttl=30');
    expect(parsed).toEqual({
      endpoint: 'ws://127.0.0.1:42420/ws',
      token: 'tok123',
      ttlMinutes: 30
    });
    expect(parsePairingFromSearch('')).toBeNull();
  });
});
