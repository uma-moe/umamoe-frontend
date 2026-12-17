import { describe, expect, it } from 'vitest';
import { createSimulatorUma, type SimulatorUma } from '../../simulator-uma';
import type { MonteCarloResult } from '../../simulator-repository';
import { simulatorRaceHistory } from '../replay/race-history';
import type { ReportDiagnostic, SimulationReport } from '../simulation-report';
import { runnerSheet, runnerSkillRows, simulatorRunner } from './runner-records';

const DISTANCE = 2000;

const diagnostic = (overrides: Partial<ReportDiagnostic> = {}): ReportDiagnostic => ({
  start_delay_seconds: 0.05,
  gate: 1,
  start_dash_end_seconds: 1,
  mid_place: 2,
  late_place: 1,
  blocked_seconds: 0,
  rushed_seconds: 0,
  downhill_seconds: 0,
  spot_struggle_seconds: 0,
  duel_seconds: 0,
  mode_seconds_by_phase: [],
  spurt_start_m: 1400,
  spurt_target_speed_mps: 20,
  full_spurt_target_speed_mps: 21,
  spurt_acceleration_seconds: 1,
  exhausted_at: null,
  rng_cursor: 0,
  hp_applications: [],
  ...overrides
});

const recovery = { time: 30, skillId: 201, casterHorseIndex: 0, targetHorseIndex: 0 };

/**
 * Three races between two runners on a 2,000 m course. Runner 0 wins the first two. In race 0 she spurts fully, in
 * race 1 she spurts late after a recovery before the late race and a drain in it, and in race 2 she runs out of HP
 * 200 m before the finish without spurting.
 */
function batch(): MonteCarloResult {
  const report: SimulationReport = {
    version: 1,
    clock: 'simulation_elapsed',
    units: [],
    samples: 3,
    distance_m: [0, DISTANCE],
    elapsed_seconds: [0, 1],
    runners: [0, 1].map((source) => ({
      source_input_index: source,
      distance: [],
      elapsed: [],
      representative_runs: [0, 1, 2],
      diagnostics:
        source === 0
          ? [
              diagnostic({ duel_seconds: 3, spot_struggle_seconds: 3.2 }),
              diagnostic({
                rushed_seconds: 4,
                hp_applications: [
                  { ...recovery, requestedHpDelta: 150, appliedHpDelta: 150 },
                  {
                    ...recovery,
                    time: 90,
                    skillId: 301,
                    requestedHpDelta: -60,
                    appliedHpDelta: -60
                  }
                ]
              }),
              diagnostic({ exhausted_at: [110, 1800] })
            ]
          : [diagnostic(), diagnostic(), diagnostic()]
    })),
    crossing_times: [],
    spatial: [],
    spatial_coverage: 0
  };

  return {
    schema_version: 5,
    engine_build: 'test',
    runs: 3,
    seeds: [11, 12, 13],
    finish_order: [
      [0, 1],
      [0, 1],
      [1, 0]
    ],
    finish_times: [
      [120, 121],
      [120.5, 121],
      [123, 121]
    ],
    final_hp: [
      [100, 200],
      [40, 200],
      [0, 200]
    ],
    max_hp: [
      [2000, 2100],
      [2000, 2100],
      [2000, 2100]
    ],
    last_spurt_decisions: [
      [1, 1],
      [2, 1],
      [4, 1]
    ],
    spurt_calculation_results: [
      [[1], [1]],
      [[2], [1]],
      [[4], [1]]
    ],
    spurt_calculation_times: [
      [[80], [80]],
      [[80], [80]],
      [[80], [80]]
    ],
    spurt_calculation_distances: [
      [[1333], [1333]],
      [[1333], [1333]],
      [[1333], [1333]]
    ],
    check_hp: [
      [[900], [1000]],
      [[700], [1000]],
      [[300], [1000]]
    ],
    full_spurt_need_hp: [
      [[800], [800]],
      [[800], [800]],
      [[800], [800]]
    ],
    skill_procs: [
      { activations: [[0, 201, 0, 0, 30, 600, 2, 1]] },
      {
        activations: [
          [0, 201, 0, 0, 30, 640, 2, 1],
          [0, 201, 0, 0, 60, 1200, 2, 1]
        ]
      },
      { activations: [] }
    ],
    report
  } as unknown as MonteCarloResult;
}

function runner(name: string, teamId?: number): SimulatorUma {
  const uma = createSimulatorUma(name);
  return { ...uma, teamId, skills: [{ skillId: 201, level: 1 }] } as SimulatorUma;
}

const skillName = (skillId: number) => 'Skill ' + skillId;

function sheetFor(source: number) {
  const umas = [runner('Alpha'), runner('Bravo')];
  return runnerSheet({ result: batch(), umas, distance: DISTANCE, skillName }, source);
}

describe('runnerSheet', () => {
  it('reads every sampled race as one run of the runner', () => {
    const { record, maxHp } = sheetFor(0);

    expect(record).toMatchObject({ key: '0', name: 'Alpha' });
    expect(record.runs.map((run) => run.raceIndex)).toEqual([0, 1, 2]);
    expect(record.runs.map((run) => run.finishOrder)).toEqual([1, 1, 2]);
    expect(record.runs.map((run) => run.finishTime)).toEqual([120, 120.5, 123]);
    expect(maxHp).toEqual([2000, 2000, 2000]);
  });

  it('names the last spurt as the session does and measures its delay from the check', () => {
    const [full, late, none] = sheetFor(0).record.runs;

    expect(full).toMatchObject({ spurt: 'full', spurtDelay: 0, spareHp: 100 });
    expect(late).toMatchObject({ spurt: 'short', spurtDelay: 67, spurtSpeedReduction: 1 });
    expect(none).toMatchObject({ spurt: 'none', spareHp: -500 });
  });

  it('measures how far before the finish HP ran out', () => {
    const [survived, , exhausted] = sheetFor(0).record.runs;

    expect(survived!.exhaustedBeforeFinish).toBeUndefined();
    expect(survived!.finishHpPercent).toBe(5);
    expect(exhausted!.exhaustedBeforeFinish).toBe(200);
  });

  it('keeps the measured spot struggle time for each race, including zero', () => {
    const [active, inactive] = sheetFor(0).record.runs;

    expect(active).toMatchObject({ spotStruggle: true, spotStruggleSeconds: 3.2 });
    expect(inactive).toMatchObject({ spotStruggle: false, spotStruggleSeconds: 0 });
  });

  it('carries each race’s states and the HP skills that hit her, timed against the late race', () => {
    const [dueled, rushed] = sheetFor(0).record.runs;

    expect(dueled).toMatchObject({ dueled: true, duelSeconds: 3, rushed: false });
    expect(rushed).toMatchObject({ rushed: true, rushedSeconds: 4, dueled: false });
    expect(rushed!.hpEvents).toEqual([
      { skillId: 201, name: 'Skill 201', timing: 'pre-late', kind: 'recovery', hpDelta: 150 },
      { skillId: 301, name: 'Skill 301', timing: 'late', kind: 'drain', hpDelta: -60 }
    ]);
  });
});

describe('runnerSkillRows', () => {
  it('counts the races each learned skill activated in and where', () => {
    const result = batch();
    const uma = runner('Alpha');

    const [row] = runnerSkillRows({
      result,
      source: 0,
      runner: simulatorRunner(uma, 0),
      skillName
    });

    expect(row).toMatchObject({
      skillId: 201,
      name: 'Skill 201',
      learnedRuns: 3,
      activatedRuns: 2,
      totalActivations: 3,
      doubleProcRuns: 1,
      winsActive: 2,
      winsInactive: 0,
      runsInactive: 1
    });
    expect(row!.activationRate).toBeCloseTo(66.67, 1);
    expect(row!.meanDistance).toBeCloseTo((600 + 640 + 1200) / 3);
  });

  it('leaves the miss reasons unmeasured when the simulator reports no Wit lottery', () => {
    const [row] = runnerSkillRows({
      result: batch(),
      source: 0,
      runner: simulatorRunner(runner('Alpha'), 0),
      skillName
    });

    expect(row!.decisions.measured).toBe(0);
  });

  it('splits the silent races into lost Wit rolls and unmet conditions', () => {
    const result = batch();
    const rolledThreeLostOne: [number, number, number] = [201, 3, 1];
    result.report!.runners[0]!.skill_lotteries = [rolledThreeLostOne];

    const [row] = runnerSkillRows({
      result,
      source: 0,
      runner: simulatorRunner(runner('Alpha'), 0),
      skillName
    });

    expect(row!.decisions).toEqual({
      measured: 3,
      activated: 2,
      witChecked: 3,
      witFailed: 1,
      conditionFailed: 0,
      preconditionFailed: 0,
      impossible: 0
    });
  });

  it('counts every silent race of a skill that never rolls as an unmet condition', () => {
    const result = batch();
    result.report!.runners[0]!.skill_lotteries = [];

    const [row] = runnerSkillRows({
      result,
      source: 0,
      runner: simulatorRunner(runner('Alpha'), 0),
      skillName
    });

    expect(row!.decisions).toMatchObject({
      measured: 3,
      witChecked: 0,
      witFailed: 0,
      conditionFailed: 1
    });
  });
});

const teamColor = (teamId: number) => 'team-' + teamId;

describe('simulatorRaceHistory', () => {
  it('lists each race with every runner’s finish and leads with the followed runner', () => {
    const umas = [runner('Alpha'), runner('Bravo')];

    const history = simulatorRaceHistory({ result: batch(), umas, followed: 1, teamColor });

    expect(history).toHaveLength(3);
    expect(history[2]!.capture.randomSeed).toBe(13);
    expect(history[2]!.capture.runners.map((entry) => entry.result?.finishOrder)).toEqual([2, 1]);
    expect(history[0]!.focusedRunners.map((entry) => entry.name)).toEqual(['Bravo']);
  });

  it('leads with the followed runner’s whole team when the field has teams', () => {
    const umas = [runner('Alpha', 1), runner('Bravo', 2), runner('Charlie', 1)];
    const result = {
      ...batch(),
      finish_order: [[0, 1, 2]],
      finish_times: [[120, 121, 122]],
      runs: 1
    };

    const [race] = simulatorRaceHistory({ result, umas, followed: 0, teamColor });

    expect(race!.focusedRunners.map((entry) => entry.name)).toEqual(['Alpha', 'Charlie']);
    expect(race!.capture.runners.map((entry) => entry.raw.team_color)).toEqual([
      'team-1',
      'team-2',
      'team-1'
    ]);
  });
});
