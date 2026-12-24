import { trainerDisplayName } from '@/lib/profile/trainer-name';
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
    !Array.isArray(row.cards) ||
    typeof row.updated_at !== 'string'
  )
    throw new Error('Invalid competition report');

  const anonymous = kind === 'cm' && row.account_id == null;
  const account = typeof row.account_id === 'string' ? row.account_id : null;
  if (!anonymous && (account == null || !/^\d{1,20}$/.test(account)))
    throw new Error('Invalid competition report');

  const event = integer(row.event, 1);
  if (kind === 'cm' && row.region != null && row.region !== 'global' && row.region !== 'jp') {
    throw new Error('Invalid cup region');
  }

  const region: CompetitionRegion = row.region === 'jp' ? 'jp' : 'global';
  const name = typeof row.name === 'string' ? row.name : null;
  const final = optionalCount(row.final);
  const finalRank = final === 0 ? null : final;
  const summary = {
    event,
    finished: row.final_played === true || finalRank != null,
    anonymous,
    account,
    name: anonymous ? 'Anonymous' : trainerDisplayName(name, account),
    date: row.updated_at,
    cards: row.cards.slice(0, 3).map((id: unknown) => integer(id, 1)),
    href: account
      ? `/logs/${kind}/${account}/${event}` + (kind === 'cm' && region === 'jp' ? '?region=jp' : '')
      : null,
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
    finalist: row.finalist === true || finalRank != null,
    finalRank,
    score: optionalCount(row.score),
    rank: row.ranking == null || row.ranking === 0 ? null : integer(row.ranking, 1),
    region: typeof row.region === 'string' ? row.region.toUpperCase() : ''
  };
}

export type CupUpload = Extract<ReturnType<typeof readReport>, { kind: 'cm' }>;
export type LeagueUpload = Extract<ReturnType<typeof readReport>, { kind: 'loh' }>;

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
