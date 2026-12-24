import { expect, it } from 'vitest';
import { publicReplayRows } from '../../../collection/replays/public-replays';
import { readRounds } from '../../../records/records-data';
import { meetingResults } from '../../results';
import { linkMeetingReplays } from '../public-meeting';
import { readOutcome } from '../win-rates';
import { meetingFinal, separateFinalReplay } from './meeting-final';

const final = { cm_id: 1, round_no: 3, wins: 0, losses: 1 };
const share = {
  cm_id: 1,
  share_id: 'share-5',
  race_kind: 'cm',
  recorded_at: '2026-12-24T00:08:00Z',
  summary: { round_no: 5 }
};

function cup(rows: unknown[]) {
  const [meeting] = meetingResults(readRounds(rows), [], new Map());
  if (!meeting) throw new Error('Missing fixture cup');

  return meeting;
}

it('shows one final from merged legacy rounds even when only qualifiers have odds', () => {
  const meeting = cup([
    { cm_id: 1, round_no: 1, wins: 1, losses: 0 },
    final,
    { ...final, round_no: 5, final_rank: 3 }
  ]);
  const outcomes = [
    readOutcome({ cm_id: 1, round_no: 1, race_num: 1, won: true, runs: 1000, team_wins: 830 })
  ];

  const result = meetingFinal({ meeting, outcomes });

  expect(result).toMatchObject({ place: 3, won: false, field: undefined });
  expect(meeting.record?.races).toBe(2);
  expect(outcomes).toHaveLength(1);
});

it('does not count a placement-only final as an extra win', () => {
  const meeting = cup([{ cm_id: 1, round_no: 3, final_rank: 1 }]);

  const result = meetingFinal({ meeting, outcomes: [] });

  expect(result?.place).toBe(1);
  expect(meeting.record).toBeNull();
});

it('keeps an upcoming final with an unfinished lineup out of completed results', () => {
  const race = {
    race_num: 1,
    runners: [{ card_id: 101101, team_id: 1, is_self: true }]
  };
  const meeting = cup([{ ...final, losses: 0, team_json: { races: [race] } }]);

  expect(meeting.fields).toHaveLength(1);
  expect(meetingFinal({ meeting, outcomes: [] })).toBeUndefined();
});

it('shows the public replay and all nine recorded runners without requiring a simulation', () => {
  const meeting = cup([final]);
  const runners = Array.from({ length: 9 }, (_, index) => ({
    team_id: Math.floor(index / 3) + 1,
    card_id: 100101 + index * 100,
    frame_order: index + 1,
    rank: index + 1,
    is_self: index >= 6
  }));
  const rows = publicReplayRows(
    [{ ...share, summary: { round_no: 5, overview: { runners } } }],
    '42'
  );
  const linked = linkMeetingReplays([], rows);

  const result = meetingFinal({
    meeting: { ...meeting, fields: linked.recordings },
    outcomes: linked.outcomes
  });

  expect(result?.field?.entrants).toHaveLength(9);
  expect(result?.field?.replay?.shareId).toBe('share-5');
  expect(result?.won).toBe(false);
  expect(result?.place).toBeUndefined();
  expect(linked.additional).toEqual([]);
});

it('keeps private finals at summary level, even when older data contains the field and recording', () => {
  const race = { race_num: 1, runners: [{ card_id: 101101, team_id: 1, is_self: true, rank: 3 }] };
  const meeting = cup([{ ...final, final_rank: 2, team_json: { races: [race] } }]);
  const outcomes = [
    readOutcome({
      ...final,
      race_num: 1,
      won: false,
      runs: 1000,
      team_wins: 400,
      race_details_visible: false
    })
  ];
  const [overview] = publicReplayRows([share], '42');

  const result = meetingFinal({ meeting, outcomes, overview });

  expect(meeting.fields).toHaveLength(1);
  expect(result).toMatchObject({ place: 2, won: false, field: undefined, recording: undefined });
});

it('moves a single summary-only recording into the final without fabricating a full lineup', () => {
  const rows = publicReplayRows(
    [share, { ...share, share_id: 'other', summary: { round_no: 1 } }],
    '42'
  );
  const meeting = cup([final]);

  const { overview, additional } = separateFinalReplay(rows, []);
  const result = meetingFinal({ meeting, outcomes: [], overview });

  expect(result?.recording?.share_id).toBe('share-5');
  expect(result?.field).toBeUndefined();
  expect(additional.map((row) => row.share_id)).toEqual(['other']);
});

it('does not guess between multiple final recordings', () => {
  const rows = publicReplayRows([share, { ...share, share_id: 'other' }], '42');

  const { overview, additional } = separateFinalReplay(rows, []);

  expect(overview).toBeUndefined();
  expect(additional).toEqual(rows);
});
