import { describe, expect, it } from 'vitest';
import { repeatedStretches } from './repeated-stretches';

type Point = [number, number];

/** One 400 m lap around a 100 m square, one point per metre, without the closing point. */
function squareLap(): Point[] {
  const corners: Point[] = [
    [-50, -50],
    [50, -50],
    [50, 50],
    [-50, 50]
  ];
  return corners.flatMap(([x, z], side) => {
    const [nextX, nextZ] = corners[(side + 1) % corners.length] ?? [x, z];
    return Array.from({ length: 100 }, (_, step): Point => [
      x + ((nextX - x) * step) / 100,
      z + ((nextZ - z) * step) / 100
    ]);
  });
}

function line(points: Point[]) {
  return { distance: points.length - 1, points };
}

describe('repeatedStretches', () => {
  it('finds nothing on a course that runs one lap', () => {
    const oneLap = line([...squareLap(), [-50, -50]]);

    expect(repeatedStretches(oneLap)).toEqual([]);
  });

  it('finds the second lap of a course that runs twice around', () => {
    const twoLaps = line([...squareLap(), ...squareLap(), [-50, -50]]);

    const [secondLap, ...rest] = repeatedStretches(twoLaps);

    expect(rest).toEqual([]);
    expect(secondLap?.end).toBe(800);
    expect(secondLap?.start).toBeGreaterThan(390);
    expect(secondLap?.start).toBeLessThanOrEqual(400);
    expect(secondLap?.lap).toBe(400);
  });

  it('finds the closing stretch of a course that finishes past its own start', () => {
    const lapAndAHalf = line([...squareLap(), ...squareLap().slice(0, 201)]);

    const [overlap] = repeatedStretches(lapAndAHalf);

    expect(overlap?.end).toBe(600);
    expect(overlap?.lap).toBe(400);
  });

  it('ignores a line too short to repeat', () => {
    expect(repeatedStretches({ distance: 0, points: [[0, 0]] })).toEqual([]);
  });
});
