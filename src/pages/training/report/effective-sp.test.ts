import { describe, expect, it } from 'vitest';
import type { SkillData } from '@/lib/game-data/skills/skills';
import { careerSkills, effectiveSp, finalSkillIds } from './effective-sp';

const skills = new Map<number, SkillData>([
  [100011, { skill_id: 100011, rarity: 3, unique: true, name: 'Unique', icon: '' }],
  [200012, { skill_id: 200012, rarity: 1, name: 'Normal', icon: '', baseCost: 180 }]
]);

describe('Effective SP in training logs', () => {
  it('distinguishes a free unique from missing, unknown or incomplete builds', () => {
    expect(effectiveSp(skills, [100011])).toBe(0);
    expect(effectiveSp(skills, [100011, 200012, 900011])).toBe(380);
    expect(effectiveSp(skills, null)).toBeNull();
    expect(effectiveSp(skills, [200012, 777777])).toBeNull();
  });

  it('uses the final veteran skills in place of the last turn, keeping known levels', () => {
    const known = [
      { skillId: 100011, level: 4 },
      { skillId: 200012, level: 1 }
    ];
    const ids = finalSkillIds([100011, 900011]);

    expect(careerSkills(ids, known)).toEqual([
      { skillId: 100011, level: 4 },
      { skillId: 900011, level: 1 }
    ]);
    expect(careerSkills(null, known)).toBe(known);
  });

  it('rejects invalid snapshots without pricing a partial list', () => {
    for (const invalid of [
      undefined,
      [],
      [0],
      [1, '2'],
      [1, 1],
      [1.1],
      [1, null],
      Array.from({ length: 129 }, (_, i) => i + 1)
    ]) {
      expect(finalSkillIds(invalid)).toBeNull();
    }
  });
});
