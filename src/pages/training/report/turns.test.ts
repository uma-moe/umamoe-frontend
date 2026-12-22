import { describe, expect, it } from 'vitest';
import { analyzeTrainingRun } from '../training-analysis';
import { exampleRun } from '../logs/example';
import {
  careerSteps,
  failureDistribution,
  analyzeRisk,
  matchesTurnFilter,
  isKeyTurn
} from './turns';
function steps(turns: unknown[]) {
  const run = { ...exampleRun('a'), turn_log: { turns } };
  return careerSteps(analyzeTrainingRun(run, null).turns);
}
const click = {
  turn: 1,
  action: 'speed',
  stats: [100, 100, 100, 100, 100],
  facilities: [{ facility: 0, fail_rate: 20, gains: [15, 0, 0, 0, 0] }]
};

describe('turn log filters', () => {
  it('can find a failed choice by its stat or its outcome', () => {
    const row = steps([{ ...click, training_failed: true }])[0]?.row;
    if (!row) throw new Error('Missing turn');

    expect(matchesTurnFilter(row, 'speed')).toBe(true);
    expect(matchesTurnFilter(row, 'failed')).toBe(true);
    expect(matchesTurnFilter(row, 'power')).toBe(false);
    expect(isKeyTurn(row)).toBe(true);
  });

  it('distinguishes race days from ordinary rest turns', () => {
    const rows = steps([
      { ...click, action: 'race' },
      { ...click, turn: 2, action: 'rest' }
    ]);
    const races = rows.filter(({ row }) => matchesTurnFilter(row, 'race'));
    const keyTurns = rows.filter(({ row }) => isKeyTurn(row));

    expect(races.map(({ row }) => row.turn)).toEqual([1]);
    expect(keyTurns).toEqual(races);
  });
});

describe('career risk', () => {
  it('combines different odds and deterministic clicks', () => {
    const result = failureDistribution([0, 20, 50, 100]);
    expect(result.expected).toBeCloseTo(1.7);
    expect(result.probabilities).toEqual([0, 0.4, 0.5, 0.1]);
    expect(() => failureDistribution([-1])).toThrow();
  });
  it('keeps explicit outcomes even without a following snapshot', () => {
    const rows = steps([
      { ...click, training_failed: false },
      { ...click, turn: 2, training_failed: true }
    ]);
    const risk = analyzeRisk(rows, false);
    expect(risk.failures).toBe(1);
    expect(risk.atLeast).toBeCloseTo(0.36);
    expect(risk.atMost).toBeCloseTo(0.96);
  });
  it('keeps failures with missing odds out of the measured distribution', () => {
    const rows = steps([{ ...click, training_failed: true, facilities: [] }]);

    const risk = analyzeRisk(rows, false);

    expect(risk.missingOddsFailures).toBe(1);
    expect(risk.eligible).toHaveLength(0);
  });

  it('does not use missing, flat or disconnected results as successes', () => {
    const rows = steps([click, { ...click, turn: 2 }, { ...click, turn: 4 }]);
    expect(analyzeRisk(rows, false).eligible).toEqual([]);
    expect(rows[1]?.gain('Stats')).toBeNull();
  });
  it('never assigns the riskiest facility to an unknown failure', () => {
    const rows = steps([
      { ...click, action: null },
      { ...click, turn: 2, stats: [95, 100, 100, 100, 100] }
    ]);
    expect(rows[0]?.risk).toBeNull();
    expect(analyzeRisk(rows, true).eligible).toHaveLength(0);
  });
  it('separates estimated actions from known clicks and records skill upgrades', () => {
    const rows = steps([
      { ...click, action: null, skills: [{ skill_id: 120001, level: 1 }] },
      {
        ...click,
        turn: 2,
        stats: [115, 100, 100, 100, 100],
        skills: [{ skill_id: 120001, level: 2 }]
      }
    ]);
    expect(analyzeRisk(rows, false).eligible).toHaveLength(0);
    expect(analyzeRisk(rows, true).estimated).toBe(1);
    expect(rows[0]?.skills).toEqual([{ skillId: 120001, level: 2 }]);
  });
});
