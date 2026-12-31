import type { ArchivedCareerEntry } from '@/pages/companion/connection/umapyon-uploads-client';

const FALLBACK_WINDOW_MS = 5 * 60 * 1000;

export type LocalCareerSyncReason = 'missing' | 'finished_locally';

export interface CloudRunComparable {
  run_id: string;
  card_id: number | null;
  scenario_id: number;
  status: string;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface LocalCareerDiffItem {
  entry: ArchivedCareerEntry;
  reason: LocalCareerSyncReason;
  cloudRunId: string | null;
  cloudStatus: string | null;
}

export interface DiffLocalCareersOptions {
  windowExhausted?: boolean;
}

function parseTimestampMs(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function localTimestampMs(entry: ArchivedCareerEntry): number {
  return (
    parseTimestampMs(entry.completed_at) ??
    parseTimestampMs(entry.started_at) ??
    entry.modified_at_ms
  );
}

function cloudTimestampMs(run: CloudRunComparable): number | null {
  return (
    parseTimestampMs(run.completed_at) ??
    parseTimestampMs(run.started_at) ??
    parseTimestampMs(run.created_at)
  );
}

function fallbackTimeDeltaMs(local: ArchivedCareerEntry, cloud: CloudRunComparable): number | null {
  const localCompleted = parseTimestampMs(local.completed_at);
  const cloudCompleted = parseTimestampMs(cloud.completed_at);
  if (localCompleted !== null && cloudCompleted !== null) {
    const delta = Math.abs(localCompleted - cloudCompleted);
    if (delta <= FALLBACK_WINDOW_MS) return delta;
  }

  const localStarted = parseTimestampMs(local.started_at);
  const cloudStarted = parseTimestampMs(cloud.started_at) ?? parseTimestampMs(cloud.created_at);
  if (localStarted !== null && cloudStarted !== null) {
    const delta = Math.abs(localStarted - cloudStarted);
    if (delta <= FALLBACK_WINDOW_MS) return delta;
  }

  return null;
}

function findMatchingCloudRun(
  local: ArchivedCareerEntry,
  cloudRuns: readonly CloudRunComparable[],
  cloudById: ReadonlyMap<string, CloudRunComparable>,
  matchedIds: ReadonlySet<string>
): CloudRunComparable | null {
  if (local.run_id) {
    return cloudById.get(local.run_id) ?? null;
  }

  if (local.card_id <= 0) return null;

  let bestMatch: CloudRunComparable | null = null;
  let bestDelta = FALLBACK_WINDOW_MS + 1;

  for (const cloud of cloudRuns) {
    if (matchedIds.has(cloud.run_id)) continue;
    if (cloud.card_id !== local.card_id || cloud.scenario_id !== local.scenario_id) continue;

    const delta = fallbackTimeDeltaMs(local, cloud);
    if (delta !== null && delta < bestDelta) {
      bestDelta = delta;
      bestMatch = cloud;
    }
  }

  return bestMatch;
}

function oldestCloudTimestampMs(cloudRuns: readonly CloudRunComparable[]): number | null {
  let oldest: number | null = null;
  for (const run of cloudRuns) {
    const ts = cloudTimestampMs(run);
    if (ts !== null && (oldest === null || ts < oldest)) oldest = ts;
  }
  return oldest;
}

export function diffLocalCareers(
  localCareers: readonly ArchivedCareerEntry[],
  cloudRuns: readonly CloudRunComparable[],
  options?: DiffLocalCareersOptions
): LocalCareerDiffItem[] {
  const cloudById = new Map<string, CloudRunComparable>();
  for (const run of cloudRuns) {
    if (run.run_id) cloudById.set(run.run_id, run);
  }

  const matchedIds = new Set<string>();
  const windowCutoffMs = options?.windowExhausted ? oldestCloudTimestampMs(cloudRuns) : null;
  const items: LocalCareerDiffItem[] = [];

  for (const entry of localCareers) {
    const matched = findMatchingCloudRun(entry, cloudRuns, cloudById, matchedIds);
    if (matched) {
      matchedIds.add(matched.run_id);
      if (entry.finished && matched.status !== 'completed') {
        items.push({
          entry,
          reason: 'finished_locally',
          cloudRunId: matched.run_id,
          cloudStatus: matched.status
        });
      }
      continue;
    }

    if (windowCutoffMs !== null) {
      const localTs = localTimestampMs(entry);
      if (localTs > 0 && localTs < windowCutoffMs - FALLBACK_WINDOW_MS) {
        continue;
      }
    }

    items.push({
      entry,
      reason: 'missing',
      cloudRunId: null,
      cloudStatus: null
    });
  }

  items.sort(
    (a, b) =>
      localTimestampMs(b.entry) - localTimestampMs(a.entry) ||
      b.entry.dir_name.localeCompare(a.entry.dir_name)
  );

  return items;
}

export function localCareersHeading(items: readonly LocalCareerDiffItem[]): string {
  const count = items.length;
  const allFinishedLocally = count > 0 && items.every((item) => item.reason === 'finished_locally');
  const allMissing = count > 0 && items.every((item) => item.reason === 'missing');

  if (allMissing) {
    return count === 1
      ? '1 local career is not on uma.moe'
      : `${count} local careers are not on uma.moe`;
  }

  if (allFinishedLocally) {
    return count === 1
      ? '1 local career finished locally'
      : `${count} local careers finished locally`;
  }

  return `${count} local careers are not synced to uma.moe`;
}

export function localCareerStatusLabel(reason: LocalCareerSyncReason): string {
  return reason === 'finished_locally' ? 'Finished locally' : 'Not uploaded';
}
