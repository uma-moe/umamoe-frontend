import { describe, expect, it } from 'vitest';
import { exampleRun } from '../../logs/example';
import { analyzeTrainingRun } from '../../training-analysis';
import { runChoices } from './year-choices';

describe('choices by year', () => {
  it('uses all turns for actions, training turns for friendship and positive gains for stats', () => {
    const facilities = [{ facility: 0, partners: [] }];
    const turns = [
      { turn: 1, stats: [100, 100, 100, 100, 100], action: 'speed', facilities },
      { turn: 2, stats: [120, 95, 100, 100, 100], action: 'speed', facilities },
      { turn: 3, stats: [120, 95, 100, 100, 100], action: 'rest' },
      { turn: 4, stats: [120, 95, 100, 100, 100], action: 'unknown' }
    ];
    const report = analyzeTrainingRun({ ...exampleRun('a'), turn_log: { turns } }, null);
    const rows = report.turns.map((row) => ({ ...row, isRainbow: row.turn === 1 }));

    const result = runChoices(rows);

    expect(result.known).toBe(3);
    expect(result.rows).toEqual([{ name: 'Junior', percentages: [50, 25, 0, 0, 0, 50], gain: 5 }]);
  });

  it('keeps missing partnerships and missing stat snapshots separate from measured zero', () => {
    const turns = [
      { turn: 1, stats: [100, 100, 100, 100, 100], action: 'speed' },
      { turn: 25, stats: [100, 100, 100, 100, 100], action: 'race' },
      { turn: 49, action: 'unknown' }
    ];
    const report = analyzeTrainingRun({ ...exampleRun('a'), turn_log: { turns } }, null);

    const result = runChoices(report.turns);

    expect(result.rows).toEqual([
      { name: 'Junior', percentages: [100, 0, 0, 0, 0, null], gain: 0 },
      { name: 'Classic', percentages: [0, 0, 100, 0, 0, null], gain: null },
      { name: 'Senior', percentages: [null, null, null, null, null, null], gain: null }
    ]);
  });

  it('counts estimated decisions separately from unidentified choices', () => {
    const turns = [
      { turn: 1, stats: [100, 100, 100, 100, 100] },
      { turn: 2, stats: [110, 100, 100, 100, 100], action: 'unknown' }
    ];
    const report = analyzeTrainingRun({ ...exampleRun('a'), turn_log: { turns } }, null);

    const result = runChoices(report.turns);

    expect(result.known).toBe(1);
    expect(result.inferred).toBe(1);
  });
});
