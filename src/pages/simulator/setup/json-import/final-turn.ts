import type { SkillData } from '@/lib/game-data/skills/skills';
import {
  characterEvolutions,
  doubleCircleUpgrade,
  hintedSkills,
  isUnbuyableSkill,
  prerequisiteSkills,
  supersededByOwned,
  whiteHintSiblings
} from '@/lib/game-data/skills/skill-groups';
import {
  STARTING_POTENTIAL_LEVEL,
  unlockedSkills,
  type PotentialSkills
} from '@/lib/game-data/cards/potential-skills';
import { aptitudeGrade } from '@/lib/profile/profile-display';
import { BUILD_CODE_VERSION, type BuildCode } from '../build/code/build-code';

/**
 * A career's final turn, saved as JSON: her state when the career ends, before she spends her skill points. umadump
 * saves every turn of a career as the turn's `single_mode_load_common`; the game API's response keeps the state under
 * `data`, as that same `single_mode_load_common` (single_mode/load) or on its own (the other career calls). Either
 * way `chara_info` holds her stats, aptitudes, style, mood, skills, skill points, fans and hint levels, which read as a
 * build code: the runner, her skill points, every hinted skill as an offer at its hint level, the skills her card's
 * potential (talent) level unlocks, missing prerequisites, ◎ upgrades of owned/unlocked ○ skills, and her card's
 * evolution skills. The course and its conditions stay as they are. contracts/final-turn.schema.json documents the
 * shapes read here.
 */
interface CareerSkill {
  skill_id: number;
  level: number;
}

interface CareerHint {
  group_id: number;
  rarity: number;
  level: number;
}

export interface FinalTurnCharaInfo {
  card_id: number;
  speed: number;
  stamina: number;
  power: number;
  guts: number;
  wiz: number;
  motivation: number;
  fans?: number;
  /** Potential level, 1 to 5: it unlocks skills of her card to buy without a hint. */
  talent_level?: number;
  skill_point: number;
  race_running_style: number;
  proper_distance_short: number;
  proper_distance_mile: number;
  proper_distance_middle: number;
  proper_distance_long: number;
  proper_running_style_nige: number;
  proper_running_style_senko: number;
  proper_running_style_sashi: number;
  proper_running_style_oikomi: number;
  proper_ground_turf: number;
  proper_ground_dirt: number;
  skill_array: CareerSkill[];
  skill_tips_array: CareerHint[];
  /** Active career status effects; effect 7 is Fast Learner. */
  chara_effect_id_array?: number[];
}

/** `chara_effect_id_array` entry for Fast Learner (-10% SP on every skill). */
const FAST_LEARNER_EFFECT_ID = 7;

const NUMBER_FIELDS = [
  'card_id',
  'speed',
  'stamina',
  'power',
  'guts',
  'wiz',
  'motivation',
  'skill_point',
  'race_running_style',
  'proper_distance_short',
  'proper_distance_mile',
  'proper_distance_middle',
  'proper_distance_long',
  'proper_running_style_nige',
  'proper_running_style_senko',
  'proper_running_style_sashi',
  'proper_running_style_oikomi',
  'proper_ground_turf',
  'proper_ground_dirt'
] as const satisfies readonly (keyof FinalTurnCharaInfo)[];

/** The game's running styles 1 to 4, as a build code names them. */
const STRATEGIES: Record<number, string> = { 1: 'Nige', 2: 'Senkou', 3: 'Sasi', 4: 'Oikomi' };

const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function isCareerSkill(value: unknown): value is CareerSkill {
  const entry = record(value);
  return entry !== undefined && isNumber(entry.skill_id) && isNumber(entry.level);
}

function isCareerHint(value: unknown): value is CareerHint {
  const entry = record(value);
  return (
    entry !== undefined &&
    isNumber(entry.group_id) &&
    isNumber(entry.rarity) &&
    isNumber(entry.level)
  );
}

/**
 * Where a career's state can sit: in umadump's turn, in the game API's response (`data`, holding the turn or the state
 * itself), or on its own.
 */
function careerStates(value: unknown): Record<string, unknown>[] {
  const root = record(value);
  const levels = [root, record(root?.data)];
  return levels
    .flatMap((level) => [record(level?.single_mode_load_common), level])
    .filter((state) => state !== undefined);
}

/** Her `chara_info` from a career turn, or undefined when the JSON is not one. */
export function finalTurnCharaInfo(value: unknown): FinalTurnCharaInfo | undefined {
  const info = careerStates(value)
    .map((state) => record(state.chara_info))
    .find((candidate) => candidate !== undefined);
  if (!info) return undefined;

  if (!NUMBER_FIELDS.every((field) => isNumber(info[field]))) return undefined;

  if (!Array.isArray(info.skill_array) || !info.skill_array.every(isCareerSkill)) return undefined;

  const hints = info.skill_tips_array ?? [];
  if (!Array.isArray(hints) || !hints.every(isCareerHint)) return undefined;

  return { ...info, skill_tips_array: hints } as FinalTurnCharaInfo;
}

/** Character uniques are 1xxxxx. */
const isUnique = (skill: number) => skill >= 100000 && skill < 200000;

/**
 * Her final turn as a build code; its hints need the skill catalog to name the skills they are for, and her potential
 * level her card's potential skills. Also expands missing lower prerequisites, ◎ upgrades of owned or unlocked ○
 * skills, and released character evolutions for her card.
 */
export function finalTurnCode(
  info: FinalTurnCharaInfo,
  skillLookup: Map<number, SkillData>,
  potentialSkills: PotentialSkills,
  released?: ReadonlySet<number>
): BuildCode {
  const unique = info.skill_array.find((skill) => isUnique(skill.skill_id));
  const ownedIds = info.skill_array.map((skill) => skill.skill_id);
  const excluded = supersededByOwned(ownedIds, skillLookup);
  const catalog = released?.size ? released : undefined;
  const isAllowed = (skill: SkillData) =>
    !isUnbuyableSkill(skill, skillLookup) && (!catalog || catalog.has(skill.skill_id));

  const hintLevels: Record<string, number> = {};
  for (const hint of info.skill_tips_array) {
    for (const skill of hintedSkills(
      { groupId: hint.group_id, rarity: hint.rarity },
      skillLookup
    )) {
      const key = String(skill.skill_id);
      hintLevels[key] = Math.max(hintLevels[key] ?? 0, hint.level);
    }
  }

  const unlocked = unlockedSkills(potentialSkills, {
    cardId: info.card_id,
    potentialLevel: isNumber(info.talent_level) ? info.talent_level : STARTING_POTENTIAL_LEVEL
  });

  const offerIds = new Set(Object.keys(hintLevels).map(Number));
  for (const skillId of unlocked) {
    const skill = skillLookup.get(skillId);
    if (skill && isAllowed(skill)) offerIds.add(skillId);
  }

  const syncWhiteHint = (skill: SkillData) => {
    const key = String(skill.skill_id);
    if (hintLevels[key] !== undefined) return;
    for (const sibling of whiteHintSiblings(skill, skillLookup)) {
      const siblingHint = hintLevels[String(sibling.skill_id)];
      if (siblingHint !== undefined && siblingHint > 0) {
        hintLevels[key] = siblingHint;
        return;
      }
    }
  };

  // Every offered gold or ◎ skill also makes its positive lower prerequisites buyable in the shop.
  for (const skillId of [...offerIds]) {
    const skill = skillLookup.get(skillId);
    if (!skill) continue;

    for (const prerequisite of prerequisiteSkills(skill, skillLookup)) {
      if (!isAllowed(prerequisite)) continue;
      offerIds.add(prerequisite.skill_id);
      syncWhiteHint(prerequisite);
    }
  }

  // Owning or unlocking a ○ skill makes its ◎ upgrade buyable in the shop at the same white hint level.
  for (const skillId of [...ownedIds, ...offerIds]) {
    const skill = skillLookup.get(skillId);
    if (!skill) continue;

    const upgrade = doubleCircleUpgrade(skill, skillLookup);
    if (!upgrade || !isAllowed(upgrade)) continue;
    offerIds.add(upgrade.skill_id);
    syncWhiteHint(upgrade);
  }

  // Character evolution skills whose base gold is owned or on offer are available to her card.
  const availableBases = new Set<number>([...ownedIds, ...offerIds]);
  for (const evo of characterEvolutions(info.card_id, skillLookup, catalog)) {
    if (evo.evolvesFrom != null && availableBases.has(evo.evolvesFrom)) offerIds.add(evo.skill_id);
  }

  const chartSkills = [...offerIds].filter((skillId) => !excluded.has(skillId)).map(String);

  const hasEffectList =
    Array.isArray(info.chara_effect_id_array) &&
    info.chara_effect_id_array.every((entry) => isNumber(entry));

  return {
    version: BUILD_CODE_VERSION,
    uma1: {
      outfitId: String(info.card_id),
      speed: info.speed,
      stamina: info.stamina,
      power: info.power,
      guts: info.guts,
      wisdom: info.wiz,
      strategy: STRATEGIES[info.race_running_style],
      aptitudes: [
        info.proper_distance_short,
        info.proper_distance_mile,
        info.proper_distance_middle,
        info.proper_distance_long,
        info.proper_running_style_nige,
        info.proper_running_style_senko,
        info.proper_running_style_sashi,
        info.proper_running_style_oikomi,
        info.proper_ground_turf,
        info.proper_ground_dirt
      ].map(aptitudeGrade),
      skills: info.skill_array.map((skill) => String(skill.skill_id)),
      ...(unique ? { uniqueLv: unique.level } : {}),
      // The game's motivation runs 1 (awful) to 5 (great); a code's mood runs −2 to 2.
      mood: info.motivation - 3,
      sp: info.skill_point,
      ...(hasEffectList
        ? { fastLearner: info.chara_effect_id_array!.includes(FAST_LEARNER_EFFECT_ID) }
        : {}),
      ...(isNumber(info.fans) ? { fans: info.fans } : {})
    },
    chartSkills,
    hintLevels
  };
}
