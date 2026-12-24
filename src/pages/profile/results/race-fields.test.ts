import { expect, it } from 'vitest';
import {
  fieldRounds,
  opponentResults,
  readArchive,
  readTrainerArchive,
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
it('keeps positions and groups trainer identifiers separately from individual runners', () => {
  const data = readArchive({ payload: { cm_id: 3, races: [race] } }, 3, '7');
  expect(data[0]?.entrants[0]).toEqual({ team: 0, rank: 4, own: true, card: 100101 });
  expect(mergeFields([data, data, readFields([{ ...race, round_no: 2 }], '7')])).toHaveLength(2);
});
it('rejects a different meeting and does not invent opponents from scalar placements', () => {
  expect(() => readArchive({ cm_id: 1, races: [race] }, 2, '7')).toThrow();
  expect(readFields([1, 4, 0, { rank: 3 }])).toEqual([]);
});

it('opens a trainer history without a selected meeting and deduplicates repeated fields', () => {
  const envelope = {
    type: 'cm.race_history',
    payload: { cm_id: 3, races: [race, race, { ...race, round_no: 2 }] }
  };

  const history = readTrainerArchive(envelope, '7');

  expect(history.meeting).toBe(3);
  expect(history.fields).toHaveLength(2);
  expect(history.fields.map((field) => field.round)).toEqual([null, 2]);
  expect(history.fields[0]?.entrants[0]).toMatchObject({ own: true, card: 100101 });
});

it('preserves unknown cups, rounds and results in Companion race history', () => {
  const runners = [{ trainer_id: 7, team_id: 0, card_id: 100101, rank: 0 }];
  const envelope = {
    type: 'cm.race_history',
    payload: { cm_id: null, races: [{ race_num: 1, runners }] }
  };

  const history = readTrainerArchive(envelope, '7');
  const groups = fieldRounds(history.fields, 3);

  expect(history.meeting).toBeNull();
  expect(groups[0]).toMatchObject({ round: null, entries: [{ won: null, best: null }] });
});

it('requires a matching trainer ID when opening a file without a selected meeting', () => {
  const anonymous = { race_num: 1, runners: [{ team_id: 1, card_id: 100101, is_self: true }] };
  const archive = { cm_id: 3, races: [anonymous] };

  expect(() => readTrainerArchive(archive, '7')).toThrow('No races for this trainer');
  expect(() => readTrainerArchive({ races: [race] }, '9')).toThrow('No races for this trainer');
  expect(readArchive(archive, 3, '7')).toHaveLength(1);
});

it('does not coerce malformed archive trainer IDs into a match', () => {
  const runners = [{ trainer_id: [7], team_id: 0, card_id: 100101, is_self: true }];
  const archive = { races: [{ race_num: 1, runners }] };

  expect(() => readTrainerArchive(archive, '7')).toThrow('No races for this trainer');
});

it('rejects a trainer assigned to multiple teams or conflicting trainer IDs on one team', () => {
  const otherTeam = { team_id: 1, card_id: 100301, trainer_id: '7' };
  const rivalOnTeam = { team_id: 0, card_id: 100301, trainer_id: '9' };

  for (const conflicting of [otherTeam, rivalOnTeam]) {
    const conflict = { ...race, runners: [...race.runners, conflicting] };

    expect(() => readTrainerArchive({ races: [conflict] }, '7')).toThrow('conflicting teams');
  }
});

it('rejects unrelated envelopes and malformed meeting IDs', () => {
  const payload = { cm_id: 3, races: [race] };

  expect(() => readTrainerArchive({ type: 'cm.result', payload }, '7')).toThrow(
    'race-history.json'
  );
  expect(() => readTrainerArchive({ ...payload, cm_id: -1 }, '7')).toThrow('invalid meeting ID');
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

it('labels round 0 with recorded wins or losses as Recorded races', () => {
  const replayRecap = readRounds([{ cm_id: 3, round_no: 0, wins: 35, losses: 25 }]);
  const registration = readRounds([{ cm_id: 3, round_no: 0, wins: 0, losses: 0 }]);

  expect(fieldRounds([], 3, replayRecap)[0]?.label).toBe('Recorded races');
  expect(fieldRounds([], 3, registration)[0]?.label).toBe('Registration');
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
