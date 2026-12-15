import { it, expect } from 'vitest';
import { readScouts } from '../../../records/records-data';
import { readLuck } from '../../luck';
import { pullOutcomes, pullTrend } from './pull-luck';
import { bannerTotals, monthlyTotals, personalVolume, readActivity } from './pull-stats';

const ordinary = new Map([[1, { standard: true, name: 'Spring', featured: new Set<number>() }]]);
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

it('tracks top rarities oldest first, uses matching rates and keeps unknown odds missing', () => {
  const { pulls } = readScouts({
    summary: {},
    pulls: [
      { banner_id: 3, rarity: 3 },
      { banner_id: 2, rarity: 1 },
      { banner_id: 1, rarity: null },
      { banner_id: 1, rarity: 3 }
    ].map((p) => ({ ...p, gacha_type: 'character' }))
  });
  const sample = {
    group_id: 2,
    metric: 'character',
    mode: '',
    region: '',
    hits: 1,
    attempts: 1,
    trainers: 1
  };
  const rates = readLuck({
    personal: [sample],
    community: [{ ...sample, attempts: 100, hits: 4, trainers: 10 }]
  });
  const trend = pullTrend(pullOutcomes(pulls, rates, ordinary), false);
  expect(trend.points.map((p) => p.hits)).toEqual([1, 1, 2]);
  expect(trend.points[1]?.expected).toBeCloseTo(0.07);
  expect(trend.points[2]?.expected).toBeNull();
});

it('drops both the oldest hit and its unknown odds when it leaves a rolling window', () => {
  const { pulls } = readScouts({
    summary: {},
    pulls: Array.from({ length: 51 }, (_, i) => ({
      banner_id: i === 50 ? 2 : 1,
      rarity: i === 50 ? 3 : 1,
      gacha_type: 'character'
    }))
  });
  const { points } = pullTrend(pullOutcomes(pulls, [], ordinary), true);
  expect(points).toHaveLength(2);
  expect(points[0]).toMatchObject({ hits: 1, expected: null, count: 50 });
  expect(points[1]).toMatchObject({ hits: 0, pull: 51, count: 50 });
  expect(points[1]?.expected).toBeCloseTo(1.5);
});
