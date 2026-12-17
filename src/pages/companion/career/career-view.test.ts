import { describe, expect, it } from 'vitest';
import { selectCareerView, type CareerViewConditions } from './career-view';

const base: CareerViewConditions = {
  hasFactors: false,
  finalBuyOpen: false,
  hasCareer: true,
  hasPlan: true
};

describe('career view selection', () => {
  it('lets the factor view take precedence over the final buy and cockpit', () => {
    expect(selectCareerView({ ...base, hasFactors: true, finalBuyOpen: true })).toBe(
      'spark_reroll'
    );
    expect(selectCareerView({ ...base, hasFactors: true, hasCareer: false, hasPlan: false })).toBe(
      'spark_reroll'
    );
  });

  it('selects the final buy view before the cockpit and prep views', () => {
    expect(selectCareerView({ ...base, finalBuyOpen: true })).toBe('final_buy');
    expect(selectCareerView({ ...base, finalBuyOpen: true, hasPlan: false })).toBe('final_buy');
  });

  it('moves from the spark reroll view to the final buy view when factors clear for a demo finish', () => {
    const sparkReroll = selectCareerView({ ...base, hasFactors: true, finalBuyOpen: true });
    const finish = selectCareerView({ ...base, hasFactors: false, finalBuyOpen: true });

    expect(sparkReroll).toBe('spark_reroll');
    expect(finish).toBe('final_buy');
  });

  it('falls back to prep without a career or plan, and cockpit otherwise', () => {
    expect(selectCareerView(base)).toBe('cockpit');
    expect(selectCareerView({ ...base, hasCareer: false })).toBe('prep');
    expect(selectCareerView({ ...base, hasPlan: false })).toBe('prep');
    expect(selectCareerView({ ...base, hasCareer: false, hasPlan: false })).toBe('prep');
  });
});
