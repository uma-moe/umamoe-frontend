import { describe, it, expect } from 'vitest';
import { scoreStretches, scoreText } from './stretches';

function rolls(count: number, hits: number, chance = 0.5) {
  return Array.from({ length: count }, (_, index) => ({
    turn: index + 1,
    hit: index < hits,
    chance
  }));
}

describe('20-roll stretches', () => {
  it('carries rolls between careers and keeps a partial stretch out of the records', () => {
    const runs = [
      { id: 'older', trials: rolls(14, 8) },
      { id: 'newer', trials: [...rolls(6, 3), ...rolls(20, 8), ...rolls(5, 5)] }
    ];

    const { complete, pending, best, worst, count } = scoreStretches(runs, false);

    expect(count).toBe(45);
    expect(complete).toHaveLength(2);
    expect(best).toBe(complete[0]);
    expect(best).toMatchObject({
      start: 1,
      end: 20,
      hits: 11,
      first: { id: 'older', turn: 1 },
      last: { id: 'newer', turn: 6 }
    });
    expect(worst).toBe(complete[1]);
    expect(worst).toMatchObject({ start: 21, end: 40, hits: 8 });
    expect(pending).toMatchObject({ start: 41, end: 45, hits: 5 });
  });

  it('ranks stretches by exact percentiles when different odds reverse the z-score order', () => {
    const runs = [
      { id: 'rare', trials: rolls(20, 3, 0.05) },
      { id: 'common', trials: rolls(20, 10, 0.3) }
    ];

    const { best, worst } = scoreStretches(runs, false);

    expect(best?.first.id).toBe('common');
    expect(best?.percentile).toBeCloseTo(0.96745, 5);
    expect(worst?.first.id).toBe('rare');
    expect(worst?.percentile).toBeCloseTo(0.95431, 5);
  });

  it('counts ties halfway for a partial stretch', () => {
    const runs = [{ id: 'partial', trials: rolls(1, 1, 0.25) }];

    const { pending } = scoreStretches(runs, false);

    expect(pending?.percentile).toBe(0.875);
  });

  it('uses the variance of the individual chances', () => {
    const trials = [...rolls(10, 4, 0.2), ...rolls(10, 8, 0.8)];
    const result = scoreStretches([{ id: 'mixed', trials }], false);
    expect(result.complete[0]?.expected).toBeCloseTo(10);
    expect(result.complete[0]?.score).toBeCloseTo(2 / Math.sqrt(3.2));
    expect(result.pending).toBeNull();
  });

  it('ranks fewer failures higher and shows the actual chance of those few failures', () => {
    const trials = [...rolls(20, 0, 0.1), ...rolls(20, 5, 0.1)];
    const result = scoreStretches([{ id: 'failures', trials }], true);
    expect(result.best?.hits).toBe(0);
    expect(result.best?.score).toBeGreaterThan(0);
    expect(result.best?.high).toBe(false);
    expect(result.best?.tail).toBeCloseTo(0.9 ** 20);
    expect(result.best?.percentile).toBeCloseTo(1 - 0.5 * 0.9 ** 20);
    expect(result.worst?.score).toBeLessThan(0);
  });

  it('skips observed-only metrics and deterministic chances', () => {
    const result = scoreStretches(
      [
        { id: 'unknown', trials: null },
        { id: 'forced', trials: [...rolls(8, 8, 1), ...rolls(4, 0, 0)] },
        { id: 'random', trials: rolls(19, 5) }
      ],
      false
    );
    expect(result.count).toBe(19);
    expect(result.best).toBeUndefined();
    expect(result.worst).toBeUndefined();
    expect(result.pending?.first.id).toBe('random');
  });

  it('formats the sign of a score after rounding', () => {
    expect(scoreText(2.5)).toBe('+2.50');
    expect(scoreText(-0.0001)).toBe('0.00');
    expect(scoreText(-0.25)).toBe('-0.25');
  });
});
