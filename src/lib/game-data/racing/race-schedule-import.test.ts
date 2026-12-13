import { describe, expect, it } from 'vitest';
import {
  importRaceHistory,
  mergeScheduleEntries,
  resolveScheduleEntries,
  scheduleEntryFor
} from './race-schedule-import';
import type { RaceProgramEntry } from './races';

function program(entry: Omit<RaceProgramEntry, 'id' | 'raceInstanceId' | 'turnLabel'>) {
  return {
    ...entry,
    id: String(entry.programId),
    raceInstanceId: entry.programId,
    turnLabel: `${entry.month}/${entry.half}`
  } satisfies RaceProgramEntry;
}

const asahiHai = program({
  programId: 624,
  name: 'Asahi Hai Futurity Stakes',
  grade: 'G1',
  month: 12,
  half: 1,
  years: ['junior']
});

const tennoShoSpring = program({
  programId: 4,
  name: 'Tenno Sho (Spring)',
  grade: 'G1',
  month: 4,
  half: 2,
  years: ['senior']
});

// A scenario variant of the same race and turn under a higher program id.
const tennoShoSpringVariant = program({ ...tennoShoSpring, programId: 1079 });

const programs = new Map(
  [tennoShoSpringVariant, asahiHai, tennoShoSpring].map((entry) => [entry.programId, entry])
);

describe('importRaceHistory', () => {
  it('resolves name plus year plus turn, dedupes by year and program, and reports the rest', () => {
    const history = [
      { raceName: 'Tenno Sho (Spring)', grade: 'G1', year: 3, turn: '04_02', position: 2 },
      { raceName: 'Asahi Hai Futurity Stakes', grade: 'G1', year: 'Junior Year', turn: '12_01' },
      { raceName: 'Asahi Hai Futurity Stakes', grade: 'G1', year: 'Junior Year', turn: '12_01' },
      { raceName: 'Asahi Hai Futurity Stakes', grade: 'G1', year: 'Classic Year', turn: '12_01' },
      { raceName: 'Unknown Cup', grade: 'OP', year: 'Senior Year', turn: '06_01', position: 1 },
      'not a race'
    ];

    const imported = importRaceHistory(history, programs);

    expect(imported.entries).toEqual([
      { year: 1, program_id: 624, turn: '12_01', name: 'Asahi Hai Futurity Stakes', grade: 'G1' },
      { year: 3, program_id: 4, turn: '04_02', name: 'Tenno Sho (Spring)', grade: 'G1' }
    ]);
    expect(imported.unmatched).toEqual([
      'Asahi Hai Futurity Stakes (Classic Year, 12_01)',
      'Unknown Cup (Senior Year, 06_01)',
      'Row 6'
    ]);
  });

  it('refuses an export that is not a list', () => {
    expect(() => importRaceHistory({ raceName: 'Asahi Hai Futurity Stakes' }, programs)).toThrow();
  });
});

describe('mergeScheduleEntries', () => {
  it('keeps the scheduled entry for a repeated race and sorts by career turn', () => {
    const scheduled = { ...scheduleEntryFor(tennoShoSpring, 'senior'), name: 'Kept' };

    const merged = mergeScheduleEntries(
      [scheduled],
      [scheduleEntryFor(tennoShoSpring, 'senior'), scheduleEntryFor(asahiHai, 'junior')]
    );

    expect(merged.map((entry) => `${entry.year}:${entry.program_id}:${entry.name}`)).toEqual([
      '1:624:Asahi Hai Futurity Stakes',
      '3:4:Kept'
    ]);
  });
});

describe('resolveScheduleEntries', () => {
  it('fills races from the catalog in career order and keeps unknown races as placeholders', () => {
    const stored = [
      { year: 3, program_id: 4 },
      { year: 4, program_id: 9999 },
      { year: 1, program_id: 624 }
    ];

    const resolved = resolveScheduleEntries(stored, programs);

    expect(resolved).toEqual([
      { year: 1, program_id: 624, turn: '12_01', name: 'Asahi Hai Futurity Stakes', grade: 'G1' },
      { year: 3, program_id: 4, turn: '04_02', name: 'Tenno Sho (Spring)', grade: 'G1' },
      { year: 4, program_id: 9999, turn: '', name: 'Race 9999', grade: '-' }
    ]);
  });
});
