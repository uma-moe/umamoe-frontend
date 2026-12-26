import type { StaminaResult } from '../../../simulator-repository';
import { hpPerStamina, racedStamina } from '../stamina-report';
import {
  estimatedSpurtSpeed,
  formatRecoveriesNeeded,
  fullSpurtSpeeds,
  hpRaces,
  type HpRunner
} from './hp-needed';

/** The most a stat counts for in a race, after points above 1,200 count half and her mood. */
const MOST_STAMINA = 2000;
const NORMAL_MOOD = 3;

/** Shares of races worth building for. The last races in a thousand are flukes no build should chase. */
const TARGET_RATES = [0.5, 0.8, 0.9, 0.95, 0.99] as const;
const MOST_TARGETS = 4;

export interface HpTarget {
  /** Share of races with a full spurt from the first check and HP left at the finish. */
  rate: number;
  /** HP she is short of it by the spurt check, and mid-race recoveries that make it up. */
  extraHp: number;
  recoveries?: string;
  /** Raw stamina that reaches it, green skills included; missing when stamina alone cannot. */
  stamina?: number;
  /** Mean spurt speed in m/s once she has the HP. */
  spurtSpeed?: number;
}

export interface HpTargets {
  /** Share of races that already have it. */
  passRate: number;
  targets: HpTarget[];
}

/** The value `rate` of the races stay within; races without one count as out of reach. */
function covering(values: Array<number | null>, rate: number): number {
  const sorted = values.map((value) => value ?? Infinity).sort((a, b) => a - b);

  return sorted[Math.max(0, Math.ceil(sorted.length * rate - 1e-9) - 1)] ?? Infinity;
}

/**
 * Raw stamina, green skills included, that gives her a full spurt with HP left in `rate` of the races. The simulator
 * works it out from each race's own HP path, so it does not depend on the stamina she has.
 */
export function staminaForRate(
  result: StaminaResult,
  runner: HpRunner,
  rate: number
): number | undefined {
  const distance = runner.distance ?? result.distribution?.hp_band.distance_m.at(-1);
  if (!result.distribution || !distance) return undefined;

  const maxHp = covering(result.distribution.needed_max_hp, rate);
  const mostHp = distance + MOST_STAMINA * hpPerStamina(runner.style, NORMAL_MOOD);
  if (maxHp > mostHp) return undefined;

  const stamina = racedStamina(maxHp, distance, runner.style, runner.motivation);

  return stamina === undefined ? undefined : Math.max(1, Math.ceil(stamina));
}

/** What the shares of races she does not reach yet would take. */
export function hpTargets(result: StaminaResult, runner: HpRunner): HpTargets | undefined {
  const margins = result.distribution?.full_spurt_margin_hp;
  if (!margins?.length) return undefined;

  const passRate =
    margins.filter((margin) => margin !== null && margin >= 0).length / margins.length;
  const shortfalls = margins.map((margin) => (margin === null ? null : Math.max(0, -margin)));

  const targets = TARGET_RATES.filter((rate) => rate > passRate)
    .slice(0, MOST_TARGETS)
    .map((rate): HpTarget => {
      const extraHp = covering(shortfalls, rate);

      return {
        rate,
        extraHp,
        recoveries: formatRecoveriesNeeded(extraHp, result.max_hp),
        stamina: staminaForRate(result, runner, rate),
        spurtSpeed: spurtSpeedWith(result, runner, extraHp)
      };
    });

  return { passRate, targets };
}

function spurtSpeedWith(
  result: StaminaResult,
  runner: HpRunner,
  extraHp: number
): number | undefined {
  const { distance, speed, guts } = runner;
  if (!distance || speed === undefined || guts === undefined) return undefined;

  const speeds = fullSpurtSpeeds({ ...runner, distance, speed, guts });
  const spurts = hpRaces(result).flatMap(({ check, need }) =>
    check === undefined || need === undefined
      ? []
      : [estimatedSpurtSpeed({ ...speeds, checkHp: check + extraHp, needHp: need })]
  );

  return spurts.length ? spurts.reduce((sum, value) => sum + value, 0) / spurts.length : undefined;
}
