import { describe, expect, it } from 'vitest';
import {
  buildBand,
  comparisonGroups,
  distribution,
  describeCohorts,
  metric,
  positiveId,
  cutoffPosition,
  distributionScale
} from './cohorts';

const scenario = {
  scenario: 5,
  card: null,
  runs: 142,
  trainers: 51,
  scores: [10000, 11500, 13400, 15800, 16500, 17800],
  stats: 4670,
  statSamples: 120,
  spSamples: 42,
  builds: {
    Speed: [875, 950, 1060, 1160, 1200, 1200],
    Stamina: null,
    Power: null,
    Guts: null,
    Wit: null,
    'Total stats': null,
    'Effective SP': [1550, 1830, 2040, 2360, 2640, 2800]
  }
};

it('shows tied stat caps as a percentile range and preserves open tails', () => {
  const speed = { scores: scenario.builds.Speed };

  expect(buildBand(speed, 1200)).toBe('P90-99');
  expect(buildBand(speed, 750)).toBe('<P10');
  expect(buildBand(speed, 1400)).toBe('P99+');
  expect(buildBand(speed, 1160)).toBe('P75');
  expect(buildBand(speed, 1170)).toBe('P75-90');
});

describe('matching a career to the community', () => {
  const rows = describeCohorts(
    [
      scenario,
      { ...scenario, scenario: 2, runs: 324 },
      { ...scenario, card: 101102, runs: 72 },
      { ...scenario, card: 101101, runs: 58 },
      { ...scenario, scenario: 2, card: 101101, runs: 113 }
    ],
    new Map()
  );

  it('reads numeric route values and typed ratings without accepting invalid IDs', () => {
    expect(positiveId(101101)).toBe(101101);
    expect(positiveId('23201')).toBe(23201);
    for (const input of [true, '', '1e9', 0, -2, 2.4, null, undefined])
      expect(positiveId(input)).toBeNull();
  });

  it('uses the exact outfit and scenario before the more popular alternatives', () => {
    const result = comparisonGroups(rows, { scenario: 5, card: 101101 }, '');
    expect(result.main?.key).toBe('5/101101');
    expect(result.comparison?.key).toBe('5/all');
    expect(result.unavailable).toBe(false);
  });

  it('falls back to the wider scenario alone when the outfit is missing', () => {
    const result = comparisonGroups(rows, { scenario: 5, card: 101103 }, '');
    expect(result.main?.key).toBe('5/all');
    expect(result.unavailable).toBe(true);
    expect(result.comparison).toBeUndefined();
  });

  it('does not silently switch to another scenario for an unavailable run', () => {
    const result = comparisonGroups(rows, { scenario: 9, card: 101101 }, '');
    expect(result.main).toBeUndefined();
  });

  it('compares against the next strictly higher published cutoff and handles ties', () => {
    const tied = { ...scenario, scores: [10000, 11500, 13400, 13400, 16500, 17800] };
    expect(cutoffPosition(tied, 13400)).toMatchObject({
      band: 'P75 to P90',
      difference: 0,
      next: { rank: 90, gap: 3100 }
    });
    expect(cutoffPosition(tied, 9700).band).toBe('Below P10');
    expect(cutoffPosition(tied, 18000)).toMatchObject({ band: 'P99+', next: null });
  });

  it('uses the same scale for every rating range in the results', () => {
    const second = { ...scenario, scores: [12500, 14000, 15000, 15800, 18000, 20000] };

    const position = distributionScale([scenario, second]);

    expect(position(10000)).toBe(0);
    expect(position(15000)).toBe(50);
    expect(position(20000)).toBe(100);
  });

  it('centers a single repeated rating', () => {
    const position = distributionScale([{ ...scenario, scores: Array(6).fill(17000) }]);
    expect(position(17000)).toBe(50);
  });

  it('uses the sample of priced builds when comparing effective SP', () => {
    const group = rows.find((row) => row.key === '5/all');
    if (!group) throw new Error('Missing scenario');
    const sp = distribution(group, 'Effective SP');
    const speed = distribution(group, 'Speed');

    expect(sp).toMatchObject({ runs: 42, scores: scenario.builds['Effective SP'] });
    expect(speed).toMatchObject({ runs: 120, scores: scenario.builds.Speed });
    expect(distribution(group, 'Power')).toBeNull();
    if (!sp) throw new Error('Missing SP scores');
    expect(metric(sp, 'median')).toBe(2040);
    expect(metric(sp, 'spread')).toBe(600);
    expect(cutoffPosition(sp, 2150)).toMatchObject({
      difference: 110,
      next: { rank: 75, gap: 210 }
    });
  });

  it('computes the P90 gap from the median rating', () => {
    const group = rows.find((row) => row.key === '5/all');
    if (!group) throw new Error('Missing scenario');
    const ratings = distribution(group, 'Rating');
    if (!ratings) throw new Error('Missing ratings');
    expect(metric(ratings, 'median')).toBe(13400);
    expect(metric(ratings, 'high')).toBe(16500);
    expect(metric(ratings, 'spread')).toBe(3100);
  });
});
