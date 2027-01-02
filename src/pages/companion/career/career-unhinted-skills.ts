import { skillIcon } from '@/lib/game-assets/art-links';
import {
  STARTING_POTENTIAL_LEVEL,
  unlockedSkills,
  type PotentialSkills
} from '@/lib/game-data/cards/potential-skills';
import { readTraineeLevel } from '@/lib/game-data/cards/trainee-upgrades';
import { supersededByOwned, whiteHintSiblings } from '@/lib/game-data/skills/skill-groups';
import { skillRarity, type SkillData } from '@/lib/game-data/skills/skills';
import { isBuyableOfferSkill } from '@/pages/simulator/setup/build/skill-offers';
import type { LiveCareerPacketPayload, LiveSkillShopOverlay } from '../companion-live-state';
import type { CareerSkillHintData } from './career-helper';

/** An Independent Training result sends no career packet until she buys a skill, only the skill shop. */
export function careerPotentialLevel({
  packet,
  skillShop
}: {
  packet: LiveCareerPacketPayload | null;
  skillShop: LiveSkillShopOverlay | null;
}): number {
  return (
    readTraineeLevel(packet?.career_static?.chara_info?.talent_level) ??
    skillShop?.talent_level ??
    STARTING_POTENTIAL_LEVEL
  );
}

/** The skills her card has unlocked that she can still buy and has no hint for. */
export function findUnhintedSkills({
  cardId,
  potentialLevel,
  potentialSkills,
  learnedSkillIds,
  skillHints,
  skillsCatalog
}: {
  cardId: number;
  potentialLevel: number;
  potentialSkills: PotentialSkills;
  learnedSkillIds: readonly number[];
  skillHints: readonly CareerSkillHintData[];
  skillsCatalog: ReadonlyMap<number, SkillData>;
}): CareerSkillHintData[] {
  const unavailable = supersededByOwned(learnedSkillIds, skillsCatalog);
  const hintLevels = new Map(skillHints.map((hint) => [hint.skillId, hint.hintLevel]));

  return unlockedSkills(potentialSkills, { cardId, potentialLevel }).flatMap((skillId) => {
    if (unavailable.has(skillId) || hintLevels.has(skillId)) return [];

    const skillData = skillsCatalog.get(skillId);
    if (!skillData || !isBuyableOfferSkill(skillData, skillsCatalog)) return [];

    // The game shares one hint level between the ○ and ◎ of a group.
    const siblingHintLevels = whiteHintSiblings(skillData, skillsCatalog).map(
      (sibling) => hintLevels.get(sibling.skill_id) ?? 0
    );

    return {
      skillId,
      name: skillData.name,
      icon: skillIcon(skillData.icon),
      hintLevel: Math.max(0, ...siblingHintLevels),
      rarity: skillRarity(skillData, false),
      skillData
    };
  });
}
