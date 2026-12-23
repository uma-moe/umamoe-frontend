import * as pako from 'pako';
import {
  companionCandidateOrigins,
  rememberCompanionHttpOrigin,
  resolveCompanionHttpOrigin
} from '@/lib/race/capture/companion-team-trials';
import type { RaceReplayRow } from '../companion-repository';

const DEFAULT_TIMEOUT_MS = 2500;
const PROBE_TIMEOUT_MS = 800;
const DEDUPE_WINDOW_MS = 10_000;

export type RecordedRaceKind = 'cm' | 'room_match' | 'tt';

export type RecordedRaceSource = 'local' | 'cloud' | 'both';

export interface LocalRaceArchiveEntry {
  kind: RecordedRaceKind;
  fileName: string;
  sizeBytes: number;
  modifiedAtMs: number;
  replayId?: string;
}

export interface CompanionRaceRequestOptions {
  fetcher?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface RecordedRaceItem {
  id: string;
  source: RecordedRaceSource;
  kind: RecordedRaceKind;
  recordedAtMs: number;
  localEntry?: LocalRaceArchiveEntry;
  cloudRow?: RaceReplayRow;
  courseId: number | null;
  raceId: number | null;
  cmId: number | null;
  rounds: number | null;
  totalScore: number | null;
  opponent: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asNonNegativeInt(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.trunc(num) : fallback;
}

function asOptionalPositiveInt(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const parsed = Math.trunc(value);
  return parsed > 0 ? parsed : null;
}

function asOptionalNonNegativeInt(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const parsed = Math.trunc(value);
  return parsed >= 0 ? parsed : null;
}

function asOptionalNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isSafeArchiveFileName(fileName: string): boolean {
  return (
    fileName.length > 0 &&
    !fileName.includes('/') &&
    !fileName.includes('\\') &&
    !fileName.includes('..')
  );
}

export function normalizeRecordedRaceKind(raw: unknown): RecordedRaceKind | null {
  if (typeof raw !== 'string') return null;

  const normalized = raw.trim().toLowerCase();
  switch (normalized) {
    case 'cm':
    case 'champions_meeting':
    case 'champions-meeting':
      return 'cm';
    case 'room_match':
    case 'room-match':
    case 'room':
      return 'room_match';
    case 'tt':
    case 'team_trials':
    case 'team-trials':
    case 'team_stadium':
      return 'tt';
    default:
      return null;
  }
}

function normalizeLocalRaceEntry(value: unknown): LocalRaceArchiveEntry | null {
  if (!isRecord(value)) return null;

  const kind = normalizeRecordedRaceKind(value.kind ?? value.race_kind ?? value.raceKind);
  if (!kind) return null;

  const rawFileName = value.fileName ?? value.file_name;
  const fileName = typeof rawFileName === 'string' ? rawFileName.trim() : '';
  if (!isSafeArchiveFileName(fileName)) return null;

  const replayId = asOptionalNonEmptyString(value.replayId ?? value.replay_id);
  return {
    kind,
    fileName,
    sizeBytes: asNonNegativeInt(value.sizeBytes ?? value.size_bytes),
    modifiedAtMs: asNonNegativeInt(value.modifiedAtMs ?? value.modified_at_ms),
    ...(replayId ? { replayId } : {})
  };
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

function isGzipBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

export async function listCompanionRaces(
  origin = resolveCompanionHttpOrigin(),
  options?: CompanionRaceRequestOptions
): Promise<LocalRaceArchiveEntry[] | null> {
  const fetcher = options?.fetcher ?? fetch;
  const { signal, cleanup } = withTimeoutSignal(
    options?.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    options?.signal
  );

  try {
    const response = await fetcher(`${origin.replace(/\/$/, '')}/api/races`, {
      method: 'GET',
      signal
    });
    if (!response.ok) return null;

    rememberCompanionHttpOrigin(origin);
    const body = (await response.json()) as { races?: unknown } | unknown[];
    const list = Array.isArray(body) ? body : body?.races;
    if (!Array.isArray(list)) return [];

    return list
      .map(normalizeLocalRaceEntry)
      .filter((entry): entry is LocalRaceArchiveEntry => entry !== null);
  } catch {
    return null;
  } finally {
    cleanup();
  }
}

export async function discoverCompanionRaces(
  options?: CompanionRaceRequestOptions
): Promise<{ origin: string; races: LocalRaceArchiveEntry[] } | null> {
  const timeoutMs = options?.timeoutMs ?? PROBE_TIMEOUT_MS;
  const candidates = companionCandidateOrigins();

  for (const origin of candidates) {
    if (options?.signal?.aborted) return null;

    const races = await listCompanionRaces(origin, {
      fetcher: options?.fetcher,
      signal: options?.signal,
      timeoutMs
    });
    if (races !== null) {
      rememberCompanionHttpOrigin(origin);
      return { origin, races };
    }
  }

  return null;
}

export async function fetchCompanionRacePayload(
  kind: RecordedRaceKind,
  fileName: string,
  origin = resolveCompanionHttpOrigin(),
  options?: CompanionRaceRequestOptions
): Promise<unknown> {
  const cleanFileName = fileName.trim();
  if (!isSafeArchiveFileName(cleanFileName)) {
    throw new Error('Invalid race archive file name.');
  }

  const fetcher = options?.fetcher ?? fetch;
  const { signal, cleanup } = withTimeoutSignal(
    options?.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    options?.signal
  );

  try {
    const url = `${origin.replace(/\/$/, '')}/api/races/${encodeURIComponent(kind)}/${encodeURIComponent(cleanFileName)}`;
    const response = await fetcher(url, { method: 'GET', signal });
    if (!response.ok) {
      throw new Error(`Companion returned HTTP ${response.status} for ${cleanFileName}.`);
    }

    rememberCompanionHttpOrigin(origin);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const text = isGzipBytes(bytes)
      ? new TextDecoder().decode(pako.ungzip(bytes))
      : new TextDecoder().decode(bytes);
    return JSON.parse(text) as unknown;
  } finally {
    cleanup();
  }
}

function cloudRecordedAtMs(row: RaceReplayRow): number {
  const recorded = Date.parse(row.recorded_at);
  if (Number.isFinite(recorded)) return recorded;

  const created = Date.parse(row.created_at);
  return Number.isFinite(created) ? created : 0;
}

function extractCloudSummaryFields(row: RaceReplayRow): {
  courseId: number | null;
  raceId: number | null;
  cmId: number | null;
  rounds: number | null;
  totalScore: number | null;
  opponent: string | null;
} {
  const summary = isRecord(row.summary) ? row.summary : {};

  return {
    courseId: asOptionalPositiveInt(summary.course_id ?? summary.courseId),
    raceId: row.race_id ?? asOptionalPositiveInt(summary.race_id ?? summary.raceId),
    cmId: row.cm_id ?? asOptionalPositiveInt(summary.cm_id ?? summary.cmId),
    rounds: asOptionalNonNegativeInt(summary.rounds ?? summary.round_count ?? summary.roundCount),
    totalScore: asOptionalNonNegativeInt(
      summary.total_score ?? summary.totalScore ?? summary.score
    ),
    opponent: asOptionalNonEmptyString(
      summary.opponent ?? summary.opponent_name ?? summary.opponentName
    )
  };
}

interface NormalizedCloudRace {
  kind: RecordedRaceKind;
  recordedAtMs: number;
  row: RaceReplayRow;
}

function findMatchingCloudIndex(
  localEntry: LocalRaceArchiveEntry,
  cloudItems: NormalizedCloudRace[],
  matchedCloudIndices: Set<number>
): number {
  for (const [index, candidate] of cloudItems.entries()) {
    if (matchedCloudIndices.has(index) || candidate.kind !== localEntry.kind) continue;

    const replayId = candidate.row.replay_id;
    const matches = localEntry.replayId
      ? localEntry.replayId === replayId
      : replayId && localEntry.fileName.includes(replayId);
    if (matches) return index;
  }

  // A known replay ID takes precedence over nearby recording times.
  if (localEntry.replayId || !localEntry.modifiedAtMs) return -1;

  let bestIndex = -1;
  let bestDelta = DEDUPE_WINDOW_MS + 1;

  for (const [i, candidate] of cloudItems.entries()) {
    if (matchedCloudIndices.has(i) || !candidate.recordedAtMs) continue;
    if (candidate.kind !== localEntry.kind) continue;

    const delta = Math.abs(localEntry.modifiedAtMs - candidate.recordedAtMs);
    if (delta <= DEDUPE_WINDOW_MS && delta < bestDelta) {
      bestDelta = delta;
      bestIndex = i;
    }
  }

  return bestIndex;
}

export function mergeRecordedRaces(
  local: LocalRaceArchiveEntry[],
  cloud: RaceReplayRow[]
): RecordedRaceItem[] {
  const normalizedCloud: NormalizedCloudRace[] = [];
  for (const row of cloud) {
    const kind = normalizeRecordedRaceKind(row.race_kind);
    if (!kind) continue;

    normalizedCloud.push({
      kind,
      recordedAtMs: cloudRecordedAtMs(row),
      row
    });
  }

  const matchedCloudIndices = new Set<number>();
  const merged: RecordedRaceItem[] = [];

  for (const localEntry of local) {
    const matchIndex = findMatchingCloudIndex(localEntry, normalizedCloud, matchedCloudIndices);
    const matched = normalizedCloud[matchIndex];
    if (matched) {
      matchedCloudIndices.add(matchIndex);
      merged.push({
        id: matched.row.replay_id,
        source: 'both',
        kind: matched.kind,
        recordedAtMs: matched.recordedAtMs || localEntry.modifiedAtMs,
        localEntry,
        cloudRow: matched.row,
        ...extractCloudSummaryFields(matched.row)
      });
      continue;
    }

    merged.push({
      id: `local:${localEntry.kind}:${localEntry.fileName}`,
      source: 'local',
      kind: localEntry.kind,
      recordedAtMs: localEntry.modifiedAtMs,
      localEntry,
      courseId: null,
      raceId: null,
      cmId: null,
      rounds: null,
      totalScore: null,
      opponent: null
    });
  }

  for (const [i, item] of normalizedCloud.entries()) {
    if (matchedCloudIndices.has(i)) continue;

    merged.push({
      id: item.row.replay_id,
      source: 'cloud',
      kind: item.kind,
      recordedAtMs: item.recordedAtMs,
      cloudRow: item.row,
      ...extractCloudSummaryFields(item.row)
    });
  }

  merged.sort((a, b) => b.recordedAtMs - a.recordedAtMs || a.id.localeCompare(b.id));
  return merged;
}
