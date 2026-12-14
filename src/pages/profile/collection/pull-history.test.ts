import { it, expect } from 'vitest';
import { readScouts } from '../records/records-data';
import { pullHistory, scoutCounters } from './pull-history';
it('measures complete gaps within each pool only, including consecutive rare pulls', () => {
  const { pulls } = readScouts({
    summary: {},
    pulls: [
      [1, 1],
      [1, 3],
      [2, 3],
      [1, 3],
      [1, 2],
      [1, 3]
    ].map(([banner_id, rarity], i) => ({
      banner_id,
      rarity,
      pull_uid: String(i),
      gacha_type: 'support'
    }))
  });
  const trail = pullHistory(pulls);
  expect(trail.pools[0]).toMatchObject({ since: 1, count: 5, rares: 3, gaps: [1, 2] });
  expect(trail.distances.get('3')).toBe(2);
  expect(trail.distances.has('5')).toBe(false);
  expect(trail.pools[1]?.gaps).toEqual([]);
});

it('splits the counters by pool and reports lower bounds when a rare pull is missing', () => {
  const { pulls } = readScouts({
    summary: {},
    pulls: [
      ['support', 3],
      ['character', 2],
      ['support', 1],
      ['support', 3],
      ['character', 1]
    ].map(([gacha_type, rarity], i) => ({ gacha_type, rarity, banner_id: 9, pull_uid: String(i) }))
  });
  const counters = scoutCounters(pulls, pullHistory(pulls));
  expect(counters[0]).toMatchObject({ type: 'character', count: 2, since: '≥2', average: null });
  expect(counters[1]).toMatchObject({ type: 'support', count: 3, since: '0', average: 2 });
});
