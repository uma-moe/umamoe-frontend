import { describe, expect, it } from 'vitest';
import { capture, runner } from '../simulation/race-simulation-fixtures';
import { finishGapLabel, raceResultRows } from './replay-results';

it('omits a captured owner ID from race results and keeps the other username', () => {
  const race = capture([
    runner(0, { raw: { owner_viewer_id: 123456789012 }, trainerName: '123456789012' }),
    runner(1, { trainerName: 'Kaori' })
  ]);

  const rows = raceResultRows(race, new Map());

  expect(rows.map((row) => row.trainer)).toEqual(['', 'Kaori']);
});

describe('finishGapLabel', () => {
  it('keeps one decimal for gaps of a metre or more', () => {
    expect(finishGapLabel(7.08)).toBe('+7.1m');
    expect(finishGapLabel(1)).toBe('+1.0m');
  });

  it('shows millimetres below a metre', () => {
    expect(finishGapLabel(0.362)).toBe('+0.362m');
    expect(finishGapLabel(0.0012)).toBe('+0.001m');
    expect(finishGapLabel(0)).toBe('+0.000m');
  });
});
