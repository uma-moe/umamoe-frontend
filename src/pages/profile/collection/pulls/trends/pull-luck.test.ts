import { expect, it } from 'vitest';
import { chanceLabel, pullDistribution } from './pull-luck';

function outcome(rate: number | null, hit: number) {
  const source = rate === null ? null : 'community';
  return { rate, hit, source, date: '' } as const;
}

it('combines different banner odds and measures the chance of hitting at least the observed count', () => {
  const observed = [outcome(0.2, 1), outcome(0.5, 0)];

  const curve = pullDistribution(observed, false);

  expect(curve?.points.map((p) => p.hits)).toEqual([0, 1, 2]);
  expect(curve?.points[0]?.probability).toBeCloseTo(0.4);
  expect(curve?.points[1]?.probability).toBeCloseTo(0.5);
  expect(curve?.points[2]?.probability).toBeCloseTo(0.1);
  expect(curve?.expected).toBeCloseTo(0.7);
  expect(curve?.below).toBe(false);
  expect(curve?.chance).toBeCloseTo(0.6);
});

it('takes the last 50 before excluding unknown rates and counts a dry spell in the lower tail', () => {
  const misses = Array.from({ length: 49 }, () => outcome(0.03, 0));
  const history = [outcome(0.03, 1), outcome(null, 1), ...misses];

  const curve = pullDistribution(history, true);

  expect(curve).toMatchObject({ actual: { hits: 0 }, count: 49, excluded: 1, below: true });
  expect(curve?.chance).toBeCloseTo(0.97 ** 49);
});

it('requires a valid reference rate to show a probability', () => {
  expect(pullDistribution([outcome(null, 1)], false)).toBeNull();
  expect(pullDistribution([], false)).toBeNull();
});

it('preserves extreme results outside the typical range in long histories', () => {
  const pulls = Array.from({ length: 5000 }, (_, i) => outcome(0.03, Number(i < 250)));

  const curve = pullDistribution(pulls, false);

  expect(curve?.actual.hits).toBe(250);
  expect(curve?.expected).toBeCloseTo(150);
  expect(curve?.points.at(-1)?.hits).toBeGreaterThan(250);
  expect(curve?.chance).toBeLessThan(0.0001);
  expect(chanceLabel(0.000001)).toBe('<0.01%');
  expect(chanceLabel(0.9997)).toBe('>99.9%');
});
