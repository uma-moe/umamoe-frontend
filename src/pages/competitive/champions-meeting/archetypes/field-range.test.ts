import { describe, it, expect } from 'vitest';
import type { TeamDistributionResponse } from '../../hakuraku-types';
import {
  FIELD_BIN_COUNT,
  formatBinEdge,
  formatFieldRange,
  formatPercentileBand,
  formatPercentileDelta,
  formatPercentileEdge,
  formatPercentileLabel,
  lowerBoundBin,
  normalizeFieldRange,
  panFieldRange,
  percentileAt,
  percentileOfBinEdge,
  percentileOfWinRate,
  resolveBellCurve,
  resolvePercentileCurve,
  sliceBellCurve,
  summarizeFieldRange,
  sweepFieldRange,
  teamInFieldRange
} from './field-range';

const distribution: TeamDistributionResponse = {
  snapshotId: 'cm20',
  totalTeams: 100,
  median: 0.4,
  topDecile: 0.72,
  bins: [
    { index: 0, count: 10, observedMin: 0.01, observedMax: 0.05 },
    { index: 11, count: 30, observedMin: 0.35, observedMax: 0.45 },
    { index: 15, count: 40, observedMin: 0.46, observedMax: 0.62 },
    { index: 25, count: 20, observedMin: 0.75, observedMax: 0.88 }
  ]
};

describe('Matching field win-rate range helpers', () => {
  it('maps lower-bound values to the same 33 bins as the backend SQL', () => {
    expect(lowerBoundBin(0)).toBe(0);
    expect(lowerBoundBin(1 / 33 - 0.0001)).toBe(0);
    expect(lowerBoundBin(1 / 33)).toBe(1);
    expect(lowerBoundBin(1)).toBe(32);
    expect(lowerBoundBin(1.2)).toBe(32);
    expect(lowerBoundBin(NaN)).toBe(-1);
  });

  it('normalizes full-span edges back to undefined and keeps minimum 1-bin span', () => {
    expect(normalizeFieldRange(undefined, undefined)).toBeUndefined();
    expect(normalizeFieldRange(0, FIELD_BIN_COUNT)).toBeUndefined();
    expect(normalizeFieldRange(10, 20)).toEqual({ start: 10, end: 20 });
    expect(normalizeFieldRange(15, 15)).toEqual({ start: 15, end: 16 });
    expect(normalizeFieldRange(33, 33)).toEqual({ start: 32, end: 33 });
  });

  it('summarizes counts, offset above the window, share, and observed win range', () => {
    const summary = summarizeFieldRange(distribution, { start: 11, end: 16 });

    expect(summary.count).toBe(70);
    expect(summary.aboveCount).toBe(20);
    expect(summary.share).toBeCloseTo(0.7, 6);
    expect(summary.observedRange).toEqual([0.35, 0.62]);

    const empty = summarizeFieldRange(distribution, { start: 1, end: 5 });
    expect(empty.count).toBe(0);
    expect(empty.aboveCount).toBe(90);
    expect(empty.share).toBe(0);
    expect(empty.observedRange).toBeNull();
  });

  it('pans and sweeps ranges within the 0..33 bin bounds', () => {
    expect(panFieldRange({ start: 10, end: 15 }, 4)).toEqual({ start: 14, end: 19 });
    expect(panFieldRange({ start: 30, end: 33 }, 5)).toEqual({ start: 30, end: 33 });
    expect(panFieldRange({ start: 2, end: 7 }, -10)).toEqual({ start: 0, end: 5 });

    expect(sweepFieldRange(20, 12)).toEqual({ start: 12, end: 20 });
    expect(sweepFieldRange(0, FIELD_BIN_COUNT)).toBeUndefined();
    expect(sweepFieldRange(10, 10)).toEqual({ start: 10, end: 11 });
  });

  it('matches teams strictly inside [start, end) bins and formats readable labels', () => {
    const range = { start: 11, end: 16 };

    expect(teamInFieldRange({ ci: [11 / 33, 0.5] }, range)).toBe(true);
    expect(teamInFieldRange({ ci: [15.9 / 33, 0.6] }, range)).toBe(true);
    expect(teamInFieldRange({ ci: [16 / 33, 0.6] }, range)).toBe(false);
    expect(teamInFieldRange({ ci: [10.9 / 33, 0.4] }, range)).toBe(false);

    expect(formatBinEdge(0)).toBe('0%');
    expect(formatBinEdge(33)).toBe('100%');
    expect(formatBinEdge(11)).toBe('33.3%');
    expect(formatFieldRange({ start: 11, end: 22 })).toBe('33.3% - 66.7%');
  });

  it('uses exact server percentiles when available and falls back to monotonic bin interpolation', () => {
    const exactValues = Array.from({ length: 101 }, (_, p) => p / 100);
    const exactCurve = resolvePercentileCurve({ ...distribution, percentiles: exactValues });
    expect(exactCurve).toHaveLength(101);
    expect(percentileAt(exactCurve, 0)).toBe(0);
    expect(percentileAt(exactCurve, 90)).toBe(0.9);
    expect(percentileAt(exactCurve, 95)).toBe(0.95);
    expect(percentileAt(exactCurve, 99)).toBe(0.99);

    const fallbackCurve = resolvePercentileCurve(distribution);
    expect(fallbackCurve).toHaveLength(101);
    expect(percentileAt(fallbackCurve, 50)).toBeCloseTo(0.4, 6);
    expect(percentileAt(fallbackCurve, 90)).toBeCloseTo(0.72, 6);
    for (let i = 1; i < fallbackCurve!.length; i++) {
      expect(fallbackCurve![i]!).toBeGreaterThanOrEqual(fallbackCurve![i - 1]!);
    }

    expect(resolvePercentileCurve({ ...distribution, totalTeams: 0, bins: [] })).toBeNull();
  });

  it('formats percentile labels and baseline deltas clearly', () => {
    expect(formatPercentileLabel(0)).toBe('Lowest (P0)');
    expect(formatPercentileLabel(25)).toBe('P25 (bottom 25%)');
    expect(formatPercentileLabel(50)).toBe('Median (P50)');
    expect(formatPercentileLabel(90)).toBe('Top 10% (P90)');
    expect(formatPercentileLabel(95)).toBe('Top 5% (P95)');
    expect(formatPercentileLabel(99)).toBe('Top 1% (P99)');
    expect(formatPercentileLabel(100)).toBe('Best (P100)');

    expect(formatPercentileDelta(0.642, 0.581)).toEqual({ text: '+6.1pp', tone: 'positive' });
    expect(formatPercentileDelta(0.512, 0.54)).toEqual({ text: '-2.8pp', tone: 'negative' });
    expect(formatPercentileDelta(0.5, 0.5002)).toEqual({ text: '0.0pp', tone: 'neutral' });
    expect(formatPercentileDelta(null, 0.5)).toBeNull();
  });

  it('builds a normalized bell curve density and slices it cleanly at bin-edge boundaries', () => {
    const bell = resolveBellCurve(distribution);
    expect(bell).toHaveLength(101);
    expect(bell![0]![0]).toBe(0);
    expect(bell![100]![0]).toBe(100);

    // Peak sits around bins 11..15 (33%..48% win rate) where 70% of teams cluster.
    const peakPoint = bell!.reduce((best, point) => (point[1] > best[1] ? point : best), bell![0]!);
    expect(peakPoint[0]).toBeGreaterThanOrEqual(34);
    expect(peakPoint[0]).toBeLessThanOrEqual(52);

    const sliced = sliceBellCurve(bell, { start: 11, end: 22 });
    expect(sliced).not.toBeNull();
    expect(sliced![0]![0]).toBeCloseTo((11 * 100) / FIELD_BIN_COUNT, 2);
    expect(sliced!.at(-1)![0]).toBeCloseTo((22 * 100) / FIELD_BIN_COUNT, 2);
    expect(resolveBellCurve({ ...distribution, totalTeams: 0, bins: [] })).toBeNull();
  });

  it('maps bin edges and win rates to percentiles and formats percentile bands', () => {
    expect(percentileOfBinEdge(distribution, 0)).toBe(0);
    expect(percentileOfBinEdge(distribution, 11)).toBe(10);
    expect(percentileOfBinEdge(distribution, 15)).toBe(40);
    expect(percentileOfBinEdge(distribution, 25)).toBe(80);
    expect(percentileOfBinEdge(distribution, FIELD_BIN_COUNT)).toBe(100);

    expect(formatPercentileEdge(distribution, 11)).toBe('P10 · 33.3%');
    expect(formatPercentileEdge(distribution, FIELD_BIN_COUNT)).toBe('P100 · 100%');

    const linearCurve = Array.from({ length: 101 }, (_, p) => p / 100);
    expect(percentileOfWinRate(linearCurve, 0)).toBe(0);
    expect(percentileOfWinRate(linearCurve, 0.5)).toBe(50);
    expect(percentileOfWinRate(linearCurve, 0.9)).toBe(90);
    expect(percentileOfWinRate(linearCurve, 1)).toBe(100);

    expect(formatPercentileBand(0, 100)).toBe('All teams');
    expect(formatPercentileBand(90, 100)).toBe('Top 10%');
    expect(formatPercentileBand(0, 25)).toBe('Bottom 25%');
    expect(formatPercentileBand(40, 80)).toBe('P40–P80');
    expect(formatPercentileBand(0, 0)).toBe('P0');
  });
});
