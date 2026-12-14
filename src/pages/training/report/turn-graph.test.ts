import { describe, expect, it } from 'vitest';
import { gainScale, rollingGains, seriesPath, traceSegments } from './turn-graph';

describe('career graph', () => {
  it('averages five turns ending on the inspected action, including rests and losses', () => {
    const samples = [10, 0, 20, -5, 15, 25].map((value, i) => ({ turn: i + 1, value }));

    expect(rollingGains(samples)).toEqual([null, null, null, null, 8, 11]);
  });

  it('restarts the average after a missing result or skipped turn', () => {
    const samples = [7, 8, 9, 10, 12, 13, 14, 15, 16, 17, 18, 19, 20].map((turn) => ({
      turn,
      value: turn === 15 ? null : 10
    }));

    expect(rollingGains(samples)).toEqual([...Array(12).fill(null), 10]);
  });

  it('does not connect separate stretches of comparable turns', () => {
    const points = [1, 2, 4, 5, 6].map((turn) => ({
      turn,
      gain: null,
      mean: null,
      rank: turn === 5 ? null : 0,
      luck: null
    }));

    const lines = traceSegments(points, 'rank');

    expect(lines.map((line) => line.map((point) => point.turn))).toEqual([[1, 2], [4], [6]]);
    expect(traceSegments(points, 'gain')).toEqual([]);
  });

  it('closes the filled area before a gap and draws isolated observations as points', () => {
    const points = [1, 2, 4].map((turn) => ({
      turn,
      gain: 10,
      mean: null,
      rank: null,
      luck: null
    }));

    const trace = seriesPath(
      points,
      'gain',
      (turn) => turn,
      (_, value) => value
    );

    expect(trace.line).toBe('M1 10L2 10');
    expect(trace.fill).toBe('M1 10L2 10L2 0L1 0Z');
    expect(trace.singles).toEqual([{ turn: 4, value: 10 }]);
  });

  it('keeps negative changes and zero visible even when the gain is flat', () => {
    const { min, max, ticks } = gainScale([-67, 0, null, 15]);

    expect(min).toBeLessThanOrEqual(-67);
    expect(max).toBeGreaterThanOrEqual(15);
    expect(ticks).toContain(0);
    expect(gainScale([0, null, 0]).max).toBeGreaterThan(0);
  });
});
