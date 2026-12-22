import { expect, it } from 'vitest';
import { teamRecord } from '../team-record';
import { readRounds } from '../../records/records-data';
import { cupForecast, estimateBeforeRace, nextLobby } from './race-forecast';
import { readOutcome } from './win-rates';

const race = { cm_id: 4, round_no: 1, race_num: 1, team_wins: 820, runs: 1000, won: true };
const first = readOutcome(race);
const second = readOutcome({ ...race, race_num: 2, won: false });
const final = readOutcome({ ...race, round_no: 3 });

it('starts at equal chances for the three teams and keeps small samples away from certainty', () => {
  const opening = cupForecast({ outcomes: [], phase: 1 });
  const won = cupForecast({ outcomes: [first], phase: 1 });
  const lost = cupForecast({ outcomes: [second], phase: 1 });

  expect(opening).toMatchObject({ races: 0, rate: '33.3%', target: 'next' });
  expect(won?.rate).toBe('50%');
  expect(lost?.rate).toBe('25%');
});

it('counts live results without replays once and ignores simulation odds', () => {
  const record = teamRecord(14, 6);
  const outcomes = [first, second];
  const changedMoods = outcomes.map((row) => ({ ...row, dealtTeamWins: 1000 }));

  const projected = cupForecast({ phase: 2, record, outcomes });

  expect(projected).toMatchObject({ rate: '65.2%', wins: 14, races: 20 });
  expect(cupForecast({ phase: 2, record, outcomes: changedMoods })).toEqual(projected);
  expect(cupForecast({ phase: 2, record, outcomes: [] })).toEqual(projected);
});

it('uses only earlier races from this cup when reconstructing a past forecast', () => {
  const otherCup = readOutcome({ ...race, cm_id: 3 });
  const target = readOutcome({ ...race, round_no: 2 });
  const later = readOutcome({ ...race, round_no: 2, race_num: 2 });
  const rows = [otherCup, first, second, target, later, final];

  const prior = estimateBeforeRace(rows, target);

  expect(prior).toMatchObject({ wins: 1, races: 2, rate: '40%' });
  expect(estimateBeforeRace(rows, first)).toMatchObject({ races: 0, rate: '33.3%' });
});

it('never projects a race after the final or an expired cup', () => {
  const outcomes = [first, second, final];

  const finished = cupForecast({ phase: 3, outcomes, record: teamRecord(2, 1) });
  const archived = cupForecast({ outcomes: [first, second] });

  expect(finished).toMatchObject({ target: { round: 3 }, races: 2, rate: '40%' });
  expect(archived).toMatchObject({ target: { round: 1, race: 2 }, races: 1, rate: '50%' });
  expect(cupForecast({ outcomes: [] })).toBeNull();
  expect(cupForecast({ phase: 0, outcomes: [] })).toBeNull();
});

it('targets one race beyond the latest known result or replay in the current round', () => {
  const account = '3';
  const rounds = readRounds([{ cm_id: 4, round_no: 1, wins: 2, losses: 3 }]);
  const history = {
    account,
    region: 'global' as const,
    meeting: 4,
    phase: 1,
    rounds,
    outcomes: [first, second]
  };

  expect(nextLobby(history)).toEqual({ account, region: 'global', meeting: 4, round: 1, race: 6 });
  expect(nextLobby({ ...history, rounds: [] })?.race).toBe(3);
  expect(nextLobby({ ...history, phase: 2 })?.race).toBe(1);
});

it('does not simulate a completed round, final or inactive cup', () => {
  const rounds = readRounds([{ cm_id: 4, round_no: 1, wins: 29, losses: 11 }]);
  const history = { account: '3', region: 'global' as const, meeting: 4, rounds, outcomes: [] };

  expect(nextLobby(history)).toBeUndefined();
  expect(nextLobby({ ...history, phase: 1 })).toBeUndefined();
  expect(nextLobby({ ...history, phase: 3, outcomes: [final] })).toBeUndefined();
});
