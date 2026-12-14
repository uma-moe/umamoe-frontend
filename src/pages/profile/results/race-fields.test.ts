import { expect, it } from 'vitest';
import { fieldRounds, readArchive, mergeFields, readFields } from './race-fields';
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
