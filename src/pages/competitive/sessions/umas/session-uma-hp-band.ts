import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
import { runnerHpResult } from '@/lib/race/capture/race-diagnostics';
import type { HpBand, HpCourseEvent, HpDecisionMark } from '@/components/charts/hp/hp-chart-types';
import {
  aggregateSessionModeEvents,
  extractReplayModeIntervals,
  type ReplayModeInterval
} from '@/components/charts/hp/replay-hp-chart';
import { hpReport } from '@/pages/competitive/race-analysis/diagnostics/report/hp-report';
import { hpByDistance } from '@/pages/competitive/race-analysis/diagnostics/report/last-spurt-chart';
import type { FocusedRace } from '../team/session-team-focus';
import { median, type UmaRun } from './session-uma-records';

const SKILL_EVENT = 3;
const GRID_STEPS = 80;

export interface SessionHpChartData {
  distance: number;
  band: HpBand;
  maxHp?: number;
  decision?: HpDecisionMark;
  exhaustedAt?: number;
  events: HpCourseEvent[];
}

function quantile(sorted: number[], share: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0]!;

  const position = (sorted.length - 1) * share;
  const low = Math.floor(position);
  const high = Math.ceil(position);
  if (low === high) return sorted[low]!;

  return sorted[low]! + (sorted[high]! - sorted[low]!) * (position - low);
}

function sampleHpCurve(points: Array<{ distance: number; hp: number }>, grid: number[]): number[] {
  const sampled = new Array<number>(grid.length);
  let cursor = 0;

  for (let i = 0; i < grid.length; i++) {
    const target = grid[i]!;
    while (cursor + 1 < points.length && points[cursor + 1]!.distance < target) {
      cursor += 1;
    }

    const current = points[cursor]!;
    const next = points[cursor + 1];
    if (!next || target <= current.distance) {
      sampled[i] = Math.max(0, current.hp);
      continue;
    }

    if (target >= next.distance) {
      sampled[i] = Math.max(0, next.hp);
      continue;
    }

    const span = next.distance - current.distance;
    const t = span > 0 ? (target - current.distance) / span : 0;
    sampled[i] = Math.max(0, current.hp + (next.hp - current.hp) * t);
  }

  return sampled;
}

function distanceAtTime(
  capture: ParsedRaceCapture,
  runnerIndex: number,
  time: number
): number | undefined {
  if (capture.frames.length === 0) return undefined;
  let nearest = capture.frames[0]!;

  for (const frame of capture.frames) {
    if (Math.abs(frame.time - time) < Math.abs(nearest.time - time)) {
      nearest = frame;
    }
  }

  return nearest.horses[runnerIndex]?.distance;
}

/**
 * Aggregates one Uma's replay frames across runs into the same `HpChart` data shape used by the
 * HP Calculator: median curve, 10th-90th percentile band, spurt check mark, and recovery pins.
 */
export function buildSessionHpChart(
  runs: UmaRun[],
  playerRaces: FocusedRace[],
  courseDistance?: number
): SessionHpChartData | undefined {
  if (runs.length === 0) return undefined;

  const captureByRace = new Map<number, ParsedRaceCapture>();
  for (const race of playerRaces) captureByRace.set(race.raceIndex, race.capture);

  const distances: number[] = [];
  if (courseDistance && courseDistance > 0) distances.push(courseDistance);
  for (const run of runs) {
    const capture = captureByRace.get(run.raceIndex);
    if (!capture) continue;
    if (capture.raceDistance && capture.raceDistance > 0) {
      distances.push(capture.raceDistance);
    } else {
      const last = capture.frames.at(-1)?.horses[run.runner.index]?.distance;
      if (last && last > 0) distances.push(last);
    }
  }

  const distance = courseDistance && courseDistance > 0 ? courseDistance : median(distances);
  if (!distance || distance <= 0) return undefined;

  const grid = Array.from({ length: GRID_STEPS + 1 }, (_, index) =>
    Math.round((distance * index) / GRID_STEPS)
  );
  grid[grid.length - 1] = Math.round(distance);

  const curves: number[][] = [];
  const maxHps: number[] = [];
  const checkDistances: number[] = [];
  const checkHps: number[] = [];
  const needHps: number[] = [];
  const delayedStarts: number[] = [];
  const exhaustedDistances: number[] = [];
  const hpPinBuckets = new Map<
    string,
    { label: string; kind: 'recovery' | 'debuff'; distances: number[]; deltas: number[] }
  >();
  const modeIntervalRuns: Array<{ runIndex: number; intervals: ReplayModeInterval[] }> = [];

  for (let runIndex = 0; runIndex < runs.length; runIndex++) {
    const run = runs[runIndex]!;
    const capture = captureByRace.get(run.raceIndex);
    if (!capture) continue;

    modeIntervalRuns.push({
      runIndex,
      intervals: extractReplayModeIntervals(capture, run.runner.index, distance)
    });

    const points = hpByDistance(capture, run.runner.index, distance);
    if (points.length >= 2) {
      curves.push(sampleHpCurve(points, grid));
    }

    const hpResult = runnerHpResult(capture, run.runner.index);
    const startHp = hpResult.max ?? hpResult.start ?? points[0]?.hp;
    if (startHp !== undefined && startHp > 0) maxHps.push(startHp);

    const report = hpReport(capture, run.runner.index);
    if (report.checkHp !== undefined && report.requiredHp !== undefined) {
      const checkAt = report.checkDistance ?? distance * (2 / 3);
      checkDistances.push(checkAt);
      checkHps.push(report.checkHp);
      needHps.push(report.requiredHp);
      if (run.spurtDelay !== undefined && run.spurtDelay >= 3) {
        delayedStarts.push(checkAt + run.spurtDelay);
      }
    }

    if (report.exhaustedDistance != null && report.exhaustedDistance < distance - 1) {
      exhaustedDistances.push(report.exhaustedDistance);
    } else if (run.exhaustedBeforeFinish !== undefined && run.exhaustedBeforeFinish > 1) {
      exhaustedDistances.push(Math.max(0, distance - run.exhaustedBeforeFinish));
    }

    if (run.hpEvents.length > 0) {
      const nameBySkill = new Map(run.hpEvents.map((event) => [event.skillId, event.name]));
      const detailedEffects = report.effects.filter((effect) => effect.change !== 0);

      if (detailedEffects.length > 0) {
        for (const effect of detailedEffects) {
          const at = distanceAtTime(capture, run.runner.index, effect.time);
          if (at === undefined) continue;
          const kind = effect.change > 0 ? 'recovery' : 'debuff';
          const label = nameBySkill.get(effect.skillId) ?? `Skill ${effect.skillId}`;
          const key = `${kind}:${label}`;
          const bucket = hpPinBuckets.get(key) ?? { label, kind, distances: [], deltas: [] };
          bucket.distances.push(at);
          bucket.deltas.push(effect.change);
          hpPinBuckets.set(key, bucket);
        }
      } else {
        const recoveryIds = new Map(
          run.hpEvents
            .filter((event) => event.kind === 'recovery')
            .map((event) => [event.skillId, event.name])
        );
        for (const event of capture.events) {
          if (event.type !== SKILL_EVENT || event.params[0] !== run.runner.index) continue;
          const skillId = event.params[1];
          const label = skillId === undefined ? undefined : recoveryIds.get(skillId);
          if (!label) continue;
          const at = distanceAtTime(capture, run.runner.index, event.frameTime);
          if (at === undefined) continue;
          const key = `recovery:${label}`;
          const bucket = hpPinBuckets.get(key) ?? {
            label,
            kind: 'recovery',
            distances: [],
            deltas: []
          };
          bucket.distances.push(at);
          hpPinBuckets.set(key, bucket);
        }
      }
    }
  }

  if (curves.length === 0) return undefined;

  const p10 = new Array<number>(grid.length);
  const p50 = new Array<number>(grid.length);
  const p90 = new Array<number>(grid.length);

  for (let i = 0; i < grid.length; i++) {
    const column = curves.map((curve) => curve[i]!).sort((a, b) => a - b);
    p10[i] = quantile(column, 0.1);
    p50[i] = quantile(column, 0.5);
    p90[i] = quantile(column, 0.9);
  }

  const medCheckAt = median(checkDistances);
  const medCheckHp = median(checkHps);
  const medNeedHp = median(needHps);
  const decision: HpDecisionMark | undefined =
    medCheckAt !== undefined && medCheckHp !== undefined && medNeedHp !== undefined
      ? {
          at: medCheckAt,
          check: medCheckHp,
          need: medNeedHp,
          delayedStart:
            delayedStarts.length >= Math.ceil(checkDistances.length / 2)
              ? median(delayedStarts)
              : undefined
        }
      : undefined;

  const exhaustedAt =
    exhaustedDistances.length >= Math.ceil(runs.length / 2)
      ? median(exhaustedDistances)
      : undefined;

  const events: HpCourseEvent[] = [
    ...aggregateSessionModeEvents(modeIntervalRuns, runs.length, distance)
  ];
  for (const bucket of hpPinBuckets.values()) {
    const at = median(bucket.distances);
    if (at === undefined) continue;
    const hpDelta = median(bucket.deltas);
    events.push({
      kind: bucket.kind,
      source: 'owned',
      label: bucket.label,
      detail: `${bucket.distances.length}/${runs.length} runs`,
      ...(hpDelta !== undefined ? { hpDelta } : {}),
      at
    });
  }

  return {
    distance,
    band: { distance_m: grid, p10, p50, p90 },
    maxHp: median(maxHps),
    decision,
    exhaustedAt,
    events
  };
}
