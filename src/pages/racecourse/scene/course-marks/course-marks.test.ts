import { describe, expect, it } from 'vitest';
import type { Course } from '@/pages/competitive/race-analysis/replay/replay-course';
import { courseMarks } from './course-marks';

/** A 1,600 m one-turn course: a straight, a corner, the final corner and the final straight. */
const MILE: Course = {
  raceTrackId: 10006,
  distance: 1600,
  surface: 1,
  turn: 2,
  laneMax: 13500,
  straights: [
    { start: 0, end: 500 },
    { start: 1100, end: 1600 }
  ],
  corners: [
    { start: 500, length: 300 },
    { start: 800, length: 300 }
  ],
  slopes: [
    { start: 300, length: 200, slope: 15000 },
    { start: 600, length: 100, slope: 0 },
    { start: 1200, length: 150, slope: -10000 }
  ]
};

describe('courseMarks', () => {
  it('names the start, the finish and every 200 m in between', () => {
    const { labels } = courseMarks({ course: MILE });

    const boundaries = labels.filter((label) => label.kind === 'boundary');
    const distances = labels.filter((label) => label.kind === 'distance');

    expect(boundaries.map((label) => [label.text, label.distance])).toEqual([
      ['Start', 0],
      ['Finish', 1600]
    ]);
    expect(distances.map((label) => label.text)).toEqual([
      '200 m',
      '400 m',
      '600 m',
      '800 m',
      '1,000 m',
      '1,200 m',
      '1,400 m'
    ]);
  });

  it('spaces the distance names 400 m apart on a long course', () => {
    const { labels } = courseMarks({ course: { ...MILE, distance: 3200 } });

    const distances = labels.filter((label) => label.kind === 'distance');

    expect(distances.map((label) => label.distance)).toEqual([
      400, 800, 1200, 1600, 2000, 2400, 2800
    ]);
  });

  it('lays the section strips outside the lanes, in the course map colours', () => {
    const { marks, labels } = courseMarks({ course: MILE });

    const sectionNames = labels.filter((label) => label.kind === 'section');
    const sectionStrips = marks.filter((mark) => mark.inner > 13.5);

    expect(sectionNames.map((label) => label.text)).toEqual([
      'Straight',
      'Corner 1',
      'Final corner',
      'Final straight'
    ]);
    expect(sectionStrips.map((mark) => [mark.start, mark.end, mark.color])).toEqual([
      [0, 500, '#64918c'],
      [500, 800, '#7b7ea8'],
      [800, 1100, '#bb9148'],
      [1100, 1600, '#419168']
    ]);
  });

  it('lays a slope strip inside the rail for each hill and leaves level ground bare', () => {
    const { marks, labels } = courseMarks({ course: MILE });

    const slopeStrips = marks.filter((mark) => mark.outer < 0);
    const slopeNames = labels.filter((label) => label.kind === 'slope');

    expect(slopeStrips.map((mark) => [mark.start, mark.end, mark.color])).toEqual([
      [300, 500, '#bd7581'],
      [1200, 1350, '#719bdd']
    ]);
    expect(slopeNames.map((label) => label.distance)).toEqual([400, 1275]);
  });

  it('checkers the finish across the whole lane width, ending on the line', () => {
    const { marks } = courseMarks({ course: MILE });

    const darkSquares = marks.filter((mark) => mark.color === '#10161d');

    expect(darkSquares.length).toBeGreaterThan(0);
    expect(Math.max(...darkSquares.map((mark) => mark.end))).toBe(1600);
    expect(Math.min(...darkSquares.map((mark) => mark.start))).toBe(1597);
    expect(Math.max(...darkSquares.map((mark) => mark.outer))).toBeLessThanOrEqual(13.5);
  });

  it('draws the final spurt line across the lanes at two thirds of the course', () => {
    const { marks, labels } = courseMarks({ course: { ...MILE, distance: 1500 } });

    const spurtLine = marks.find(
      (mark) => mark.color === '#dfba72' && mark.inner === 0 && mark.outer === 13.5
    );
    const spurtName = labels.find((label) => label.kind === 'phase');

    expect(spurtLine).toMatchObject({ start: 999.25, end: 1000.75 });
    expect(spurtName).toMatchObject({ text: 'Final spurt', distance: 1000 });
  });

  it('dashes the outer edge in the spurt colour from the spurt line to the finish', () => {
    const { marks } = courseMarks({ course: MILE });

    const dashes = marks.filter((mark) => mark.color === '#dfba72' && mark.inner > 0);

    expect(dashes.length).toBeGreaterThan(1);
    expect(Math.min(...dashes.map((mark) => mark.start))).toBeCloseTo(1066.67, 2);
    expect(Math.max(...dashes.map((mark) => mark.end))).toBe(1600);
    expect(dashes.every((mark) => mark.outer === 13.5)).toBe(true);
  });
});

describe('courseMarks on track run twice', () => {
  const SECOND_PASS = { start: 1100, end: 1600 };

  it('names the second pass and tints it more strongly than the rest of the course', () => {
    const { marks, labels } = courseMarks({ course: MILE, repeats: [SECOND_PASS] });

    const tints = marks.filter(
      (mark) => mark.inner === 0 && mark.outer === 13.5 && mark.opacity < 1
    );
    const repeatName = labels.find((label) => label.kind === 'repeat');

    expect(tints.map((mark) => [mark.start, mark.end])).toEqual([
      [0, 1600],
      [1100, 1600]
    ]);
    expect(repeatName).toMatchObject({ text: 'Run twice', distance: 1350 });
  });

  it('moves the second pass strips one strip further from the lanes', () => {
    const { marks } = courseMarks({ course: MILE, repeats: [{ start: 1200, end: 1600 }] });

    const finalStraightStrips = marks.filter((mark) => mark.color === '#419168');
    const downhillStrips = marks.filter((mark) => mark.color === '#719bdd');

    expect(finalStraightStrips.map((mark) => [mark.start, mark.end, mark.inner])).toEqual([
      [1100, 1200, 14.5],
      [1200, 1600, 20.5]
    ]);
    expect(downhillStrips.map((mark) => [mark.start, mark.end, mark.outer])).toEqual([
      [1200, 1350, -7]
    ]);
  });

  it('names a second pass section and slope a row beyond the first pass names', () => {
    const { labels } = courseMarks({ course: MILE, repeats: [{ start: 1100, end: 1600 }] });

    const straight = labels.find((label) => label.text === 'Straight');
    const finalStraight = labels.find((label) => label.text === 'Final straight');
    const uphill = labels.find((label) => label.kind === 'slope' && label.distance === 400);
    const downhill = labels.find((label) => label.kind === 'slope' && label.distance === 1275);

    expect(finalStraight?.lateral).toBe((straight?.lateral ?? 0) + 16);
    expect(downhill?.lateral).toBe((uphill?.lateral ?? 0) - 16);
  });

  it('sets the second pass distance names one row further into the infield', () => {
    const { labels } = courseMarks({ course: MILE, repeats: [SECOND_PASS] });

    const firstPass = labels.find((label) => label.text === '1,000 m');
    const secondPass = labels.find((label) => label.text === '1,200 m');

    expect(secondPass?.lateral).toBe((firstPass?.lateral ?? 0) - 16);
  });
});
