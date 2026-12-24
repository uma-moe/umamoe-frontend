import { expect, it } from 'vitest';
import { readRounds, readRunners } from '../../records/records-data';
import { meetingResults } from '../results';
import { runnerFinish, runnerStarts } from './runner-starts';
import { meetingFields, readOutcome } from '../meetings/win-rates';

const own = { team_id: 1, card_id: 100101, is_self: true, rank: 2 };
const rival = { team_id: 2, card_id: 100101, rank: 1 };

function cup(ids: number[], trainedId?: number) {
  const runners = readRunners(
    ids.map((trained_chara_id) => ({ cm_id: 2, card_id: own.card_id, trained_chara_id })),
    'cm'
  );
  const field = {
    race_num: 1,
    runners: [rival, { ...own, trained_chara_id: trainedId }]
  };
  const rounds = readRounds([{ cm_id: 2, round_no: 3, team_json: { races: [field] } }]);
  const [event] = meetingResults(rounds, runners, new Map());
  const [runner] = runners;
  if (!event || !runner) throw new Error('Missing fixture');

  return { event, runner };
}

it('matches only the trainer’s runner even if an opponent has the same outfit', () => {
  const { event, runner } = cup([47]);
  const starts = runnerStarts(event, runner, own.card_id);

  expect(starts).toMatchObject([{ label: 'Final / Race 1', entry: { team: 1, rank: 2 } }]);
  expect(runnerStarts(event, { ...runner, event: 1 }, own.card_id)).toEqual([]);
});

it('does not assign a race to either of two same-outfit veterans without an ID', () => {
  const { event, runner } = cup([47, 48]);

  expect(runnerStarts(event, runner, own.card_id)).toEqual([]);
});

it('keeps the recorded veteran when adding the seeded race to an event', () => {
  const { event, runner } = cup([47, 48], 47);
  const outcome = readOutcome({
    cm_id: 2,
    round_no: 3,
    race_num: 1,
    runs: 1000,
    team_wins: 310,
    won: false,
    replay_available: true,
    runners: [rival, own]
  });
  const fields = meetingFields(event.fields, [outcome]);
  const starts = runnerStarts({ ...event, fields }, runner, own.card_id);

  expect(starts).toMatchObject([
    { entry: { veteran: 47 }, race: { replay: { canReconstruct: true } } }
  ]);
});

it('uses the longer runner history without counting the same race twice', () => {
  const { event, runner } = cup([47]);
  const starts = runnerStarts(event, runner, own.card_id);

  const finish = runnerFinish({ ...runner, finishes: [2, 5] }, starts);

  expect(finish).toEqual({ average: 3.5, count: 2 });
});

it('prefers the matched lineup when both sources have the same number of valid positions', () => {
  const { event, runner } = cup([47]);
  const starts = runnerStarts(event, runner, own.card_id);

  const finish = runnerFinish({ ...runner, finishes: [4, 0] }, starts);

  expect(finish).toEqual({ average: 2, count: 1 });
});

it('leaves the average unknown for ambiguous veterans with only podium totals', () => {
  const { event, runner } = cup([47, 48]);
  const starts = runnerStarts(event, runner, own.card_id);

  const finish = runnerFinish({ ...runner, wins: 1, races: 4 }, starts);

  expect(finish).toBeUndefined();
});
