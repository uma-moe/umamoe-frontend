import { RECOVERY_PERCENT } from '../../../setup/hp/hp-plan';
import type { StaminaResult } from '../../../simulator-repository';
import {
  RACE_PHASES,
  effectiveStamina,
  hpPerStamina,
  neededStamina,
  staminaForMaxHp
} from '../stamina-report';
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
/** Deceleration after HP hits zero (m/s²), and metres per length (bashin). */
const EXHAUSTED_DECEL_MPS2 = 1.2;
const LENGTH_METRES = 2.5;

/** Full-spurt target speed, base late-race speed, and out-of-HP minimum speed in m/s. */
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
}): { baseSpeed: number; lateSpeed: number; fullSpurtSpeed: number; minSpeed: number } {
  const baseSpeed = 20 - (distance - 2000) / 1000;
  const mot = MOTIVATION_MOD[motivation] ?? 1;
  const effSpeed = effectiveStamina(Math.max(1, speed)) * mot;
  const effGuts = effectiveStamina(Math.max(1, guts)) * mot;
  const distMod = DISTANCE_SPEED_MOD[distanceAptitude] ?? 1;
  const speedBonus = Math.sqrt(500 * effSpeed) * distMod * 0.002;
  const lateSpeed = baseSpeed * (STYLE_LATE_SPEED[style] ?? 0.975) + speedBonus;
  const gutsBonus = Math.pow(450 * effGuts, 0.597) * 0.0001;
  const fullSpurtSpeed = (lateSpeed + 0.01 * baseSpeed) * 1.05 + speedBonus + gutsBonus;
  const minSpeed = 0.85 * baseSpeed + Math.sqrt(200 * effGuts) * 0.001;

  return { baseSpeed, lateSpeed, fullSpurtSpeed, minSpeed };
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

/**
 * Estimates time and lengths lost from running out of HP with `remainingDistanceM` left to the finish
 * (decelerating at 1.2 m/s² from spurt speed down to minimum speed). Running out 1 m before the line
 * loses <0.01 L; running out 150 m early loses multiple lengths.
 */
export function exhaustionLengthLoss({
  remainingDistanceM,
  spurtSpeedMps,
  minSpeedMps
}: {
  remainingDistanceM: number;
  spurtSpeedMps: number;
  minSpeedMps: number;
}): { secondsLost: number; lengthsLost: number } {
  if (!(remainingDistanceM > 0) || !(spurtSpeedMps > minSpeedMps) || !(minSpeedMps > 0)) {
    return { secondsLost: 0, lengthsLost: 0 };
  }

  const tDecelMax = (spurtSpeedMps - minSpeedMps) / EXHAUSTED_DECEL_MPS2;
  const dDecelMax = ((spurtSpeedMps + minSpeedMps) / 2) * tDecelMax;
  const tIdeal = remainingDistanceM / spurtSpeedMps;

  let tActual: number;
  if (remainingDistanceM <= dDecelMax) {
    const vFinish = Math.sqrt(
      Math.max(
        minSpeedMps * minSpeedMps,
        spurtSpeedMps * spurtSpeedMps - 2 * EXHAUSTED_DECEL_MPS2 * remainingDistanceM
      )
    );
    tActual = (spurtSpeedMps - vFinish) / EXHAUSTED_DECEL_MPS2;
  } else {
    tActual = tDecelMax + (remainingDistanceM - dDecelMax) / minSpeedMps;
  }

  const secondsLost = Math.max(0, tActual - tIdeal);
  const lengthsLost = (secondsLost * spurtSpeedMps) / LENGTH_METRES;
  return { secondsLost, lengthsLost };
}

/** The spurt decision's codes, as the simulator reports them. */
const FULL_SPURT = 1;
const REDUCED_SPURT = 2;

const TARGET_BREAKPOINTS = [0.5, 0.8, 0.9, 0.95, 1] as const;
const MILESTONE_LIMIT = 4;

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
  /** Scheduled HP changes as a share of maximum HP: by the first check, and all of them. */
  rateBefore: number;
  rate: number;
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
        rateBefore: 0,
        rate: 0,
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
    rateBefore: d.effect_rate_before_check[index] ?? 0,
    rate: d.effect_rate[index] ?? 0,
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
  /** Share of races where HP ran out before the finish (0–100). */
  rate: number;
  /** Distance left to the finish when HP ran out, among exhausted races. */
  remainingM: HpQuantiles;
  /** Estimated lengths lost from running out of HP, among exhausted races. */
  lengthsLost: HpQuantiles;
  /** Severity by median lengths lost: <0.25 L is minor, 0.25–1 L warning, >=1 L severe. */
  tone: 'good' | 'warn' | 'bad';
}

/** What the races of a calculation add up to. */
export interface HpSpread {
  races: number;
  /** Races by how she spurted: full speed from the decision, slower or later, or not at all. */
  full: number;
  reduced: number;
  none: number;
  /** Races in which her HP ran out. */
  out: number;
  rushed: number;
  /** Estimated full-spurt target speed in m/s when stats and distance are provided. */
  fullSpurtSpeed?: number;
  /** Estimated mean spurt speed across sampled races in m/s (equals `fullSpurtSpeed` at 100% full spurt). */
  spurtSpeed?: number;
  /** Impact of running out of HP in lengths lost, when at least one race ran out. */
  deathImpact?: HpDeathImpact;
  /**
   * Stamina, green skills included, at which each race's spurt check passes and she still reaches the finish with HP
   * left; the same formula as the race simulator's stamina table.
   */
  needed?: HpQuantiles;
  /** HP over (or under) a full spurt's need at the decision, and at the finish. */
  spare?: HpQuantiles;
  finish: HpQuantiles;
  time: number;
}

export function hpSpread(result: StaminaResult, runner: HpRunner, forced: boolean): HpSpread {
  const races = hpRaces(result);
  const stamina = effectiveStamina(runner.stamina);
  const perPoint = hpPerStamina(runner.style, runner.motivation);

  const out = races.filter((race) => race.exhaustedAt != null).length;
  const decided = (code: number) => races.filter((race) => race.decision === code).length;
  const full = forced ? races.length - out : decided(FULL_SPURT);
  const reduced = forced ? 0 : decided(REDUCED_SPURT);

  const courseDistance = runner.distance ?? result.distribution?.hp_band.distance_m.at(-1);
  const speeds =
    courseDistance && runner.speed != null && runner.guts != null
      ? fullSpurtSpeeds({
          distance: courseDistance,
          speed: runner.speed,
          guts: runner.guts,
          style: runner.style,
          motivation: runner.motivation,
          distanceAptitude: runner.distanceAptitude
        })
      : undefined;

  let deathImpact: HpDeathImpact | undefined;
  if (out > 0 && courseDistance) {
    const baseSpeed = 20 - (courseDistance - 2000) / 1000;
    const spurtSpeedMps = speeds?.fullSpurtSpeed ?? baseSpeed * 1.15;
    const minSpeedMps = speeds?.minSpeed ?? baseSpeed * 0.85;
    const remainingList = races
      .filter((race) => race.exhaustedAt != null)
      .map((race) => Math.max(0, courseDistance - race.exhaustedAt!));
    const lossList = remainingList.map(
      (remainingDistanceM) =>
        exhaustionLengthLoss({ remainingDistanceM, spurtSpeedMps, minSpeedMps }).lengthsLost
    );
    const remainingM = quantiles(remainingList);
    const lengthsLost = quantiles(lossList);
    if (remainingM && lengthsLost) {
      const tone: HpDeathImpact['tone'] =
        lengthsLost.p50 < 0.25 ? 'good' : lengthsLost.p50 < 1 ? 'warn' : 'bad';
      deathImpact = {
        rate: (out / Math.max(1, races.length)) * 100,
        remainingM,
        lengthsLost,
        tone
      };
    }
  }

  let spurtSpeed: number | undefined;
  if (speeds) {
    if (forced) {
      spurtSpeed = speeds.fullSpurtSpeed;
    } else {
      const checkedRaces = races.filter((race) => race.check != null && race.need != null);
      if (checkedRaces.length > 0) {
        const sum = checkedRaces.reduce(
          (acc, race) =>
            acc +
            estimatedSpurtSpeed({
              checkHp: race.check!,
              needHp: race.need!,
              baseSpeed: speeds.baseSpeed,
              lateSpeed: speeds.lateSpeed,
              fullSpurtSpeed: speeds.fullSpurtSpeed
            }),
          0
        );
        spurtSpeed = sum / checkedRaces.length;
      }
    }
  }

  return {
    races: races.length,
    full,
    reduced,
    none: races.length - full - reduced,
    out,
    rushed: races.filter((race) => race.rushed).length,
    ...(speeds ? { fullSpurtSpeed: speeds.fullSpurtSpeed } : {}),
    ...(spurtSpeed !== undefined ? { spurtSpeed } : {}),
    ...(deathImpact ? { deathImpact } : {}),
    needed: quantiles(
      races.map((race) =>
        race.check == null || race.need == null
          ? undefined
          : neededStamina(
              {
                check: race.check,
                need: race.need,
                finalHp: Math.max(0, race.finish),
                deficit: Math.max(0, -race.finish),
                before: race.rateBefore,
                total: race.rate
              },
              stamina,
              perPoint
            )
      )
    ),
    spare: quantiles(
      races.map((race) =>
        race.check == null || race.need == null ? undefined : race.check - race.need
      )
    ),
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

/**
 * Concise Uma-terminology verdict from how she actually spurted and survived across the sampled races.
 */
export function hpVerdict(spread: HpSpread, forced: boolean): HpVerdict {
  const fullPct = Math.round((spread.full / Math.max(1, spread.races)) * 100);
  const survivePct = Math.round(((spread.races - spread.out) / Math.max(1, spread.races)) * 100);

  if (forced) {
    if (spread.out === 0) {
      return {
        tone: 'good',
        title: 'Survival ' + survivePct + '%',
        detail: 'Full spurt forced, HP lasts every race'
      };
    }

    return {
      tone: spread.out > spread.races / 10 ? 'bad' : 'warn',
      title: 'Survival ' + survivePct + '%',
      detail: 'HP runs out in ' + spread.out + ' of ' + spread.races + ' races'
    };
  }

  const share = spread.full / Math.max(1, spread.races);
  const tone: HpVerdict['tone'] = share >= 0.95 ? 'good' : share >= 0.5 ? 'warn' : 'bad';

  return {
    tone,
    title: 'Full spurt ' + fullPct + '%',
    detail: 'Survival ' + survivePct + '%'
  };
}

/** Gold recovery skills in mid race that would make up `short` HP; `undefined` when she is not short. */
export function goldRecoveryNeeded(short: number, maxHp: number): number | undefined {
  if (!(short > 0) || !(maxHp > 0)) return undefined;
  return Math.ceil(short / ((RECOVERY_PERCENT.gold / 100) * maxHp));
}

export interface StaminaTargetMilestone {
  rate: number;
  extraHp: number;
  extraStamina?: number;
  golds?: number;
  recoveries?: string;
  /** Estimated mean spurt speed (m/s) reached once `extraHp` is added. */
  spurtSpeed?: number;
}

export interface StaminaCheckTargets {
  passRate: number;
  races: number;
  milestones: StaminaTargetMilestone[];
}

function milestoneRates(passRate: number): number[] {
  const rates = TARGET_BREAKPOINTS.filter((rate) => rate > passRate + 1e-9);
  return rates.length ? rates.slice(-MILESTONE_LIMIT) : [1];
}

function coveringValue(sorted: number[], rate: number): number {
  const index = Math.max(0, Math.ceil(sorted.length * rate - 1e-9) - 1);
  return sorted[index] ?? 0;
}

/**
 * Milestone ladder for a stamina calculation check ('spurt' or 'survival'): how much extra HP and raw stamina
 * are needed to raise the pass rate up to 100%.
 */
export function hpCheckMilestones(
  result: StaminaResult,
  runner: HpRunner,
  check: 'spurt' | 'survival'
): StaminaCheckTargets | undefined {
  const races = hpRaces(result);
  const perPoint = hpPerStamina(runner.style, runner.motivation);
  const shortfalls: number[] = [];
  const maxHpShortfalls: number[] = [];
  let passed = 0;

  const courseDistance = runner.distance ?? result.distribution?.hp_band.distance_m.at(-1);
  const speeds =
    check === 'spurt' && courseDistance && runner.speed != null && runner.guts != null
      ? fullSpurtSpeeds({
          distance: courseDistance,
          speed: runner.speed,
          guts: runner.guts,
          style: runner.style,
          motivation: runner.motivation,
          distanceAptitude: runner.distanceAptitude
        })
      : undefined;
  const checkedPairs: Array<{ check: number; need: number }> = [];

  for (const race of races) {
    if (check === 'spurt') {
      if (race.check == null || race.need == null) continue;
      checkedPairs.push({ check: race.check, need: race.need });
      const margin = race.check - race.need;
      if (margin >= 0) passed++;

      const short = Math.max(0, -margin);
      shortfalls.push(short);
      maxHpShortfalls.push(short / Math.max(0.1, 1 + race.rateBefore));
      continue;
    }

    const survived = race.exhaustedAt == null;
    if (survived) passed++;

    const short = survived ? 0 : Math.max(0, -race.finish);
    shortfalls.push(short);
    maxHpShortfalls.push(short / Math.max(0.1, 1 + race.rate));
  }

  if (!shortfalls.length) return undefined;

  shortfalls.sort((a, b) => a - b);
  maxHpShortfalls.sort((a, b) => a - b);

  const count = shortfalls.length;
  const passRate = passed / count;

  const milestones =
    passed === count
      ? []
      : milestoneRates(passRate).map((rate): StaminaTargetMilestone => {
          const extraHp = coveringValue(shortfalls, rate);
          const extraMaxHp = coveringValue(maxHpShortfalls, rate);
          const extraStamina = staminaForMaxHp({
            extraMaxHp,
            rawStamina: runner.stamina,
            hpPerPoint: perPoint
          });

          const spurtSpeed =
            speeds && checkedPairs.length > 0
              ? checkedPairs.reduce(
                  (sum, pair) =>
                    sum +
                    estimatedSpurtSpeed({
                      checkHp: pair.check + extraHp,
                      needHp: pair.need,
                      baseSpeed: speeds.baseSpeed,
                      lateSpeed: speeds.lateSpeed,
                      fullSpurtSpeed: speeds.fullSpurtSpeed
                    }),
                  0
                ) / checkedPairs.length
              : undefined;

          return {
            rate,
            extraHp,
            extraStamina,
            golds: goldRecoveryNeeded(extraHp, result.max_hp),
            recoveries: formatRecoveriesNeeded(extraHp, result.max_hp),
            ...(spurtSpeed !== undefined ? { spurtSpeed } : {})
          };
        });

  return { passRate, races: count, milestones };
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
