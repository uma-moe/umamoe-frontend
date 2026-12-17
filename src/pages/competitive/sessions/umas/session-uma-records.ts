import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
import {
  diagnosticHorse,
  lastSpurtResult,
  modeDuration,
  runnerHpResult
} from '@/lib/race/capture/race-diagnostics';
import type { SkillEffectAlternative } from '@/lib/game-data/skills/skill-effects';
import type { SkillData } from '@/lib/game-data/skills/skills';
import { raceRunnerKey } from '@/lib/race/multi-race-analysis';
import { hpReport } from '@/pages/competitive/race-analysis/diagnostics/report/hp-report';
import { rate, score } from '../../analysis-view';
import { umaBuildKey, type FocusedRace } from '../team/session-team-focus';

const SKILL_EVENT = 3;
const SPOT_STRUGGLE_EVENT = 4;
const DUEL_EVENT = 5;

/** Skill ID for Dodging Danger, which Hakuraku splits out for early spot-struggle avoidance. */
const DODGING_DANGER_ID = 201262;
const DODGING_DANGER_WINDOW_SECONDS = 5;

/** A spurt starting within this distance of the first check at full speed counts as a full spurt. */
const ON_TIME_SPURT = 3;

const RECOVERY_TEXT_PATTERN =
  /stamina recovery|recover(?:s|ed)? stamina|recover endurance|restore(?:s|d)? stamina|regain|decrease fatigue|reduce fatigue|harder to tire/i;

export type SpurtOutcome = 'full' | 'short' | 'none';

export interface HpSkillEvent {
  skillId: number;
  name: string;
  timing: 'pre-late' | 'late';
  kind: 'recovery' | 'drain';
  hpDelta?: number;
}

export interface UmaRun {
  raceIndex: number;
  fileName: string;
  runner: RaceRunner;
  finishOrder: number;
  finishTime?: number;
  mood?: number;
  finishHp?: number;
  finishHpPercent?: number;
  /** Metres remaining to the finish when HP hit zero, if the runner ran out of HP. */
  exhaustedBeforeFinish?: number;
  checkHp?: number;
  requiredHp?: number;
  spareHp?: number;
  spurt?: SpurtOutcome;
  spurtDelay?: number;
  spurtSpeedReduction?: number;
  downhill?: number;
  downhillPreLate?: number;
  duelSeconds?: number;
  paceUp?: number;
  paceDown?: number;
  rushed: boolean;
  rushedSeconds?: number;
  dueled: boolean;
  spotStruggle: boolean;
  spotStruggleSeconds?: number;
  dodgingDangerEarly: boolean;
  hpEvents: HpSkillEvent[];
}

export interface UmaRecord {
  key: string;
  charaKey: string;
  name: string;
  cardId?: number;
  style: number;
  grade?: number;
  score?: number;
  representative: RaceRunner;
  learnedDodgingDanger: boolean;
  runs: UmaRun[];
}

export interface ConditionSplit {
  with: { runs: number; wins: number };
  without: { runs: number; wins: number };
}

export interface RunCondition {
  id: string;
  label: string;
  measured: (run: UmaRun) => boolean;
  holds: (run: UmaRun) => boolean;
}

/** A scenario is told apart by the recovery skills that fired, or only by how many fired and when. */
export type RecoveryNaming = 'skills' | 'count';

export interface RecoveryScenarioOptions {
  includeDebuffs?: boolean;
  naming?: RecoveryNaming;
}

export interface RecoveryScenarioRow {
  key: string;
  label: string;
  recoveryLabel: string;
  /** The skill combinations a scenario named by count stands for, most common first, one per line. */
  detail?: string;
  drains: number;
  rushed: boolean;
  runs: number;
  share: number;
  wins: number;
  winRate: number;
  spurtMeasured: number;
  fullSpurts: number;
  fullSpurtRate?: number;
  hpMeasured: number;
  survived: number;
  survivalRate?: number;
  avgDelay?: number;
  medianDelay?: number;
  avgCheckHp?: number;
  avgRequiredHp?: number;
  avgSpareHp?: number;
  medianSpareHp?: number;
  avgFinalHp?: number;
  medianFinalHp?: number;
  spurtDelays: number[];
  spareHps: number[];
  finalHps: number[];
}

export interface SpotStruggleRow {
  id: string;
  label: string;
  runs: number;
  triggered: number;
  rate: number;
  winWith?: { wins: number; runs: number; rate: number };
  winWithout?: { wins: number; runs: number; rate: number };
}

export interface UmaRecordOptions {
  skillNames?: Map<number, string>;
  skillCatalog?: Map<number, SkillData>;
  skillEffects?: Map<number, SkillEffectAlternative[]>;
}

interface RaceMarks {
  rushed: Set<number>;
  duels: Set<number>;
  spotStruggles: Set<number>;
}

function runnersWithEvent(capture: ParsedRaceCapture, type: number): Set<number> {
  const runners = new Set<number>();

  for (const event of capture.events) {
    const runner = event.params[0];
    if (event.type === type && runner !== undefined) runners.add(runner);
  }

  return runners;
}

function raceMarks(capture: ParsedRaceCapture): RaceMarks {
  const rushed = new Set<number>();

  for (const frame of capture.frames) {
    frame.horses.forEach((horse, index) => {
      if (horse.temptationMode > 0) rushed.add(index);
    });
  }

  return {
    rushed,
    duels: runnersWithEvent(capture, DUEL_EVENT),
    spotStruggles: runnersWithEvent(capture, SPOT_STRUGGLE_EVENT)
  };
}

function finishSeconds(runner: RaceRunner): number | undefined {
  const raw = runner.result?.finishTimeRaw;
  const time = raw !== undefined && raw > 0 ? raw : runner.result?.finishTime;

  return time !== undefined && time > 0 ? time : undefined;
}

function spurtSummary(capture: ParsedRaceCapture, index: number) {
  const spurt = lastSpurtResult(capture, index);
  if (spurt.noSpurt) {
    return { outcome: 'none' as const, delay: undefined, reduction: spurt.reduction };
  }

  if (spurt.delay === undefined) {
    return { outcome: undefined, delay: undefined, reduction: spurt.reduction };
  }

  const onTime = spurt.delay < ON_TIME_SPURT && !spurt.speedPenalty;
  return {
    outcome: onTime ? ('full' as const) : ('short' as const),
    delay: spurt.delay,
    reduction: spurt.reduction
  };
}

function distanceAtTime(capture: ParsedRaceCapture, index: number, time: number): number {
  const frame = capture.frames.find((entry) => entry.time >= time) ?? capture.frames.at(-1);
  return frame?.horses[index]?.distance ?? 0;
}

function isSelfRecoverySkill(
  skillId: number,
  skillEffects?: Map<number, SkillEffectAlternative[]>,
  skillCatalog?: Map<number, SkillData>
): boolean {
  const alternatives = skillEffects?.get(skillId);
  if (alternatives !== undefined) {
    return alternatives.some((alt) =>
      alt.effects.some((effect) => effect.kind === 9 && effect.value > 0 && effect.target === 1)
    );
  }

  const skill = skillCatalog?.get(skillId);
  if (!skill) return false;

  const text = `${skill.name} ${skill.effect ?? ''} ${skill.description ?? ''}`;
  return RECOVERY_TEXT_PATTERN.test(text);
}

function runHpEvents(
  capture: ParsedRaceCapture,
  index: number,
  options: UmaRecordOptions
): HpSkillEvent[] {
  const report = hpReport(capture, index);
  const raceDistance =
    capture.raceDistance ??
    Math.max(0, ...(capture.frames.at(-1)?.horses.map((horse) => horse.distance) ?? [0]));
  const lateStart = (raceDistance * 2) / 3;
  const labelOf = (skillId: number) =>
    options.skillNames?.get(skillId) ??
    options.skillCatalog?.get(skillId)?.name ??
    `Skill ${skillId}`;

  if (diagnosticHorse(capture, index)?.hpSkillApplications !== undefined) {
    return report.effects
      .filter((event) => event.change !== 0)
      .map((event) => {
        const isPreLate =
          report.checkTime !== undefined
            ? event.time <= report.checkTime
            : distanceAtTime(capture, index, event.time) < lateStart;

        return {
          skillId: event.skillId,
          name: labelOf(event.skillId),
          timing: isPreLate ? 'pre-late' : 'late',
          kind: event.change > 0 ? 'recovery' : 'drain',
          hpDelta: event.change
        };
      });
  }

  const events: HpSkillEvent[] = [];
  for (const event of capture.events) {
    if (event.type !== SKILL_EVENT || event.params[0] !== index) continue;
    const skillId = event.params[1];
    if (skillId === undefined || skillId <= 0) continue;
    if (!isSelfRecoverySkill(skillId, options.skillEffects, options.skillCatalog)) continue;

    const distance = distanceAtTime(capture, index, event.frameTime);
    events.push({
      skillId,
      name: labelOf(skillId),
      timing: lateStart > 0 && distance >= lateStart ? 'late' : 'pre-late',
      kind: 'recovery'
    });
  }

  return events;
}

function buildUmaRun(
  capture: ParsedRaceCapture,
  raceIndex: number,
  runner: RaceRunner,
  marks: RaceMarks,
  options: UmaRecordOptions
): UmaRun {
  const horse = diagnosticHorse(capture, runner.index);
  const flags = capture.detailed?.annotations.flags;
  const hp = runnerHpResult(capture, runner.index);
  const report = hpReport(capture, runner.index);
  const spurt = spurtSummary(capture, runner.index);
  const mood = Number(runner.raw.motivation);

  const raceDistance =
    capture.raceDistance ??
    Math.max(0, ...(capture.frames.at(-1)?.horses.map((entry) => entry.distance) ?? [0]));
  const exhaustedFrame = capture.frames.find((frame) => (frame.horses[runner.index]?.hp ?? 1) <= 0);
  const exhaustedDistance = horse
    ? (horse.hpExhaustedDistance ?? undefined)
    : exhaustedFrame?.horses[runner.index]?.distance;
  const exhaustedBeforeFinish =
    exhaustedDistance !== undefined && raceDistance > 0
      ? Math.max(0, raceDistance - exhaustedDistance)
      : undefined;

  const downhill = modeDuration(horse, flags, ['downhill']);
  const downhillLate =
    horse && flags
      ? [2, 3, 4].reduce(
          (total, phase) => total + (modeDuration(horse, flags, ['downhill'], phase) ?? 0),
          0
        )
      : undefined;
  const downhillPreLate =
    downhill !== undefined && downhillLate !== undefined
      ? Math.max(0, downhill - downhillLate)
      : undefined;

  const duelSeconds = modeDuration(horse, flags, ['dueling']);
  const spotStruggleSeconds = modeDuration(horse, flags, ['spotStruggle']);
  const paceUp = modeDuration(horse, flags, [
    'positionKeepSpeedUp',
    'positionKeepOvertake',
    'positionKeepPaceUp',
    'positionKeepPaceUpEx'
  ]);
  const paceDown = modeDuration(horse, flags, ['positionKeepPaceDown']);
  const rushedSeconds =
    horse?.temptationSpans !== undefined
      ? horse.temptationSpans.reduce((total, span) => total + span.endTime - span.startTime, 0)
      : undefined;

  const dodgingDangerEarly = capture.events.some(
    (event) =>
      event.type === SKILL_EVENT &&
      event.params[0] === runner.index &&
      event.params[1] === DODGING_DANGER_ID &&
      event.frameTime <= DODGING_DANGER_WINDOW_SECONDS
  );

  return {
    raceIndex,
    fileName: capture.fileName,
    runner,
    finishOrder: runner.result?.finishOrder ?? capture.runners.length,
    finishTime: finishSeconds(runner),
    mood: mood >= 1 && mood <= 5 ? mood : undefined,
    finishHp: hp.finish,
    finishHpPercent: hp.percent,
    exhaustedBeforeFinish,
    checkHp: report.checkHp,
    requiredHp: report.requiredHp,
    spareHp: report.balance,
    spurt: spurt.outcome,
    spurtDelay: spurt.delay,
    spurtSpeedReduction: spurt.reduction,
    downhill,
    downhillPreLate,
    duelSeconds,
    paceUp,
    paceDown,
    rushed: marks.rushed.has(runner.index) || (rushedSeconds ?? 0) > 0,
    rushedSeconds,
    dueled: marks.duels.has(runner.index) || (duelSeconds ?? 0) > 0,
    spotStruggle: marks.spotStruggles.has(runner.index) || (spotStruggleSeconds ?? 0) > 0,
    spotStruggleSeconds,
    dodgingDangerEarly,
    hpEvents: runHpEvents(capture, runner.index, options)
  };
}

/** Builds one record per distinct Uma build among the focused team's runners. */
export function buildUmaRecords(races: FocusedRace[], options: UmaRecordOptions = {}): UmaRecord[] {
  const records = new Map<string, UmaRecord>();

  for (const { raceIndex, capture, focusedRunners } of races) {
    if (focusedRunners.length === 0) continue;

    const marks = raceMarks(capture);
    for (const runner of focusedRunners) {
      const key = umaBuildKey(runner);
      const rankScore = score(runner);
      const grade = Number(runner.raw.final_grade ?? runner.raw.finalGrade);
      const style = runner.result?.runningStyle ?? Number(runner.raw.runningStyle ?? 0);

      const record = records.get(key) ?? {
        key,
        charaKey: raceRunnerKey(runner),
        name: runner.name,
        cardId: runner.cardId,
        style,
        grade: Number.isFinite(grade) && grade > 0 ? grade : undefined,
        score: rankScore > 0 ? rankScore : undefined,
        representative: runner,
        learnedDodgingDanger: runner.skillIds.includes(DODGING_DANGER_ID),
        runs: []
      };

      record.runs.push(buildUmaRun(capture, raceIndex, runner, marks, options));
      records.set(key, record);
    }
  }

  return [...records.values()].sort(
    (left, right) =>
      right.runs.length - left.runs.length ||
      right.runs.filter((run) => run.finishOrder === 1).length -
        left.runs.filter((run) => run.finishOrder === 1).length ||
      left.style - right.style
  );
}

/** Whether a run survived HP consumption, allowing an optional final-metres tolerance. */
export function survivedRun(run: UmaRun, toleranceMeters = 0): boolean | undefined {
  const limit = Math.max(0, toleranceMeters);
  if (run.exhaustedBeforeFinish !== undefined) {
    return run.exhaustedBeforeFinish <= limit;
  }

  if (run.finishHp !== undefined) {
    return run.finishHp > 0;
  }

  return undefined;
}

export function runConditions(survivalTolerance = 0): RunCondition[] {
  const toleranceLabel =
    survivalTolerance > 0 ? `Survived (≤${Math.round(survivalTolerance)} m)` : 'Finished with HP';

  return [
    {
      id: 'spurt',
      label: 'Full last spurt',
      measured: (run) => run.spurt !== undefined,
      holds: (run) => run.spurt === 'full'
    },
    {
      id: 'survived',
      label: toleranceLabel,
      measured: (run) => survivedRun(run, survivalTolerance) !== undefined,
      holds: (run) => survivedRun(run, survivalTolerance) === true
    },
    { id: 'rushed', label: 'Rushed', measured: () => true, holds: (run) => run.rushed },
    { id: 'dueled', label: 'Dueled', measured: () => true, holds: (run) => run.dueled },
    {
      id: 'spot',
      label: 'Spot struggle',
      measured: () => true,
      holds: (run) => run.spotStruggle
    },
    {
      id: 'mood',
      label: 'Great mood',
      measured: (run) => run.mood !== undefined,
      holds: (run) => run.mood === 5
    }
  ];
}

export function splitBy(runs: UmaRun[], condition: RunCondition): ConditionSplit {
  const split: ConditionSplit = { with: { runs: 0, wins: 0 }, without: { runs: 0, wins: 0 } };

  for (const run of runs) {
    if (!condition.measured(run)) continue;

    const bucket = condition.holds(run) ? split.with : split.without;
    bucket.runs += 1;
    bucket.wins += Number(run.finishOrder === 1);
  }

  return split;
}

export function shareOf(runs: UmaRun[], condition: RunCondition) {
  const split = splitBy(runs, condition);
  const measured = split.with.runs + split.without.runs;
  if (measured === 0) return undefined;

  return { rate: rate(split.with.runs, measured), held: split.with.runs, measured };
}

export function largestSwing(runs: UmaRun[], minimumRuns: number, survivalTolerance = 0) {
  let largest: { condition: RunCondition; split: ConditionSplit; gap: number } | undefined;

  for (const condition of runConditions(survivalTolerance)) {
    if (condition.id === 'mood') continue;
    const split = splitBy(runs, condition);
    if (split.with.runs < minimumRuns || split.without.runs < minimumRuns) continue;

    const gap =
      rate(split.with.wins, split.with.runs) - rate(split.without.wins, split.without.runs);
    if (!largest || Math.abs(gap) > Math.abs(largest.gap)) largest = { condition, split, gap };
  }

  return largest;
}

function summarizeSkillNames(names: string[]): string {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);

  return [...counts.entries()]
    .sort((left, right) => left[0].localeCompare(right[0]))
    .map(([name, count]) => (count > 1 ? `${name} ×${count}` : name))
    .join(' + ');
}

interface ScenarioDescriptor {
  key: string;
  label: string;
  recoveryLabel: string;
  detail?: string;
  drains: number;
  rushed: boolean;
}

/** How many skill combinations a scenario named by count lists before the rest are summed up. */
const LISTED_COMBINATIONS = 4;

const NO_RECOVERIES = 'No recoveries';

function recoveryNames(run: UmaRun, timing: HpSkillEvent['timing']): string[] {
  return run.hpEvents
    .filter((event) => event.kind === 'recovery' && event.timing === timing)
    .map((event) => event.name);
}

function recoverySkillsLabel(preLate: string[], late: string[]): string {
  if (preLate.length === 0 && late.length === 0) return NO_RECOVERIES;

  const parts: string[] = [];
  if (preLate.length > 0) parts.push(`${summarizeSkillNames(preLate)} (pre-late)`);
  if (late.length > 0) parts.push(`${summarizeSkillNames(late)} (late)`);
  return parts.join(', ');
}

/** Recoveries after the spurt check come too late for it, so their count is called out. */
function recoveryCountLabel(preLate: number, late: number): string {
  const total = preLate + late;
  if (total === 0) return NO_RECOVERIES;

  const recoveries = `${total} ${total === 1 ? 'recovery' : 'recoveries'}`;
  return late === 0 ? recoveries : `${recoveries} (${late} late)`;
}

function scenarioDescriptor(run: UmaRun, options: RecoveryScenarioOptions): ScenarioDescriptor {
  const includeDebuffs = options.includeDebuffs ?? true;
  const preLate = recoveryNames(run, 'pre-late');
  const late = recoveryNames(run, 'late');

  const recoveryLabel =
    options.naming === 'count'
      ? recoveryCountLabel(preLate.length, late.length)
      : recoverySkillsLabel(preLate, late);
  const parts = [recoveryLabel];
  const drains = includeDebuffs ? run.hpEvents.filter((event) => event.kind === 'drain').length : 0;
  const rushed = includeDebuffs && run.rushed;

  if (drains > 0) parts.push(`${drains} ${drains === 1 ? 'drain' : 'drains'}`);
  if (rushed) parts.push('Rushed');

  const label = parts.join(', ');
  return { key: label, label, recoveryLabel, drains, rushed };
}

export function recoveryScenarioKey(run: UmaRun, options: RecoveryScenarioOptions = {}): string {
  return scenarioDescriptor(run, options).key;
}

/** The skill combinations behind a scenario named by count, as one line per combination. */
function combinationsDetail(runs: UmaRun[]): string {
  const counts = new Map<string, number>();
  for (const run of runs) {
    const combination = recoverySkillsLabel(
      recoveryNames(run, 'pre-late'),
      recoveryNames(run, 'late')
    );
    counts.set(combination, (counts.get(combination) ?? 0) + 1);
  }

  const mostCommonFirst = [...counts.entries()].sort((left, right) => right[1] - left[1]);
  const lines = mostCommonFirst
    .slice(0, LISTED_COMBINATIONS)
    .map(([combination, count]) => `${count} ${count === 1 ? 'race' : 'races'}: ${combination}`);

  const unlisted = mostCommonFirst.length - lines.length;
  if (unlisted > 0) {
    lines.push(`and ${unlisted} more ${unlisted === 1 ? 'combination' : 'combinations'}`);
  }

  return lines.join('\n');
}

export function summarizeScenarioRuns(
  descriptor: ScenarioDescriptor,
  groupRuns: UmaRun[],
  totalRuns: number,
  tolerance: number
): RecoveryScenarioRow {
  const wins = groupRuns.filter((run) => run.finishOrder === 1).length;
  const spurtMeasuredRuns = groupRuns.filter((run) => run.spurt !== undefined);
  const fullSpurts = spurtMeasuredRuns.filter((run) => run.spurt === 'full').length;
  const hpMeasuredRuns = groupRuns.filter((run) => survivedRun(run, tolerance) !== undefined);
  const survived = hpMeasuredRuns.filter((run) => survivedRun(run, tolerance) === true).length;

  const spurtDelays = groupRuns.flatMap((run) =>
    run.spurtDelay === undefined ? [] : [run.spurtDelay]
  );
  const spareHps = groupRuns.flatMap((run) => (run.spareHp === undefined ? [] : [run.spareHp]));
  const finalHps = groupRuns.flatMap((run) => (run.finishHp === undefined ? [] : [run.finishHp]));

  return {
    key: descriptor.key,
    label: descriptor.label,
    recoveryLabel: descriptor.recoveryLabel,
    detail: descriptor.detail,
    drains: descriptor.drains,
    rushed: descriptor.rushed,
    runs: groupRuns.length,
    share: rate(groupRuns.length, totalRuns),
    wins,
    winRate: rate(wins, groupRuns.length),
    spurtMeasured: spurtMeasuredRuns.length,
    fullSpurts,
    fullSpurtRate:
      spurtMeasuredRuns.length > 0 ? rate(fullSpurts, spurtMeasuredRuns.length) : undefined,
    hpMeasured: hpMeasuredRuns.length,
    survived,
    survivalRate: hpMeasuredRuns.length > 0 ? rate(survived, hpMeasuredRuns.length) : undefined,
    avgDelay: average(spurtDelays),
    medianDelay: median(spurtDelays),
    avgCheckHp: average(groupRuns.map((run) => run.checkHp)),
    avgRequiredHp: average(groupRuns.map((run) => run.requiredHp)),
    avgSpareHp: average(spareHps),
    medianSpareHp: median(spareHps),
    avgFinalHp: average(finalHps),
    medianFinalHp: median(finalHps),
    spurtDelays,
    spareHps,
    finalHps
  };
}

/**
 * Groups runs by which recoveries fired before vs. during late race, showing how each scenario
 * affects win rate, full spurt rate, HP survival, and late-race HP balance.
 */
export function recoveryScenarios(
  runs: UmaRun[],
  options: RecoveryScenarioOptions & { survivalTolerance?: number } = {}
): RecoveryScenarioRow[] {
  const tolerance = options.survivalTolerance ?? 0;
  const groups = new Map<string, { descriptor: ScenarioDescriptor; runs: UmaRun[] }>();

  for (const run of runs) {
    const descriptor = scenarioDescriptor(run, options);
    const group = groups.get(descriptor.key) ?? { descriptor, runs: [] };
    group.runs.push(run);
    groups.set(descriptor.key, group);
  }

  return [...groups.values()]
    .map((group) => {
      const standsForSkillMixes =
        options.naming === 'count' && group.descriptor.recoveryLabel !== NO_RECOVERIES;
      const descriptor = standsForSkillMixes
        ? { ...group.descriptor, detail: combinationsDetail(group.runs) }
        : group.descriptor;

      return summarizeScenarioRuns(descriptor, group.runs, runs.length, tolerance);
    })
    .sort((left, right) => right.runs - left.runs || right.winRate - left.winRate);
}

function spotRow(id: string, label: string, subset: UmaRun[]): SpotStruggleRow {
  const withRuns = subset.filter((run) => run.spotStruggle);
  const withoutRuns = subset.filter((run) => !run.spotStruggle);
  const withWins = withRuns.filter((run) => run.finishOrder === 1).length;
  const withoutWins = withoutRuns.filter((run) => run.finishOrder === 1).length;

  return {
    id,
    label,
    runs: subset.length,
    triggered: withRuns.length,
    rate: rate(withRuns.length, subset.length),
    winWith:
      withRuns.length > 0
        ? { wins: withWins, runs: withRuns.length, rate: rate(withWins, withRuns.length) }
        : undefined,
    winWithout:
      withoutRuns.length > 0
        ? {
            wins: withoutWins,
            runs: withoutRuns.length,
            rate: rate(withoutWins, withoutRuns.length)
          }
        : undefined
  };
}

/** Spot struggle rate and win-rate split, adding Dodging Danger <=5s rows when learned. */
export function spotStruggleAnalysis(
  runs: UmaRun[],
  learnedDodgingDanger: boolean
): SpotStruggleRow[] {
  if (!runs.some((run) => run.spotStruggle)) return [];

  const rows: SpotStruggleRow[] = [spotRow('overall', 'Overall', runs)];
  if (!learnedDodgingDanger) return rows;

  const early = runs.filter((run) => run.dodgingDangerEarly);
  const notEarly = runs.filter((run) => !run.dodgingDangerEarly);
  if (early.length > 0 && notEarly.length > 0) {
    rows.push(
      spotRow('dodging-yes', 'Dodging Danger ≤ 5s', early),
      spotRow('dodging-no', 'No early Dodging Danger', notEarly)
    );
  }

  return rows;
}

export function moodCounts(runs: UmaRun[]): { mood: number; count: number }[] {
  const counts = new Map<number, number>();
  for (const run of runs) {
    if (run.mood !== undefined) counts.set(run.mood, (counts.get(run.mood) ?? 0) + 1);
  }

  return [5, 4, 3, 2, 1]
    .filter((mood) => (counts.get(mood) ?? 0) > 0)
    .map((mood) => ({ mood, count: counts.get(mood)! }));
}

export function average(values: (number | undefined)[]): number | undefined {
  const known = values.filter((value): value is number => value !== undefined);
  if (known.length === 0) return undefined;

  return known.reduce((total, value) => total + value, 0) / known.length;
}

export function median(values: (number | undefined)[]): number | undefined {
  const known = values
    .filter((value): value is number => value !== undefined)
    .sort((a, b) => a - b);
  if (known.length === 0) return undefined;

  const middle = Math.floor(known.length / 2);
  return known.length % 2 === 1 ? known[middle]! : (known[middle - 1]! + known[middle]!) / 2;
}
