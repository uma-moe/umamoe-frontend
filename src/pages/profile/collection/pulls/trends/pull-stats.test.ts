import { it, expect } from 'vitest';
import { readScouts } from '../../../records/records-data';
import {
  bannerMonths,
  bannerTotals,
  rankBanners,
  personalVolume,
  readActivity
} from './pull-stats';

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
  const march = rankBanners(bannerTotals(rows, '2026-03'), 'all', 'carats');
  const lifetime = rankBanners(bannerTotals(rows, 'all'), 'all', 'pulls');
  expect(bannerMonths(rows).map((m) => m.value)).toEqual(['2026-03', '2026-01']);
  expect(march.map((b) => b.banner)).toEqual([2, 1]);
  expect(march[0]?.share).toBeCloseTo(25 / 45);
  expect(lifetime[0]).toMatchObject({
    banner: 1,
    pulls: 60,
    carats: 6000,
    source: 'published',
    relative: 1
  });
  const leader = lifetime[0];
  if (leader?.source !== 'published') throw new Error('Expected published banner');
  expect(leader.months.map((row) => row.month)).toEqual(['2026-01', '2026-03']);
});

it('keeps scout types separate and recomputes shares across the selected banners', () => {
  const rows = readActivity([row, { ...row, gacha_type: 'support', pulls: 100 }]);
  const banners = bannerTotals(rows, 'all');

  const all = rankBanners(banners, 'all', 'pulls');
  const trainees = rankBanners(banners, 'character', 'pulls');

  expect(all).toHaveLength(2);
  expect(all[0]?.type).toBe('support');
  expect(all[0]?.share).toBeCloseTo(100 / 130);
  expect(trainees[0]?.share).toBe(1);
});

it('keeps an all-free banner visible without inventing spending shares', () => {
  const banners = bannerTotals(readActivity([{ ...row, free_pulls: 30 }]), 'all');
  expect(rankBanners(banners, 'all', 'carats')[0]).toMatchObject({
    carats: 0,
    relative: 0,
    share: null
  });
  expect(rankBanners(banners, 'all', 'pulls')[0]?.share).toBe(1);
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
