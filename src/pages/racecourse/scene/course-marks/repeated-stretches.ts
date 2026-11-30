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

export interface RepeatedStretch extends Stretch {
  /** How far back in the race the earlier pass covered the same track, in metres. */
  lap: number;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/**
 * The stretches, in metres into the race, that cover track the race has already run. The line is
 * the inner rail sampled evenly over the course, so both passes follow the same points.
 */
export function repeatedStretches(shape: CourseShape): RepeatedStretch[] {
  const { points, distance } = shape;
  if (points.length < 2 || !(distance > 0)) return [];

  const spacing = distance / (points.length - 1);
  const match = Math.max(MINIMUM_MATCH, spacing * 1.5);
  const lapPoints = Math.ceil(MINIMUM_LAP / spacing);

  // For each point, how many points back the nearest earlier pass over the same track lies.
  const lapsBack = points.map(([x, z], index) => {
    let nearest = match;
    let back: number | undefined;
    for (let earlier = 0; earlier <= index - lapPoints; earlier += 1) {
      const [earlierX, earlierZ] = points[earlier] ?? FAR_AWAY;
      const gap = Math.hypot(x - earlierX, z - earlierZ);
      if (gap > nearest) continue;

      nearest = gap;
      back = index - earlier;
    }
    return back;
  });

  const stretches: RepeatedStretch[] = [];
  let runStart: number | undefined;
  for (let index = 0; index <= lapsBack.length; index += 1) {
    if (lapsBack[index] !== undefined) {
      runStart ??= index;
      continue;
    }
    if (runStart === undefined) continue;

    const start = runStart * spacing;
    const end = (index - 1) * spacing;
    const run = lapsBack
      .slice(runStart, index)
      .filter((back): back is number => back !== undefined);
    if (end - start >= MINIMUM_STRETCH) stretches.push({ start, end, lap: median(run) * spacing });
    runStart = undefined;
  }

  return stretches;
}
