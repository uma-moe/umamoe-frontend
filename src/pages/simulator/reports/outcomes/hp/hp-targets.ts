import { RECOVERY_PERCENT } from '../../../setup/hp/hp-plan';
import type { StaminaDistribution, StaminaResult } from '../../../simulator-repository';
import { effectiveStamina, hpPerStamina, MOTIVATION, racedStamina } from '../stamina-report';
import type { HpRunner } from './hp-needed';

/** The most a stat counts for in a race, after points above 1,200 count half and her mood. */
const MOST_STAMINA = 2000;
const NORMAL_MOOD = 3;

/** Races to build for: more would chase flukes, fewer would lose too many. */
export const TARGET_RATE = 0.8;

/** What one could change about her, in the order it is offered. */
const OPTIONS = [
  { label: '1 more white recovery', recovery: RECOVERY_PERCENT.white },
  { label: '1 more gold recovery', recovery: RECOVERY_PERCENT.gold },
  { label: '+100 stamina', stamina: 100 },
  { label: '+200 stamina', stamina: 200 },
  { label: '+400 stamina', stamina: 400 }
] as const;

export interface HpOption {
  label: string;
  /** Share of races, 0 to 1, in which she then has enough HP. */
  share: number;
}

const shareOf = (races: number, all: number) => races / Math.max(1, all);

/** Share of races in which she has the HP for a full spurt from the first check and still has some at the finish. */
export function enoughHpShare(distribution: StaminaDistribution, extraHp = 0): number {
  const margins = distribution.full_spurt_margin_hp;
  const enough = margins.filter((margin) => margin !== null && margin + extraHp >= 0).length;

  return shareOf(enough, margins.length);
}

/** Her maximum HP on `stamina` raw points, which stop counting at the game's cap. */
function maxHpWith(stamina: number, distance: number, runner: HpRunner): number {
  const counted = Math.min(
    MOST_STAMINA,
    effectiveStamina(stamina) * (MOTIVATION[runner.motivation] ?? 1)
  );

  return distance + counted * hpPerStamina(runner.style, NORMAL_MOOD);
}

/**
 * Raw stamina, green skills included, that is enough in `rate` of the races, or `undefined` when no amount is. The
 * simulator works it out from each race's own HP path, so it does not depend on the stamina she has.
 */
export function staminaForRate(
  result: StaminaResult,
  runner: HpRunner,
  rate: number
): number | undefined {
  const distance = runner.distance ?? result.distribution?.hp_band.distance_m.at(-1);
  if (!result.distribution || !distance) return undefined;

  const sorted = result.distribution.needed_max_hp
    .map((value) => value ?? Infinity)
    .sort((a, b) => a - b);
  const maxHp = sorted[Math.max(0, Math.ceil(sorted.length * rate - 1e-9) - 1)] ?? Infinity;
  if (maxHp > maxHpWith(Infinity, distance, runner)) return undefined;

  const stamina = racedStamina(maxHp, distance, runner.style, runner.motivation);

  return stamina === undefined ? undefined : Math.max(1, Math.ceil(stamina));
}

/** How much each change would help her, from the same races. A recovery counts as firing before the spurt check. */
export function hpOptions(result: StaminaResult, runner: HpRunner): HpOption[] {
  const { distribution, max_hp: maxHp } = result;
  const distance = runner.distance ?? distribution?.hp_band.distance_m.at(-1);
  if (!distribution || !distance) return [];

  const needed = distribution.needed_max_hp;

  return OPTIONS.map((option) => {
    if ('recovery' in option) {
      return {
        label: option.label,
        share: enoughHpShare(distribution, (option.recovery / 100) * maxHp)
      };
    }

    const raised = maxHpWith(runner.stamina + option.stamina, distance, runner);
    const enough = needed.filter((value) => value !== null && value <= raised).length;

    return { label: option.label, share: shareOf(enough, needed.length) };
  });
}
