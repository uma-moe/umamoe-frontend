import { describe, expect, it } from 'vitest';
import type { MonteCarloResult } from '../simulator-repository';
import { detailBatch, detailedRuns } from './detail-batch';
import type { SimulationReport } from './simulation-report';

/** Four races between two runners, with skill procs for the first `detailed` of them. */
function batch(detailed: number): MonteCarloResult {
  const races = [0, 1, 2, 3];

  return {
    schema_version: 5,
    engine_build: 'test',
    runs: races.length,
    seeds: races.map((race) => 100 + race),
    gates: races.map(() => [1, 2]),
    finish_order: races.map((race) => (race % 2 === 0 ? [0, 1] : [1, 0])),
    finish_times: races.map((race) => [100 + race, 101]),
    final_hp: races.map(() => [10, 20]),
    max_hp: races.slice(0, detailed).map(() => [2000, 2100]),
    skill_procs: races.slice(0, detailed).map(() => ({ activations: [], effects: [] }))
  };
}

describe('detailedRuns', () => {
  it('is the whole batch when every race carries detail', () => {
    expect(detailedRuns(batch(4))).toBe(4);
  });

  it('is the races the skill procs cover', () => {
    expect(detailedRuns(batch(2))).toBe(2);
  });

  it('follows the report where there is one', () => {
    const result = { ...batch(2), report: { samples: 3 } as SimulationReport };

    expect(detailedRuns(result)).toBe(3);
  });

  it('is the whole batch when it collected no detail at all', () => {
    const { skill_procs: _procs, ...outcomesOnly } = batch(4);

    expect(detailedRuns(outcomesOnly)).toBe(4);
  });
});

describe('detailBatch', () => {
  it('returns a fully detailed batch as it is', () => {
    const result = batch(4);

    expect(detailBatch(result)).toBe(result);
  });

  it('cuts every per-race list to the detailed races', () => {
    const detail = detailBatch(batch(2));

    expect(detail.runs).toBe(2);
    expect(detail.seeds).toEqual([100, 101]);
    expect(detail.gates).toHaveLength(2);
    expect(detail.finish_order).toEqual([
      [0, 1],
      [1, 0]
    ]);
    expect(detail.finish_times).toHaveLength(2);
    expect(detail.final_hp).toHaveLength(2);
    expect(detail.max_hp).toHaveLength(2);
    expect(detail.skill_procs).toHaveLength(2);
  });

  it('leaves the lists a batch does not have unset', () => {
    const detail = detailBatch(batch(2));

    expect(detail.moods).toBeUndefined();
    expect(detail.check_hp).toBeUndefined();
  });
});
