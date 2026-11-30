import { skillIcon } from '@/lib/game-assets/art-links';
import { resolveEncodedSkill, skillRarity, type SkillData } from '@/lib/game-data/skills/skills';
import type { MonteCarloSkillInput } from './requests/race-sim-request';

/** A build's learned skill as a skill chip shows it; its number stands in until the skill data has loaded. */
export function learnedSkillChip(skills: Map<number, SkillData>, learned: MonteCarloSkillInput) {
  const resolved = resolveEncodedSkill(skills, learned.skillId * 10 + (learned.level ?? 1));

  return {
    name: resolved.skill?.name ?? 'Skill ' + learned.skillId,
    icon: skillIcon(resolved.skill?.icon),
    rarity: skillRarity(resolved.skill, resolved.inherited)
  };
}
