import { appHttp } from '@/services/http/app-http';
import { fields } from '@/pages/profile/records/records-data';
export const ranks = [10, 25, 50, 75, 90, 99];

function count(v: unknown) {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0)
    throw new Error('Invalid run count');
  return v;
}
function sample(hits: unknown, all: unknown, runs: number) {
  const total = count(all);
  const value = count(hits);
  if (total > runs || value > total) throw new Error('Invalid sample');
  return { total, value };
}
export function readBenchmarks(data: unknown) {
  if (!Array.isArray(data)) throw new Error('Invalid training data');
  return data.map((r) => {
    if (!fields(r) || !Array.isArray(r.scores) || r.scores.length !== ranks.length)
      throw new Error('Invalid distribution');
    const runs = count(r.runs);
    const trainers = count(r.trainers);
    const scores = r.scores.map(count);
    if (trainers < 10 || trainers > runs || scores.some((n, i) => n < (scores[i - 1] ?? 0)))
      throw new Error('Invalid training cohort');
    return {
      scenario: count(r.scenario_id),
      card: r.card_id == null ? null : count(r.card_id),
      runs,
      trainers,
      scores,
      stats: r.median_stats == null ? null : count(r.median_stats),
      statSamples: count(r.stat_samples),
      blue: sample(r.blue, r.blue_total, runs),
      pink: sample(r.pink, r.pink_total, runs)
    };
  });
}
export type Benchmark = ReturnType<typeof readBenchmarks>[number];
export async function fetchBenchmarks(region: string, mode: string, signal: AbortSignal) {
  const data = await appHttp.request<unknown>('/api/v4/companion/training-benchmarks', {
    query: { region, independent: mode === 'independent' },
    signal
  });
  return readBenchmarks(data);
}
