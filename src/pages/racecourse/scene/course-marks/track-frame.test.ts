import { describe, expect, it } from 'vitest';
import { fitTrackFrame } from './track-frame';

type Point = [number, number];

/** A 400 m lap around a 100 m square in model space, one point per metre, ending where it began. */
function squareLap(): Point[] {
  const corners: Point[] = [
    [-50, -50],
    [50, -50],
    [50, 50],
    [-50, 50]
  ];
  const lap: Point[] = [];
  for (let side = 0; side < corners.length; side += 1) {
    const [x, z] = corners[side]!;
    const [nextX, nextZ] = corners[(side + 1) % corners.length]!;
    for (let step = 0; step < 100; step += 1)
      lap.push([x + ((nextX - x) * step) / 100, z + ((nextZ - z) * step) / 100]);
  }
  lap.push(corners[0]!);
  return lap;
}

/** The simulator hands the line over mirrored on X, which is the only transform applied. */
function simulatorLine(model: readonly Point[]) {
  return { distance: model.length - 1, points: model.map(([x, z]): Point => [-x, z]) };
}

const FLAT = () => 1;
const CENTRE = { x: 0, z: 0 };

describe('fitTrackFrame', () => {
  it('puts distance zero on the first point of the line and the course length on the last', () => {
    const frame = fitTrackFrame({
      line: simulatorLine(squareLap()),
      heightAt: FLAT,
      centre: CENTRE
    });

    const start = frame?.at(0, 0);
    const finish = frame?.at(400, 0);

    expect(start).toEqual([-50, 1, -50]);
    expect(finish?.[0]).toBeCloseTo(-50, 6);
    expect(finish?.[2]).toBeCloseTo(-50, 6);
  });

  it('follows the line between its points', () => {
    const frame = fitTrackFrame({
      line: simulatorLine(squareLap()),
      heightAt: FLAT,
      centre: CENTRE
    });

    const quarter = frame?.at(150, 0);

    expect(quarter?.[0]).toBeCloseTo(50, 6);
    expect(quarter?.[2]).toBeCloseTo(0, 6);
  });

  it('leads positive offsets out across the track and negative ones into the infield', () => {
    const frame = fitTrackFrame({
      line: simulatorLine(squareLap()),
      heightAt: FLAT,
      centre: CENTRE
    });
    if (!frame) throw new Error('expected a frame');

    const [outsideX, , outsideZ] = frame.at(50, 10);
    const [insideX, , insideZ] = frame.at(50, -10);

    expect(outsideX).toBeCloseTo(0, 6);
    expect(outsideZ).toBeCloseTo(-60, 6);
    expect(insideX).toBeCloseTo(0, 6);
    expect(insideZ).toBeCloseTo(-40, 6);
  });

  it('fills a missed measurement with the floor instead of dropping the marks', () => {
    // The far corner's rays all miss; the rest of the lap measures 2 m.
    const heightAt = (x: number, z: number) => (x > 0 && z > 0 ? undefined : 2);
    const frame = fitTrackFrame({ line: simulatorLine(squareLap()), heightAt, centre: CENTRE });
    if (!frame) throw new Error('expected a frame');

    const heights = [0, 100, 200, 250, 300, 400].map((distance) => frame.at(distance, 0)[1]);

    for (const height of heights) expect(height).toBeCloseTo(2, 6);
  });

  it('refuses a line too short to carry marks', () => {
    const line = { distance: 6, points: squareLap().slice(0, 7) };

    expect(fitTrackFrame({ line, heightAt: FLAT, centre: CENTRE })).toBeUndefined();
  });
});
