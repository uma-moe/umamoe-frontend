import { describe, expect, it } from 'vitest';
import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
import { umaBuildKey, type FocusedRace } from '../team/session-team-focus';
import { analyzeTeamSkills, expectedWitPassChance } from './session-skill-analysis';

function runner(overrides: Partial<RaceRunner> = {}): RaceRunner {
  return {
    index: 0,
    cardId: 100101,
    name: 'Special Week',
    isPlayer: true,
    stats: { speed: 1200, stamina: 900, power: 1000, guts: 600, wit: 900 },
    aptitudes: {},
    skillIds: [100101, 200001],
    result: { finishOrder: 1, finishTime: 120, finishDiffTime: 0, runningStyle: 2 },
    raw: { motivation: 3 },
    ...overrides
  };
}

function raceWith(r: RaceRunner, activatedIds: number[], distance = 1200): FocusedRace {
  const capture: ParsedRaceCapture = {
    source: 'api',
    fileName: 'race.json',
    raceDistance: 2400,
    track: {},
    runners: [r],
    frames: [
      {
        time: 0,
        horses: [
          {
            distance: 0,
            lanePosition: 0,
            speed: 1500,
            hp: 1000,
            temptationMode: 0,
            blockFrontHorseIndex: -1
          }
        ]
      },
      {
        time: 50,
        horses: [
          {
            distance,
            lanePosition: 0,
            speed: 1900,
            hp: 600,
            temptationMode: 0,
            blockFrontHorseIndex: -1
          }
        ]
      }
    ],
    events: activatedIds.map((skillId) => ({
      frameTime: 50,
      type: 3,
      params: [r.index, skillId]
    }))
  };

  return { raceIndex: 0, capture, focusedRunners: [r] };
}

describe('team skill analysis', () => {
  it('computes Wit activation probability using simulator thresholds first and formula fallback second', () => {
    const base = runner({ stats: { wit: 900 }, raw: { motivation: 3 } });

    expect(expectedWitPassChance({ runner: base, skillId: 200001 })).toBeCloseTo(0.9, 4);
    expect(expectedWitPassChance({ runner: base, skillId: 100101 })).toBe(1);
    expect(
      expectedWitPassChance({
        runner: base,
        skillId: 200001,
        decision: { skillId: 200001, required: true, passed: true, activated: true, threshold: 85 }
      })
    ).toBeCloseTo(0.85, 4);
    expect(
      expectedWitPassChance({
        runner: base,
        skillId: 200001,
        decision: { skillId: 200001, required: false, passed: true, activated: true }
      })
    ).toBe(1);
  });

  it('aggregates activation rate, Wit-normalized rate, timing, and Uma filtering', () => {
    const special = runner({ name: 'Special Week', cardId: 100101, skillIds: [200001, 100101] });
    const suzuka = runner({
      index: 1,
      name: 'Silence Suzuka',
      cardId: 100201,
      skillIds: [200002],
      result: { finishOrder: 3, finishTime: 121, finishDiffTime: 1, runningStyle: 1 }
    });

    const races: FocusedRace[] = [
      raceWith(special, [200001, 100101], 1000),
      raceWith(special, [100101], 1600),
      raceWith(suzuka, [200002], 400)
    ];

    const names = new Map([
      [100101, 'Shooting Star'],
      [200001, 'Corner Recovery ○'],
      [200002, 'Front Runner Corners ○']
    ]);

    const allSkills = analyzeTeamSkills(races, { skillNames: names });
    const recovery = allSkills.find((row) => row.skillId === 200001)!;

    expect(recovery.learnedRuns).toBe(2);
    expect(recovery.activatedRuns).toBe(1);
    expect(recovery.activationRate).toBeCloseTo(50, 2);
    // 1 / 0.9 across 2 runs = 55.56%
    expect(recovery.witNormalizedRate).toBeCloseTo((1 / 0.9 / 2) * 100, 2);
    expect(recovery.meanDistance).toBe(1000);

    const suzukaOnly = analyzeTeamSkills(races, {
      skillNames: names,
      umaKey: umaBuildKey(suzuka)
    });
    expect(suzukaOnly.map((row) => row.skillId)).toEqual([200002]);
  });

  it('tracks actual wit checks, wit failures, and condition misses for resimulated races', () => {
    const special = runner({ name: 'Special Week', cardId: 100101, skillIds: [200001, 100101] });
    const makeResimRace = (
      raceIndex: number,
      decisions: Array<{
        skillId: number;
        required: boolean;
        passed: boolean;
        activated: boolean;
        miss?: {
          kind: 'impossible' | 'preconditionNeverMet' | 'conditionNeverMet';
          reasons: string[];
        };
      }>,
      activatedIds: number[]
    ): FocusedRace => {
      const base = raceWith(special, activatedIds, 1000);
      base.raceIndex = raceIndex;
      base.capture.detailed = {
        engineBuild: 'test',
        seed: raceIndex + 1,
        replay: { data: '' },
        annotations: {
          schemaVersion: 7,
          flags: {},
          horses: [{ horseIndex: 0, spans: [], skillActivationDecisions: decisions }]
        }
      };
      return base;
    };

    const races = [
      makeResimRace(
        0,
        [
          { skillId: 200001, required: true, passed: true, activated: true },
          { skillId: 100101, required: false, passed: true, activated: true }
        ],
        [200001, 100101]
      ),
      makeResimRace(
        1,
        [
          { skillId: 200001, required: true, passed: false, activated: false },
          {
            skillId: 100101,
            required: false,
            passed: true,
            activated: false,
            miss: { kind: 'conditionNeverMet', reasons: [] }
          }
        ],
        []
      ),
      makeResimRace(
        2,
        [
          {
            skillId: 200001,
            required: true,
            passed: true,
            activated: false,
            miss: { kind: 'conditionNeverMet', reasons: [] }
          },
          { skillId: 100101, required: false, passed: true, activated: true }
        ],
        [100101]
      )
    ];

    const skills = analyzeTeamSkills(races, {
      skillNames: new Map([
        [200001, 'Corner Recovery ○'],
        [100101, 'Shooting Star']
      ])
    });
    const checked = skills.find((row) => row.skillId === 200001)!;
    const unique = skills.find((row) => row.skillId === 100101)!;

    expect(checked.decisions).toEqual({
      measured: 3,
      activated: 1,
      witChecked: 3,
      witFailed: 1,
      conditionFailed: 1,
      preconditionFailed: 0,
      impossible: 0
    });
    expect(unique.decisions).toEqual({
      measured: 3,
      activated: 2,
      witChecked: 0,
      witFailed: 0,
      conditionFailed: 1,
      preconditionFailed: 0,
      impossible: 0
    });
  });
});
