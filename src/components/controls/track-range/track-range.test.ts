import { describe, expect, it } from 'vitest';
import {
  clampDistance,
  commitTypedDistance,
  describeTrackPosition,
  normalizeTrackRange,
  panTrackRange,
  snapDistance,
  sweepTrackRange,
  trackPhases,
  trackSections,
  trackSlopes,
  updateTrackEdge,
  type TrackRangeCourse
} from './track-range';

const sampleCourse: TrackRangeCourse = {
  distance: 2400,
  straights: [
    { start: 0, end: 400 },
    { start: 900, end: 1300 },
    { start: 1850, end: 2400 }
  ],
  corners: [
    { start: 400, length: 500 },
    { start: 1300, length: 550 }
  ],
  slopes: [
    { start: 500, length: 200, slope: 15000 },
    { start: 1100, length: 250, slope: -12000 }
  ]
};

describe('track-range math', () => {
  it('clamps and snaps distances while preserving endpoints', () => {
    expect(clampDistance(-50, 2400)).toBe(0);
    expect(clampDistance(2600, 2400)).toBe(2400);
    expect(snapDistance(413.4, 2400, 1)).toBe(413);
    expect(snapDistance(413, 2400, 25)).toBe(425);
    expect(snapDistance(2399, 2400, 25)).toBe(2400);
    expect(snapDistance(1598, 1600, 25)).toBe(1600);
    expect(snapDistance(0, 1600, 25)).toBe(0);
  });

  it('normalizes optional ranges and enforces start <= end', () => {
    expect(normalizeTrackRange({ start: undefined, end: undefined, distance: 2400 })).toEqual({
      start: 0,
      end: 2400,
      narrowed: false
    });

    expect(normalizeTrackRange({ start: 600, end: 1400, distance: 2400 })).toEqual({
      start: 600,
      end: 1400,
      narrowed: true
    });

    expect(normalizeTrackRange({ start: 1800, end: 1200, distance: 2400 })).toEqual({
      start: 1200,
      end: 1200,
      narrowed: true
    });
  });

  it('updates individual edges without crossing and clears nullable bounds at track ends', () => {
    const movedStart = updateTrackEdge({
      edge: 'start',
      value: 612,
      start: undefined,
      end: undefined,
      distance: 2400,
      step: 25,
      nullable: true
    });
    expect(movedStart).toEqual({ start: 600, end: undefined });

    const blockedStart = updateTrackEdge({
      edge: 'start',
      value: 1500,
      start: 600,
      end: 1200,
      distance: 2400,
      step: 25,
      nullable: true
    });
    expect(blockedStart).toEqual({ start: 1200, end: 1200 });

    const resetBack = updateTrackEdge({
      edge: 'start',
      value: 0,
      start: 600,
      end: undefined,
      distance: 2400,
      step: 25,
      nullable: true
    });
    expect(resetBack).toEqual({ start: undefined, end: undefined });

    const concreteStart = updateTrackEdge({
      edge: 'start',
      value: 0,
      start: 600,
      end: 2400,
      distance: 2400,
      step: 25,
      nullable: false
    });
    expect(concreteStart).toEqual({ start: 0, end: 2400 });
  });

  it('pans a narrowed window while preserving its span', () => {
    const panned = panTrackRange({
      delta: 300,
      anchorStart: 400,
      anchorEnd: 1000,
      distance: 2400,
      step: 25,
      nullable: true
    });
    expect(panned).toEqual({ start: 700, end: 1300 });

    const clampedToFinish = panTrackRange({
      delta: 2000,
      anchorStart: 400,
      anchorEnd: 1000,
      distance: 2400,
      step: 25,
      nullable: true
    });
    expect(clampedToFinish).toEqual({ start: 1800, end: undefined });
  });

  it('sweeps a range in either drag direction', () => {
    const forward = sweepTrackRange({
      anchor: 600,
      current: 1200,
      distance: 2400,
      step: 25,
      nullable: true
    });
    expect(forward).toEqual({ start: 600, end: 1200 });

    const reverse = sweepTrackRange({
      anchor: 1200,
      current: 600,
      distance: 2400,
      step: 25,
      nullable: true
    });
    expect(reverse).toEqual({ start: 600, end: 1200 });
  });

  it('commits typed distances cleanly and preserves start <= end', () => {
    const typedStart = commitTypedDistance({
      edge: 'start',
      raw: '800',
      start: undefined,
      end: undefined,
      distance: 2400,
      nullable: true
    });
    expect(typedStart).toEqual({ start: 800, end: undefined, valid: true });

    const typedPastEnd = commitTypedDistance({
      edge: 'start',
      raw: '1600',
      start: 600,
      end: 1200,
      distance: 2400,
      nullable: true
    });
    expect(typedPastEnd).toEqual({ start: 1600, end: 1600, valid: true });

    const cleared = commitTypedDistance({
      edge: 'start',
      raw: '',
      start: 800,
      end: 1200,
      distance: 2400,
      nullable: true
    });
    expect(cleared).toEqual({ start: undefined, end: 1200, valid: true });

    const zeroEnd = commitTypedDistance({
      edge: 'end',
      raw: '0',
      start: undefined,
      end: undefined,
      distance: 2400,
      nullable: true
    });
    expect(zeroEnd).toEqual({ start: undefined, end: 0, valid: true });
  });
});

describe('track-range course bands', () => {
  it('builds race phases, numbered sections, and slope bands', () => {
    const phases = trackPhases(2400);
    expect(phases.map((p) => [p.label, p.start, p.end])).toEqual([
      ['Early', 0, 400],
      ['Mid race', 400, 1600],
      ['Late race', 1600, 2000],
      ['Final leg', 2000, 2400]
    ]);

    const sections = trackSections(sampleCourse);
    expect(sections.map((s) => [s.label, s.start, s.end])).toEqual([
      ['Straight', 0, 400],
      ['Corner 1', 400, 900],
      ['Straight', 900, 1300],
      ['Final corner', 1300, 1850],
      ['Final straight', 1850, 2400]
    ]);

    const slopes = trackSlopes(sampleCourse);
    expect(slopes.map((s) => [s.label, s.start, s.end])).toEqual([
      ['Level', 0, 500],
      ['Uphill +1.5%', 500, 700],
      ['Level', 700, 1100],
      ['Downhill -1.2%', 1100, 1350],
      ['Level', 1350, 2400]
    ]);

    expect(describeTrackPosition(600, 2400, sampleCourse)).toBe('Mid race, Corner 1, Uphill +1.5%');
    expect(describeTrackPosition(2400, 2400, sampleCourse)).toBe('Final leg, Final straight');
  });

  it('omits slopes when a course is completely flat', () => {
    expect(trackSlopes({ distance: 1200, slopes: [] })).toEqual([]);
    expect(trackSections(undefined)).toEqual([]);
  });
});
