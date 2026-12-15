import { it, expect } from 'vitest';
import { readScouts } from '../../../records/records-data';
import { bannerTotals, monthlyTotals, personalVolume, readActivity } from './pull-stats';

const row = {
  month: '2026-03',
  banner_id: 1,
  gacha_type: 'character',
  pulls: 30,
  free_pulls: 10,
  trainers: 10
};

it('separates banner value from volume and excludes reported free pulls', () => {
  const rows = readActivity([
    row,
    { ...row, banner_id: 2, pulls: 25, free_pulls: 0 },
    { ...row, month: '2026-01' }
  ]);
  const monthly = monthlyTotals(rows);
  expect(monthly.total).toEqual({ pulls: 85, free: 20, carats: 9750 });
  expect(monthly.buckets.map((b) => b.pulls)).toEqual([30, 0, 55]);
  expect(bannerTotals(rows, '2026-03', 'carats').map((b) => b.banner)).toEqual([2, 1]);
  expect(bannerTotals(rows, 'all', 'pulls')[0]).toMatchObject({
    banner: 1,
    pulls: 60,
    carats: 6000
  });
});

it('refuses small or inconsistent community samples', () => {
  for (const change of [
    { trainers: 9 },
    { free_pulls: 31 },
    { month: '2026-13' },
    { pulls: 0 },
    { gacha_type: 'other' }
  ]) {
    expect(() => readActivity([{ ...row, ...change }])).toThrow();
  }
  expect(() => readActivity([row, row])).toThrow();
});

it('keeps unsynced days empty in UTC and counts undated pulls only in totals', () => {
  const { pulls } = readScouts({
    summary: {},
    pulls: [
      { pulled_at: '2026-03-03T00:15:00Z' },
      { pulled_at: '2026-03-02T00:10:00+02:00', is_free: true },
      { pulled_at: 'invalid' }
    ]
  });
  const result = personalVolume(pulls);
  expect(result.total).toEqual({ pulls: 3, free: 1, carats: 300 });
  expect(result.undated).toBe(1);
  expect(result.buckets.map((b) => b.pulls)).toEqual([1, 0, 1]);
  expect(result.buckets[0]?.carats).toBe(0);
});

it('shows months for long histories across a year boundary', () => {
  const { pulls } = readScouts({
    summary: {},
    pulls: [{ pulled_at: '2026-02-01' }, { pulled_at: '2025-11-26' }]
  });
  const result = personalVolume(pulls);
  expect(result.interval).toBe('month');
  expect(result.buckets.map((b) => b.key)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
});
