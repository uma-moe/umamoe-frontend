import { expect, it } from 'vitest';
import { readLeagues, readRunners } from '../../records/records-data';
import { reportProgress } from '../competition-progress';
import { leagueResults } from '../results';
import { leagueDetails } from './league-records';
import { fieldPoints, leagueRaces, leagueTier, placementPoints } from './league-score';

const heroes_id = 7;

function rowFor(veteran: number, race_history_json: unknown[]) {
  return { heroes_id, trained_chara_id: veteran, race_history_json };
}

it('keeps main stage rank separate from the Extra Stage assignment and spectator index', () => {
  const league = leagueDetails({
    ranking: 76,
    final_info_json: {
      stage1_rank: 24,
      race_group_id: 1,
      race_num: 3,
      index_chara_array: [
        { rank: 1, group_id: 2, race_num: 3, card_id: 100101 },
        { rank: 2, group_id: 1, race_num: 3, card_id: 101101 },
        { rank: 3, group_id: 1, race_num: 2, card_id: 100201 }
      ]
    }
  });

  expect(league.rank).toBe(24);
  expect(league.finalRank).toBeNull();
  expect(league.extra).toMatchObject({ group: 'A', number: 3, featured: [101101], finishes: [] });
});

it('does not make a final from a phase, a leaderboard rank or an unplayed race', () => {
  const events = readLeagues([
    {
      heroes_id,
      stage: 2,
      account_id: '12',
      final_info_json: {
        stage1_rank: 1,
        is_played: 0,
        chara_result_array: [{ viewer_id: 12, rank: 2 }]
      }
    }
  ]);
  const [event] = leagueResults(events, []);
  if (!event) throw new Error('Missing event');

  expect(event.league?.extra).toBeUndefined();
  expect(reportProgress(event).finished).toBe(false);
});

it('keeps the recorded main stage lineup separate from the Extra Stage race', () => {
  const runners = [1, 2, 3].map((rank) => ({
    team_id: 1,
    rank,
    card_id: 100001 + rank * 100,
    is_self: true
  }));
  const league = leagueDetails({
    final_info_json: {
      race_group_id: 2,
      race_num: 2,
      final_rank: 1,
      races: [
        { race_num: 1, runners },
        { race_num: 2, runners }
      ]
    }
  });

  expect(league.fields.map((race) => race.number)).toEqual([1]);
  expect(league.extra?.lineup?.number).toBe(2);
  expect(league.extra?.place).toBe(1);
});

it('matches four teams by viewer and veteran, even when veteran numbers repeat', () => {
  const teams = [1, 2, 3, 4].map((viewer_id) => ({
    viewer_id,
    member_array: [1, 2, 3].map((trained_chara_id) => ({
      trained_chara: { trained_chara_id, card_id: 100000 + 100 * viewer_id + trained_chara_id }
    }))
  }));
  const places = teams.flatMap(({ viewer_id }, team) =>
    [1, 2, 3].map((trained_chara_id) => ({
      viewer_id,
      trained_chara_id,
      rank: team * 3 + trained_chara_id
    }))
  );
  const league = leagueDetails({
    account_id: '2',
    final_info_json: {
      race_info: {
        is_played: 1,
        race_num: 4,
        team_info_array: teams,
        chara_result_array: places
      }
    }
  });

  expect(league.extra?.finishes).toEqual([4, 5, 6]);
  expect(league.extra?.lineup?.entrants).toHaveLength(12);
  expect(league.extra?.lineup?.entrants[0]).toMatchObject({ card: 100201, rank: 4, own: true });
  expect(league.fields).toEqual([]);
});

it('scores complete team finishes by league tier and race without changing the official score', () => {
  const leagues = readLeagues([
    {
      heroes_id,
      league_score: 4000,
      own_team_json: {
        member_array: [{ trained_chara: { trained_chara_id: 1, card_id: 101101 } }]
      }
    }
  ]);
  const roster = readRunners(
    [1, 2, 3].map((rank) =>
      rowFor(rank, [
        { rank, race_num: 1, league_rank: 21 },
        { rank: rank + 3, race_num: 1, league_rank: 22 }
      ])
    ),
    'loh'
  );
  const [event] = leagueResults(leagues, roster);
  if (!event) throw new Error('Missing event');

  const races = leagueRaces(event.runners);

  expect(races.map((race) => race.points)).toEqual([200, 60]);
  expect(races[0]?.finishes[0]?.runner.card).toBe(101101);
  expect(event.league?.score).toBe(4000);
  expect(leagueTier(21)).toBe('Silver 1');
  expect(leagueTier(45)).toBe('League rank 45');
});

it('skips partial, duplicate and unkeyed histories instead of merging unrelated races', () => {
  const rows = [1, 2, 3].map((rank) =>
    rowFor(rank, [
      rank,
      { rank, race_num: 1 },
      { rank: 1, race_num: 2, league_rank: 21 },
      { rank, race_num: 3, league_rank: 21 },
      { rank: rank === 3 ? 13 : rank, race_num: 4, league_rank: 21 }
    ])
  );
  rows[0]?.race_history_json.push({ rank: 1, race_num: 3, league_rank: 21 });
  const runners = readRunners(rows, 'loh');

  expect(leagueRaces(runners)).toEqual([]);
  expect(placementPoints(12)).toBe(10);
  expect(placementPoints(13)).toBeUndefined();
});

it('only scores the three identified home runners in a main stage lineup', () => {
  const entrants = [4, 5, 6, 1, 2, 3].map((rank, i) => ({
    rank,
    card: 101101,
    team: i < 3 ? 1 : 2,
    own: i < 3
  }));
  const field = { entrants, number: 4, round: null };

  expect(fieldPoints(field)).toBe(60);
  expect(fieldPoints({ ...field, entrants: entrants.slice(1) })).toBeUndefined();
});
