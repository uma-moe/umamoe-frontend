import { describe, expect, it } from 'vitest';
import { readLeagues, readRounds } from '@/pages/profile/records/records-data';
import { leagueResults, meetingResults } from '@/pages/profile/results/results';
import type { CompetitionResults } from '@/pages/profile/results/load-competition';
import { eventSchedule, remainingTime, stageResult } from './event-schedule';

const round = { kind: 'cm', region: 'global', id: 2, phase: 1, start: 1000, end: 1999 } as const;

describe('current competition', () => {
  it('finds the next phase in time order and shows only the chosen cup', () => {
    const rounds = readRounds([
      { cm_id: 3, round_no: 1, wins: 4, losses: 1 },
      { cm_id: 2, round_no: 1, wins: 0, losses: 5 }
    ]);
    const data: CompetitionResults = {
      kind: 'meetings',
      runnersUnavailable: false,
      source: 'synced',
      phases: [
        { ...round, phase: 2, start: 2000, end: 2999 },
        { ...round, id: 3, start: 3000, end: 3400 },
        round
      ],
      catalog: new Map(),
      items: meetingResults(rounds, [], new Map()),
      unavailable: false
    };

    const schedule = eventSchedule(data, 1999);

    expect(schedule.current).toEqual(round);
    expect(schedule.stages.map((stage) => stage.phase)).toEqual([1, 2]);
    expect(schedule.next?.phase).toBe(2);
    expect(eventSchedule(data, 2000).current?.phase).toBe(2);
    expect(stageResult(data, round)).toBe('0W / 5L / 0%');
    expect(stageResult(data, { ...round, phase: 2 })).toBeNull();
  });

  it('uses the trainer’s JP calendar when the two servers share a cup ID', () => {
    const jp = { ...round, region: 'jp', phase: 2 } as const;
    const rounds = readRounds([{ cm_id: 2, round_no: 1, region: 'jp', wins: 3, losses: 2 }]);
    const data: CompetitionResults = {
      kind: 'meetings',
      runnersUnavailable: false,
      source: 'synced',
      phases: [round, jp],
      catalog: new Map(),
      items: meetingResults(rounds, [], new Map()),
      unavailable: false
    };

    const schedule = eventSchedule(data, 1500);

    expect(schedule.current).toEqual(jp);
    expect(schedule.stages).toEqual([jp]);
  });

  it('uses the recorded LoH region and does not apply the JP schedule to an unknown account', () => {
    const results = readLeagues([{ heroes_id: 7, region: 'JP', league_score: 0 }]);
    const data: CompetitionResults = {
      kind: 'races',
      phases: [{ ...round, id: 7, kind: 'loh', region: 'jp' }],
      items: leagueResults(results, []),
      unavailable: false
    };

    expect(eventSchedule(data, 1500).current?.id).toBe(7);
    expect(eventSchedule({ ...data, items: [] }, 1500).current).toBeUndefined();
    expect(eventSchedule(data, 2000).current).toBeUndefined();
  });

  it('does not count the last minute of a phase as over', () => {
    expect(remainingTime(1)).toBe('1m');
    expect(remainingTime(3600000)).toBe('1h');
    expect(remainingTime(86400000)).toBe('1d');
    expect(remainingTime(90000000)).toBe('1d 1h');
  });
});
