import { it, expect } from 'vitest';
import { luckWindows } from './luck-windows';
it('pools individual opportunities and ignores unmeasured turns', () => {
  const results = luckWindows(
    [
      { turn: 1, chances: [0.5, 0.5], successes: 2 },
      { turn: 2, chances: [], successes: 0 },
      { turn: 3, chances: [0.25], successes: 0 }
    ],
    2
  );
  expect(results[0]).toMatchObject({
    attempts: 2,
    turn: 1,
    successes: 2,
    expected: 1,
    percentile: 88
  });
  expect(results[1]).toMatchObject({ turn: 3, attempts: 1, expected: 0.25, percentile: 38 });
});
it('does not bridge a missing turn or estimate luck without trials', () => {
  const results = luckWindows(
    [
      { turn: 6, chances: [0.5], successes: 1 },
      { turn: 8, chances: [], successes: 0 },
      { turn: 9, chances: [], successes: 0 }
    ],
    2
  );
  expect(results).toEqual([]);
});
