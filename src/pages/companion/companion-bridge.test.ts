import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
import { inspectLiveCareerPresence } from './companion-career-session';
import {
  parseDesktopCompanionStatus,
  parseLiveCareerEvent,
  parseLiveTrainingSelect
} from './companion-live-state';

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

async function connectSession(token: string) {
  const transport = new FakeTransport();
  const fetcher = vi.fn(async () => new Response('{}', { status: 503 }));
  const session = new CompanionBridgeSession(transport, false, fetcher);
  session.activate();
  await session.connect({ endpoint: 'ws://127.0.0.1:42420/ws', token, ttlMinutes: 15 });

  return { transport, session };
}

function lastTurnPacketEnvelope(messageId: string, runId: number): ClientEnvelope {
  return {
    protocolVersion: 1,
    messageId,
    sequence: 1,
    timestamp: '2026-12-16T01:00:00Z',
    type: 'career.packet',
    mode: 'snapshot',
    payload: {
      capture_id: `cap-${messageId}`,
      turn: 78,
      card_id: 100601,
      scenario_id: 5,
      kind: 'home',
      career_static: { chara_info: { single_mode_chara_id: runId } },
      data: {}
    }
  };
}

function idleResultPhaseEnvelope(
  messageId: string,
  run: { cardId: number; runId?: number }
): ClientEnvelope {
  return {
    protocolVersion: 1,
    messageId,
    sequence: 1,
    timestamp: '2026-12-25T02:39:36Z',
    type: 'career.phase',
    mode: 'snapshot',
    payload: {
      capture_id: `cap-${messageId}`,
      phase: 'pre_complete',
      view_id: 1300,
      turn: 78,
      card_id: run.cardId,
      scenario_id: 5,
      single_mode_chara_id: run.runId,
      talent_level: 5,
      skill_points: 3709,
      stats: [1270, 744, 787, 552, 772],
      aptitudes: { distance: [2, 5, 7, 7], style: [1, 7, 7, 5], ground: [7, 1] },
      skills: [{ skill_id: 100011, level: 4 }],
      skill_tips: [{ group_id: 20035, rarity: 1, level: 3 }]
    }
  };
}

function skillPurchaseEnvelope(
  messageId: string,
  run: { cardId: number; runId: number; state: number }
): ClientEnvelope {
  return {
    protocolVersion: 1,
    messageId,
    sequence: 1,
    timestamp: '2026-12-25T05:59:33Z',
    type: 'career.packet',
    mode: 'snapshot',
    payload: {
      capture_id: `cap-${messageId}`,
      turn: 78,
      card_id: run.cardId,
      scenario_id: 5,
      kind: 'home',
      career_static: { chara_info: { single_mode_chara_id: run.runId } },
      data: {
        chara_info: {
          state: run.state,
          speed: 1270,
          stamina: 744,
          power: 787,
          guts: 552,
          wiz: 772,
          skill_point: 66,
          skill_array: [
            { skill_id: 100011, level: 4 },
            { skill_id: 200352, level: 1 }
          ],
          skill_tips_array: [{ group_id: 20035, rarity: 1, level: 3 }]
        }
      }
    }
  };
}

function finishSparksEnvelope(messageId: string, cardId: number): ClientEnvelope {
  return {
    protocolVersion: 1,
    messageId,
    sequence: 1,
    timestamp: '2026-12-16T01:00:30Z',
    type: 'career.factors',
    mode: 'snapshot',
    payload: {
      capture_id: `cap-${messageId}`,
      trained_chara_id: 0,
      card_id: cardId,
      scenario_id: 5,
      rank_score: 18420,
      rarity: 5,
      stats: [1200, 800, 1000, 500, 700],
      factors: [401, 2201],
      stage: 'finish'
    }
  };
}

function veteranDeltaEnvelope(
  messageId: string,
  veteran: { card_id: number; use_type?: number }
): ClientEnvelope {
  return {
    protocolVersion: 1,
    messageId,
    sequence: 2,
    timestamp: '2026-12-16T01:01:00Z',
    type: 'veterans.delta',
    mode: 'event',
    payload: {
      veterans: [
        {
          trained_chara_id: 4098,
          scenario_id: 2,
          speed: 1146,
          stamina: 727,
          power: 767,
          guts: 601,
          wiz: 725,
          factor_info_array: [{ factor_id: 401, level: 1 }],
          ...veteran
        }
      ]
    }
  };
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

  it('connects a Umapyon with its own key and never sends it a token', async () => {
    const { transport, session } = await connectSession('tok-register');
    session.setUploadToken('uma_cmp_old');

    transport.emit({
      protocolVersion: 1,
      messageId: 'status-key',
      sequence: 1,
      timestamp: '2026-12-27T10:00:00.000Z',
      type: 'client.status',
      mode: 'snapshot',
      payload: {
        companion_version: '1.0.0',
        upload_key: false,
        installation: {
          state: 'not_connected',
          registration: { user_id: 'user-1', key: 'aa', proof: 'bb' }
        }
      }
    });

    expect(session.desktopStatus?.installation).toEqual({
      state: 'not_connected',
      userId: null,
      registration: { userId: 'user-1', key: 'aa', proof: 'bb' }
    });
    expect(session.requestRegistration('user-1')).toBe(true);
    expect(session.confirmRegistration('user-1')).toBe(true);
    expect(session.announceLinkedTrainer()).toBe(true);
    expect(transport.sentCommands).toEqual([
      { type: 'companion.register', userId: 'user-1' },
      { type: 'companion.registered', userId: 'user-1' },
      { type: 'companion.links_changed' }
    ]);
    session.stop();
  });

  it('accepts a static career start packet and the characters snapshot', async () => {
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

    const startPacket = {
      protocolVersion: 1,
      messageId: 'start-1',
      sequence: 1,
      timestamp: '2026-12-06T14:00:00.000Z',
      source: 'training-tracker',
      region: 'global',
      type: 'career.packet',
      mode: 'snapshot',
      payload: {
        capture_id: 'start-1',
        turn: 0,
        card_id: 100602,
        scenario_id: 4,
        fans: 0,
        deck_ids: [30134, 30074],
        kind: 'static',
        career_static: { schema: 'cygames.single_mode.static.v1', chara_info: {} },
        data: {}
      }
    } as const;
    transport.emit(startPacket);
    expect(session.careerSession).toEqual({ kind: 'none' });
    expect(session.livePacket?.kind).toBe('static');
    expect(session.livePacket?.card_id).toBe(100602);
    expect(session.livePacket?.deck_ids).toEqual([30134, 30074]);

    transport.emit({ ...startPacket, messageId: 'start-2', sequence: 2 });
    expect(session.livePacket?.capture_id).toBe('start-1');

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

  describe('native window opacity', () => {
    let transport: FakeTransport;
    let session: CompanionBridgeSession;

    function emitStatus(sequence: number, settings: Record<string, unknown>) {
      transport.emit({
        protocolVersion: 1,
        messageId: `status-${sequence}`,
        sequence,
        timestamp: '2026-12-05T01:00:00.000Z',
        type: 'client.status',
        mode: 'snapshot',
        payload: { companion_version: '0.2.0', ...settings }
      });
    }

    beforeEach(async () => {
      transport = new FakeTransport();
      session = new CompanionBridgeSession(transport, false);
      session.activate('?endpoint=ws://127.0.0.1:42420/ws&token=test-window&ttl=15');
      await vi.waitFor(() => expect(session.connectionState).toBe('connected'));

      return () => session.stop();
    });

    it('sends an integer percentage and waits for the applied value in client.status', () => {
      emitStatus(1, { window_opacity: 100 });

      const sent = session.updateDesktopSettings({ windowOpacity: 35 });

      expect(sent).toBe(true);
      expect(transport.sentCommands).toEqual([{ type: 'companion.settings', windowOpacity: 35 }]);
      expect(session.desktopStatus?.windowOpacity).toBe(100);

      emitStatus(2, { window_opacity: 35 });
      expect(session.desktopStatus?.windowOpacity).toBe(35);
    });

    it('keeps other settings available on clients without opacity support', () => {
      emitStatus(1, { window_layout: 'right_half' });

      expect(session.desktopStatus?.windowOpacity).toBeNull();
      expect(session.updateDesktopSettings({ windowOpacity: 75 })).toBe(false);
      expect(session.updateDesktopSettings({ windowLayout: 'right-third' })).toBe(true);
      expect(transport.sentCommands).toEqual([
        { type: 'companion.settings', windowLayout: 'right_third' }
      ]);
    });

    it('withdraws opacity control when the desktop window detaches', () => {
      emitStatus(1, { window_opacity: 73 });
      expect(session.desktopStatus?.windowOpacity).toBe(73);

      emitStatus(2, {});

      expect(session.desktopStatus?.windowOpacity).toBeNull();
      expect(session.updateDesktopSettings({ windowOpacity: 100 })).toBe(false);
      expect(transport.sentCommands).toEqual([]);
    });

    it('rejects invalid requests even on a supported window', () => {
      emitStatus(1, { window_opacity: 80 });

      for (const windowOpacity of [34, 101, 69.5, Number.NaN]) {
        expect(session.updateDesktopSettings({ windowOpacity })).toBe(false);
      }

      expect(session.desktopStatus?.windowOpacity).toBe(80);
      expect(transport.sentCommands).toEqual([]);
    });

    it.each([34, 101, 69.5, '85', null])('rejects malformed desktop opacity %j', (value) => {
      emitStatus(1, { window_opacity: value });

      expect(session.desktopStatus?.windowOpacity).toBeNull();
      expect(session.updateDesktopSettings({ windowOpacity: 100 })).toBe(false);
      expect(transport.sentCommands).toEqual([]);
    });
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

    const session = new CompanionBridgeSession(transport, false, fetcher);
    session.setUploadToken('uma_cmp_auto_handoff');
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
        companion_browser: 'auto',
        default_browser_label: 'Mozilla Firefox',
        available_browsers: [
          {
            id: 'firefox',
            label: 'Mozilla Firefox',
            kind: 'firefox',
            app_mode: false,
            is_default: true
          },
          {
            id: 'chrome',
            label: 'Google Chrome',
            kind: 'chromium',
            app_mode: true,
            is_default: false
          }
        ],
        capabilities: { local_automation: false, window_docking: true, silent_mode: true }
      }
    });

    expect(session.desktopStatus?.companionVersion).toBe('0.2.0');
    expect(session.desktopStatus?.windowLayout).toBe('right-third');
    expect(session.desktopStatus?.companionBrowser).toBe('auto');
    expect(session.desktopStatus?.defaultBrowserLabel).toBe('Mozilla Firefox');
    expect(session.desktopStatus?.availableBrowsers.map((b) => b.id)).toEqual([
      'firefox',
      'chrome'
    ]);
    expect(session.tokenHandedOff).toBe(true);
    expect(transport.sentCommands).toEqual([
      { type: 'companion.token', token: 'uma_cmp_auto_handoff' }
    ]);

    session.updateDesktopSettings({ companionBrowser: 'chrome', relaunchWindow: true });
    expect(session.desktopStatus?.companionBrowser).toBe('chrome');
    expect(transport.sentCommands.at(-1)).toEqual({
      type: 'companion.settings',
      companionBrowser: 'chrome',
      relaunchWindow: true
    });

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

    expect(session.desktopStatus?.uploadKey).toBe(true);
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
        companionBrowser: 'chrome',
        relaunchWindow: true
      },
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

  it('keeps the home packet and adds chara_info from a same-turn event packet', async () => {
    const transport = new FakeTransport();
    const fetcher = vi.fn(async () => new Response('{}', { status: 503 }));
    const session = new CompanionBridgeSession(transport, false, fetcher);
    session.activate();
    await session.connect({
      endpoint: 'ws://127.0.0.1:42420/ws',
      token: 'tok-event-vital',
      ttlMinutes: 15
    });
    const homeData = {
      chara_info: { speed: 300, vital: 40, max_vital: 100 },
      home_info: { command_info_array: [{ command_type: 1, command_id: 101 }] }
    };

    transport.emit({
      protocolVersion: 1,
      messageId: 'pkt-home',
      sequence: 1,
      timestamp: '2026-12-16T01:00:00.000Z',
      type: 'career.packet',
      mode: 'snapshot',
      payload: {
        capture_id: 'cap-home',
        turn: 20,
        card_id: 100601,
        scenario_id: 5,
        kind: 'home',
        career_static: {},
        data: homeData
      }
    });
    transport.emit({
      protocolVersion: 1,
      messageId: 'pkt-event',
      sequence: 2,
      timestamp: '2026-12-16T01:00:05.000Z',
      type: 'career.packet',
      mode: 'snapshot',
      payload: {
        capture_id: 'cap-event',
        turn: 20,
        card_id: 100601,
        scenario_id: 5,
        kind: 'event',
        career_static: {},
        data: { chara_info: { speed: 300, vital: 70, max_vital: 100 } }
      }
    });

    expect(session.livePacket).toMatchObject({
      capture_id: 'cap-home',
      kind: 'home',
      data: homeData,
      event_chara_info: { vital: 70 }
    });
    expect(session.livePacketAt).toBe('2026-12-16T01:00:05.000Z');
    session.stop();
  });

  it('tracks live career.factors and career.race_result until a new career starts', async () => {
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
            succession_chara_array: [
              { position_id: 10, card_id: 100201, factor_id_array: [2003301] }
            ],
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
    expect(session.liveFactors?.lineage).toEqual([
      { positionId: 10, cardId: 100201, factors: [2003301] }
    ]);
    expect(session.liveFactors?.rarity).toBe(4);
    expect(session.liveFactors?.max_reroll_count).toBe(1);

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

  it('fills a sparse career.factors from the latest packet instead of an older training.turn', async () => {
    const transport = new FakeTransport();
    const fetcher = vi.fn(async () => new Response('{}', { status: 503 }));
    const session = new CompanionBridgeSession(transport, false, fetcher);
    session.activate();
    await session.connect({
      endpoint: 'ws://127.0.0.1:42420/ws',
      token: 'tok-sparse-factors',
      ttlMinutes: 15
    });
    const emit = (
      type: ClientEnvelope['type'],
      sequence: number,
      payload: Record<string, unknown>
    ) => {
      transport.emit({
        protocolVersion: 1,
        messageId: `sparse-${sequence}`,
        sequence,
        timestamp: '2026-12-16T01:00:00Z',
        type,
        mode: 'snapshot',
        payload: { capture_id: `cap-${sequence}`, card_id: 100601, scenario_id: 5, ...payload }
      });
    };
    const finalStats = { speed: 1200, stamina: 800, power: 1000, guts: 500, wiz: 700 };

    emit('training.turn', 1, {
      turn: 77,
      stats: [1100, 700, 900, 400, 600],
      skills: [{ skill_id: 200331, level: 1 }]
    });
    emit('career.packet', 2, {
      turn: 77,
      kind: 'home',
      data: { chara_info: finalStats, race_history: [], win_saddle_id_array: [11, 12] }
    });
    emit('career.packet', 3, {
      turn: 78,
      kind: 'home',
      data: {
        chara_info: { ...finalStats, skill_array: [{ skill_id: 200331 }, { skill_id: 200532 }] }
      }
    });
    emit('career.factors', 4, {
      card_id: 0,
      scenario_id: 0,
      rank_score: 18420,
      stats: [0, 0, 0, 0, 0],
      factors: [401, 2201],
      skill_ids: [],
      win_saddle_ids: [],
      stage: 'finish'
    });

    expect(session.liveFactors).toMatchObject({
      card_id: 100601,
      scenario_id: 5,
      stats: [1200, 800, 1000, 500, 700],
      skill_ids: [200331, 200532],
      win_saddle_ids: [11, 12]
    });

    session.stop();
  });

  it('clears the live career and its sparks when veterans.delta adds its card', async () => {
    const transport = new FakeTransport();
    const fetcher = vi.fn(async () => new Response('{}', { status: 503 }));
    const session = new CompanionBridgeSession(transport, false, fetcher);
    expect(session.careerSession).toEqual({ kind: 'none' });
    session.activate();
    await session.connect({
      endpoint: 'ws://127.0.0.1:42420/ws',
      token: 'tok-career-end',
      ttlMinutes: 15
    });
    const homePacket = (messageId: string, turn: number): ClientEnvelope => ({
      protocolVersion: 1,
      messageId,
      sequence: 1,
      timestamp: '2026-12-16T01:00:00Z',
      type: 'career.packet',
      mode: 'snapshot',
      payload: {
        capture_id: `cap-${messageId}`,
        turn,
        card_id: 100601,
        scenario_id: 5,
        fans: 0,
        deck_ids: [],
        kind: 'home',
        career_static: {},
        data: {}
      }
    });

    transport.emit(homePacket('final-turn', 78));
    transport.emit(finishSparksEnvelope('final-sparks', 100601));
    expect(session.liveFactors?.card_id).toBe(100601);
    expect(session.careerSession).toEqual({ kind: 'none' });

    transport.emit({
      protocolVersion: 1,
      messageId: 'vet-finish',
      sequence: 2,
      timestamp: '2026-12-16T01:01:00Z',
      type: 'veterans.delta',
      mode: 'delta',
      payload: {
        veterans: [
          {
            trained_chara_id: 777,
            card_id: 100601,
            scenario_id: 5,
            speed: 1200,
            stamina: 800,
            power: 1000,
            guts: 500,
            wiz: 700,
            factor_info_array: [{ factor_id: 401, level: 1 }]
          }
        ]
      }
    });

    expect(session.livePacket).toBeNull();
    expect(session.livePhase).toBeNull();
    expect(session.liveFactors).toBeNull();
    expect(session.careerSession).toMatchObject({ kind: 'finished', finishedCardId: 100601 });

    transport.emit(homePacket('late-home', 78));
    transport.emit({
      protocolVersion: 1,
      messageId: 'late-turn',
      sequence: 3,
      timestamp: '2026-12-16T01:01:01Z',
      type: 'training.turn',
      mode: 'snapshot',
      payload: { capture_id: 'late-turn', turn: 78, card_id: 100601, scenario_id: 5 }
    });
    transport.emit({
      protocolVersion: 1,
      messageId: 'late-event',
      sequence: 4,
      timestamp: '2026-12-16T01:01:02Z',
      type: 'career.event',
      mode: 'event',
      payload: { capture_id: 'late-event', story_id: 501001, choice_count: 2 }
    });
    transport.emit({
      protocolVersion: 1,
      messageId: 'late-phase',
      sequence: 5,
      timestamp: '2026-12-16T01:01:03Z',
      type: 'career.phase',
      mode: 'event',
      payload: { capture_id: 'late-phase', phase: 'complete', turn: 78, card_id: 100601 }
    });

    expect(session.livePacket).toBeNull();
    expect(session.liveTurn).toBeNull();
    expect(session.liveEvent).toBeNull();
    expect(session.livePhase).toBeNull();
    expect(session.careerSession).toMatchObject({ kind: 'finished', finishedCardId: 100601 });

    transport.emit(homePacket('next-career', 1));
    expect(session.livePacket?.turn).toBe(1);
    expect(session.liveFactors).toBeNull();
    expect(session.careerSession).toEqual({ kind: 'none' });

    session.stop();
    expect(session.careerSession).toEqual({ kind: 'none' });
  });

  it('shows a second idle run of the same trainee and still rejects late frames of the first', async () => {
    const { transport, session } = await connectSession('tok-back-to-back');
    transport.emit(lastTurnPacketEnvelope('first-run', 1720));
    transport.emit(veteranDeltaEnvelope('first-finish', { card_id: 100601 }));

    transport.emit(lastTurnPacketEnvelope('first-late', 1720));
    expect(session.livePacket).toBeNull();

    transport.emit(lastTurnPacketEnvelope('second-run', 1721));
    expect(session.livePacket?.capture_id).toBe('cap-second-run');
    expect(session.careerSession).toEqual({ kind: 'none' });

    transport.emit(veteranDeltaEnvelope('second-finish', { card_id: 100601 }));
    expect(session.livePacket).toBeNull();
    session.stop();
  });

  it('opens a live career from an idle result and closes it when the trainee is finished', async () => {
    const { transport, session } = await connectSession('tok-idle-result');

    transport.emit(idleResultPhaseEnvelope('idle-result', { cardId: 100101, runId: 1727 }));

    expect(session.livePacket).toBeNull();
    expect(session.liveTurn).toBeNull();
    expect(inspectLiveCareerPresence(session)).toEqual({
      hasModel: true,
      hasActivity: true,
      turnNumber: 78
    });
    expect(session.liveSkillShopOverlay).toMatchObject({
      talent_level: 5,
      skill_points: 3709,
      aptitudes: { distance: [2, 5, 7, 7], style: [1, 7, 7, 5], ground: [7, 1] }
    });

    transport.emit(veteranDeltaEnvelope('idle-finish', { card_id: 100101 }));

    expect(inspectLiveCareerPresence(session).hasModel).toBe(false);
    session.stop();
  });

  it('opens a second idle result of the same trainee but not late phases of the first', async () => {
    const { transport, session } = await connectSession('tok-idle-back-to-back');
    transport.emit(idleResultPhaseEnvelope('first-result', { cardId: 100101, runId: 1727 }));
    transport.emit(veteranDeltaEnvelope('first-finish', { card_id: 100101 }));

    transport.emit(idleResultPhaseEnvelope('first-late', { cardId: 100101, runId: 1727 }));
    expect(session.livePhase).toBeNull();

    transport.emit(idleResultPhaseEnvelope('second-result', { cardId: 100101, runId: 1728 }));
    expect(session.livePhase?.capture_id).toBe('cap-second-result');
    expect(session.careerSession).toEqual({ kind: 'none' });
    session.stop();
  });

  it('keeps the final skill shop open after a purchase and shows what is left to buy', async () => {
    const { transport, session } = await connectSession('tok-final-purchase');
    const run = { cardId: 100101, runId: 1728 };
    transport.emit(idleResultPhaseEnvelope('idle-result', run));

    transport.emit(skillPurchaseEnvelope('purchase', { ...run, state: 3 }));

    expect(session.livePhase?.phase).toBe('pre_complete');
    expect(session.liveSkillShopOverlay).toMatchObject({
      skill_points: 66,
      skills: [
        { skill_id: 100011, level: 4 },
        { skill_id: 200352, level: 1 }
      ]
    });
    session.stop();
  });

  it('closes the skill shop on a home packet while training goes on or from another run', async () => {
    const { transport, session } = await connectSession('tok-shop-closes');
    const run = { cardId: 100101, runId: 1728 };

    transport.emit(idleResultPhaseEnvelope('before-training', run));
    transport.emit(skillPurchaseEnvelope('still-training', { ...run, state: 0 }));
    expect(session.livePhase).toBeNull();

    transport.emit(idleResultPhaseEnvelope('before-other-run', run));
    transport.emit(skillPurchaseEnvelope('other-run', { ...run, runId: 1729, state: 3 }));
    expect(session.livePhase).toBeNull();
    session.stop();
  });

  it('replaces an unfinished earlier run when an idle result arrives', async () => {
    const { transport, session } = await connectSession('tok-idle-replaces');
    transport.emit(lastTurnPacketEnvelope('same-trainee', 1720));
    transport.emit(finishSparksEnvelope('same-trainee-sparks', 100601));

    transport.emit(idleResultPhaseEnvelope('same-trainee-idle', { cardId: 100601, runId: 1721 }));
    expect(session.livePacket).toBeNull();
    expect(session.liveFactors).toBeNull();
    expect(session.livePhase?.single_mode_chara_id).toBe(1721);

    transport.emit(lastTurnPacketEnvelope('skills-bought', 1721));
    transport.emit(idleResultPhaseEnvelope('other-trainee-idle', { cardId: 100101 }));
    expect(session.livePacket).toBeNull();
    expect(session.liveSkillShopOverlay?.card_id).toBe(100101);
    session.stop();
  });

  it('ignores a borrowed parent that arrives as the only new veteran', async () => {
    const { transport, session } = await connectSession('tok-borrowed-parent');

    transport.emit(veteranDeltaEnvelope('borrowed', { card_id: 106801, use_type: 1 }));

    expect(session.liveFactors).toBeNull();
    session.stop();
  });

  it('clears sparks that arrived without a live career once their veteran is added', async () => {
    const { transport, session } = await connectSession('tok-sparks-only');
    transport.emit(finishSparksEnvelope('sparks-only', 100601));
    expect(session.liveFactors?.card_id).toBe(100601);

    transport.emit(veteranDeltaEnvelope('sparks-only-finish', { card_id: 100601 }));

    expect(session.liveFactors).toBeNull();
    session.stop();
  });

  it('tracks career.training_select, merges enriched career.event metadata, clears dismissed events, and parses Discord preview metadata', async () => {
    const transport = new FakeTransport();
    const fetcher = vi.fn(async () => new Response('{}', { status: 503 }));
    const session = new CompanionBridgeSession(transport, false, fetcher);
    session.activate();
    await session.connect({
      endpoint: 'ws://127.0.0.1:42420/ws',
      token: 'tok-ui-state',
      ttlMinutes: 15
    });

    transport.emit({
      protocolVersion: 1,
      messageId: 'status-discord',
      sequence: 1,
      timestamp: '2026-12-06T12:00:00Z',
      type: 'client.status',
      mode: 'snapshot',
      payload: {
        companion_version: '0.2.0',
        plugin_connected: true,
        discord_rpc: true,
        discord_rpc_connected: true,
        discord_rpc_details: 'Oguri Cap | Classic Sep Late (T42/78)',
        discord_rpc_state: 'UG 19,840 | 1100/820/950/560/880 | 1,240 SP',
        discord_rpc_image: 'https://uma.moe/assets/uma/100601.webp',
        discord_rpc_large_text: 'Grandmasters | Oguri Cap | Turn 42/78',
        discord_rpc_small_image: 'https://uma.moe/logo.webp',
        discord_rpc_small_text: 'uma.moe Companion',
        discord_rpc_started_at: 1796574000,
        discord_rpc_buttons: [
          { label: 'View Trainer Profile', url: 'https://uma.moe/profile/123456789' },
          { label: 'uma.moe Companion', url: 'https://uma.moe/companion' }
        ]
      }
    });

    expect(session.desktopStatus?.discordRpcLargeText).toBe(
      'Grandmasters | Oguri Cap | Turn 42/78'
    );
    expect(session.desktopStatus?.discordRpcSmallImage).toBe('https://uma.moe/logo.webp');
    expect(session.desktopStatus?.discordRpcSmallText).toBe('uma.moe Companion');
    expect(session.desktopStatus?.discordRpcStartedAt).toBe(1796574000);
    expect(session.desktopStatus?.discordRpcButtons).toEqual([
      { label: 'View Trainer Profile', url: 'https://uma.moe/profile/123456789' },
      { label: 'uma.moe Companion', url: 'https://uma.moe/companion' }
    ]);

    transport.emit({
      protocolVersion: 1,
      messageId: 'sel-1',
      sequence: 2,
      timestamp: '2026-12-06T12:00:01Z',
      type: 'career.training_select',
      mode: 'event',
      payload: {
        in_training: true,
        command_id: 102,
        facility: 2
      }
    });
    expect(session.liveTrainingSelect).toEqual({
      in_training: true,
      command_id: 102,
      facility: 2,
      hovered_command_id: null,
      hovered_facility: null
    });

    transport.emit({
      protocolVersion: 1,
      messageId: 'sel-hover',
      sequence: 2.2,
      timestamp: '2026-12-06T12:00:01.2Z',
      type: 'career.training_select',
      mode: 'event',
      payload: {
        in_training: true,
        command_id: 102,
        facility: 2,
        hovered_command_id: 106,
        hovered_facility: 4
      }
    });
    expect(session.liveTrainingSelect).toEqual({
      in_training: true,
      command_id: 102,
      facility: 2,
      hovered_command_id: 106,
      hovered_facility: 4
    });

    transport.emit({
      protocolVersion: 1,
      messageId: 'sel-hover-oob',
      sequence: 2.3,
      timestamp: '2026-12-06T12:00:01.3Z',
      type: 'career.training_select',
      mode: 'event',
      payload: {
        in_training: true,
        command_id: 102,
        facility: 2,
        hovered_command_id: -5,
        hovered_facility: 5
      }
    });
    expect(session.liveTrainingSelect).toEqual({
      in_training: true,
      command_id: 102,
      facility: 2,
      hovered_command_id: null,
      hovered_facility: null
    });

    transport.emit({
      protocolVersion: 1,
      messageId: 'sel-out',
      sequence: 2.5,
      timestamp: '2026-12-06T12:00:01.5Z',
      type: 'career.training_select',
      mode: 'event',
      payload: {
        in_training: false,
        command_id: 102,
        facility: 2,
        hovered_command_id: 106,
        hovered_facility: 4
      }
    });
    expect(session.liveTrainingSelect).toEqual({
      in_training: false,
      command_id: 0,
      facility: null,
      hovered_command_id: null,
      hovered_facility: null
    });

    transport.emit({
      protocolVersion: 1,
      messageId: 'sel-back',
      sequence: 2.7,
      timestamp: '2026-12-06T12:00:01.7Z',
      type: 'career.training_select',
      mode: 'event',
      payload: {
        in_training: true,
        command_id: 101,
        facility: 0
      }
    });
    expect(session.liveTrainingSelect?.facility).toBe(0);

    transport.emit({
      protocolVersion: 1,
      messageId: 'ev-http',
      sequence: 3,
      timestamp: '2026-12-06T12:00:02Z',
      type: 'career.event',
      mode: 'event',
      payload: {
        capture_id: 'cap-ev-1',
        story_id: 830028001,
        event_id: 7001,
        chara_id: 1006,
        support_card_id: 30028,
        choice_count: 2,
        choice_numbers: [1, 2],
        turn: 42,
        scenario_id: 5
      }
    });
    transport.emit({
      protocolVersion: 1,
      messageId: 'ev-fx',
      sequence: 4,
      timestamp: '2026-12-06T12:00:02Z',
      type: 'career.event_effects',
      mode: 'event',
      payload: {
        story_id: 830028001,
        cached: false,
        choices: [
          {
            choice_number: 1,
            branches: [
              {
                branch_index: 0,
                gains: [
                  { display_id: 10, effect_value_0: 15, effect_value_1: 0, effect_value_2: 0 }
                ]
              }
            ]
          }
        ]
      }
    });
    transport.emit({
      protocolVersion: 1,
      messageId: 'ev-ui',
      sequence: 5,
      timestamp: '2026-12-06T12:00:03Z',
      type: 'career.event',
      mode: 'event',
      payload: {
        capture_id: 'ui-story-830028001',
        story_id: 830028001,
        event_id: 7001,
        choice_count: 2,
        choice_numbers: [1, 2],
        choices: [
          { choice_number: 1, label: 'Push <i>harder</i>', prediction_mark: 1 },
          { choice_number: 2, label: 'Take a breather', prediction_mark: 2 }
        ]
      }
    });

    expect(session.liveEvent?.support_card_id).toBe(30028);
    expect(session.liveEvent?.chara_id).toBe(1006);
    expect(session.liveEvent?.hovered_choice_number).toBeNull();
    expect(session.liveEvent?.choices).toEqual([
      { choice_number: 1, label: 'Push harder', prediction_mark: 1 },
      { choice_number: 2, label: 'Take a breather', prediction_mark: 2 }
    ]);
    expect(session.liveEventEffects?.story_id).toBe(830028001);
    expect(session.liveEventEffects?.choices[0]?.branches[0]?.gains[0]?.effect_value_0).toBe(15);

    transport.emit({
      protocolVersion: 1,
      messageId: 'ev-ui-hover-1',
      sequence: 5.1,
      timestamp: '2026-12-06T12:00:03.2Z',
      type: 'career.event',
      mode: 'event',
      payload: {
        capture_id: 'ui-story-830028001-h1',
        story_id: 830028001,
        event_id: 7001,
        choice_count: 2,
        choice_numbers: [1, 2],
        hovered_choice_number: 1
      }
    });
    expect(session.liveEvent?.hovered_choice_number).toBe(1);
    expect(session.liveEvent?.choices).toHaveLength(2);
    expect(session.liveEventEffects?.story_id).toBe(830028001);

    transport.emit({
      protocolVersion: 1,
      messageId: 'ev-ui-hover-clear',
      sequence: 5.2,
      timestamp: '2026-12-06T12:00:03.4Z',
      type: 'career.event',
      mode: 'event',
      payload: {
        capture_id: 'ui-story-830028001-h0',
        story_id: 830028001,
        event_id: 7001,
        choice_count: 2,
        choice_numbers: [1, 2],
        hovered_choice_number: 0
      }
    });
    expect(session.liveEvent?.hovered_choice_number).toBeNull();
    expect(session.liveEventEffects?.story_id).toBe(830028001);

    transport.emit({
      protocolVersion: 1,
      messageId: 'ev-clear',
      sequence: 6,
      timestamp: '2026-12-06T12:00:04Z',
      type: 'career.event',
      mode: 'event',
      payload: {
        story_id: 0,
        choice_count: 0,
        cleared: true
      }
    });
    expect(session.liveEvent).toBeNull();
    expect(session.liveEventEffects).toBeNull();

    transport.emit({
      protocolVersion: 1,
      messageId: 'pkt-home-clear-sel',
      sequence: 7,
      timestamp: '2026-12-06T12:00:05Z',
      type: 'career.packet',
      mode: 'snapshot',
      payload: {
        capture_id: 'cap-home-43',
        turn: 43,
        card_id: 100601,
        scenario_id: 5,
        fans: 50000,
        deck_ids: [30028],
        kind: 'home',
        career_static: {},
        data: {}
      }
    });
    expect(session.liveTrainingSelect).toBeNull();

    session.stop();
  });

  it('normalizes hovered training and event choice fields across live-state parsers', () => {
    const mkEnv = (
      type: ClientEnvelope['type'],
      payload: Record<string, unknown>
    ): ClientEnvelope => ({
      protocolVersion: 1,
      messageId: 'hover-test-1',
      sequence: 1,
      timestamp: '2026-12-07T03:00:00Z',
      type,
      mode: 'event',
      payload
    });

    expect(
      parseLiveTrainingSelect(
        mkEnv('career.training_select', {
          in_training: true,
          command_id: 101,
          facility: 0,
          hovered_command_id: 105.9,
          hovered_facility: 1.8
        })
      )
    ).toEqual({
      in_training: true,
      command_id: 101,
      facility: 0,
      hovered_command_id: 105,
      hovered_facility: 1
    });

    expect(
      parseLiveTrainingSelect(
        mkEnv('career.training_select', {
          in_training: false,
          command_id: 101,
          facility: 0,
          hovered_command_id: 105,
          hovered_facility: 1
        })
      )
    ).toEqual({
      in_training: false,
      command_id: 0,
      facility: null,
      hovered_command_id: null,
      hovered_facility: null
    });

    expect(
      parseLiveTrainingSelect(
        mkEnv('career.training_select', {
          in_training: true,
          command_id: 0,
          facility: -1,
          hovered_command_id: Number.NaN,
          hovered_facility: 5
        })
      )
    ).toEqual({
      in_training: true,
      command_id: 0,
      facility: null,
      hovered_command_id: null,
      hovered_facility: null
    });

    expect(
      parseLiveCareerEvent(
        mkEnv('career.event', {
          story_id: 830028001,
          event_id: 7001,
          choice_count: 2,
          choice_numbers: [1, 2],
          hovered_choice_number: 2.4
        })
      )?.hovered_choice_number
    ).toBe(2);

    expect(
      parseLiveCareerEvent(
        mkEnv('career.event', {
          story_id: 830028001,
          event_id: 7001,
          choice_count: 2,
          choice_numbers: [1, 2],
          hovered_choice_number: -1
        })
      )?.hovered_choice_number
    ).toBeNull();
  });

  it('tracks career.inspiration, history aptitudes/skillTips, and career.phase skill shop overlay', async () => {
    const transport = new FakeTransport();
    const fetcher = vi.fn(async () => new Response('{}', { status: 503 }));
    const session = new CompanionBridgeSession(transport, false, fetcher);
    session.activate();
    await session.connect({
      endpoint: 'ws://127.0.0.1:42420/ws',
      token: 'tok-r6',
      ttlMinutes: 15
    });

    transport.emit({
      protocolVersion: 1,
      messageId: 'pkt-t30',
      sequence: 1,
      timestamp: '2026-12-07T10:00:00Z',
      type: 'career.packet',
      mode: 'snapshot',
      payload: {
        capture_id: 'cap-30',
        turn: 30,
        card_id: 100601,
        scenario_id: 5,
        fans: 24000,
        deck_ids: [30028],
        kind: 'home',
        career_static: {},
        data: {
          chara_info: {
            speed: 520,
            stamina: 380,
            power: 460,
            guts: 290,
            wiz: 410,
            vital: 70,
            skill_point: 310,
            fans: 24000,
            motivation: 4,
            proper_ground_turf: 7,
            proper_ground_dirt: 6,
            proper_distance_short: 3,
            proper_distance_mile: 7,
            proper_distance_middle: 7,
            proper_distance_long: 6,
            proper_running_style_nige: 3,
            proper_running_style_senko: 7,
            proper_running_style_sashi: 7,
            proper_running_style_oikomi: 4,
            skill_tips_array: [{ group_id: 20033, rarity: 1, level: 1 }]
          }
        }
      }
    });

    expect(session.liveTurnHistory[0]?.aptitudes?.distance[1]).toBe(7);
    expect(session.liveTurnHistory[0]?.skillTips).toEqual([
      { group_id: 20033, rarity: 1, level: 1 }
    ]);

    transport.emit({
      protocolVersion: 1,
      messageId: 'insp-31',
      sequence: 2,
      timestamp: '2026-12-07T10:01:00Z',
      type: 'career.inspiration',
      mode: 'event',
      payload: {
        capture_id: 'cap-insp-31',
        turn: 31,
        card_id: 100601,
        scenario_id: 5,
        factors: [
          { factor_id: 103, position_id: 1, chara_id: 100101, level: 3 },
          { factor_id: 3202, position_id: 2, chara_id: 100201, level: 2 }
        ],
        stats: [555, 392, 480, 298, 422],
        aptitudes: {
          ground: [7, 6],
          distance: [3, 8, 7, 6],
          style: [3, 7, 7, 4]
        },
        skill_tips: [
          { group_id: 20033, rarity: 1, level: 3 },
          { group_id: 20013, rarity: 1, level: 2 }
        ]
      }
    });

    expect(session.inspirationEventsByTurn.get(31)?.factors).toHaveLength(2);
    expect(session.inspirationEventsByTurn.get(31)?.aptitudes?.distance[1]).toBe(8);

    transport.emit({
      protocolVersion: 1,
      messageId: 'turn-78',
      sequence: 3,
      timestamp: '2026-12-07T10:10:00Z',
      type: 'training.turn',
      mode: 'event',
      payload: {
        capture_id: 'cap-78',
        turn: 78,
        month: 12,
        card_id: 100601,
        scenario_id: 5,
        energy: 50,
        max_energy: 100,
        mood: 5,
        skill_points: 1120,
        fans: 280000,
        stats: [1200, 720, 1140, 520, 840],
        stat_caps: [1600, 1200, 1400, 1200, 1300],
        conditions: [7],
        facilities: [],
        deck: [],
        skills: [{ skill_id: 100061, level: 3 }],
        reserved_races: []
      }
    });

    transport.emit({
      protocolVersion: 1,
      messageId: 'phase-pre',
      sequence: 4,
      timestamp: '2026-12-07T10:11:00Z',
      type: 'career.phase',
      mode: 'snapshot',
      payload: {
        capture_id: 'cap-pre',
        phase: 'pre_complete',
        view_id: 1300,
        turn: 78,
        card_id: 100601,
        scenario_id: 5,
        skill_points: 1120,
        stats: [1250, 770, 1190, 570, 890],
        skills: [
          { skill_id: 100061, level: 3 },
          { skill_id: 200331, level: 1 }
        ],
        skill_tips: [{ group_id: 20035, rarity: 1, level: 3 }]
      }
    });

    expect(session.livePhase?.phase).toBe('pre_complete');
    expect(session.liveSkillShopOverlay?.skill_points).toBe(1120);
    expect(session.liveSkillShopOverlay?.skills).toHaveLength(2);
    expect(session.liveTurn?.skill_points).toBe(1120);
    expect(session.liveTurn?.skills).toHaveLength(2);

    // View-only phase change into skills_shop must keep existing skill shop overlay data.
    transport.emit({
      protocolVersion: 1,
      messageId: 'phase-shop-view',
      sequence: 5,
      timestamp: '2026-12-07T10:11:05Z',
      type: 'career.phase',
      mode: 'snapshot',
      payload: {
        capture_id: 'cap-view',
        phase: 'skills_shop',
        view_id: 1400,
        turn: 78,
        card_id: 100601,
        scenario_id: 5,
        skill_points: null,
        stats: null,
        skills: [],
        skill_tips: []
      }
    });

    expect(session.livePhase?.phase).toBe('skills_shop');
    expect(session.liveSkillShopOverlay?.skill_points).toBe(1120);

    // Buying a skill updates SP and clears consumed tip.
    transport.emit({
      protocolVersion: 1,
      messageId: 'phase-shop-buy',
      sequence: 6,
      timestamp: '2026-12-07T10:11:10Z',
      type: 'career.phase',
      mode: 'snapshot',
      payload: {
        capture_id: 'cap-buy',
        phase: 'skills_shop',
        view_id: 1400,
        turn: 78,
        card_id: 100601,
        scenario_id: 5,
        skill_points: 940,
        stats: [1250, 770, 1190, 570, 890],
        skills: [
          { skill_id: 100061, level: 3 },
          { skill_id: 200331, level: 1 },
          { skill_id: 200352, level: 1 }
        ],
        skill_tips: []
      }
    });

    expect(session.liveSkillShopOverlay?.skill_points).toBe(940);
    expect(session.liveSkillShopOverlay?.skills).toHaveLength(3);
    expect(session.liveSkillShopOverlay?.skill_tips).toEqual([]);

    // Training phase clears the skill shop overlay.
    transport.emit({
      protocolVersion: 1,
      messageId: 'phase-training',
      sequence: 7,
      timestamp: '2026-12-07T10:11:15Z',
      type: 'career.phase',
      mode: 'snapshot',
      payload: {
        capture_id: 'cap-train',
        phase: 'training',
        view_id: 1101,
        turn: 78,
        card_id: 100601,
        scenario_id: 5,
        skill_points: null,
        stats: null,
        skills: [],
        skill_tips: []
      }
    });
    expect(session.liveSkillShopOverlay).toBeNull();

    // New run clears inspiration events.
    transport.emit({
      protocolVersion: 1,
      messageId: 'pkt-new-run',
      sequence: 8,
      timestamp: '2026-12-07T10:20:00Z',
      type: 'career.packet',
      mode: 'snapshot',
      payload: {
        capture_id: 'cap-new-run',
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
    expect(session.inspirationEventsByTurn.size).toBe(0);

    session.stop();
    expect(session.livePhase).toBeNull();
    expect(session.liveSkillShopOverlay).toBeNull();
  });

  it('tracks projected, analyze, entry, started, and cleared career.race_preview envelopes', async () => {
    const transport = new FakeTransport();
    const fetcher = vi.fn(async () => new Response('{}', { status: 503 }));
    const session = new CompanionBridgeSession(transport, false, fetcher);
    session.activate();

    const makeRunners = () => [
      {
        is_player: true,
        frame_order: 1,
        card_id: 100601,
        chara_id: 1006,
        mob_id: 0,
        npc_type: 0,
        name: 'Oguri Cap',
        stats: [329, 199, 264, 280, 301],
        running_style: 3,
        motivation: 5,
        aptitudes: { distance: [4, 7, 7, 5], style: [2, 7, 7, 3], ground: [7, 6] },
        skills: [{ skill_id: 100061, level: 2 }],
        popularity: 1,
        team_id: 0,
        team_member_id: 0,
        team_rank: 0,
        single_mode_win_count: 1
      },
      {
        is_player: false,
        frame_order: 2,
        card_id: 0,
        chara_id: 9040,
        mob_id: 0,
        npc_type: 3,
        name: 'Darley Arabian',
        stats: [310, 220, 260, 250, 260],
        running_style: 2,
        motivation: 3,
        aptitudes: { distance: [7, 7, 7, 7], style: [7, 7, 7, 7], ground: [7, 7] },
        skills: [],
        popularity: 2,
        team_id: 0,
        team_member_id: 0,
        team_rank: 0,
        single_mode_win_count: 0
      }
    ];

    for (const [idx, stage] of (['projected', 'analyze', 'entry', 'started'] as const).entries()) {
      transport.emit({
        protocolVersion: 1,
        messageId: `preview-${idx}`,
        sequence: idx + 1,
        timestamp: '2026-12-09T22:25:00Z',
        type: 'career.race_preview',
        mode: 'snapshot',
        payload: {
          capture_id: `cap-${stage}`,
          stage,
          turn: 23,
          program_id: 3001,
          race_instance_id: 10602,
          course_id: 10602,
          race_name: 'Hanshin Juvenile Fillies',
          grade: 100,
          distance: 1600,
          ground: 1,
          season: 4,
          weather: 1,
          ground_condition: 1,
          start_time: 1,
          continue_num: 0,
          is_force_running_style: false,
          player_index: 0,
          runners: makeRunners()
        }
      });
      expect(session.liveRacePreview?.stage).toBe(stage);
      expect(session.liveRacePreview?.program_id).toBe(3001);
    }

    transport.emit({
      protocolVersion: 1,
      messageId: 'preview-clear',
      sequence: 10,
      timestamp: '2026-12-09T22:26:00Z',
      type: 'career.race_preview',
      mode: 'snapshot',
      payload: {
        capture_id: 'cleared-10',
        stage: 'cleared',
        turn: 0,
        program_id: 0,
        race_instance_id: 0,
        course_id: 0,
        race_name: '',
        grade: 0,
        distance: 0,
        ground: 0,
        season: 0,
        weather: 0,
        ground_condition: 0,
        start_time: 0,
        continue_num: 0,
        is_force_running_style: false,
        player_index: 0,
        runners: []
      }
    });
    expect(session.liveRacePreview).toBeNull();

    session.stop();
  });

  it('clears a race preview when a training turn or phase moves past its turn', async () => {
    const transport = new FakeTransport();
    const fetcher = vi.fn(async () => new Response('{}', { status: 503 }));
    const session = new CompanionBridgeSession(transport, false, fetcher);
    session.activate();

    const makePreview = (captureId: string, turn: number): ClientEnvelope => ({
      protocolVersion: 1,
      messageId: captureId,
      sequence: 1,
      timestamp: '2026-12-09T22:25:00Z',
      type: 'career.race_preview',
      mode: 'snapshot',
      payload: {
        capture_id: captureId,
        stage: 'entry',
        turn,
        program_id: 3001,
        race_instance_id: 10602,
        course_id: 10602,
        race_name: 'Hanshin Juvenile Fillies',
        grade: 100,
        distance: 1600,
        ground: 1,
        season: 4,
        weather: 1,
        ground_condition: 1,
        start_time: 1,
        continue_num: 0,
        is_force_running_style: false,
        player_index: 0,
        runners: [
          {
            is_player: true,
            frame_order: 1,
            card_id: 100601,
            chara_id: 1006,
            mob_id: 0,
            npc_type: 0,
            name: 'Oguri Cap',
            stats: [329, 199, 264, 280, 301],
            running_style: 3,
            motivation: 5,
            aptitudes: { distance: [4, 7, 7, 5], style: [2, 7, 7, 3], ground: [7, 6] },
            skills: [],
            popularity: 1,
            team_id: 0,
            team_member_id: 0,
            team_rank: 0,
            single_mode_win_count: 0
          },
          {
            is_player: false,
            frame_order: 2,
            card_id: 0,
            chara_id: 9040,
            mob_id: 0,
            npc_type: 3,
            name: 'Darley Arabian',
            stats: [310, 220, 260, 250, 260],
            running_style: 2,
            motivation: 3,
            aptitudes: { distance: [7, 7, 7, 7], style: [7, 7, 7, 7], ground: [7, 7] },
            skills: [],
            popularity: 2,
            team_id: 0,
            team_member_id: 0,
            team_rank: 0,
            single_mode_win_count: 0
          }
        ]
      }
    });

    transport.emit(makePreview('preview-turn-23', 23));
    expect(session.liveRacePreview?.program_id).toBe(3001);

    transport.emit({
      protocolVersion: 1,
      messageId: 'same-turn',
      sequence: 2,
      timestamp: '2026-12-09T22:25:01Z',
      type: 'training.turn',
      mode: 'snapshot',
      payload: { capture_id: 'same-turn', turn: 23, card_id: 100601, scenario_id: 5 }
    });
    expect(session.liveRacePreview?.program_id).toBe(3001);

    transport.emit({
      protocolVersion: 1,
      messageId: 'next-turn',
      sequence: 3,
      timestamp: '2026-12-09T22:25:02Z',
      type: 'training.turn',
      mode: 'snapshot',
      payload: { capture_id: 'next-turn', turn: 24, card_id: 100601, scenario_id: 5 }
    });
    expect(session.liveRacePreview).toBeNull();

    transport.emit(makePreview('preview-turn-24', 24));
    expect(session.liveRacePreview?.turn).toBe(24);
    transport.emit({
      protocolVersion: 1,
      messageId: 'phase-turn-25',
      sequence: 4,
      timestamp: '2026-12-09T22:25:03Z',
      type: 'career.phase',
      mode: 'snapshot',
      payload: {
        capture_id: 'phase-turn-25',
        phase: 'training',
        view_id: 1101,
        turn: 25,
        card_id: 100601,
        scenario_id: 5
      }
    });
    expect(session.liveRacePreview).toBeNull();

    session.stop();
  });

  describe('pause and resume', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('disconnects transport on pause, preserves token/search for resume, and clears paused on stop', async () => {
      const transport = new FakeTransport();
      const fetcher = vi.fn(async () => new Response('{}', { status: 503 }));

      const session = new CompanionBridgeSession(transport, false, fetcher);
      session.setUploadToken('uma_cmp_pause_test');

      expect(session.paused).toBe(false);
      expect(session.resume()).toBeNull();

      const search = '?endpoint=ws://127.0.0.1:42420/ws&token=tok-pause&ttl=20';
      session.activate(search);
      await vi.waitFor(() => expect(transport.connectCalls).toBe(1));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();

      transport.emit({
        protocolVersion: 1,
        messageId: 'status-before-pause',
        sequence: 1,
        timestamp: '2026-12-18T10:00:00.000Z',
        type: 'client.status',
        mode: 'snapshot',
        payload: { companion_version: '0.4.0', upload_key: false }
      });
      expect(session.tokenHandedOff).toBe(true);

      transport.emit({
        protocolVersion: 1,
        messageId: 'turn-before-pause',
        sequence: 2,
        timestamp: '2026-12-18T10:00:01.000Z',
        type: 'training.turn',
        mode: 'event',
        payload: {
          capture_id: 'cap-before',
          turn: 4,
          card_id: 100101,
          scenario_id: 2,
          stats: [200, 200, 200, 200, 200]
        }
      });
      expect(session.liveTurn?.turn).toBe(4);

      session.pause();
      expect(session.paused).toBe(true);
      expect(session.active).toBe(false);
      expect(transport.disconnectCalls).toBe(1);
      expect(session.liveTurn).toBeNull();
      expect(session.desktopStatus).toBeNull();
      expect(session.tokenHandedOff).toBe(false);

      session.pause();
      expect(transport.disconnectCalls).toBe(1);

      const resumedPairing = session.resume();
      expect(resumedPairing).toEqual({
        endpoint: 'ws://127.0.0.1:42420/ws',
        token: 'tok-pause',
        ttlMinutes: 20
      });
      expect(session.paused).toBe(false);
      expect(session.active).toBe(true);
      expect(session.lastError).toBe('');
      await vi.waitFor(() => {
        expect(session.lastError).toBe('');
        expect(transport.connectCalls).toBe(2);
      });

      transport.sentCommands = [];
      transport.emit({
        protocolVersion: 1,
        messageId: 'status-after-resume',
        sequence: 3,
        timestamp: '2026-12-18T10:01:00.000Z',
        type: 'client.status',
        mode: 'snapshot',
        payload: { companion_version: '0.4.0', upload_key: false }
      });
      expect(transport.sentCommands).toEqual([
        { type: 'companion.token', token: 'uma_cmp_pause_test' }
      ]);

      transport.emit({
        protocolVersion: 1,
        messageId: 'turn-after-resume',
        sequence: 4,
        timestamp: '2026-12-18T10:01:01.000Z',
        type: 'training.turn',
        mode: 'event',
        payload: {
          capture_id: 'cap-after',
          turn: 5,
          card_id: 100101,
          scenario_id: 2,
          stats: [250, 220, 230, 200, 210]
        }
      });
      expect(session.liveTurn?.turn).toBe(5);

      session.pause();
      expect(session.paused).toBe(true);
      session.stop();
      expect(session.paused).toBe(false);
      expect(session.active).toBe(false);
      expect(session.resume()).toBeNull();
    });

    it('releases leader lock, terminates worker on pause, and re-acquires on resume', async () => {
      const postedMessages: unknown[] = [];
      let channelClosedCount = 0;
      const workerInstances: Array<{
        posted: unknown[];
        terminated: boolean;
        postMessage: (msg: unknown) => void;
        terminate: () => void;
        onmessage: ((event: MessageEvent) => void) | null;
        onerror: ((event: ErrorEvent) => void) | null;
      }> = [];
      let lockHeld = false;
      let lockAcquiredCount = 0;
      let lockReleasedCount = 0;

      class FakeBroadcastChannel {
        onmessage: ((event: MessageEvent) => void) | null = null;
        constructor(public readonly name: string) {}
        postMessage(msg: unknown): void {
          postedMessages.push(msg);
        }
        close(): void {
          channelClosedCount += 1;
        }
      }

      class FakeWorker {
        posted: unknown[] = [];
        terminated = false;
        onmessage: ((event: MessageEvent) => void) | null = null;
        onerror: ((event: ErrorEvent) => void) | null = null;
        constructor() {
          workerInstances.push(this);
        }
        postMessage(msg: unknown): void {
          this.posted.push(msg);
        }
        terminate(): void {
          this.terminated = true;
        }
      }

      vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);
      vi.stubGlobal('Worker', FakeWorker);
      vi.stubGlobal('navigator', {
        ...globalThis.navigator,
        locks: {
          request: async (
            _name: string,
            options: { ifAvailable?: boolean; signal?: AbortSignal },
            cb: (lock: unknown) => Promise<void>
          ) => {
            if (options.ifAvailable && lockHeld) {
              await cb(null);
              return;
            }
            lockHeld = true;
            lockAcquiredCount += 1;
            try {
              await cb({});
            } finally {
              lockHeld = false;
              lockReleasedCount += 1;
            }
          }
        }
      });

      const session = new CompanionBridgeSession();
      session.setUploadToken('uma_cmp_worker');
      session.activate('?endpoint=ws://127.0.0.1:42420/ws&token=tok-w&ttl=15');

      await vi.waitFor(() => expect(workerInstances).toHaveLength(1));
      expect(session.isBackgroundWorkerActive).toBe(true);
      expect(lockAcquiredCount).toBe(1);

      session.pause();

      expect(session.paused).toBe(true);
      expect(session.active).toBe(false);
      expect(session.isBackgroundWorkerActive).toBe(false);
      expect(workerInstances[0]?.terminated).toBe(true);
      await vi.waitFor(() => expect(lockReleasedCount).toBe(1));
      expect(postedMessages).toContainEqual({ type: 'leader-released' });
      expect(channelClosedCount).toBe(1);

      session.resume();
      expect(session.paused).toBe(false);
      expect(session.active).toBe(true);

      await vi.waitFor(() => expect(workerInstances).toHaveLength(2));
      expect(lockAcquiredCount).toBe(2);
      expect(workerInstances[1]?.posted).toEqual(
        expect.arrayContaining([{ type: 'set-upload-token', token: 'uma_cmp_worker' }])
      );

      session.stop();
    });

    it('aborts pending leader wait signal when paused in standby mode', async () => {
      let waitSignal: AbortSignal | undefined;

      class FakeBroadcastChannel {
        onmessage: ((event: MessageEvent) => void) | null = null;
        postMessage(): void {}
        close(): void {}
      }

      class FakeWorker {
        postMessage(): void {}
        terminate(): void {}
      }

      vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);
      vi.stubGlobal('Worker', FakeWorker);
      vi.stubGlobal('navigator', {
        ...globalThis.navigator,
        locks: {
          request: (
            _name: string,
            options: { ifAvailable?: boolean; signal?: AbortSignal },
            cb: (lock: unknown) => Promise<void>
          ) => {
            if (options.ifAvailable) {
              return cb(null);
            }
            waitSignal = options.signal;
            return new Promise<void>((_resolve, reject) => {
              options.signal?.addEventListener('abort', () => {
                reject(new DOMException('Aborted', 'AbortError'));
              });
            });
          }
        }
      });

      const session = new CompanionBridgeSession();
      session.activate();

      await vi.waitFor(() => expect(session.standbyOtherTab).toBe(true));
      expect(waitSignal).toBeDefined();
      expect(waitSignal?.aborted).toBe(false);

      session.pause();
      expect(waitSignal?.aborted).toBe(true);
      expect(session.standbyOtherTab).toBe(false);
      expect(session.paused).toBe(true);

      session.stop();
      expect(session.paused).toBe(false);
    });

    it('ignores stale navigator.locks.request callbacks across rapid activate -> pause -> resume', async () => {
      const workerInstances: Array<{
        terminated: boolean;
        postMessage: () => void;
        terminate: () => void;
      }> = [];
      const postedMessages: unknown[] = [];
      let resolveStaleLock!: () => void;
      let requestCount = 0;

      class FakeBroadcastChannel {
        onmessage: ((event: MessageEvent) => void) | null = null;
        postMessage(msg: unknown): void {
          postedMessages.push(msg);
        }
        close(): void {}
      }

      class FakeWorker {
        terminated = false;
        postMessage(): void {}
        terminate(): void {
          this.terminated = true;
        }
        constructor() {
          workerInstances.push(this);
        }
      }

      vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);
      vi.stubGlobal('Worker', FakeWorker);
      vi.stubGlobal('navigator', {
        ...globalThis.navigator,
        locks: {
          request: async (
            _name: string,
            _options: { ifAvailable?: boolean; signal?: AbortSignal },
            cb: (lock: unknown) => Promise<void>
          ) => {
            requestCount += 1;
            if (requestCount === 1) {
              await new Promise<void>((resolve) => {
                resolveStaleLock = resolve;
              });
            }
            await cb({});
          }
        }
      });

      const session = new CompanionBridgeSession();
      session.activate('?endpoint=ws://127.0.0.1:42420/ws&token=tok-gen-1&ttl=15');
      session.pause();
      session.resume();

      await vi.waitFor(() => expect(workerInstances).toHaveLength(1));

      resolveStaleLock();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();

      expect(workerInstances).toHaveLength(1);
      expect(workerInstances[0]?.terminated).toBe(false);
      expect(session.active).toBe(true);
      expect(session.isBackgroundWorkerActive).toBe(true);
      expect(postedMessages).not.toContainEqual({ type: 'leader-released' });

      session.stop();
    });
  });

  describe('live race envelopes', () => {
    it('tracks liveRace from race.data, clears it on race.lifecycle ended/cleared, and formats summaries', async () => {
      const transport = new FakeTransport();
      const session = new CompanionBridgeSession(transport, false);
      session.activate('?endpoint=ws://127.0.0.1:42420/ws&token=test-race&ttl=15');
      await vi.waitFor(() => expect(session.connectionState).toBe('connected'));

      transport.emit({
        protocolVersion: 1,
        messageId: 'race-msg-1',
        sequence: 1,
        timestamp: '2026-12-20T12:00:00.000Z',
        type: 'race.data',
        mode: 'event',
        payload: {
          capture_id: 'cap-race-1',
          race_kind: 'cm',
          active: true,
          captured_at_ms: 1766232000000,
          replay_id: null,
          race_id: 5001,
          cm_id: 18,
          course_id: 10601,
          summary: { rounds: 1 },
          payload: { race_scenario: 'encoded' }
        }
      });

      expect(session.liveRace).toMatchObject({
        capture_id: 'cap-race-1',
        race_kind: 'cm',
        active: true,
        cm_id: 18,
        course_id: 10601
      });
      expect(session.envelopes[0]?.preview).toContain('cm');
      expect(session.envelopes[0]?.preview).toContain('course 10601');

      transport.emit({
        protocolVersion: 1,
        messageId: 'race-msg-2',
        sequence: 2,
        timestamp: '2026-12-20T12:01:00.000Z',
        type: 'race.lifecycle',
        mode: 'event',
        payload: {
          state: 'ended',
          cleared: true,
          capture_id: 'cap-race-1',
          race_kind: 'cm'
        }
      });

      expect(session.liveRace).toBeNull();
      expect(session.envelopes[0]?.preview).toContain('lifecycle ended');

      session.stop();
    });

    it('clears liveRace on disconnect and stop', async () => {
      const transport = new FakeTransport();
      const session = new CompanionBridgeSession(transport, false);
      session.activate('?endpoint=ws://127.0.0.1:42420/ws&token=test-race-dc&ttl=15');
      await vi.waitFor(() => expect(session.connectionState).toBe('connected'));

      transport.emit({
        protocolVersion: 1,
        messageId: 'race-msg-3',
        sequence: 1,
        timestamp: '2026-12-20T12:02:00.000Z',
        type: 'race.data',
        mode: 'event',
        payload: {
          capture_id: 'cap-race-2',
          race_kind: 'tt',
          active: true,
          captured_at_ms: 1766232120000,
          summary: {},
          payload: {}
        }
      });
      expect(session.liveRace?.capture_id).toBe('cap-race-2');

      session.disconnect();
      expect(session.liveRace).toBeNull();

      session.stop();
    });

    it('ignores ended lifecycle events for a different capture_id while honoring cleared', async () => {
      const transport = new FakeTransport();
      const session = new CompanionBridgeSession(transport, false);
      session.activate('?endpoint=ws://127.0.0.1:42420/ws&token=test-race-order&ttl=15');
      await vi.waitFor(() => expect(session.connectionState).toBe('connected'));

      transport.emit({
        protocolVersion: 1,
        messageId: 'race-msg-active',
        sequence: 1,
        timestamp: '2026-12-20T12:03:00.000Z',
        type: 'race.data',
        mode: 'event',
        payload: {
          capture_id: 'cap-race-new',
          race_kind: 'cm',
          active: true,
          captured_at_ms: 1766232180000,
          summary: {},
          payload: {}
        }
      });
      expect(session.liveRace?.capture_id).toBe('cap-race-new');

      transport.emit({
        protocolVersion: 1,
        messageId: 'race-msg-stale-end',
        sequence: 2,
        timestamp: '2026-12-20T12:03:01.000Z',
        type: 'race.lifecycle',
        mode: 'event',
        payload: {
          state: 'ended',
          cleared: false,
          capture_id: 'cap-race-old'
        }
      });
      expect(session.liveRace?.capture_id).toBe('cap-race-new');

      transport.emit({
        protocolVersion: 1,
        messageId: 'race-msg-clear',
        sequence: 3,
        timestamp: '2026-12-20T12:03:02.000Z',
        type: 'race.lifecycle',
        mode: 'event',
        payload: {
          state: 'ended',
          cleared: true,
          capture_id: 'cap-race-old'
        }
      });
      expect(session.liveRace).toBeNull();

      session.stop();
    });
  });
});

describe('parseDesktopCompanionStatus capability normalization', () => {
  it('normalizes explicit false capabilities for macOS and Linux desktop payloads', () => {
    const macStatus = parseDesktopCompanionStatus({
      companion_version: '0.4.0',
      capabilities: {
        local_automation: false,
        window_docking: true,
        silent_mode: true,
        discord_rpc: true,
        auto_update: false,
        always_on_top: false,
        game_display: false,
        career_slot: false
      }
    });

    expect(macStatus?.capabilities).toEqual({
      localAutomation: false,
      windowDocking: true,
      silentMode: true,
      discordRpc: true,
      autoUpdate: false,
      alwaysOnTop: false,
      gameDisplay: false,
      careerSlot: false,
      overlayTransparency: false
    });
  });

  it('defaults omitted or non-boolean capability fields to true except opt-in capabilities', () => {
    const omittedCapsStatus = parseDesktopCompanionStatus({
      companion_version: '0.2.0'
    });
    expect(omittedCapsStatus?.capabilities).toEqual({
      localAutomation: false,
      windowDocking: true,
      silentMode: true,
      discordRpc: true,
      autoUpdate: true,
      alwaysOnTop: true,
      gameDisplay: true,
      careerSlot: true,
      overlayTransparency: false
    });

    const partialCapsStatus = parseDesktopCompanionStatus({
      companion_version: '0.3.0',
      capabilities: {
        local_automation: true,
        always_on_top: 'false',
        game_display: null,
        career_slot: 0,
        overlay_transparency: true
      },
      window_layout: 'game_overlay',
      overlay_active: true,
      overlay_click_through_locked: true
    });
    expect(partialCapsStatus?.capabilities).toEqual({
      localAutomation: true,
      windowDocking: true,
      silentMode: true,
      discordRpc: true,
      autoUpdate: true,
      alwaysOnTop: true,
      gameDisplay: true,
      careerSlot: true,
      overlayTransparency: true
    });
    expect(partialCapsStatus?.windowLayout).toBe('game-overlay');
    expect(partialCapsStatus?.overlayActive).toBe(true);
    expect(partialCapsStatus?.overlayClickThroughLocked).toBe(true);
  });

  it('parses optional upload_health and keeps uploadHealth null for older companions', async () => {
    const legacy = parseDesktopCompanionStatus({
      companion_version: '0.4.0',
      plugin_connected: true
    });
    expect(legacy?.uploadHealth).toBeNull();

    const withHealth = parseDesktopCompanionStatus({
      companion_version: '0.5.0',
      plugin_connected: true,
      upload_health: {
        connection: 'connected',
        server_check: 'official',
        settings_broken: false,
        disk_full: false,
        label: '1 refused',
        waiting: 0,
        refused: 1,
        skipped: 0,
        expired: 0,
        held_unconfirmed: 0,
        dropped_unconfirmed: 0,
        last_sent_kind: null,
        last_sent_at: null,
        problems: [
          {
            seq: 5,
            kind: 'career',
            trainer: '123456',
            state: 'refused',
            reason: 'not_linked',
            saved_at: 1000,
            done_at: 1005,
            retryable: true
          }
        ]
      }
    });
    expect(withHealth?.uploadHealth?.refused).toBe(1);
    expect(withHealth?.uploadHealth?.problems[0]?.reason).toBe('not_linked');

    const { transport, session } = await connectSession('tok-health');
    transport.emit({
      protocolVersion: 1,
      messageId: 'status-health',
      sequence: 1,
      timestamp: '2026-12-30T10:00:00Z',
      type: 'client.status',
      mode: 'snapshot',
      payload: {
        companion_version: '0.5.0',
        plugin_connected: true,
        upload_health: {
          connection: 'connected',
          server_check: 'official',
          settings_broken: false,
          disk_full: false,
          label: '1 refused',
          waiting: 0,
          refused: 1,
          skipped: 0,
          expired: 0,
          held_unconfirmed: 0,
          dropped_unconfirmed: 0,
          last_sent_kind: null,
          last_sent_at: null,
          problems: []
        }
      }
    });
    expect(session.desktopStatus?.uploadHealth?.refused).toBe(1);

    session.setUploadHealth({
      connection: 'connected',
      server_check: 'official',
      settings_broken: false,
      disk_full: false,
      label: 'Connected',
      waiting: 0,
      refused: 0,
      skipped: 0,
      expired: 0,
      held_unconfirmed: 0,
      dropped_unconfirmed: 0,
      last_sent_kind: null,
      last_sent_at: null,
      problems: []
    });
    expect(session.desktopStatus?.uploadHealth?.refused).toBe(0);
    expect(session.desktopStatus?.uploadLabel).toBe('Connected');
    session.stop();
  });
});
