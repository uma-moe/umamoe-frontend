import { describe, expect, it } from 'vitest';
import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
import type {
  ReportTelemetry,
  SimulationReport
} from '@/pages/simulator/reports/simulation-report';
import type { MonteCarloResult } from '@/pages/simulator/simulator-repository';
import { captureTelemetryEnsemble } from './capture-ensemble';

const telemetry: ReportTelemetry = {
  interval_seconds: 1,
  offsets: [0, 2, 4, 7, 9],
  finish_seconds: [1.5, 1.8, 2.5, 1.2],
  finish_values: [
    [100, 2, 20, 10],
    [100, 4, 22, 20],
    [100, 3, 19, 5],
    [100, 1, 21, 15]
  ],
  columns: [
    Float32Array.from([0, 60, 0, 50, 0, 40, 80, 0, 90]),
    Float32Array.from([1, 2, 3, 4, 2, 2, 3, 1, 1]),
    Float32Array.from([18, 20, 19, 22, 17, 19, 19, 20, 21]),
    Float32Array.from([100, 50, 200, 100, 100, 60, 20, 200, 80])
  ]
};

const result = {
  runs: 2,
  seeds: [101, 102],
  finish_order: [
    [0, 1],
    [1, 0]
  ],
  finish_times: [
    [1.5, 2.5],
    [1.8, 1.2]
  ],
  report: {
    version: 2,
    clock: 'simulation_elapsed',
    samples: 2,
    elapsed_seconds: [0, 1, 2],
    distance_m: [0, 100],
    runners: [{ source_input_index: 0 }, { source_input_index: 1 }],
    telemetry
  } as unknown as SimulationReport
} as unknown as MonteCarloResult;

// Gate-ordered runners whose capture order (sourceIndex) is reversed relative to gate index.
const capture = {
  source: 'api',
  fileName: 'team-race.json',
  courseId: 10601,
  raceDistance: 100,
  track: { condition: 'Firm', weather: 'Sunny', season: 'Spring' },
  runners: [
    {
      index: 0,
      sourceIndex: 1,
      name: 'Runner B',
      cardId: 100201,
      trainerName: 'Team Two',
      skillIds: [],
      result: { finishOrder: 2, finishTime: 2.5, runningStyle: 3 },
      raw: { team_id: 2, frame_order: 1 }
    },
    {
      index: 1,
      sourceIndex: 0,
      name: 'Runner A',
      cardId: 100101,
      trainerName: 'Team One',
      skillIds: [],
      result: { finishOrder: 1, finishTime: 1.5, runningStyle: 1 },
      raw: { team_id: 1, frame_order: 2 }
    }
  ],
  frames: [],
  events: []
} as unknown as ParsedRaceCapture;

describe('captureTelemetryEnsemble', () => {
  it('aligns runners in capture source order and builds per-race trajectories and mean capture', () => {
    const ensemble = captureTelemetryEnsemble(result, capture, { laneWidth: 10 });
    expect(ensemble).toBeDefined();
    expect(ensemble!.runs).toBe(2);
    expect(ensemble!.trajectories).toHaveLength(2);
    expect(ensemble!.mean.runners.map((runner) => [runner.index, runner.name])).toEqual([
      [0, 'Runner A'],
      [1, 'Runner B']
    ]);
    expect(ensemble!.mean.runners.every((runner) => runner.result === undefined)).toBe(true);
    expect(ensemble!.mean.runners.map((runner) => runner.raw.runningStyle)).toEqual([1, 3]);

    const atOneSecond = ensemble!.mean.frames.find((frame) => frame.time === 1)!;
    expect(atOneSecond.horses[0]!.distance).toBeCloseTo((60 + 50) / 2);
    expect(atOneSecond.horses[1]!.distance).toBeCloseTo((40 + 90) / 2);
  });

  it('handles missing telemetry, runner count mismatch, zero distance, and sample limits safely', () => {
    expect(
      captureTelemetryEnsemble(
        { ...result, report: { ...result.report!, telemetry: undefined } },
        capture,
        { laneWidth: 10 }
      )
    ).toBeUndefined();

    expect(
      captureTelemetryEnsemble(
        result,
        { ...capture, runners: capture.runners.slice(0, 1) },
        {
          laneWidth: 10
        }
      )
    ).toBeUndefined();

    expect(
      captureTelemetryEnsemble(
        { ...result, report: { ...result.report!, distance_m: [] } },
        { ...capture, raceDistance: undefined },
        { laneWidth: 10, distance: 0 }
      )
    ).toBeUndefined();

    expect(
      captureTelemetryEnsemble(result, capture, { laneWidth: 10, limit: 1 })!.trajectories
    ).toHaveLength(1);
  });
});
