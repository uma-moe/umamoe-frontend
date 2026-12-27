import { conditionHolds, parseConditions } from '@/lib/game-data/skills/skill-conditions';
import type { ConditionTerm } from '@/lib/game-data/skills/skill-conditions';
import type { SkillEffectAlternative } from '@/lib/game-data/skills/skill-effects';
import { isEvoSkill, skillRarity, type SkillData } from '@/lib/game-data/skills/skills';
import { settledValue, type HpRaceFacts } from '../../reports/outcomes/hp/hp-untriggered';
import type { StaminaEffectInput } from '../../requests/stamina-request';
import type { HpPlan, SkillCounts } from './hp-plan';

/** An HP debuff rivals can use on her in a race. */
export interface CourseDebuff {
  skillId: number;
  /** What it is counted under: its ID, or one of its own where another skill has to fire it. */
  countKey: string;
  name: string;
  icon: string;
  tier: keyof SkillCounts;
  /** Share of maximum HP it takes when it lands. */
  percent: number;
  /** Where it can land, in shares of the course. */
  window: readonly [number, number];
  /** Whether that is after the spurt check. */
  late: boolean;
  /** The skill its owner needs to cast it here, when its own conditions rule this race out. */
  firedBy?: string;
}

export type CountedDebuff = CourseDebuff & { count: number };

const HP_EFFECT = 9;
const TARGETS_SELF = 1;
/** Fires one of its owner's golds, whatever that one's conditions. */
const FIRES_GOLD_EFFECT = 37;
export const FIRED_PREFIX = 'fired-';
/** An inherited unique takes less, too little to count. */
const LEAST_PERCENT = 0.5;
/** Early, mid and late race and the final leg, in shares of the course. The spurt check comes as the late race starts. */
const PHASES = [
  [0, 1 / 6],
  [1 / 6, 2 / 3],
  [2 / 3, 5 / 6],
  [5 / 6, 1]
] as const;
const MID_RACE = 1;
const SPURT_CHECK = 2 / 3;
/** A gold fired by another skill lands anywhere in the second half. */
const FIRED_WINDOW = [1 / 2, 1] as const;

/** A debuff for one running style asks for a runner of it, such as `running_style_count_senko_otherself>=1`. */
const TARGET_STYLE = /^running_style_count_(nige|senko|sashi|oikomi)_otherself$/;
const STYLE_VALUES: Record<string, number> = { nige: 1, senko: 2, sashi: 3, oikomi: 4 };

/** Tricks only reach rushed runners, which is rare. */
const isTrick = (terms: ConditionTerm[]) =>
  terms.some((term) => term.key.startsWith('temptation_opponent_count'));

/** The caster can have any running style. */
function canHitHer(terms: ConditionTerm[], race: HpRaceFacts): boolean {
  return terms.every((term) => {
    const target = TARGET_STYLE.exec(term.key)?.[1];
    if (target) return STYLE_VALUES[target] === race.runningStyle;

    const settled = term.key === 'running_style' ? undefined : settledValue(term.key, race);

    return settled === undefined || conditionHolds(term, settled);
  });
}

/** The race phase its conditions name; mid race when they name none. */
function phaseWindow(terms: ConditionTerm[]): readonly [number, number] {
  const phase = terms.find((term) => term.key.startsWith('phase') && term.op === '==');

  return PHASES[phase?.value ?? MID_RACE] ?? PHASES[MID_RACE];
}

function hpTaken(alternatives: SkillEffectAlternative[]): number {
  const taken = alternatives.flatMap((alternative) =>
    alternative.effects
      .filter((effect) => effect.kind === HP_EFFECT && effect.target !== TARGETS_SELF)
      .map((effect) => -effect.value * 100)
  );

  return Math.round(Math.max(0, ...taken) * 100) / 100;
}

function tierOf(skill: SkillData): keyof SkillCounts {
  const rarity = skillRarity(skill, false);
  if (rarity === 'gold') return 'gold';

  return rarity === 'normal' ? 'white' : 'unique';
}

const TIER_ORDER = { gold: 0, white: 1, unique: 2 } as const;

/** The skill that fires a gold whatever its conditions, by the name of the one anybody can inherit. */
function goldTrigger(
  catalog: ReadonlyMap<number, SkillData>,
  effects: ReadonlyMap<number, SkillEffectAlternative[]>
): string | undefined {
  const trigger = [...effects].find(
    ([skillId, alternatives]) =>
      catalog.has(skillId) &&
      alternatives.some(({ effects }) => effects.some(({ kind }) => kind === FIRES_GOLD_EFFECT))
  );

  return trigger && catalog.get(trigger[0])?.name;
}

/**
 * The HP debuffs the loaded game data lets rivals use on her in `race`, those before the spurt check first. A gold that
 * another skill can fire comes along even where its own conditions rule the race out. Evolved skills are not listed:
 * they take what their gold does.
 */
export function courseDebuffs(
  catalog: ReadonlyMap<number, SkillData>,
  effects: ReadonlyMap<number, SkillEffectAlternative[]>,
  race: HpRaceFacts
): CourseDebuff[] {
  const trigger = goldTrigger(catalog, effects);
  const debuffs = [...effects].flatMap(([skillId, alternatives]): CourseDebuff[] => {
    const skill = catalog.get(skillId);
    const percent = hpTaken(alternatives);
    if (!skill || isEvoSkill(skill) || percent < LEAST_PERCENT) return [];

    const branches = parseConditions(skill.conditions ?? '').filter((branch) => !isTrick(branch));
    const terms = branches.find((branch) => canHitHer(branch, race));
    const tier = tierOf(skill);
    const forced = !terms && branches.length > 0 && tier === 'gold';
    if (!terms && !(forced && trigger)) return [];

    const window = terms ? phaseWindow(terms) : FIRED_WINDOW;

    return [
      {
        skillId,
        // Apart, so counts from a race it works in on its own do not follow her to one it does not.
        countKey: (forced ? FIRED_PREFIX : '') + skillId,
        name: skill.name,
        icon: skill.icon,
        tier,
        percent,
        window,
        late: window[0] >= SPURT_CHECK,
        ...(forced ? { firedBy: trigger } : {})
      }
    ];
  });

  return debuffs.sort(
    (a, b) =>
      Number(a.firedBy !== undefined) - Number(b.firedBy !== undefined) ||
      Number(a.late) - Number(b.late) ||
      TIER_ORDER[a.tier] - TIER_ORDER[b.tier] ||
      a.skillId - b.skillId
  );
}

const TIERS = ['gold', 'white', 'unique'] as const;
/** The skill a tier stands for on a sprint, mile, medium and long course. */
const SIMPLE_DEBUFFS = {
  gold: [201021, 201441, 201161, 201221],
  white: [201022, 201442, 201162, 201222],
  unique: [110301, 110301, 110301, 110301]
} as const;

/** What one debuff of each tier is in a race of `distanceType`, where the game data has it. */
export function simpleDebuffs(
  debuffs: CourseDebuff[],
  distanceType: number
): Partial<Record<keyof SkillCounts, CourseDebuff>> {
  return Object.fromEntries(
    TIERS.map((tier) => {
      const skillId = SIMPLE_DEBUFFS[tier][distanceType - 1];

      return [tier, debuffs.find((debuff) => debuff.skillId === skillId && !debuff.firedBy)];
    })
  );
}

/** The race's debuffs that are counted, by tier or by skill, whichever the plan uses. */
export function broughtDebuffs(
  debuffs: CourseDebuff[],
  distanceType: number,
  plan: Pick<HpPlan, 'simpleDebuffs' | 'debuffs' | 'detailedDebuffs'>
): CountedDebuff[] {
  const simple = simpleDebuffs(debuffs, distanceType);

  return debuffs.flatMap((debuff) => {
    const tier = TIERS.find((tier) => simple[tier] === debuff);
    const bySkill = plan.debuffs[debuff.countKey] ?? 0;
    const byTier = tier ? plan.simpleDebuffs[tier] : 0;
    const count = plan.detailedDebuffs ? bySkill : byTier;

    return count > 0 ? [{ ...debuff, count }] : [];
  });
}

/** Counted debuffs as HP changes that land on her in every race, each somewhere in its window. */
export function landedDebuffs(counted: CountedDebuff[], distance: number): StaminaEffectInput[] {
  return counted.map(({ count, percent, window: [from, to] }) => ({
    count,
    hpPercent: -percent,
    startDistanceM: Math.round(from * distance),
    endDistanceM: Math.min(distance - 1, Math.round(to * distance))
  }));
}
