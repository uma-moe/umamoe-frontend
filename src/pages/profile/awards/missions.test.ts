import profileFixture from '../../../../tests/fixtures/resources/profile_catalog.json';
import { expect, it } from 'vitest';
import { missionTiming, readMissions } from './missions';

const routine = new Set(profileFixture.routineDailies);

it('reads completed IDs and keeps partial progress including zero separate', () => {
  const mission = { kind: 'achievement', item_id: 301000, meta_json: { category: 'mission' } };
  const rows = readMissions(
    [
      mission,
      { ...mission, item_id: 301001, meta_json: { category: 'mission', progress: 0 } },
      {
        ...mission,
        item_id: 301002,
        meta_json: { category: 'mission', progress: 3, completed: true }
      },
      { kind: 'title', item_id: 301003 }
    ],
    routine
  );
  expect(rows.size).toBe(3);
  expect(rows.get(301000)?.complete).toBe(true);
  expect(rows.get(301001)).toMatchObject({ progress: 0, complete: false });
  expect(rows.get(301002)?.complete).toBe(true);
});
it('does not count unrelated or malformed records as achievements', () => {
  const rows = readMissions(
    [
      { kind: 'achievement', item_id: 1 },
      { kind: 'mission', item_id: 2, meta_json: { progress: -1 } }
    ],
    routine
  );
  expect(rows.size).toBe(0);
});

it('excludes routine and club dailies but keeps daily event IDs in synced progress', () => {
  const rows = readMissions(
    [100000, 100017, 2000001, 2100010, 3000001, 3000003, 301001].map((item_id) => ({
      kind: 'mission',
      item_id
    })),
    routine
  );

  expect([...rows.keys()]).toEqual([2000001, 2100010, 301001]);
});

it('distinguishes scheduled, open and ended events in UTC', () => {
  const start = Date.parse('2025-07-06T22:00:00Z');
  const end = Date.parse('2025-07-07T15:00:00Z');
  const event = { start, end };

  expect(missionTiming(event, start - 1)).toBe('Opens 6 Jul 2025');
  expect(missionTiming(event, start)).toBe('Ends 7 Jul 2025');
  expect(missionTiming(event, end)).toBe('Ended 7 Jul 2025');
});
