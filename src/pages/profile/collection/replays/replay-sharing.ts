import type { RaceReplayRow } from '@/pages/companion/companion-repository';
import { appHttp } from '@/services/http/app-http';
import { fields } from '../../records/records-data';
import { replaySourceName } from './replay-sources';

export type ReplayVisibility = RaceReplayRow['visibility'];

export type ReplayAccess =
  { visibility: 'private'; shareId: null } | { visibility: 'unlisted' | 'public'; shareId: string };

export function isReplayVisibility(value: unknown): value is ReplayVisibility {
  return value === 'private' || value === 'public' || value === 'unlisted';
}

export function validShareId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

export function replayLink(shareId: unknown) {
  return validShareId(shareId) ? new URL('/replays/' + shareId, window.location.origin).href : null;
}

interface ShareRequest {
  accountId: string;
  replayId: string;
  visibility: ReplayVisibility;
}

export async function setReplayVisibility({
  accountId,
  replayId,
  visibility
}: ShareRequest): Promise<ReplayAccess> {
  const path =
    '/api/v4/companion/replays/' +
    encodeURIComponent(accountId) +
    '/' +
    encodeURIComponent(replayId) +
    '/share';
  const data = await appHttp.request<unknown>(path, {
    method: 'PATCH',
    body: { visibility, redact_trainer: visibility !== 'public' },
    cache: 'no-store'
  });

  if (!fields(data) || data.replay_id !== replayId || data.visibility !== visibility) {
    throw new Error('Invalid replay visibility response');
  }

  if (visibility === 'private') {
    if (data.share_id != null) throw new Error('Replay link was not revoked');

    return { visibility, shareId: null };
  }

  if (!validShareId(data.share_id)) throw new Error('Missing replay share link');

  return { visibility, shareId: data.share_id };
}

export async function getSharedReplay(shareId: string, signal: AbortSignal) {
  if (!validShareId(shareId)) throw new Error('Invalid replay link');

  const data = await appHttp.request<unknown>('/api/v4/companion/shares/replays/' + shareId, {
    query: { include_payload: true },
    signal,
    cache: 'no-store'
  });

  if (
    !fields(data) ||
    data.share_id !== shareId ||
    typeof data.race_kind !== 'string' ||
    (data.visibility !== 'unlisted' &&
      data.visibility !== 'public' &&
      !(data.visibility === 'private' && data.is_owner === true))
  ) {
    throw new Error('Invalid shared recording');
  }

  const source = replaySourceName(data.race_kind);
  const raceNumber = typeof data.race_id === 'number' ? ' #' + data.race_id : '';

  return { title: source.label + raceNumber, payload: data.payload ?? null };
}
