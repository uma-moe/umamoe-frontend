import { afterEach, expect, it, vi } from 'vitest';
import { appHttp } from '@/services/http/app-http';
import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
import {
  readRecordings,
  recentRecordings,
  recordedResults,
  readFinishes
} from './recorded-results';
import * as replay from './meeting-replay';

afterEach(() => vi.restoreAllMocks());

const saved = {
  account_id: '42',
  race_kind: 'cm',
  recorded_at: '2026-10-12T08:30:00Z',
  visibility: 'private',
  replay_id: 'original',
  summary: { course_id: 10606 }
};

it('merges both CM sources once, newest first and only for the linked trainer', async () => {
  const legacy = {
    ...saved,
    replay_id: 'older',
    race_kind: 'champions_meeting',
    recorded_at: '2026-10-11T08:30:00Z'
  };
  const request = vi
    .spyOn(appHttp, 'request')
    .mockResolvedValueOnce([
      saved,
      { ...saved, account_id: '43', replay_id: 'other' },
      { ...saved, replay_id: 'room', race_kind: 'room_match' }
    ])
    .mockResolvedValueOnce([legacy, saved]);

  const rows = await recentRecordings('42', new AbortController().signal);

  expect(rows.map((row) => row.replay_id)).toEqual(['original', 'older']);
  expect(request).toHaveBeenCalledTimes(2);
});

it('does not count the winner as the owner without a known placement', () => {
  const rows = readRecordings([{ ...saved, summary: { winner_card_id: 100101 } }], '42');
  const results = recordedResults(rows);

  expect(results.record).toBeNull();
  expect(results.missing).toEqual(rows);
});

it('keeps the original finish and marks unreadable captures separately', async () => {
  const rows = readRecordings([saved, { ...saved, replay_id: 'unreadable' }], '42');
  const capture: ParsedRaceCapture = {
    fileName: 'original.json',
    source: 'api',
    events: [],
    track: {},
    frames: [],
    runners: Array.from({ length: 9 }, (_, index) => ({
      index,
      name: 'Runner',
      cardId: 100101 + index * 100,
      isPlayer: index < 3,
      raw: { team_id: Math.floor(index / 3) },
      stats: {},
      aptitudes: {},
      skillIds: [],
      result: { finishOrder: index + 1, finishTime: 90, finishDiffTime: 0, runningStyle: 1 }
    }))
  };
  vi.spyOn(replay, 'readMeetingReplay')
    .mockResolvedValueOnce({ kind: 'recording', capture })
    .mockRejectedValueOnce(new Error('Unavailable'));

  const { results, failed } = await readFinishes({
    rows,
    accountId: '42',
    characters: new Map(),
    signal: new AbortController().signal,
    onprogress: vi.fn()
  });
  const recovered = recordedResults([...results.values()]);

  expect(failed).toBe(1);
  expect(recovered.record?.label).toBe('1W / 0L');
  expect(results.get('original')?.summary.overview).toMatchObject({
    course_id: 10606,
    best_rank: 1,
    winner_card_id: 100101
  });
  expect(rows[0]?.summary).toEqual(saved.summary);
});

it('does not continue loading replays after leaving the trainer page', async () => {
  const controller = new AbortController();
  const read = vi.spyOn(replay, 'readMeetingReplay');
  const rows = readRecordings([saved], '42');
  controller.abort();

  const request = readFinishes({
    rows,
    accountId: '42',
    characters: new Map(),
    signal: controller.signal,
    onprogress: vi.fn()
  });

  await expect(request).rejects.toBe(controller.signal.reason);
  expect(read).not.toHaveBeenCalled();
});
