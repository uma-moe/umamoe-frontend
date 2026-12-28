import type { StaminaResult } from '../../../simulator-repository';
import { RACE_PHASES, effectiveStamina } from '../stamina-report';
import { interpolateBand } from '@/components/charts/hp/hp-chart';

/** The stamina, style and motivation an HP calculation ran with. */
export interface HpRunner {
  stamina: number;
  style: string;
  motivation: number;
  speed?: number;
  guts?: number;
  distanceAptitude?: string;
  distance?: number;
}

export const MOTIVATION_MOD: Record<number, number> = {
  1: 0.96,
  2: 0.98,
  3: 1,
  4: 1.02,
  5: 1.04
};
const STYLE_LATE_SPEED: Record<string, number> = {
  Nige: 0.962,
  Senko: 0.975,
  Sashi: 0.994,
  Oikomi: 1,
  Oonige: 0.962
};
const DISTANCE_SPEED_MOD: Record<string, number> = {
  S: 1.05,
  A: 1,
  B: 0.9,
  C: 0.8,
  D: 0.6,
  E: 0.4,
  F: 0.2,
  G: 0.1
};
/** Metres per length (bashin). */
const LENGTH_METRES = 2.5;

/** Full-spurt target speed, base late-race speed and the race's base speed in m/s. */
export function fullSpurtSpeeds({
  distance,
  speed,
  guts,
  style,
  motivation,
  distanceAptitude = 'A'
}: {
  distance: number;
  speed: number;
  guts: number;
  style: string;
  motivation: number;
  distanceAptitude?: string;
}): { baseSpeed: number; lateSpeed: number; fullSpurtSpeed: number } {
  const baseSpeed = 20 - (distance - 2000) / 1000;
  const mot = MOTIVATION_MOD[motivation] ?? 1;
  const effSpeed = effectiveStamina(Math.max(1, speed)) * mot;
  const effGuts = effectiveStamina(Math.max(1, guts)) * mot;
  const distMod = DISTANCE_SPEED_MOD[distanceAptitude] ?? 1;
  const speedBonus = Math.sqrt(500 * effSpeed) * distMod * 0.002;
  const lateSpeed = baseSpeed * (STYLE_LATE_SPEED[style] ?? 0.975) + speedBonus;
  const gutsBonus = Math.pow(450 * effGuts, 0.597) * 0.0001;
  const fullSpurtSpeed = (lateSpeed + 0.01 * baseSpeed) * 1.05 + speedBonus + gutsBonus;

  return { baseSpeed, lateSpeed, fullSpurtSpeed };
}

/**
 * Estimates a race's achieved last-spurt target speed from its check HP vs full-spurt need,
 * using the game's late-race HP burn scaling proportional to `(v - baseSpeed + 12)^2 / v`.
 */
export function estimatedSpurtSpeed({
  checkHp,
  needHp,
  baseSpeed,
  lateSpeed,
  fullSpurtSpeed
}: {
  checkHp: number;
  needHp: number;
  baseSpeed: number;
  lateSpeed: number;
  fullSpurtSpeed: number;
}): number {
  if (!(needHp > 0) || checkHp >= needHp) return fullSpurtSpeed;
  if (!(checkHp > 0)) return lateSpeed;

  const hpCost = (v: number) => {
    const delta = v - baseSpeed + 12;
    return (delta * delta) / Math.max(1, v);
  };

  const targetCost = hpCost(fullSpurtSpeed) * (checkHp / needHp);
  if (targetCost <= hpCost(lateSpeed)) return lateSpeed;

  let low = lateSpeed;
  let high = fullSpurtSpeed;
  for (let step = 0; step < 12; step++) {
    const mid = (low + high) / 2;
    if (hpCost(mid) <= targetCost) low = mid;
    else high = mid;
  }

  return low;
}

/** The simulator's codes for a last spurt at full speed, and for a slower or later one. */
const FULL_SPURT = 1;
const REDUCED_SPURT = 2;

/** One race of a calculation, from its distribution or, for a single race, from the result itself. */
export interface HpRace {
  /** HP and what a full spurt needs at the first spurt check, and where it was. */
  check?: number;
  need?: number;
  at?: number;
  decision: number;
  /** HP at the finish; below zero by what she was short when it ran out. */
  finish: number;
  exhaustedAt?: number;
  time: number;
  rushed: boolean;
}

/** Every race of a calculation, in seed order. */
export function hpRaces(result: StaminaResult): HpRace[] {
  const d = result.distribution;
  if (!d) {
    return [
      {
        check: result.check_hp[0],
        need: result.full_spurt_need_hp[0],
        at: result.spurt_calculation_distances[0],
        decision: result.last_spurt_decision,
        finish: result.exhausted_at ? -result.hp_deficit : result.remaining_hp,
        exhaustedAt: result.exhausted_at?.distance_m,
        time: result.finish_time_seconds,
        rushed: false
      }
    ];
  }

  return d.seeds.map((_, index) => ({
    check: d.check_hp[index] ?? undefined,
    need: d.full_spurt_need_hp[index] ?? undefined,
    at: d.check_distance_m[index] ?? undefined,
    decision: d.last_spurt_decision[index]!,
    finish: d.exhausted_distance_m[index] != null ? -d.hp_deficit[index]! : d.remaining_hp[index]!,
    exhaustedAt: d.exhausted_distance_m[index] ?? undefined,
    time: d.finish_time_seconds[index]!,
    rushed: d.rushed[index] ?? false
  }));
}

/** The `q` quantile of sorted values, between neighbours. */
export function quantile(sorted: number[], q: number): number | undefined {
  if (!sorted.length) return undefined;

  const at = Math.min(1, Math.max(0, q)) * (sorted.length - 1);
  const low = Math.floor(at);
  const high = Math.ceil(at);

  return sorted[low]! + (sorted[high]! - sorted[low]!) * (at - low);
}

export interface HpQuantiles {
  p10: number;
  p50: number;
  p90: number;
}

function quantiles(values: Array<number | undefined>): HpQuantiles | undefined {
  const sorted = values
    .filter((value): value is number => value != null && Number.isFinite(value))
    .sort((a, b) => a - b);

  if (!sorted.length) return undefined;
  return { p10: quantile(sorted, 0.1)!, p50: quantile(sorted, 0.5)!, p90: quantile(sorted, 0.9)! };
}

export interface HpDeathImpact {
  /** Metres left to the finish when it ran out, among those races. */
  remainingM: HpQuantiles;
  /** Lengths those races lost against the same race with HP to spare. */
  lengthsLost: HpQuantiles;
  /** By median lengths lost: under 0.25 is minor, under 1 a warning, more is severe. */
  tone: 'good' | 'warn' | 'bad';
}

/** What the races of a calculation add up to. */
export interface HpSpread {
  races: number;
  /**
   * Races by how she spurted: at full speed from the first check to the finish, slower, later or out of HP on the way,
   * or not at all.
   */
  full: number;
  reduced: number;
  none: number;
  /** Races in which her HP ran out before the finish. */
  out: number;
  rushed: number;
  /** Full-spurt target speed in m/s when stats and distance are provided. */
  fullSpurtSpeed?: number;
  /** Estimated mean spurt speed across the races in m/s. */
  spurtSpeed?: number;
  /** What running out of HP cost her, when it happened. */
  deathImpact?: HpDeathImpact;
  finish: HpQuantiles;
  time: number;
}

/** A spurt's usual speed in m/s, for a runner whose own is not known. */
const USUAL_SPURT_SPEED = 23;

/** Mean spurt speed across the races in m/s, had she `extraHp` more at the spurt check. */
export function meanSpurtSpeed(
  races: HpRace[],
  speeds: ReturnType<typeof fullSpurtSpeeds>,
  extraHp = 0
): number | undefined {
  const reached = races.flatMap(({ check, need }) =>
    check === undefined || need === undefined
      ? []
      : [estimatedSpurtSpeed({ checkHp: check + extraHp, needHp: need, ...speeds })]
  );

  if (!reached.length) return undefined;
  return reached.reduce((sum, speed) => sum + speed, 0) / reached.length;
}

/** Her speeds on the course, when her stats and its length are known. */
export function runnerSpeeds(runner: HpRunner): ReturnType<typeof fullSpurtSpeeds> | undefined {
  const { distance, speed, guts } = runner;
  if (!distance || speed === undefined || guts === undefined) return undefined;

  return fullSpurtSpeeds({ ...runner, distance, speed, guts });
}

function deathImpact(
  result: StaminaResult,
  races: HpRace[],
  spurtSpeed: number
): HpDeathImpact | undefined {
  const distance = result.distribution?.hp_band.distance_m.at(-1);
  const seconds = result.distribution?.hp_loss_seconds ?? [];
  if (!distance) return undefined;

  const deaths = races.flatMap((race, index) =>
    race.exhaustedAt === undefined
      ? []
      : [
          {
            remaining: Math.max(0, distance - race.exhaustedAt),
            lost: (Math.max(0, seconds[index] ?? 0) * spurtSpeed) / LENGTH_METRES
          }
        ]
  );

  const remainingM = quantiles(deaths.map((death) => death.remaining));
  const lengthsLost = quantiles(deaths.map((death) => death.lost));
  if (!remainingM || !lengthsLost) return undefined;

  let tone: HpDeathImpact['tone'] = 'bad';
  if (lengthsLost.p50 < 0.25) tone = 'good';
  else if (lengthsLost.p50 < 1) tone = 'warn';

  return { remainingM, lengthsLost, tone };
}

export function hpSpread(result: StaminaResult, runner: HpRunner): HpSpread {
  const races = hpRaces(result);
  const speeds = runnerSpeeds(runner);
  const margins = result.distribution?.full_spurt_margin_hp ?? [];

  const lasted = (index: number) => (margins[index] ?? -1) >= 0;
  const full = races.filter((_, index) => lasted(index)).length;
  const none = races.filter(
    (race, index) => !lasted(index) && ![FULL_SPURT, REDUCED_SPURT].includes(race.decision)
  ).length;

  return {
    races: races.length,
    full,
    reduced: races.length - full - none,
    none,
    out: races.filter((race) => race.exhaustedAt != null).length,
    rushed: races.filter((race) => race.rushed).length,
    fullSpurtSpeed: speeds?.fullSpurtSpeed,
    spurtSpeed: speeds && meanSpurtSpeed(races, speeds),
    deathImpact: deathImpact(result, races, speeds?.fullSpurtSpeed ?? USUAL_SPURT_SPEED),
    finish: quantiles(races.map((race) => race.finish))!,
    time: quantiles(races.map((race) => race.time))!.p50
  };
}

export interface HpVerdict {
  tone: 'good' | 'warn' | 'bad';
  /** Short headline for the bar and status. */
  title: string;
  /** Concise breakdown. */
  detail: string;
}

/** A share of her races in whole percent. Only none of them reads 0%, and only all of them 100%. */
export function raceShare(count: number, races: number): string {
  if (count <= 0) return '0%';
  if (count >= races) return '100%';

  return Math.min(99, Math.max(1, Math.round((count / races) * 100))) + '%';
}

/** Concise verdict from how she spurted and whether her HP lasted. */
export function hpVerdict(spread: HpSpread): HpVerdict {
  const share = spread.full / Math.max(1, spread.races);
  let tone: HpVerdict['tone'] = 'bad';
  if (share >= 0.8) tone = 'good';
  else if (share >= 0.5) tone = 'warn';

  return {
    tone,
    title: 'Full spurt ' + raceShare(spread.full, spread.races),
    detail: 'Survival ' + raceShare(spread.races - spread.out, spread.races)
  };
}

export interface HpBillLine {
  label: string;
  /** HP: positive adds, negative takes away; a start or total line is the HP she has there. */
  hp: number;
  /** The HP she starts the part with. */
  start?: boolean;
  /** The HP she ends the part with. */
  total?: boolean;
}

/**
 * Where her HP goes in the result's own race (the median one when it sampled several): up to the spurt check,
 * then the last spurt.
 */
export function hpBill(result: StaminaResult): {
  before: HpBillLine[];
  after: HpBillLine[];
  decision?: { at: number; need: number };
  wastedRecoveryHp: number;
} {
  const d = result.distribution;
  const index = d?.median ?? 0;

  const end = result.exhausted_at ? -result.hp_deficit : result.remaining_hp;
  const check = result.check_hp[0];
  const need = result.full_spurt_need_hp[0];
  const at = result.spurt_calculation_distances[0];
  const wastedRecoveryHp = Math.max(0, result.wasted_recovery_hp ?? 0);

  const lines = (from: HpBillLine, recovery: number, debuffs: number, to: number, label: string) =>
    [
      from,
      { label: 'Running', hp: -(from.hp + recovery - debuffs - to) },
      ...(recovery > 0 ? [{ label: 'Recovery', hp: recovery }] : []),
      ...(debuffs > 0 ? [{ label: 'HP debuffs', hp: -debuffs }] : []),
      { label, hp: to, total: true }
    ] as HpBillLine[];

  const start = { label: 'Max HP', hp: result.max_hp, start: true };
  const finish = result.exhausted_at ? 'Short at finish' : 'Finish HP';
  const recovered = d?.recovered_before_check_hp[index];
  const drained = d?.debuff_before_check_hp[index];

  if (check == null || at == null || recovered == null || drained == null) {
    return {
      before: lines(start, result.recovered_hp, result.debuff_hp_loss, end, finish),
      after: [],
      wastedRecoveryHp
    };
  }

  return {
    before: lines(start, recovered, drained, check, 'At spurt check'),
    after: lines(
      { label: 'At spurt check', hp: check, start: true },
      result.recovered_hp - recovered,
      result.debuff_hp_loss - drained,
      end,
      finish
    ),
    ...(need != null ? { decision: { at, need } } : {}),
    wastedRecoveryHp
  };
}

export interface HpPhaseBudget {
  maxHp: number;
  recovered: number;
  debuffs: number;
  left: number;
  short: number;
  phases: Array<{ label: string; value: number; color: string }>;
}

/**
 * Splits a stamina calculation's HP usage into Race Sim's four race phases (Early, Mid, Late, Final leg)
 * reconciled against the exact before-check and last-spurt running totals.
 */
export function hpPhaseBudget(result: StaminaResult, distance: number): HpPhaseBudget {
  const bill = hpBill(result);
  const maxHp = Math.max(0, result.max_hp);
  const recovered = Math.max(0, result.recovered_hp);
  const debuffs = Math.max(0, result.debuff_hp_loss);
  const left = result.exhausted_at ? 0 : Math.max(0, result.remaining_hp);
  const short = result.exhausted_at ? Math.max(0, result.hp_deficit) : 0;

  const runningOf = (lines: HpBillLine[]) =>
    Math.max(0, -(lines.find((line) => line.label === 'Running')?.hp ?? 0));

  const beforeRunning = runningOf(bill.before);
  const afterRunning = runningOf(bill.after);
  const band = result.distribution?.hp_band;

  if (band && band.distance_m.length >= 2 && distance > 0) {
    const at = (share: number) => interpolateBand(band.distance_m, band.p50, distance * share) ?? 0;
    const h0 = at(0);
    const h1 = at(1 / 6);
    const h2 = at(2 / 3);
    const h3 = at(5 / 6);
    const h4 = at(1);

    const earlyDrop = Math.max(0, h0 - h1);
    const midDrop = Math.max(0, h1 - h2);
    const lateDrop = Math.max(0, h2 - h3);
    const finalDrop = Math.max(0, h3 - h4) + short;

    if (bill.after.length > 0) {
      const preSum = earlyDrop + midDrop;
      const earlyShare = preSum > 0 ? earlyDrop / preSum : 0.25;
      const postSum = lateDrop + finalDrop;
      const lateShare = postSum > 0 ? lateDrop / postSum : 0.5;

      const values = [
        beforeRunning * earlyShare,
        beforeRunning * (1 - earlyShare),
        afterRunning * lateShare,
        afterRunning * (1 - lateShare)
      ];

      return {
        maxHp,
        recovered,
        debuffs,
        left,
        short,
        phases: RACE_PHASES.map((phase, idx) => ({
          label: phase.name,
          value: values[idx]!,
          color: phase.color
        }))
      };
    }

    const totalRunning = beforeRunning;
    const rawDrops = [earlyDrop, midDrop, lateDrop, finalDrop];
    const sumDrops = rawDrops.reduce((sum, v) => sum + v, 0);
    const fallbackShares = [1 / 6, 3 / 6, 1 / 6, 1 / 6];
    return {
      maxHp,
      recovered,
      debuffs,
      left,
      short,
      phases: RACE_PHASES.map((phase, idx) => ({
        label: phase.name,
        value: totalRunning * (sumDrops > 0 ? rawDrops[idx]! / sumDrops : fallbackShares[idx]!),
        color: phase.color
      }))
    };
  }

  // Single race without an HP band: split cleanly at the spurt check when available.
  const phases =
    bill.after.length > 0
      ? [
          { label: 'Before check', value: beforeRunning, color: RACE_PHASES[1].color },
          { label: 'Last spurt', value: afterRunning, color: RACE_PHASES[2].color }
        ]
      : [{ label: 'Running', value: beforeRunning, color: RACE_PHASES[1].color }];

  return { maxHp, recovered, debuffs, left, short, phases };
}
