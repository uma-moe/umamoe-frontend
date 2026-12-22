import { it, expect } from 'vitest';
import { extremes, rollingSparks } from './rolling';
import { exampleRun } from '@/pages/training/logs/example';
import { readLuck } from './luck';
const row = {
  metric: 'blue',
  group_id: 2,
  region: 'global',
  mode: 'manual',
  attempts: 20,
  trainers: 10,
  hits: 4
};
const samples = readLuck({ personal: [row], community: [row] });
it('rolls over completed runs and keeps unknown stars out of the denominator', () => {
  const runs = [
    exampleRun('a'),
    { ...exampleRun('a'), sparks: {} },
    exampleRun('b'),
    exampleRun('gm')
  ];
  const windows = rollingSparks(runs, samples, 'blue', 2);
  expect(windows).toHaveLength(3);
  expect(windows[0]).toMatchObject({ total: 2, matched: 1, count: 0 });
  expect(windows.at(-1)).toMatchObject({
    total: 1,
    matched: 1,
    count: 1,
    estimate: { expected: 0.2 }
  });
});
it('uses recorded factors when the star summary is missing and keeps explicit counts', () => {
  const run = { ...exampleRun('a'), sparks: { factors: [103, 1102] } };
  const runs = [run, { ...run, sparks: { ...run.sparks, blue_stars: 1 } }];

  const blue = rollingSparks(runs, samples, 'blue', 10);
  const pink = rollingSparks(runs, samples, 'pink', 10);

  expect(blue[0]).toMatchObject({ total: 2, hits: 1 });
  expect(pink[0]).toMatchObject({ total: 2, hits: 0 });
});

it('hides best and worst shortcuts when every window has the same percentile', () => {
  const runs = [exampleRun('a'), exampleRun('a'), exampleRun('a')];
  const windows = rollingSparks(runs, samples, 'blue', 2);

  expect(windows).toHaveLength(2);
  expect(extremes(windows)).toEqual([]);
});

it('does not use a blue reference for pink results', () => {
  expect(rollingSparks([exampleRun('a')], samples, 'pink', 10)[0]?.estimate).toBeNull();
});
