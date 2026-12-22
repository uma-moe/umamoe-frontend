import { expect, it } from 'vitest';
import {
  fieldRounds,
  opponentResults,
  readArchive,
  mergeFields,
  readFields,
  raceWinner
} from './race-fields';
import { readRounds } from '../records/records-data';

const race = {
  race_num: 2,
  runners: [
    { team_id: 0, card_id: 100101, trainer_id: '7', rank: 4 },
    { team_id: 1, card_id: 100201, trainer_id: '8', rank: 1 }
  ]
};
it('keeps teams, positions and round numbers without disclosing trainer identifiers', () => {
  const data = readArchive({ payload: { cm_id: 3, races: [race] } }, 3, '7');
  expect(data[0]?.entrants[0]).toEqual({ team: 0, rank: 4, own: true, card: 100101 });
  expect(mergeFields([data, data, readFields([{ ...race, round_no: 2 }], '7')])).toHaveLength(2);
});
it('rejects a different meeting and does not invent opponents from scalar placements', () => {
  expect(() => readArchive({ cm_id: 1, races: [race] }, 2, '7')).toThrow();
  expect(readFields([1, 4, 0, { rank: 3 }])).toEqual([]);
});

it('groups fields by the recorded round and leaves unknown finishes blank', () => {
  const races = readFields(
    [
      { ...race, round_no: 2 },
      { ...race, round_no: 3, runners: [{ team_id: 0, card_id: 100101, is_self: true }] }
    ],
    '7'
  );
  const rounds = fieldRounds(races, 3);

  expect(rounds[0]).toMatchObject({ label: 'Round 2', entries: [{ best: 4 }] });
  expect(rounds[1]).toMatchObject({ label: 'Final', entries: [{ best: null }] });
});

it('leaves unknown or conflicting winners out of both win and loss filters', () => {
  const away = { team_id: 1, card_id: 100201, rank: 1 };
  const home = { team_id: 2, card_id: 100101, rank: 1, is_self: true };
  const races = readFields([
    { race_num: 1, runners: [away] },
    { race_num: 2, runners: [away, home] },
    { race_num: 3, runners: [away, { ...home, rank: 2 }] },
    { race_num: 4, runners: [home, { ...away, rank: 2 }] }
  ]);
  const [round] = fieldRounds(races, undefined);

  expect(round?.entries.map((entry) => entry.won)).toEqual([null, null, false, true]);
});

it('only displays a unique winner, even without an identified home team', () => {
  const winner = { team_id: 0, card_id: 100101, rank: 1 };
  const races = readFields([
    { race_num: 1, runners: [winner] },
    { race_num: 2, runners: [winner, { ...winner, team_id: 1 }] },
    { race_num: 3, runners: [{ ...winner, rank: null }] }
  ]);

  const winners = races.map((field) => raceWinner(field)?.card);

  expect(winners).toEqual([100101, undefined, undefined]);
});

it('connects each lineup to its recorded round and leaves unlabelled races separate', () => {
  const rounds = readRounds([
    { cm_id: 3, round_no: 1, wins: 3, losses: 2 },
    { cm_id: 3, round_no: 3, final_rank: 2 }
  ]);
  const races = readFields([race, { ...race, round_no: 3 }, { ...race, round_no: 2 }], '7');

  const groups = fieldRounds(races, 3, rounds);

  expect(groups.map((group) => group.label)).toEqual(['Round 1', 'Round 2', 'Final', 'Races']);
  expect(groups[0]).toMatchObject({ round: 1, summary: { wins: 3 }, entries: [] });
  expect(groups[1]?.summary).toBeUndefined();
  expect(groups[2]).toMatchObject({ summary: { final: 2 }, entries: [{ index: 1, best: 4 }] });
  expect(groups[3]).toMatchObject({ entries: [{ index: 0 }] });
});

it('counts each opposing outfit once per race and links only their own wins', () => {
  const ownWin = {
    race_num: 1,
    runners: [
      { team_id: 0, card_id: 100201, is_self: true, rank: 1 },
      { team_id: 1, card_id: 100201, rank: 2 },
      { team_id: 2, card_id: 100201, rank: 3 },
      { team_id: 2, card_id: 100202, rank: 4 }
    ]
  };

  const results = opponentResults(readFields([ownWin, race], '7'));

  expect(results).toEqual({
    recorded: 2,
    losses: 1,
    rows: [
      { card: 100201, faced: 2, wins: [1] },
      { card: 100202, faced: 1, wins: [] }
    ]
  });
});

it('excludes races without an identified home team, a single winner or an opponent', () => {
  const own = { team_id: 1, card_id: 100101, is_self: true, rank: 1 };
  const away = { team_id: 2, card_id: 100201, rank: 1 };
  const results = opponentResults(
    readFields([
      race,
      { race_num: 1, runners: [own] },
      { race_num: 2, runners: [own, away] },
      {
        race_num: 3,
        runners: [
          { ...own, rank: 2 },
          { ...away, rank: 3 }
        ]
      }
    ])
  );

  expect(results).toEqual({ recorded: 0, losses: 0, rows: [] });
});
