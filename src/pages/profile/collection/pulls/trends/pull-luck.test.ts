import { expect, it } from 'vitest';
import { readScouts } from '../../../records/records-data';
import { readPullComparison } from '../../luck';
import {
  baseOdds,
  communityRates,
  luckSelection,
  pullResults,
  pullDistribution,
  pullTrend,
  rateLabel
} from './pull-luck';

function history(rarities: (number | null)[]) {
  return readScouts({
    summary: {},
    pulls: rarities.map((rarity) => ({ rarity, gacha_type: 'support', banner_id: 1 }))
  }).pulls;
}

it('filters guaranteed and unknown scouts before rolling over the latest 50 standard draws', () => {
  const ordinary = {
    name: 'Spotlight',
    standard: true,
    featured: new Set<number>(),
    pool: 'support' as const
  };
  const guaranteed = { ...ordinary, name: 'Guaranteed SSR', standard: false };
  const catalog = new Map([
    [1, ordinary],
    [2, guaranteed]
  ]);
  const [ticket, unknown, missing, ...normal] = history([
    3,
    3,
    null,
    ...Array<number>(50).fill(1),
    2
  ]);
  if (!ticket || !unknown || !missing) throw new Error('Missing fixture pulls');
  const pulls = [{ ...ticket, banner: 2 }, { ...unknown, banner: 99 }, missing, ...normal];

  const { draws, standard, excluded } = luckSelection(pulls, catalog);
  const recent = pullResults(draws, true);
  const trend = pullTrend(draws, true);

  expect(standard).toBe(true);
  expect(excluded).toBe(3);
  expect(draws).toHaveLength(51);
  expect(recent.odds?.average).toBe(1);
  expect(trend.at(-1)?.average).toBe(1);
});

it('keeps unverified results available without a standard benchmark', () => {
  const pulls = history([3, 3, 3]);
  const selection = luckSelection(pulls, new Map());

  expect(selection.standard).toBe(false);
  expect(selection.draws).toEqual(pulls);
});

it('uses all rarities in the average and keeps unknown pulls out of the denominator', () => {
  const results = pullResults(history([1, 1, 2, 3, null]), false);
  expect(results.count).toBe(4);
  expect(results.excluded).toBe(1);
  expect(results.odds).toEqual({ low: 0.5, middle: 0.25, high: 0.25, average: 1.75 });
  expect(baseOdds).toMatchObject({ high: 0.03, middle: 0.18, low: 0.79, average: 1.24 });
});

it('computes the exact two-draw distribution and splits tied results at the midpoint', () => {
  const result = pullResults(history([1, 2]), false);
  const curve = pullDistribution(result);
  expect(curve?.points[0]?.probability).toBeCloseTo(0.79 ** 2);
  expect(curve?.points[1]?.probability).toBeCloseTo(2 * 0.79 * 0.18);
  expect(curve?.points[2]?.probability).toBeCloseTo(2 * 0.79 * 0.03 + 0.18 ** 2);
  expect(curve?.percentile).toBeCloseTo(0.79 ** 2 + 0.79 * 0.18);
  expect(curve?.average).toBe(1.5);
});

it('uses the last 50 records before removing unknowns and rolls in chronological order', () => {
  const rows = history([null, ...Array(49).fill(2), 3]);
  const result = pullResults(rows, true);
  expect(result).toMatchObject({ count: 49, excluded: 1, odds: { average: 2 } });
  const trend = pullTrend(rows, true);
  expect(trend).toHaveLength(2);
  expect(trend[0]).toMatchObject({ pull: 50, average: 2.02, count: 50 });
  expect(trend[1]).toMatchObject({ pull: 51, average: 2, count: 49 });
});

it('keeps long histories bounded and distinguishes no data from a zero rate', () => {
  const results = pullResults(history(Array(20000).fill(1)), false);
  const curve = pullDistribution(results);
  expect(curve?.percentile).toBe(0);
  expect(curve?.points.reduce((sum, p) => sum + p.probability, 0)).toBeCloseTo(1, 3);
  expect(rateLabel(results.odds?.high)).toBe('0%');
  expect(rateLabel(null)).toBe('-');
  expect(pullDistribution(pullResults(history([null]), false))).toBeNull();
});

const sample = {
  metric: 'support',
  group_id: 1,
  mode: '',
  region: '',
  trainers: 10,
  hits: 4,
  attempts: 100
};
it('uses all eligible community pulls by default and the matching pool or banner on request', () => {
  const comparison = readPullComparison({
    personal: [sample],
    community: [{ ...sample, second_hits: 26 }],
    community_totals: {
      all: { attempts: 500, hits: 120, second_hits: 74 },
      standard_character: { attempts: 300, hits: 15, second_hits: 54 },
      standard_support: { attempts: 100, hits: 5, second_hits: 20 }
    }
  });
  expect(communityRates(comparison)).toMatchObject({
    general: true,
    attempts: 400,
    odds: { high: 0.05, middle: 0.185 }
  });
  expect(communityRates({ ...comparison, pool: 'support' }).odds?.middle).toBe(0.2);
  expect(communityRates({ ...comparison, banner: 1 })).toMatchObject({
    general: false,
    attempts: 100,
    odds: { high: 0.04, middle: 0.26, low: 0.7 }
  });
});

it('calculates odds from combined community counts when the snapshot has no prepared rates', () => {
  const comparison = readPullComparison({
    personal: [],
    community: [],
    community_totals: { standard_all: { attempts: 100, hits: 3, second_hits: 20 } }
  });

  const overall = communityRates(comparison);

  expect(overall).toEqual({
    general: true,
    attempts: 100,
    odds: { high: 0.03, middle: 0.2, low: 0.77, average: 1.26 }
  });
  expect(communityRates({ ...comparison, pool: 'character' }).odds).toBeNull();
});

it('ignores legacy totals containing special banners in both community windows', () => {
  const mixed = {
    community: [],
    community_totals: { all: { attempts: 500, hits: 150, second_hits: 79 } }
  };
  const comparison = readPullComparison({ personal: [], ...mixed, last_30_days: mixed });

  expect(comparison.population).toBeUndefined();
  expect(comparison.rolling?.population).toBeUndefined();
});

it('does not fill missing community tiers with game odds or use small groups', () => {
  const partial = readPullComparison({ personal: [sample], community: [sample] });
  expect(communityRates(partial).odds).toEqual({
    high: 0.04,
    low: null,
    middle: null,
    average: null
  });
  const tiny = readPullComparison({ personal: [sample], community: [{ ...sample, trainers: 9 }] });
  expect(communityRates(tiny).odds).toBeNull();
  expect(() =>
    readPullComparison({ personal: [sample], community: [{ ...sample, second_hits: 99 }] })
  ).toThrow();
});

it('selects prepared community rates independently for the trailing window and banner', () => {
  const support = {
    ...sample,
    second_hits: 26,
    odds: { high: 0.04, middle: 0.26, low: 0.7, average: 1.34 }
  };
  const all = {
    attempts: 200,
    hits: 6,
    second_hits: 40,
    odds: { high: 0.03, middle: 0.2, low: 0.77, average: 1.26 }
  };
  const comparison = readPullComparison({
    personal: [sample],
    community: [],
    last_30_days: {
      community: [support],
      community_totals: { standard_all: all, standard_support: support }
    }
  });

  expect(communityRates(comparison).odds).toBeNull();
  const recent = comparison.rolling;
  if (!recent) throw new Error('Missing rolling window');
  expect(communityRates(recent).odds).toEqual(all.odds);
  expect(communityRates({ ...recent, pool: 'support' }).odds).toEqual(support.odds);
  expect(communityRates({ ...recent, banner: 1 }).odds).toEqual(support.odds);
  expect(communityRates({ ...recent, banner: 2 }).odds).toBeNull();
});

it('rejects invalid community rates in a rolling snapshot', () => {
  const invalid = {
    ...sample,
    second_hits: 10,
    odds: { high: 1.4, middle: 0.1, low: -0.5, average: 3.9 }
  };
  expect(() =>
    readPullComparison({
      personal: [sample],
      community: [],
      last_30_days: { community: [invalid] }
    })
  ).toThrow('Invalid community odds.');
});
