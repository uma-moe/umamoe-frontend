import { describe, expect, it } from 'vitest';
import {
  friendshipBar,
  gainScale,
  rollingGains,
  seriesPath,
  traceSegments,
  turnTracks
} from './turn-graph';

describe('career graph', () => {
  it('gives pace and friendship separate tracks and reclaims hidden space', () => {
    const bounds = { top: 20, bottom: 304 };
    const full = turnTracks({ ...bounds, gain: true, rank: true, luck: true });
    const noRank = turnTracks({ ...bounds, gain: true, rank: false, luck: true });
    const luckOnly = turnTracks({ ...bounds, gain: false, rank: false, luck: true });

    expect(full.rankTop).toBeGreaterThan(full.gainBottom);
    expect(full.luckTop).toBeGreaterThan(full.rankBottom);
    expect(noRank.gainBottom).toBeGreaterThan(full.gainBottom);
    expect(noRank.luckTop).toBeLessThan(full.luckTop);
    expect(luckOnly.luckTop).toBe(bounds.top);
  });

  it('draws luck relative to P50 with a visible mark for exact ties', () => {
    expect(friendshipBar(100, 100, 200)).toEqual({ y: 100, height: 50 });
    expect(friendshipBar(75, 100, 200)).toEqual({ y: 125, height: 25 });
    expect(friendshipBar(0, 100, 200)).toEqual({ y: 150, height: 50 });

    const tie = friendshipBar(50, 100, 200);
    expect(tie.y + tie.height / 2).toBe(150);
    expect(tie.height).toBeGreaterThan(0);
  });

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
