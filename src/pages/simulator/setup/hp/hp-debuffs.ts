import { conditionHolds, parseConditions } from '@/lib/game-data/skills/skill-conditions';
import type { ConditionTerm } from '@/lib/game-data/skills/skill-conditions';
import type { SkillEffectAlternative } from '@/lib/game-data/skills/skill-effects';
import { isEvoSkill, skillRarity, type SkillData } from '@/lib/game-data/skills/skills';
import { settledValue, type HpRaceFacts } from '../../reports/outcomes/hp/hp-untriggered';
import type { SkillCounts } from './hp-plan';

/** An HP debuff rivals can use on her in a race. */
export interface CourseDebuff {
  skillId: number;
  name: string;
  icon: string;
  tier: keyof SkillCounts;
  /** Share of maximum HP it takes when it lands. */
  percent: number;
  /** Whether it lands after the spurt check. */
  late: boolean;
}

const HP_EFFECT = 9;
const TARGETS_SELF = 1;
/** An inherited unique takes less, too little to count. */
const LEAST_PERCENT = 0.5;
/** The spurt check comes as this race phase starts. */
const LATE_RACE = 2;

/** A debuff for one running style asks for a runner of it, such as `running_style_count_senko_otherself>=1`. */
const TARGET_STYLE = /^running_style_count_(nige|senko|sashi|oikomi)_otherself$/;
const STYLE_VALUES: Record<string, number> = { nige: 1, senko: 2, sashi: 3, oikomi: 4 };

/** The caster can have any running style. Tricks are left out: they only reach rushed runners, which is rare. */
function canHitHer(terms: ConditionTerm[], race: HpRaceFacts): boolean {
  return terms.every((term) => {
    if (term.key.startsWith('temptation_opponent_count')) return false;

    const target = TARGET_STYLE.exec(term.key)?.[1];
    if (target) return STYLE_VALUES[target] === race.runningStyle;

    const settled = term.key === 'running_style' ? undefined : settledValue(term.key, race);

    return settled === undefined || conditionHolds(term, settled);
  });
}

const isLate = (terms: ConditionTerm[]) =>
  terms.some(
    (term) => term.key.startsWith('phase') && !term.op.startsWith('<') && term.value >= LATE_RACE
  );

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

/**
 * The HP debuffs the loaded game data lets rivals use on her in `race`, those before the spurt check first. Evolved
 * skills are not listed: they take what their gold does.
 */
export function courseDebuffs(
  catalog: ReadonlyMap<number, SkillData>,
  effects: ReadonlyMap<number, SkillEffectAlternative[]>,
  race: HpRaceFacts
): CourseDebuff[] {
  const debuffs = [...effects].flatMap(([skillId, alternatives]): CourseDebuff[] => {
    const skill = catalog.get(skillId);
    const percent = hpTaken(alternatives);
    if (!skill || isEvoSkill(skill) || percent < LEAST_PERCENT) return [];

    const terms = parseConditions(skill.conditions ?? '').find((branch) => canHitHer(branch, race));
    if (!terms) return [];

    return [
      {
        skillId,
        name: skill.name,
        icon: skill.icon,
        tier: tierOf(skill),
        percent,
        late: isLate(terms)
      }
    ];
  });

  return debuffs.sort(
    (a, b) =>
      Number(a.late) - Number(b.late) ||
      TIER_ORDER[a.tier] - TIER_ORDER[b.tier] ||
      a.skillId - b.skillId
  );
}

/** The debuffs of the race someone counted, with how many opponents bring each. */
export function broughtDebuffs(
  debuffs: CourseDebuff[],
  counts: Record<number, number>
): Array<CourseDebuff & { count: number }> {
  return debuffs.flatMap((debuff) => {
    const count = counts[debuff.skillId] ?? 0;

    return count > 0 ? [{ ...debuff, count }] : [];
  });
}
