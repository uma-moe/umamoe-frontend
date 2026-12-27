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

/** Full-spurt target speed and base late-race speed in m/s. */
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
}): { lateSpeed: number; fullSpurtSpeed: number } {
  const baseSpeed = 20 - (distance - 2000) / 1000;
  const mot = MOTIVATION_MOD[motivation] ?? 1;
  const effSpeed = effectiveStamina(Math.max(1, speed)) * mot;
  const effGuts = effectiveStamina(Math.max(1, guts)) * mot;
  const distMod = DISTANCE_SPEED_MOD[distanceAptitude] ?? 1;
  const speedBonus = Math.sqrt(500 * effSpeed) * distMod * 0.002;
  const lateSpeed = baseSpeed * (STYLE_LATE_SPEED[style] ?? 0.975) + speedBonus;
  const gutsBonus = Math.pow(450 * effGuts, 0.597) * 0.0001;
  const fullSpurtSpeed = (lateSpeed + 0.01 * baseSpeed) * 1.05 + speedBonus + gutsBonus;

  return { lateSpeed, fullSpurtSpeed };
}

/** One race of a calculation, from its distribution or, for a single race, from the result itself. */
export interface HpRace {
  /** HP and what a full spurt needs at the first spurt check, and where it was. */
  check?: number;
  need?: number;
  at?: number;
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

/** What the races of a calculation add up to. */
export interface HpSpread {
  races: number;
  /** Races with enough HP: a full spurt from the first check, and some left at the finish. */
  enough: number;
  /** Races short on HP, by whether that cost her less or more than a length. */
  close: number;
  short: number;
  /** Races in which her HP ran out before the finish. */
  out: number;
  /** Lengths being short on HP cost her, among the races it happened in. */
  lengthsLost?: HpQuantiles;
  rushed: number;
  /** Full-spurt target speed in m/s when stats and distance are provided. */
  fullSpurtSpeed?: number;
  finish: HpQuantiles;
  time: number;
}

/** A spurt's usual speed in m/s, for a runner whose own is not known. */
const USUAL_SPURT_SPEED = 23;

export function hpSpread(result: StaminaResult, runner: HpRunner): HpSpread {
  const races = hpRaces(result);
  const { distance, speed, guts } = runner;
  const fullSpurtSpeed =
    distance && speed !== undefined && guts !== undefined
      ? fullSpurtSpeeds({ ...runner, distance, speed, guts }).fullSpurtSpeed
      : undefined;

  const margins = result.distribution?.full_spurt_margin_hp ?? [];
  const seconds = result.distribution?.hp_loss_seconds ?? [];
  const lengths = margins.flatMap((margin, index) =>
    margin !== null && margin >= 0
      ? []
      : [(Math.max(0, seconds[index] ?? 0) * (fullSpurtSpeed ?? USUAL_SPURT_SPEED)) / LENGTH_METRES]
  );
  const close = lengths.filter((lost) => lost < 1).length;

  return {
    races: races.length,
    enough: margins.length - lengths.length,
    close,
    short: lengths.length - close,
    out: races.filter((race) => race.exhaustedAt != null).length,
    lengthsLost: quantiles(lengths),
    rushed: races.filter((race) => race.rushed).length,
    fullSpurtSpeed,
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

export const percentOf = (count: number, all: number) =>
  Math.round((count / Math.max(1, all)) * 100) + '%';

export const lengthsText = (lengths: number) =>
  lengths < 0.1 ? 'under 0.1 lengths' : lengths.toFixed(1) + ' lengths';

/** Whether she has the HP for the race, and what it costs her when she does not. */
export function hpVerdict(spread: HpSpread): HpVerdict {
  const share = spread.enough / Math.max(1, spread.races);
  let tone: HpVerdict['tone'] = 'bad';
  if (share >= 0.8) tone = 'good';
  else if (share >= 0.5) tone = 'warn';

  return {
    tone,
    title: 'Enough HP in ' + percentOf(spread.enough, spread.races) + ' of races',
    detail: spread.lengthsLost
      ? 'Loses ' + lengthsText(spread.lengthsLost.p50) + ' when short'
      : 'Never short'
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
