import { describe, expect, it } from 'vitest';
import type {
  ParsedRaceCapture,
  RaceFrame,
  RaceRunner
} from '@/lib/race/capture/race-capture-parser';
import {
  buildLiveRaceTimeline,
  formatClock,
  liveRacePhaseLabel,
  pickLiveInitialRunner,
  visibleLiveRaceEvents
} from './live-race-feed';

function makeRunner(index: number, overrides: Partial<RaceRunner> = {}): RaceRunner {
  return {
    index,
    name: `Runner ${index + 1}`,
    isPlayer: false,
    stats: {},
    aptitudes: {},
    skillIds: [],
    raw: {},
    ...overrides
  };
}

function makeFrame(
  time: number,
  horses: Array<{ distance: number; temptationMode?: number }>
): RaceFrame {
  return {
    time,
    horses: horses.map((horse) => ({
      distance: horse.distance,
      lanePosition: 0,
      speed: 1800,
      hp: 1000,
      temptationMode: horse.temptationMode ?? 0,
      blockFrontHorseIndex: -1
    }))
  };
}

function makeCapture(overrides: Partial<ParsedRaceCapture> = {}): ParsedRaceCapture {
  return {
    source: 'horseact',
    fileName: 'live.json',
    raceDistance: 1200,
    track: {},
    runners: [makeRunner(0), makeRunner(1)],
    frames: [],
    events: [],
    ...overrides
  };
}

describe('formatClock', () => {
  it('formats zero and elapsed race times without total duration', () => {
    expect(formatClock(0)).toBe('0:00.0');
    expect(formatClock(-1)).toBe('0:00.0');
    expect(formatClock(12.34)).toBe('0:12.3');
    expect(formatClock(65.09)).toBe('1:05.0');
    expect(formatClock(120)).toBe('2:00.0');
  });
});

describe('buildLiveRaceTimeline and visibleLiveRaceEvents', () => {
  it('collects skill activations, rushed onsets, phase transitions, and finish crossings chronologically', () => {
    const capture = makeCapture({
      runners: [
        makeRunner(0, {
          name: 'Alpha',
          result: {
            finishOrder: 2,
            finishTime: 12.4,
            finishTimeRaw: 12.3,
            finishDiffTime: 0.3,
            runningStyle: 1
          }
        }),
        makeRunner(1, {
          name: 'Beta',
          result: {
            finishOrder: 1,
            finishTime: 12.0,
            finishTimeRaw: 11.9,
            finishDiffTime: 0,
            runningStyle: 2
          }
        })
      ],
      frames: [
        makeFrame(0, [{ distance: 0 }, { distance: 0 }]),
        makeFrame(2, [{ distance: 210, temptationMode: 1 }, { distance: 180 }]),
        makeFrame(3, [{ distance: 320, temptationMode: 1 }, { distance: 310 }]),
        makeFrame(4, [{ distance: 450, temptationMode: 0 }, { distance: 430 }]),
        makeFrame(5, [{ distance: 560, temptationMode: 2 }, { distance: 540 }]),
        makeFrame(8, [{ distance: 810 }, { distance: 820 }]),
        makeFrame(10, [{ distance: 990 }, { distance: 1020 }]),
        makeFrame(12, [{ distance: 1180 }, { distance: 1205 }]),
        makeFrame(12.5, [{ distance: 1210 }, { distance: 1250 }])
      ],
      events: [
        { frameTime: 1.5, type: 3, params: [0, 1001] },
        { frameTime: 9.2, type: 3, params: [1, 9999] },
        { frameTime: 0.5, type: 1, params: [0, 7777] }
      ]
    });

    const skillNames = new Map<number, string>([[1001, 'Leading Spirit']]);
    const timeline = buildLiveRaceTimeline(capture, { skillNames, distanceMax: 1200 });

    const summary = timeline.map((event) => ({
      time: event.time,
      kind: event.kind,
      title: event.title,
      gate: event.gate
    }));

    expect(summary).toEqual([
      { time: 1.5, kind: 'skill', title: 'Leading Spirit', gate: 1 },
      { time: 2, kind: 'phase', title: 'Mid-race', gate: undefined },
      { time: 2, kind: 'rushed', title: 'Rushed', gate: 1 },
      { time: 5, kind: 'rushed', title: 'Rushed', gate: 1 },
      { time: 8, kind: 'phase', title: 'Late-race', gate: undefined },
      { time: 9.2, kind: 'skill', title: 'Skill #9999', gate: 2 },
      { time: 10, kind: 'phase', title: 'Final stretch', gate: undefined },
      { time: 11.9, kind: 'finish', title: 'Finished 1st', gate: 2 },
      { time: 12.3, kind: 'finish', title: 'Finished 2nd', gate: 1 }
    ]);
  });

  it('never leaks future events past currentTime and returns visible events newest-first', () => {
    const capture = makeCapture({
      runners: [
        makeRunner(0, {
          name: 'Alpha',
          result: {
            finishOrder: 1,
            finishTime: 12,
            finishDiffTime: 0,
            runningStyle: 1
          }
        }),
        makeRunner(1, { name: 'Beta' })
      ],
      frames: [
        makeFrame(0, [{ distance: 0 }, { distance: 0 }]),
        makeFrame(2, [{ distance: 250 }, { distance: 200 }]),
        makeFrame(8, [{ distance: 820 }, { distance: 800 }]),
        makeFrame(10, [{ distance: 1020 }, { distance: 1000 }]),
        makeFrame(12, [{ distance: 1210 }, { distance: 1200 }])
      ],
      events: [
        { frameTime: 1.2, type: 3, params: [0, 100] },
        { frameTime: 8.5, type: 3, params: [1, 200] }
      ]
    });

    const timeline = buildLiveRaceTimeline(capture, {
      skillNames: new Map([
        [100, 'Start Dash'],
        [200, 'Late Charge']
      ]),
      distanceMax: 1200
    });

    expect(visibleLiveRaceEvents(timeline, 0)).toEqual([]);

    const atMid = visibleLiveRaceEvents(timeline, 2);
    expect(atMid.every((event) => event.time <= 2)).toBe(true);
    expect(atMid.map((event) => event.title)).toEqual(['Mid-race', 'Start Dash']);

    const justBeforeFinish = visibleLiveRaceEvents(timeline, 11.99);
    expect(justBeforeFinish.some((event) => event.kind === 'finish')).toBe(false);
    expect(justBeforeFinish[0]?.title).toBe('Final stretch');

    const atFinish = visibleLiveRaceEvents(timeline, 12);
    expect(atFinish[0]?.kind).toBe('finish');
    expect(atFinish[0]?.title).toBe('Finished 1st');
    expect(atFinish[1]?.kind).toBe('finish');
  });

  it('uses the first frame crossing distanceMax when no recorded finish time is present', () => {
    const capture = makeCapture({
      runners: [makeRunner(0, { name: 'Alpha' }), makeRunner(1, { name: 'Beta' })],
      frames: [
        makeFrame(0, [{ distance: 0 }, { distance: 0 }]),
        makeFrame(10.5, [{ distance: 1190 }, { distance: 1200 }]),
        makeFrame(10.8, [{ distance: 1202 }, { distance: 1230 }])
      ]
    });

    const timeline = buildLiveRaceTimeline(capture, { skillNames: new Map(), distanceMax: 1200 });
    const finishes = timeline.filter((event) => event.kind === 'finish');

    expect(finishes.map((event) => ({ runner: event.runnerName, time: event.time }))).toEqual([
      { runner: 'Beta', time: 10.5 },
      { runner: 'Alpha', time: 10.8 }
    ]);
  });
});

describe('liveRacePhaseLabel', () => {
  it('returns the right label for each race stage', () => {
    expect(liveRacePhaseLabel(0, 1200, false)).toBe('At gate');
    expect(liveRacePhaseLabel(50, 1200, false)).toBe('Opening');
    expect(liveRacePhaseLabel(200, 1200, false)).toBe('Mid-race');
    expect(liveRacePhaseLabel(800, 1200, false)).toBe('Late-race');
    expect(liveRacePhaseLabel(1000, 1200, false)).toBe('Final stretch');
    expect(liveRacePhaseLabel(1200, 1200, true)).toBe('Finished');
  });
});

describe('pickLiveInitialRunner', () => {
  it('selects the first player runner in gate order, ignoring finish order', () => {
    const capture = makeCapture({
      runners: [
        makeRunner(3, {
          isPlayer: true,
          result: { finishOrder: 1, finishTime: 60, finishDiffTime: 0, runningStyle: 1 }
        }),
        makeRunner(1, {
          isPlayer: true,
          result: { finishOrder: 9, finishTime: 63, finishDiffTime: 3, runningStyle: 4 }
        }),
        makeRunner(0, {
          isPlayer: false,
          result: { finishOrder: 2, finishTime: 60.5, finishDiffTime: 0.5, runningStyle: 2 }
        })
      ]
    });

    expect(pickLiveInitialRunner(capture)).toBe('1');
  });

  it('defaults to Gate 1 when no runner is marked as player', () => {
    const capture = makeCapture({
      runners: [makeRunner(2, { isPlayer: false }), makeRunner(0, { isPlayer: false })]
    });

    expect(pickLiveInitialRunner(capture)).toBe('0');
  });
});
