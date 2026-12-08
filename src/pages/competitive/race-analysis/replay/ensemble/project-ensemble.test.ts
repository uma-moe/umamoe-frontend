import { describe, expect, it } from 'vitest';
import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
import { meanRaceCapture, type RaceTrajectory } from '@/lib/race/replay/race-ensemble';
import { ReplayState } from '../replay-state.svelte';
import { createEnsembleProjectionPool, projectEnsembleClouds } from './project-ensemble';

function makeFixture() {
  const count = 3;
  const base = {
    source: 'api',
    fileName: 'ensemble.json',
    courseId: 10601,
    raceDistance: 1000,
    track: {},
    runners: [0, 1, 2].map((index) => ({
      index,
      sourceIndex: index,
      name: 'Uma ' + (index + 1),
      cardId: 100101 + index * 100,
      skillIds: [],
      raw: { team_id: index < 2 ? 1 : 2 }
    })),
    frames: [
      {
        time: 0,
        horses: [
          {
            distance: 0,
            lanePosition: 100,
            speed: 1500,
            hp: 1000,
            temptationMode: 0,
            blockFrontHorseIndex: -1
          },
          {
            distance: 0,
            lanePosition: 200,
            speed: 1500,
            hp: 1000,
            temptationMode: 0,
            blockFrontHorseIndex: -1
          },
          {
            distance: 0,
            lanePosition: 300,
            speed: 1500,
            hp: 1000,
            temptationMode: 0,
            blockFrontHorseIndex: -1
          }
        ]
      }
    ],
    events: []
  } as unknown as ParsedRaceCapture;

  const makeTrajectory = (sample: number, spread: number): RaceTrajectory => {
    const times = Float64Array.from([0, 10, 20]);
    const values = new Float32Array(3 * count * 4);
    const finishTimes = [20, 22, 25];
    const finishValues = new Float32Array(count * 4);

    // Uma 0 leads (600 + spread), Uma 1 middle (520 + spread), Uma 2 trails (400 + spread).
    const midDistances = [600 + spread, 520 + spread, 400 + spread];
    const midLanes = [150 + spread, 450 + spread, 800 + spread];

    for (let source = 0; source < count; source++) {
      values.set([0, (source + 1) * 100, 1500, 1000], source * 4);
      values.set([midDistances[source]!, midLanes[source]!, 2000, 700], (count + source) * 4);
      values.set([1000, midLanes[source]!, 0, 200], (2 * count + source) * 4);
      finishValues.set([1000, midLanes[source]!, 2100, 200], source * 4);
    }

    return { sample, seed: sample + 1, count, times, values, finishTimes, finishValues };
  };

  const trajectories = [makeTrajectory(0, 0), makeTrajectory(1, 20)];
  const mean = meanRaceCapture(trajectories, base);

  return { mean, trajectories };
}

describe('ReplayState ensemble controls and cloud projection', () => {
  it('filters projected clouds and moves camera leader to visible runners when comparing a subset', () => {
    const { mean, trajectories } = makeFixture();
    const replay = new ReplayState({
      capture: () => mean,
      ensemble: () => trajectories,
      selected: () => '1',
      course: () => undefined,
      distance: () => 1000
    });

    replay.seek(10);
    expect(replay.ensembleVisibleIndices).toEqual([0, 1, 2]);
    // With everyone visible, leader tracks Uma 0's p90 (~618 m).
    expect(replay.ensembleLeader).toBeGreaterThan(610);

    // Comparing only Uma 2 (the back-runner) moves camera leader to Uma 2 (~418 m).
    replay.soloEnsembleRunner(2);
    expect(replay.ensembleVisibleIndices).toEqual([2]);
    expect(replay.ensembleLeader).toBeLessThan(430);
    expect(replay.ensembleLeader).toBeGreaterThan(410);

    // Soloing the already-solo runner restores everyone.
    replay.soloEnsembleRunner(2);
    expect(replay.ensembleVisibleIndices).toEqual([0, 1, 2]);

    // Team toggle turns off Team 1 ([0, 1]) leaving only Uma 2.
    replay.toggleEnsembleTeam([0, 1]);
    expect(replay.ensembleVisibleIndices).toEqual([2]);

    // Projecting in spread mode produces quantiles, outward normals, and bell curves for visible runners.
    replay.ensembleDisplay = 'spread';
    const spreadClouds = projectEnsembleClouds({
      replay,
      dark: true,
      mode: 'spread',
      project: (distance, lane) => ({ x: distance * 2, y: 500 - lane * 0.5 })
    });

    expect(spreadClouds).toHaveLength(1);
    expect(spreadClouds[0]!.index).toBe(2);
    expect(spreadClouds[0]!.races).toBe(2);
    expect(spreadClouds[0]!.median).toEqual({ x: 820, y: 95 });
    expect(spreadClouds[0]!.alongTrack.p10.x).toBeLessThan(spreadClouds[0]!.alongTrack.p90.x);
    expect(spreadClouds[0]!.alongTrack.outerPath).toHaveLength(9);
    expect(spreadClouds[0]!.alongTrack.innerPath).toHaveLength(9);
    expect(spreadClouds[0]!.alongTrack.outerPath![0]).toEqual(spreadClouds[0]!.alongTrack.p10);
    expect(spreadClouds[0]!.alongTrack.outerPath![8]).toEqual(spreadClouds[0]!.alongTrack.p90);
    expect(spreadClouds[0]!.bellCurve).toBeDefined();
    expect(spreadClouds[0]!.bellCurve!.baseline).toHaveLength(41);
    // Outward lane (+lane decreases y here) yields upward unit normals (0, -1).
    expect(spreadClouds[0]!.bellCurve!.normals[20]!.x).toBeCloseTo(0);
    expect(spreadClouds[0]!.bellCurve!.normals[20]!.y).toBeCloseTo(-1);
    expect(spreadClouds[0]!.bellCurve!.p25Index).toBeLessThanOrEqual(
      spreadClouds[0]!.bellCurve!.medianIndex
    );
    expect(spreadClouds[0]!.bellCurve!.medianIndex).toBeLessThanOrEqual(
      spreadClouds[0]!.bellCurve!.p75Index
    );

    // Trails default off and populate when enabled in dots mode; buffer pool reuses TypedArrays.
    replay.ensembleDisplay = 'dots';
    expect(replay.ensembleTrails).toBe(false);
    replay.ensembleTrails = true;
    const pool = createEnsembleProjectionPool();
    const withTrails = projectEnsembleClouds({
      replay,
      dark: true,
      mode: 'dots',
      pool,
      projectInto: (distance, lane, out) => {
        out.x = distance * 2;
        out.y = lane * 0.5;
      }
    });
    expect(withTrails).toHaveLength(1);
    expect(withTrails[0]!.trails).toHaveLength(4);
    expect(withTrails[0]!.alongTrack.outerPath).toBeUndefined();

    const reusedTrails = projectEnsembleClouds({
      replay,
      dark: true,
      mode: 'dots',
      pool,
      projectInto: (distance, lane, out) => {
        out.x = distance * 2;
        out.y = lane * 0.5;
      }
    });
    expect(reusedTrails[0]!.points.buffer).toBe(withTrails[0]!.points.buffer);

    // Hiding everyone leaves zero projected clouds and falls back camera leader safely.
    replay.hideAllEnsembleRunners();
    expect(replay.ensembleVisibleIndices).toEqual([]);
    expect(replay.ensembleLeader).toBeGreaterThan(610);
    expect(
      projectEnsembleClouds({
        replay,
        dark: true,
        project: (distance, lane) => ({ x: distance, y: lane })
      })
    ).toEqual([]);

    // Mode-aware projection skips unused dot arrays in spread mode and uses ensembleLeader for phase.
    replay.soloEnsembleRunner(2);
    replay.ensembleDisplay = 'spread';
    expect(replay.phase).toBe('Mid race');
    const spreadOnly = projectEnsembleClouds({
      replay,
      dark: true,
      mode: 'spread',
      project: (distance, lane) => ({ x: distance * 2, y: lane * 0.5 })
    });
    expect(spreadOnly).toHaveLength(1);
    expect(spreadOnly[0]!.points).toHaveLength(0);
    expect(spreadOnly[0]!.alongTrack.outerPath).toHaveLength(9);

    replay.ensembleDisplay = 'dots';
    const dotsOnly = projectEnsembleClouds({
      replay,
      dark: true,
      mode: 'dots',
      projectInto: (distance, lane, out) => {
        out.x = distance * 2;
        out.y = lane * 0.5;
      }
    });
    expect(dotsOnly).toHaveLength(1);
    expect(dotsOnly[0]!.points).toHaveLength(4);
    expect(dotsOnly[0]!.alongTrack.outerPath).toBeUndefined();

    // Hover spotlight propagates cleanly to projected clouds and clears on leave.
    replay.showAllEnsembleRunners();
    replay.setEnsembleHovered([1]);
    const spotlighted = projectEnsembleClouds({
      replay,
      dark: true,
      mode: 'spread',
      project: (distance, lane) => ({ x: distance * 2, y: lane * 0.5 })
    });
    expect(spotlighted.find((c) => c.index === 1)?.hovered).toBe(true);
    expect(spotlighted.find((c) => c.index === 0)?.hovered).toBe(false);
    replay.clearEnsembleHovered();
    expect(replay.ensembleHovered.size).toBe(0);

    // previewAt starts Play from the gate on first press.
    replay.previewAt(20);
    expect(replay.time).toBe(20);
    const raf = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = () => 1;
    try {
      replay.play();
      expect(replay.time).toBe(0);
      replay.pause();
    } finally {
      globalThis.requestAnimationFrame = raf;
    }
  });
});
