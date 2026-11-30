// What the viewer marks on the track for one course, in the replay course map's terms: the course
// framed by white edges from start to a checkered finish, distance ticks, chevrons in the run
// direction, the final spurt window, section strips outside the outer edge and slope strips inside
// the inner rail.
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
import type { RepeatedStretch, Stretch } from './repeated-stretches';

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
const CROSS_LINE = 1.5;
const CHECKER_ROW = 1.5;
const CHECKER_SQUARE = 1.5;
const TICK_LENGTH = 4;
const TICK_WIDTH = 1.5;
const SPURT_DASH = 8;
const SPURT_GAP = 5;
/** A chevron every 100 m, halfway between the distance ticks. */
const ARROW_STEP = 100;
const ARROW_LENGTH = 12;
/** How far behind the tip the chevron's notch sits, which sets how thick its arms are. */
const ARROW_NOTCH = 4.5;
/** Each arm reaches this share of the lane width out from the middle of the lanes. */
const ARROW_SPREAD = 0.33;
/** How far a chevron keeps from the lines across the track: start, finish, spurt and the run-twice ends. */
const ARROW_CLEARANCE = 15;
/** Distance labels every 200 m, as the course map's overview has them, and every 400 m past 2,600 m. */
const DISTANCE_STEP = 200;
const LONG_DISTANCE_STEP = 400;
const LONG_COURSE = 2600;
/** How far into the infield the start, finish and distance names sit, beyond the slope strips. */
const LABEL_INSET = STRIP_GAP + STRIP_WIDTH + 4;
/** How far a second pass's distance names sit from the first pass's, so both stay readable. */
const LABEL_ROW = 16;

/** A patch of colour from `start` to `end` metres into the race, `inner` to `outer` metres out. */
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

/** Corners in course space, `[distance, lateral]`. */
export type CoursePoint = readonly [number, number];

/** A chevron pointing the way the race runs, as filled triangles of three corners each. */
export interface CourseArrow {
  triangles: CoursePoint[];
  color: string;
  opacity: number;
}

export interface CourseMarks {
  /** In drawing order: later marks lie over earlier ones. */
  marks: CourseMark[];
  /** Drawn over the marks. */
  arrows: CourseArrow[];
  /** In order of importance: a later label gives way where it would overlap an earlier one. */
  labels: CourseLabel[];
}

/**
 * Which pass over its track a piece of the race is: the only one, the first of two, or the second,
 * which runs over track the race already covered.
 */
type Pass = 'once' | 'first' | 'second';

interface Piece extends Stretch {
  pass: Pass;
}

function along(stretch: Stretch, share: number): number {
  return stretch.start + (stretch.end - stretch.start) * share;
}

function covers(stretches: readonly Stretch[], at: number): boolean {
  return stretches.some((stretch) => at >= stretch.start && at <= stretch.end);
}

/** Cuts a stretch where it enters or leaves track that two passes share. */
function splitByPass(
  stretch: Stretch,
  { repeats, reruns }: { repeats: readonly Stretch[]; reruns: readonly Stretch[] }
): Piece[] {
  const cuts = [...repeats, ...reruns]
    .flatMap((shared) => [shared.start, shared.end])
    .filter((cut) => cut > stretch.start && cut < stretch.end)
    .sort((left, right) => left - right);
  const bounds = [stretch.start, ...cuts, stretch.end];

  return bounds.slice(1).map((end, index): Piece => {
    const piece = { start: bounds[index] ?? stretch.start, end };
    const middle = along(piece, 0.5);
    if (covers(repeats, middle)) return { ...piece, pass: 'second' };
    if (covers(reruns, middle)) return { ...piece, pass: 'first' };
    return { ...piece, pass: 'once' };
  });
}

function longest(pieces: readonly Piece[]): Piece | undefined {
  return pieces.reduce<Piece | undefined>(
    (best, piece) => (!best || piece.end - piece.start > best.end - best.start ? piece : best),
    undefined
  );
}

/** A name that can slide along its stretch when the middle is taken. */
function stretchLabel(stretch: Stretch, lateral: number) {
  return {
    distance: along(stretch, 0.5),
    lateral,
    fallbacks: [along(stretch, 0.75), along(stretch, 0.25)]
  };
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

/** A chevron centred `at` metres into the race, its tip leading the way the race runs. */
function chevron({ at, lateral, spread }: { at: number; lateral: number; spread: number }) {
  const half = ARROW_LENGTH / 2;
  const tip: CoursePoint = [at + half, lateral];
  const notch: CoursePoint = [at + half - ARROW_NOTCH, lateral];

  return [-1, 1].flatMap((side): CoursePoint[] => {
    const wingFront: CoursePoint = [at - half + ARROW_NOTCH, lateral + side * spread];
    const wingBack: CoursePoint = [at - half, lateral + side * spread];
    return [wingFront, tip, notch, wingFront, notch, wingBack];
  });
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
  repeats?: readonly RepeatedStretch[];
}): CourseMarks {
  const { distance } = course;
  const laneWidth = courseLaneWidth(course);
  const spurt = finalSpurtSection(distance);
  const ticks = distanceTicks(distance);
  // The first pass over the track each repeated stretch runs again.
  const reruns = repeats.map((repeat) => ({
    start: Math.max(0, repeat.start - repeat.lap),
    end: Math.max(0, repeat.end - repeat.lap)
  }));
  const shared = { repeats, reruns };

  // Where two passes share track, each keeps half of the strip: the first inside, the second outside.
  const sectionStrip = { inner: laneWidth + STRIP_GAP, outer: laneWidth + STRIP_GAP + STRIP_WIDTH };
  const sectionMiddle = (sectionStrip.inner + sectionStrip.outer) / 2;
  const sectionHalf = (pass: Pass) => {
    if (pass === 'first') return { inner: sectionStrip.inner, outer: sectionMiddle };
    if (pass === 'second') return { inner: sectionMiddle, outer: sectionStrip.outer };
    return sectionStrip;
  };
  const slopeStrip = { inner: -STRIP_GAP - STRIP_WIDTH, outer: -STRIP_GAP };
  const repeatLine = {
    inner: sectionStrip.outer + STRIP_GAP,
    outer: sectionStrip.outer + STRIP_GAP + EDGE_WIDTH
  };

  const sections = numberedSegments(course)
    .filter((section) => section.end > 0 && section.start < distance)
    .map((section) => {
      const stretch = { start: Math.max(0, section.start), end: Math.min(distance, section.end) };
      return { ...section, pieces: splitByPass(stretch, shared) };
    });
  // A hill is ground, so the pass over it again is the same hill: it is drawn and named once.
  const hills = course.slopes
    .filter((slope) => slope.slope !== 0)
    .map((slope) => {
      const stretch = { start: slope.start, end: Math.min(distance, slope.start + slope.length) };
      const pieces = splitByPass(stretch, shared).filter((piece) => piece.pass !== 'second');
      return { ...slope, color: slopeColor(slope.slope), pieces };
    });

  // A second pass named like the section it runs over again, a straight after a straight, adds nothing.
  const namesItsFirstPass = (label: string, piece: Piece) => {
    const middle = along(piece, 0.5);
    const repeat = repeats.find((stretch) => covers([stretch], middle));
    if (piece.pass !== 'second' || !repeat) return false;

    const earlier = middle - repeat.lap;
    const firstPass = sections.find((section) => earlier >= section.start && earlier < section.end);
    return firstPass?.label === label;
  };

  const raced = { start: 0, end: distance };
  const across = (at: number, color: string): CourseMark => ({
    start: at - CROSS_LINE / 2,
    end: at + CROSS_LINE / 2,
    inner: 0,
    outer: laneWidth,
    color,
    opacity: 1
  });
  const repeatEnd = (at: number): CourseMark => ({
    start: at - EDGE_WIDTH / 2,
    end: at + EDGE_WIDTH / 2,
    inner: laneWidth,
    outer: repeatLine.outer,
    color: RAIL_COLOR,
    opacity: 0.95
  });

  const marks: CourseMark[] = [
    { ...raced, inner: 0, outer: laneWidth, color: RAIL_COLOR, opacity: COURSE_TINT },
    ...repeats.map((repeat) => ({
      start: repeat.start,
      end: repeat.end,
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
        ...slopeStrip,
        color: hill.color,
        opacity: 0.85
      }))
    ),
    ...sections.flatMap((section) =>
      section.pieces.map((piece) => ({
        start: piece.start,
        end: piece.end,
        ...sectionHalf(piece.pass),
        color: section.color,
        opacity: 0.9
      }))
    ),
    // One unbroken line beside the strips from where the second pass begins to where it ends.
    ...repeats.flatMap((repeat) => [
      { start: repeat.start, end: repeat.end, ...repeatLine, color: RAIL_COLOR, opacity: 0.95 },
      repeatEnd(repeat.start),
      repeatEnd(repeat.end)
    ])
  ];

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
      ...stretchLabel(repeat, (repeatLine.inner + repeatLine.outer) / 2)
    })),
    ...sections.flatMap((section) => {
      const piece = longest(section.pieces);
      if (!piece || namesItsFirstPass(section.label, piece)) return [];

      return [
        {
          text: section.label,
          kind: 'section' as const,
          color: section.color,
          ...stretchLabel(piece, sectionMiddle)
        }
      ];
    }),
    ...hills.flatMap((hill) => {
      const piece = longest(hill.pieces);
      if (!piece) return [];

      return [
        {
          text: slopeText(hill.slope),
          kind: 'slope' as const,
          color: hill.color,
          ...stretchLabel(piece, (slopeStrip.inner + slopeStrip.outer) / 2)
        }
      ];
    }),
    ...ticks.map((tick) => ({
      text: `${tick.toLocaleString('en-US')} m`,
      kind: 'distance' as const,
      distance: tick,
      lateral: -LABEL_INSET - (covers(repeats, tick) ? LABEL_ROW : 0)
    }))
  ];

  // Where the race runs over track again it runs the same way, so the first pass's chevrons do.
  const passLines = [
    0,
    distance,
    spurt.start,
    ...repeats.flatMap((repeat) => [repeat.start, repeat.end])
  ];
  // A line across the second pass crosses the first pass's lanes at the same spot.
  const crossLines = passLines.flatMap((line) => [
    line,
    ...repeats.filter((repeat) => covers([repeat], line)).map((repeat) => line - repeat.lap)
  ]);
  const arrowSpots: number[] = [];
  for (let at = ARROW_STEP / 2; at < distance; at += ARROW_STEP) {
    const clear = crossLines.every((line) => Math.abs(at - line) > ARROW_CLEARANCE);
    if (clear && !covers(repeats, at)) arrowSpots.push(at);
  }
  const arrows = arrowSpots.map((at) => ({
    triangles: chevron({ at, lateral: laneWidth / 2, spread: laneWidth * ARROW_SPREAD }),
    color: RAIL_COLOR,
    opacity: 0.9
  }));

  return { marks, arrows, labels };
}
