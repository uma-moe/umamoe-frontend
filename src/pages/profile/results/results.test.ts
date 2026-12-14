import { it, expect } from 'vitest';
import { readRunners, readRounds } from '../records/records-data';
import { runnerHistory, eventPerformance, meetingResults } from './results';
it('weights runner rates by starts and keeps the team record separate', () => {
  const runners = readRunners(
    [
      {
        cm_id: 1,
        trained_chara_id: 8,
        card_id: 42,
        race_count: 4,
        win_count: 3,
        history_json: [{ rank: 2 }, 1, 0]
      },
      { cm_id: 2, trained_chara_id: 9, card_id: 42, race_count: 1, win_count: 0 }
    ],
    'cm'
  );
  const items = meetingResults(
    readRounds([{ cm_id: 1, round_no: 1, wins: 4, losses: 1 }]),
    runners,
    new Map()
  );
  const history = runnerHistory(items, (r) => r.card ?? undefined);
  expect(history[0]).toMatchObject({ starts: 5, wins: 3 });
  expect(runners[0]?.finishes).toEqual([2, 1]);
  const meeting = items.find((r) => r.id === 1);
  if (!meeting) throw new Error('Missing event');
  expect(eventPerformance(meeting, 'cm').value).toBe(80);
});
