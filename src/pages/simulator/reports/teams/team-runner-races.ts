import type { HpBand, HpDecisionMark } from '@/components/charts/hp/hp-chart-types';
import type { RaceCourse } from '@/lib/game-data/racing/courses';
import type { SkillEffectAlternative } from '@/lib/game-data/skills/skill-effects';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type { RaceRunner } from '@/lib/race/capture/race-capture-parser';
import {
  expectedWitPassChance,
  type TeamSkillRow
} from '@/pages/competitive/sessions/skills/session-skill-analysis';
import type { SessionHpChartData } from '@/pages/competitive/sessions/umas/session-uma-hp-band';
import type {
  HpSkillEvent,
  SpurtOutcome,
  UmaRecord,
  UmaRun
} from '@/pages/competitive/sessions/umas/session-uma-records';
import { simulatorUmaSummary, type SimulatorUma } from '../../simulator-uma';
import type { ComparedHpEvent, ComparedMember, ComparedRaces } from '../../simulator-repository';

/** The simulator writes HP on its curves as a share of her maximum times this. */
const HP_CURVE_SCALE = 250;

/** The late race starts two thirds of the way in, where the spurt check sits. */
const LATE_RACE_START = 2 / 3;

/** The chart marks where HP runs out only when her typical room does. */
const TYPICALLY_EXHAUSTED_SHARE = 0.5;

/** One compared runner read as the multi-race analysis reads an Uma of a session: a record with a run a room. */
export interface TeamRunnerSheet {
  record: UmaRecord;
  /** HP over the course in every room, `points` a room as a share of her maximum HP. */
  curves: Uint8Array;
  points: number;
}

export interface TeamRunnerOptions {
  key: string;
  uma: SimulatorUma;
  races: ComparedRaces;
  /** Her place in her team, which the race-analysis components know as her source slot. */
  slot: number;
  course: RaceCourse;
  curvePoints: number;
  skillName: (skillId: number) => string;
}

const present = (value: number | null | undefined): value is number =>
  value !== null && value !== undefined && Number.isFinite(value);

function median(values: number[]): number | undefined {
  if (values.length === 0) return undefined;

  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

function quantile(sorted: Float64Array, share: number): number {
  const position = (sorted.length - 1) * share;
  const low = Math.floor(position);
  const high = Math.ceil(position);

  return sorted[low]! + (sorted[high]! - sorted[low]!) * (position - low);
}

/** The engine's spurt codes as the session reads a spurt: full only when her first check already allowed it. */
export function spurtOutcome(decision: number, firstCheck: number | null): SpurtOutcome {
  const fullAtFirstCheck = decision === 1 && (firstCheck ?? 1) === 1;
  if (fullAtFirstCheck) return 'full';
  if (decision === 1 || decision === 2) return 'short';

  return 'none';
}

export function decodeHpCurves(encoded: string): Uint8Array {
  const text = atob(encoded);
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index++) bytes[index] = text.charCodeAt(index);

  return bytes;
}

function hpEvents(events: ComparedHpEvent[], skillName: (skillId: number) => string) {
  return events.map((event): HpSkillEvent => ({
    skillId: event.skill_id,
    name: skillName(event.skill_id),
    timing: event.late ? 'late' : 'pre-late',
    kind: event.hp > 0 ? 'recovery' : 'drain',
    hpDelta: event.hp
  }));
}

function teamRunner(uma: SimulatorUma, slot: number, course: RaceCourse): RaceRunner {
  const summary = simulatorUmaSummary(uma, slot, course);

  return {
    ...summary,
    sourceIndex: slot,
    isPlayer: true,
    raw: { ...summary.raw, motivation: Number(uma.trainee.motivation) }
  };
}

/** Metres her spurt started after the check; a full spurt starts at the check, so it has none. */
function spurtDelay(
  spurt: SpurtOutcome,
  spurtStart: number | null | undefined,
  checkDistance: number | null | undefined
): number | undefined {
  if (spurt === 'full') return 0;
  if (!present(spurtStart) || !present(checkDistance)) return undefined;

  return Math.max(0, spurtStart - checkDistance);
}

function teamRun(options: {
  races: ComparedRaces;
  room: number;
  runner: RaceRunner;
  distance: number;
  skillName: (skillId: number) => string;
}): UmaRun {
  const { races, room, runner, distance, skillName } = options;
  const maxHp = races.max_hp[room]!;
  const finalHp = races.final_hp[room]!;
  const exhaustedAt = races.exhausted_at[room];
  const checkHp = races.check_hp[room];
  const needHp = races.need_hp[room];
  const checkDistance = races.check_distance[room];
  const spurtStart = races.spurt_start[room];
  const spurt = spurtOutcome(races.spurt[room]!, races.check_result[room] ?? null);
  const rushedSeconds = races.rushed_seconds[room]!;

  return {
    raceIndex: room,
    fileName: 'Room ' + (room + 1),
    runner,
    finishOrder: races.place[room]!,
    finishTime: races.finish_time[room],
    finishHp: finalHp,
    finishHpPercent: maxHp > 0 ? (finalHp / maxHp) * 100 : undefined,
    exhaustedBeforeFinish: present(exhaustedAt) ? Math.max(0, distance - exhaustedAt) : undefined,
    checkHp: checkHp ?? undefined,
    requiredHp: needHp ?? undefined,
    spareHp: present(checkHp) && present(needHp) ? checkHp - needHp : undefined,
    spurt,
    spurtDelay: spurtDelay(spurt, spurtStart, checkDistance),
    rushed: rushedSeconds > 0,
    rushedSeconds: rushedSeconds > 0 ? rushedSeconds : undefined,
    dueled: false,
    spotStruggle: false,
    dodgingDangerEarly: false,
    hpEvents: hpEvents(races.hp_events[room] ?? [], skillName)
  };
}

export function teamRunnerSheet(options: TeamRunnerOptions): TeamRunnerSheet {
  const { key, uma, races, slot, course, curvePoints, skillName } = options;
  const runner = teamRunner(uma, slot, course);
  const runs = races.place.map((_, room) =>
    teamRun({ races, room, runner, distance: course.distance, skillName })
  );
  const record: UmaRecord = {
    key,
    charaKey: String(uma.cardId ?? key),
    name: uma.name,
    cardId: uma.cardId,
    style: Number(runner.raw.runningStyle),
    representative: runner,
    learnedDodgingDanger: false,
    runs
  };

  return { record, curves: decodeHpCurves(races.hp_curve), points: curvePoints };
}

/** HP over the course across the given rooms of one runner: her median room, the middle 80% and the spurt check. */
export function teamHpChart(options: {
  sheet: TeamRunnerSheet;
  races: ComparedRaces;
  runs: UmaRun[];
  distance: number;
}): SessionHpChartData | undefined {
  const { sheet, races, runs, distance } = options;
  const { curves, points } = sheet;
  if (runs.length === 0 || points < 2) return undefined;

  const rooms = runs.map((run) => run.raceIndex);
  const maxHps = rooms.map((room) => races.max_hp[room]!).filter((value) => value > 0);
  if (maxHps.length === 0) return undefined;

  const meanMaxHp = maxHps.reduce((sum, value) => sum + value, 0) / maxHps.length;
  const band: HpBand = { distance_m: [], p10: [], p50: [], p90: [] };
  const atPoint = new Float64Array(rooms.length);
  for (let point = 0; point < points; point++) {
    rooms.forEach((room, index) => {
      atPoint[index] = (curves[room * points + point]! / HP_CURVE_SCALE) * meanMaxHp;
    });
    atPoint.sort();

    band.distance_m.push((distance * point) / (points - 1));
    band.p10.push(quantile(atPoint, 0.1));
    band.p50.push(quantile(atPoint, 0.5));
    band.p90.push(quantile(atPoint, 0.9));
  }

  const check = median(runs.flatMap((run) => (present(run.checkHp) ? [run.checkHp] : [])));
  const need = median(runs.flatMap((run) => (present(run.requiredHp) ? [run.requiredHp] : [])));
  const decision: HpDecisionMark | undefined =
    check === undefined || need === undefined
      ? undefined
      : { at: distance * LATE_RACE_START, check, need };

  const exhausted = runs.flatMap((run) =>
    run.exhaustedBeforeFinish === undefined ? [] : [run.exhaustedBeforeFinish]
  );
  const typicallyExhausted = exhausted.length >= runs.length * TYPICALLY_EXHAUSTED_SHARE;
  const metresLeft = typicallyExhausted ? median(exhausted) : undefined;

  return {
    distance,
    band,
    maxHp: meanMaxHp,
    decision,
    exhaustedAt: metresLeft === undefined ? undefined : distance - metresLeft,
    events: []
  };
}

/** How often each of her skills activated over the rooms, as the session's skill card reads it. */
export function teamSkillRows(options: {
  member: ComparedMember;
  runner: RaceRunner;
  skillName: (skillId: number) => string;
  skillCatalog?: Map<number, SkillData>;
  skillEffects?: Map<number, SkillEffectAlternative[]>;
}): TeamSkillRow[] {
  const { member, runner, skillName, skillCatalog, skillEffects } = options;
  const rooms = member.races.place.length;

  return member.skills
    .map((skill): TeamSkillRow => {
      const activatedRuns = Math.round(skill.proc_rate * rooms);
      const activationRate = skill.proc_rate * 100;
      const passChance = expectedWitPassChance({
        runner,
        skillId: skill.skill_id,
        skillCatalog,
        skillEffects
      });

      // The sim reports a share of rooms and a mean distance a skill, not its rooms, so wins by activation stay empty.
      return {
        skillId: skill.skill_id,
        name: skillName(skill.skill_id),
        learnedRuns: rooms,
        activatedRuns,
        totalActivations: activatedRuns,
        doubleProcRuns: 0,
        activationRate,
        witNormalizedRate: passChance === undefined ? undefined : activationRate / passChance,
        winsActive: 0,
        runsActive: activatedRuns,
        winsInactive: 0,
        runsInactive: rooms - activatedRuns,
        meanDistance: skill.mean_distance ?? undefined,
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
        byUma: []
      };
    })
    .sort(
      (left, right) => right.activationRate - left.activationRate || left.skillId - right.skillId
    );
}
