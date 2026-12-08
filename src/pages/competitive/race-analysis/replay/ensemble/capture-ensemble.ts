import {
  runnersInCaptureOrder,
  type ParsedRaceCapture
} from '@/lib/race/capture/race-capture-parser';
import {
  meanRaceCapture,
  trajectoryPreviewSamples,
  type RaceTrajectory
} from '@/lib/race/replay/race-ensemble';
import {
  ENSEMBLE_REPLAY_RACES,
  telemetryTrajectory,
  type TelemetryEnsemble
} from '@/pages/simulator/reports/replay/report-replay';
import type { MonteCarloResult } from '@/pages/simulator/simulator-repository';

/**
 * Builds an ensemble mean capture and per-race trajectories from a Monte Carlo report simulated
 * from a recorded race capture (such as Race Analysis team win-rate estimates).
 */
export function captureTelemetryEnsemble(
  result: MonteCarloResult,
  capture: ParsedRaceCapture,
  {
    distance,
    laneWidth,
    limit = ENSEMBLE_REPLAY_RACES
  }: {
    distance?: number;
    laneWidth: number;
    limit?: number;
  }
): TelemetryEnsemble | undefined {
  const report = result.report;
  const sourceRunners = runnersInCaptureOrder(capture.runners);
  const runnerCount = sourceRunners.length;

  if (!report?.telemetry || !report.samples || runnerCount < 1) return undefined;
  if (result.finish_times[0] && result.finish_times[0].length !== runnerCount) return undefined;

  const raceDistance = distance ?? capture.raceDistance ?? report.distance_m.at(-1) ?? 0;
  if (!Number.isFinite(raceDistance) || raceDistance <= 0) return undefined;

  const runs = trajectoryPreviewSamples(report.samples, limit);

  const base: ParsedRaceCapture = {
    ...capture,
    courseId: capture.courseId,
    raceDistance,
    laneDistanceMax: laneWidth,
    randomSeed: result.seeds[runs[0]!] ?? runs[0],
    events: [],
    detailed: undefined,
    runners: sourceRunners.map((runner, source) => {
      const style =
        runner.result?.runningStyle ??
        Number(runner.raw.runningStyle ?? runner.raw.running_style ?? 0);

      return {
        ...runner,
        index: source,
        sourceIndex: source,
        result: undefined,
        raw: {
          ...runner.raw,
          ...(style > 0 ? { runningStyle: style } : {})
        }
      };
    }),
    frames: []
  };

  const trajectories: RaceTrajectory[] = runs.map((run) =>
    telemetryTrajectory(result, run, raceDistance, laneWidth, runnerCount)
  );

  const mean = meanRaceCapture(trajectories, base);

  return {
    mean: {
      ...mean,
      fileName: 'Stacked ' + trajectories.length.toLocaleString('en-US') + ' simulated races'
    },
    trajectories,
    runs: report.samples
  };
}
