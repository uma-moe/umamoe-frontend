import { expect, it } from 'vitest';
import { averageFinish } from './finish-position';

it('keeps the average of all three finishing positions unrounded', () => {
  const ranks = [1, 4, 5];

  const finish = averageFinish(ranks);

  expect(finish).toEqual({ average: 10 / 3, count: 3 });
});

it('counts only recorded places in a partial lineup', () => {
  const ranks = [3, null, 18];

  const finish = averageFinish(ranks);

  expect(finish).toEqual({ average: 10.5, count: 2 });
});

it('has no average before the race or when every place is invalid', () => {
  const invalid = [null, 0, -1, 1.5, 19, Number.NaN];

  expect(averageFinish([])).toBeUndefined();
  expect(averageFinish(invalid)).toBeUndefined();
});
