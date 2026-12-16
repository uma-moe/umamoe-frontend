import { describe, expect, it } from 'vitest';
import { normalizeSkill } from '@/lib/game-data/skills/skills';
import { matchesShopFilters, SHOP_FILTER_GROUPS, shopFilterTags } from './shop-skill-filters';

function tagsFor(conditions: string, icon = '') {
  return shopFilterTags(normalizeSkill({ skill_id: 200721, conditions, icon }));
}

describe('shop skill filters', () => {
  it('keeps unconditional inherited skills in unfiltered and icon-only results', () => {
    const inherited = normalizeSkill({
      skill_id: 900201,
      name: 'Angling and Scheming',
      inherited: true,
      icon: 'utx_ico_skill_20041.webp'
    });

    const tags = shopFilterTags(inherited);

    expect(matchesShopFilters(tags, {})).toBe(true);
    expect(matchesShopFilters(tags, { icon: new Set(['2004']) })).toBe(true);
    expect(matchesShopFilters(tags, { icon: new Set(['2001']) })).toBe(false);
    expect(matchesShopFilters(tags, { distance: new Set(['medium']) })).toBe(false);
  });

  it('accepts multiple choices per group and requires every selected group', () => {
    const tags = tagsFor(
      'distance_type==3&phase_random==1&order_rate<=50',
      'utx_ico_skill_20012.webp'
    );
    const filters = {
      distance: new Set(['mile', 'medium']),
      location: new Set(['middle']),
      icon: new Set(['2001'])
    };

    expect(matchesShopFilters(tags, filters)).toBe(true);
    expect(matchesShopFilters(tags, { ...filters, icon: new Set(['2002']) })).toBe(false);
    expect(matchesShopFilters(tags, { ...filters, strategy: new Set(['pace']) })).toBe(false);
  });

  it('does not combine restrictions from mutually exclusive alternatives', () => {
    const tags = tagsFor('running_style==1&ground_type==2@running_style==4&ground_type==1');
    const front = { strategy: new Set(['front']) };

    expect(matchesShopFilters(tags, { ...front, surface: new Set(['dirt']) })).toBe(true);
    expect(matchesShopFilters(tags, { ...front, surface: new Set(['turf']) })).toBe(false);
  });

  it('only tags explicit restrictions, including ranges and exclusions', () => {
    const unrestricted = tagsFor('running_style_count_same<=1&ground_condition==2');
    const restricted = tagsFor('distance_type>=2&distance_type<=3&running_style!=4&phase>=2');

    expect(matchesShopFilters(unrestricted, {})).toBe(true);
    expect(matchesShopFilters(unrestricted, { strategy: new Set(['pace']) })).toBe(false);
    expect(matchesShopFilters(unrestricted, { surface: new Set(['dirt']) })).toBe(false);
    expect(restricted.alternatives).toEqual([
      {
        strategy: ['front', 'pace', 'late'],
        distance: ['mile', 'medium'],
        surface: [],
        location: ['final', 'spurt']
      }
    ]);
  });

  it.each([
    ['phase_firsthalf_random==0', ['opening']],
    ['phase_laterhalf_random==1', ['middle']],
    ['phase==2&is_lastspurt==1', ['final', 'spurt']],
    ['phase_random==3&is_lastspurt==1', ['spurt']],
    ['lastspurt==2', ['spurt']],
    ['is_finalcorner==1&corner!=0', ['last-corner']],
    ['is_finalcorner_random==1', ['last-corner']],
    ['is_finalcorner_laterhalf==1', ['last-corner']],
    ['is_finalcorner==1&corner==0', ['last-straight']],
    ['is_last_straight_onetime==1', ['last-straight']],
    ['last_straight_random==1', ['last-straight']],
    ['is_finalcorner==0&corner==0', []],
    ['all_corner_random==1@straight_random==1', []]
  ])('recognizes race locations for %s', (conditions, expected) => {
    const tags = tagsFor(conditions);

    expect(tags.alternatives.flatMap((alternative) => alternative.location)).toEqual(expected);
  });

  it('matches game icon families across rarities and keeps a fallback for missing icons', () => {
    const recovery = ['20021', '20022', '20026'].map((id) =>
      tagsFor('', `utx_ico_skill_${id}.webp`)
    );
    const effects = SHOP_FILTER_GROUPS.find((group) => group.key === 'icon');
    const button = effects?.options.find((option) => option.label === 'Recovery');

    expect(recovery.map((tags) => tags.icon)).toEqual(['2002', '2002', '2002']);
    expect(button).toMatchObject({ value: '2002', icon: 'utx_ico_skill_20021.webp' });
    expect(tagsFor('', 'utx_ico_skill_30051.png').icon).toBe('3005');
    expect(tagsFor('', 'utx_ico_skill_20202.webp').icon).toBe('2010');
    expect(tagsFor('').icon).toBe('other');
    expect(tagsFor('', 'unrecognized').icon).toBe('other');
  });
});
