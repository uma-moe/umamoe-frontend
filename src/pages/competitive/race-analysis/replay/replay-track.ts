import type { CourseShape } from './replay-course';

// Adapted from Torena Hub's track-path.ts and canvasMath.ts for our sampled
// course geometry and SVG viewport. Playback continues to use captured frames.
// Original Torena code copyright (c) 2026 jalbarrang; used for the uma.moe merger.
export type TrackPoint = { x: number; y: number; distance: number };

export const TRACK_WIDTH = 1000,
  TRACK_HEIGHT = 340;

export function replayTrack(shape: CourseShape): TrackPoint[] {
  if (shape.points.length < 2 || !Number.isFinite(shape.distance) || shape.distance <= 0) return [];
  if (shape.points.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) return [];
  const xs = shape.points.map((p) => -p[0]),
    ys = shape.points.map((p) => p[1]);

  const minX = Math.min(...xs),
    minY = Math.min(...ys);

  const width = Math.max(1, Math.max(...xs) - minX),
    height = Math.max(1, Math.max(...ys) - minY);

  const scale = Math.min((TRACK_WIDTH - 100) / width, (TRACK_HEIGHT - 80) / height);
  return shape.points.map((_, i) => ({
    x: (TRACK_WIDTH - width * scale) / 2 + (xs[i]! - minX) * scale,
    y: (TRACK_HEIGHT - height * scale) / 2 + (ys[i]! - minY) * scale,
    distance: (i * shape.distance) / (shape.points.length - 1)
  }));
}

// Straight track leading away from an end of the course, in the direction from its neighbour.
function straightExtension(
  end: TrackPoint,
  neighbour: TrackPoint,
  { metres, step }: { metres: number; step: number }
): TrackPoint[] {
  const span = Math.abs(end.distance - neighbour.distance);
  if (span === 0) return [];

  const dx = (end.x - neighbour.x) / span,
    dy = (end.y - neighbour.y) / span,
    direction = Math.sign(end.distance - neighbour.distance);

  return Array.from({ length: Math.ceil(metres / step) }, (_, index) => {
    const extra = (index + 1) * step;
    return {
      x: end.x + dx * extra,
      y: end.y + dy * extra,
      distance: end.distance + direction * extra
    };
  });
}

/** Continues the course straight past its last point, where runners pull up after the finish. */
export function withRunOut(points: TrackPoint[], metres: number, step = 5): TrackPoint[] {
  const last = points.at(-1),
    before = points.at(-2);

  if (!last || !before || last.distance <= before.distance) return points;
  return [...points, ...straightExtension(last, before, { metres, step })];
}

/** Continues the course straight back from the start, behind the gate, at negative distances. */
export function withRunIn(points: TrackPoint[], metres: number, step = 5): TrackPoint[] {
  const first = points[0],
    after = points[1];

  if (!first || !after || after.distance <= first.distance) return points;
  return [...straightExtension(first, after, { metres, step }).reverse(), ...points];
}

export function trackPointAtDistance(points: TrackPoint[], distance: number): TrackPoint {
  if (!points.length) return { x: TRACK_WIDTH / 2, y: TRACK_HEIGHT / 2, distance: 0 };

  const d = Math.max(
    points[0]!.distance,
    Math.min(points.at(-1)!.distance, Number.isFinite(distance) ? distance : 0)
  );

  let low = 0,
    high = points.length - 1;

  while (low + 1 < high) {
    const middle = Math.floor((low + high) / 2);
    if (points[middle]!.distance <= d) low = middle;
    else high = middle;
  }

  const a = points[low]!,
    b = points[high]!,
    t = b.distance > a.distance ? (d - a.distance) / (b.distance - a.distance) : 0;

  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, distance: d };
}

/** The course line over a distance range, cut exactly at both ends. */
export function trackSectionPoints(points: TrackPoint[], start: number, end: number): TrackPoint[] {
  const len = points.length;
  if (!len) return [];

  // Binary search first index with distance > start.
  let lo = 0;
  let hi = len;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid]!.distance <= start) lo = mid + 1;
    else hi = mid;
  }
  const first = lo;

  // Binary search first index with distance >= end.
  lo = first;
  hi = len;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid]!.distance < end) lo = mid + 1;
    else hi = mid;
  }
  const last = lo;

  const interior = last - first;
  const result = new Array<TrackPoint>(interior + 2);
  result[0] = trackPointAtDistance(points, start);
  for (let i = 0; i < interior; i++) result[i + 1] = points[first + i]!;
  result[interior + 1] = trackPointAtDistance(points, end);
  return result;
}

/** The closed outline between two lateral edges of the course over a distance range. */
export function trackBandPoints(
  inner: TrackPoint[],
  outer: TrackPoint[],
  start: number,
  end: number
): TrackPoint[] {
  if (!inner.length || !outer.length) return [];

  return [
    ...trackSectionPoints(inner, start, end),
    ...trackSectionPoints(outer, start, end).reverse()
  ];
}

const svgPoints = (points: { x: number; y: number }[]) =>
  points.map((p) => p.x + ',' + p.y).join(' ');

export function trackSection(points: TrackPoint[], start: number, end: number): string {
  return svgPoints(trackSectionPoints(points, start, end));
}

export function trackBand(
  inner: TrackPoint[],
  outer: TrackPoint[],
  start: number,
  end: number
): string {
  return svgPoints(trackBandPoints(inner, outer, start, end));
}

export type TrackCamera = { x: number; y: number; scale: number; angle: number };

/** Space fitTrackCamera keeps between the framed points and the top and bottom of the frame. */
export const FIT_MARGIN_Y = 20;

// Fit the inspected section, including bends between its endpoints. During
// interpolation, constrain the camera so a fast seek cannot lose that section.
export function fitTrackCamera(
  points: TrackPoint[],
  width: number,
  height: number,
  top: number,
  current?: TrackCamera
): TrackCamera {
  const angle = current?.angle ?? 0,
    c = Math.cos(angle),
    s = Math.sin(angle);

  if (!points.length) return { x: TRACK_WIDTH / 2, y: TRACK_HEIGHT / 2, scale: 1, angle };

  const rotated = points.map((p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c }));
  const left = Math.min(...rotated.map((p) => p.x)),
    right = Math.max(...rotated.map((p) => p.x));

  const start = Math.min(...rotated.map((p) => p.y)),
    end = Math.max(...rotated.map((p) => p.y));

  const halfWidth = Math.max(1, width / 2 - 24),
    halfHeight = Math.max(1, (height - top) / 2 - FIT_MARGIN_Y);

  const fit = Math.min(
    32,
    (halfWidth * 2) / Math.max(1, right - left),
    (halfHeight * 2) / Math.max(1, end - start)
  );

  const scale = current ? Math.min(current.scale, fit) : fit * 0.8;
  const x = Math.max(
    right - halfWidth / scale,
    Math.min(left + halfWidth / scale, current ? current.x * c - current.y * s : (left + right) / 2)
  );

  const y = Math.max(
    end - halfHeight / scale,
    Math.min(
      start + halfHeight / scale,
      current ? current.x * s + current.y * c : (start + end) / 2
    )
  );

  return { x: x * c + y * s, y: -x * s + y * c, scale, angle };
}

export function trackUnitsPerMetre(points: TrackPoint[]): number {
  return points.reduce((scale, p, i) => {
    const previous = points[i - 1];
    return previous && p.distance > previous.distance
      ? Math.max(
          scale,
          Math.hypot(p.x - previous.x, p.y - previous.y) / (p.distance - previous.distance)
        )
      : scale;
  }, 0);
}

// Positive lane offsets run from the inner rail toward the outside of the course.
export function trackBasis(points: TrackPoint[], distance: number, turn = 1) {
  const point = trackPointAtDistance(points, distance),
    before = trackPointAtDistance(points, point.distance - 4),
    after = trackPointAtDistance(points, point.distance + 4);

  const dx = after.x - before.x,
    dy = after.y - before.y,
    length = Math.hypot(dx, dy) || 1,
    sign = turn === 2 ? 1 : -1;

  // Captures continue beyond the finish. Extend the endpoint tangent for positions
  // and camera framing; trackSection still draws only the recorded course geometry.
  const extra = Number.isFinite(distance) ? distance - point.distance : 0,
    span = after.distance - before.distance || 1;

  return {
    x: point.x + (dx / span) * extra,
    y: point.y + (dy / span) * extra,
    distance: point.distance + extra,
    tx: dx / length,
    ty: dy / length,
    nx: (-sign * dy) / length,
    ny: (sign * dx) / length
  };
}

export interface TrackBasis {
  x: number;
  y: number;
  distance: number;
  tx: number;
  ty: number;
  nx: number;
  ny: number;
}

export interface TrackSampler {
  /** Evaluates `(x, y)` at `distance` metres and `lateral` course units outward from the inner rail. */
  offsetPoint(distance: number, lateral: number, out: { x: number; y: number }): void;
  /** Evaluates position, unit tangent, and outward normal in O(1) without binary searches. */
  basis(distance: number): TrackBasis;
  /** Projects an entire runner's flat `(distances, lanes)` directly into screen coordinates. */
  projectBatch(
    distances: Float32Array,
    lanes: Float32Array,
    offset: number,
    count: number,
    railClearance: number,
    laneScale: number,
    lateralFactor: number,
    matrix: { a: number; b: number; c: number; d: number; e: number; f: number },
    out: Float32Array
  ): void;
}

/**
 * Uniform-distance lookup table over a sampled course so projecting thousands of ensemble dots onto
 * the curved map runs in O(1) per dot without binary searches or per-dot allocations.
 */
export function createTrackSampler(points: TrackPoint[], turn = 1, step = 2): TrackSampler {
  if (points.length < 2) {
    return {
      offsetPoint: (_distance, _lateral, out) => {
        out.x = TRACK_WIDTH / 2;
        out.y = TRACK_HEIGHT / 2;
      },
      basis: (distance) => ({
        x: TRACK_WIDTH / 2,
        y: TRACK_HEIGHT / 2,
        distance: Number.isFinite(distance) ? distance : 0,
        tx: 1,
        ty: 0,
        nx: 0,
        ny: -1
      }),
      projectBatch: (_distances, _lanes, _offset, count, _rc, _ls, _lf, matrix, out) => {
        const sx = matrix.a * (TRACK_WIDTH / 2) + matrix.c * (TRACK_HEIGHT / 2) + matrix.e;
        const sy = matrix.b * (TRACK_WIDTH / 2) + matrix.d * (TRACK_HEIGHT / 2) + matrix.f;
        for (let i = 0; i < count; i++) {
          out[i * 2] = sx;
          out[i * 2 + 1] = sy;
        }
      }
    };
  }

  const start = points[0]!.distance;
  const end = points.at(-1)!.distance;
  const span = Math.max(Number.EPSILON, end - start);
  const count = Math.max(2, Math.ceil(span / step) + 1);
  const actualStep = span / (count - 1);
  const invStep = 1 / actualStep;
  // Layout per sample: [x, y, nx, ny, tx, ty]
  const table = new Float32Array(count * 6);

  for (let i = 0; i < count; i++) {
    const b = trackBasis(points, start + i * actualStep, turn);
    const offset = i * 6;
    table[offset] = b.x;
    table[offset + 1] = b.y;
    table[offset + 2] = b.nx;
    table[offset + 3] = b.ny;
    table[offset + 4] = b.tx;
    table[offset + 5] = b.ty;
  }

  const lastSegment = count - 2;

  return {
    offsetPoint(distance, lateral, out) {
      if (!Number.isFinite(distance) || distance < start || distance > end) {
        const b = trackBasis(points, distance, turn);
        out.x = b.x + b.nx * lateral;
        out.y = b.y + b.ny * lateral;
        return;
      }

      const scaled = (distance - start) * invStep;
      const index = Math.min(lastSegment, Math.floor(scaled));
      const fraction = scaled - index;
      const a = index * 6;
      const b = a + 6;

      const x = table[a]! + (table[b]! - table[a]!) * fraction;
      const y = table[a + 1]! + (table[b + 1]! - table[a + 1]!) * fraction;
      const nx = table[a + 2]! + (table[b + 2]! - table[a + 2]!) * fraction;
      const ny = table[a + 3]! + (table[b + 3]! - table[a + 3]!) * fraction;

      out.x = x + nx * lateral;
      out.y = y + ny * lateral;
    },

    basis(distance) {
      if (!Number.isFinite(distance) || distance < start || distance > end) {
        return trackBasis(points, distance, turn);
      }

      const scaled = (distance - start) * invStep;
      const index = Math.min(lastSegment, Math.floor(scaled));
      const fraction = scaled - index;
      const a = index * 6;
      const b = a + 6;

      return {
        x: table[a]! + (table[b]! - table[a]!) * fraction,
        y: table[a + 1]! + (table[b + 1]! - table[a + 1]!) * fraction,
        distance,
        nx: table[a + 2]! + (table[b + 2]! - table[a + 2]!) * fraction,
        ny: table[a + 3]! + (table[b + 3]! - table[a + 3]!) * fraction,
        tx: table[a + 4]! + (table[b + 4]! - table[a + 4]!) * fraction,
        ty: table[a + 5]! + (table[b + 5]! - table[a + 5]!) * fraction
      };
    },

    projectBatch(
      distances,
      lanes,
      offset,
      raceCount,
      railClearance,
      laneScale,
      lateralFactor,
      matrix,
      out
    ) {
      const ma = matrix.a;
      const mb = matrix.b;
      const mc = matrix.c;
      const md = matrix.d;
      const me = matrix.e;
      const mf = matrix.f;
      const rcLat = railClearance * lateralFactor;
      const lsLat = laneScale * lateralFactor;

      for (let i = 0; i < raceCount; i++) {
        const slot = offset + i;
        const d = distances[slot]!;
        const rawLane = lanes[slot]!;
        const lateral = rcLat + (rawLane === rawLane ? rawLane : 0) * lsLat;

        let cx: number;
        let cy: number;
        if (d >= start && d <= end) {
          const scaled = (d - start) * invStep;
          const idx = scaled >= lastSegment ? lastSegment : scaled | 0;
          const frac = scaled - idx;
          const a = idx * 6;
          const b = a + 6;
          const x = table[a]! + (table[b]! - table[a]!) * frac;
          const y = table[a + 1]! + (table[b + 1]! - table[a + 1]!) * frac;
          const nx = table[a + 2]! + (table[b + 2]! - table[a + 2]!) * frac;
          const ny = table[a + 3]! + (table[b + 3]! - table[a + 3]!) * frac;
          cx = x + nx * lateral;
          cy = y + ny * lateral;
        } else {
          const basis = trackBasis(points, d, turn);
          cx = basis.x + basis.nx * lateral;
          cy = basis.y + basis.ny * lateral;
        }

        out[i * 2] = ma * cx + mc * cy + me;
        out[i * 2 + 1] = mb * cx + md * cy + mf;
      }
    }
  };
}
