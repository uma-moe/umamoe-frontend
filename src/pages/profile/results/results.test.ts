import { it, expect } from 'vitest';
import { readRunners, readRounds, readLeagues } from '../records/records-data';
import { meetingResults, leagueProgress } from './results';

it('keeps the same outfit in different cups separate from the team record', () => {
  const runners = readRunners(
    [
      {
        cm_id: 1,
        trained_chara_id: 8,
        card_id: 42,
        race_count: 4,
        win_count: 3,
        history_json: [{ rank: 2 }, 1, 0]
      },
      { cm_id: 2, trained_chara_id: 9, card_id: 42, race_count: 1, win_count: 0 }
    ],
    'cm'
  );
  const items = meetingResults(
    readRounds([{ cm_id: 1, round_no: 1, wins: 4, losses: 1 }]),
    runners,
    new Map()
  );
  expect(items.map((event) => event.runners.map((runner) => runner.veteran))).toEqual([[9], [8]]);
  expect(runners[0]?.finishes).toEqual([2, 1]);
  const meeting = items.find((r) => r.id === 1);
  if (!meeting) throw new Error('Missing event');
  expect(meeting.record).toMatchObject({ rate: '80%', wins: 4, races: 5 });
});

it('keeps a zero league score and reports the full shortfall', () => {
  const league = readLeagues([{ heroes_id: 1, league_score: 0, perfect_league_score: 32000 }])[0];
  if (!league) throw new Error('Missing league');

  expect(leagueProgress(league)).toEqual({ score: 0, perfect: 32000, shortfall: 32000 });
});

it('does not present a percentage for an absent or inconsistent perfect score', () => {
  const records = readLeagues([
    { heroes_id: 1, league_score: 20000 },
    { heroes_id: 2, league_score: 20000, perfect_league_score: 17000 },
    { heroes_id: 3, league_score: 0, perfect_league_score: 0 }
  ]);

  expect(records.map(leagueProgress)).toEqual([null, null, null]);
});
