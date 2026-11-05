import { describe, expect, it } from 'vitest';
import {
  NO_OVERRIDES,
  encodeTierOverrides,
  parseTierOverrides,
  resolveSkillTier,
  tierOverrideCount,
  tierOverrideFor,
  withTierOverride,
  withoutTierOverride
} from './loop-skill-preferences';

const BACK = ['pace', 'late'] as const;

describe('skill tier resolution', () => {
  it('falls back to the shipped list', () => {
    const resolved = resolveSkillTier('Uma Stan', NO_OVERRIDES, BACK);
    expect(resolved.source).toBe('seed');
    expect(resolved.tier).toBe('T0');
  });

  it('lets a player override beat the shipped list', () => {
    const resolved = resolveSkillTier('Uma Stan', { 'uma stan': 'T4' }, BACK);
    expect(resolved.source).toBe('player');
    expect(resolved.tier).toBe('T4');
  });

  it('treats an unlisted skill as unrated, not worthless', () => {
    const resolved = resolveSkillTier('Sprint Escape', NO_OVERRIDES, BACK);
    expect(resolved.source).toBe('unrated');
    expect(resolved.rank).toBe(Number.POSITIVE_INFINITY);
  });

  it('drops an ignored skill out of scoring', () => {
    const resolved = resolveSkillTier('Uma Stan', { 'uma stan': 'ignore' }, BACK);
    expect(resolved.source).toBe('ignored');
    expect(resolved.tier).toBeUndefined();
  });

  it('keeps matching through punctuation changes', () => {
    expect(resolveSkillTier("playtime's over", NO_OVERRIDES, BACK).tier).toBe('T1.5');
    expect(resolveSkillTier('PLAYTIME’S OVER!', NO_OVERRIDES, BACK).source).toBe('seed');
  });

  it('scores a plus variant as roughly half of the plain skill', () => {
    const plain = resolveSkillTier('Racing Spirit: Stamina', NO_OVERRIDES, BACK);
    const plus = resolveSkillTier('Racing Spirit: Stamina +', NO_OVERRIDES, BACK);
    expect(plain).toMatchObject({ tier: 'URA', rank: 0, plusVariant: false });
    expect(plus).toMatchObject({ tier: 'URA', plusVariant: true });
    expect(plus.rank).toBeGreaterThan(plain.rank);
    expect(plus.rank).toBeLessThanOrEqual(2.5);
  });

  it('lets a rating on the plain skill cover its plus variant too', () => {
    const resolved = resolveSkillTier(
      'Racing Spirit: Stamina +',
      { 'racing spirit stamina': 'T5' },
      BACK
    );
    expect(resolved).toMatchObject({ source: 'player', tier: 'T5', plusVariant: true });
  });
});

describe('override storage', () => {
  it('sets and clears a single skill', () => {
    const one = withTierOverride(NO_OVERRIDES, 'Uma Stan', 'T1');
    expect(tierOverrideFor(one, 'uma stan')).toBe('T1');
    expect(tierOverrideFor(withoutTierOverride(one, 'Uma Stan'), 'Uma Stan')).toBeUndefined();
    expect(tierOverrideCount(withoutTierOverride(one, 'Uma Stan'))).toBe(0);
  });

  it('returns the same record when clearing something absent', () => {
    expect(withoutTierOverride(NO_OVERRIDES, 'Uma Stan')).toBe(NO_OVERRIDES);
  });

  it('reads back what it writes', () => {
    const overrides = withTierOverride(NO_OVERRIDES, "Playtime's Over!", 'ignore');
    expect(parseTierOverrides(encodeTierOverrides(overrides))).toEqual(overrides);
  });

  it('drops junk instead of throwing', () => {
    expect(parseTierOverrides(null)).toEqual({});
    expect(parseTierOverrides([1, 2])).toEqual({});
    expect(parseTierOverrides({ 'Uma Stan': 'T0', Bad: 'T99', Worse: 7, '  ': 'T1' })).toEqual({
      'uma stan': 'T0'
    });
  });
});
