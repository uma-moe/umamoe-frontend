import { describe, expect, it } from 'vitest';
import {
  createEnsembleSampleScratch,
  sampleEnsembleFrame,
  trajectoryAtTime,
  type RaceTrajectory
} from './race-ensemble';

function trajectory(
  sample: number,
  frames: Array<{ time: number; horses: Array<[number, number, number, number]> }>,
  finishTimes: number[],
  finishValues: Array<[number, number, number, number]>
): RaceTrajectory {
  const count = finishTimes.length;
  const times = Float64Array.from(frames, (frame) => frame.time);
  const values = new Float32Array(frames.length * count * 4);

  frames.forEach((frame, frameIndex) => {
    frame.horses.forEach((horse, source) => {
      values.set(horse, (frameIndex * count + source) * 4);
    });
  });

  const flatFinish = new Float32Array(count * 4);
  finishValues.forEach((horse, source) => flatFinish.set(horse, source * 4));

  return {
    sample,
    seed: sample + 1,
    count,
    times,
    values,
    finishTimes,
    finishValues: flatFinish
  };
}

describe('sampleEnsembleFrame', () => {
  it('returns an empty frame for empty trajectories', () => {
    const empty = sampleEnsembleFrame([], 5, 0.8);
    expect(empty.count).toBe(0);
    expect(empty.races).toBe(0);
    expect(empty.runners).toEqual([]);
    expect(empty.distances).toHaveLength(0);
    expect(empty.trailDistances).toBeUndefined();
  });

  it('interpolates every race in flat runner-major order, holds finishers, and computes quantiles and trails', () => {
    const raceA = trajectory(
      0,
      [
        {
          time: 0,
          horses: [
            [0, 100, 1500, 1000],
            [0, 300, 1500, 1000]
          ]
        },
        {
          time: 2,
          horses: [
            [40, 200, 2000, 900],
            [30, 400, 1800, 920]
          ]
        },
        {
          time: 4,
          horses: [
            [100, 220, 0, 800],
            [70, 440, 1900, 840]
          ]
        }
      ],
      [3.5, 5],
      [
        [100, 220, 2100, 810],
        [100, 500, 1950, 790]
      ]
    );

    const raceB = trajectory(
      1,
      [
        {
          time: 0,
          horses: [
            [0, 200, 1500, 1000],
            [0, 500, 1500, 1000]
          ]
        },
        {
          time: 2,
          horses: [
            [60, 400, 2100, 880],
            [50, 600, 1900, 900]
          ]
        },
        {
          time: 4,
          horses: [
            [100, 460, 0, 760],
            [100, 650, 0, 780]
          ]
        }
      ],
      [3.0, 3.8],
      [
        [100, 460, 2200, 760],
        [100, 650, 2050, 780]
      ]
    );

    const mid = sampleEnsembleFrame([raceA, raceB], 1, 0.5);
    expect(mid.count).toBe(2);
    expect(mid.races).toBe(2);

    // Matches trajectoryAtTime exactly for every runner and race.
    for (const [raceIndex, traj] of [raceA, raceB].entries()) {
      const expected = trajectoryAtTime(traj, 1);
      expect(mid.distances[0 * 2 + raceIndex]).toBeCloseTo(expected[0]!);
      expect(mid.lanes[0 * 2 + raceIndex]).toBeCloseTo(expected[1]!);
      expect(mid.distances[1 * 2 + raceIndex]).toBeCloseTo(expected[4]!);
      expect(mid.lanes[1 * 2 + raceIndex]).toBeCloseTo(expected[5]!);
    }

    // Runner 0 at t=1s has distances [20, 30] and lanes [150, 300].
    expect(mid.runners[0]).toMatchObject({
      source: 0,
      meanDistance: 25,
      medianDistance: 25,
      meanLane: 225,
      medianLane: 225,
      finished: 0
    });

    // Trail positions sample time - 0.5s (= 0.5s).
    expect(mid.trailDistances?.[0]).toBeCloseTo(10);
    expect(mid.trailDistances?.[1]).toBeCloseTo(15);

    // At t=3.2s, runner 0 has finished in raceB (finish 3.0s) but not raceA (finish 3.5s).
    const finishing = sampleEnsembleFrame([raceA, raceB], 3.2, 0);
    expect(finishing.finished[0]).toBe(0);
    expect(finishing.finished[1]).toBe(1);
    expect(finishing.runners[0]!.finished).toBe(1);
    expect(finishing.distances[1]).toBeCloseTo(100);
    expect(finishing.trailDistances).toBeUndefined();

    // Trail time clamps at startTime (0) when t < trailSeconds.
    const startTrail = sampleEnsembleFrame([raceA, raceB], 0.2, 0.8);
    expect(startTrail.trailDistances?.[0]).toBeCloseTo(0);
    expect(startTrail.trailLanes?.[0]).toBeCloseTo(100);
  });

  it('reuses scratch buffers across ticks, skips hidden runners, and computes empirical bell curves', () => {
    // 20 races split cleanly into two clusters around 100m and 130m (bimodal skill proc split).
    const races = Array.from({ length: 20 }, (_, i) => {
      const dist = i < 10 ? 100 + (i - 4.5) * 0.6 : 130 + (i - 14.5) * 0.6;
      return trajectory(
        i,
        [
          {
            time: 0,
            horses: [
              [0, 100, 1500, 1000],
              [0, 300, 1500, 1000]
            ]
          },
          {
            time: 10,
            horses: [
              [dist, 200 + i * 5, 2000, 700],
              [90, 400, 2000, 700]
            ]
          },
          {
            time: 20,
            horses: [
              [200, 250, 0, 300],
              [200, 400, 0, 300]
            ]
          }
        ],
        [20, 20],
        [
          [200, 250, 2100, 300],
          [200, 400, 2100, 300]
        ]
      );
    });

    const scratch = createEnsembleSampleScratch();
    const first = sampleEnsembleFrame(races, 10, 0, { summary: 'full', scratch });
    const second = sampleEnsembleFrame(races, 10.5, 0, {
      summary: 'full',
      visibleSources: [0],
      scratch
    });

    // Scratch reuses the underlying backing TypedArray across frames.
    expect(second.distances.buffer).toBe(first.distances.buffer);

    // Runner 0 has a genuine bimodal bell curve with positive peak and zero-tapered ends.
    const bell = first.runners[0]!.bellCurve;
    expect(bell).toBeDefined();
    expect(bell!.density).toHaveLength(41);
    expect(bell!.peak).toBeGreaterThan(0);
    expect(bell!.density[0]).toBe(0);
    expect(bell!.density[40]).toBe(0);
    expect(bell!.min).toBeLessThan(100);
    expect(bell!.max).toBeGreaterThan(130);

    // Center valley around 115m dips below the bimodal peak.
    const midIdx = Math.round(((115 - bell!.min) / (bell!.max - bell!.min)) * 40);
    expect(bell!.density[midIdx]!).toBeLessThan(bell!.peak * 0.7);

    // Runner 1 has zero spread (all 20 runs at 90m), so no artificial bell needle is emitted.
    expect(first.runners[1]!.bellCurve).toBeUndefined();

    // Hidden runner 1 is skipped when visibleSources only includes runner 0.
    expect(second.runners[1]!.meanDistance).toBe(0);
    expect(second.runners[0]!.meanDistance).toBeGreaterThan(110);
  });
});
