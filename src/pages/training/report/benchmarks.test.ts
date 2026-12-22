import { it, expect } from 'vitest';
import { readBenchmarks } from './benchmarks';
const summary = {
  scenario_id: 1,
  card_id: null,
  trainers: 10,
  runs: 16,
  scores: [10, 20, 30, 40, 50, 60],
  stat_samples: 10,
  median_stats: 1000
};

it('separates the stat sample from the full rating sample', () => {
  expect(readBenchmarks([summary])[0]).toMatchObject({ runs: 16, statSamples: 10, stats: 1000 });
});

it('rejects invalid counts, unordered bands and suppressed populations', () => {
  for (const patch of [{ trainers: 9 }, { stat_samples: 17 }, { scores: [10, 20, 30, 40, 39, 50] }])
    expect(() => readBenchmarks([{ ...summary, ...patch }])).toThrow();
});

it('reads each stat and the independently sampled SP distribution, keeping a valid zero', () => {
  const values = [0, 80, 120, 350, 380, 450];
  const total = [450, 900, 1200, 2400, 3000, 3500];
  const [row] = readBenchmarks([
    {
      ...summary,
      speed: values,
      total_stats: total,
      effective_sp_samples: 12,
      effective_sp: values
    }
  ]);

  expect(row?.builds.Speed).toEqual(values);
  expect(row?.builds['Effective SP']).toEqual(values);
  expect(row?.builds.Stamina).toBeNull();
  expect(row?.stats).toBe(1200);
  expect(row?.spSamples).toBe(12);
});

it('rejects invalid build distributions and impossible or suppressed SP samples', () => {
  for (const patch of [
    { speed: [100, 200] },
    { wit: [100, 200, 300, 280, 500, 700] },
    { effective_sp_samples: 17 },
    { effective_sp_samples: 9, effective_sp: summary.scores },
    { effective_sp_samples: 12, effective_sp: [0, 1, 2, null, 4, 5] }
  ]) {
    expect(() => readBenchmarks([{ ...summary, ...patch }])).toThrow();
  }
});
