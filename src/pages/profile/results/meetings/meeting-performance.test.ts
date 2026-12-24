import { expect, it } from 'vitest';
import { readRounds, readRunners } from '../../records/records-data';
import { mergeMeetingFields, readMeetingFields } from '../race-fields';
import {
  leadingRunners,
  opposingTrainers,
  recordedPerformance,
  unsyncedRunners
} from './meeting-performance';

const home = { team_id: 1, card_id: 101101, rank: 1, is_self: true };
const support = { team_id: 1, card_id: 100101, rank: 3 };
const rival = {
  team_id: 2,
  card_id: 101101,
  rank: 2,
  trainer_name: 'Haruka',
  trainer_id: '9007199254740993'
};
const race = { round_no: 1, race_num: 1, runners: [home, support, rival] };

it('separates round leaders, tied win counts and unknown podiums from the actual team record', () => {
  const fields = readMeetingFields([
    race,
    { ...race, race_num: 2, runners: [{ ...home, rank: null }, { ...support, rank: 1 }, rival] },
    { ...race, round_no: 2, runners: [{ ...home, rank: 4 }, support, { ...rival, rank: 1 }] }
  ]);
  const [round] = readRounds([{ cm_id: 1, round_no: 1, wins: 2, losses: 0 }]);
  if (!round) throw new Error('Missing fixture');

  const result = recordedPerformance(fields);

  expect(result.races).toBe(3);
  expect(result.runners).toMatchObject([
    { card: 101101, starts: 3, wins: 1, placements: 2, podiums: 1 },
    { card: 100101, starts: 3, wins: 1, placements: 3, podiums: 3 }
  ]);
  expect(leadingRunners(round, result.byRound.get(1))).toEqual([
    { card: 101101, wins: 1 },
    { card: 100101, wins: 1 }
  ]);
  expect(leadingRunners({ ...round, wins: 3 }, result.byRound.get(1))).toEqual([]);
  expect(leadingRunners({ ...round, wins: null }, result.byRound.get(1))).toEqual([]);
  expect(result.byRound.has(2)).toBe(false);
});

it('averages known places once per race and keeps runners with no placements unranked', () => {
  const recorded = (race_num: number, rank: number | null) => ({
    ...race,
    race_num,
    runners: [
      { ...home, rank },
      { ...support, rank: 0 },
      { ...rival, rank: 1 }
    ]
  });
  const fields = readMeetingFields([
    recorded(1, 2),
    recorded(1, 2),
    recorded(2, 7),
    recorded(3, null)
  ]);

  const { runners } = recordedPerformance(fields);

  expect(runners.find((runner) => runner.card === home.card_id)).toMatchObject({
    starts: 3,
    placements: 2,
    finish: { average: 4.5, count: 2 }
  });
  expect(runners.find((runner) => runner.card === support.card_id)).toMatchObject({
    starts: 3,
    placements: 0,
    finish: undefined
  });
});

it('tracks five veterans across two lineups, including a same-outfit substitute', () => {
  const regular = { ...support, trained_chara_id: 12 };
  const third = { team_id: 1, card_id: 100201, trained_chara_id: 13, rank: 4 };
  const fields = readMeetingFields([
    { ...race, runners: [{ ...home, trained_chara_id: 11 }, regular, third, rival] },
    {
      ...race,
      race_num: 2,
      runners: [
        { ...home, trained_chara_id: 14 },
        regular,
        { ...third, card_id: 100301, trained_chara_id: 15 },
        rival
      ]
    }
  ]);

  const result = recordedPerformance(fields);

  expect(result.races).toBe(2);
  expect(result.runners).toMatchObject([
    { veteran: 11, card: home.card_id, starts: 1, wins: 1 },
    { veteran: 14, card: home.card_id, starts: 1, wins: 1 },
    { veteran: 12, starts: 2, wins: 0, podiums: 2 },
    { veteran: 13, starts: 1, wins: 0, podiums: 0 },
    { veteran: 15, starts: 1, wins: 0, podiums: 0 }
  ]);
  expect(new Set(result.runners.map((runner) => runner.id)).size).toBe(5);
  expect(result.byRound.get(1)?.get(home.card_id)).toBe(2);
});

it('keeps unidentified starts separate from named veterans in the same outfit', () => {
  const fields = readMeetingFields([
    { ...race, runners: [{ ...home, trained_chara_id: 11 }, rival] },
    { ...race, race_num: 2, runners: [home, rival] },
    { ...race, race_num: 3, runners: [{ ...home, trained_chara_id: 14 }, rival] },
    { ...race, race_num: 4, runners: [home, rival] }
  ]);

  const { runners } = recordedPerformance(fields);

  expect(runners).toMatchObject([
    { id: 'card:' + home.card_id, starts: 2, wins: 2 },
    { id: 'veteran:11', starts: 1, wins: 1 },
    { id: 'veteran:14', starts: 1, wins: 1 }
  ]);
});

it('supplements a partial sync only with veterans and outfits absent from synced totals', () => {
  const synced = readRunners([{ cm_id: 1, trained_chara_id: 11, card_id: home.card_id }], 'cm');
  const fields = readMeetingFields([
    { ...race, runners: [{ ...home, trained_chara_id: 11 }, support, rival] },
    { ...race, race_num: 2, runners: [{ ...home, trained_chara_id: 14 }, support, rival] },
    { ...race, race_num: 3 }
  ]);
  const { runners } = recordedPerformance(fields);

  const missing = unsyncedRunners(runners, synced, (runner) => runner.card ?? undefined);

  expect(missing).toMatchObject([
    { veteran: 14, card: home.card_id, starts: 1, wins: 1 },
    { card: support.card_id, starts: 3, wins: 0 }
  ]);
});

it('requires an exact veteran ID to supplement stats when a synced outfit is unknown', () => {
  const synced = readRunners([{ cm_id: 1, trained_chara_id: 11 }], 'cm');
  const fields = readMeetingFields([
    { ...race, runners: [{ ...home, trained_chara_id: 14 }, support, rival] }
  ]);
  const { runners } = recordedPerformance(fields);

  const missing = unsyncedRunners(runners, synced, () => undefined);

  expect(missing).toMatchObject([{ veteran: 14, starts: 1, wins: 1 }]);
});

it('counts one final from different histories, even with a legacy group and different race number', () => {
  const rounds = readMeetingFields([{ ...race, round_no: 3 }]);
  const history = readMeetingFields([{ ...race, round_no: 5, race_num: 4 }]);

  const result = mergeMeetingFields([rounds, history]);

  expect(result).toHaveLength(1);
  expect(result[0]).toMatchObject({ round: 3, number: 1 });
  expect(recordedPerformance(result).races).toBe(1);
});

it('groups rematches by ID across team swaps, including opponents with identical names', () => {
  const fields = readMeetingFields([
    { ...race, runners: [...race.runners, { ...rival, team_id: 3, trainer_id: '23', rank: 4 }] },
    {
      ...race,
      race_num: 2,
      runners: [
        { ...home, rank: 2 },
        { ...rival, team_id: 3, rank: 1, has_profile: true }
      ]
    }
  ]);

  const trainers = opposingTrainers(fields);

  expect(trainers).toMatchObject([
    { id: '9007199254740993', name: 'Haruka', wins: 1, matches: [0, 1], hasProfile: true },
    { id: '23', name: 'Haruka', wins: 0, matches: [0], hasProfile: false }
  ]);
});

it('does not associate a trainer when IDs conflict, span rival teams or lack an owner', () => {
  const fields = readMeetingFields([
    { ...race, runners: [home, rival, { ...rival, trainer_id: '12' }] },
    { ...race, runners: [home, rival, { ...rival, team_id: 3 }] },
    { ...race, runners: [home, { ...rival, trainer_id: 0 }] },
    { ...race, runners: [rival] }
  ]);

  expect(opposingTrainers(fields)).toEqual([]);
});
