// Lays the simulator's course line onto the model: where a spot some distance into the race and
// some metres out from the inner rail sits on the track.

/** The fewest points a line needs before marks are worth laying. */
const MINIMUM_POINTS = 8;
/** How many points either side the rail's side and height are smoothed over. */
const RAIL_SMOOTHING = 4;
/** The height used when nothing measured the surface under the line. */
const NO_HEIGHT = 0.5;

type Point = readonly [number, number];

/** A point that a clamped index always has, so indexing a non-empty line stays type-safe. */
const ORIGIN: Point = [0, 0];

export interface TrackFrameInput {
  /** The simulator's inner rail: `[x, z]` points spread evenly over `distance` metres. */
  line: { distance: number; points: readonly Point[] };
  /** Height of the racing surface under a point, or undefined where the ray missed it. */
  heightAt: (x: number, z: number) => number | undefined;
  /** The course's centre: the side of the line that faces it is the infield. */
  centre: { x: number; z: number };
}

export interface TrackFrame {
  /** The course distance the line spans, in metres. */
  length: number;
  /**
   * The model position `lateral` metres out from the inner rail, `distance` metres into the race.
   * Negative laterals reach into the infield.
   */
  at(distance: number, lateral: number): [number, number, number];
}

/** The middle of a set of heights, so one point the ray missed cannot drag the rest with it. */
function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)] ?? NO_HEIGHT;
}

/**
 * Fits the course line onto the model. The simulator's line is the game's own lane spline,
 * authored in the course model's space with the X axis mirrored, so the mirror is the only
 * transform. Each point gets the direction that leads out across the track, voted on by its
 * neighbours so one stray point cannot fold the marks over, and a smoothed surface height.
 */
export function fitTrackFrame({ line, heightAt, centre }: TrackFrameInput): TrackFrame | undefined {
  const { points, distance: length } = line;
  if (points.length < MINIMUM_POINTS || !(length > 0)) return undefined;

  const rail: Point[] = points.map(([x, z]) => [-x, z]);
  const last = rail.length - 1;
  const clamp = (index: number) => Math.min(Math.max(index, 0), last);
  const railAt = (index: number): Point => rail[clamp(index)] ?? ORIGIN;

  const normals: Point[] = rail.map((_, index) => {
    const [beforeX, beforeZ] = railAt(index - 1);
    const [afterX, afterZ] = railAt(index + 1);
    const dx = afterX - beforeX;
    const dz = afterZ - beforeZ;
    const span = Math.hypot(dx, dz) || 1;
    return [-dz / span, dx / span];
  });

  const facesCentre = (index: number): number => {
    const [x, z] = railAt(index);
    const [nx, nz] = normals[clamp(index)] ?? ORIGIN;
    return (centre.x - x) * nx + (centre.z - z) * nz > 0 ? 1 : -1;
  };

  // The infield is the side that faces the centre, so the track lies the other way.
  const outward: Point[] = normals.map(([nx, nz], index) => {
    let vote = 0;
    for (let offset = -RAIL_SMOOTHING; offset <= RAIL_SMOOTHING; offset += 1)
      vote += facesCentre(index + offset);

    const away = vote >= 0 ? -1 : 1;
    return [nx * away, nz * away];
  });

  // A point the ray misses has no height at all, which would drop the marks to the model's floor.
  const measured = rail.map(([x, z]) => heightAt(x, z));
  const known = measured.filter((value): value is number => value !== undefined);
  const floor = known.length > 0 ? median(known) : NO_HEIGHT;
  const heights = measured.map((value) => value ?? floor);
  const smoothed = heights.map((_, index) => {
    let total = 0;
    for (let offset = -RAIL_SMOOTHING; offset <= RAIL_SMOOTHING; offset += 1)
      total += heights[clamp(index + offset)] ?? floor;

    return total / (RAIL_SMOOTHING * 2 + 1);
  });

  function at(distance: number, lateral: number): [number, number, number] {
    const along = (Math.min(Math.max(distance, 0), length) / length) * last;
    const index = Math.min(Math.floor(along), last - 1);
    const share = along - index;
    const blend = (from: number, to: number) => from + (to - from) * share;

    const [fromX, fromZ] = rail[index] ?? ORIGIN;
    const [toX, toZ] = rail[index + 1] ?? ORIGIN;
    const [fromNx, fromNz] = outward[index] ?? ORIGIN;
    const [toNx, toNz] = outward[index + 1] ?? ORIGIN;

    const nx = blend(fromNx, toNx);
    const nz = blend(fromNz, toNz);
    const span = Math.hypot(nx, nz) || 1;
    const y = blend(smoothed[index] ?? floor, smoothed[index + 1] ?? floor);

    return [
      blend(fromX, toX) + (nx / span) * lateral,
      y,
      blend(fromZ, toZ) + (nz / span) * lateral
    ];
  }

  return { length, at };
}
