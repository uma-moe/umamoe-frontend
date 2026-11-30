import type { StaminaResult } from '../../../simulator-repository';
import type { HpSkillTrigger } from './hp-triggers';

export interface HpLedgerSkill {
  skillId: number;
  name: string;
  icon?: string;
  /** HP she had at the finish because of it: negative for a skill that cost her HP. */
  hp: number;
}

/**
 * Her HP over the result's race (the median one when it sampled several) as one sum, in whole HP so the lines add
 * up: what she starts with, what takes it away or gives it back, and what she has at the line.
 */
export interface HpLedger {
  maxHp: number;
  /** HP her running used that no listed skill accounts for, as a negative number. */
  running: number;
  /** Her skills that changed her HP, the costliest first. */
  skills: HpLedgerSkill[];
  skillsTotal: number;
  /** Recovery and HP debuffs her listed skills do not account for, such as the extra skills counted in. */
  recovery: number;
  debuffs: number;
  /** HP left at the line, or how far short she was when she ran out. */
  finish: number;
  exhausted: boolean;
  wastedRecoveryHp: number;
}

/**
 * The simulator measures a skill by her finish HP with and without it. Her skills take those lines, the race's own
 * recovery and debuff totals give up what those skills did directly, and running is what remains.
 */
export function hpLedger(result: StaminaResult, owned: HpSkillTrigger[]): HpLedger {
  const exhausted = result.exhausted_at !== null;
  const finish = Math.round(exhausted ? -result.hp_deficit : result.remaining_hp);
  const maxHp = Math.round(result.max_hp);

  let ownRecovery = 0;
  let ownCost = 0;
  const skills: HpLedgerSkill[] = [];

  for (const skill of owned) {
    const hp = skill.hpImpact === undefined ? 0 : Math.round(skill.hpImpact);
    if (!skill.fired || hp === 0) continue;

    skills.push({ skillId: skill.skillId, name: skill.name, icon: skill.icon, hp });

    // A skill whose effects are unknown and that left her with more HP can only have recovered it.
    const direct =
      skill.hpDelta === undefined ? Math.max(0, hp) : skill.hpDelta * skill.distances.length;

    if (direct > 0) ownRecovery += direct;
    else ownCost -= direct;
  }

  skills.sort((a, b) => a.hp - b.hp || a.skillId - b.skillId);

  const skillsTotal = skills.reduce((sum, skill) => sum + skill.hp, 0);
  const recovery = Math.round(Math.max(0, result.recovered_hp - ownRecovery));
  const debuffs = Math.round(Math.max(0, result.debuff_hp_loss - ownCost));

  return {
    maxHp,
    running: finish - maxHp - skillsTotal - recovery + debuffs,
    skills,
    skillsTotal,
    recovery,
    debuffs,
    finish,
    exhausted,
    wastedRecoveryHp: Math.max(0, result.wasted_recovery_hp ?? 0)
  };
}
