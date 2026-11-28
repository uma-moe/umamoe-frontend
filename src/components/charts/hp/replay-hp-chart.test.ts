import { describe, expect, it } from 'vitest';
import type { ParsedRaceCapture, RaceHorseFrame } from '@/lib/race/capture/race-capture-parser';
import {
  aggregateSessionModeEvents,
  buildSingleRaceHpChart,
  extractReplayModeIntervals
} from './replay-hp-chart';

function frame(distance: number, hp: number, temptationMode = 0): RaceHorseFrame {
  return {
    distance,
    hp,
    lanePosition: 0,
    speed: 2000,
    temptationMode,
    blockFrontHorseIndex: -1
  };
}

function makeDetailedCapture(): ParsedRaceCapture {
  return {
    source: 'api',
    fileName: 'race.json',
    raceDistance: 2000,
    runners: [
      {
        index: 0,
        name: 'Oguri Cap',
        isPlayer: true,
        stats: {},
        aptitudes: {},
        skillIds: [200351],
        result: { finishOrder: 1, finishTime: 100, finishDiffTime: 0, runningStyle: 2 },
        raw: {}
      }
    ],
    track: {},
    events: [],
    frames: [
      { time: 0, horses: [frame(0, 2400)] },
      { time: 20, horses: [frame(400, 2000)] },
      { time: 40, horses: [frame(800, 1600)] },
      { time: 60, horses: [frame(1200, 1250)] },
      { time: 80, horses: [frame(1600, 650)] },
      { time: 100, horses: [frame(2000, 150)] }
    ],
    detailed: {
      engineBuild: 'test',
      seed: 1,
      replay: { data: '' },
      annotations: {
        schemaVersion: 7,
        flags: { downhill: 1, dueling: 2, positionKeepPaceDown: 4 },
        horses: [
          {
            horseIndex: 0,
            startHp: 2400,
            finalHp: 150,
            maxHp: 2400,
            spans: [
              { startTime: 20, endTime: 35, mask: 1, phase: 1 },
              { startTime: 82, endTime: 96, mask: 2, phase: 3 }
            ],
            temptationSpans: [{ startTime: 10, endTime: 18, mode: 1 }],
            hpSkillApplications: [
              {
                time: 45,
                skillId: 200351,
                casterHorseIndex: 0,
                targetHorseIndex: 0,
                requestedHpDelta: 132,
                appliedHpDelta: 132
              }
            ],
            lastSpurtDecision: {
              result: 'True',
              time: 66.7,
              checkDistance: 1334,
              checkHp: 1050,
              fullSpurtNeedHp: 980,
              fullSpurtTargetSpeed: 23.5,
              selectedStartDistance: 1334,
              selectedTargetSpeed: 23.5,
              calculationCount: 1,
              delayPenalty: false,
              speedPenalty: false
            }
          }
        ]
      }
    }
  };
}

describe('replay HP chart extraction', () => {
  it('extracts downhill, duel, rushed mode bars and recovery pins for a single race', () => {
    const capture = makeDetailedCapture();
    const chart = buildSingleRaceHpChart({
      capture,
      index: 0,
      distance: 2000,
      skillNames: new Map([[200351, 'Swinging Maestro']])
    });

    expect(chart).toBeDefined();
    expect(chart!.decision).toMatchObject({ at: 1334, check: 1050, need: 980 });

    const modeLabels = chart!.events.filter((e) => e.kind === 'mode').map((e) => e.label);
    expect(modeLabels).toEqual(['Rushed', 'Downhill', 'Duel']);

    const recovery = chart!.events.find((e) => e.kind === 'recovery');
    expect(recovery).toMatchObject({
      label: 'Swinging Maestro',
      hpDelta: 132,
      at: 900
    });
  });

  it('keeps separate downhill hills as distinct clustered mode bars across multi-race runs', () => {
    const events = aggregateSessionModeEvents(
      [
        {
          runIndex: 0,
          intervals: [
            { modeKey: 'downhill', label: 'Downhill', start: 400, end: 650 },
            { modeKey: 'downhill', label: 'Downhill', start: 1300, end: 1550 }
          ]
        },
        {
          runIndex: 1,
          intervals: [{ modeKey: 'downhill', label: 'Downhill', start: 420, end: 670 }]
        }
      ],
      2,
      2000
    );

    expect(events).toHaveLength(2);
    expect(events.map((e) => e.label)).toEqual(['Downhill 100%', 'Downhill 50%']);
    expect(events[0]!.at).toBeCloseTo(410);
    expect(events[1]!.at).toBeCloseTo(1300);
  });

  it('falls back to recorded temptation frames when detailed annotations are absent', () => {
    const capture = makeDetailedCapture();
    capture.detailed = undefined;
    capture.frames[1]!.horses[0]!.temptationMode = 1;
    capture.frames[2]!.horses[0]!.temptationMode = 1;

    const intervals = extractReplayModeIntervals(capture, 0, 2000);
    expect(intervals).toEqual([{ modeKey: 'rushed', label: 'Rushed', start: 400, end: 1200 }]);
  });
});
