import { describe, expect, it } from 'vitest';
import { createSimulatorUma, type SimulatorUma } from '../../simulator-uma';
import type { MonteCarloResult } from '../../simulator-repository';
import type { ReportDiagnostic, SimulationReport } from '../simulation-report';
import { fieldKpis, fieldRows, formatShare, runnerMood } from './field-overview';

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
  spurt_start_m: 1500,
  spurt_target_speed_mps: 20,
  spurt_acceleration_seconds: 1,
  exhausted_at: null,
  rng_cursor: 0,
  hp_applications: [],
  ...overrides
});

/**
 * Four races between three runners on a 2,000 m course. Runner 1 wins three and is second once; runner 0 wins one;
 * runner 2 is always last. Runner 0 is rushed for 4 s in two races and runs out of HP in one.
 */
function batch(): MonteCarloResult {
  const report: SimulationReport = {
    version: 1,
    clock: 'simulation_elapsed',
    units: [],
    samples: 4,
    distance_m: [0, DISTANCE],
    elapsed_seconds: [0, 1],
    runners: [0, 1, 2].map((source) => ({
      source_input_index: source,
      distance: [],
      elapsed: [],
      representative_runs: [0, 1, 2],
      diagnostics:
        source === 0
          ? [
              diagnostic({ rushed_seconds: 4 }),
              diagnostic({ rushed_seconds: 4 }),
              diagnostic({ exhausted_at: [100, 1800] }),
              diagnostic()
            ]
          : [0, 1, 2, 3].map(() => diagnostic({ spurt_target_speed_mps: 22 }))
    })),
    crossing_times: [],
    spatial: [],
    spatial_coverage: 0
  };

  return {
    schema_version: 5,
    engine_build: 'test',
    runs: 4,
    seeds: [1, 2, 3, 4],
    finish_order: [
      [1, 0, 2],
      [1, 0, 2],
      [1, 0, 2],
      [0, 1, 2]
    ],
    finish_times: [
      [120.5, 120, 125],
      [120.5, 120, 125],
      [120.5, 120, 125],
      [120, 120.5, 125]
    ],
    final_hp: [
      [100, 200, 300],
      [100, 200, 300],
      [0, 200, 300],
      [100, 200, 300]
    ],
    last_spurt_decisions: [
      [1, 1, 1],
      [1, 1, 1],
      [2, 1, 1],
      [1, 1, 1]
    ],
    report
  } as MonteCarloResult;
}

function runner(name: string, teamId?: number): SimulatorUma {
  return { ...createSimulatorUma(name), teamId };
}

const teamLabel = (teamId: number) => 'Team ' + teamId;
const teamColor = (teamId: number) => '#00000' + teamId;

describe('formatShare', () => {
  it('keeps one decimal only where a whole percent would hide a small share', () => {
    expect(formatShare(28)).toBe('28%');
    expect(formatShare(8)).toBe('8.0%');
    expect(formatShare(0)).toBe('0%');
    expect(formatShare(100)).toBe('100%');
  });
});

describe('runnerMood', () => {
  const GREAT = 5,
    NORMAL = 3;

  it('is the mood she was entered with when the batch drew none', () => {
    expect(runnerMood(batch(), 0, GREAT)).toBe(GREAT);
  });

  it('is the drawn mood when every race gave her the same one', () => {
    const result = { ...batch(), moods: [0, 1, 2, 3].map(() => [NORMAL, GREAT, GREAT]) };

    expect(runnerMood(result, 0, GREAT)).toBe(NORMAL);
  });

  it('is unknown when her mood changed from race to race', () => {
    const result = {
      ...batch(),
      moods: [
        [NORMAL, GREAT, GREAT],
        [GREAT, GREAT, GREAT]
      ]
    };

    expect(runnerMood(result, 0, GREAT)).toBeUndefined();
  });
});

describe('fieldRows', () => {
  it('lists every runner with most wins first', () => {
    const rows = fieldRows(batch(), 3);

    expect(rows.map((row) => row.source)).toEqual([1, 0, 2]);
    expect(rows.map((row) => row.winRate)).toEqual([75, 25, 0]);
  });

  it('counts the races finished in each place', () => {
    const [favourite, , last] = fieldRows(batch(), 3);

    expect(favourite!.places).toEqual([3, 1, 0]);
    expect(favourite!.averagePlace).toBe(1.25);
    expect(last!.places).toEqual([0, 0, 4]);
    expect(last!.top3).toBe(100);
  });

  it('measures each typical finish from the fastest typical finish', () => {
    const [favourite, , last] = fieldRows(batch(), 3);

    expect(favourite!.secondsBehind).toBe(0);
    expect(last!.secondsBehind).toBe(5);
  });

  it('carries the spurt, HP and race behaviour of each runner', () => {
    const rows = fieldRows(batch(), 3);
    const rushedRunner = rows.find((row) => row.source === 0)!;

    expect(rushedRunner.outcome.fullSpurtRate).toBe(75);
    expect(rushedRunner.outcome.exhaustedRate).toBe(25);
    expect(rushedRunner.spurtSpeed).toBe(20);
    expect(rushedRunner.behaviour).toMatchObject({ rushed: 50, rushedFor: 4, blocked: 0 });
  });

  it('counts late starts and how long her duels last', () => {
    const result = batch();
    const diagnostics = result.report!.runners[0]!.diagnostics;
    diagnostics[0] = { ...diagnostics[0]!, start_delay_seconds: 0.09, duel_seconds: 3 };

    const behaviour = fieldRows(result, 3).find((row) => row.source === 0)!.behaviour!;

    expect(behaviour).toMatchObject({ lateStarts: 25, duels: 25, duelFor: 3 });
  });

  it('leaves behaviour out when the batch collected no diagnostics', () => {
    const withoutReport = { ...batch(), report: undefined };
    const rows = fieldRows(withoutReport, 3);

    expect(rows.every((row) => row.behaviour === undefined)).toBe(true);
    expect(rows[0]!.spurtSpeed).toBeUndefined();
  });
});

describe('fieldKpis', () => {
  it('leads a field without teams with its favourite, her rival and how the field holds up', () => {
    const result = batch();
    const umas = [runner('Alpha'), runner('Bravo'), runner('Charlie')];
    const rows = fieldRows(result, umas.length);

    const kpis = fieldKpis({ rows, result, umas, teamLabel, teamColor });

    expect(kpis.map((kpi) => kpi.id)).toEqual(['favourite', 'rival', 'full-spurt', 'hp-lasts']);
    expect(kpis[0]).toMatchObject({ value: '75%', subjects: [{ text: 'Bravo' }] });
    expect(kpis[1]).toMatchObject({ value: '25%', detail: 'ahead of Bravo in 25%' });
    expect(kpis[2]!.detail).toBe('2 of 3 runners at 95% or more');
  });

  it('leads a field with teams with each team’s win rate against the even share', () => {
    const result = batch();
    const umas = [runner('Alpha', 1), runner('Bravo', 2), runner('Charlie', 2)];
    const rows = fieldRows(result, umas.length);

    const kpis = fieldKpis({ rows, result, umas, teamLabel, teamColor });

    expect(kpis.map((kpi) => kpi.id)).toEqual(['team-2', 'team-1', 'favourite']);
    expect(kpis[0]).toMatchObject({
      label: 'Team 2 won',
      value: '75%',
      color: '#000002',
      tone: 'over',
      detail: '3 of 4 races'
    });
    expect(kpis[0]!.subjects?.map((subject) => subject.text)).toEqual(['Bravo', 'Charlie']);
    expect(kpis[1]).toMatchObject({ value: '25%', tone: 'under' });
  });
});
