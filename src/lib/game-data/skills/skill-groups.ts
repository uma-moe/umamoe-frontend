import { isEvoSkill, type SkillData } from './skills';

/** Negative skills (×, Paddock Fright, Defeatist, Gatekept...) use the purple icon variants numbered ...4. */
const NEGATIVE_ICON = /_\d{4}4\.(?:png|webp)$/i;

/** A negative skill a trainee only ever gets forced on her, never bought. */
export function isNegativeSkill(skill: SkillData): boolean {
  return NEGATIVE_ICON.test(skill.icon);
}

/** Whether a skill is a negative debuff (×, Gatekept, Wallflower...) or unpriced placeholder that cannot be bought. */
export function isUnbuyableSkill(
  skill: SkillData,
  skillLookup: ReadonlyMap<number, SkillData>
): boolean {
  if (isNegativeSkill(skill)) return true;

  const group = groupSkills(Math.floor(skill.skill_id / 10), skillLookup);
  return groupRank(skill, group) === -1;
}

/** The skills of a group, which the game numbers as the skill ID without its last digit. */
function groupSkills(groupId: number, skillLookup: ReadonlyMap<number, SkillData>): SkillData[] {
  const first = groupId * 10;
  return Array.from({ length: 10 }, (_, digit) => skillLookup.get(first + digit)).filter(
    (skill): skill is SkillData => Boolean(skill)
  );
}

/**
 * A skill's rank in its group, from the catalog: a gold above a ◎ above a ○ or plain white. A negative skill is below
 * them all, as is a plain white beside a ○ or ◎ (Wallflower), an unpriced placeholder beside a priced white (Master of
 * Declines beside Downhill Speedster), or a plain white of a higher ID beside a priced plain white (Gatekept beside
 * Focus). Undefined for uniques and evolutions.
 */
function groupRank(skill: SkillData, group: SkillData[]): number | undefined {
  if (
    isEvoSkill(skill) ||
    skill.unique ||
    skill.inherited ||
    (skill.skill_id >= 900_000 && skill.skill_id < 1_000_000)
  )
    return undefined;
  if (skill.rarity === 2) return 3;
  if (skill.rarity !== 1) return undefined;
  if (isNegativeSkill(skill)) return -1;

  const name = skill.name.trimEnd();
  if (name.endsWith('◎')) return 2;
  if (name.endsWith('○')) return 1;
  if (name.endsWith('×')) return -1;

  const whites = group.filter(
    (other) => other !== skill && other.rarity === 1 && !isNegativeSkill(other)
  );

  if (whites.some((other) => /[○◎]$/.test(other.name.trimEnd()))) return -1;
  if (skill.baseCost === undefined && whites.some((other) => other.baseCost !== undefined))
    return -1;
  if (
    whites.some(
      (other) =>
        other.skill_id < skill.skill_id &&
        !/[○◎×]$/.test(other.name.trimEnd()) &&
        (other.baseCost !== undefined || skill.baseCost === undefined)
    )
  )
    return -1;

  return 1;
}

/**
 * The skills a hint discounts. The game keeps hints per group and rarity, so a white hint covers both the ○ and the ◎
 * of its group, while negative ranks (a ×, Wallflower) are never bought and are left out.
 */
export function hintedSkills(
  hint: { groupId: number; rarity: number },
  skillLookup: ReadonlyMap<number, SkillData>
): SkillData[] {
  const group = groupSkills(hint.groupId, skillLookup);
  return group.filter((skill) => {
    if (skill.rarity !== hint.rarity) return false;

    const rank = groupRank(skill, group);
    return rank === undefined || rank > 0;
  });
}

/**
 * The skill an evolved, gold, or ◎ skill is learned on: the base skill for an evolution, or the next rank down of its
 * group that is not negative (Swinging Maestro on Corner Recovery ○, See Ya Later! on Playtime's Over!, Firm Course
 * Menace on Firm Conditions ◎), whichever ID it has.
 */
export function upgradedSkill(
  skill: SkillData,
  skillLookup: ReadonlyMap<number, SkillData>,
  evolvesFrom?: ReadonlyMap<number, number>
): SkillData | undefined {
  if (isEvoSkill(skill)) {
    const baseId = evolvesFrom?.get(skill.skill_id) ?? skill.evolvesFrom;
    return baseId !== undefined ? skillLookup.get(baseId) : undefined;
  }

  const group = groupSkills(Math.floor(skill.skill_id / 10), skillLookup);
  const rank = groupRank(skill, group);
  if (rank === undefined) return undefined;

  let lower: SkillData | undefined;
  let lowerRank = 0;

  for (const other of group) {
    const otherRank = other === skill ? undefined : groupRank(other, group);
    if (otherRank === undefined || otherRank <= 0 || otherRank >= rank) continue;
    if (otherRank > lowerRank) [lower, lowerRank] = [other, otherRank];
  }

  return lower;
}

/**
 * Every positive prerequisite rank below `skill`, nearest first (`evo -> gold -> ◎ -> ○`). Purple negative skills are
 * excluded automatically through `upgradedSkill`.
 */
export function prerequisiteSkills(
  skill: SkillData,
  skillLookup: ReadonlyMap<number, SkillData>,
  evolvesFrom?: ReadonlyMap<number, number>
): SkillData[] {
  const chain: SkillData[] = [];
  const visited = new Set<number>([skill.skill_id]);
  let lower = upgradedSkill(skill, skillLookup, evolvesFrom);

  while (lower && !visited.has(lower.skill_id)) {
    visited.add(lower.skill_id);
    chain.push(lower);
    lower = upgradedSkill(lower, skillLookup, evolvesFrom);
  }

  return chain;
}

/**
 * The ◎ upgrade of a ○ skill in the same skill group, or undefined when the skill has no ◎ rank above it.
 */
export function doubleCircleUpgrade(
  skill: SkillData,
  skillLookup: ReadonlyMap<number, SkillData>
): SkillData | undefined {
  const group = groupSkills(Math.floor(skill.skill_id / 10), skillLookup);
  if (groupRank(skill, group) !== 1) return undefined;

  return group.find((other) => other !== skill && groupRank(other, group) === 2);
}

/**
 * Positive white siblings in the same group (○ and ◎) that share one hint level in the game.
 */
export function whiteHintSiblings(
  skill: SkillData,
  skillLookup: ReadonlyMap<number, SkillData>
): SkillData[] {
  if (skill.rarity !== 1 || isEvoSkill(skill)) return [];

  const group = groupSkills(Math.floor(skill.skill_id / 10), skillLookup);
  const rank = groupRank(skill, group);
  if (rank !== 1 && rank !== 2) return [];

  return group.filter((other) => {
    if (other === skill || other.rarity !== 1) return false;
    const otherRank = groupRank(other, group);
    return otherRank === 1 || otherRank === 2;
  });
}

/**
 * Character-exclusive evolved skills that evolve from `baseSkillId` for trainee card `cardId`.
 */
export function characterEvolutionsForSkill(
  baseSkillId: number,
  cardId: number | undefined,
  skillLookup: ReadonlyMap<number, SkillData>,
  released?: ReadonlySet<number>
): SkillData[] {
  if (cardId === undefined) return [];

  const matches: SkillData[] = [];
  for (const skill of skillLookup.values()) {
    if (!isEvoSkill(skill)) continue;
    if (skill.evolvesFrom !== baseSkillId) continue;
    if (!skill.characterIds?.includes(cardId)) continue;
    if (released && released.size > 0 && !released.has(skill.skill_id)) continue;
    matches.push(skill);
  }

  return matches.sort((left, right) => left.skill_id - right.skill_id);
}

/**
 * Owned skills together with every lower prerequisite rank they already supersede (`evo -> gold -> ◎ -> ○`), none of
 * which can be bought again in the skill shop.
 */
export function supersededByOwned(
  ownedIds: ReadonlyArray<number>,
  skillLookup: ReadonlyMap<number, SkillData>,
  evolvesFrom?: ReadonlyMap<number, number>
): Set<number> {
  const excluded = new Set<number>(ownedIds);
  for (const ownedId of ownedIds) {
    const skill = skillLookup.get(ownedId);
    if (!skill) continue;

    for (const prerequisite of prerequisiteSkills(skill, skillLookup, evolvesFrom)) {
      excluded.add(prerequisite.skill_id);
    }
  }

  return excluded;
}
