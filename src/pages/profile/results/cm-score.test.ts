import { describe, expect, it } from 'vitest';
import { readLeagues, readRounds } from '../records/records-data';
import { meetingRecord, combinedRecord, teamRecord } from './team-record';
import { leagueResults } from './results';
import { adjustedWinRate, cmStanding, readCmScores } from './cm-score';

const cohort = {
  event: 3,
  league: 'graded',
  sample_trainers: 500,
  cutoffs: Array.from({ length: 101 }, (_, index) => index * 8000)
};
const reference = readCmScores({ schema_version: 1, events: [cohort] });

function meeting(...results: { wins: number; losses: number }[]) {
  const rounds = readRounds(
    results.map((result, index) => ({
      cm_id: 3,
      round_no: index + 1,
      ...result
    }))
  );

  return { event: 3, league: 'graded', ...meetingRecord(rounds) };
}

const perfect = { wins: 40, losses: 0 };

describe('CM standings', () => {
  it('gives sustained undefeated records more weight while preserving raw WR', () => {
    const lobby = meeting({ wins: 5, losses: 0 });
    const day = meeting({ wins: 20, losses: 0 });
    const full = meeting(perfect, perfect);
    if (!lobby.record || !full.record) throw new Error('Missing CM record');

    expect(lobby.record.rate).toBe('100%');
    expect(full.record.rate).toBe('100%');
    expect(adjustedWinRate(lobby.record)).toBe(565509);
    expect(adjustedWinRate(full.record)).toBe(954180);
    expect(cmStanding(lobby, reference)).toMatchObject({ rank: 71, provisional: true });
    expect(cmStanding(day, reference)).toMatchObject({ rank: 99, provisional: false });
    expect(cmStanding(full, reference)?.rank).toBe(100);
  });

  it('requires 40 wins in each qualifying round and no losses for P100', () => {
    const almost = meeting(perfect, { wins: 39, losses: 0 });
    const badSplit = meeting({ wins: 41, losses: 0 }, { wins: 39, losses: 0 });
    const loss = meeting(perfect, perfect, { wins: 0, losses: 1 });
    const sweep = meeting(perfect, perfect, { wins: 1, losses: 0 });

    expect(cmStanding(almost, reference)?.rank).toBe(99);
    expect(cmStanding(badSplit, reference)?.rank).toBe(99);
    expect(cmStanding(loss, reference)?.rank).toBe(99);
    expect(cmStanding(sweep)?.rank).toBe(100);
    const placementOnly = readRounds([{ cm_id: 3, round_no: 3, final_rank: 1 }]);
    expect(meetingRecord(placementOnly).record).toBeNull();
    expect(cmStanding(meeting(perfect, perfect))?.rank).toBe(100);
  });

  it('only compares known records to the same event and league', () => {
    const partial = meeting({ wins: 5, losses: 0 });
    expect(cmStanding({ ...partial, league: 'open' }, reference)).toBeNull();
    expect(cmStanding({ ...partial, event: 8 }, reference)).toBeNull();
    expect(cmStanding(partial)).toBeNull();
    expect(cmStanding(meeting(), reference)).toBeNull();
    expect(cmStanding(meeting({ wins: 82, losses: 0 }), reference)).toBeNull();
    expect(cmStanding(meeting({ wins: 0, losses: 5 }), reference)?.rank).toBe(0);
  });

  it('uses the regional sample for the same cup and league', () => {
    const benchmarks = readCmScores({
      schema_version: 1,
      events: [cohort, { ...cohort, region: 'jp', sample_trainers: 37 }]
    });
    const cup = { event: 3, league: 'graded', fullEntry: false, record: teamRecord(3, 2) };

    expect(cmStanding(cup, benchmarks)?.trainers).toBe(500);
    expect(cmStanding({ ...cup, region: 'jp' }, benchmarks)?.trainers).toBe(37);
  });

  it('rejects undersized cohorts, malformed snapshots and unsorted cutoffs', () => {
    const read = (event: unknown) => readCmScores({ schema_version: 1, events: [event] });

    expect(() => read({ ...cohort, sample_trainers: 9 })).toThrow();
    expect(() => read({ ...cohort, cutoffs: [0, 1] })).toThrow();
    expect(() => read({ ...cohort, cutoffs: cohort.cutoffs.toReversed() })).toThrow();
    expect(() => readCmScores({ events: [] })).toThrow();
  });
});

describe('team records', () => {
  it('weights events by their team race count and skips unknown records', () => {
    const leagues = readLeagues([
      { heroes_id: 1, league_score: 30000, wins: 5, losses: 0 },
      { heroes_id: 2, league_score: 25000, wins: 0, losses: 15 },
      { heroes_id: 3, league_score: 24000 }
    ]);

    const items = leagueResults(leagues, []);
    expect(combinedRecord(items)).toEqual({
      wins: 5,
      losses: 15,
      races: 20,
      rate: '25%',
      label: '5W / 15L'
    });
    expect(items[0]?.record).toBeNull();
    expect(items[1]?.record?.rate).toBe('0%');
  });

  it('requires valid win and loss counts and at least one race', () => {
    expect(teamRecord(0, 0)).toBeNull();
    expect(teamRecord(5, null)).toBeNull();
    const incomplete = readRounds([{ cm_id: 3, round_no: 1, wins: 5 }]);
    expect(meetingRecord(incomplete).record).toBeNull();
    expect(teamRecord(-1, 4)).toBeNull();
    expect(teamRecord(1.5, 2)).toBeNull();
    expect(combinedRecord([])).toBeNull();
  });
});
