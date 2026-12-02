import { setupResourceFixtures } from '../../../../tests/fixtures/resource-setup';

import { expect, it } from 'vitest';
import {
  isEvoSkill,
  loadSkills,
  normalizeSkill,
  resolveEncodedSkill,
  skillRarity,
  skillPointTotal,
  skillSearchKeywords,
  sortEncodedSkills,
  type SkillData
} from './skills';

setupResourceFixtures();

it('does not treat the next normal skill ID as a prerequisite for Groundwork', async () => {
  const skillLookup = new Map(await loadSkills());
  // The live skill data also includes this separate skill without a published cost.
  skillLookup.set(201602, { skill_id: 201602, name: 'Solid Preparation', rarity: 1, icon: '' });
  expect(skillPointTotal(skillLookup, [2016011])).toBe(100);
  expect(skillPointTotal(skillLookup, [2016011, 9000111, 2000111])).toBe(500);
  expect(skillPointTotal(skillLookup, [2016021])).toBeNull();
});

it('sorts by rarity, effect type and descending SP cost with stable ties and inherited uniques first', () => {
  const entries: SkillData[] = [
    { skill_id: 100001, name: 'Unique', rarity: 4, icon: '' },
    { skill_id: 200001, name: 'Gold speed', rarity: 2, icon: '', baseCost: 180 },
    { skill_id: 200002, name: 'Recover stamina', rarity: 2, icon: '', baseCost: 300 },
    { skill_id: 200003, name: 'Speed down', rarity: 2, icon: '' },
    { skill_id: 200004, name: 'Other gold', rarity: 2, icon: '' },
    { skill_id: 200005, name: 'Normal speed', rarity: 1, icon: '', baseCost: 500 },
    { skill_id: 200006, name: 'Another gold speed', rarity: 2, icon: '', baseCost: 120 },
    {
      skill_id: 200007,
      name: 'Normal recovery',
      description: 'Restore stamina',
      rarity: 1,
      icon: ''
    },
    { skill_id: 200008, name: 'Same cost gold speed', rarity: 2, icon: '', baseCost: 180 },
    { skill_id: 200009, name: 'Unknown cost gold speed', rarity: 2, icon: '' }
  ];

  const skillLookup = new Map(entries.map((entry) => [entry.skill_id, entry]));
  const ids = [
    2000051, 2000031, 2000021, 9000013, 1000012, 2000091, 2000061, 2000011, 2000041, 99999999,
    2000071, 2000081
  ];

  expect(sortEncodedSkills(skillLookup, ids)).toEqual([
    1000012, 9000013, 2000011, 2000081, 2000061, 2000091, 2000021, 2000031, 2000041, 2000051,
    2000071, 99999999
  ]);
  expect(ids[0]).toBe(2000051);
  expect(resolveEncodedSkill(skillLookup, 9000013)).toMatchObject({
    skill: entries[0],
    inherited: true,
    level: 3
  });
});

it("reads a skill's display order, and leaves it unset without one", async () => {
  expect(normalizeSkill({ disp_order: '1960' }).order).toBe(1960);
  expect(normalizeSkill({ disp_order: 0 }).order).toBeUndefined();
  expect(normalizeSkill({}).order).toBeUndefined();
  const skillLookup = await loadSkills();
  expect(skillLookup.get(200352)?.order).toBe(1960);
});

it('normalizes legacy boolean flags and metadata-derived unique skills like Angular', async () => {
  expect(
    normalizeSkill({ skill_id: '1', rarity: '3', unique: 'false', inherited: 'false' })
  ).toMatchObject({ skill_id: 1, rarity: 3, unique: false, inherited: false });

  for (const entry of [
    { unique: 'true' },
    { description: 'Rarity: Upgraded Unique' },
    { description: 'Rarity: Special', other_versions: ['When inherited'] }
  ])
    expect(normalizeSkill(entry).unique).toBe(true);
  expect(normalizeSkill({ inherited: 'true' }).inherited).toBe(true);
  const skillLookup = await loadSkills();
  expect(skillLookup.get(100011)).toMatchObject({ name: 'Shooting Star', unique: true });
  expect(skillRarity(skillLookup.get(100011), false)).toBe('unique-main');
  expect(sortEncodedSkills(skillLookup, [200011, 100011])).toEqual([100011, 200011]);
  expect(skillLookup.get(100011)?.icon).toBe('utx_ico_skill_20013.png');
});

it('classifies and sorts evolved skills cleanly without confusing them with inherited uniques', () => {
  const charEvo: SkillData = { skill_id: 100101111, name: 'Gluttonous Ruler', rarity: 6, icon: '' };
  const preMasterEvo: SkillData = {
    skill_id: 100101211,
    name: 'Accelerating to My Dreams!',
    rarity: 1,
    icon: ''
  };
  const scenarioEvo: SkillData = { skill_id: 407011, name: 'Scenario Evo', rarity: 6, icon: '' };
  const successionEvo: SkillData = {
    skill_id: 91101351,
    name: 'Succession Evo',
    rarity: 6,
    icon: ''
  };
  const gold: SkillData = { skill_id: 200511, name: 'In Body and Mind', rarity: 2, icon: '' };
  const unique: SkillData = { skill_id: 100011, name: 'Shooting Star', rarity: 4, icon: '' };

  expect(isEvoSkill(charEvo)).toBe(true);
  expect(isEvoSkill(preMasterEvo)).toBe(true);
  expect(isEvoSkill(scenarioEvo)).toBe(true);
  expect(isEvoSkill(successionEvo)).toBe(true);
  expect(isEvoSkill(gold)).toBe(false);

  expect(skillRarity(charEvo, false)).toBe('evolved');
  expect(skillRarity(preMasterEvo, false)).toBe('evolved');
  expect(skillRarity(scenarioEvo, false)).toBe('evolved');

  const lookup = new Map(
    [charEvo, scenarioEvo, successionEvo, gold, unique].map((entry) => [entry.skill_id, entry])
  );
  expect(resolveEncodedSkill(lookup, 911013511)).toMatchObject({
    skill: successionEvo,
    inherited: false
  });
  expect(sortEncodedSkills(lookup, [2005111, 100101111, 1000111])).toEqual([
    1000111, 100101111, 2005111
  ]);
});

it('normalizes evolution metadata and prices evolved skills through their base skill', () => {
  const white = normalizeSkill({
    skill_id: 201352,
    name: 'Hydrate',
    rarity: 1,
    base_cost: 180
  });
  const gold = normalizeSkill({
    skill_id: 201351,
    name: 'Gourmand',
    rarity: 2,
    base_cost: 180
  });
  const evo = normalizeSkill({
    skill_id: 100101111,
    name: 'Gluttonous Ruler',
    rarity: 6,
    evolves_from: 201351,
    character_ids: [100101]
  });

  expect(evo.evolvesFrom).toBe(201351);
  expect(evo.characterIds).toEqual([100101]);

  const lookup = new Map([white, gold, evo].map((entry) => [entry.skill_id, entry]));
  expect(skillPointTotal(lookup, [1001011111])).toBe(360);
  expect(skillPointTotal(lookup, [1001011111, 2013521])).toBe(360);
  expect(skillSearchKeywords(evo, lookup)).toBe('skill 100101111 evolved evo Gourmand');
  expect(skillSearchKeywords(gold, lookup)).toBe('skill 201351');
});
