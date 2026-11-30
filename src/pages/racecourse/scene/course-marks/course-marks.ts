// What the viewer marks on the track for one course, in the replay course map's terms: the course
// framed by white edges from start to a checkered finish, distance ticks, the final spurt window,
// section strips outside the outer edge and slope strips inside the inner rail.
//
// Everything is laid out in course space, metres into the race and metres out from the inner rail,
// so it stays independent of the model it is drawn on.

import { finalSpurtSection } from '@/lib/race/final-spurt';
import {
  courseLaneWidth,
  numberedSegments,
  slopeColor,
  type Course
} from '@/pages/competitive/race-analysis/replay/replay-course';
import { slopeText } from '@/pages/competitive/race-analysis/replay/replay-timeline';
import type { Stretch } from './repeated-stretches';

/** The track's own colours from the replay palette, which a WebGL vertex colour cannot read. */
const RAIL_COLOR = '#e8ecf0';
const CHECKER_DARK = '#10161d';

/** How solid the tint over the raced lanes is: enough to find the course, not to hide the turf. */
const COURSE_TINT = 0.22;
/** The extra tint where the race runs over track it already covered. */
const REPEAT_TINT = 0.35;
/** Widths in metres, wide enough to read from the framed view of a whole course. */
const EDGE_WIDTH = 1.5;
const STRIP_GAP = 1;
const STRIP_WIDTH = 5;
/** A second pass's strip sits beside the first pass's, one strip further from the lanes. */
const STRIP_STACK = STRIP_GAP + STRIP_WIDTH;
const CROSS_LINE = 1.5;
const CHECKER_ROW = 1.5;
const CHECKER_SQUARE = 1.5;
const TICK_LENGTH = 4;
const TICK_WIDTH = 1.5;
const SPURT_DASH = 8;
const SPURT_GAP = 5;
/** Distance labels every 200 m, as the course map's overview has them, and every 400 m past 2,600 m. */
const DISTANCE_STEP = 200;
const LONG_DISTANCE_STEP = 400;
const LONG_COURSE = 2600;
/** How far into the infield the start, finish and distance names sit, beyond both slope strips. */
const LABEL_INSET = STRIP_GAP + STRIP_STACK + STRIP_WIDTH + 3;
/** How far a second pass's names sit from the first pass's, so both stay readable. */
const LABEL_ROW = 16;

/** A patch of colour from `start` to `end` metres into the race, `inner` to `outer` metres out from the rail. */
export interface CourseMark {
  start: number;
  end: number;
  inner: number;
  outer: number;
  color: string;
  opacity: number;
}

export type CourseLabelKind = 'boundary' | 'phase' | 'section' | 'slope' | 'repeat' | 'distance';

export interface CourseLabel {
  text: string;
  kind: CourseLabelKind;
  distance: number;
  lateral: number;
  /** The colour a phase, section or slope name is set on. */
  color?: string;
  /** Other distances along its stretch the name may move to when its own spot is taken. */
  fallbacks?: number[];
}

export interface CourseMarks {
  /** In drawing order: later marks lie over earlier ones. */
  marks: CourseMark[];
  /** In order of importance: a later label gives way where it would overlap an earlier one. */
  labels: CourseLabel[];
}

interface Piece extends Stretch {
  repeated: boolean;
}

function isRepeated(at: number, repeats: readonly Stretch[]): boolean {
  return repeats.some((repeat) => at >= repeat.start && at <= repeat.end);
}

/** Cuts a stretch where it enters and leaves track the race already covered. */
function splitByRepeats(stretch: Stretch, repeats: readonly Stretch[]): Piece[] {
  const cuts = repeats
    .flatMap((repeat) => [repeat.start, repeat.end])
    .filter((cut) => cut > stretch.start && cut < stretch.end);
  const bounds = [stretch.start, ...cuts.sort((left, right) => left - right), stretch.end];

  return bounds.slice(1).map((end, index) => {
    const start = bounds[index] ?? stretch.start;
    return { start, end, repeated: isRepeated((start + end) / 2, repeats) };
  });
}

function along(stretch: Stretch, share: number): number {
  return stretch.start + (stretch.end - stretch.start) * share;
}

function longest(pieces: readonly Piece[]): Piece | undefined {
  return pieces.reduce<Piece | undefined>(
    (best, piece) => (!best || piece.end - piece.start > best.end - best.start ? piece : best),
    undefined
  );
}

function finishChecker(distance: number, laneWidth: number): CourseMark[] {
  const columns = Math.max(2, Math.round(laneWidth / CHECKER_SQUARE));
  const square = laneWidth / columns;
  const checker: CourseMark[] = [];

  for (let row = 0; row < 2; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      checker.push({
        start: distance - CHECKER_ROW * (2 - row),
        end: distance - CHECKER_ROW * (1 - row),
        inner: column * square,
        outer: (column + 1) * square,
        color: (row + column) % 2 === 0 ? RAIL_COLOR : CHECKER_DARK,
        opacity: 1
      });
    }
  }

  return checker;
}

function spurtDashes(spurt: Stretch, laneWidth: number, color: string): CourseMark[] {
  const dashes: CourseMark[] = [];
  for (let start = spurt.start; start < spurt.end; start += SPURT_DASH + SPURT_GAP) {
    dashes.push({
      start,
      end: Math.min(start + SPURT_DASH, spurt.end),
      inner: laneWidth - EDGE_WIDTH,
      outer: laneWidth,
      color,
      opacity: 1
    });
  }
  return dashes;
}

function distanceTicks(distance: number): number[] {
  const step = distance > LONG_COURSE ? LONG_DISTANCE_STEP : DISTANCE_STEP;
  const ticks: number[] = [];
  for (let tick = step; tick < distance; tick += step) ticks.push(tick);
  return ticks;
}

export function courseMarks({
  course,
  repeats = []
}: {
  course: Course;
  /** Stretches of the race that run over track it already covered. */
  repeats?: readonly Stretch[];
}): CourseMarks {
  const { distance } = course;
  const laneWidth = courseLaneWidth(course);
  const spurt = finalSpurtSection(distance);
  const ticks = distanceTicks(distance);

  const sectionStrip = (repeated: boolean) => {
    const inner = laneWidth + STRIP_GAP + (repeated ? STRIP_STACK : 0);
    return { inner, outer: inner + STRIP_WIDTH };
  };
  const slopeStrip = (repeated: boolean) => {
    const outer = -STRIP_GAP - (repeated ? STRIP_STACK : 0);
    return { inner: outer - STRIP_WIDTH, outer };
  };

  const sections = numberedSegments(course)
    .filter((section) => section.end > 0 && section.start < distance)
    .map((section) => {
      const stretch = { start: Math.max(0, section.start), end: Math.min(distance, section.end) };
      return { ...section, pieces: splitByRepeats(stretch, repeats) };
    });
  const hills = course.slopes
    .filter((slope) => slope.slope !== 0)
    .map((slope) => {
      const stretch = { start: slope.start, end: Math.min(distance, slope.start + slope.length) };
      return { ...slope, color: slopeColor(slope.slope), pieces: splitByRepeats(stretch, repeats) };
    });

  const raced = { start: 0, end: distance };
  const across = (at: number, color: string): CourseMark => ({
    start: at - CROSS_LINE / 2,
    end: at + CROSS_LINE / 2,
    inner: 0,
    outer: laneWidth,
    color,
    opacity: 1
  });

  const marks: CourseMark[] = [
    { ...raced, inner: 0, outer: laneWidth, color: RAIL_COLOR, opacity: COURSE_TINT },
    ...repeats.map((repeat) => ({
      ...repeat,
      inner: 0,
      outer: laneWidth,
      color: RAIL_COLOR,
      opacity: REPEAT_TINT
    })),
    { ...raced, inner: 0, outer: EDGE_WIDTH, color: RAIL_COLOR, opacity: 0.95 },
    { ...raced, inner: laneWidth - EDGE_WIDTH, outer: laneWidth, color: RAIL_COLOR, opacity: 0.95 },
    ...spurtDashes(spurt, laneWidth, spurt.color),
    ...ticks.map((tick) => ({
      start: tick - TICK_WIDTH / 2,
      end: tick + TICK_WIDTH / 2,
      inner: 0,
      outer: TICK_LENGTH,
      color: RAIL_COLOR,
      opacity: 0.95
    })),
    across(CROSS_LINE / 2, RAIL_COLOR),
    across(spurt.start, spurt.color),
    ...finishChecker(distance, laneWidth),
    ...hills.flatMap((hill) =>
      hill.pieces.map((piece) => ({
        start: piece.start,
        end: piece.end,
        ...slopeStrip(piece.repeated),
        color: hill.color,
        opacity: 0.85
      }))
    ),
    ...sections.flatMap((section) =>
      section.pieces.map((piece) => ({
        start: piece.start,
        end: piece.end,
        ...sectionStrip(piece.repeated),
        color: section.color,
        opacity: 0.9
      }))
    )
  ];

  // A second pass's name sits a row beyond the first pass's, which names the same stretch of track.
  const stripLabel = ({
    pieces,
    strip,
    away
  }: {
    pieces: readonly Piece[];
    strip: (repeated: boolean) => { inner: number; outer: number };
    away: 1 | -1;
  }) => {
    const piece = longest(pieces);
    if (!piece) return undefined;

    const { inner, outer } = strip(false);
    const centre = (inner + outer) / 2;
    return {
      distance: along(piece, 0.5),
      lateral: piece.repeated ? centre + away * LABEL_ROW : centre,
      fallbacks: [along(piece, 0.75), along(piece, 0.25)]
    };
  };

  const labels: CourseLabel[] = [
    { text: 'Start', kind: 'boundary', distance: 0, lateral: -LABEL_INSET },
    { text: 'Finish', kind: 'boundary', distance, lateral: -LABEL_INSET },
    {
      text: 'Final spurt',
      kind: 'phase',
      distance: spurt.start,
      lateral: -LABEL_INSET,
      color: spurt.color
    },
    ...repeats.map((repeat) => ({
      text: 'Run twice',
      kind: 'repeat' as const,
      distance: along(repeat, 0.5),
      lateral: laneWidth / 2,
      fallbacks: [along(repeat, 0.75), along(repeat, 0.25)]
    })),
    ...sections.flatMap((section) => {
      const place = stripLabel({ pieces: section.pieces, strip: sectionStrip, away: 1 });
      return place
        ? [{ text: section.label, kind: 'section' as const, color: section.color, ...place }]
        : [];
    }),
    ...hills.flatMap((hill) => {
      const place = stripLabel({ pieces: hill.pieces, strip: slopeStrip, away: -1 });
      return place
        ? [{ text: slopeText(hill.slope), kind: 'slope' as const, color: hill.color, ...place }]
        : [];
    }),
    ...ticks.map((tick) => ({
      text: `${tick.toLocaleString('en-US')} m`,
      kind: 'distance' as const,
      distance: tick,
      lateral: -LABEL_INSET - (isRepeated(tick, repeats) ? LABEL_ROW : 0)
    }))
  ];

  return { marks, labels };
}
