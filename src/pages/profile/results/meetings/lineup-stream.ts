import type { CompetitionRegion } from '@/lib/game-data/profile/profile-catalog';
import {
  httpOriginFromLoopbackWs,
  resolveCompanionHttpOrigin
} from '@/lib/race/capture/companion-team-trials';
import { fields } from '../../records/records-data';

interface LineupTarget {
  account: string;
  meeting: number;
  round: number;
  region: CompetitionRegion;
}

export interface LiveLineup {
  roomId: string;
  expiresAt: number;
  lineup: unknown;
}

type Status = 'connecting' | 'connected' | 'offline';

const lineupPath = '/ws/cm-lineup';
const maxLifetime = 120_000;
const initialDelay = 2_000;
const maxDelay = 60_000;

async function pair(target: LineupTarget, signal: AbortSignal) {
  const origin = resolveCompanionHttpOrigin();
  const response = await fetch(origin + '/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ origin: window.location.origin }),
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    signal
  });
  if (signal.aborted) return null;
  if (!response.ok) throw new Error('Companion pairing unavailable.');

  const descriptor: unknown = await response.json();
  if (!fields(descriptor) || descriptor.cmLineupPath !== lineupPath) return null;

  const { endpoint, token, expiresAt } = descriptor;
  if (typeof endpoint !== 'string' || httpOriginFromLoopbackWs(endpoint) !== origin) return null;
  if (typeof token !== 'string' || !token.trim()) return null;
  if (typeof expiresAt !== 'string' || !(Date.parse(expiresAt) > Date.now())) return null;

  // Never send the pairing token to a negotiated path or a different loopback server.
  const url = new URL(endpoint);
  if (url.pathname !== '/ws' || url.username || url.password || url.search || url.hash) return null;

  url.pathname = lineupPath;
  url.search = new URLSearchParams({
    token,
    account: target.account,
    meeting: String(target.meeting),
    round: String(target.round),
    region: target.region
  }).toString();

  return url;
}

function readFrame(data: unknown, target: LineupTarget): LiveLineup | null | undefined {
  if (typeof data !== 'string') return undefined;

  let frame: unknown;
  try {
    frame = JSON.parse(data);
  } catch {
    return undefined;
  }

  if (!fields(frame) || frame.type !== 'cm.lineup') return undefined;
  if (frame.account !== target.account || frame.region !== target.region) return undefined;
  if (frame.meeting !== target.meeting || frame.round !== target.round) return undefined;

  // Only an explicit clear for this subscription may remove an unexpired lineup.
  if (frame.matchup === null) return null;
  if (!fields(frame.matchup)) return undefined;

  const { roomId, expiresAt, lineup } = frame.matchup;
  if (typeof roomId !== 'string' || !/^[1-9]\d*$/.test(roomId)) return undefined;
  if (typeof expiresAt !== 'number' || !Number.isSafeInteger(expiresAt)) return undefined;

  const lifetime = expiresAt - Date.now();
  if (lifetime <= 0 || lifetime > maxLifetime) return undefined;
  if (!fields(lineup) || lineup.cm_id !== target.meeting || lineup.round_no !== target.round)
    return undefined;

  return { roomId, expiresAt, lineup };
}

export function watchLineup(
  target: LineupTarget,
  listener: (matchup: LiveLineup | null) => void,
  onstatus: (status: Status) => void
): () => void {
  let retry: ReturnType<typeof setTimeout> | undefined;
  let delay = initialDelay;
  let stopAttempt: (() => void) | undefined;

  function connect() {
    const controller = new AbortController();
    const { signal } = controller;
    let socket: WebSocket | undefined;
    let room: string | undefined;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    const timeout = setTimeout(disconnect, 4_000);

    function clearRoom() {
      if (!room || signal.aborted) return;

      clearTimeout(expiry);
      room = undefined;
      listener(null);
    }

    function close() {
      controller.abort();
      clearTimeout(timeout);
      clearTimeout(expiry);
      if (!socket) return;

      socket.onopen = null;
      socket.onmessage = null;
      socket.onclose = null;
      socket.onerror = null;
      socket.close();
    }

    function disconnect() {
      if (signal.aborted) return;

      retry = setTimeout(connect, delay);
      delay = Math.min(maxDelay, delay * 2);
      clearRoom();
      close();
      onstatus('offline');
    }

    function receive(event: MessageEvent<unknown>) {
      if (signal.aborted) return;

      const next = readFrame(event.data, target);
      if (next === undefined) return;
      if (next === null) return clearRoom();
      if (room === next.roomId) return;

      clearTimeout(expiry);
      room = next.roomId;
      expiry = setTimeout(clearRoom, next.expiresAt - Date.now());
      listener(next);
    }

    async function open() {
      try {
        const url = await pair(target, signal);
        if (signal.aborted) return;
        // Older builds issue a new token on every POST but cannot stream lineups.
        if (!url) {
          close();
          onstatus('offline');
          return;
        }

        socket = new WebSocket(url.toString());
      } catch {
        disconnect();
        return;
      }

      socket.onopen = () => {
        if (signal.aborted) return;

        clearTimeout(timeout);
        delay = initialDelay;
        onstatus('connected');
      };
      socket.onmessage = receive;
      socket.onclose = disconnect;
      socket.onerror = disconnect;
    }

    stopAttempt = close;
    onstatus('connecting');
    void open();
  }

  connect();

  return () => {
    clearTimeout(retry);
    stopAttempt?.();
  };
}
