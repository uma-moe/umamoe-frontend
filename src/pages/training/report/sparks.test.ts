import { it, expect } from 'vitest';
import { exampleRun } from '../logs/example';
import { compareSparkRolls, sparkResult, sparkWindow } from './sparks';

it('separates skill, race and scenario whites from colored sparks and totals the complete roll', () => {
  const roll = sparkResult({
    factors: [103, 3202, 10110102, { factor_id: 200010, level: 3 }, 1000102, 3000501]
  });
  expect(roll.whiteCount).toBe(3);
  expect(roll.whiteStars).toBe(6);
  expect(roll.total).toBe(13);
});

it('keeps a recorded zero and withholds quality for missing or incomplete records', () => {
  expect(sparkResult({}).whiteCount).toBeNull();
  expect(sparkResult({ white_count: 0 }).whiteStars).toBe(0);
  const short = sparkResult({ white_count: 2, factors: [103, 3202, 2000102] });
  expect(short.whiteCount).toBe(2);
  expect(short.total).toBeNull();
  expect(short.whiteStars).toBeNull();
  expect(sparkResult({ factors: [103, 3202, 2000100] }).whiteStars).toBeNull();
});

it('ranks whole rolls against other complete runs in the same pool, splitting ties', () => {
  const run = exampleRun('a');
  const peers = Array.from({ length: 11 }, (_, i) => ({
    ...run,
    run_id: String(i),
    sparks: { ...run.sparks, pink_stars: i === 0 ? 1 : 2 }
  }));
  const rows = compareSparkRolls([
    ...peers,
    exampleRun('gm'),
    { ...run, run_id: 'short', sparks: { white_count: 1 } }
  ]);
  expect(rows[0]?.percentile).toBe(0);
  expect(rows[1]?.percentile).toBe(0.55);
  expect(rows[11]?.percentile).toBeNull();
});

it('averages quantity over all counts and quality only over known levels', () => {
  const run = exampleRun('gm');
  const rows = compareSparkRolls([run, { ...run, run_id: 'short', sparks: { white_count: 1 } }]);
  const summary = sparkWindow(rows);
  expect(summary.quantity).toBe(4);
  expect(summary.quality).toBe(2);
  expect(summary.detailed).toBe(1);
  expect(summary.percentile).toBeNull();
});
