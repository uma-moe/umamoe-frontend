import { it, expect } from 'vitest';
import { rollingSparks } from './rolling';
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
it('does not use a blue reference for pink results', () => {
  expect(rollingSparks([exampleRun('a')], samples, 'pink', 10)[0]?.estimate).toBeNull();
});
