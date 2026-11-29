import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
import { diagnosticHorse, runnerHpResult } from '@/lib/race/capture/race-diagnostics';
import { raceFrameAtTime } from '@/lib/race/replay/race-replay';
import { modePeriods } from '@/pages/competitive/race-analysis/diagnostics/diagnostics-format';
import {
  delayedSpurt,
  hpReport
} from '@/pages/competitive/race-analysis/diagnostics/report/hp-report';
import {
  hpByDistance,
  type HpPoint
} from '@/pages/competitive/race-analysis/diagnostics/report/last-spurt-chart';
import type { HpBand, HpCourseEvent, HpDecisionMark } from './hp-chart-types';

export interface ReplayModeInterval {
  modeKey: 'downhill' | 'duel' | 'rushed' | 'pace-down' | 'spot-struggle';
  label: string;
  start: number;
  end: number;
}

export interface ReplayHpChartData {
  distance: number;
  band: HpBand;
  maxHp?: number;
  decision?: HpDecisionMark;
  exhaustedAt?: number;
  events: HpCourseEvent[];
  points: HpPoint[];
}

const MODE_LABELS: Record<ReplayModeInterval['modeKey'], string> = {
  downhill: 'Downhill',
  duel: 'Duel',
  rushed: 'Rushed',
  'pace-down': 'Pace down',
  'spot-struggle': 'Spot struggle'
};

function classifyModeKey(key: string): ReplayModeInterval['modeKey'] | undefined {
  const lower = key.toLowerCase();
  if (lower === 'downhill') return 'downhill';
  if (lower === 'dueling' || lower === 'duel') return 'duel';
  if (lower === 'rushing' || lower === 'rushed') return 'rushed';
  if (lower === 'positionkeeppacedown' || lower === 'pacedown') return 'pace-down';
  if (
    lower.includes('spotstruggle') ||
    lower.includes('positionfight') ||
    lower.includes('competing')
  ) {
    return 'spot-struggle';
  }

  return undefined;
}

function distanceAtTime(
  capture: ParsedRaceCapture,
  runnerIndex: number,
  time: number,
  maxDistance: number
): number | undefined {
  const frame = raceFrameAtTime(capture.frames, time);
  const value = frame?.horses[runnerIndex]?.distance;
  if (value === undefined || !Number.isFinite(value)) return undefined;

  return Math.max(0, Math.min(maxDistance, value));
}

function recordedRushedIntervals(
  capture: ParsedRaceCapture,
  runnerIndex: number,
  distance: number
): ReplayModeInterval[] {
  const intervals: ReplayModeInterval[] = [];
  let start: number | undefined;
  let last: number | undefined;

  for (const frame of capture.frames) {
    const horse = frame.horses[runnerIndex];
    if (!horse) continue;
    const at = Math.max(0, Math.min(distance, horse.distance));
    if (horse.temptationMode > 0) {
      if (start === undefined) start = at;
      last = at;
    } else if (start !== undefined && last !== undefined) {
      if (at > start) {
        intervals.push({ modeKey: 'rushed', label: MODE_LABELS.rushed, start, end: at });
      }
      start = undefined;
      last = undefined;
    }
  }

  if (start !== undefined && last !== undefined && last > start) {
    intervals.push({ modeKey: 'rushed', label: MODE_LABELS.rushed, start, end: last });
  }

  return intervals;
}

/**
 * Extracts distance intervals for HP-relevant race modes (downhill, duel, rushed, pace down,
 * spot struggle) from one runner's replay diagnostics or recorded frames.
 */
export function extractReplayModeIntervals(
  capture: ParsedRaceCapture,
  runnerIndex: number,
  distance: number
): ReplayModeInterval[] {
  const horse = diagnosticHorse(capture, runnerIndex);
  const runner = capture.runners.find((entry) => entry.index === runnerIndex);
  const finishTime =
    runner?.result?.finishTimeRaw && runner.result.finishTimeRaw > 0
      ? runner.result.finishTimeRaw
      : runner?.result?.finishTime;

  const intervals: ReplayModeInterval[] = [];
  let hasDetailedRushed = false;

  if (horse) {
    for (const period of modePeriods(capture, horse, runnerIndex)) {
      const modeKey = classifyModeKey(period.key);
      if (!modeKey) continue;
      if (modeKey === 'rushed') hasDetailedRushed = true;

      const startTime = period.time;
      const rawEndTime = period.time + period.duration;
      const endTime = finishTime !== undefined ? Math.min(rawEndTime, finishTime) : rawEndTime;
      if (endTime <= startTime) continue;

      const start = distanceAtTime(capture, runnerIndex, startTime, distance);
      const end = distanceAtTime(capture, runnerIndex, endTime, distance);
      if (start === undefined || end === undefined || end - start < 4) continue;

      intervals.push({ modeKey, label: MODE_LABELS[modeKey], start, end });
    }
  }

  if (!hasDetailedRushed) {
    intervals.push(...recordedRushedIntervals(capture, runnerIndex, distance));
  }

  return intervals;
}

/** Converts single-race mode intervals directly into `HpChart` mode events. */
export function replayModeEvents(
  capture: ParsedRaceCapture,
  runnerIndex: number,
  distance: number
): HpCourseEvent[] {
  return extractReplayModeIntervals(capture, runnerIndex, distance).map((interval) => ({
    kind: 'mode',
    source: 'plan',
    label: interval.label,
    detail: `${Math.round(interval.start).toLocaleString('en-US')}–${Math.round(interval.end).toLocaleString('en-US')} m`,
    at: interval.start,
    length: interval.end - interval.start
  }));
}

function medianValue(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/**
 * Clusters mode intervals across multiple runs by course proximity so separate hills or phases
 * stay distinct instead of averaging into the middle of the course.
 */
export function aggregateSessionModeEvents(
  runs: Array<{ runIndex: number; intervals: ReplayModeInterval[] }>,
  totalRuns: number,
  distance: number
): HpCourseEvent[] {
  if (totalRuns <= 0) return [];

  const clusterTolerance = Math.max(120, distance * 0.12);
  const byMode = new Map<
    ReplayModeInterval['modeKey'],
    Array<{
      starts: number[];
      ends: number[];
      runIds: Set<number>;
      minStart: number;
      maxEnd: number;
    }>
  >();

  for (const { runIndex, intervals } of runs) {
    for (const interval of intervals) {
      const clusters = byMode.get(interval.modeKey) ?? [];
      const match = clusters.find(
        (cluster) =>
          interval.start <= cluster.maxEnd + clusterTolerance &&
          interval.end >= cluster.minStart - clusterTolerance
      );

      if (match) {
        match.starts.push(interval.start);
        match.ends.push(interval.end);
        match.runIds.add(runIndex);
        match.minStart = Math.min(match.minStart, interval.start);
        match.maxEnd = Math.max(match.maxEnd, interval.end);
      } else {
        clusters.push({
          starts: [interval.start],
          ends: [interval.end],
          runIds: new Set([runIndex]),
          minStart: interval.start,
          maxEnd: interval.end
        });
      }

      byMode.set(interval.modeKey, clusters);
    }
  }

  const events: HpCourseEvent[] = [];
  for (const [modeKey, clusters] of byMode.entries()) {
    const baseLabel = MODE_LABELS[modeKey];
    for (const cluster of clusters) {
      const start = medianValue(cluster.starts);
      const end = medianValue(cluster.ends);
      if (end - start < 4) continue;

      const share = Math.round((cluster.runIds.size / totalRuns) * 100);
      const label = totalRuns > 1 ? `${baseLabel} ${share}%` : baseLabel;
      events.push({
        kind: 'mode',
        source: 'plan',
        label,
        detail: `${cluster.runIds.size}/${totalRuns} runs`,
        at: start,
        length: end - start
      });
    }
  }

  return events;
}

/**
 * Builds complete reusable `HpChart` data for a single race replay runner:
 * HP curve, spurt check mark, exhaustion mark, recovery/debuff pins, and race mode bars.
 */
export function buildSingleRaceHpChart({
  capture,
  index,
  distance,
  skillNames
}: {
  capture: ParsedRaceCapture;
  index: number;
  distance: number;
  skillNames: Map<number, string>;
}): ReplayHpChartData | undefined {
  if (!(distance > 0)) return undefined;

  const points = hpByDistance(capture, index, distance);
  if (points.length < 2) return undefined;

  const distances = points.map((point) => point.distance);
  const hps = points.map((point) => Math.max(0, point.hp));
  const report = hpReport(capture, index);
  const hpResult = runnerHpResult(capture, index);
  const maxHp = hpResult.max ?? hpResult.start ?? hps[0];

  const decision: HpDecisionMark | undefined =
    report.checkDistance !== undefined &&
    report.checkHp !== undefined &&
    report.requiredHp !== undefined
      ? {
          at: report.checkDistance,
          check: report.checkHp,
          need: report.requiredHp,
          delayedStart: delayedSpurt(report.spurt) ? report.spurt.start : undefined
        }
      : undefined;

  const exhaustedAt =
    typeof report.exhaustedDistance === 'number' && report.exhaustedDistance < distance - 1
      ? report.exhaustedDistance
      : undefined;

  const events: HpCourseEvent[] = [...replayModeEvents(capture, index, distance)];

  for (const effect of report.effects) {
    if (effect.change === 0) continue;
    const at = distanceAtTime(capture, index, effect.time, distance);
    if (at === undefined) continue;
    const label = skillNames.get(effect.skillId) ?? `Skill ${effect.skillId}`;
    events.push({
      kind: effect.change > 0 ? 'recovery' : 'debuff',
      source: 'owned',
      label,
      detail: `${effect.time.toFixed(1)} s`,
      hpDelta: effect.change,
      at
    });
  }

  return {
    distance,
    band: { distance_m: distances, p10: hps, p50: hps, p90: hps },
    maxHp,
    decision,
    exhaustedAt,
    events,
    points
  };
}
