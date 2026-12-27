import type { StaminaResult } from '../../../simulator-repository';
import type { HpRunner } from './hp-needed';
import { enoughHpShare, staminaForRate, TARGET_RATE } from './hp-targets';

/** With fewer races of a kind, its odds are mostly luck. */
const FEWEST_RACES = 30;

/** Her odds in the races that have one thing in common, such as two debuffers among her opponents. */
export interface HpCase {
  /** How many rivals of the kind the races have. */
  rivals: number;
  /** Share of the compared races that are like this, 0 to 1. */
  races: number;
  /** Share of these races in which she has enough HP, 0 to 1. */
  enough: number;
  /** Stamina that is enough in `TARGET_RATE` of these races, if any amount is. */
  stamina?: number;
}

/**
 * Her odds by `rivals`, one count per race, fewest first. Races without a count are not compared, and counts that hardly
 * ever came up are left out.
 */
function hpCases(
  result: StaminaResult,
  runner: HpRunner,
  rivals: Array<number | undefined> = []
): HpCase[] {
  const { distribution } = result;
  if (!distribution) return [];

  const counted = rivals.filter((count) => count !== undefined);

  return [...new Set(counted)]
    .sort((a, b) => a - b)
    .flatMap((count) => {
      const like = <T>(values: T[]) => values.filter((_, race) => rivals[race] === count);
      const some = {
        ...distribution,
        full_spurt_margin_hp: like(distribution.full_spurt_margin_hp),
        needed_max_hp: like(distribution.needed_max_hp)
      };

      if (some.needed_max_hp.length < FEWEST_RACES) return [];

      return [
        {
          rivals: count,
          races: some.needed_max_hp.length / counted.length,
          enough: enoughHpShare(some),
          stamina: staminaForRate({ ...result, distribution: some }, runner, TARGET_RATE)
        }
      ];
    });
}

/** Only worth telling when there is something to compare. */
const compared = (cases: HpCase[]) => (cases.length > 1 ? cases : []);

/**
 * Her odds without and with a rival of her own front style. Two of them fight for the lead, which costs HP that neither
 * spends alone. Empty for other styles.
 */
export function leadCases(result: StaminaResult, runner: HpRunner): HpCase[] {
  const rivals = result.distribution?.lead_rivals?.map((count) => Math.min(1, count));

  return compared(hpCases(result, runner, rivals));
}

/**
 * Her odds by how many of her opponents are debuffers. Empty when the debuffs were counted by hand. With `unrivaled`,
 * only over the races without a rival for the lead, who would weigh far more than any debuffer.
 */
export function debufferCases(
  result: StaminaResult,
  runner: HpRunner,
  unrivaled = false
): HpCase[] {
  const leadRivals = unrivaled ? result.distribution?.lead_rivals : undefined;
  const debuffers = result.distribution?.debuffers?.map((count, race) =>
    leadRivals?.[race] ? undefined : count
  );

  return compared(hpCases(result, runner, debuffers));
}
