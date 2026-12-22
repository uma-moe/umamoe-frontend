import { expect, it } from 'vitest';
import { completion } from './completion';

it('keeps the original calendar day without inventing a time for date-only runs', () => {
  expect(completion('2026-12-17')).toEqual({
    dateTime: '2026-12-17',
    day: '17 Dec 2026',
    time: null
  });
});

it('preserves the instant of a timestamp and gives it a local clock reading', () => {
  const result = completion('2026-12-17T01:02:00+02:00');
  expect(result?.dateTime).toBe('2026-12-16T23:02:00.000Z');
  expect(result?.time).toMatch(/^\d\d:\d\d$/);
});

it('does not label missing or invalid dates as completed', () => {
  expect(completion(null)).toBeNull();
  expect(completion('unknown')).toBeNull();
  expect(completion('2026-02-31')).toBeNull();
});
