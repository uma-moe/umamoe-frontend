import { finalStanding, type PaceScenario } from '../turn-pace';

export interface StoredLogScore {
  historicalLogScore: number | null;
  historicalLogScoreRuns: number | null;
  currentLogScore: number | null;
  logScoreLockedAt: string | null;
}

export interface ResolvedLogScore {
  rank: number;
  locked: boolean;
  preliminary: boolean;
  historicalRank: number | null;
  historicalRuns: number | null;
  lockedAt: string | null;
  runs: number | null;
  difference: number | null;
}

function parsePercentile(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 100) {
    return null;
  }
  return value;
}

function parsePositiveInt(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) return null;
  return value;
}

function parseIsoTimestamp(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  return Number.isFinite(Date.parse(value)) ? value : null;
}

export function readStoredLogScore(fields: ReadonlyMap<string, unknown>): StoredLogScore {
  return {
    historicalLogScore: parsePercentile(fields.get('historical_log_score')),
    historicalLogScoreRuns: parsePositiveInt(fields.get('historical_log_score_runs')),
    currentLogScore: parsePercentile(fields.get('current_log_score')),
    logScoreLockedAt: parseIsoTimestamp(fields.get('log_score_locked_at'))
  };
}

export function storedLogScoreFromRow(row: {
  historical_log_score?: number | null;
  historical_log_score_runs?: number | null;
  current_log_score?: number | null;
  log_score_locked_at?: string | null;
}): StoredLogScore {
  return {
    historicalLogScore: parsePercentile(row.historical_log_score),
    historicalLogScoreRuns: parsePositiveInt(row.historical_log_score_runs),
    currentLogScore: parsePercentile(row.current_log_score),
    logScoreLockedAt: parseIsoTimestamp(row.log_score_locked_at)
  };
}

export function resolveLogScore({
  score,
  scenario,
  stored,
  example = false
}: {
  score: number | null | undefined;
  scenario: PaceScenario | undefined;
  stored?: Partial<StoredLogScore> | null;
  example?: boolean;
}): ResolvedLogScore | null {
  const standing = finalStanding(score, scenario);
  const current = parsePercentile(stored?.currentLogScore);
  const historical = parsePercentile(stored?.historicalLogScore);
  const historicalRuns = parsePositiveInt(stored?.historicalLogScoreRuns);
  const lockedAt = parseIsoTimestamp(stored?.logScoreLockedAt);

  if (!example && lockedAt !== null && current !== null) {
    return {
      rank: current,
      locked: true,
      preliminary: false,
      historicalRank: historical,
      historicalRuns,
      lockedAt,
      runs: standing?.runs ?? historicalRuns,
      difference: standing?.difference ?? null
    };
  }

  if (!standing) return null;

  return {
    rank: standing.rank,
    locked: false,
    preliminary: !example,
    historicalRank: null,
    historicalRuns: null,
    lockedAt: null,
    runs: standing.runs,
    difference: standing.difference
  };
}

export function formatLockDate(iso: string | null): string | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return null;
  return new Date(parsed).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  });
}
