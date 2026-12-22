import { skillPointTotal, type SkillData } from '@/lib/game-data/skills/skills';
import type { AnalyzedLearnedSkill } from '../training-analysis';

export function finalSkillIds(value: unknown): number[] | null {
  if (!Array.isArray(value) || !value.length || value.length > 128) return null;

  const ids = new Set<number>();
  for (const id of value) {
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0 || ids.has(id)) return null;

    ids.add(id);
  }

  return [...ids];
}

export function careerSkills(ids: number[] | null, recorded: AnalyzedLearnedSkill[]) {
  if (!ids) return recorded;

  const levels = new Map(recorded.map((skill) => [skill.skillId, skill.level]));
  return ids.map((skillId) => ({ skillId, level: levels.get(skillId) ?? 1 }));
}

export function effectiveSp(skills: ReadonlyMap<number, SkillData>, ids: number[] | null) {
  return ids?.length ? skillPointTotal(skills, ids) : null;
}

export const spExplanation =
  'Base cost of learned skills and their prerequisites before hint discounts. Unspent SP is separate.';
