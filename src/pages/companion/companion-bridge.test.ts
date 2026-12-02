import { beforeEach, describe, expect, it, vi } from 'vitest';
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
import {
  CompanionBridgeSession,
  pairUrlFromWsEndpoint,
  parsePairingFromSearch
} from './companion-bridge.svelte';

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

  it('auto-pairs via loopback POST /pair on activate and disconnects cleanly on stop', async () => {
    const transport = new FakeTransport();
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            endpoint: 'ws://127.0.0.1:42420/ws',
            token: 'auto-paired-token',
            expiresAt: '2999-01-01T00:00:00.000Z'
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    );
    const session = new CompanionBridgeSession(transport, false, fetcher);

    expect(transport.connectCalls).toBe(0);
    expect(session.active).toBe(false);

    session.activate();
    expect(session.active).toBe(true);

    await vi.waitFor(() => expect(transport.connectCalls).toBe(1));
    expect(fetcher).toHaveBeenCalledWith(
      'http://127.0.0.1:42420/pair',
      expect.objectContaining({ method: 'POST' })
    );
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

  it('rejects non-loopback WebSocket endpoints in connect and pairUrlFromWsEndpoint', async () => {
    const transport = new FakeTransport();
    const fetcher = vi.fn(async () => new Response('{}', { status: 503 }));
    const session = new CompanionBridgeSession(transport, false, fetcher);
    session.activate();

    expect(() => pairUrlFromWsEndpoint('wss://evil.example/ws')).toThrow(
      'Pairing endpoint must stay on this device.'
    );
    await expect(
      session.connect({
        endpoint: 'wss://evil.example/ws',
        token: 'abc',
        ttlMinutes: 10
      })
    ).rejects.toThrow('Pairing endpoint must stay on this device.');
    expect(transport.connectCalls).toBe(0);
    expect(session.lastError).toContain('stay on this device');
    session.stop();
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

  it('forwards training.turn frames from transport directly to ingest without dropping turns', async () => {
    const transport = new FakeTransport();
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            endpoint: 'ws://127.0.0.1:42420/ws',
            token: 'auto-paired-token',
            expiresAt: '2999-01-01T00:00:00.000Z'
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    );
    const poster = vi.fn(async () => ({
      status: 'ok',
      skipped: false,
      inserted: 1,
      updated: 0,
      deleted: 0,
      total: 1
    }));
    const session = new CompanionBridgeSession(transport, false, fetcher, poster);
    session.setAccountId('123456789012');
    session.activate();

    await vi.waitFor(() => expect(transport.connectCalls).toBe(1));

    transport.emit({
      protocolVersion: 1,
      messageId: 'tag-1',
      sequence: 1,
      timestamp: '2026-12-02T15:00:00.000Z',
      source: 'training-tracker',
      region: 'global',
      type: 'training.turn',
      mode: 'event',
      payload: {
        capture_id: 'cap-1',
        turn: 1,
        card_id: 100101,
        scenario_id: 2,
        stats: [300, 200, 250, 150, 200]
      }
    });

    await session.flushSync();
    expect(poster).toHaveBeenCalledWith(
      '/ingest/training-run/turn',
      '123456789012',
      expect.objectContaining({ turn: 1, run_mode: 'manual', region: 'global' })
    );
    expect(session.syncUploadedCount).toBe(1);
    session.stop();
  });

  it('bounds envelope log to 25 summarized previews, tracks detectedTrainerId, and clears log on stop', async () => {
    const transport = new FakeTransport();
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            endpoint: 'ws://127.0.0.1:42420/ws',
            token: 'auto-paired-token',
            expiresAt: '2999-01-01T00:00:00.000Z'
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    );
    const session = new CompanionBridgeSession(transport, false, fetcher);
    session.activate();
    await vi.waitFor(() => expect(transport.connectCalls).toBe(1));

    const hugeString = 'x'.repeat(2000);
    for (let i = 1; i <= 30; i += 1) {
      transport.emit({
        protocolVersion: 1,
        messageId: `msg-${i}`,
        sequence: i,
        timestamp: '2026-12-02T15:00:00.000Z',
        source: 'training-tracker',
        region: 'global',
        type: 'profile.sync',
        mode: 'snapshot',
        payload: {
          account_id: '280420104509',
          blob: hugeString
        }
      });
    }

    expect(session.envelopes).toHaveLength(25);
    expect(session.envelopes[0]?.sequence).toBe(30);
    expect(session.envelopes[0]?.preview.length).toBeLessThanOrEqual(512);
    expect(session.detectedTrainerId).toBe('280420104509');

    session.stop();
    expect(session.envelopes).toHaveLength(0);
  });
});
