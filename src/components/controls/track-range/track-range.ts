export interface TrackRangeCourse {
  distance: number;
  corners?: ReadonlyArray<{ start: number; length: number }>;
  straights?: ReadonlyArray<{ start: number; end: number }>;
  slopes?: ReadonlyArray<{ start: number; length: number; slope: number }>;
}

export type TrackRangeEdge = 'start' | 'end';

export interface TrackBandSegment {
  start: number;
  end: number;
  label: string;
  short?: string;
  color: string;
  kind:
    | 'phase'
    | 'straight'
    | 'final-straight'
    | 'corner'
    | 'final-corner'
    | 'unspecified'
    | 'uphill'
    | 'downhill'
    | 'flat';
}

export interface NormalizedTrackRange {
  start: number;
  end: number;
  narrowed: boolean;
}

const SECTION_COLORS = {
  straight: '#64918c',
  finalStraight: '#419168',
  corner: '#7b7ea8',
  finalCorner: '#bb9148',
  unspecified: '#737d8a'
} as const;

const SLOPE_COLORS = {
  uphill: '#bd7581',
  downhill: '#719bdd',
  flat: '#737d8a'
} as const;

export function clampDistance(value: number, maxDistance: number): number {
  const max = Number.isFinite(maxDistance) && maxDistance > 0 ? maxDistance : 0;
  if (!Number.isFinite(value)) return 0;

  return Math.max(0, Math.min(max, value));
}

export function snapDistance(value: number, maxDistance: number, step: number): number {
  const max = Number.isFinite(maxDistance) && maxDistance > 0 ? maxDistance : 0;
  const clamped = clampDistance(value, max);
  if (!Number.isFinite(step) || step <= 0 || max <= 0) return Math.round(clamped);

  if (clamped <= 0) return 0;
  if (clamped >= max) return max;

  const snapped = Math.round(clamped / step) * step;
  return clampDistance(snapped, max);
}

export function distanceToPercent(position: number, maxDistance: number): number {
  if (!Number.isFinite(maxDistance) || maxDistance <= 0) return 0;

  return (clampDistance(position, maxDistance) / maxDistance) * 100;
}

export function ratioToDistance(ratio: number, maxDistance: number, step: number): number {
  const clampedRatio = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0;
  return snapDistance(clampedRatio * maxDistance, maxDistance, step);
}

export function normalizeTrackRange({
  start,
  end,
  distance
}: {
  start: number | undefined;
  end: number | undefined;
  distance: number;
}): NormalizedTrackRange {
  const max = Number.isFinite(distance) && distance > 0 ? distance : 0;
  const resolvedEnd = end === undefined ? max : clampDistance(end, max);
  const resolvedStart = start === undefined ? 0 : Math.min(clampDistance(start, max), resolvedEnd);

  return {
    start: resolvedStart,
    end: resolvedEnd,
    narrowed: resolvedStart > 0 || resolvedEnd < max
  };
}

function finalizeRange({
  nextStart,
  nextEnd,
  distance,
  nullable
}: {
  nextStart: number;
  nextEnd: number;
  distance: number;
  nullable: boolean;
}): { start: number | undefined; end: number | undefined } {
  const max = Number.isFinite(distance) && distance > 0 ? distance : 0;
  const clampedEnd = clampDistance(nextEnd, max);
  const clampedStart = Math.min(clampDistance(nextStart, max), clampedEnd);

  if (!nullable) {
    return { start: clampedStart, end: clampedEnd };
  }

  if (clampedStart <= 0 && clampedEnd >= max) {
    return { start: undefined, end: undefined };
  }

  return {
    start: clampedStart <= 0 ? undefined : clampedStart,
    end: clampedEnd >= max ? undefined : clampedEnd
  };
}

export function updateTrackEdge({
  edge,
  value,
  start,
  end,
  distance,
  step,
  nullable
}: {
  edge: TrackRangeEdge;
  value: number;
  start: number | undefined;
  end: number | undefined;
  distance: number;
  step: number;
  nullable: boolean;
}): { start: number | undefined; end: number | undefined } {
  const current = normalizeTrackRange({ start, end, distance });
  const snapped = snapDistance(value, distance, step);

  if (edge === 'start') {
    const nextStart = Math.min(snapped, current.end);
    return finalizeRange({ nextStart, nextEnd: current.end, distance, nullable });
  }

  const nextEnd = Math.max(snapped, current.start);
  return finalizeRange({ nextStart: current.start, nextEnd, distance, nullable });
}

export function panTrackRange({
  delta,
  anchorStart,
  anchorEnd,
  distance,
  step,
  nullable
}: {
  delta: number;
  anchorStart: number;
  anchorEnd: number;
  distance: number;
  step: number;
  nullable: boolean;
}): { start: number | undefined; end: number | undefined } {
  const max = Number.isFinite(distance) && distance > 0 ? distance : 0;
  const span = Math.max(0, Math.min(max, anchorEnd - anchorStart));
  const rawStart = clampDistance(anchorStart + delta, Math.max(0, max - span));
  const snappedStart = Math.min(snapDistance(rawStart, max, step), Math.max(0, max - span));
  const nextEnd = Math.min(max, snappedStart + span);

  return finalizeRange({ nextStart: snappedStart, nextEnd, distance: max, nullable });
}

export function sweepTrackRange({
  anchor,
  current,
  distance,
  step,
  nullable
}: {
  anchor: number;
  current: number;
  distance: number;
  step: number;
  nullable: boolean;
}): { start: number | undefined; end: number | undefined } {
  const first = snapDistance(anchor, distance, step);
  const second = snapDistance(current, distance, step);

  return finalizeRange({
    nextStart: Math.min(first, second),
    nextEnd: Math.max(first, second),
    distance,
    nullable
  });
}

export function commitTypedDistance({
  edge,
  raw,
  start,
  end,
  distance,
  nullable
}: {
  edge: TrackRangeEdge;
  raw: string;
  start: number | undefined;
  end: number | undefined;
  distance: number;
  nullable: boolean;
}): { start: number | undefined; end: number | undefined; valid: boolean } {
  const max = Number.isFinite(distance) && distance > 0 ? distance : 0;
  const trimmed = raw.trim();

  if (!trimmed) {
    if (!nullable) {
      return {
        ...finalizeRange({
          nextStart: edge === 'start' ? 0 : (start ?? 0),
          nextEnd: edge === 'end' ? max : (end ?? max),
          distance: max,
          nullable: false
        }),
        valid: true
      };
    }

    return {
      start: edge === 'start' ? undefined : start,
      end: edge === 'end' ? undefined : end,
      valid: true
    };
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return { start, end, valid: false };
  }

  const clamped = Math.round(clampDistance(parsed, max));
  const current = normalizeTrackRange({ start, end, distance: max });

  if (edge === 'start') {
    const nextEnd = clamped > current.end ? clamped : current.end;
    if (nullable) {
      return {
        start: clamped === 0 && end === undefined ? undefined : clamped,
        end: end === undefined && nextEnd >= max ? undefined : nextEnd,
        valid: true
      };
    }

    return { start: clamped, end: nextEnd, valid: true };
  }

  const nextStart = clamped < current.start ? clamped : current.start;
  if (nullable) {
    return {
      start: start === undefined && nextStart <= 0 ? undefined : nextStart,
      end: clamped >= max && start === undefined ? undefined : clamped,
      valid: true
    };
  }

  return { start: nextStart, end: clamped, valid: true };
}

export function trackPhases(distance: number): TrackBandSegment[] {
  if (!Number.isFinite(distance) || distance <= 0) return [];

  return [
    {
      start: 0,
      end: distance / 6,
      label: 'Early',
      short: 'Early',
      color: '#8d96a5',
      kind: 'phase'
    },
    {
      start: distance / 6,
      end: (distance * 2) / 3,
      label: 'Mid race',
      short: 'Mid',
      color: '#6ab7ee',
      kind: 'phase'
    },
    {
      start: (distance * 2) / 3,
      end: (distance * 5) / 6,
      label: 'Late race',
      short: 'Late',
      color: '#dfba72',
      kind: 'phase'
    },
    {
      start: (distance * 5) / 6,
      end: distance,
      label: 'Final leg',
      short: 'Final',
      color: '#bd91d1',
      kind: 'phase'
    }
  ];
}

export function trackSections(course: TrackRangeCourse | undefined): TrackBandSegment[] {
  if (!course || !Number.isFinite(course.distance) || course.distance <= 0) return [];

  const straights = course.straights ?? [];
  const corners = course.corners ?? [];
  if (!straights.length && !corners.length) return [];

  const lastStraight = straights.length ? Math.max(...straights.map((s) => s.start)) : -1;
  const sortedCornerStarts = corners.map((c) => c.start).sort((a, b) => a - b);
  const lastCorner = sortedCornerStarts.at(-1) ?? -1;

  const raw: TrackBandSegment[] = [
    ...straights.map((s) => {
      const isFinal = s.start === lastStraight;
      return {
        start: s.start,
        end: s.end,
        label: isFinal ? 'Final straight' : 'Straight',
        short: isFinal ? 'Fin str.' : 'Str.',
        color: isFinal ? SECTION_COLORS.finalStraight : SECTION_COLORS.straight,
        kind: (isFinal ? 'final-straight' : 'straight') as TrackBandSegment['kind']
      };
    }),
    ...corners.map((c) => {
      const isFinal = c.start === lastCorner;
      const number = sortedCornerStarts.indexOf(c.start) + 1;
      return {
        start: c.start,
        end: c.start + c.length,
        label: isFinal ? 'Final corner' : 'Corner ' + number,
        short: isFinal ? 'FC' : 'C' + number,
        color: isFinal ? SECTION_COLORS.finalCorner : SECTION_COLORS.corner,
        kind: (isFinal ? 'final-corner' : 'corner') as TrackBandSegment['kind']
      };
    })
  ].sort((a, b) => a.start - b.start);

  const boundaries = [
    ...new Set([0, course.distance, ...raw.flatMap((segment) => [segment.start, segment.end])])
  ]
    .filter((value) => value >= 0 && value <= course.distance)
    .sort((a, b) => a - b);

  return boundaries.slice(0, -1).map((start, index) => {
    const end = boundaries[index + 1]!;
    const match = raw.find((segment) => start >= segment.start && start < segment.end);

    if (match) {
      return { ...match, start, end };
    }

    return {
      start,
      end,
      label: 'Unspecified',
      short: '-',
      color: SECTION_COLORS.unspecified,
      kind: 'unspecified'
    };
  });
}

export function trackSlopes(course: TrackRangeCourse | undefined): TrackBandSegment[] {
  if (!course || !Number.isFinite(course.distance) || course.distance <= 0) return [];

  const hills = (course.slopes ?? []).filter((slope) => slope.slope !== 0);
  if (!hills.length) return [];

  const boundaries = [
    ...new Set([
      0,
      course.distance,
      ...hills.flatMap((slope) => [slope.start, slope.start + slope.length])
    ])
  ]
    .filter((value) => value >= 0 && value <= course.distance)
    .sort((a, b) => a - b);

  return boundaries.slice(0, -1).map((start, index) => {
    const end = boundaries[index + 1]!;
    const match = hills.find((slope) => start >= slope.start && start < slope.start + slope.length);

    if (!match) {
      return {
        start,
        end,
        label: 'Level',
        color: SLOPE_COLORS.flat,
        kind: 'flat'
      };
    }

    const percent = (Math.abs(match.slope) / 10000).toFixed(1).replace(/\.0$/, '');
    const uphill = match.slope > 0;

    return {
      start,
      end,
      label: (uphill ? 'Uphill +' : 'Downhill -') + percent + '%',
      short: (uphill ? '+' : '-') + percent + '%',
      color: uphill ? SLOPE_COLORS.uphill : SLOPE_COLORS.downhill,
      kind: uphill ? 'uphill' : 'downhill'
    };
  });
}

export function describeTrackPosition(
  position: number,
  distance: number,
  course: TrackRangeCourse | undefined
): string {
  if (!Number.isFinite(distance) || distance <= 0) return '';

  const clamped = clampDistance(position, distance);
  const probe = clamped >= distance ? Math.max(0, distance - 0.001) : clamped;
  const parts: string[] = [];

  const phase = trackPhases(distance).find((item) => probe >= item.start && probe < item.end);
  if (phase) parts.push(phase.label);

  const section = trackSections(course).find((item) => probe >= item.start && probe < item.end);
  if (section && section.kind !== 'unspecified') parts.push(section.label);

  const slope = trackSlopes(course).find((item) => probe >= item.start && probe < item.end);
  if (slope && slope.kind !== 'flat') parts.push(slope.label);

  return parts.join(', ');
}

export function formatMetres(value: number): string {
  return Math.round(value).toLocaleString('en-US') + ' m';
}
