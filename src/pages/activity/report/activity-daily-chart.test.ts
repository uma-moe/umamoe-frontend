import { expect, it } from 'vitest';
import type { DailyActivity } from '@/lib/activity/activity-types';
import { activityDailyChartOption } from './activity-daily-chart';

const emptyDay: DailyActivity = {
  day: '2026-01-01',
  active_seconds: 0,
  careers: 0,
  fan_gain: 0,
  sessions: 0,
  longest_session_sec: 0,
  distinct_hours: 0
};

it('plots the entire 60-day window in order without changing the report', () => {
  const newestFirst = Array.from({ length: 60 }, (_, index) => ({
    ...emptyDay,
    day: new Date(Date.UTC(2026, 0, 60 - index)).toISOString().slice(0, 10)
  }));
  const label = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC'
  });
  const expectedDates = newestFirst.map((row) => label.format(new Date(row.day))).reverse();

  const chart = activityDailyChartOption(newestFirst, true);

  expect(chart.xAxis).toMatchObject({ data: expectedDates });
  expect(newestFirst[0]?.day).toBe('2026-03-01');
});

it('keeps all three series at zero for a day with no observed play', () => {
  const chart = activityDailyChartOption([emptyDay], false);

  expect(chart.series).toEqual([
    expect.objectContaining({ name: 'Fan gain', data: [expect.closeTo(0)] }),
    expect.objectContaining({ name: 'Bias', data: [expect.closeTo(0)] }),
    expect.objectContaining({ name: 'Active time', data: [expect.closeTo(0)] })
  ]);
});
