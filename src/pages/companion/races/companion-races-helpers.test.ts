import { describe, expect, it } from 'vitest';
import type { CourseData } from '@/pages/competitive/race-analysis/replay/replay-course';
import type { LiveRaceDataPayload } from '../companion-live-state';
import type { RecordedRaceItem } from './companion-races-client';
import {
  canShowLiveRacePayload,
  countRecordedRacesByKind,
  countRecordedRacesBySource,
  filterRecordedRaces,
  formatCourseLabel,
  formatFileSize,
  formatLiveRaceHeadline,
  formatRaceSummary,
  formatRaceTimestamp,
  liveRaceKindLabel,
  recordedRaceKindLabel,
  recordedRaceSourceLabel
} from './companion-races-helpers';

const sampleCourses: CourseData = {
  names: { 10601: 'Tokyo', 10501: 'Nakayama' },
  courses: {
    '10602': {
      raceTrackId: 10601,
      distance: 2400,
      surface: 1,
      turn: 2,
      corners: [],
      straights: [],
      slopes: []
    },
    '10503': {
      raceTrackId: 10501,
      distance: 1800,
      surface: 2,
      turn: 1,
      corners: [],
      straights: [],
      slopes: []
    }
  }
};

function makeItem(overrides: Partial<RecordedRaceItem> = {}): RecordedRaceItem {
  return {
    id: 'r1',
    source: 'local',
    kind: 'cm',
    recordedAtMs: Date.UTC(2026, 4, 10, 14, 30),
    courseId: null,
    raceId: null,
    cmId: null,
    rounds: null,
    totalScore: null,
    opponent: null,
    ...overrides
  };
}

describe('companion race labels and course formatting', () => {
  it('maps live race kinds to readable labels', () => {
    expect(liveRaceKindLabel('career')).toBe('Career');
    expect(liveRaceKindLabel('cm')).toBe('Champions Meeting');
    expect(liveRaceKindLabel('room_match')).toBe('Room Match');
    expect(liveRaceKindLabel('tt')).toBe('Team Trials');
    expect(liveRaceKindLabel('other')).toBe('Live Race');
  });

  it('maps recorded race kinds and sources without middots or em-dashes', () => {
    expect(recordedRaceKindLabel('cm')).toBe('CM');
    expect(recordedRaceKindLabel('room_match')).toBe('Room Match');
    expect(recordedRaceKindLabel('tt')).toBe('Team Trials');
    expect(recordedRaceSourceLabel('local')).toBe('Local');
    expect(recordedRaceSourceLabel('cloud')).toBe('Cloud');
    expect(recordedRaceSourceLabel('both')).toBe('Local / Cloud');
  });

  it('resolves course labels with track name, distance, and surface', () => {
    expect(formatCourseLabel(10602, sampleCourses)).toBe('Tokyo 2,400 m Turf');
    expect(formatCourseLabel(10503, sampleCourses)).toBe('Nakayama 1,800 m Dirt');
    expect(formatCourseLabel(99999, sampleCourses)).toBe('Course 99999');
    expect(formatCourseLabel(null, sampleCourses)).toBeNull();
  });

  it('formats live race banner headlines with optional course resolution', () => {
    const withCourse: LiveRaceDataPayload = {
      capture_id: 'live-1',
      race_kind: 'cm',
      active: true,
      captured_at_ms: 1000,
      replay_id: null,
      race_id: null,
      cm_id: 22,
      course_id: 10602,
      summary: {},
      payload: {}
    };
    const withoutCourse: LiveRaceDataPayload = {
      ...withCourse,
      race_kind: 'other',
      course_id: null
    };

    expect(formatLiveRaceHeadline(withCourse, sampleCourses)).toBe(
      'Champions Meeting at Tokyo 2,400 m Turf'
    );
    expect(formatLiveRaceHeadline(withoutCourse, sampleCourses)).toBe('Live Race');
  });
});

describe('recorded race summaries and formatting', () => {
  it('formats Champions Meeting summaries with resolved course', () => {
    const item = makeItem({ kind: 'cm', cmId: 22, courseId: 10602 });

    const summary = formatRaceSummary(item, sampleCourses);

    expect(summary).toBe('CM 22, Tokyo 2,400 m Turf');
  });

  it('formats Team Trials summaries with rounds, total score, and opponent', () => {
    const item = makeItem({
      kind: 'tt',
      rounds: 5,
      totalScore: 523400,
      opponent: 'SpeChan'
    });

    const summary = formatRaceSummary(item, sampleCourses);

    expect(summary).toBe('5 rounds, 523,400 pts, vs SpeChan');
  });

  it('falls back to race id, local file name, or hyphen when metadata is missing', () => {
    expect(formatRaceSummary(makeItem({ raceId: 77 }))).toBe('Race 77');
    expect(
      formatRaceSummary(
        makeItem({
          localEntry: {
            kind: 'room_match',
            fileName: 'room_1.json.gz',
            sizeBytes: 2048,
            modifiedAtMs: 1000
          }
        })
      )
    ).toBe('room_1.json.gz');
    expect(formatRaceSummary(makeItem())).toBe('-');
  });

  it('formats timestamps and file sizes with hyphen for missing values', () => {
    expect(formatRaceTimestamp(0)).toBe('-');
    expect(formatRaceTimestamp(NaN)).toBe('-');
    expect(formatRaceTimestamp(Date.UTC(2026, 4, 10, 14, 30))).not.toBe('-');

    expect(formatFileSize(0)).toBe('-');
    expect(formatFileSize(null)).toBe('-');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2.0 KB');
    expect(formatFileSize(2 * 1024 * 1024)).toBe('2.00 MB');
  });
});

describe('race filtering, counts, and live payload checks', () => {
  it('filters recorded races and counts by kind and source', () => {
    const items = [
      makeItem({ id: '1', kind: 'cm', source: 'local' }),
      makeItem({ id: '2', kind: 'tt', source: 'cloud' }),
      makeItem({ id: '3', kind: 'room_match', source: 'both' }),
      makeItem({ id: '4', kind: 'cm', source: 'cloud' })
    ];

    expect(filterRecordedRaces(items, 'all')).toHaveLength(4);
    expect(filterRecordedRaces(items, 'cm').map((item) => item.id)).toEqual(['1', '4']);
    expect(filterRecordedRaces(items, 'tt').map((item) => item.id)).toEqual(['2']);
    expect(countRecordedRacesByKind(items)).toEqual({
      all: 4,
      cm: 2,
      room_match: 1,
      tt: 1
    });
    expect(countRecordedRacesBySource(items)).toEqual({
      local: 1,
      cloud: 2,
      both: 1
    });
  });

  it('checks whether a live race carries an analyzable payload', () => {
    const emptyLive: LiveRaceDataPayload = {
      capture_id: 'live-1',
      race_kind: 'cm',
      active: true,
      captured_at_ms: 1000,
      replay_id: null,
      race_id: null,
      cm_id: null,
      course_id: null,
      summary: {},
      payload: {}
    };
    const populatedLive: LiveRaceDataPayload = {
      ...emptyLive,
      payload: { race_horse_data_array: [] }
    };

    expect(canShowLiveRacePayload(null)).toBe(false);
    expect(canShowLiveRacePayload(emptyLive)).toBe(false);
    expect(canShowLiveRacePayload(populatedLive)).toBe(true);
  });
});
