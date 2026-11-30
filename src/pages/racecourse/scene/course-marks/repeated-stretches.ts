// Where a course runs over track it has already covered, such as the second lap of a long race.

import type { CourseShape } from '@/pages/competitive/race-analysis/replay/replay-course';

/** How much of the race has to lie between two passes, in metres: neighbours on one pass never count. */
const MINIMUM_LAP = 200;
/** How short a repeated stretch may be, in metres: a course crossing its own chute is not a repeat. */
const MINIMUM_STRETCH = 30;
/** How close two points of the inner rail must be to share track, in metres, at the least. */
const MINIMUM_MATCH = 4;
const FAR_AWAY: readonly [number, number] = [Infinity, Infinity];

export interface Stretch {
  start: number;
  end: number;
}

/**
 * The stretches, in metres into the race, that cover track the race has already run. The line is
 * the inner rail sampled evenly over the course, so both passes follow the same points.
 */
export function repeatedStretches(shape: CourseShape): Stretch[] {
  const { points, distance } = shape;
  if (points.length < 2 || !(distance > 0)) return [];

  const spacing = distance / (points.length - 1);
  const match = Math.max(MINIMUM_MATCH, spacing * 1.5);
  const lapPoints = Math.ceil(MINIMUM_LAP / spacing);

  const repeats = points.map(([x, z], index) => {
    for (let earlier = 0; earlier <= index - lapPoints; earlier += 1) {
      const [earlierX, earlierZ] = points[earlier] ?? FAR_AWAY;
      if (Math.hypot(x - earlierX, z - earlierZ) <= match) return true;
    }
    return false;
  });

  const stretches: Stretch[] = [];
  let runStart: number | undefined;
  for (let index = 0; index <= repeats.length; index += 1) {
    if (repeats[index]) {
      runStart ??= index;
      continue;
    }
    if (runStart === undefined) continue;

    const stretch = { start: runStart * spacing, end: (index - 1) * spacing };
    if (stretch.end - stretch.start >= MINIMUM_STRETCH) stretches.push(stretch);
    runStart = undefined;
  }

  return stretches;
}
