import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
import type { RaceCourse } from '@/lib/game-data/racing/courses';
import {
  meanRaceCapture,
  trajectoryPreviewSamples,
  type RaceTrajectory
} from '@/lib/race/replay/race-ensemble';
import { DEFAULT_MONTE_CARLO_RUNS } from '../../requests/run-limits';
import { telemetrySample } from '../telemetry/report-telemetry';
import { runnerColor } from '../simulation-report';
import { simulatorReplayCapture, type SimulatorReplay } from '../../simulator-results';
import type { MonteCarloResult } from '../../simulator-repository';
import type { SimulatorUma } from '../../simulator-uma';

/** Replay lanes are stored in units of the track width, 0 at the inner rail. */
const LANE_UNITS = 9999;
/** Cap on individual background race lines drawn inside the SVG telemetry chart. */
export const MEAN_REPLAY_RACES = 200;
/** Stacked canvas replays draw every detailed race up to the per-race detail cap (1,000). */
export const ENSEMBLE_REPLAY_RACES = DEFAULT_MONTE_CARLO_RUNS;

/** Whole seconds plus each runner's exact finish, so every finish lands on a frame. */
function frameTimes(finishes: number[]): number[] {
  const times = [
    ...Array.from({ length: Math.floor(Math.max(...finishes)) + 1 }, (_, second) => second),
    ...finishes
  ].sort((a, b) => a - b);

  return times.filter((time, index) => !index || time - times[index - 1]! > 1e-6);
}

/**
 * Compact per-race trajectory built directly from report telemetry typed arrays without allocating
 * intermediate JS replay frames. Matches `compactRaceTrajectory(telemetryReplay(...))` numerically.
 */
export function telemetryTrajectory(
  result: MonteCarloResult,
  run: number,
  distance: number,
  laneWidth: number,
  count = result.finish_times[run]?.length ?? 0
): RaceTrajectory {
  const report = result.report;
  const telemetry = report?.telemetry;

  if (!report || !telemetry || run < 0 || run >= report.samples) {
    throw new Error('This batch has no telemetry for race ' + (run + 1) + '.');
  }

  const curves = Array.from({ length: count }, (_, source) => source * report.samples + run);
  const finishTimes = curves.map((curve) => telemetry.finish_seconds[curve]!);
  const scale = LANE_UNITS / Math.max(0.1, laneWidth);
  const lane = (metres: number) => Math.max(0, Math.min(LANE_UNITS, metres * scale));

  const times = Float64Array.from(frameTimes(finishTimes));
  const stride = count * 4;
  const values = new Float32Array(times.length * stride);
  const finishValues = new Float32Array(stride);

  for (let source = 0; source < count; source++) {
    const [, sideways = 0, speed = 0, hp = 0] = telemetry.finish_values[curves[source]!]!;
    const offset = source * 4;
    finishValues[offset] = distance;
    finishValues[offset + 1] = lane(sideways);
    finishValues[offset + 2] = speed * 100;
    finishValues[offset + 3] = Math.max(0, hp);
  }

  for (let frameIndex = 0; frameIndex < times.length; frameIndex++) {
    const time = times[frameIndex]!;
    const frameOffset = frameIndex * stride;

    for (let source = 0; source < count; source++) {
      const offset = source * 4;
      const target = frameOffset + offset;
      const finish = finishTimes[source]!;

      if (time >= finish - 1e-6) {
        values[target] = finishValues[offset]!;
        values[target + 1] = finishValues[offset + 1]!;
        values[target + 2] = 0;
        values[target + 3] = finishValues[offset + 3]!;
        continue;
      }

      const curve = curves[source]!;
      values[target] = Math.max(0, Math.min(distance, telemetrySample(telemetry, curve, time, 0)));
      values[target + 1] = lane(telemetrySample(telemetry, curve, time, 1));
      values[target + 2] = telemetrySample(telemetry, curve, time, 2) * 100;
      values[target + 3] = Math.max(0, telemetrySample(telemetry, curve, time, 3));
    }
  }

  return {
    sample: run,
    seed: result.seeds[run] ?? run,
    count,
    times,
    values,
    finishTimes,
    finishValues
  };
}

/**
 * One sampled race rebuilt from the report telemetry as a replay with runners in input order.
 * Telemetry holds distance, lane (metres from the inner rail), speed (m/s) and HP once per elapsed second.
 */
export function telemetryReplay(
  result: MonteCarloResult,
  run: number,
  course: RaceCourse,
  laneWidth: number,
  count = result.finish_times[run]?.length ?? 0
): SimulatorReplay {
  const report = result.report,
    t = report?.telemetry;

  if (!report || !t || run < 0 || run >= report.samples)
    throw new Error('This batch has no telemetry for race ' + (run + 1) + '.');
  const curves = Array.from({ length: count }, (_, source) => source * report.samples + run);
  const finishes = curves.map((curve) => t.finish_seconds[curve]!);
  const scale = LANE_UNITS / Math.max(0.1, laneWidth),
    lane = (metres: number) => Math.max(0, Math.min(LANE_UNITS, metres * scale));

  const frames = frameTimes(finishes).map((time) => ({
    time,
    runners: curves.map((curve, source) => {
      if (time >= finishes[source]! - 1e-6) {
        const [, sideways = 0, speed = 0, hp = 0] = t.finish_values[curve]!;
        return {
          distance: course.distance,
          lane_units: lane(sideways),
          speed_units: speed * 100,
          hp_units: Math.max(0, hp),
          temptation: 0,
          block_front_index: -1
        };
      }

      return {
        distance: Math.max(0, Math.min(course.distance, telemetrySample(t, curve, time, 0))),
        lane_units: lane(telemetrySample(t, curve, time, 1)),
        speed_units: telemetrySample(t, curve, time, 2) * 100,
        hp_units: Math.max(0, telemetrySample(t, curve, time, 3)),
        temptation: 0,
        block_front_index: -1
      };
    })
  }));

  return {
    schema_version: 3,
    seed: result.seeds[run] ?? run,
    course_id: course.course_id,
    runner_source_indices: curves.map((_, source) => source),
    frames,
    events: []
  };
}

export interface TelemetryEnsemble {
  mean: ParsedRaceCapture;
  trajectories: RaceTrajectory[];
  runs: number;
}

/**
 * The mean race and every sampled race it averages, built from the report alone (no extra requests).
 * Runners stay in input order, so a replay runner index is the report's source index, coloured as everywhere in the report.
 */
export function telemetryEnsemble(
  result: MonteCarloResult,
  umas: SimulatorUma[],
  course: RaceCourse,
  laneWidth: number,
  track: ParsedRaceCapture['track'] = {},
  limit = ENSEMBLE_REPLAY_RACES
): TelemetryEnsemble | undefined {
  const report = result.report;
  if (!report?.telemetry || !report.samples || umas.length < 1) return undefined;
  const runs = trajectoryPreviewSamples(report.samples, limit);

  // Validate one race fully; the others share its runners and only differ in frames.
  const base = simulatorReplayCapture(
    telemetryReplay(result, runs[0]!, course, laneWidth, umas.length),
    umas,
    course,
    track
  );

  base.runners.forEach((runner) => {
    runner.raw = { ...runner.raw, team_color: runnerColor(runner.index) };
  });

  const trajectories = runs.map((run) =>
    telemetryTrajectory(result, run, course.distance, laneWidth, umas.length)
  );

  const mean = meanRaceCapture(trajectories, base);
  return {
    mean: {
      ...mean,
      fileName: 'Mean of ' + trajectories.length.toLocaleString('en-US') + ' races'
    },
    trajectories,
    runs: report.samples
  };
}
