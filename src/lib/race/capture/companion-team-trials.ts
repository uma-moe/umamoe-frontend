import * as pako from 'pako';
import { isBorrowedVeteran } from '@/lib/veterans/records/borrowed-veteran';
import {
  loadReplayCourses,
  resolveReplayCourses
} from '@/pages/competitive/race-analysis/replay/replay-course';
import {
  applyCourseMetadata,
  parseRaceCaptures,
  type ParsedRaceCapture
} from './race-capture-parser';

export const COMPANION_PORT_START = 42420;
export const COMPANION_PORT_END = 42429;
export const DEFAULT_COMPANION_HTTP_ORIGIN = `http://127.0.0.1:${COMPANION_PORT_START}`;
export const TEAM_TRIALS_BROADCAST_CHANNEL = 'uma:companion-team-trials';
export const COMPANION_HTTP_ORIGIN_STORAGE_KEY = 'uma:companion-http-origin';
const PAIRING_STORAGE_KEY = 'uma:companion-pairing';
const DEFAULT_TIMEOUT_MS = 2500;
const PROBE_TIMEOUT_MS = 800;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', '[::1]', 'localhost']);

export interface CompanionTeamTrialArchiveEntry {
  fileName: string;
  sizeBytes: number;
  modifiedAtMs: number;
}

export interface CompanionTeamTrialMatchNotice extends CompanionTeamTrialArchiveEntry {
  rounds: number;
  totalScore: number;
  opponent?: string;
  origin?: string;
}

type FetchLike = typeof fetch;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asNonNegativeInt(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.trunc(num) : fallback;
}

function normalizeEntry(value: unknown): CompanionTeamTrialArchiveEntry | null {
  if (!isRecord(value)) return null;
  const fileName = typeof value.fileName === 'string' ? value.fileName.trim() : '';
  if (!fileName || fileName.includes('/') || fileName.includes('\\') || fileName.includes('..')) {
    return null;
  }
  return {
    fileName,
    sizeBytes: asNonNegativeInt(value.sizeBytes),
    modifiedAtMs: asNonNegativeInt(value.modifiedAtMs)
  };
}

export function normalizeLoopbackHttpOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!LOOPBACK_HOSTS.has(parsed.hostname)) return null;
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

export function rememberCompanionHttpOrigin(origin: string): void {
  const normalized = normalizeLoopbackHttpOrigin(origin);
  if (!normalized || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COMPANION_HTTP_ORIGIN_STORAGE_KEY, normalized);
  } catch {
    return;
  }
}

export function normalizeCompanionTeamTrialNotice(
  value: unknown,
  fallbackOrigin?: unknown
): CompanionTeamTrialMatchNotice | null {
  const base = normalizeEntry(value);
  if (!base || !isRecord(value)) return null;
  const opponent =
    typeof value.opponent === 'string' && value.opponent.trim() ? value.opponent.trim() : undefined;
  const rawOrigin = typeof value.origin === 'string' ? value.origin : fallbackOrigin;
  const origin =
    typeof rawOrigin === 'string'
      ? (normalizeLoopbackHttpOrigin(rawOrigin) ?? undefined)
      : undefined;
  return {
    ...base,
    rounds: asNonNegativeInt(value.rounds),
    totalScore: asNonNegativeInt(value.totalScore),
    ...(opponent ? { opponent } : {}),
    ...(origin ? { origin } : {})
  };
}

export function httpOriginFromLoopbackWs(wsEndpoint: string): string | null {
  try {
    const parsed = new URL(wsEndpoint.trim());
    if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') return null;
    if (!LOOPBACK_HOSTS.has(parsed.hostname)) return null;
    const protocol = parsed.protocol === 'wss:' ? 'https:' : 'http:';
    return `${protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

function storedPairedOrigin(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PAIRING_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { endpoint?: unknown };
    return typeof parsed.endpoint === 'string' ? httpOriginFromLoopbackWs(parsed.endpoint) : null;
  } catch {
    return null;
  }
}

function storedRememberedOrigin(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const storedOrigin = window.localStorage.getItem(COMPANION_HTTP_ORIGIN_STORAGE_KEY);
    return storedOrigin ? normalizeLoopbackHttpOrigin(storedOrigin) : null;
  } catch {
    return null;
  }
}

export function companionCandidateOrigins(): string[] {
  const candidates: string[] = [];
  const seen = new Set<string>();
  const add = (origin: string | null) => {
    if (!origin || seen.has(origin)) return;
    seen.add(origin);
    candidates.push(origin);
  };

  add(storedPairedOrigin());
  add(storedRememberedOrigin());
  for (let port = COMPANION_PORT_START; port <= COMPANION_PORT_END; port += 1) {
    add(`http://127.0.0.1:${port}`);
  }
  return candidates;
}

export function resolveCompanionHttpOrigin(): string {
  return storedPairedOrigin() ?? storedRememberedOrigin() ?? DEFAULT_COMPANION_HTTP_ORIGIN;
}

function withTimeoutSignal(
  timeoutMs: number,
  external?: AbortSignal
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (external) {
    if (external.aborted) controller.abort();
    else external.addEventListener('abort', onExternalAbort, { once: true });
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      external?.removeEventListener('abort', onExternalAbort);
    }
  };
}

export async function listCompanionTeamTrials(
  origin = resolveCompanionHttpOrigin(),
  options?: { fetcher?: FetchLike; signal?: AbortSignal; timeoutMs?: number }
): Promise<CompanionTeamTrialArchiveEntry[] | null> {
  const fetcher = options?.fetcher ?? fetch;
  const { signal, cleanup } = withTimeoutSignal(
    options?.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    options?.signal
  );
  try {
    const response = await fetcher(`${origin.replace(/\/$/, '')}/api/team-trials`, {
      method: 'GET',
      signal
    });
    if (!response.ok) return null;
    rememberCompanionHttpOrigin(origin);
    const body = (await response.json()) as { matches?: unknown };
    if (!Array.isArray(body?.matches)) return [];
    return body.matches
      .map(normalizeEntry)
      .filter((entry): entry is CompanionTeamTrialArchiveEntry => entry !== null);
  } catch {
    return null;
  } finally {
    cleanup();
  }
}

export async function discoverCompanionTeamTrials(options?: {
  fetcher?: FetchLike;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<{ origin: string; matches: CompanionTeamTrialArchiveEntry[] } | null> {
  const timeoutMs = options?.timeoutMs ?? PROBE_TIMEOUT_MS;
  const prioritized = [storedPairedOrigin(), storedRememberedOrigin()].filter(
    (origin): origin is string => origin !== null
  );
  const seen = new Set<string>();

  for (const origin of prioritized) {
    if (seen.has(origin)) continue;
    seen.add(origin);
    if (options?.signal?.aborted) return null;
    const matches = await listCompanionTeamTrials(origin, {
      fetcher: options?.fetcher,
      signal: options?.signal,
      timeoutMs
    });
    if (matches !== null) {
      rememberCompanionHttpOrigin(origin);
      return { origin, matches };
    }
  }

  const remaining = companionCandidateOrigins().filter((origin) => !seen.has(origin));
  if (!remaining.length || options?.signal?.aborted) return null;

  const results = await Promise.all(
    remaining.map(async (origin) => {
      const matches = await listCompanionTeamTrials(origin, {
        fetcher: options?.fetcher,
        signal: options?.signal,
        timeoutMs
      });
      return matches !== null ? { origin, matches } : null;
    })
  );

  const found = results.find((entry) => entry !== null) ?? null;
  if (found) rememberCompanionHttpOrigin(found.origin);
  return found;
}

export async function probeCompanionHttpOrigin(options?: {
  fetcher?: FetchLike;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<string | null> {
  const discovered = await discoverCompanionTeamTrials(options);
  return discovered?.origin ?? null;
}

export async function fetchCompanionVeterans(
  origin?: string,
  options?: { fetcher?: FetchLike; signal?: AbortSignal; timeoutMs?: number }
): Promise<Record<string, unknown>[] | null> {
  const targetOrigin = origin
    ? (normalizeLoopbackHttpOrigin(origin) ?? origin.replace(/\/$/, ''))
    : await probeCompanionHttpOrigin(options);
  if (!targetOrigin) return null;

  const fetcher = options?.fetcher ?? fetch;
  const { signal, cleanup } = withTimeoutSignal(
    options?.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    options?.signal
  );
  try {
    const response = await fetcher(`${targetOrigin.replace(/\/$/, '')}/api/veterans`, {
      method: 'GET',
      signal
    });
    if (!response.ok) return null;
    rememberCompanionHttpOrigin(targetOrigin);
    const body = (await response.json()) as { veterans?: unknown };
    if (!Array.isArray(body?.veterans)) return [];
    return body.veterans.filter(isRecord).filter((veteran) => !isBorrowedVeteran(veteran));
  } catch {
    return null;
  } finally {
    cleanup();
  }
}

export async function resolveCaptureCourses(captures: ParsedRaceCapture[]): Promise<void> {
  if (captures.some((c) => !c.courseId && c.raceInstanceId)) {
    try {
      await resolveReplayCourses(captures);
    } catch {
      return;
    }
  }

  const needsCourseMetadata = captures.some(
    (c) => c.courseId && c.teamTrial && (!c.raceDistance || c.teamTrial.distanceType === undefined)
  );
  if (!needsCourseMetadata) return;

  try {
    const data = await loadReplayCourses();
    applyCourseMetadata(captures, data.courses);
  } catch {
    return;
  }
}

export async function fetchCompanionTeamTrialCaptures(
  origin: string,
  entry: CompanionTeamTrialArchiveEntry,
  options?: { fetcher?: FetchLike; signal?: AbortSignal }
): Promise<ParsedRaceCapture[]> {
  const fetcher = options?.fetcher ?? fetch;
  const response = await fetcher(
    `${origin.replace(/\/$/, '')}/api/team-trials/${encodeURIComponent(entry.fileName)}`,
    {
      method: 'GET',
      signal: options?.signal
    }
  );
  if (!response.ok) {
    throw new Error(`Companion returned HTTP ${response.status} for ${entry.fileName}.`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  const text = entry.fileName.toLowerCase().endsWith('.gz')
    ? new TextDecoder().decode(pako.ungzip(bytes))
    : new TextDecoder().decode(bytes);
  const parsed = JSON.parse(text) as unknown;
  const captures = parseRaceCaptures(parsed, entry.fileName, entry.modifiedAtMs);
  await resolveCaptureCourses(captures);
  return captures;
}

export function broadcastCompanionTeamTrialMatch(
  match: CompanionTeamTrialMatchNotice,
  origin?: string
): void {
  const verifiedOrigin = origin ? (normalizeLoopbackHttpOrigin(origin) ?? undefined) : undefined;
  if (verifiedOrigin) rememberCompanionHttpOrigin(verifiedOrigin);
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(TEAM_TRIALS_BROADCAST_CHANNEL);
    channel.postMessage({
      type: 'team-trials-match',
      match,
      ...(verifiedOrigin ? { origin: verifiedOrigin } : {})
    });
    channel.close();
  } catch {
    return;
  }
}

export function subscribeCompanionTeamTrials(
  origin: string,
  onMatch: (match: CompanionTeamTrialMatchNotice) => void,
  options?: { fetcher?: FetchLike; connectSocket?: boolean }
): () => void {
  let closed = false;
  let socket: WebSocket | null = null;
  let channel: BroadcastChannel | null = null;
  const controller = new AbortController();
  const seen = new Set<string>();

  const deliver = (raw: unknown, noticeOrigin?: unknown) => {
    if (closed) return;
    const match = normalizeCompanionTeamTrialNotice(raw, noticeOrigin);
    if (!match || seen.has(match.fileName)) return;
    if (match.origin) rememberCompanionHttpOrigin(match.origin);
    seen.add(match.fileName);
    onMatch(match);
  };

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(TEAM_TRIALS_BROADCAST_CHANNEL);
      channel.onmessage = (
        event: MessageEvent<{ type?: unknown; match?: unknown; origin?: unknown }>
      ) => {
        if (event.data?.type === 'team-trials-match') {
          deliver(event.data.match, event.data.origin);
        }
      };
    } catch {
      channel = null;
    }
  }

  const shouldConnectSocket = options?.connectSocket ?? typeof WebSocket !== 'undefined';
  if (shouldConnectSocket && typeof window !== 'undefined') {
    const fetcher = options?.fetcher ?? fetch;
    void (async () => {
      try {
        const pairRes = await fetcher(`${origin.replace(/\/$/, '')}/pair`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ origin: window.location.origin }),
          signal: controller.signal
        });
        if (!pairRes.ok || closed) return;
        const pair = (await pairRes.json()) as { endpoint?: unknown; token?: unknown };
        if (typeof pair.endpoint !== 'string' || typeof pair.token !== 'string' || !pair.token) {
          return;
        }
        const wsUrl = new URL(pair.endpoint);
        if (!LOOPBACK_HOSTS.has(wsUrl.hostname)) return;
        wsUrl.searchParams.set('token', pair.token);
        if (closed) return;
        socket = new WebSocket(wsUrl.toString());
        socket.onmessage = (event) => {
          if (typeof event.data !== 'string') return;
          try {
            const envelope = JSON.parse(event.data) as { type?: unknown; payload?: unknown };
            if (envelope.type === 'team_trials.match') {
              deliver(envelope.payload);
            }
          } catch {
            return;
          }
        };
      } catch {
        return;
      }
    })();
  }

  return () => {
    closed = true;
    controller.abort();
    channel?.close();
    channel = null;
    if (socket) {
      socket.onmessage = null;
      socket.close();
      socket = null;
    }
  };
}
