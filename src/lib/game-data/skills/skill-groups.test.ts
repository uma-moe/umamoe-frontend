import { describe, expect, it } from 'vitest';
import { normalizeSkill } from './skills';
import {
  characterEvolutionsForSkill,
  doubleCircleUpgrade,
  hintedSkills,
  isNegativeSkill,
  isUnbuyableSkill,
  prerequisiteSkills,
  supersededByOwned,
  upgradedSkill,
  whiteHintSiblings
} from './skill-groups';

const catalog = new Map(
  [
    {
      skill_id: 200151,
      name: 'Firm Conditions ◎',
      rarity: 1,
      base_cost: 110,
      icon: 'utx_ico_skill_10031.webp'
    },
    {
      skill_id: 200152,
      name: 'Firm Conditions ○',
      rarity: 1,
      base_cost: 90,
      icon: 'utx_ico_skill_10031.webp'
    },
    {
      skill_id: 200153,
      name: 'Firm Conditions ×',
      rarity: 1,
      base_cost: 50,
      icon: 'utx_ico_skill_10034.webp'
    },
    {
      skill_id: 200154,
      name: 'Firm Course Menace',
      rarity: 2,
      base_cost: 130,
      icon: 'utx_ico_skill_10032.webp'
    },
    { skill_id: 200351, name: 'Swinging Maestro', rarity: 2, base_cost: 170 },
    { skill_id: 200352, name: 'Corner Recovery ○', rarity: 1, base_cost: 170 },
    { skill_id: 200011, name: 'Right-Handed ◎', rarity: 1, base_cost: 110 },
    { skill_id: 200012, name: 'Right-Handed ○', rarity: 1, base_cost: 90 },
    { skill_id: 201601, name: 'Groundwork', rarity: 1, base_cost: 100 },
    { skill_id: 201602, name: 'Solid Preparation', rarity: 1 },
    { skill_id: 201661, name: "Playtime's Over!", rarity: 1, base_cost: 160 },
    { skill_id: 201662, name: 'See Ya Later!', rarity: 2, base_cost: 160 },
    { skill_id: 201171, name: 'Long Straightaways ◎', rarity: 1, base_cost: 110 },
    { skill_id: 201172, name: 'Long Straightaways ○', rarity: 1, base_cost: 100 },
    { skill_id: 201173, name: 'Blast Forward', rarity: 2, base_cost: 150 },
    { skill_id: 200431, name: 'Concentration', rarity: 2, base_cost: 140 },
    { skill_id: 200432, name: 'Focus', rarity: 1, base_cost: 140 },
    { skill_id: 200433, name: 'Gatekept', rarity: 1, base_cost: 70 },
    { skill_id: 200281, name: 'Competitive Spirit ◎', rarity: 1, base_cost: 110 },
    { skill_id: 200282, name: 'Competitive Spirit ○', rarity: 1, base_cost: 90 },
    { skill_id: 200283, name: 'Wallflower', rarity: 1, base_cost: 50 },
    {
      skill_id: 202171,
      name: 'Master of Declines',
      rarity: 1,
      icon: 'utx_ico_skill_10011.webp'
    },
    {
      skill_id: 202172,
      name: 'Downhill Speedster',
      rarity: 1,
      base_cost: 170,
      icon: 'utx_ico_skill_20011.webp'
    },
    {
      skill_id: 202341,
      name: 'Maestro of the Mud',
      rarity: 2,
      base_cost: 130,
      icon: 'utx_ico_skill_10012.webp'
    },
    {
      skill_id: 202342,
      name: 'Muddy ◎',
      rarity: 1,
      base_cost: 110,
      icon: 'utx_ico_skill_10011.webp'
    },
    {
      skill_id: 202343,
      name: 'Muddy ○',
      rarity: 1,
      base_cost: 90,
      icon: 'utx_ico_skill_10011.webp'
    },
    {
      skill_id: 202344,
      name: 'Muddy ×',
      rarity: 1,
      base_cost: 50,
      icon: 'utx_ico_skill_10014.webp'
    },
    { skill_id: 900201, name: 'Inherited unique', rarity: 1 }
  ].map((entry) => [entry.skill_id, normalizeSkill(entry)])
);

describe('skill groups', () => {
  it('identifies negative skills by their purple ...4 icon variant', () => {
    expect(isNegativeSkill(catalog.get(200153)!)).toBe(true);
    expect(isNegativeSkill(catalog.get(202344)!)).toBe(true);
    expect(isNegativeSkill(catalog.get(200152)!)).toBe(false);
    expect(isNegativeSkill(catalog.get(200154)!)).toBe(false);
  });

  it('pairs a gold or ◎ skill with the next lower positive rank in its group', () => {
    const lower = (id: number) => upgradedSkill(catalog.get(id)!, catalog)?.name;

    expect(lower(200351)).toBe('Corner Recovery ○');
    expect(lower(200011)).toBe('Right-Handed ○');
    expect(lower(201662)).toBe("Playtime's Over!");
    expect(lower(200154)).toBe('Firm Conditions ◎');
    expect(lower(200151)).toBe('Firm Conditions ○');
    expect(lower(201173)).toBe('Long Straightaways ◎');
    expect(lower(201171)).toBe('Long Straightaways ○');
    expect(lower(202341)).toBe('Muddy ◎');
    expect(lower(202342)).toBe('Muddy ○');
    expect(lower(200431)).toBe('Focus');
    expect(lower(200281)).toBe('Competitive Spirit ○');

    for (const id of [201601, 201661, 200152, 200153, 200432, 200433, 200282, 200283, 900201])
      expect(lower(id)).toBeUndefined();
  });

  it('keeps released white skills in hintedSkills and excludes negative or unpriced placeholder ranks', () => {
    const firmWhites = hintedSkills({ groupId: 20015, rarity: 1 }, catalog).map(
      (skill) => skill.skill_id
    );
    const downhillWhites = hintedSkills({ groupId: 20217, rarity: 1 }, catalog).map(
      (skill) => skill.skill_id
    );
    const groundworkWhites = hintedSkills({ groupId: 20160, rarity: 1 }, catalog).map(
      (skill) => skill.skill_id
    );
    const inheritedUnique = hintedSkills({ groupId: 90020, rarity: 1 }, catalog).map(
      (skill) => skill.skill_id
    );

    expect(firmWhites).toEqual([200151, 200152]);
    expect(downhillWhites).toEqual([202172]);
    expect(groundworkWhites).toEqual([201601]);
    expect(inheritedUnique).toEqual([900201]);
  });

  it('resolves evolved skill prerequisites from skill metadata or an explicit map without matching group IDs', () => {
    const evoWithMetadata = normalizeSkill({
      skill_id: 100101111,
      name: 'Firm Evo',
      rarity: 6,
      evolves_from: 200154
    });
    const evoFromMap = normalizeSkill({
      skill_id: 100101112,
      name: 'Unlinked Evo',
      rarity: 1
    });
    const lookup = new Map([...catalog, [100101111, evoWithMetadata], [100101112, evoFromMap]]);
    const evolvesFrom = new Map([[100101112, 200351]]);

    expect(upgradedSkill(evoWithMetadata, lookup)?.skill_id).toBe(200154);
    expect(upgradedSkill(evoFromMap, lookup, evolvesFrom)?.skill_id).toBe(200351);
    expect(upgradedSkill(evoFromMap, lookup)).toBeUndefined();
  });

  it('walks positive prerequisites, finds ◎ upgrades and white hint siblings, and excludes purple debuffs', () => {
    const firmEvo = normalizeSkill({
      skill_id: 100661111,
      name: 'Firm Course Evo',
      rarity: 6,
      evolves_from: 200154,
      character_ids: [100661]
    });
    const lookup = new Map([...catalog, [firmEvo.skill_id, firmEvo]]);

    expect(prerequisiteSkills(firmEvo, lookup).map((s) => s.skill_id)).toEqual([
      200154, 200151, 200152
    ]);
    expect(prerequisiteSkills(lookup.get(200154)!, lookup).map((s) => s.skill_id)).toEqual([
      200151, 200152
    ]);
    expect(prerequisiteSkills(lookup.get(200011)!, lookup).map((s) => s.skill_id)).toEqual([
      200012
    ]);
    expect(prerequisiteSkills(lookup.get(200431)!, lookup).map((s) => s.skill_id)).toEqual([
      200432
    ]);

    expect(doubleCircleUpgrade(lookup.get(200012)!, lookup)?.skill_id).toBe(200011);
    expect(doubleCircleUpgrade(lookup.get(200011)!, lookup)).toBeUndefined();
    expect(doubleCircleUpgrade(lookup.get(201601)!, lookup)).toBeUndefined();

    expect(whiteHintSiblings(lookup.get(200152)!, lookup).map((s) => s.skill_id)).toEqual([200151]);
    expect(whiteHintSiblings(lookup.get(200151)!, lookup).map((s) => s.skill_id)).toEqual([200152]);
    expect(whiteHintSiblings(lookup.get(200154)!, lookup)).toEqual([]);

    expect(isUnbuyableSkill(lookup.get(200153)!, lookup)).toBe(true);
    expect(isUnbuyableSkill(lookup.get(200433)!, lookup)).toBe(true);
    expect(isUnbuyableSkill(lookup.get(200283)!, lookup)).toBe(true);
    expect(isUnbuyableSkill(lookup.get(200152)!, lookup)).toBe(false);

    expect(
      characterEvolutionsForSkill(200154, 100661, lookup).map((skill) => skill.skill_id)
    ).toEqual([100661111]);
    expect(characterEvolutionsForSkill(200154, 100661, lookup, new Set([200154]))).toEqual([]);
    expect(characterEvolutionsForSkill(200154, 100101, lookup)).toEqual([]);

    expect([...supersededByOwned([100661111], lookup)].sort((a, b) => a - b)).toEqual([
      200151, 200152, 200154, 100661111
    ]);
  });
});
