import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LoopbackWebSocketTransport } from './websocket-transport';

class SocketStub {
  static instances: SocketStub[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  send = vi.fn();
  close = vi.fn();

  constructor(readonly url: URL) {
    SocketStub.instances.push(this);
  }

  receive(value: unknown): void {
    this.onmessage?.({ data: JSON.stringify(value) });
  }
}

beforeEach(() => {
  SocketStub.instances = [];
  vi.stubGlobal('WebSocket', SocketStub);
});

afterEach(() => vi.unstubAllGlobals());

const descriptor = () => ({
  endpoint: 'ws://127.0.0.1:8181',
  token: 'local-pairing',
  expiresAt: new Date(Date.now() + 60_000).toISOString()
});

const envelope = (sequence: number) => ({
  protocolVersion: 1,
  messageId: `message-${sequence}`,
  sequence,
  timestamp: new Date().toISOString(),
  type: 'client.status',
  mode: 'event',
  payload: {}
});

it('rejects malformed messages without advancing sequence tracking', async () => {
  const transport = new LoopbackWebSocketTransport();
  const received = vi.fn();
  transport.subscribe(received);
  const connection = transport.connect(descriptor());
  const socket = SocketStub.instances[0];
  if (!socket) throw new Error('Expected a WebSocket connection.');
  socket.onopen?.();
  await connection;

  for (const invalid of [
    null,
    [],
    { ...envelope(0), type: 'unknown' },
    { ...envelope(0), payload: [] },
    { ...envelope(0), accountRef: 1 },
    { ...envelope(0), inventorySource: 'guessed' },
    { ...envelope(0), sequence: -1 }
  ])
    socket.receive(invalid);
  expect(received).not.toHaveBeenCalled();
  socket.receive(envelope(0));
  socket.receive(envelope(0));
  socket.receive(envelope(2));
  expect(received).toHaveBeenCalledTimes(2);
  expect(socket.send).toHaveBeenCalledWith(
    JSON.stringify({ type: 'snapshot.request', afterSequence: 0 })
  );

  transport.disconnect();
});

it('rejects invalid expiry dates before opening a socket', async () => {
  const transport = new LoopbackWebSocketTransport();
  await expect(transport.connect({ ...descriptor(), expiresAt: 'invalid' })).rejects.toThrow(
    'expired'
  );

  expect(SocketStub.instances).toHaveLength(0);
});

it('forwards training, gacha, profile, and array snapshot envelopes and resets sequence when companion restarts', async () => {
  const transport = new LoopbackWebSocketTransport();
  const received: Array<{ type: string; sequence: number; messageId: string }> = [];
  transport.subscribe((env) =>
    received.push({ type: env.type, sequence: env.sequence, messageId: env.messageId })
  );
  const connection = transport.connect(descriptor());
  const socket = SocketStub.instances[0];
  if (!socket) throw new Error('Expected a WebSocket connection.');
  socket.onopen?.();
  await connection;

  socket.receive({
    protocolVersion: 1,
    messageId: 'procA-0',
    sequence: 0,
    timestamp: new Date().toISOString(),
    source: 'training-tracker',
    region: 'global',
    type: 'training.turn',
    mode: 'event',
    payload: { turn: 1, card_id: 100101 }
  });
  socket.receive({
    protocolVersion: 1,
    messageId: 'procA-1',
    sequence: 1,
    timestamp: new Date().toISOString(),
    source: 'training-tracker',
    region: 'global',
    type: 'support_roster.snapshot',
    mode: 'snapshot',
    payload: [{ support_card_id: 30028, limit_break: 4, level: 50, experience: 1000 }]
  });
  // Companion process restarts with a new process tag and sequence 0.
  socket.receive({
    protocolVersion: 1,
    messageId: 'procB-0',
    sequence: 0,
    timestamp: new Date().toISOString(),
    source: 'training-tracker',
    region: 'jp',
    type: 'training.turn',
    mode: 'event',
    payload: { turn: 2, card_id: 100101 }
  });

  expect(received).toHaveLength(3);
  expect(received[0]?.type).toBe('training.turn');
  expect(received[1]?.type).toBe('support_roster.snapshot');
  expect(received[2]?.messageId).toBe('procB-0');

  transport.disconnect();
});

it('forwards the career detail frames and the characters snapshot', async () => {
  const transport = new LoopbackWebSocketTransport();
  const received: Array<{ type: string; payload: unknown }> = [];
  transport.subscribe((env) => received.push({ type: env.type, payload: env.payload }));
  const connection = transport.connect(descriptor());
  const socket = SocketStub.instances[0];
  if (!socket) throw new Error('Expected a WebSocket connection.');
  socket.onopen?.();
  await connection;

  const frames = [
    {
      type: 'career.factors',
      mode: 'snapshot',
      payload: { capture_id: 'f1', card_id: 100101, factors: [] }
    },
    {
      type: 'career.race_result',
      mode: 'event',
      payload: { capture_id: 'r1', turn: 3, program_id: 101, result_rank: 1 }
    },
    {
      type: 'career.pre_career',
      mode: 'snapshot',
      payload: { screen: 'chara', selectedCardId: 100101 }
    },
    {
      type: 'career.idle_training',
      mode: 'snapshot',
      payload: { state: 'running', card_id: 100101 }
    },
    {
      type: 'characters.snapshot',
      mode: 'snapshot',
      payload: [{ card_id: 100101, talent_level: 3 }]
    }
  ];
  frames.forEach((frame, index) =>
    socket.receive({
      protocolVersion: 1,
      messageId: `detail-${frame.type}`,
      sequence: index,
      timestamp: new Date().toISOString(),
      source: 'training-tracker',
      region: 'global',
      ...frame
    })
  );

  expect(received.map((entry) => entry.type)).toEqual([
    'career.factors',
    'career.race_result',
    'career.pre_career',
    'career.idle_training',
    'characters.snapshot'
  ]);

  transport.disconnect();
});

it('resets sequence tracking on requestSnapshot and reconnect so full snapshots are re-accepted', async () => {
  const transport = new LoopbackWebSocketTransport();
  const received: number[] = [];
  transport.subscribe((env) => received.push(env.sequence));

  const firstConn = transport.connect(descriptor());
  const firstSocket = SocketStub.instances[0];
  if (!firstSocket) throw new Error('Expected initial WebSocket.');
  firstSocket.onopen?.();
  await firstConn;

  firstSocket.receive(envelope(0));
  firstSocket.receive(envelope(1));
  expect(received).toEqual([0, 1]);

  transport.requestSnapshot();
  expect(firstSocket.send).toHaveBeenCalledWith(
    JSON.stringify({ type: 'snapshot.request', afterSequence: -1 })
  );
  firstSocket.receive(envelope(0));
  firstSocket.receive(envelope(1));
  expect(received).toEqual([0, 1, 0, 1]);

  const secondConn = transport.connect(descriptor());
  const secondSocket = SocketStub.instances[1];
  if (!secondSocket) throw new Error('Expected replacement WebSocket.');
  expect(firstSocket.close).toHaveBeenCalledWith(1000, 'Reconnecting');
  secondSocket.onopen?.();
  await secondConn;

  secondSocket.receive(envelope(0));
  expect(received).toEqual([0, 1, 0, 1, 0]);

  transport.disconnect();
});

it('forwards career.training_select, career.factors, career.race_preview, career.race_result, career.inspiration, and career.phase envelopes', async () => {
  const transport = new LoopbackWebSocketTransport();
  const received: string[] = [];
  transport.subscribe((env) => received.push(env.type));
  const connection = transport.connect(descriptor());
  const socket = SocketStub.instances[0];
  if (!socket) throw new Error('Expected a WebSocket connection.');
  socket.onopen?.();
  await connection;

  const liveTypes = [
    'career.training_select',
    'career.factors',
    'career.race_preview',
    'career.race_result',
    'career.inspiration',
    'career.phase'
  ] as const;
  liveTypes.forEach((type, idx) => {
    socket.receive({
      protocolVersion: 1,
      messageId: `live-${idx}`,
      sequence: idx,
      timestamp: new Date().toISOString(),
      type,
      mode: type === 'career.race_result' || type === 'career.inspiration' ? 'event' : 'snapshot',
      payload: {}
    });
  });

  expect(received).toEqual([...liveTypes]);
  transport.disconnect();
});
