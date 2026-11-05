import { describe, expect, it } from 'vitest';
import { CORE_LOOP_RANK, loopSkillTier, loopTierRank } from './loop-skill-tiers';

describe('loop skill tiers', () => {
  it('reads a style through the sheet it belongs to', () => {
    expect(loopSkillTier('Uma Stan', ['pace'])).toBe('T0');
    expect(loopSkillTier('Uma Stan', ['late'])).toBe('T0');
  });

  it('scores a front-only skill differently for a back-line player', () => {
    expect(loopSkillTier('Groundwork', ['front'])).toBe('T0');
    expect(loopSkillTier('Groundwork', ['pace'])).toBe('T4');
    expect(loopSkillTier('Groundwork', ['late'])).toBe('mention');
  });

  it('takes the best of the styles asked for', () => {
    expect(loopSkillTier("Playtime's Over!", ['front'])).toBe('T2');
    expect(loopSkillTier("Playtime's Over!", ['front', 'pace'])).toBe('T1.5');
    expect(loopSkillTier("Playtime's Over!", ['front', 'pace', 'late', 'end'])).toBe('T1.5');
  });

  it('treats a skill raised in any of the given styles as ranked', () => {
    expect(loopSkillTier('Ignited Spirit WIT', ['front'])).toBe('T0');
    expect(loopSkillTier('Ignited Spirit WIT', ['pace', 'late'])).toBeUndefined();
  });

  it('expands the sheet’s grouped rows into individual skills', () => {
    expect(loopSkillTier('Medium Corners ○', ['pace'])).toBe('extra');
    expect(loopSkillTier('Left-Handed ○', ['end'])).toBe('extra');
    expect(loopSkillTier('Fall Runner ○', ['front'])).toBe('extra');
    expect(loopSkillTier('Pace Chaser Straightaways ○', ['pace'])).toBe('T1.5');
  });

  it('ignores case and punctuation', () => {
    expect(loopSkillTier('racing spirit: stamina', ['late'])).toBe('URA');
    expect(loopSkillTier('RACING SPIRIT STAMINA', ['end'])).toBe('URA');
  });

  it('leaves an unranked skill unpriced', () => {
    expect(loopSkillTier('Sprint Escape', ['pace'])).toBeUndefined();
    expect(loopTierRank(undefined)).toBe(Number.POSITIVE_INFINITY);
  });

  it('keeps the core cut-off between T1.5 and T2', () => {
    expect(loopTierRank('T1.5')).toBeLessThanOrEqual(CORE_LOOP_RANK);
    expect(loopTierRank('T2')).toBeGreaterThan(CORE_LOOP_RANK);
  });
});
