import { describe, expect, it } from 'vitest';
import type { ParsedRaceCapture, RaceEvent, RaceRunner } from './race-capture-parser';
import { receivedSkills } from './received-skills';

const RUNNER_COUNT = 9;

function capture(events: RaceEvent[]): ParsedRaceCapture {
  const runners = Array.from({ length: RUNNER_COUNT }, (_, index): RaceRunner => ({
    index,
    name: 'Runner ' + (index + 1),
    isPlayer: false,
    stats: {},
    aptitudes: {},
    skillIds: [],
    raw: {}
  }));

  return { source: 'api', fileName: 'race.json', track: {}, runners, frames: [], events };
}

const skill = (frameTime: number, params: number[]): RaceEvent => ({ frameTime, type: 3, params });

describe('received skills', () => {
  it('lists every other runner in the target mask of a skill', () => {
    const speedEater = 201082;
    const gatesOneSixAndEight = 0b10100001;
    const race = capture([skill(26.57, [3, speedEater, 53999, 0, gatesOneSixAndEight, 0])]);

    expect(receivedSkills(race)).toEqual([
      { time: 26.57, skillId: speedEater, casterIndex: 3, targetIndex: 0 },
      { time: 26.57, skillId: speedEater, casterIndex: 3, targetIndex: 5 },
      { time: 26.57, skillId: speedEater, casterIndex: 3, targetIndex: 7 }
    ]);
  });

  it('leaves out a skill that only reached its own runner', () => {
    const ownGate = 0b1000;
    const race = capture([
      skill(6.19, [3, 201072, 43199, 0, ownGate, 0]),
      skill(0, [3, 200161, -1, 0, 0, 0])
    ]);

    expect(receivedSkills(race)).toEqual([]);
  });

  it('skips the caster when a skill reached her and others', () => {
    const casterAndGateTwo = 0b1010;
    const race = capture([skill(12, [3, 200001, 0, 0, casterAndGateTwo, 0])]);

    expect(receivedSkills(race).map((received) => received.targetIndex)).toEqual([1]);
  });

  it('ignores other events, short skill events and gates outside the field', () => {
    const gateBeyondTheField = 1 << RUNNER_COUNT;
    const race = capture([
      { frameTime: 4, type: 4, params: [3, 200001, 0, 0, 0b1, 0] },
      skill(5, [3, 200001]),
      skill(6, [3, 200001, 0, 0, gateBeyondTheField, 0]),
      skill(7, [RUNNER_COUNT, 200001, 0, 0, 0b1, 0])
    ]);

    expect(receivedSkills(race)).toEqual([]);
  });
});
