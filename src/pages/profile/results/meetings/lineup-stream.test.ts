import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { COMPANION_HTTP_ORIGIN_STORAGE_KEY } from '@/lib/race/capture/companion-team-trials';
import { watchLineup, type LiveLineup } from './lineup-stream';

const target = { account: '42', meeting: 14, round: 1, region: 'global' } as const;
const frame = { type: 'cm.lineup', ...target };
const origin = 'http://127.0.0.1:42424';
const descriptor = {
  endpoint: 'ws://127.0.0.1:42424/ws',
  token: 'test pair +/token',
  expiresAt: '2027-01-01T00:15:00Z',
  cmLineupPath: '/ws/cm-lineup'
};
const pairing = vi.fn<typeof fetch>();
const live = vi.fn<(matchup: LiveLineup | null) => void>();
const status = vi.fn();
const sockets: SocketStub[] = [];

class SocketStub {
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  close = vi.fn();

  constructor(readonly url: string) {
    sockets.push(this);
  }

  sendFrame(value: unknown) {
    this.onmessage?.({ data: JSON.stringify(value) });
  }
}

function matchup(roomId = '9007199254740993') {
  return {
    roomId,
    expiresAt: Date.now() + 120_000,
    lineup: { cm_id: target.meeting, round_no: target.round }
  };
}

function latestSocket() {
  const socket = sockets.at(-1);
  if (!socket) throw new Error('Expected Companion socket');

  return socket;
}

async function start() {
  const stop = watchLineup(target, live, status);
  await vi.advanceTimersByTimeAsync(0);
  const socket = latestSocket();
  socket.onopen?.();

  return { stop, socket };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2027-01-01T00:00:00Z'));
  localStorage.setItem(COMPANION_HTTP_ORIGIN_STORAGE_KEY, origin);
  pairing.mockImplementation(async () => Response.json(descriptor));
  vi.stubGlobal('fetch', pairing);
  vi.stubGlobal('WebSocket', SocketStub);
});

afterEach(() => {
  localStorage.removeItem(COMPANION_HTTP_ORIGIN_STORAGE_KEY);
  sockets.length = 0;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it('pairs on the remembered loopback port and requests only this account and cup', async () => {
  const { stop, socket } = await start();

  expect(pairing).toHaveBeenCalledOnce();
  expect(pairing).toHaveBeenCalledWith(
    origin + '/pair',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ origin: location.origin }),
      redirect: 'error',
      credentials: 'omit'
    })
  );
  expect(socket.url).toBe(
    'ws://127.0.0.1:42424/ws/cm-lineup?token=test+pair+%2B%2Ftoken&account=42&meeting=14&round=1&region=global'
  );
  expect(status.mock.calls).toEqual([['connecting'], ['connected']]);
  stop();

  expect(socket.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it.each([
  { cmLineupPath: undefined },
  { cmLineupPath: '/ws' },
  { endpoint: 'ws://remote.invalid/ws' },
  { endpoint: 'ws://127.0.0.1:42420/ws' },
  { endpoint: 'ws://127.0.0.1:42424/ws?query=value' },
  { expiresAt: '2026-01-01T00:00:00Z' },
  { token: '' }
])('does not open a socket for unsupported or invalid pairing #%#', async (changes) => {
  pairing.mockImplementation(async () => Response.json({ ...descriptor, ...changes }));

  const stop = watchLineup(target, live, status);
  await vi.advanceTimersByTimeAsync(60_000);
  stop();

  expect(pairing).toHaveBeenCalledOnce();
  expect(sockets).toHaveLength(0);
  expect(status).toHaveBeenLastCalledWith('offline');
});

it('ignores malformed messages, unrelated rooms, and out-of-scope clears', async () => {
  const { stop, socket } = await start();
  const valid = matchup();
  socket.onmessage?.({ data: '{' });
  socket.onmessage?.({ data: new Uint8Array() });
  for (const changes of [
    { roomId: 123 },
    { roomId: '0' },
    { expiresAt: Date.now() },
    { expiresAt: Date.now() + 120_001 },
    { lineup: null },
    { lineup: { cm_id: 14, round_no: 2 } },
    { lineup: { cm_id: 13, round_no: 1 } }
  ]) {
    socket.sendFrame({ ...frame, matchup: { ...valid, ...changes } });
  }

  socket.sendFrame({ ...frame, matchup: valid });
  for (const changes of [
    { type: 'cm.result' },
    { account: '43' },
    { region: 'jp' },
    { meeting: 13 },
    { round: 2 }
  ]) {
    socket.sendFrame({ ...frame, ...changes, matchup: null });
    socket.sendFrame({ ...frame, ...changes, matchup: matchup('2') });
  }

  expect(live.mock.calls).toEqual([[valid]]);
  socket.sendFrame({ ...frame, matchup: null });
  await vi.advanceTimersByTimeAsync(120_000);
  expect(live.mock.calls).toEqual([[valid], [null]]);
  stop();
});

it('keeps one forecast per room and expires only the current room', async () => {
  const { stop, socket } = await start();
  const first = matchup();
  socket.sendFrame({ ...frame, matchup: first });
  socket.sendFrame({ ...frame, matchup: first });
  await vi.advanceTimersByTimeAsync(30_000);
  const next = matchup('42');
  socket.sendFrame({ ...frame, matchup: next });

  await vi.advanceTimersByTimeAsync(90_000);
  expect(live.mock.calls).toEqual([[first], [next]]);

  await vi.advanceTimersByTimeAsync(30_000);
  expect(live.mock.calls).toEqual([[first], [next], [null]]);
  stop();
});

it('clears on disconnect and accepts a fresh snapshot after pairing again', async () => {
  const { stop, socket } = await start();
  const first = matchup();
  const oldMessage = socket.onmessage;
  socket.sendFrame({ ...frame, matchup: first });
  socket.onerror?.();
  socket.onclose?.();

  expect(live).toHaveBeenLastCalledWith(null);
  expect(status).toHaveBeenLastCalledWith('offline');
  await vi.advanceTimersByTimeAsync(2_000);
  expect(sockets).toHaveLength(2);
  const second = latestSocket();
  second.onopen?.();
  second.sendFrame({ ...frame, matchup: first });
  oldMessage?.({ data: JSON.stringify({ ...frame, matchup: null }) });

  expect(live.mock.calls).toEqual([[first], [null], [first]]);
  stop();
  await vi.advanceTimersByTimeAsync(120_000);
  expect(live).toHaveBeenCalledTimes(3);
  expect(pairing).toHaveBeenCalledTimes(2);
});

it('backs off after failed attempts and cancels pending reconnects', async () => {
  pairing.mockRejectedValue(new Error('Companion unavailable'));
  const stop = watchLineup(target, live, status);
  await vi.advanceTimersByTimeAsync(5_999);

  expect(pairing).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(pairing).toHaveBeenCalledTimes(3);

  stop();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(pairing).toHaveBeenCalledTimes(3);
});

it('aborts stale pairing attempts and ignores their late responses', async () => {
  let resolvePair: ((response: Response) => void) | undefined;
  pairing.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolvePair = resolve;
      })
  );
  const stop = watchLineup(target, live, status);
  await vi.advanceTimersByTimeAsync(4_000);

  expect(pairing.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  resolvePair?.(Response.json(descriptor));
  await vi.advanceTimersByTimeAsync(0);

  expect(sockets).toHaveLength(0);
  stop();
});
