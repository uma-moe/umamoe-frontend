import { expect, it } from 'vitest';
import { awakeningSkills } from './card-skills';

const skills = new Map([
  [200512, { skill_id: 200512, name: 'Corner Recovery ○', rarity: 1, baseCost: 170, icon: '' }],
  [200511, { skill_id: 200511, name: 'Swinging Maestro', rarity: 2, baseCost: 170, icon: '' }]
]);
const unlocks = [
  { level: 5, skillId: 200511 },
  { level: 1, skillId: 200512 }
];

it('matches each permanent hint to its exact skill and keeps the remaining unlocks visible', () => {
  const trainee = { potentialLevel: 3, hints: [{ skillId: 200512, level: 2 }] };

  const rows = awakeningSkills(trainee, unlocks, skills);

  expect(rows).toMatchObject([
    { skillId: 200512, unlocked: true, hint: 2, cost: 136 },
    { skillId: 200511, unlocked: false, hint: 0, cost: 170 }
  ]);
});

it('keeps unsynced hints unknown while showing all the skills unlocked at level five', () => {
  const rows = awakeningSkills({ potentialLevel: 5, hints: null }, unlocks, skills);

  expect(rows).toMatchObject([
    { unlocked: true, hint: null, cost: null },
    { unlocked: true, hint: null, cost: null }
  ]);
});

it('retains a recorded hint even when a new outfit has no local unlock data', () => {
  const rows = awakeningSkills(
    { potentialLevel: 1, hints: [{ skillId: 300001, level: 3 }] },
    [],
    skills
  );

  expect(rows).toMatchObject([
    { skillId: 300001, level: null, unlocked: null, hint: 3, cost: null }
  ]);
});
