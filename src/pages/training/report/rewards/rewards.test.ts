import { it, expect } from 'vitest';
import { records, teamRewards, raceRewards } from './rewards';

it('keeps win conditions separate from race completion and bonus drops', () => {
  const pool = raceRewards('February Stakes');
  expect(pool?.drops).toContainEqual({
    id: 59,
    amount: 400,
    win: false,
    bonuses: [],
    percent: 100
  });
  expect(pool?.drops).toContainEqual({ id: 69, amount: 1, win: true, bonuses: [], percent: 100 });
  expect(pool?.drops).toContainEqual({ id: 43, amount: 5, win: true, bonuses: [5], percent: 5 });
  expect(pool?.drops.find((drop) => drop.id === 59 && drop.win)?.bonuses).toEqual([1, 2, 3, 4, 5]);
  expect(raceRewards('Optional Race (T48)')).toBeUndefined();
});

it('does not assign course-specific shoes to an unknown final', () => {
  const final = raceRewards('Finale Finals');
  expect(final?.variants).toBe(true);
  expect(final?.drops.some((d) => [1, 4, 7, 10, 13].includes(d.id))).toBe(false);
});

it('separates first promotion from repeat Team Trials class rewards', () => {
  expect(teamRewards(6, 1)).toContainEqual({ id: 43, amount: 1500 });
  expect(teamRewards(6, 2)).toContainEqual({ id: 43, amount: 300 });
});

it('keeps the scenario title scoped to its score milestone', () => {
  expect(records.find((r) => r.scenario === 5 && r.score === 16000)?.id).toBe(505101);
});
