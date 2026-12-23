import { appHttp } from '@/services/http/app-http';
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
  offset: number;
  limit: number;
  signal: AbortSignal;
}

export async function publicReplays({
  accountId,
  source,
  offset,
  limit,
  signal
}: PublicReplayQuery) {
  const page = await appHttp.request<unknown>(
    '/api/v4/companion/replays/public/' + encodeURIComponent(accountId),
    {
      query: { race_kind: source || undefined, offset, limit },
      signal,
      cache: 'no-store'
    }
  );

  return publicReplayRows(page, accountId);
}
