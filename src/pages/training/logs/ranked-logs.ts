import {
  boardRows,
  readStanding,
  trainingLink,
  type RunFilters
} from '@/pages/rankings/records/record-boards';
import { sharedRunPath } from '../run-links';
import { logKey, readLogBuild, traineeFallback, type RunSummary } from './log-repository';
import { readStoredLogScore } from './log-score-state';

export function rankedLog(raw: unknown, index: number, filters: RunFilters): RunSummary {
  const row = readStanding(raw);
  const fields =
    row.share && raw && typeof raw === 'object'
      ? new Map<string, unknown>(Object.entries(raw))
      : new Map<string, unknown>();
  const recordedRegion = fields.get('region');
  const region =
    recordedRegion === 'global' || recordedRegion === 'jp' ? recordedRegion : filters.region;
  const turns = fields.get('turn_count');
  const date = fields.get('completed_at');
  const canAnalyze = row.scenario && row.card && region !== 'all';
  const analytics = canAnalyze
    ? trainingLink(
        {
          region,
          mode: filters.mode,
          scenario: String(row.scenario),
          card: String(row.card)
        },
        'statistics',
        row.score
      )
    : null;

  return {
    key: row.share ? logKey({ kind: 'shared', share: row.share }) : 'rank.' + index,
    href: row.share ? sharedRunPath(row.share) : null,
    name: row.name,
    fallback: traineeFallback(row.card),
    card: row.card,
    scenario: row.scenario ?? 0,
    score: row.score,
    ...readStoredLogScore(fields),
    hasTurnLog: row.fullLog,
    region: region === 'all' ? '-' : region.toUpperCase(),
    turns: typeof turns === 'number' && Number.isSafeInteger(turns) && turns >= 0 ? turns : null,
    date: typeof date === 'string' ? date : null,
    trainerAccount: row.account ?? undefined,
    ranking: { rank: row.rank, total: row.total, analytics },
    ...readLogBuild(fields, row.fullLog)
  };
}

export async function listRankedLogs({
  filters,
  page,
  trainer,
  signal
}: {
  filters: RunFilters;
  page: number;
  trainer: string;
  signal: AbortSignal;
}) {
  const rows = await boardRows(
    {
      board: 'runs',
      card: filters.card || undefined,
      scenario: filters.scenario || undefined,
      region: filters.region,
      independent: filters.mode === 'independent',
      support: filters.support || undefined,
      trainer: trainer || undefined,
      newest: filters.order === 'recent'
    },
    page,
    signal
  );

  return rows.map((row, index) => rankedLog(row, index, filters));
}
