import { prerequisiteSkills, supersededByOwned } from '@/lib/game-data/skills/skill-groups';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type { CareerSkillBadgeData } from './career-helper';
import {
  estimateSkillRating,
  nextRankProgress,
  type NextRankProgress,
  type RawAptitudeValues
} from './career-planner';

type RatedSkill = Pick<CareerSkillBadgeData, 'skillId' | 'name' | 'rarity'>;

export interface RatingAfterBuys {
  score: number;
  nextRank: NextRankProgress;
}

/** Returns null when the plan adds no skill she does not already have. */
export function estimateRatingAfterBuys({
  currentScore,
  learnedSkills,
  plannedSkills,
  skillsCatalog,
  aptitudes
}: {
  currentScore: number;
  learnedSkills: readonly RatedSkill[];
  plannedSkills: readonly RatedSkill[];
  skillsCatalog: ReadonlyMap<number, SkillData>;
  aptitudes: RawAptitudeValues | null;
}): RatingAfterBuys | null {
  const alreadyCovered = supersededByOwned(
    learnedSkills.map((skill) => skill.skillId),
    skillsCatalog
  );
  const newSkills = new Map(
    plannedSkills
      .filter((skill) => !alreadyCovered.has(skill.skillId))
      .map((skill) => [skill.skillId, skill])
  );
  if (newSkills.size === 0) return null;

  // The game rates only the highest skill of a chain.
  const replacedIds = new Set<number>();
  for (const skillId of newSkills.keys()) {
    const skill = skillsCatalog.get(skillId);
    if (!skill) continue;

    for (const lower of prerequisiteSkills(skill, skillsCatalog)) replacedIds.add(lower.skill_id);
  }

  const ratingOf = ({ skillId, name, rarity }: RatedSkill): number =>
    estimateSkillRating({ rarity, name, skillData: skillsCatalog.get(skillId), aptitudes })
      .ratingPoints;

  let score = currentScore;
  for (const skill of newSkills.values()) {
    if (!replacedIds.has(skill.skillId)) score += ratingOf(skill);
  }
  for (const skill of learnedSkills) {
    if (replacedIds.has(skill.skillId)) score -= ratingOf(skill);
  }

  return { score, nextRank: nextRankProgress(score) };
}
