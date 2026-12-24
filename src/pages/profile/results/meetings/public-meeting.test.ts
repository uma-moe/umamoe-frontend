import { it, expect } from 'vitest';
import { publicReplayRows, meetingReplayLabel } from '../../collection/replays/public-replays';
import { linkMeetingReplays } from './public-meeting';
import { readOutcome, meetingFields } from './win-rates';

const result = {
  cm_id: 1,
  round_no: 3,
  race_num: 1,
  runs: 1000,
  team_wins: 400,
  won: false,
  runners: [{ team_id: 1, card_id: 100601, is_self: true, rank: 3 }]
};
const replay = {
  share_id: 'share-5',
  recorded_at: '2026-12-24T00:08:00Z',
  race_kind: 'cm',
  cm_id: 1,
  race_id: 600039,
  summary: { round_no: 5 }
};

it('uses a public recording once when its round and race match a visible simulated lineup', () => {
  const rows = publicReplayRows([replay, { ...replay, cm_id: 2, share_id: 'second-cup' }], '42');
  const resultRows = [readOutcome(result)];
  const linked = linkMeetingReplays(resultRows, rows);
  const fields = meetingFields([], linked.outcomes);

  expect(linked.additional.map((row) => row.share_id)).toEqual(['second-cup']);
  expect(fields).toHaveLength(1);
  expect(fields[0]?.replay?.shareId).toBe('share-5');
  expect(resultRows[0]?.shareId).toBeUndefined();
});

it('does not guess which qualifier to open when a replay has no race number', () => {
  const rows = publicReplayRows([{ ...replay, summary: { round_no: 1 } }], '42');
  const linked = linkMeetingReplays([readOutcome({ ...result, round_no: 1 })], rows);

  expect(linked.outcomes[0]?.shareId).toBeUndefined();
  expect(linked.additional.map(meetingReplayLabel)).toEqual(['Round 1 / Race #600039']);
});

it('keeps a private match hidden if permissions changed after the replay list loaded', () => {
  const rows = publicReplayRows([replay], '42');
  const linked = linkMeetingReplays(
    [readOutcome({ ...result, race_details_visible: false })],
    rows
  );

  expect(linked.additional).toEqual([]);
  expect(meetingFields([], linked.outcomes)).toEqual([]);
});

const runners = Array.from({ length: 9 }, (_, i) => ({
  frame_order: i + 1,
  card_id: 100101 + i * 100,
  team_id: 1 + Math.floor(i / 3),
  rank: i + 1,
  is_self: i < 3
}));
const trainers = [
  { team_id: 2, trainer_id: '312', trainer_name: 'Mio', gates: [4, 5, 6], has_profile: true }
];
const summary = { round_no: 3, race_num: 1, overview: { runners, trainers } };

it('shows an identified public lineup and its full recording without inventing a simulation', () => {
  const rows = publicReplayRows([{ ...replay, summary }], '42');

  const linked = linkMeetingReplays([], rows);

  expect(linked.outcomes).toEqual([]);
  expect(linked.additional).toEqual([]);
  expect(linked.recordings[0]?.entrants).toHaveLength(9);
  expect(linked.recordings[0]?.trainers).toEqual([
    { team: 2, id: '312', name: 'Mio', hasProfile: true }
  ]);
  expect(linked.recordings[0]?.replay?.shareId).toBe('share-5');
});

it('prefers the verified share when multiple recordings have the same lobby number', () => {
  const rows = publicReplayRows(
    [
      { ...replay, summary },
      { ...replay, share_id: 'other' }
    ],
    '42'
  );
  const rate = readOutcome({ ...result, won: true, replay_share_id: replay.share_id, runners });

  const linked = linkMeetingReplays([rate], rows);

  expect(linked.additional.map((row) => row.share_id)).toEqual(['other']);
  expect(linked.recordings).toHaveLength(0);
  expect(linked.outcomes[0]?.field?.trainers?.[0]?.name).toBe('Mio');
  expect(linked.outcomes[0]?.shareId).toBe(replay.share_id);
});

it('withholds names, IDs and replay references for private results', () => {
  const privateRace = readOutcome({
    ...result,
    replay_share_id: replay.share_id,
    race_details_visible: false,
    runners: runners.map((runner) => ({
      ...runner,
      trainer_id: runner.team_id,
      trainer_name: 'Hidden'
    }))
  });
  const visible = readOutcome({ ...result, runners });

  expect(privateRace.field).toBeUndefined();
  expect(privateRace.shareId).toBeUndefined();
  expect(meetingFields(visible.field ? [visible.field] : [], [privateRace])).toEqual([]);
});

it('keeps recorded finishes and assigns remapped trainers by gate and card across both histories', () => {
  const simulated = runners.map((runner) => ({
    ...runner,
    rank: runner.rank === 1 ? 1 : null,
    team_id: 4 - runner.team_id,
    trainer_id: runner.team_id === 3 ? '456' : undefined,
    trainer_name: runner.team_id === 3 ? 'Ren' : undefined
  }));
  const outcome = readOutcome({ ...result, won: true, runners: simulated });
  const rows = publicReplayRows([{ ...replay, summary }], '42');
  const recorded = linkMeetingReplays([], rows).recordings;

  const linked = linkMeetingReplays([outcome], rows);
  const merged = meetingFields(recorded, [outcome]);

  for (const field of [linked.outcomes[0]?.field, merged[0]]) {
    expect(field?.trainers).toMatchObject([
      { team: 2, id: '312', name: 'Mio' },
      { team: 3, id: '456', name: 'Ren' }
    ]);
    expect(field?.entrants.find((runner) => runner.gate === 9)?.rank).toBe(9);
  }
});

it('does not transfer an identity from a different lineup with the same team number', () => {
  const other = runners.map((runner) => ({
    ...runner,
    rank: null,
    card_id: runner.frame_order === 7 ? 999901 : runner.card_id,
    trainer_id: runner.team_id === 3 ? '456' : undefined
  }));
  const outcome = readOutcome({ ...result, won: true, runners: other });
  const rows = publicReplayRows([{ ...replay, summary }], '42');
  const recorded = linkMeetingReplays([], rows).recordings;

  const linked = linkMeetingReplays([outcome], rows);
  const merged = meetingFields(recorded, [outcome]);

  expect(linked.outcomes[0]?.shareId).toBeUndefined();
  expect(linked.additional).toEqual(rows);
  expect(merged[0]?.trainers).toEqual([{ team: 2, id: '312', name: 'Mio', hasProfile: true }]);
});
