import { describe, expect, it } from 'vitest';
import { exampleRun } from '../logs/example';
import { analyzeTrainingRun } from '../training-analysis';
import { hintResults } from './hints/hint-results';
import { trainingLuck, scenarioLuck } from './run-luck';
import { grandmasters } from './scenario/grandmasters';
import { analyzeRisk, careerSteps } from './turns';

function trainingResult(failed: boolean, failRate: number) {
  const turn = {
    turn: 1,
    action: 'speed',
    training_failed: failed,
    facilities: [{ facility: 0, fail_rate: failRate, gains: [15, 0, 0, 0, 0] }]
  };
  const report = analyzeTrainingRun({ ...exampleRun('a'), turn_log: { turns: [turn] } }, null);
  const steps = careerSteps(report.turns);

  return trainingLuck({
    placements: [],
    preferred: 0,
    risk: analyzeRisk(steps, false),
    hints: hintResults(report),
    inheritance: []
  });
}

describe('whole-career luck', () => {
  it('ranks a passed 20% risk above a failure and counts half of tied outcomes', () => {
    const passed = trainingResult(false, 20);
    const failed = trainingResult(true, 20);

    expect(passed.find((row) => row.name === 'Training success')?.percentile).toBeCloseTo(0.6);
    expect(failed.find((row) => row.name === 'Training success')?.percentile).toBeCloseTo(0.1);
  });

  it('leaves guaranteed rolls and unobserved hints unranked', () => {
    const rows = trainingResult(false, 0);

    expect(rows).toEqual([
      { name: 'Training success', percentile: null },
      { name: 'On-stat hints', percentile: null }
    ]);
  });

  it('shows only measured Wisdom ties and offers as percentiles', () => {
    const report = grandmasters([]);
    const readings = scenarioLuck(report);

    expect(readings).toHaveLength(12);
    expect(readings.every((row) => row.percentile === null)).toBe(true);
  });

  it('uses the same chances as the detailed Wisdom and shard report', () => {
    const run = analyzeTrainingRun(exampleRun('gm'), null);
    const report = grandmasters(careerSteps(run.turns));
    const rows = scenarioLuck(report);
    const reading = (name: string) => rows.find((row) => row.name === name)?.percentile;

    expect(reading('Red Wisdom ties')).toBe(report.summary[0]?.roll.percentile);
    expect(reading('Speed shards')).toBe(report.offers[3]?.percentile);
    expect(reading('Red shards')).toBe(report.offers[0]?.percentile);
    expect(reading('Double Wit shards')).toBe(report.wit.percentile);
  });
});
