import { RECOVERY_PERCENT } from '../../../setup/hp/hp-plan';
import type { StaminaResult } from '../../../simulator-repository';
import { effectiveStamina, hpPerStamina, MOTIVATION, racedStamina } from '../stamina-report';
import { hpRaces, meanSpurtSpeed, runnerSpeeds, type HpRunner } from './hp-needed';

/** The most a stat counts for in a race, after points above 1,200 count half and her mood. */
const MOST_STAMINA = 2000;
const NORMAL_MOOD = 3;

/** Races to build for: more would chase flukes, fewer would lose too many. */
export const TARGET_RATE = 0.8;

/** Shares of races the target table can aim for, and how many it shows. All of them would chase the one worst race. */
const STEP_RATES = [0.5, 0.8, 0.9, 0.95, 0.99];
const MOST_STEPS = 4;

/** What it takes to spurt fully in a larger share of her races. */
export interface SpurtTarget {
  /** Share of races, 0 to 1. */
  rate: number;
  /** HP she is short of it at most in those races. */
  extraHp: number;
  /** `extraHp` as recovery skills. */
  recoveries?: string;
  /** Raw stamina that covers it instead, when any amount does. */
  stamina?: number;
  /** Estimated mean spurt speed in m/s with `extraHp` added. */
  spurtSpeed?: number;
}

/** The value that covers `rate` of the sorted ones. */
const covering = (sorted: number[], rate: number) =>
  sorted[Math.max(0, Math.ceil(sorted.length * rate - 1e-9) - 1)] ?? Infinity;

const ascending = (values: Array<number | null>) =>
  values.map((value) => value ?? Infinity).sort((a, b) => a - b);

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

  const maxHp = covering(ascending(result.distribution.needed_max_hp), rate);
  if (maxHp > maxHpWith(Infinity, distance, runner)) return undefined;

  const stamina = racedStamina(maxHp, distance, runner.style, runner.motivation);

  return stamina === undefined ? undefined : Math.max(1, Math.ceil(stamina));
}

/** Formats extra HP needed as the smallest practical combination of gold (5.5%) and white (1.5%) recoveries. */
export function formatRecoveriesNeeded(extraHp: number, maxHp: number): string | undefined {
  if (!(extraHp > 0) || !(maxHp > 0)) return undefined;
  const pct = (extraHp / maxHp) * 100;
  const white = RECOVERY_PERCENT.white;
  const gold = RECOVERY_PERCENT.gold;

  if (pct <= white + 1e-6) return '1 white';
  if (pct <= white * 2 + 1e-6) return '2 whites';
  if (pct <= gold + 1e-6) return '1 gold';

  const golds = Math.floor(pct / gold);
  const rem = pct - golds * gold;
  const goldText = golds === 1 ? '1 gold' : golds + ' golds';

  if (rem <= 1e-6) return goldText;
  if (rem <= white + 1e-6) return goldText + ' + 1 white';
  if (rem <= white * 2 + 1e-6) return goldText + ' + 2 whites';
  return golds + 1 + ' golds';
}

/** Steps up from the share of races she spurts fully in. A recovery counts as firing before the spurt check. */
export function spurtTargets(result: StaminaResult, runner: HpRunner): SpurtTarget[] {
  const margins = result.distribution?.full_spurt_margin_hp;
  if (!margins?.length) return [];

  const short = ascending(margins.map((margin) => (margin === null ? null : Math.max(0, -margin))));
  const share = short.filter((hp) => hp === 0).length / short.length;
  const races = hpRaces(result);
  const speeds = runnerSpeeds(runner);

  return STEP_RATES.filter((rate) => rate > share)
    .slice(-MOST_STEPS)
    .map((rate) => ({ rate, extraHp: covering(short, rate) }))
    .filter((step) => Number.isFinite(step.extraHp))
    .map(({ rate, extraHp }) => ({
      rate,
      extraHp,
      recoveries: formatRecoveriesNeeded(extraHp, result.max_hp),
      stamina: staminaForRate(result, runner, rate),
      spurtSpeed: speeds && meanSpurtSpeed(races, speeds, extraHp)
    }));
}
