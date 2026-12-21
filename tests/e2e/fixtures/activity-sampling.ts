import { activityReport } from './api';

const sampleMinutes = [11, 12, 14, 15, 16, 18, 20, 21, 22, 23];
const samples = sampleMinutes.map((minute, index) => {
  const finishes = minute === 15 || minute === 20;
  const gap = (minute - (sampleMinutes[index - 1] ?? 10)) * 60;

  return {
    snapshot_id: minute,
    snapshot_time: `2026-08-20T12:${minute}:00Z`,
    circle_id: 7,
    fans: 100000000 + Math.floor(minute / 5) * 900000,
    fan_delta: finishes ? 900000 : 0,
    gap_seconds: gap,
    last_login: '2026-08-20T11:50:00Z',
    login_changed: false,
    tight_gap: true,
    career_count: finishes ? 1 : 0,
    active_seconds: finishes ? 300 : 0,
    observed_runtime_seconds: finishes ? gap : 0
  };
});

export const minuteReport = {
  ...activityReport,
  short_career_snapshots: activityReport.short_career_snapshots.map((career) => {
    const index = samples.findIndex((sample) => sample.snapshot_time === career.snapshot_time);
    const current = samples[index];
    const previous = samples[index - 1];
    if (!current || !previous) throw new Error('Missing short-career sample');

    return {
      ...career,
      snapshot_id: current.snapshot_id,
      previous_snapshot_id: previous.snapshot_id,
      previous_snapshot_time: previous.snapshot_time,
      previous_snapshot_fans: previous.fans,
      current_fans: current.fans,
      fan_gain: current.fan_delta,
      snapshot_gap_seconds: current.gap_seconds,
      career_length_seconds: career.is_high_fan_short ? 520 : 630,
      fans_per_minute: career.is_high_fan_short ? 103846 : 85714,
      short_training_score: career.is_high_fan_short ? 1.731 : 0,
      prior_snapshots: samples.slice(index - 3, index),
      next_snapshots: samples.slice(index + 1, index + 4)
    };
  })
};
