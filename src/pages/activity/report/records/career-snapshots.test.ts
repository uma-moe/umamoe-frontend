import { describe, expect, it } from 'vitest';
import { timelineSpacing } from './career-snapshots';

describe('short career timeline spacing', () => {
  it('scales the intervals between visible readings across midnight', () => {
    const readings = [
      { time: '2026-08-20T23:59:15Z', gap: 300 },
      { time: '2026-08-21T00:00:00Z', gap: 45 },
      { time: '2026-08-21T00:01:30Z', gap: 90 },
      { time: '2026-08-21T00:02:30Z', gap: 60 }
    ];

    const spacing = timelineSpacing(readings);

    expect(spacing.distances).toEqual([1, 2, 60 / 45]);
    expect(spacing.units).toBeCloseTo(1 + 195 / 45);
    expect(spacing.showSeconds).toBe(true);
  });

  it('keeps equally spaced five-minute samples even', () => {
    const readings = [
      { time: '2026-08-20T12:05:00Z', gap: 60 },
      { time: '2026-08-20T12:10:00Z', gap: 300 },
      { time: '2026-08-20T12:15:00Z', gap: 300 }
    ];

    const spacing = timelineSpacing(readings);

    expect(spacing).toEqual({ distances: [1, 1], units: 3, showSeconds: false });
  });

  it('falls back to the reported gap when the baseline time is missing', () => {
    const readings = [
      { time: null, gap: null },
      { time: '2026-08-20T12:05:00Z', gap: 120 },
      { time: '2026-08-20T12:06:00Z', gap: 60 }
    ];

    const spacing = timelineSpacing(readings);

    expect(spacing.distances).toEqual([2, 1]);
  });

  it('reserves space even when the only two samples have the same timestamp', () => {
    const reading = { time: '2026-08-20T12:05:00Z', gap: 0 };

    const spacing = timelineSpacing([reading, reading]);

    expect(spacing.distances).toEqual([1]);
    expect(spacing.units).toBe(2);
  });
});
