import { it, expect } from 'vitest';
import { readScouts } from '../../records/records-data';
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

it('keeps an incomplete first gap out of the average and stops at unknown rarities', () => {
  const { pulls } = readScouts({
    summary: {},
    pulls: [3, 1, 3, null, 1, 3, 1].map((rarity, i) => ({
      pull_uid: String(i),
      gacha_type: 'support',
      banner_id: 1,
      rarity
    }))
  });

  const history = pullHistory(pulls);
  const [counter] = scoutCounters(pulls, history);

  expect(history.distances.get('0')).toBe(2);
  expect(history.distances.has('2')).toBe(false);
  expect(history.firstHits.get('5')).toBe(2);
  expect(counter).toMatchObject({ since: '0', known: 6, count: 7, average: 2 });
});

it('does not imply a known drought across a missing outcome', () => {
  const { pulls } = readScouts({
    summary: {},
    pulls: [1, null, 3].map((rarity, i) => ({
      pull_uid: String(i),
      gacha_type: 'character',
      banner_id: 1,
      rarity
    }))
  });

  const history = pullHistory(pulls);
  const [counter] = scoutCounters(pulls, history);

  expect(counter?.since).toBeNull();
  expect(history.pools[0]?.since).toBeNull();
});
