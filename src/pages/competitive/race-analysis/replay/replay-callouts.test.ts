import { describe, expect, it } from 'vitest';
import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
import type { HorseDiagnostics } from '@/lib/race/capture/race-diagnostics';
import { makeDemoRaces } from '@/pages/competitive/demo-races';
import { runnerCallouts, skillWindows } from './replay-callouts';

const base = makeDemoRaces(1)[0]!;

function capture(spans: HorseDiagnostics['activeSkillSpans']): ParsedRaceCapture {
  return {
    ...base,
    events: [],
    detailed: {
      engineBuild: 'test',
      seed: 1,
      replay: { data: '' },
      annotations: {
        schemaVersion: 7,
        flags: {},
        horses: [{ horseIndex: 0, spans: [], activeSkillSpans: spans }]
      }
    }
  };
}

describe('skills received from another runner', () => {
  const speedEater = 201082;
  const casterGate = 3;
  const targetGates = (1 << 0) | (1 << 5);

  const labelsAt = (race: ParsedRaceCapture, runner: number, time: number) =>
    runnerCallouts({
      capture: race,
      windows: skillWindows(race),
      frame: undefined,
      time,
      skillNames: new Map([[speedEater, 'Speed Eater']]),
      skills: true,
      modes: false
    }).get(runner) ?? [];

  it('labels each runner the skill reached as a debuff', () => {
    const recorded: ParsedRaceCapture = {
      ...base,
      events: [
        { frameTime: 26.5, type: 3, params: [casterGate, speedEater, 53999, 0, targetGates, 0] }
      ]
    };

    expect(labelsAt(recorded, 0, 27)).toMatchObject([
      { kind: 'skill', skillId: speedEater, label: 'Speed Eater', debuff: true }
    ]);
    expect(labelsAt(recorded, 5, 27)).toMatchObject([{ kind: 'skill', debuff: true }]);
    expect(labelsAt(recorded, casterGate, 27)).toMatchObject([
      { kind: 'skill', skillId: speedEater, debuff: false }
    ]);
    expect(labelsAt(recorded, 1, 27)).toEqual([]);
  });

  it('keeps the label for as long as the caster’s activation lasts in a simulated race', () => {
    const simulated: ParsedRaceCapture = {
      ...base,
      events: [
        { frameTime: 80.72, type: 3, params: [casterGate, speedEater, 0, 0, targetGates, 0] }
      ],
      detailed: {
        engineBuild: 'test',
        seed: 1,
        replay: { data: '' },
        annotations: {
          schemaVersion: 7,
          flags: {},
          horses: [
            {
              horseIndex: casterGate,
              spans: [],
              activeSkillSpans: [
                { skillId: speedEater, detailIndex: 0, startTime: 80.72, endTime: 87.38 }
              ]
            }
          ]
        }
      }
    };

    const [received] = labelsAt(simulated, 0, 85);

    expect(received).toMatchObject({ kind: 'skill', debuff: true });
    expect(received?.remaining).toBeCloseTo(2.38);
    expect(labelsAt(simulated, 0, 87.5)).toEqual([]);
  });
});

describe('whole-race skills', () => {
  const race = capture([
    { skillId: 10, detailIndex: 0, startTime: 0, endTime: 108.36 },
    { skillId: 20, detailIndex: 0, startTime: 26.2, endTime: 32.9 },
    { skillId: 30, detailIndex: 0, startTime: 40, endTime: 108.36 }
  ]);

  it('marks only skills active from the gate for longer than a timed effect', () => {
    const wholeRaceSkills = skillWindows(race)
      .filter((window) => window.runner === 0 && window.wholeRace)
      .map((window) => window.skillId);

    expect(wholeRaceSkills).toEqual([10]);
  });

  it('keeps them out of the course labels while timed skills are labelled', () => {
    const labelsAt = (time: number) =>
      runnerCallouts({
        capture: race,
        windows: skillWindows(race),
        frame: undefined,
        time,
        skillNames: new Map(),
        skills: true,
        modes: false
      }).get(0) ?? [];

    expect(labelsAt(0.5)).toEqual([]);

    const midRace = labelsAt(30);
    expect(midRace.map((callout) => callout.kind === 'skill' && callout.skillId)).toEqual([20]);
  });
});
