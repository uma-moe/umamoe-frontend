import { appHttp } from '@/services/http/app-http';
import { fields } from '@/pages/profile/records/records-data';
import { statNames } from '../logs/compare';

export const ranks = [10, 25, 50, 75, 90, 99];
export const buildMetrics = [...statNames, 'Total stats', 'Effective SP'] as const;
export type BuildMetric = (typeof buildMetrics)[number];
export type Measure = 'Rating' | BuildMetric;

function count(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new Error('Invalid benchmark value');

  return value;
}

function cutoffs(raw: unknown) {
  if (!Array.isArray(raw) || raw.length !== ranks.length) throw new Error('Invalid distribution');

  const values = raw.map(count);
  if (values.some((n, i) => n < (values[i - 1] ?? 0))) throw new Error('Unordered distribution');

  return values;
}

function sample(raw: unknown, runs: number) {
  const size = count(raw);
  if (size > runs) throw new Error('Invalid benchmark sample');

  return size;
}

function optionalCutoffs(raw: unknown, samples: number) {
  if (raw == null) return null;
  if (samples < 10) throw new Error('Insufficient benchmark sample');

  return cutoffs(raw);
}

export function readBenchmarks(data: unknown) {
  if (!Array.isArray(data)) throw new Error('Invalid training data');

  return data.map((row) => {
    if (!fields(row)) throw new Error('Invalid training cohort');

    const runs = count(row.runs);
    const trainers = count(row.trainers);
    if (trainers < 10 || trainers > runs) throw new Error('Invalid training cohort');

    const statSamples = sample(row.stat_samples, runs);
    const spSamples = sample(row.effective_sp_samples ?? 0, runs);
    const builds = {
      Speed: optionalCutoffs(row.speed, statSamples),
      Stamina: optionalCutoffs(row.stamina, statSamples),
      Power: optionalCutoffs(row.power, statSamples),
      Guts: optionalCutoffs(row.guts, statSamples),
      Wit: optionalCutoffs(row.wit, statSamples),
      'Total stats': optionalCutoffs(row.total_stats, statSamples),
      'Effective SP': optionalCutoffs(row.effective_sp, spSamples)
    };

    return {
      scenario: count(row.scenario_id),
      card: row.card_id == null ? null : count(row.card_id),
      runs,
      trainers,
      scores: cutoffs(row.scores),
      stats:
        builds['Total stats']?.[2] ?? (row.median_stats == null ? null : count(row.median_stats)),
      builds,
      statSamples,
      spSamples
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
