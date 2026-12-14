import { it, expect } from 'vitest';
import { readBenchmarks } from './benchmarks';
const summary = {
  scenario_id: 1,
  card_id: null,
  trainers: 10,
  runs: 16,
  scores: [10, 20, 30, 40, 50, 60],
  stat_samples: 10,
  median_stats: 1000,
  blue: 1,
  blue_total: 3,
  pink: 0,
  pink_total: 0
};
it('keeps individual spark samples separate from all scored runs', () => {
  expect(readBenchmarks([summary])[0]?.blue).toEqual({ value: 1, total: 3 });
});
it('rejects invalid counts, unordered bands and suppressed populations', () => {
  for (const patch of [{ trainers: 9 }, { blue: 4 }, { scores: [10, 20, 30, 40, 39, 50] }])
    expect(() => readBenchmarks([{ ...summary, ...patch }])).toThrow();
});
