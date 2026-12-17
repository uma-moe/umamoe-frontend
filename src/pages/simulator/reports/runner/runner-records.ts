import type { HpBand, HpDecisionMark } from '@/components/charts/hp/hp-chart-types';
import type { RaceCourse } from '@/lib/game-data/racing/courses';
import type { SkillEffectAlternative } from '@/lib/game-data/skills/skill-effects';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type { RaceRunner } from '@/lib/race/capture/race-capture-parser';
import {
  expectedWitPassChance,
  type SkillDecisionCounts,
  type TeamSkillRow
} from '@/pages/competitive/sessions/skills/session-skill-analysis';
import type { SessionHpChartData } from '@/pages/competitive/sessions/umas/session-uma-hp-band';
import type {
  HpSkillEvent,
  SpurtOutcome,
  UmaRecord,
  UmaRun
} from '@/pages/competitive/sessions/umas/session-uma-records';
import {
  RACE_PHASES,
  hpByDistance,
  staminaRaces,
  type SpurtKind
} from '../outcomes/stamina-report';
import { staminaInput } from '../outcomes/stamina/stamina-view';
import { runnerStyleId } from '../runner-profile';
import type { ReportDiagnostic, SkillLottery } from '../simulation-report';
import type { MonteCarloInput } from '../../requests/race-sim-request';
import type { MonteCarloResult } from '../../simulator-repository';
import { simulatorSampleSummary } from '../../simulator-results';
import { simulatorUmaSummary, type SimulatorUma } from '../../simulator-uma';

/**
 * One runner of the simulator's batch read as the multi-race analysis reads an Uma of a session: a record with one
 * run per sampled race. The session's Uma cards take these records, so both pages draw the same figures the same way.
 */
export interface RunnerSheet {
  record: UmaRecord;
  /** Her maximum HP in every race, which the HP chart scales its band with. */
  maxHp: (number | undefined)[];
}

export interface RunnerRecordOptions {
  result: MonteCarloResult;
  input?: MonteCarloInput;
  umas: SimulatorUma[];
  course?: RaceCourse;
  distance: number;
  skillName: (skillId: number) => string;
}

const SPURT_OUTCOMES: Record<SpurtKind, SpurtOutcome> = {
  full: 'full',
  late: 'short',
  none: 'none'
};

const LATE_RACE_START = RACE_PHASES[2].start;

/** The chart marks where HP runs out only when her typical race does. */
const TYPICALLY_EXHAUSTED_SHARE = 0.5;

const finite = (value: number | null | undefined): value is number =>
  value != null && Number.isFinite(value);

const typical = (values: (number | undefined)[]) =>
  simulatorSampleSummary(values.filter((value) => value !== undefined))?.median;

export const runnerKey = (source: number) => String(source);

/** The runner as the race-analysis components know one, with her source slot as her index. */
export function simulatorRunner(
  uma: SimulatorUma,
  source: number,
  course?: RaceCourse
): RaceRunner {
  const summary = simulatorUmaSummary(uma, source, course);

  return {
    ...summary,
    sourceIndex: source,
    isPlayer: true,
    raw: { ...summary.raw, motivation: Number(uma.trainee.motivation) }
  };
}

function hpEvents(
  diagnostic: ReportDiagnostic | undefined,
  lateRaceStartSeconds: number | undefined,
  skillName: (skillId: number) => string
): HpSkillEvent[] {
  return (diagnostic?.hp_applications ?? [])
    .filter((application) => application.appliedHpDelta !== 0)
    .map((application) => ({
      skillId: application.skillId,
      name: skillName(application.skillId),
      timing:
        lateRaceStartSeconds !== undefined && application.time >= lateRaceStartSeconds
          ? 'late'
          : 'pre-late',
      kind: application.appliedHpDelta > 0 ? 'recovery' : 'drain',
      hpDelta: application.appliedHpDelta
    }));
}

export function runnerSheet(options: RunnerRecordOptions, source: number): RunnerSheet {
  const { result, input, umas, course, distance, skillName } = options;
  const uma = umas[source]!;
  const runner = simulatorRunner(uma, source, course);
  const races = staminaRaces(result, source, staminaInput(input, umas, source), distance);
  const diagnostics = result.report?.runners.find(
    (row) => row.source_input_index === source
  )?.diagnostics;
  const enteredMood = Number(uma.trainee.motivation);

  const runs = races.map((race): UmaRun => {
    const diagnostic = diagnostics?.[race.run];
    const finishTime = result.finish_times[race.run]?.[source];
    const hasSpareHp = finite(race.check) && finite(race.need);

    return {
      raceIndex: race.run,
      fileName: 'Race ' + (race.run + 1),
      runner,
      finishOrder: (result.finish_order[race.run]?.indexOf(source) ?? -1) + 1,
      finishTime: finite(finishTime) ? finishTime : undefined,
      mood: result.moods?.[race.run]?.[source] ?? (finite(enteredMood) ? enteredMood : undefined),
      finishHp: race.finalHp,
      finishHpPercent:
        finite(race.finalHp) && finite(race.maxHp) && race.maxHp > 0
          ? (race.finalHp / race.maxHp) * 100
          : undefined,
      exhaustedBeforeFinish:
        race.exhaustedAt === undefined ? undefined : Math.max(0, distance - race.exhaustedAt),
      checkHp: race.check,
      requiredHp: race.need,
      spareHp: hasSpareHp ? race.check! - race.need! : undefined,
      spurt: race.spurt ? SPURT_OUTCOMES[race.spurt] : undefined,
      // A full spurt starts at the check, so it has no delay to measure.
      spurtDelay: race.delay ?? (race.spurt === 'full' ? 0 : undefined),
      spurtSpeedReduction: race.speedLoss,
      downhill: diagnostic?.downhill_seconds,
      duelSeconds: diagnostic && diagnostic.duel_seconds > 0 ? diagnostic.duel_seconds : undefined,
      rushed: (diagnostic?.rushed_seconds ?? 0) > 0,
      rushedSeconds: diagnostic?.rushed_seconds,
      dueled: (diagnostic?.duel_seconds ?? 0) > 0,
      spotStruggle: (diagnostic?.spot_struggle_seconds ?? 0) > 0,
      spotStruggleSeconds: diagnostic?.spot_struggle_seconds,
      dodgingDangerEarly: false,
      hpEvents: hpEvents(
        diagnostic,
        result.spurt_calculation_times?.[race.run]?.[source]?.[0],
        skillName
      )
    };
  });

  const record: UmaRecord = {
    key: runnerKey(source),
    charaKey: String(uma.cardId ?? source),
    name: uma.name,
    cardId: uma.cardId,
    style: runnerStyleId(uma),
    representative: runner,
    learnedDodgingDanger: false,
    runs
  };

  return { record, maxHp: races.map((race) => race.maxHp) };
}

/** HP over the course across the given runs of one runner: her median race, the middle 80% and the spurt check. */
export function runnerHpChart(options: {
  result: MonteCarloResult;
  source: number;
  runs: UmaRun[];
  maxHp: (number | undefined)[];
  distance: number;
}): SessionHpChartData | undefined {
  const { result, source, runs, maxHp, distance } = options;
  if (runs.length === 0) return undefined;

  const races = runs.map((run) => run.raceIndex);
  const curve = hpByDistance(result, source, distance, undefined, races);
  const maxHps = races.map((race) => maxHp[race]).filter(finite);
  if (!curve || maxHps.length === 0) return undefined;

  const meanMaxHp = maxHps.reduce((sum, value) => sum + value, 0) / maxHps.length;
  const inHp = (index: 1 | 2 | 3) => curve.bands.map((band) => (band[index] / 100) * meanMaxHp);
  const band: HpBand = { distance_m: curve.x, p10: inHp(1), p50: inHp(2), p90: inHp(3) };

  const check = typical(runs.map((run) => run.checkHp));
  const need = typical(runs.map((run) => run.requiredHp));
  const decision: HpDecisionMark | undefined =
    check === undefined || need === undefined
      ? undefined
      : { at: distance * LATE_RACE_START, check, need };

  const exhausted = runs.flatMap((run) =>
    run.exhaustedBeforeFinish === undefined ? [] : [run.exhaustedBeforeFinish]
  );
  const typicallyExhausted = exhausted.length >= runs.length * TYPICALLY_EXHAUSTED_SHARE;
  const metresLeft = typicallyExhausted ? typical(exhausted) : undefined;

  return {
    distance,
    band,
    maxHp: meanMaxHp,
    decision,
    exhaustedAt: metresLeft === undefined ? undefined : distance - metresLeft,
    events: []
  };
}

const UNMEASURED_DECISIONS: SkillDecisionCounts = {
  measured: 0,
  activated: 0,
  witChecked: 0,
  witFailed: 0,
  conditionFailed: 0,
  preconditionFailed: 0,
  impossible: 0
};

/**
 * Why a learned skill stayed silent in the races it did not activate in. The batch only tells a lost Wit roll from
 * everything else, so every other silent race counts as a condition that was never met.
 */
function skillDecisions(options: {
  /** Undefined for a skill that never rolls, such as a unique. */
  lottery: SkillLottery | undefined;
  runs: number;
  activatedRuns: number;
}): SkillDecisionCounts {
  const { lottery, runs, activatedRuns } = options;
  const [, rolled, lost] = lottery ?? [0, 0, 0];
  const silentRuns = runs - activatedRuns;

  // Another skill can set off one that lost its roll, so a lost roll explains a race only where it stayed silent.
  const witFailed = Math.min(lost, silentRuns);

  return {
    ...UNMEASURED_DECISIONS,
    measured: runs,
    activated: activatedRuns,
    witChecked: rolled,
    witFailed,
    conditionFailed: silentRuns - witFailed
  };
}

/** How often each of one runner's learned skills activated over the batch, as the session's skill card reads it. */
export function runnerSkillRows(options: {
  result: MonteCarloResult;
  source: number;
  runner: RaceRunner;
  skillName: (skillId: number) => string;
  skillCatalog?: Map<number, SkillData>;
  skillEffects?: Map<number, SkillEffectAlternative[]>;
}): TeamSkillRow[] {
  const { result, source, runner, skillName, skillCatalog, skillEffects } = options;
  const learned = [...new Set(runner.skillIds)];

  const lotteries = result.report?.runners.find(
    (entry) => entry.source_input_index === source
  )?.skill_lotteries;
  const lotteryBySkill =
    lotteries && new Map(lotteries.map((lottery) => [lottery[0], lottery] as const));

  // Activation distances of each learned skill in each race.
  const activations = new Map(
    learned.map((skillId) => [skillId, result.finish_order.map((): number[] => [])])
  );
  result.skill_procs?.forEach((trace, race) => {
    for (const proc of trace.activations) {
      const countsAsActivation = proc[0] === source && (proc[7] & 1) === 1;
      if (countsAsActivation) activations.get(proc[1])?.[race]?.push(proc[5]);
    }
  });

  return learned
    .map((skillId): TeamSkillRow => {
      const byRace = activations.get(skillId) ?? [];
      const distances = byRace.flat();
      const activeRaces = byRace.flatMap((list, race) => (list.length > 0 ? [race] : []));
      const wonRace = (race: number) => result.finish_order[race]?.[0] === source;
      const winsActive = activeRaces.filter(wonRace).length;
      const wins = result.finish_order.filter((order) => order[0] === source).length;
      const passChance = expectedWitPassChance({ runner, skillId, skillCatalog, skillEffects });
      const summary = simulatorSampleSummary(distances);

      return {
        skillId,
        name: skillName(skillId),
        learnedRuns: result.runs,
        activatedRuns: activeRaces.length,
        totalActivations: distances.length,
        doubleProcRuns: byRace.filter((list) => list.length >= 2).length,
        activationRate: result.runs ? (activeRaces.length / result.runs) * 100 : 0,
        witNormalizedRate:
          passChance === undefined || result.runs === 0
            ? undefined
            : (activeRaces.length / passChance / result.runs) * 100,
        winsActive,
        runsActive: activeRaces.length,
        winsInactive: wins - winsActive,
        runsInactive: result.runs - activeRaces.length,
        meanDistance: summary?.mean,
        medianDistance: summary?.median,
        activationDistances: distances,
        decisions: lotteryBySkill
          ? skillDecisions({
              lottery: lotteryBySkill.get(skillId),
              runs: result.runs,
              activatedRuns: activeRaces.length
            })
          : { ...UNMEASURED_DECISIONS },
        byUma: []
      };
    })
    .sort(
      (left, right) => right.activationRate - left.activationRate || left.skillId - right.skillId
    );
}
