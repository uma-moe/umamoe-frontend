import type { CompetitionRegion } from '@/lib/game-data/profile/profile-catalog';
import { appHttp } from '@/services/http/app-http';
import { teamRecord } from '@/pages/profile/results/team-record';
import { fields } from '@/pages/profile/records/records-data';

export type Competition = 'cm' | 'loh';
export const reportPageSize = 25;
const endpoint = '/api/v4/companion/competition-logs';

function integer(value: unknown, min = 0): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min)
    throw new Error('Invalid competition result');
  return value;
}

function optionalCount(value: unknown) {
  return value == null ? null : integer(value);
}

function readReport(row: unknown, kind: Competition) {
  if (
    !fields(row) ||
    row.kind !== kind ||
    typeof row.account_id !== 'string' ||
    !/^\d{1,20}$/.test(row.account_id) ||
    !Array.isArray(row.cards) ||
    typeof row.updated_at !== 'string'
  )
    throw new Error('Invalid competition report');

  const event = integer(row.event, 1);
  if (kind === 'cm' && row.region != null && row.region !== 'global' && row.region !== 'jp') {
    throw new Error('Invalid cup region');
  }

  const region: CompetitionRegion = row.region === 'jp' ? 'jp' : 'global';
  const summary = {
    event,
    finished: row.final_played === true || (optionalCount(row.final) ?? 0) > 0,
    account: row.account_id,
    name:
      typeof row.name === 'string' && row.name.trim()
        ? row.name.trim()
        : 'Trainer ' + row.account_id,
    date: row.updated_at,
    cards: row.cards.slice(0, 3).map((id: unknown) => integer(id, 1)),
    href:
      `/logs/${kind}/${row.account_id}/${event}` +
      (kind === 'cm' && region === 'jp' ? '?region=jp' : ''),
    record: teamRecord(row.wins, row.losses)
  };
  if (kind === 'cm') {
    return {
      ...summary,
      kind,
      region,
      league: typeof row.league === 'string' ? row.league.trim() : '',
      phase: optionalCount(row.round_no),
      fullEntry: row.full_entry === true
    };
  }

  return {
    ...summary,
    kind,
    phase: optionalCount(row.stage),
    step: optionalCount(row.stage_step),
    score: optionalCount(row.score),
    rank: row.ranking == null || row.ranking === 0 ? null : integer(row.ranking, 1),
    region: typeof row.region === 'string' ? row.region.toUpperCase() : ''
  };
}

export type CupUpload = Extract<ReturnType<typeof readReport>, { kind: 'cm' }>;

export function readReports(rows: unknown, kind: Competition) {
  if (!Array.isArray(rows)) throw new Error('Invalid community reports');
  return rows.map((row) => readReport(row, kind));
}

interface Filters {
  kind: Competition;
  region?: CompetitionRegion;
  event?: string;
  trainer?: string;
  offset: number;
  limit: number;
}

export async function fetchReports(filters: Filters, signal: AbortSignal) {
  const data = await appHttp.request<unknown>(endpoint, { query: { ...filters }, signal });
  return readReports(data, filters.kind);
}

export async function fetchEvents(
  kind: Competition,
  signal: AbortSignal,
  region?: CompetitionRegion
) {
  const data = await appHttp.request<unknown>(endpoint + '/events', {
    query: { kind, region },
    signal
  });
  if (!Array.isArray(data)) throw new Error('Invalid competition list');
  return data.map((id) => integer(id, 1));
}
