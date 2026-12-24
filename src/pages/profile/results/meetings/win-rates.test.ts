import { readFields } from '../race-fields';
import { expect, it } from 'vitest';
import {
  meetingFields,
  compareWins,
  cupMoods,
  readOutcomes,
  readOutcome,
  comparisonKpis,
  visibleWinTotals
} from './win-rates';
import { readSavedRaces } from './meeting-repository';

const race = { cm_id: 3, round_no: 2, race_num: 1, runs: 1000, team_wins: 0, won: false };

it('counts zero wins as measured and keeps identical race numbers from different cups or rounds separate', () => {
  const results = readOutcomes([race, { ...race, round_no: 1 }, { ...race, cm_id: 4 }]);

  expect(results.map((row) => [row.meeting, row.round, row.race])).toEqual([
    [3, 1, 1],
    [3, 2, 1],
    [4, 2, 1]
  ]);
  expect(results[0]).toMatchObject({ teamWins: 0, won: false });
  expect(() => readOutcomes([race, race])).toThrow('Duplicate');
});

it('does not turn a missing, invalid or partial result into a simulation', () => {
  expect(compareWins([])).toBeNull();
  for (const entry of [
    { won: null },
    { runs: 999 },
    { team_wins: 1001 },
    { team_wins: -1 },
    { dealt_team_wins: -1 },
    { dealt_team_wins: 1001 },
    { dealt_team_wins: '800' },
    { round_no: 3, race_num: 2 },
    { race_num: 0 },
    { cm_id: '3' }
  ]) {
    expect(() => readOutcome({ ...race, ...entry })).toThrow();
  }
});

it('weights every matched race equally and uses its own probability for the chance of a bad result', () => {
  const outcomes = readOutcomes([
    { ...race, round_no: 1, team_wins: 1000, won: true },
    { ...race, team_wins: 200 },
    { ...race, race_num: 2, team_wins: 700 }
  ]);
  const comparison = compareWins(outcomes);

  expect(comparison).toMatchObject({
    races: 3,
    wins: 1,
    actual: '33.3%',
    calculated: '63.3%',
    expected: 1.9,
    high: false
  });
  expect(comparison?.difference).toBeCloseTo(-30);
  expect(comparison?.tail).toBeCloseTo(0.8 * 0.3);
});

it('combines fresh qualifier odds with the same final and measures the effect of recorded moods', () => {
  const outcomes = readOutcomes([
    { ...race, round_no: 1, team_wins: 600, dealt_team_wins: 0, won: true },
    { ...race, team_wins: 500, dealt_team_wins: 800 },
    { ...race, round_no: 3, team_wins: 400, won: true, can_draw_moods: true }
  ]);

  const moods = cupMoods(outcomes, 'dealt');
  const dealt = compareWins(outcomes, moods.mode);
  const captured = compareWins(outcomes, 'captured');

  expect(moods).toMatchObject({ paired: true, qualifying: 2, moodGap: 10, pending: [] });
  expect(dealt).toMatchObject({ races: 3, wins: 2, expected: 1.2, calculated: '40%' });
  expect(dealt?.deviation).toBeCloseTo(Math.sqrt(0.4));
  expect(dealt?.observed.chance).toBeCloseTo(0.32);
  expect(dealt?.observed.atLeast).toBeCloseTo(0.32);
  expect(dealt?.observed.atMost).toBeCloseTo(1);
  expect(captured).toMatchObject({ races: 3, wins: 2, expected: 1.5, calculated: '50%' });
  expect(captured?.observed.chance).toBeCloseTo(0.38);
  expect(captured?.observed.atLeast).toBeCloseTo(0.5);
});

it('compares the same qualifiers and fixed final when only some have random moods', () => {
  const outcomes = readOutcomes([
    { ...race, team_wins: 600, dealt_team_wins: 0, can_draw_moods: true },
    { ...race, race_num: 2, dealt_team_wins: null, can_draw_moods: true, won: true },
    { ...race, race_num: 3, can_draw_moods: false, won: true },
    { ...race, round_no: 3, team_wins: 400, won: true }
  ]);

  const random = cupMoods(outcomes, 'dealt');
  const recorded = cupMoods(outcomes, 'captured');
  const all = cupMoods(outcomes, 'all');

  expect(random).toMatchObject({ paired: true, partial: true, missing: 2, moodGap: 30 });
  expect(random.pending).toEqual([outcomes[1]]);
  expect(random.sample).toEqual([outcomes[0], outcomes[3]]);
  expect(recorded.sample).toEqual(random.sample);
  expect(compareWins(random.sample, random.mode)).toMatchObject({
    races: 2,
    wins: 1,
    calculated: '20%'
  });
  expect(compareWins(recorded.sample, recorded.mode)).toMatchObject({
    races: 2,
    wins: 1,
    calculated: '50%'
  });
  expect(all.sample).toEqual(outcomes);
  expect(all.moodGap).toBeNull();
  expect(compareWins(all.sample, all.mode)).toMatchObject({ races: 4, wins: 3, calculated: '25%' });
  expect(() => compareWins(outcomes, 'dealt')).toThrow('Missing CM mood draws');
});

it('keeps recorded WR and skips recovery without explicit permission to draw', () => {
  const outcomes = readOutcomes([
    { ...race, team_wins: 800, replay_available: true },
    { ...race, race_num: 2, can_draw_moods: false, replay_id: 'saved' }
  ]);

  const moods = cupMoods(outcomes, 'dealt');

  expect(moods).toMatchObject({
    paired: false,
    mode: 'captured',
    missing: 2,
    moodGap: null,
    pending: []
  });
  expect(compareWins(moods.sample, moods.mode)?.calculated).toBe('40%');
});

it('preserves replays without displaying recorded win rates as random estimates', () => {
  const outcomes = readOutcomes([
    { ...race, dealt_team_wins: 0, replay_available: true },
    { ...race, race_num: 2, team_wins: 900, replay_available: true }
  ]);

  const random = meetingFields([], outcomes, 'dealt');
  const recorded = meetingFields([], outcomes, 'captured');

  expect(random[0]?.winChance).toBe(0);
  expect(random[1]?.winChance).toBeUndefined();
  expect(random[1]?.replay).toMatchObject({ round: 2, race: 2 });
  expect(recorded[1]?.winChance).toBe(0.9);
});

it('uses only recorded odds when a cup has just a final', () => {
  const outcomes = readOutcomes([{ ...race, round_no: 3, can_draw_moods: true }]);

  const moods = cupMoods(outcomes, 'dealt');

  expect(moods).toMatchObject({ paired: false, mode: 'captured', qualifying: 0, pending: [] });
  expect(moods.moodGap).toBeNull();
});

it('shows signed percentage points separately from excess wins', () => {
  const summary = compareWins(readOutcomes([{ ...race, team_wins: 500, won: true }]));
  if (!summary) throw new Error('Missing race');

  const gap = comparisonKpis(summary).find((kpi) => kpi.id === 'difference');
  expect(gap).toMatchObject({ value: '+50.0 pp', detail: '+0.50 wins', tone: 'over' });
});

it('includes the owner’s unassigned CM recordings and skips unrelated or invalid rows', () => {
  const recording = {
    replay_id: 'first',
    account_id: '42',
    recorded_at: '2026-10-12T08:30:00Z',
    race_kind: 'cm',
    summary: {}
  };
  const page = readSavedRaces(
    [
      recording,
      {
        ...recording,
        replay_id: 'second',
        race_kind: 'champions_meeting',
        cm_id: 4,
        summary: { round_no: 1, race_num: 2 }
      },
      { ...recording, account_id: '43' },
      { ...recording, race_kind: 'room_match' },
      { ...recording, recorded_at: 'invalid' }
    ],
    '42'
  );

  expect(page.count).toBe(5);
  expect(page.rows).toMatchObject([
    { id: 'first', meeting: undefined },
    { id: 'second', meeting: 4, round: 1, race: 2 }
  ]);
});

it('retains the recorded places and separates equal race numbers in different rounds', () => {
  const roster = [
    { team_id: 1, card_id: 101101, is_self: true, rank: 4 },
    { team_id: 2, card_id: 106701, rank: 1 }
  ];
  const [recorded] = readFields([{ ...race, runners: roster }]);
  if (!recorded) throw new Error('Missing race fixture');

  const rates = readOutcomes([
    { ...race, round_no: 1, team_wins: 750, replay_available: false, runners: roster },
    {
      ...race,
      replay_available: true,
      runners: roster.map((entry, i) => ({
        ...entry,
        frame_order: i + 1,
        rank: i === 0 ? null : 1
      }))
    }
  ]);
  const list = meetingFields([recorded], rates);
  expect(list).toHaveLength(2);
  expect(list[0]).toMatchObject({ round: 1, number: 1, winChance: 0.75, replay: undefined });
  expect(list[1]).toMatchObject({
    round: 2,
    number: 1,
    winChance: 0,
    replay: { round: 2, race: 1, canReconstruct: true }
  });
  expect(list[1]?.entrants[0]).toMatchObject({ rank: 4, gate: 1, own: true });
  expect(recorded.entrants[0]?.gate).toBeUndefined();
});

it('keeps aggregate odds while hiding individual race details when race_details_visible is false', () => {
  const outcomes = readOutcomes([
    {
      ...race,
      round_no: 1,
      race_num: 1,
      team_wins: 600,
      dealt_team_wins: 500,
      won: true,
      race_details_visible: false,
      replay_available: true,
      replay_id: 'secret-id',
      runners: [{ team_id: 1, card_id: 101101, is_self: true, rank: 1 }]
    }
  ]);

  expect(outcomes[0]).toMatchObject({
    detailsVisible: false,
    replayId: undefined,
    canReconstruct: false,
    field: undefined
  });
  expect(compareWins(outcomes, 'dealt')).toMatchObject({
    races: 1,
    wins: 1,
    calculated: '50%'
  });
  expect(meetingFields([], outcomes, 'dealt')).toEqual([]);
});

it('combines the specific odds of each matched race and counts tied totals in both tails', () => {
  const outcomes = readOutcomes([
    { ...race, team_wins: 200, won: true },
    { ...race, race_num: 2, team_wins: 900 }
  ]);
  const result = compareWins(outcomes);

  expect(result?.totals).toHaveLength(3);
  expect(result?.totals[0]?.chance).toBeCloseTo(0.08);
  expect(result?.observed.chance).toBeCloseTo(0.74);
  expect(result?.totals[2]?.chance).toBeCloseTo(0.18);
  expect(result?.observed.atMost).toBeCloseTo(0.82);
  expect(result?.observed.atLeast).toBeCloseTo(0.92);
});

it('preserves a recorded upset even when every simulation predicted the opposite', () => {
  const outcomes = readOutcomes([{ ...race, won: true }]);
  const result = compareWins(outcomes);

  expect(result?.observed).toEqual({ wins: 1, chance: 0, atMost: 1, atLeast: 0 });
  expect(result?.tail).toBe(0);
});

it('keeps the observed total and nearly all probability in the compact view of a full cup', () => {
  const outcomes = readOutcomes(
    Array.from({ length: 81 }, (_, index) => ({
      ...race,
      round_no: Math.floor(index / 40) + 1,
      race_num: (index % 40) + 1,
      team_wins: 500,
      won: true
    }))
  );
  const result = compareWins(outcomes);
  if (!result) throw new Error('Missing results');

  const visible = visibleWinTotals(result.totals, result.wins);
  const mass = visible.reduce((sum, total) => sum + total.chance, 0);

  expect(result.totals).toHaveLength(82);
  expect(result.observed.atLeast).toBe(0.5 ** 81);
  expect(visible.length).toBeLessThan(82);
  expect(visible).toContain(result.observed);
  expect(mass).toBeGreaterThanOrEqual(0.999);
});
