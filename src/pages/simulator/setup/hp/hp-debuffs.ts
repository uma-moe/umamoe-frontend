import { conditionHolds, parseConditions } from '@/lib/game-data/skills/skill-conditions';
import type { ConditionTerm } from '@/lib/game-data/skills/skill-conditions';
import type { SkillEffectAlternative } from '@/lib/game-data/skills/skill-effects';
import { skillRarity, type SkillData } from '@/lib/game-data/skills/skills';
import { settledValue, type HpRaceFacts } from '../../reports/outcomes/hp/hp-untriggered';
import type { SkillCounts } from './hp-plan';

/** The strongest HP debuff of a tier other runners can land on her, and the share of maximum HP it takes. */
export interface CourseDebuff {
  name: string;
  percent: number;
}

type DebuffsByTier = Partial<Record<keyof SkillCounts, CourseDebuff>>;

/** What a race's HP debuffs take, by whether they land by the spurt check or after it. */
export interface CourseDebuffs {
  mid: DebuffsByTier;
  late: DebuffsByTier;
}

export const NO_DEBUFFS: CourseDebuffs = { mid: {}, late: {} };

const HP_EFFECT = 9;
const TARGETS_SELF = 1;
/** The spurt check comes as this race phase starts. */
const LATE_RACE = 2;

/** Tricks only reach runners who are rushed, which most races never see. */
const needsRushedTarget = (terms: ConditionTerm[]) =>
  terms.some((term) => term.key.startsWith('temptation_opponent_count'));

/** The runner who casts a debuff can have any running style, so only the race itself rules one out. */
const raceAllows = (terms: ConditionTerm[], race: HpRaceFacts) =>
  terms.every((term) => {
    const settled = term.key === 'running_style' ? undefined : settledValue(term.key, race);

    return settled === undefined || conditionHolds(term, settled);
  });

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

  return Math.max(0, ...taken);
}

function tierOf(skill: SkillData): keyof SkillCounts {
  const rarity = skillRarity(skill, Boolean(skill.inherited));
  if (rarity === 'gold' || rarity === 'evolved') return 'gold';

  return rarity === 'normal' && !skill.inherited ? 'white' : 'unique';
}

/** The HP debuffs the loaded game data lets other runners use in `race`. */
export function courseDebuffs(
  catalog: ReadonlyMap<number, SkillData>,
  effects: ReadonlyMap<number, SkillEffectAlternative[]>,
  race: HpRaceFacts
): CourseDebuffs {
  const found: CourseDebuffs = { mid: {}, late: {} };

  for (const [skillId, alternatives] of effects) {
    const skill = catalog.get(skillId);
    const percent = Math.round(hpTaken(alternatives) * 100) / 100;
    if (!skill || percent <= 0) continue;

    const terms = parseConditions(skill.conditions ?? '').find(
      (alternative) => raceAllows(alternative, race) && !needsRushedTarget(alternative)
    );
    if (!terms) continue;

    const landing = isLate(terms) ? found.late : found.mid;
    const tier = tierOf(skill);
    if (percent > (landing[tier]?.percent ?? 0)) landing[tier] = { name: skill.name, percent };
  }

  return found;
}
