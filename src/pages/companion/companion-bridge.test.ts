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
  sentCommands: Array<Record<string, unknown>> = [];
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

  send(message: Record<string, unknown>): void {
    this.sentCommands.push(message);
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

  it('hands off companion token automatically, suppresses duplicate browser uploads when desktop has key, and tracks live career state', async () => {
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
    session.setAuthTokens({ companionToken: 'uma_cmp_auto_handoff', bearerToken: null });
    session.activate();
    await vi.waitFor(() => expect(transport.connectCalls).toBe(1));

    transport.emit({
      protocolVersion: 1,
      messageId: 'status-1',
      sequence: 1,
      timestamp: '2026-12-05T01:00:00.000Z',
      type: 'client.status',
      mode: 'snapshot',
      payload: {
        companion_version: '0.2.0',
        plugin_connected: true,
        upload_key: false,
        silent_mode: false,
        setup_completed: false,
        open_on_game_start: true,
        window_layout: 'right_third',
        capabilities: { local_automation: false, window_docking: true, silent_mode: true }
      }
    });

    expect(session.desktopStatus?.companionVersion).toBe('0.2.0');
    expect(session.desktopStatus?.windowLayout).toBe('right-third');
    expect(session.tokenHandedOff).toBe(true);
    expect(transport.sentCommands).toEqual([
      { type: 'companion.token', token: 'uma_cmp_auto_handoff' }
    ]);

    transport.emit({
      protocolVersion: 1,
      messageId: 'status-2',
      sequence: 2,
      timestamp: '2026-12-05T01:00:01.000Z',
      type: 'client.status',
      mode: 'event',
      payload: {
        companion_version: '0.2.0',
        plugin_connected: true,
        upload_key: true,
        silent_mode: false,
        setup_completed: false,
        open_on_game_start: true,
        window_layout: 'beside_game'
      }
    });

    expect(session.desktopHandlesUploads).toBe(true);
    expect(session.desktopStatus?.windowLayout).toBe('beside-game');

    transport.emit({
      protocolVersion: 1,
      messageId: 'turn-3',
      sequence: 3,
      timestamp: '2026-12-05T01:00:02.000Z',
      type: 'training.turn',
      mode: 'event',
      payload: {
        capture_id: 'cap-3',
        turn: 12,
        month: 6,
        card_id: 100601,
        scenario_id: 5,
        energy: 80,
        max_energy: 100,
        mood: 5,
        skill_points: 200,
        fans: 5000,
        stats: [400, 300, 350, 250, 320],
        stat_caps: [1200, 1200, 1200, 1200, 1200],
        conditions: [8],
        facilities: [],
        deck: [],
        skills: [],
        reserved_races: []
      }
    });

    transport.emit({
      protocolVersion: 1,
      messageId: 'pkt-4',
      sequence: 4,
      timestamp: '2026-12-05T01:00:03.000Z',
      type: 'career.packet',
      mode: 'snapshot',
      payload: {
        capture_id: 'cap-3',
        turn: 12,
        card_id: 100601,
        scenario_id: 5,
        fans: 5000,
        deck_ids: [30028],
        kind: 'home',
        career_static: {},
        data: { home_info: { command_info_array: [{ command_type: 1, command_id: 101 }] } }
      }
    });

    transport.emit({
      protocolVersion: 1,
      messageId: 'pkt-5',
      sequence: 5,
      timestamp: '2026-12-05T01:00:04.000Z',
      type: 'career.packet',
      mode: 'snapshot',
      payload: {
        capture_id: 'cap-3-event',
        turn: 12,
        card_id: 100601,
        scenario_id: 5,
        fans: 5000,
        deck_ids: [30028],
        kind: 'event',
        career_static: {},
        data: { unchecked_event_array: [{ story_id: 40001 }] }
      }
    });

    await session.flushSync();
    expect(poster).not.toHaveBeenCalled();
    expect(session.liveTurn?.turn).toBe(12);
    expect(session.livePacket?.turn).toBe(12);
    expect(session.livePacket?.kind).toBe('home');

    expect(
      session.updateDesktopSettings({
        silentMode: true,
        setupCompleted: true,
        windowLayout: 'right-third',
        closeWindow: true
      })
    ).toBe(true);
    expect(session.sendWindowAction('full')).toBe(true);
    expect(session.sendWindowAction('beside-game')).toBe(true);
    expect(session.sendWindowAction('open_browser')).toBe(true);
    expect(session.sendWindowAction('open-browser')).toBe(true);

    expect(transport.sentCommands.slice(1)).toEqual([
      {
        type: 'companion.settings',
        silentMode: true,
        setupCompleted: true,
        windowLayout: 'right_third',
        closeWindow: true
      },
      { type: 'companion.window', action: 'snap_full' },
      { type: 'companion.window', action: 'snap_beside_game' },
      { type: 'companion.window', action: 'open_browser' },
      { type: 'companion.window', action: 'open_browser' }
    ]);

    session.stop();
    expect(session.liveTurn).toBeNull();
    expect(session.livePacket).toBeNull();
    expect(session.desktopStatus).toBeNull();
  });

  it('tracks live career.factors, career.race_result, and veterans.delta fallback without overwriting direct factor captures', async () => {
    const transport = new FakeTransport();
    const fetcher = vi.fn(async () => new Response('{}', { status: 503 }));
    const session = new CompanionBridgeSession(transport, false, fetcher);
    session.activate();
    await session.connect({
      endpoint: 'ws://127.0.0.1:42420/ws',
      token: 'tok-factors',
      ttlMinutes: 15
    });

    transport.emit({
      protocolVersion: 1,
      messageId: 'pkt-36',
      sequence: 1,
      timestamp: '2026-12-06T01:00:00Z',
      type: 'career.packet',
      mode: 'snapshot',
      payload: {
        capture_id: 'cap-36',
        turn: 36,
        card_id: 100601,
        scenario_id: 5,
        fans: 48200,
        deck_ids: [30028],
        kind: 'home',
        career_static: {},
        data: {
          chara_info: {
            speed: 782,
            stamina: 540,
            power: 694,
            guts: 412,
            wiz: 628,
            vital: 64,
            skill_point: 540,
            fans: 48200,
            motivation: 5
          }
        }
      }
    });

    transport.emit({
      protocolVersion: 1,
      messageId: 'race-36',
      sequence: 2,
      timestamp: '2026-12-06T01:00:05Z',
      type: 'career.race_result',
      mode: 'event',
      payload: {
        capture_id: 'cap-race-36',
        turn: 36,
        program_id: 1020,
        result_rank: 1,
        stat_gains: [14, 0, 0, 0, 0],
        skill_points: 65,
        energy_delta: -15,
        fans: 22500
      }
    });

    expect(session.lastRaceResult?.program_id).toBe(1020);
    // Race result waits for the post-race turn transition (T37) so T36's prior training deltas aren't mislabeled.
    expect(session.liveTurnHistory[0]?.raceResult).toBeUndefined();

    transport.emit({
      protocolVersion: 1,
      messageId: 'pkt-37',
      sequence: 20,
      timestamp: '2026-12-06T01:00:10Z',
      type: 'career.packet',
      mode: 'snapshot',
      payload: {
        capture_id: 'cap-37',
        turn: 37,
        card_id: 100601,
        scenario_id: 5,
        fans: 70700,
        deck_ids: [30028],
        kind: 'home',
        career_static: {},
        data: {
          chara_info: {
            speed: 796,
            stamina: 540,
            power: 694,
            guts: 412,
            wiz: 628,
            vital: 49,
            skill_point: 605,
            fans: 70700,
            motivation: 5
          }
        }
      }
    });
    expect(session.liveTurnHistory[1]?.turn).toBe(37);
    expect(session.liveTurnHistory[1]?.raceResult?.resultRank).toBe(1);
    expect(session.liveTurnHistory[1]?.raceResult?.programId).toBe(1020);

    transport.emit({
      protocolVersion: 1,
      messageId: 'fac-0',
      sequence: 21,
      timestamp: '2026-12-06T01:04:50Z',
      type: 'career.factors',
      mode: 'snapshot',
      payload: {
        capture_id: 'cap-fac-0',
        trained_chara_id: 501,
        card_id: 100601,
        scenario_id: 5,
        rank_score: 18420,
        rarity: 4,
        stats: [1180, 640, 1120, 480, 760],
        aptitudes: { ground: [7, 6], distance: [3, 7, 7, 6], style: [3, 7, 7, 4] },
        factors: [401, 2201],
        candidate_factors: [],
        reroll_count: 0,
        max_reroll_count: 1,
        skill_ids: [200332],
        win_saddle_ids: [10],
        stage: 'finish'
      }
    });

    // Sparse reroll response omitting trained_chara stats/factors must merge cleanly into finish snapshot.
    transport.emit({
      protocolVersion: 1,
      messageId: 'fac-1',
      sequence: 22,
      timestamp: '2026-12-06T01:05:00Z',
      type: 'career.factors',
      mode: 'snapshot',
      payload: {
        capture_id: 'cap-fac-1',
        trained_chara_id: 0,
        card_id: 0,
        scenario_id: 1,
        rank_score: 0,
        rarity: 3,
        stats: [0, 0, 0, 0, 0],
        aptitudes: null,
        factors: [],
        candidate_factors: [103, 3202],
        reroll_count: 1,
        max_reroll_count: null,
        skill_ids: [],
        win_saddle_ids: [],
        stage: 'reroll'
      }
    });

    expect(session.liveFactors?.stage).toBe('reroll');
    expect(session.liveFactors?.stats).toEqual([1180, 640, 1120, 480, 760]);
    expect(session.liveFactors?.factors).toEqual([401, 2201]);
    expect(session.liveFactors?.candidate_factors).toEqual([103, 3202]);
    expect(session.liveFactors?.rarity).toBe(4);
    expect(session.liveFactors?.max_reroll_count).toBe(1);

    // A veterans.delta for the same trained_chara_id must not clobber the direct reroll state.
    transport.emit({
      protocolVersion: 1,
      messageId: 'vet-1',
      sequence: 4,
      timestamp: '2026-12-06T01:05:01Z',
      type: 'veterans.delta',
      mode: 'delta',
      payload: {
        upserts: [
          {
            trained_chara_id: 501,
            card_id: 100601,
            scenario_id: 5,
            rank_score: 18420,
            rarity: 4,
            speed: 1180,
            stamina: 640,
            power: 1120,
            guts: 480,
            wiz: 760,
            factor_info_array: [{ factor_id: 401, level: 1 }]
          }
        ]
      }
    });
    expect(session.liveFactors?.candidate_factors).toEqual([103, 3202]);

    // Starting a new career (turn 1 home packet) clears stale post-career factors.
    transport.emit({
      protocolVersion: 1,
      messageId: 'pkt-new',
      sequence: 5,
      timestamp: '2026-12-06T01:06:00Z',
      type: 'career.packet',
      mode: 'snapshot',
      payload: {
        capture_id: 'cap-new',
        turn: 1,
        card_id: 100101,
        scenario_id: 1,
        fans: 0,
        deck_ids: [30028],
        kind: 'home',
        career_static: {},
        data: {}
      }
    });
    expect(session.liveFactors).toBeNull();

    session.stop();
  });
});
