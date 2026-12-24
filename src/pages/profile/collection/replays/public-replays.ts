import { appHttp } from '@/services/http/app-http';
import { meetingRound } from '../../results/race-fields';
import { fields } from '../../records/records-data';
import { validShareId } from './replay-sharing';
import type { ReplayListEntry } from './replay-summary';

export function publicReplayRows(data: unknown, accountId: string): ReplayListEntry[] {
  if (!Array.isArray(data)) throw new Error('Invalid public replay list');

  return data.map((item: unknown) => {
    if (
      !fields(item) ||
      !validShareId(item.share_id) ||
      (item.visibility !== undefined && item.visibility !== 'public') ||
      item.redact_trainer === true ||
      typeof item.race_kind !== 'string' ||
      typeof item.recorded_at !== 'string' ||
      !fields(item.summary)
    ) {
      throw new Error('Invalid public replay');
    }

    return {
      replay_id: item.share_id,
      share_id: item.share_id,
      account_id: accountId,
      visibility: 'public',
      race_kind: item.race_kind,
      race_id: typeof item.race_id === 'number' ? item.race_id : null,
      cm_id: typeof item.cm_id === 'number' ? item.cm_id : null,
      recorded_at: item.recorded_at,
      summary: item.summary
    };
  });
}

interface PublicReplayQuery {
  accountId: string;
  source: string;
  meeting?: number;
  offset: number;
  limit: number;
  signal: AbortSignal;
}

export async function publicReplays({
  accountId,
  source,
  meeting,
  offset,
  limit,
  signal
}: PublicReplayQuery) {
  const page = await appHttp.request<unknown>(
    '/api/v4/companion/replays/public/' + encodeURIComponent(accountId),
    {
      query: { race_kind: source || undefined, cm_id: meeting, offset, limit },
      signal,
      cache: 'no-store'
    }
  );

  return publicReplayRows(page, accountId);
}

export function replayLobby(row: ReplayListEntry) {
  if (!fields(row.summary)) return {};

  const { round_no, race_num } = row.summary;
  if (typeof round_no !== 'number' || !Number.isInteger(round_no) || round_no < 1 || round_no > 6)
    return {};

  const round = meetingRound(round_no);
  if (round === 3) return { round, race: 1 };

  const race =
    typeof race_num === 'number' && Number.isInteger(race_num) && race_num > 0 && race_num <= 40
      ? race_num
      : undefined;
  return { round, race };
}

export function meetingReplayLabel(row: ReplayListEntry) {
  const { round, race } = replayLobby(row);
  if (round === 3) return 'Final';

  const id = row.race_id == null ? 'Race' : 'Race #' + row.race_id;
  if (!round) return id;

  return 'Round ' + round + ' / ' + (race ? 'Race ' + race : id);
}
