import { describe, expect, it } from 'vitest';
import type { RaceCourse } from '@/lib/game-data/racing/courses';
import { normalizeSkill } from '@/lib/game-data/skills/skills';
import { offerPurchases } from './skill-offers';
import {
  buildShopCatalog,
  canSkillActivateHere,
  filterShopCatalog,
  groupSelectedOffers,
  shopSkillEffect,
  shopSkillRarity
} from './shop-skill-picker';

const TOKYO_MILE_TURF: RaceCourse = {
  course_id: 10602,
  race_track_id: 10006,
  distance: 1600,
  distance_type: 2,
  surface: 1,
  turn: 2,
  course: 0
};

const catalog = new Map(
  [
    {
      skill_id: 200011,
      disp_order: 1005,
      name: 'Right-Handed ◎',
      rarity: 1,
      icon: 'utx_ico_skill_10011.png',
      base_cost: 110,
      conditions: 'rotation==1'
    },
    {
      skill_id: 200012,
      disp_order: 1010,
      name: 'Right-Handed ○',
      rarity: 1,
      icon: 'utx_ico_skill_10011.png',
      base_cost: 90,
      conditions: 'rotation==1'
    },
    {
      skill_id: 200013,
      disp_order: 1015,
      name: 'Right-Handed ×',
      rarity: 1,
      icon: 'utx_ico_skill_10014.png',
      base_cost: 50,
      conditions: 'rotation==1'
    },
    {
      skill_id: 201051,
      disp_order: 2010,
      name: 'Mile Corners ◎',
      rarity: 1,
      icon: 'utx_ico_skill_20011.png',
      base_cost: 110,
      conditions: 'distance_type==2'
    },
    {
      skill_id: 201052,
      disp_order: 2020,
      name: 'Mile Corners ○',
      rarity: 1,
      icon: 'utx_ico_skill_20011.png',
      base_cost: 100,
      conditions: 'distance_type==2'
    },
    {
      skill_id: 200351,
      disp_order: 1950,
      name: 'Swinging Maestro',
      rarity: 2,
      icon: 'utx_ico_skill_20022.png',
      base_cost: 170,
      conditions: 'corner_random==1'
    },
    {
      skill_id: 200352,
      disp_order: 1960,
      name: 'Corner Recovery ○',
      rarity: 1,
      icon: 'utx_ico_skill_20021.png',
      base_cost: 170,
      conditions: 'corner_random==1'
    },
    {
      skill_id: 201601,
      disp_order: 3000,
      name: 'Groundwork',
      rarity: 1,
      icon: 'utx_ico_skill_20041.png',
      base_cost: 100,
      conditions: 'phase==0'
    },
    {
      skill_id: 100101111,
      disp_order: 1940,
      name: 'Gluttonous Ruler',
      rarity: 6,
      icon: 'utx_ico_skill_20026.png',
      evolves_from: 200351,
      character_ids: [100101],
      conditions: 'corner_random==1'
    },
    {
      skill_id: 900201,
      disp_order: 30,
      name: 'Angling and Scheming',
      rarity: 1,
      icon: 'utx_ico_skill_20041.png',
      inherited: true,
      unique: true,
      conditions: 'order==1'
    }
  ].map((entry) => [entry.skill_id, normalizeSkill(entry)])
);

describe('shop skill picker', () => {
  it('classifies rarities and effect families from icons and metadata', () => {
    expect(shopSkillRarity(catalog.get(100101111)!)).toBe('evolved');
    expect(shopSkillRarity(catalog.get(200351)!)).toBe('gold');
    expect(shopSkillRarity(catalog.get(900201)!)).toBe('inherited');
    expect(shopSkillRarity(catalog.get(201052)!)).toBe('white');

    expect(shopSkillEffect(catalog.get(200012)!)).toBe('green');
    expect(shopSkillEffect(catalog.get(201052)!)).toBe('speed');
    expect(shopSkillEffect(catalog.get(200351)!)).toBe('recovery');
    expect(shopSkillEffect(catalog.get(201601)!)).toBe('accel');
  });

  it('excludes negative skills and owned or superseded skills from the shop catalog', () => {
    const entries = buildShopCatalog({
      skillLookup: catalog,
      owned: [200351],
      context: { course: TOKYO_MILE_TURF, runningStyle: 'Senko' }
    });
    const ids = entries.map((entry) => entry.skill.skill_id);

    expect(ids).not.toContain(200013);
    expect(ids).not.toContain(200351);
    expect(ids).not.toContain(200352);
    expect(ids).toContain(100101111);
    expect(ids).toContain(201051);
  });

  it('filters by course activation, rarity, effect, search keywords, and sort mode', () => {
    const context = { course: TOKYO_MILE_TURF, runningStyle: 'Senko' };
    expect(canSkillActivateHere(catalog.get(200012)!, context).active).toBe(false);
    expect(canSkillActivateHere(catalog.get(201052)!, context).active).toBe(true);

    // In Team Trials, track rotation varies across the pool so Right-Handed stays eligible.
    expect(
      canSkillActivateHere(catalog.get(200012)!, { ...context, teamTrials: true }).active
    ).toBe(true);

    const entries = buildShopCatalog({ skillLookup: catalog, owned: [], context });
    const activeOnly = filterShopCatalog({
      entries,
      query: '',
      rarities: new Set(),
      effects: new Set(),
      showAll: false,
      sort: 'rarity'
    });
    expect(activeOnly.map((entry) => entry.skill.skill_id)).not.toContain(200012);
    expect(activeOnly[0]!.skill.skill_id).toBe(100101111);

    const byBaseSearch = filterShopCatalog({
      entries,
      query: 'Swinging Maestro',
      rarities: new Set(),
      effects: new Set(),
      showAll: true,
      sort: 'alpha'
    });
    expect(byBaseSearch.map((entry) => entry.skill.skill_id)).toEqual([100101111, 200351]);
  });

  it('groups selected offers into chains, shares white ○/◎ hints, skips 0-SP evos, and splits inactive chains', () => {
    const { priced } = offerPurchases(
      [
        { skillId: 200352, hint: 2 },
        { skillId: 200351, hint: 1 },
        { skillId: 100101111, hint: 0 },
        { skillId: 201052, hint: 3 },
        { skillId: 201051, hint: 3 },
        { skillId: 200012, hint: 1 },
        { skillId: 200011, hint: 1 }
      ],
      [],
      catalog
    );

    const grouped = groupSelectedOffers(priced, catalog, {
      course: TOKYO_MILE_TURF,
      runningStyle: 'Senko'
    });

    expect(grouped.active).toHaveLength(2);
    expect(grouped.inactive).toHaveLength(1);

    const maestroChain = grouped.active[0]!;
    expect(
      maestroChain.nodes.map((node) => [
        node.offer.skill.name,
        node.depth,
        node.takesHint,
        node.sharesParentHint
      ])
    ).toEqual([
      ['Gluttonous Ruler', 0, false, false],
      ['Swinging Maestro', 1, true, false],
      ['Corner Recovery ○', 2, true, false]
    ]);

    const mileChain = grouped.active[1]!;
    expect(
      mileChain.nodes.map((node) => [
        node.offer.skill.name,
        node.depth,
        node.takesHint,
        node.sharesParentHint
      ])
    ).toEqual([
      ['Mile Corners ◎', 0, true, false],
      ['Mile Corners ○', 1, false, true]
    ]);

    expect(grouped.inactive[0]!.nodes.map((node) => node.offer.skill.name)).toEqual([
      'Right-Handed ◎',
      'Right-Handed ○'
    ]);
  });
});
