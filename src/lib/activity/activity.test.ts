import { describe, expect, it } from 'vitest';
import {
  buildCareerBuckets,
  buildEvidenceGroups,
  buildSessionRows,
  formatDuration,
  scoreBand,
  scoreTone,
  verdictLabel
} from './activity';
import type { ActivityScore } from './activity-types';

describe('activity parity logic', () => {
  it('retains Angular score bands and duration formatting', () => {
    expect([39, 40, 60, 75, 90].map(scoreBand)).toEqual([
      'Low',
      'Watch',
      'Elevated',
      'High',
      'Critical'
    ]);
    expect([39, 40, 59, 60, 74, 75, 89, 90].map(scoreTone)).toEqual([
      'low',
      'watch',
      'watch',
      'elevated',
      'elevated',
      'high',
      'high',
      'critical'
    ]);
    expect(
      [
        'strong_automation_signal',
        'very_high_suspicion',
        'schedule_suspicion',
        'below_threshold',
        'unknown'
      ].map(verdictLabel)
    ).toEqual([
      'Automation-like pattern',
      'Rate anomaly',
      'Schedule pattern',
      'Below threshold',
      'Activity pattern'
    ]);
    expect(formatDuration(90061)).toBe('1d 1h');
  });

  it('groups evidence and five-minute career buckets consistently', () => {
    const score = {
      career_length_buckets: [2, 3, 4, 5],
      short_fan_gain_score_buckets: [1, 2, 3, 0]
    } as ActivityScore;

    expect(
      buildCareerBuckets(score)
        .slice(0, 3)
        .map((row) => row.count)
    ).toEqual([2, 3, 4]);
    expect(
      buildEvidenceGroups([
        {
          key: 'short_high_fan_careers',
          label: '',
          severity: '',
          confidence: '',
          message: '',
          display_value: ''
        },
        {
          key: 'heatmap_coverage',
          label: '',
          severity: '',
          confidence: '',
          message: '',
          display_value: ''
        }
      ]).map((group) => group.key)
    ).toEqual(['automation', 'schedule']);
  });
});

describe('activity sessions', () => {
  it('keeps the session windows in the same UTC day as the report', () => {
    const [day] = buildSessionRows([
      {
        day: '2026-08-20',
        started_at: '2026-08-21T00:15:00+02:00',
        ended_at: '2026-08-21T01:15:00+02:00',
        observed_seconds: 3600,
        playtime_seconds: 0,
        careers: 0,
        fan_gain: 0
      }
    ]);

    expect(day).toMatchObject({
      windowLabel: '22:15 – 23:15',
      activeSeconds: 0,
      idleSeconds: 3600
    });
  });

  it('sums the observed sessions without counting the break between them', () => {
    const first = {
      started_at: '2026-08-20T08:00:00Z',
      ended_at: '2026-08-20T09:00:00Z',
      duration_seconds: 3600,
      active_seconds: 2400,
      careers: 1,
      fan_gain: 120000
    };
    const second = {
      ...first,
      started_at: '2026-08-20T12:00:00Z',
      ended_at: '2026-08-20T13:00:00Z'
    };

    const [day] = buildSessionRows([
      {
        started_at: first.started_at,
        ended_at: second.ended_at,
        longest_session_sec: 3600,
        careers: 2,
        fan_gain: 240000,
        sessions: [first, second]
      }
    ]);

    expect(day).toMatchObject({
      observedSeconds: 7200,
      activeSeconds: 4800,
      idleSeconds: 2400,
      sessionCount: 2
    });
  });
});
