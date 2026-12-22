import type { TrainingRunRow } from '@/pages/companion/companion-repository';
import type { readLuck } from './luck';
import { readFactors } from '@/pages/training/report/sparks';
import { observedRolls } from '@/pages/training/report/rolls';

type Samples = ReturnType<typeof readLuck>;
export type SparkColor = 'blue' | 'pink';

function factorStars(run: TrainingRunRow, color: SparkColor) {
  const { blueStars, pinkStars } = readFactors(run.sparks?.factors);
  const stars = color === 'blue' ? blueStars : pinkStars;
  return stars > 0 ? stars : null;
}

export function rollingSparks(
  recent: TrainingRunRow[],
  samples: Samples,
  color: SparkColor,
  size: number
) {
  const rates = new Map<string, number>();
  for (const sample of samples) {
    const pool = sample.community;
    if (sample.metric !== color || !pool || pool.trainers < 10 || pool.attempts === 0) continue;
    rates.set([sample.group, sample.region, sample.mode].join('/'), pool.hits / pool.attempts);
  }
  const trials = recent
    .filter((row) => row.status === 'completed')
    .slice(0, 100)
    .reverse()
    .map((run) => {
      const value = run.sparks?.[color + '_stars'];
      const stars = value === 1 || value === 2 || value === 3 ? value : factorStars(run, color);
      const rate = rates.get([run.scenario_id, run.region, run.run_mode].join('/'));
      return { run, stars, rate };
    });
  const windows = trials.slice(Math.max(0, Math.min(size, trials.length) - 1)).map((end, i) => {
    const rows = trials.slice(i, i + size);
    const measured = rows.filter((t) => t.stars !== null);
    const hits = measured.filter((t) => t.stars === 3).length;
    const matched = measured.flatMap((t) => (t.rate == null ? [] : [{ ...t, rate: t.rate }]));
    const count = matched.filter((t) => t.stars === 3).length;
    const estimate = matched.length
      ? observedRolls(
          matched.map((t) => t.rate),
          count
        )
      : null;
    return { end, rows, hits, total: measured.length, count, matched: matched.length, estimate };
  });
  return windows;
}
export function extremes(points: ReturnType<typeof rollingSparks>) {
  const ranked = points
    .filter((p) => p.estimate)
    .sort((a, b) => (b.estimate?.percentile ?? 0) - (a.estimate?.percentile ?? 0));
  const best = ranked[0];
  const worst = ranked.at(-1);
  if (!best?.estimate || !worst?.estimate) return [];
  if (Math.round(best.estimate.percentile * 100) === Math.round(worst.estimate.percentile * 100)) {
    return [];
  }

  return [best, worst];
}
