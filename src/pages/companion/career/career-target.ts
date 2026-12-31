import type { SkillData } from '@/lib/game-data/skills/skills';
import { createPresetSkillLookup, type SparkSkillPreset } from './spark-presets';
import { skillMatchesFilters } from './setup/setup-cm-skills';
import {
  planStyleToSetupStyle,
  SETUP_DISTANCES,
  type ActiveCareerSetupSnapshot,
  type SetupDistance
} from './setup/setup-library';

/** How a skill relates to the active setup. `null` means that the setup says nothing about it. */
export type SkillTargetRole = 'core' | 'good' | 'skip' | 'off-target' | null;

export interface CareerTarget {
  roleOf: (skillId: number, skill: SkillData | undefined) => SkillTargetRole;
}

interface CareerTargetParams {
  setup: Pick<ActiveCareerSetupSnapshot, 'style' | 'distances'>;
  skillList: SparkSkillPreset;
  skills: ReadonlyMap<number, SkillData>;
}

/** Distances that the Core skills are made for, such as Long for Long Corners. */
function coreDistances(
  { skill_ids: coreIds }: SparkSkillPreset,
  skills: ReadonlyMap<number, SkillData>
): SetupDistance[] {
  const found = new Set<SetupDistance>();
  for (const id of coreIds) {
    const skill = skills.get(id);
    if (!skill) continue;

    const matching = SETUP_DISTANCES.filter((distance) =>
      skillMatchesFilters(skill, [distance.id], [])
    );
    const worksEverywhere = matching.length === SETUP_DISTANCES.length;
    if (worksEverywhere) continue;

    for (const distance of matching) found.add(distance.id);
  }

  return [...found];
}

export function createCareerTarget({ setup, skillList, skills }: CareerTargetParams): CareerTarget {
  const listed = createPresetSkillLookup(skillList, skills);
  const distances = setup.distances.length ? setup.distances : coreDistances(skillList, skills);
  const style = planStyleToSetupStyle(setup.style);
  const styles = style ? [style] : [];

  return {
    roleOf(skillId, skill) {
      const tier = listed.match(skillId, skill?.name);
      if (tier === 'core') return 'core';
      if (tier === 'flex') return 'good';
      if (tier === 'ban') return 'skip';

      return skill && !skillMatchesFilters(skill, distances, styles) ? 'off-target' : null;
    }
  };
}
