import { describe, it, expect } from 'vitest';
import type { TeamDistributionResponse } from '../../hakuraku-types';
import {
  FIELD_BIN_COUNT,
  formatBinEdge,
  formatFieldRange,
  lowerBoundBin,
  normalizeFieldRange,
  panFieldRange,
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
});
