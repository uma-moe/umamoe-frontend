import { raceReceipts, type RaceReceipt } from '@/pages/training/report/rewards/receipts';
import { appHttp } from '@/services/http/app-http';
import type { TrainingRunRow } from '@/pages/companion/companion-repository';
import { loadCatalog } from '@/pages/training/logs/log-repository';
import { fields } from '../records/records-data';
import { careerLuck, type CareerLuck } from './career-luck';

export async function collectLuck(
  account: string,
  runs: TrainingRunRow[],
  cache: Map<string, CareerLuck>,
  signal: AbortSignal,
  progress: () => void,
  races?: Map<string, RaceReceipt[]>
) {
  const missing = runs.filter((run) => run.has_turn_log && !cache.has(run.run_id));
  if (!missing.length) return;
  const catalog = await loadCatalog();
  for (let start = 0; start < missing.length; start += 5) {
    signal.throwIfAborted();
    const batch = missing.slice(start, start + 5);
    const data = await appHttp.request<unknown>(
      '/api/v4/companion/training-history/' + encodeURIComponent(account),
      {
        query: { ids: batch.map((r) => r.run_id).join(',') },
        signal
      }
    );
    signal.throwIfAborted();
    if (!fields(data)) throw new Error('Invalid history response');
    for (const run of batch) {
      const log = data[run.run_id];
      if (!fields(log) && !Array.isArray(log)) continue;
      races?.set(run.run_id, raceReceipts(run, log));
      const metrics = careerLuck({ ...run, turn_log: log }, catalog);
      if (metrics.size) cache.set(run.run_id, metrics);
    }
    progress();
  }
}
