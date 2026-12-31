import { parseUploadHealth, type UploadHealth } from './upload-health';

const DEFAULT_COMPANION_HTTP_ORIGIN = 'http://127.0.0.1:42420';
const COMPANION_HTTP_ORIGIN_STORAGE_KEY = 'uma:companion-http-origin';
const PAIRING_STORAGE_KEY = 'uma:companion-pairing';
const LOOPBACK_HOSTS = new Set(['127.0.0.1', '[::1]', 'localhost']);
const PROBE_TIMEOUT_MS = 1500;
const ACTION_TIMEOUT_MS = 5000;
const UPLOAD_TIMEOUT_MS = 15_000;

export interface ArchivedCareerEntry {
  dir_name: string;
  run_id: string | null;
  card_id: number;
  scenario_id: number;
  region: string;
  turn_count: number;
  last_turn: number;
  finished: boolean;
  rank_score: number | null;
  started_at: string | null;
  completed_at: string | null;
  modified_at_ms: number;
}

export interface LocalCareersResponse {
  archive_dir: string | null;
  careers: ArchivedCareerEntry[];
}

export interface UploadRetryResponse {
  retried: number;
  health: UploadHealth;
}

export interface UploadDismissResponse {
  dismissed: number;
  health: UploadHealth;
}

export interface LocalCareerUploadResponse {
  ok: boolean;
  run_id: string;
  status: string;
  turn_count: number;
  queued: boolean;
}

export interface UmapyonLocalRequestOptions {
  origin?: string;
  fetcher?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asNonNegativeInt(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback;
  return Math.trunc(value);
}

function asOptionalInt(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.trunc(value);
}

function asOptionalText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isSafeArchiveDirName(dirName: string): boolean {
  return (
    dirName.length > 0 &&
    !dirName.includes('/') &&
    !dirName.includes('\\') &&
    !dirName.includes('..')
  );
}

export function normalizeLoopbackOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!LOOPBACK_HOSTS.has(parsed.hostname)) return null;
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

function httpOriginFromWs(wsEndpoint: string): string | null {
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
    return typeof parsed.endpoint === 'string' ? httpOriginFromWs(parsed.endpoint) : null;
  } catch {
    return null;
  }
}

function storedRememberedOrigin(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(COMPANION_HTTP_ORIGIN_STORAGE_KEY);
    return raw ? normalizeLoopbackOrigin(raw) : null;
  } catch {
    return null;
  }
}

function rememberOrigin(origin: string): void {
  const normalized = normalizeLoopbackOrigin(origin);
  if (!normalized || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COMPANION_HTTP_ORIGIN_STORAGE_KEY, normalized);
  } catch {
    return;
  }
}

export function resolveUmapyonHttpOrigin(explicitOrigin?: string): string {
  const explicit = explicitOrigin ? normalizeLoopbackOrigin(explicitOrigin) : null;
  return (
    explicit ?? storedPairedOrigin() ?? storedRememberedOrigin() ?? DEFAULT_COMPANION_HTTP_ORIGIN
  );
}

export function candidateUmapyonHttpOrigins(explicitOrigin?: string): string[] {
  const origins: string[] = [];
  const seen = new Set<string>();
  const add = (origin: string | null) => {
    if (!origin || seen.has(origin)) return;
    seen.add(origin);
    origins.push(origin);
  };

  if (explicitOrigin) {
    add(normalizeLoopbackOrigin(explicitOrigin));
    return origins;
  }

  add(storedPairedOrigin());
  add(storedRememberedOrigin());
  add(DEFAULT_COMPANION_HTTP_ORIGIN);
  return origins;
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

function parseArchivedCareerEntry(value: unknown): ArchivedCareerEntry | null {
  if (!isRecord(value)) return null;

  const dirName = asOptionalText(value.dir_name);
  if (!dirName || !isSafeArchiveDirName(dirName)) return null;

  return {
    dir_name: dirName,
    run_id: asOptionalText(value.run_id),
    card_id: asNonNegativeInt(value.card_id),
    scenario_id: asNonNegativeInt(value.scenario_id),
    region: asOptionalText(value.region) ?? 'global',
    turn_count: asNonNegativeInt(value.turn_count),
    last_turn: asNonNegativeInt(value.last_turn),
    finished: value.finished === true,
    rank_score: asOptionalInt(value.rank_score),
    started_at: asOptionalText(value.started_at),
    completed_at: asOptionalText(value.completed_at),
    modified_at_ms: asNonNegativeInt(value.modified_at_ms)
  };
}

async function fetchJsonOnOrigin(
  origin: string,
  path: string,
  init: RequestInit,
  timeoutMs: number,
  options?: UmapyonLocalRequestOptions
): Promise<unknown | null> {
  const fetcher = options?.fetcher ?? fetch;
  const { signal, cleanup } = withTimeoutSignal(options?.timeoutMs ?? timeoutMs, options?.signal);

  try {
    const response = await fetcher(`${origin}${path}`, { ...init, signal });
    if (!response.ok) return null;

    rememberOrigin(origin);
    return (await response.json()) as unknown;
  } catch {
    return null;
  } finally {
    cleanup();
  }
}

export async function getUploadStatus(
  options?: UmapyonLocalRequestOptions
): Promise<{ origin: string; health: UploadHealth } | null> {
  for (const origin of candidateUmapyonHttpOrigins(options?.origin)) {
    if (options?.signal?.aborted) return null;

    const payload = await fetchJsonOnOrigin(
      origin,
      '/api/uploads/status',
      { method: 'GET', cache: 'no-store' },
      PROBE_TIMEOUT_MS,
      options
    );
    const health = parseUploadHealth(payload);
    if (health) return { origin, health };
  }

  return null;
}

export async function retryUploads(
  seqs?: readonly number[],
  options?: UmapyonLocalRequestOptions
): Promise<UploadRetryResponse | null> {
  const origin = resolveUmapyonHttpOrigin(options?.origin);
  const body = seqs && seqs.length > 0 ? { seqs: [...seqs] } : {};
  const payload = await fetchJsonOnOrigin(
    origin,
    '/api/uploads/retry',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    },
    ACTION_TIMEOUT_MS,
    options
  );
  if (!isRecord(payload)) return null;

  const health = parseUploadHealth(payload.health);
  if (!health) return null;

  return {
    retried: asNonNegativeInt(payload.retried),
    health
  };
}

export async function dismissUploads(
  seqs?: readonly number[],
  options?: UmapyonLocalRequestOptions
): Promise<UploadDismissResponse | null> {
  const origin = resolveUmapyonHttpOrigin(options?.origin);
  const body = seqs && seqs.length > 0 ? { seqs: [...seqs] } : {};
  const payload = await fetchJsonOnOrigin(
    origin,
    '/api/uploads/dismiss',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    },
    ACTION_TIMEOUT_MS,
    options
  );
  if (!isRecord(payload)) return null;

  const health = parseUploadHealth(payload.health);
  if (!health) return null;

  return {
    dismissed: asNonNegativeInt(payload.dismissed),
    health
  };
}

export async function listLocalCareers(
  options?: UmapyonLocalRequestOptions
): Promise<{ origin: string; data: LocalCareersResponse } | null> {
  for (const origin of candidateUmapyonHttpOrigins(options?.origin)) {
    if (options?.signal?.aborted) return null;

    const payload = await fetchJsonOnOrigin(
      origin,
      '/api/careers',
      { method: 'GET', cache: 'no-store' },
      PROBE_TIMEOUT_MS,
      options
    );
    if (!isRecord(payload) || !Array.isArray(payload.careers)) continue;

    const careers = payload.careers
      .map(parseArchivedCareerEntry)
      .filter((entry): entry is ArchivedCareerEntry => entry !== null);

    return {
      origin,
      data: {
        archive_dir: asOptionalText(payload.archive_dir),
        careers
      }
    };
  }

  return null;
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const text = (await response.text()).trim();
    if (!text) return `Umapyon returned HTTP ${response.status}.`;
    try {
      const parsed = JSON.parse(text) as { error?: unknown; message?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) return parsed.error.trim();
      if (typeof parsed.message === 'string' && parsed.message.trim()) return parsed.message.trim();
    } catch {
      return text;
    }
    return `Umapyon returned HTTP ${response.status}.`;
  } catch {
    return `Umapyon returned HTTP ${response.status}.`;
  }
}

export async function uploadLocalCareer(
  dirName: string,
  accountId?: string,
  options?: UmapyonLocalRequestOptions
): Promise<LocalCareerUploadResponse> {
  const cleanDirName = dirName.trim();
  if (!isSafeArchiveDirName(cleanDirName)) {
    throw new Error('Invalid local career folder name.');
  }

  const origin = resolveUmapyonHttpOrigin(options?.origin);
  const fetcher = options?.fetcher ?? fetch;
  const { signal, cleanup } = withTimeoutSignal(
    options?.timeoutMs ?? UPLOAD_TIMEOUT_MS,
    options?.signal
  );

  try {
    const body = accountId?.trim() ? { account_id: accountId.trim() } : {};
    const response = await fetcher(
      `${origin}/api/careers/${encodeURIComponent(cleanDirName)}/upload`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal
      }
    );

    if (!response.ok) {
      throw new Error(await readErrorMessage(response));
    }

    rememberOrigin(origin);
    const payload = (await response.json()) as unknown;
    if (!isRecord(payload)) {
      throw new Error('Unexpected response from Umapyon.');
    }

    return {
      ok: payload.ok === true,
      run_id: asOptionalText(payload.run_id) ?? '',
      status: asOptionalText(payload.status) ?? '',
      turn_count: asNonNegativeInt(payload.turn_count),
      queued: payload.queued === true
    };
  } catch (reason: unknown) {
    if (reason instanceof Error && reason.name === 'AbortError') {
      throw new Error('Timed out waiting for Umapyon.');
    }
    if (reason instanceof Error) throw reason;
    throw new Error('Could not reach Umapyon.');
  } finally {
    cleanup();
  }
}
