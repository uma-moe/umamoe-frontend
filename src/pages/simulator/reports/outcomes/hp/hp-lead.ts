import type { StaminaDistribution, StaminaResult } from '../../../simulator-repository';
import type { HpRunner } from './hp-needed';
import { enoughHpShare, staminaForRate, TARGET_RATE } from './hp-targets';

/** With fewer races of a kind, its odds are mostly luck. */
const FEWEST_RACES = 30;

export interface LeadCase {
  /** Whether a rival of her own front style races too. */
  contested: boolean;
  /** Share of all races that are like this, 0 to 1. */
  races: number;
  /** Share of these races in which she has enough HP, 0 to 1. */
  enough: number;
  /** Stamina that is enough in `TARGET_RATE` of these races, if any amount is. */
  stamina?: number;
}

function onlyRaces(
  distribution: StaminaDistribution,
  keep: (race: number) => boolean
): StaminaDistribution {
  return {
    ...distribution,
    full_spurt_margin_hp: distribution.full_spurt_margin_hp.filter((_, race) => keep(race)),
    needed_max_hp: distribution.needed_max_hp.filter((_, race) => keep(race))
  };
}

/**
 * Her odds without and with a rival of her own front style. Two of them fight for the lead, which costs HP that neither
 * spends alone. Empty for other styles, and when one of the two hardly ever came up.
 */
export function leadCases(result: StaminaResult, runner: HpRunner): LeadCase[] {
  const { distribution } = result;
  const rivals = distribution?.lead_rivals;
  if (!distribution || !rivals?.length) return [];

  const cases = [false, true].map((contested) => {
    const some = onlyRaces(distribution, (race) => rivals[race]! > 0 === contested);

    return {
      contested,
      count: some.needed_max_hp.length,
      enough: enoughHpShare(some),
      stamina: staminaForRate({ ...result, distribution: some }, runner, TARGET_RATE)
    };
  });

  if (cases.some(({ count }) => count < FEWEST_RACES)) return [];

  return cases.map(({ count, ...odds }) => ({ ...odds, races: count / rivals.length }));
}
