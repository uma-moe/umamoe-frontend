import type { FactorMetadata } from '@/lib/game-data/factors/factors';
import { normalizeLoopSkillName } from '@/lib/lineage/loop/loop-skills-data';
import { resolvePresetSkillMeta } from '../spark-presets';

interface SkillSparkOptions {
  skillIds: readonly number[];
  skills: ReadonlyMap<number, { name: string }> | null;
  factors: readonly FactorMetadata[];
  selected: readonly number[];
}

export function normalizeSkillSparkName(name: string): string {
  return normalizeLoopSkillName(name)
    .replace(/[◎○◯]+$/u, '')
    .trimEnd();
}

export function suggestWhiteSparks({ skillIds, skills, factors, selected }: SkillSparkOptions) {
  const matches: Array<{ id: number; name: string }> = [];
  if (!skills || !skillIds.length) return matches;

  const seen = new Set(selected);
  const byName = new Map(
    factors
      .filter((factor) => factor.type === 3)
      .map((factor) => [normalizeSkillSparkName(factor.text), Number(factor.id)])
  );

  for (const skillId of skillIds) {
    const name = skills.get(skillId)?.name ?? resolvePresetSkillMeta(skillId).name;

    const id = byName.get(normalizeSkillSparkName(name));
    if (id === undefined || seen.has(id)) continue;

    seen.add(id);
    matches.push({ id, name });
  }

  return matches;
}
