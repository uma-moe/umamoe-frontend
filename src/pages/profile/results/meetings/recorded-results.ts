import type { CharacterData } from '@/lib/game-data/characters';
import { appHttp } from '@/services/http/app-http';
import { fields } from '../../records/records-data';
import { replaySourceName } from '../../collection/replays/replay-sources';
import { isReplayVisibility } from '../../collection/replays/replay-sharing';
import { replaySummary, type ReplayListEntry } from '../../collection/replays/replay-summary';
import { teamRecord } from '../team-record';
import { readMeetingReplay } from './meeting-replay';
import { recordedFinish } from './recorded-finish';

const recentLimit = 20;
const noSimulations = new Map<string, never>();

export function readRecordings(data: unknown, accountId: string) {
  if (!Array.isArray(data)) throw new Error('Invalid CM recording list.');

  const rows: ReplayListEntry[] = [];
  for (const entry of data) {
    if (!fields(entry) || entry.account_id !== accountId) continue;
    if (entry.race_kind !== 'cm' && entry.race_kind !== 'champions_meeting') continue;
    if (typeof entry.replay_id !== 'string' || !entry.replay_id.trim()) continue;
    if (typeof entry.recorded_at !== 'string' || !Number.isFinite(Date.parse(entry.recorded_at)))
      continue;
    if (!isReplayVisibility(entry.visibility)) continue;

    rows.push({
      account_id: accountId,
      replay_id: entry.replay_id,
      race_kind: entry.race_kind,
      race_id: typeof entry.race_id === 'number' ? entry.race_id : null,
      cm_id: typeof entry.cm_id === 'number' ? entry.cm_id : null,
      recorded_at: entry.recorded_at,
      summary: fields(entry.summary) ? entry.summary : {},
      visibility: entry.visibility,
      share_id: typeof entry.share_id === 'string' ? entry.share_id : null
    });
  }

  return rows;
}

export async function recentRecordings(account: string, signal: AbortSignal) {
  const { value, alias } = replaySourceName('cm');
  const kinds = alias ? [value, alias] : [value];
  const pages = await Promise.all(
    kinds.map(async (kind) => {
      const data = await appHttp.request<unknown>(
        '/api/v4/companion/replays/' + encodeURIComponent(account),
        {
          query: { race_kind: kind, limit: recentLimit },
          signal,
          cache: 'no-store'
        }
      );
      return readRecordings(data, account);
    })
  );
  signal.throwIfAborted();

  const byId = new Map<string, ReplayListEntry>();
  for (const page of pages) {
    for (const row of page) byId.set(row.replay_id, row);
  }

  const sorted = [...byId.values()].sort(
    (a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at)
  );
  return sorted.slice(0, recentLimit);
}

export function recordedResults(rows: ReplayListEntry[]) {
  let wins = 0;
  let losses = 0;
  const missing: ReplayListEntry[] = [];

  for (const row of rows) {
    const { ownerBest } = replaySummary({ row, outcomes: noSimulations });
    if (!ownerBest || ownerBest.rank > 9) {
      missing.push(row);
      continue;
    }

    if (ownerBest.rank === 1) wins++;
    else losses++;
  }

  return { record: teamRecord(wins, losses), missing };
}

interface FinishRequest {
  rows: ReplayListEntry[];
  accountId: string;
  characters: ReadonlyMap<number, CharacterData>;
  signal: AbortSignal;
  onprogress: (count: number) => void;
}

export async function readFinishes({
  rows,
  accountId,
  characters,
  signal,
  onprogress
}: FinishRequest) {
  const results = new Map<string, ReplayListEntry>();
  let failed = 0;
  let checked = 0;
  const queue = rows.values();

  async function readNext() {
    for (const row of queue) {
      signal.throwIfAborted();
      if (row.account_id !== accountId) continue;

      try {
        const { capture } = await readMeetingReplay({
          source: { replayId: row.replay_id },
          accountId,
          characters,
          signal
        });
        const finish = recordedFinish(capture, accountId);
        if (finish) {
          const overview = fields(row.summary.overview) ? row.summary.overview : row.summary;
          results.set(row.replay_id, {
            ...row,
            summary: {
              ...row.summary,
              overview: {
                ...overview,
                best_rank: finish.rank,
                best_card_id: finish.card,
                winner_card_id: finish.winner
              }
            }
          });
        }
      } catch {
        signal.throwIfAborted();
        failed++;
      }

      signal.throwIfAborted();
      onprogress(++checked);
    }
  }

  // Keep the number of decoded recordings in memory bounded, even on mobile.
  await Promise.all([readNext(), readNext()]);
  return { results, failed };
}
