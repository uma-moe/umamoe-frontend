import { describe, expect, it } from 'vitest';
import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
import { buildSessionHpChart } from './session-uma-hp-band';
import type { UmaRun } from './session-uma-records';

function makeRunner(): RaceRunner {
  return {
    index: 0,
    name: 'Agnes Digital',
    isPlayer: true,
    stats: {},
    aptitudes: {},
    skillIds: [],
    raw: {}
  };
}

function makeFrame(distance: number, speed: number, hp: number) {
  return {
    distance,
    speed,
    lanePosition: 0,
    hp,
    temptationMode: 0,
    blockFrontHorseIndex: -1
  };
}

function makeCapture(raceDistance: number, finishHp: number): ParsedRaceCapture {
  const runner = makeRunner();
  return {
    source: 'api',
    fileName: 'race.json',
    raceDistance,
    runners: [runner],
    track: {},
    events: [{ frameTime: 50, type: 3, params: [0, 200351] }],
    frames: [
      { time: 0, horses: [makeFrame(0, 15, 2000)] },
      { time: 50, horses: [makeFrame(raceDistance / 2, 20, 1000 + finishHp / 2)] },
      { time: 100, horses: [makeFrame(raceDistance, 22, finishHp)] }
    ]
  };
}

function makeRun(raceIndex: number, finishHp: number, hpEvents: UmaRun['hpEvents'] = []): UmaRun {
  return {
    raceIndex,
    fileName: `race-${raceIndex}.json`,
    runner: makeRunner(),
    finishOrder: 1,
    finishHp,
    rushed: false,
    dueled: false,
    spotStruggle: false,
    dodgingDangerEarly: false,
    hpEvents
  };
}

describe('buildSessionHpChart', () => {
  it('samples replay frames into p10, p50, and p90 HP bands across runs', () => {
    const captures = [makeCapture(1600, 0), makeCapture(1600, 200), makeCapture(1600, 400)];
    const races = captures.map((capture, raceIndex) => ({
      raceIndex,
      capture,
      focusedRunners: capture.runners
    }));
    const runs = [makeRun(0, 0), makeRun(1, 200), makeRun(2, 400)];

    const result = buildSessionHpChart(runs, races, 1600);

    expect(result).toBeDefined();
    expect(result!.distance).toBe(1600);
    expect(result!.band.distance_m[0]).toBe(0);
    expect(result!.band.distance_m.at(-1)).toBe(1600);
    expect(result!.band.p50[0]).toBeCloseTo(2000, 1);
    expect(result!.band.p50.at(-1)).toBeCloseTo(200, 1);
    expect(result!.band.p10.at(-1)).toBeLessThan(result!.band.p50.at(-1)!);
    expect(result!.band.p90.at(-1)).toBeGreaterThan(result!.band.p50.at(-1)!);
  });

  it('places owned recovery skill pins at their median activation distance', () => {
    const captures = [makeCapture(1600, 200), makeCapture(1600, 300)];
    const races = captures.map((capture, raceIndex) => ({
      raceIndex,
      capture,
      focusedRunners: capture.runners
    }));
    const recovery = {
      skillId: 200351,
      name: 'Swinging Maestro',
      kind: 'recovery' as const,
      timing: 'pre-late' as const
    };
    const runs = [makeRun(0, 200, [recovery]), makeRun(1, 300, [recovery])];

    const result = buildSessionHpChart(runs, races, 1600);

    expect(result?.events).toEqual([
      {
        kind: 'recovery',
        source: 'owned',
        label: 'Swinging Maestro',
        detail: '2/2 runs',
        at: 800
      }
    ]);
  });

  it('returns undefined when there are no runs', () => {
    expect(buildSessionHpChart([], [], 1600)).toBeUndefined();
  });
});
