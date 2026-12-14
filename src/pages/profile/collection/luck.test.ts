import { describe, it, expect } from 'vitest';
import { compareLuck, readLuck, bannerOptions } from './luck';

const sample = {
  group_id: 1,
  metric: 'support',
  mode: '',
  region: '',
  trainers: 1,
  attempts: 20,
  hits: 2
};

describe('luck comparisons', () => {
  it('weights the banner rates by personal attempts and excludes unmatched groups on both sides', () => {
    const samples = readLuck({
      personal: [
        sample,
        { ...sample, group_id: 2, attempts: 80, hits: 4 },
        { ...sample, group_id: 3, attempts: 5, hits: 3 }
      ],
      community: [
        { ...sample, trainers: 10, attempts: 100, hits: 10 },
        { ...sample, trainers: 30, group_id: 2, attempts: 200, hits: 5 }
      ]
    });
    const result = compareLuck(samples);
    expect(result).toMatchObject({
      attempts: 105,
      hits: 9,
      compared: 100,
      comparedHits: 6,
      expected: 4
    });
    expect(bannerOptions(samples).map((o) => o.value)).toEqual(['all', '1', '2', '3']);
  });

  it('keeps regions, colors and run modes independent and preserves zero successes', () => {
    const row = { ...sample, metric: 'pink', region: 'jp', mode: 'manual', hits: 0 };
    const samples = readLuck({
      personal: [row],
      community: [
        { ...row, region: 'global' },
        { ...row, mode: 'independent' },
        { ...row, metric: 'blue' }
      ]
    });
    expect(compareLuck(samples)).toMatchObject({ attempts: 20, hits: 0, compared: 0 });
  });

  it('rejects invalid counts', () => {
    expect(() => readLuck({ personal: [{ ...sample, hits: 21 }], community: [] })).toThrow();
  });
});
