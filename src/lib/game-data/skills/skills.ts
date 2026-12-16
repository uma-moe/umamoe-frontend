import { resourceCache } from '@/services/resources/resource-cache';
import { upgradedSkill } from './skill-groups';

export interface SkillData {
  skill_id: number;
  name: string;
  rarity: number;
  icon: string;
  baseCost?: number;
  /** Exact game evaluation score from `skill_data.grade_value` when loaded from master data. */
  gradeValue?: number;
  /** The base skill an evolved skill upgrades from, when master upgrade tables map it. */
  evolvesFrom?: number;
  /** Trainee cards that can learn this skill natively (or evolve into it). */
  characterIds?: number[];
  /** `disp_order` in the game's skill list: 10 for a character unique, 30 for an inherited one, 990 and up for the rest. */
  order?: number;
  groupId?: number;
  groupRate?: number;
  effect?: string;
  description?: string;
  conditions?: string;
  unique?: boolean;
  inherited?: boolean;
}

let skillsPromise: Promise<Map<number, SkillData>> | undefined;
let releasedPromise: Promise<Set<number>> | undefined;
resourceCache.onUpdate((name) => {
  if (name === 'skills') skillsPromise = undefined;
  if (name === 'simulator_skills') releasedPromise = undefined;
});

/**
 * Skills out on Global: those with Global mechanics, which the simulator races. The text resource also names skills of
 * cards still to come.
 */
export function loadReleasedSkillIds(): Promise<Set<number>> {
  releasedPromise ??= resourceCache
    .load<{ skills?: Array<{ skill_id?: unknown }> }>('simulator_skills')
    .then(
      (data) =>
        new Set(
          (data.skills ?? [])
            .map((skill) => Number(skill.skill_id))
            .filter((id) => Number.isSafeInteger(id) && id > 0)
        )
    )
    .catch((error) => {
      releasedPromise = undefined;
      throw error;
    });

  return releasedPromise;
}

export function normalizeSkill(entry: Record<string, unknown>): SkillData {
  const description = typeof entry.description === 'string' ? entry.description : '';
  return {
    skill_id: Number(entry.skill_id ?? 0),
    rarity: Number(entry.rarity ?? 0),
    name: typeof entry.name === 'string' ? entry.name : '',
    icon: typeof entry.icon === 'string' ? entry.icon : '',
    effect: typeof entry.effect === 'string' ? entry.effect : '',
    conditions: typeof entry.conditions === 'string' ? entry.conditions : '',
    description,
    baseCost:
      entry.base_cost != null &&
      Number.isFinite(Number(entry.base_cost)) &&
      Number(entry.base_cost) >= 0
        ? Number(entry.base_cost)
        : undefined,
    gradeValue:
      entry.grade_value != null &&
      Number.isFinite(Number(entry.grade_value)) &&
      Number(entry.grade_value) !== 0
        ? Number(entry.grade_value)
        : undefined,
    evolvesFrom:
      entry.evolves_from != null &&
      Number.isInteger(Number(entry.evolves_from)) &&
      Number(entry.evolves_from) > 0
        ? Number(entry.evolves_from)
        : undefined,
    characterIds: Array.isArray(entry.character_ids)
      ? entry.character_ids.map(Number).filter((id) => Number.isInteger(id) && id > 0)
      : undefined,
    order:
      entry.disp_order != null && Number(entry.disp_order) > 0
        ? Number(entry.disp_order)
        : undefined,
    unique:
      entry.unique === true ||
      entry.unique === 'true' ||
      /Rarity:\s*(?:Upgraded\s+)?Unique/i.test(description) ||
      (/Rarity:/i.test(description) &&
        Array.isArray(entry.other_versions) &&
        entry.other_versions.some(
          (version) => typeof version === 'string' && /when inherited/i.test(version)
        )),
    inherited: entry.inherited === true || entry.inherited === 'true'
  };
}

/** Evolved skills carry master rarity 6 (character evos are also numbered from 100,000,000). */
export const EVO_SKILL_RARITY = 6;
const CHARACTER_EVO_ID_FROM = 100_000_000;

export function isEvoSkill(skill: Pick<SkillData, 'skill_id' | 'rarity'> | undefined): boolean {
  if (!skill) return false;
  return skill.rarity === EVO_SKILL_RARITY || skill.skill_id >= CHARACTER_EVO_ID_FROM;
}

export function isEvolutionForCard(skill: SkillData, cardId: number): boolean {
  if (!isEvoSkill(skill)) return false;
  if (skill.characterIds?.length) return skill.characterIds.includes(cardId);

  // Older catalogs omit the owner. Character evolution IDs end in three digits after the outfit ID.
  return skill.skill_id >= CHARACTER_EVO_ID_FROM && Math.floor(skill.skill_id / 1000) === cardId;
}

/** Search keywords for skill pickers: includes the ID, plus "evolved" and base skill name for evolutions. */
export function skillSearchKeywords(
  skill: SkillData,
  skills: ReadonlyMap<number, SkillData>
): string {
  const parts = ['skill', String(skill.skill_id)];
  if (isEvoSkill(skill)) {
    parts.push('evolved', 'evo');
    const base = skill.evolvesFrom != null ? skills.get(skill.evolvesFrom)?.name : undefined;
    if (base) parts.push(base);
  }
  return parts.join(' ');
}

function isUniqueSkill(skill: SkillData | undefined): boolean {
  if (!skill || isEvoSkill(skill)) return false;
  return Boolean(skill.unique) || skill.rarity === 4 || skill.rarity === 5;
}

export function skillRarity(
  skill: SkillData | undefined,
  inherited: boolean
): 'normal' | 'gold' | 'evolved' | 'special' | 'unique-inherited' | 'unique-main' {
  if (isEvoSkill(skill)) return 'evolved';
  if (isUniqueSkill(skill)) return inherited ? 'unique-inherited' : 'unique-main';
  return skill?.rarity === 3 ? 'special' : skill?.rarity === 2 ? 'gold' : 'normal';
}

export function loadSkills(): Promise<Map<number, SkillData>> {
  skillsPromise ??= resourceCache
    .load<Record<string, unknown>[]>('skills')
    .then((data) => {
      const entries = data.map(normalizeSkill);
      return new Map(
        entries
          .filter((entry) => Number.isFinite(entry.skill_id) && entry.skill_id > 0)
          .map((entry) => [entry.skill_id, entry])
      );
    })
    .catch((error) => {
      skillsPromise = undefined;
      throw error;
    });

  return skillsPromise;
}

export function resolveEncodedSkill(
  skills: ReadonlyMap<number, SkillData>,
  encodedId: number
): { skill?: SkillData; level: number; inherited: boolean } {
  const direct = skills.get(encodedId);
  if (direct)
    return {
      skill: direct,
      level: Math.max(1, encodedId % 10 || 1),
      inherited: Boolean(direct.inherited)
    };

  const directInherited = encodedId >= 900000 && encodedId < 1000000;
  const baseId = directInherited ? encodedId : Math.floor(encodedId / 10);
  if (baseId >= 900000 && baseId < 1000000) {
    const rest = String(baseId).slice(1);
    for (const prefix of ['1', '2', '3']) {
      const skill = skills.get(Number(prefix + rest));
      if (skill)
        return {
          skill,
          level: directInherited ? 1 : Math.max(1, encodedId % 10 || 1),
          inherited: true
        };
    }
  }

  const skill = skills.get(baseId);
  return { skill, level: Math.max(1, encodedId % 10 || 1), inherited: Boolean(skill?.inherited) };
}

export function sortEncodedSkills(skills: ReadonlyMap<number, SkillData>, ids: number[]): number[] {
  function bucket(skill: SkillData | undefined, inherited: boolean): number {
    if (!skill) return 99;
    if (isUniqueSkill(skill)) return inherited ? 1 : 0;
    const text = [skill.name, skill.effect, skill.description, skill.conditions, skill.icon]
      .join(' ')
      .toLowerCase();

    const type =
      /speed down|decrease(?:s|d)? .*speed|lower(?:s|ed)? .*speed|slow(?:s|ed)?|hesitat|intimidat|disorient|drain|debuff|fatigue.*(?:opponent|enemy|rival)|(?:opponent|enemy|rival).*fatigue/.test(
        text
      )
        ? 2
        : /stamina recovery|recover(?:s|ed)? stamina|recover endurance|restore(?:s|d)? stamina|regain|decrease fatigue|reduce fatigue|harder to tire/.test(
              text
            )
          ? 1
          : /speed|velocity|target speed|current speed/.test(text)
            ? 0
            : 3;

    return (isEvoSkill(skill) ? 2 : skill.rarity === 2 ? 6 : 10) + type;
  }

  return ids
    .map((id) => {
      const { skill, inherited } = resolveEncodedSkill(skills, id);
      return {
        id,
        bucket: bucket(skill, inherited),
        cost: skillPointTotal(skills, [id]) ?? skill?.baseCost ?? -1
      };
    })
    .sort((a, b) => a.bucket - b.bucket || b.cost - a.cost)
    .map(({ id }) => id);
}

/** Base purchase cost, including prerequisite skills, before hint discounts. */
export function skillPointTotal(
  skills: ReadonlyMap<number, SkillData>,
  encodedIds: number[]
): number | null {
  const costs = new Map<number, number>();
  for (const encoded of encodedIds) {
    const { skill, inherited } = resolveEncodedSkill(skills, encoded);
    if (!skill) return null;
    if (isUniqueSkill(skill) || inherited) {
      // Hakuraku's SingleModeSkillNeedPoint master data gives inherited uniques a 200 SP base cost.
      // https://github.com/ayaliz/hakuraku/blob/main/public/data/umdb.binarypb.gz
      if (inherited) costs.set(Number('9' + String(skill.skill_id).slice(1)), 200);
      continue;
    }

    const priced =
      isEvoSkill(skill) && skill.evolvesFrom != null ? skills.get(skill.evolvesFrom) : skill;
    if (!priced) return null;

    let current: SkillData | undefined = priced;
    while (current) {
      if (costs.has(current.skill_id)) break;
      if (current.baseCost == null) return null;
      costs.set(current.skill_id, current.baseCost);
      current = upgradedSkill(current, skills);
    }
  }

  return [...costs.values()].reduce((sum, cost) => sum + cost, 0);
}
