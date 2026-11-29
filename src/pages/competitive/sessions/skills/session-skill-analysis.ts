import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
import {
  diagnosticHorse,
  skillMiss,
  type DiagnosticRow
} from '@/lib/race/capture/race-diagnostics';
import { raceRunnerKey, type MultiRaceHorseEntry } from '@/lib/race/multi-race-analysis';
import type { SkillEffectAlternative } from '@/lib/game-data/skills/skill-effects';
import type { SkillData } from '@/lib/game-data/skills/skills';
import { rate } from '../../analysis-view';
import { runnerTeamId, umaBuildKey, type FocusedRace } from '../team/session-team-focus';

const SKILL_EVENT = 3;
const MOTIVATION_MODIFIER: Record<number, number> = {
  1: 0.96,
  2: 0.98,
  3: 1,
  4: 1.02,
  5: 1.04
};

export interface SkillDecisionCounts {
  measured: number;
  activated: number;
  witChecked: number;
  witFailed: number;
  conditionFailed: number;
  preconditionFailed: number;
  impossible: number;
}

export interface UmaSkillBreakdown {
  key: string;
  name: string;
  cardId?: number;
  style: number;
  learnedRuns: number;
  activatedRuns: number;
  activationRate: number;
  witNormalizedRate?: number;
}

export interface TeamSkillRow {
  skillId: number;
  name: string;
  learnedRuns: number;
  activatedRuns: number;
  totalActivations: number;
  doubleProcRuns: number;
  activationRate: number;
  /**
   * Activation rate divided by each run's Wit-check pass probability (using simulator thresholds
   * when available, or the game's Wit/mood formula otherwise). Separates trigger condition
   * reliability from Wit RNG.
   */
  witNormalizedRate?: number;
  winsActive: number;
  runsActive: number;
  winsInactive: number;
  runsInactive: number;
  meanDistance?: number;
  medianDistance?: number;
  activationDistances: number[];
  decisions: SkillDecisionCounts;
  byUma: UmaSkillBreakdown[];
}

export interface TeamSkillAnalysisOptions {
  skillNames: Map<number, string>;
  skillCatalog?: Map<number, SkillData>;
  skillEffects?: Map<number, SkillEffectAlternative[]>;
  /** `'all'` for every focused runner, or a specific `umaBuildKey` to isolate one Uma. */
  umaKey?: string;
}

/** Whether a skill bypasses the Wit check (character uniques and whole-race passive/green skills). */
export function isAlwaysPassSkill(
  skillId: number,
  skillCatalog?: Map<number, SkillData>,
  skillEffects?: Map<number, SkillEffectAlternative[]>
): boolean {
  if (skillId >= 100000 && skillId < 200000) return true;

  const skill = skillCatalog?.get(skillId);
  if (skill?.unique || skill?.rarity === 4) return true;

  const alternatives = skillEffects?.get(skillId);
  if (alternatives && alternatives.length > 0 && alternatives.every((alt) => alt.seconds < 0)) {
    return true;
  }

  return false;
}

/**
 * Expected probability (0–1) of passing the Wit check for one runner carrying one skill.
 * Prefers the simulator's exact `skillActivationDecisions` threshold when resimulated.
 */
export function expectedWitPassChance(options: {
  runner: RaceRunner;
  skillId: number;
  decision?: DiagnosticRow;
  skillCatalog?: Map<number, SkillData>;
  skillEffects?: Map<number, SkillEffectAlternative[]>;
}): number | undefined {
  const { runner, skillId, decision, skillCatalog, skillEffects } = options;

  if (decision) {
    if (decision.required === false) return 1;
    if (decision.required === true && typeof decision.threshold === 'number') {
      return Math.max(0.01, Math.min(1, decision.threshold / 100));
    }
  }

  if (isAlwaysPassSkill(skillId, skillCatalog, skillEffects)) return 1;

  const rawWit = runner.stats.wit;
  if (rawWit === undefined || !Number.isFinite(rawWit) || rawWit <= 0) return undefined;

  const compressedWit = rawWit > 1200 ? 1200 + (rawWit - 1200) / 2 : rawWit;
  const mood = Number(runner.raw.motivation);
  const moodMultiplier = MOTIVATION_MODIFIER[mood] ?? 1;
  const effectiveWit = compressedWit * moodMultiplier;

  return Math.max(0.2, 1 - 90 / effectiveWit);
}

function activationDistancesFor(
  capture: ParsedRaceCapture,
  runnerIndex: number,
  skillId: number
): number[] {
  const distances: number[] = [];

  for (const event of capture.events) {
    if (
      event.type !== SKILL_EVENT ||
      event.params[0] !== runnerIndex ||
      event.params[1] !== skillId
    ) {
      continue;
    }

    const frame =
      capture.frames.find((entry) => entry.time >= event.frameTime) ?? capture.frames.at(-1);
    const distance = frame?.horses[runnerIndex]?.distance;
    if (distance !== undefined) distances.push(distance);
  }

  return distances;
}

function meanValue(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function medianValue(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

interface SkillAccumulator {
  skillId: number;
  learnedRuns: number;
  activatedRuns: number;
  totalActivations: number;
  doubleProcRuns: number;
  normalizedSum: number;
  chanceMeasuredRuns: number;
  winsActive: number;
  runsActive: number;
  winsInactive: number;
  runsInactive: number;
  activationDistances: number[];
  decisions: SkillDecisionCounts;
  umas: Map<
    string,
    {
      key: string;
      name: string;
      cardId?: number;
      style: number;
      learnedRuns: number;
      activatedRuns: number;
      normalizedSum: number;
      chanceMeasuredRuns: number;
    }
  >;
}

/** Aggregates skill activations, Wit-normalized trigger reliability, and timing for the focused team. */
export function analyzeTeamSkills(
  races: FocusedRace[],
  options: TeamSkillAnalysisOptions
): TeamSkillRow[] {
  const umaFilter = options.umaKey && options.umaKey !== 'all' ? options.umaKey : undefined;
  const bySkill = new Map<number, SkillAccumulator>();

  for (const { capture, focusedRunners } of races) {
    for (const runner of focusedRunners) {
      const buildKey = umaBuildKey(runner);
      if (umaFilter && buildKey !== umaFilter) continue;

      const horse = diagnosticHorse(capture, runner.index);
      const won = runner.result?.finishOrder === 1;
      const style = runner.result?.runningStyle ?? Number(runner.raw.runningStyle ?? 0);

      for (const skillId of new Set(runner.skillIds)) {
        const distances = activationDistancesFor(capture, runner.index, skillId);
        const decision = horse?.skillActivationDecisions?.find((row) => row.skillId === skillId);
        const activated = distances.length > 0 || decision?.activated === true;
        const chance = expectedWitPassChance({
          runner,
          skillId,
          decision,
          skillCatalog: options.skillCatalog,
          skillEffects: options.skillEffects
        });

        const acc: SkillAccumulator = bySkill.get(skillId) ?? {
          skillId,
          learnedRuns: 0,
          activatedRuns: 0,
          totalActivations: 0,
          doubleProcRuns: 0,
          normalizedSum: 0,
          chanceMeasuredRuns: 0,
          winsActive: 0,
          runsActive: 0,
          winsInactive: 0,
          runsInactive: 0,
          activationDistances: [],
          decisions: {
            measured: 0,
            activated: 0,
            witChecked: 0,
            witFailed: 0,
            conditionFailed: 0,
            preconditionFailed: 0,
            impossible: 0
          },
          umas: new Map()
        };

        acc.learnedRuns += 1;
        if (activated) {
          acc.activatedRuns += 1;
          acc.totalActivations += Math.max(1, distances.length);
          if (distances.length >= 2) acc.doubleProcRuns += 1;
          acc.runsActive += 1;
          acc.winsActive += Number(won);
          acc.activationDistances.push(...distances);
        } else {
          acc.runsInactive += 1;
          acc.winsInactive += Number(won);
        }

        if (chance !== undefined) {
          acc.chanceMeasuredRuns += 1;
          if (activated) acc.normalizedSum += 1 / chance;
        }

        if (decision) {
          acc.decisions.measured += 1;
          if (decision.required === true) acc.decisions.witChecked += 1;
          if (activated) {
            acc.decisions.activated += 1;
          } else {
            const miss = skillMiss(decision);
            if (miss?.kind === 'impossible') acc.decisions.impossible += 1;
            else if (decision.required && decision.passed === false) acc.decisions.witFailed += 1;
            else if (miss?.kind === 'preconditionNeverMet') acc.decisions.preconditionFailed += 1;
            else acc.decisions.conditionFailed += 1;
          }
        }

        const umaEntry = acc.umas.get(buildKey) ?? {
          key: buildKey,
          name: runner.name,
          cardId: runner.cardId,
          style,
          learnedRuns: 0,
          activatedRuns: 0,
          normalizedSum: 0,
          chanceMeasuredRuns: 0
        };
        umaEntry.learnedRuns += 1;
        if (activated) umaEntry.activatedRuns += 1;
        if (chance !== undefined) {
          umaEntry.chanceMeasuredRuns += 1;
          if (activated) umaEntry.normalizedSum += 1 / chance;
        }

        acc.umas.set(buildKey, umaEntry);
        bySkill.set(skillId, acc);
      }
    }
  }

  return [...bySkill.values()]
    .map((acc): TeamSkillRow => ({
      skillId: acc.skillId,
      name:
        options.skillNames.get(acc.skillId) ??
        options.skillCatalog?.get(acc.skillId)?.name ??
        `Skill ${acc.skillId}`,
      learnedRuns: acc.learnedRuns,
      activatedRuns: acc.activatedRuns,
      totalActivations: acc.totalActivations,
      doubleProcRuns: acc.doubleProcRuns,
      activationRate: rate(acc.activatedRuns, acc.learnedRuns),
      witNormalizedRate:
        acc.chanceMeasuredRuns > 0 ? (acc.normalizedSum / acc.chanceMeasuredRuns) * 100 : undefined,
      winsActive: acc.winsActive,
      runsActive: acc.runsActive,
      winsInactive: acc.winsInactive,
      runsInactive: acc.runsInactive,
      meanDistance: meanValue(acc.activationDistances),
      medianDistance: medianValue(acc.activationDistances),
      activationDistances: acc.activationDistances,
      decisions: acc.decisions,
      byUma: [...acc.umas.values()]
        .map((uma) => ({
          key: uma.key,
          name: uma.name,
          cardId: uma.cardId,
          style: uma.style,
          learnedRuns: uma.learnedRuns,
          activatedRuns: uma.activatedRuns,
          activationRate: rate(uma.activatedRuns, uma.learnedRuns),
          witNormalizedRate:
            uma.chanceMeasuredRuns > 0
              ? (uma.normalizedSum / uma.chanceMeasuredRuns) * 100
              : undefined
        }))
        .sort((left, right) => right.learnedRuns - left.learnedRuns)
    }))
    .sort(
      (left, right) =>
        right.learnedRuns - left.learnedRuns ||
        right.activationRate - left.activationRate ||
        left.name.localeCompare(right.name)
    );
}

/** Projects focused runs into `MultiRaceHorseEntry` rows for the course activation lane view. */
export function focusedSkillEntries(races: FocusedRace[], umaKey?: string): MultiRaceHorseEntry[] {
  const umaFilter = umaKey && umaKey !== 'all' ? umaKey : undefined;
  const entries: MultiRaceHorseEntry[] = [];

  for (const { raceIndex, capture, focusedRunners } of races) {
    const raceDistance =
      capture.raceDistance ??
      Math.max(0, ...(capture.frames.at(-1)?.horses.map((horse) => horse.distance) ?? [0]));
    const raceId = `${capture.courseId ?? 'course'}:${capture.randomSeed ?? capture.fileName}:${raceIndex}`;

    for (const runner of focusedRunners) {
      if (umaFilter && umaBuildKey(runner) !== umaFilter) continue;

      const skillActivations = capture.events
        .filter((event) => event.type === SKILL_EVENT && event.params[0] === runner.index)
        .map((event) => ({
          id: event.params[1] ?? 0,
          distance:
            capture.frames.find((frame) => frame.time >= event.frameTime)?.horses[runner.index]
              ?.distance ??
            capture.frames.at(-1)?.horses[runner.index]?.distance ??
            0
        }))
        .filter((event) => event.id > 0);

      entries.push({
        raceId,
        runnerIndex: runner.index,
        charaKey: raceRunnerKey(runner),
        name: runner.name,
        cardId: runner.cardId,
        strategy: runner.result?.runningStyle ?? 0,
        finishOrder: runner.result?.finishOrder ?? capture.runners.length,
        trainerName: runner.trainerName ?? '',
        learnedSkillIds: runner.skillIds,
        skillActivations,
        isPlayer: runner.isPlayer,
        teamId: runnerTeamId(runner) ?? 0,
        lastSpurtStartDistance: runner.result?.lastSpurtStartDistance ?? 0,
        raceDistance
      });
    }
  }

  return entries;
}
