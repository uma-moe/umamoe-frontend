import { formatRaceTime } from '@/lib/race/replay/race-display';
import type { ComparedRaces, RangedRoomEstimate } from '../../simulator-repository';
import type { DifferenceVerdict } from './team-comparison';

/** What a compared runner is read by, in the order her row lists it: how her races ended, then her HP. */
export const RUNNER_FIGURES = [
  'winRate',
  'place',
  'time',
  'fullSpurt',
  'survived',
  'finishHp'
] as const;

export type RunnerFigure = (typeof RUNNER_FIGURES)[number];

/** One runner's figures room by room: a share counts 1 in a room it held in, the rest are as she finished. */
export type RunnerRooms = Record<RunnerFigure, number[]>;

type FigureUnit = 'share' | 'place' | 'seconds' | 'hp';

interface FigureFormat {
  label: string;
  unit: FigureUnit;
  /** A place or a time is better the lower it is. */
  lowerIsBetter?: boolean;
}

const FIGURES: Record<RunnerFigure, FigureFormat> = {
  winRate: { label: 'Win rate', unit: 'share' },
  place: { label: 'Place', unit: 'place', lowerIsBetter: true },
  time: { label: 'Time', unit: 'seconds', lowerIsBetter: true },
  fullSpurt: { label: 'Full spurt', unit: 'share' },
  survived: { label: 'Survived', unit: 'share' },
  finishHp: { label: 'Finish HP', unit: 'hp' }
};

/** How a difference is written in each unit, and what a range of them is counted in. */
const DIFFERENCES: Record<FigureUnit, { scale: number; digits: number; counted: string }> = {
  share: { scale: 100, digits: 1, counted: 'points' },
  place: { scale: 1, digits: 1, counted: 'places' },
  seconds: { scale: 1, digits: 2, counted: 's' },
  hp: { scale: 1, digits: 0, counted: 'HP' }
};

/** The engine's code for a full spurt, at the finish and at a spurt check alike. */
const FULL_SPURT = 1;

/** Two-sided 95% of a normal distribution. */
const RANGE_95 = 1.96;

const MINUS = '−';

export const figureLabel = (figure: RunnerFigure) => FIGURES[figure].label;

/** A spurt is full only when her first check already allowed it, as the multi-race analysis counts one. */
function ranFullSpurt(races: ComparedRaces, room: number): boolean {
  const finishedOnFullSpurt = races.spurt[room] === FULL_SPURT;
  const firstCheck = races.check_result[room] ?? FULL_SPURT;

  return finishedOnFullSpurt && firstCheck === FULL_SPURT;
}

export function runnerRooms(races: ComparedRaces): RunnerRooms {
  return {
    winRate: races.place.map((place) => Number(place === 1)),
    place: races.place,
    time: races.finish_time,
    fullSpurt: races.place.map((_, room) => Number(ranFullSpurt(races, room))),
    survived: races.exhausted_at.map((distance) => Number(distance === null)),
    finishHp: races.final_hp
  };
}

export function roomAverage(rooms: number[]): number | undefined {
  if (rooms.length === 0) return undefined;

  let sum = 0;
  for (const value of rooms) sum += value;

  return sum / rooms.length;
}

/**
 * `rooms` minus `baseline` room by room, with its 95% range. Both raced the same rooms on the same seeds, so pairing
 * them takes the rooms' own spread out of the difference. Nothing when they did not race the same rooms.
 */
export function pairedDifference(
  rooms: number[],
  baseline: number[]
): RangedRoomEstimate | undefined {
  const samples = rooms.length;
  if (samples === 0 || samples !== baseline.length) return undefined;

  let sum = 0,
    squares = 0;
  for (let room = 0; room < samples; room++) {
    const difference = rooms[room]! - baseline[room]!;
    sum += difference;
    squares += difference * difference;
  }

  const mean = sum / samples;
  const variance = samples > 1 ? Math.max(0, squares - samples * mean * mean) / (samples - 1) : 0;
  const standardError = Math.sqrt(variance / samples);
  const margin = RANGE_95 * standardError;

  return { samples, mean, standard_error: standardError, ci: [mean - margin, mean + margin] };
}

/** Better or worse only when the whole 95% range lies on one side of an even result, whichever way the figure counts. */
export function figureVerdict(
  figure: RunnerFigure,
  difference: RangedRoomEstimate
): DifferenceVerdict {
  const [low, high] = difference.ci;
  if (low <= 0 && high >= 0) return 'unclear';

  const higher = low > 0;
  return higher === !FIGURES[figure].lowerIsBetter ? 'better' : 'worse';
}

/** A figure as its cell shows it: a share as `42.1%`, a place as `2.4`, a time as `1:57.27`, HP as `1,409`. */
export function figureText(figure: RunnerFigure, value: number): string {
  const { unit } = FIGURES[figure];
  if (unit === 'share') return (value * 100).toFixed(1) + '%';
  if (unit === 'place') return value.toFixed(1);
  if (unit === 'seconds') return formatRaceTime(value, 2);

  return Math.round(value).toLocaleString('en-US');
}

/** A difference in the figure's own unit with its sign: `+1.2` points of a share, `−0.03` s, `0.0` when even. */
export function figureDifferenceText(figure: RunnerFigure, difference: number): string {
  const { scale, digits } = DIFFERENCES[FIGURES[figure].unit];
  const rounded = Number(Math.abs(difference * scale).toFixed(digits));
  const size = rounded.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  });
  if (rounded === 0) return size;

  return (difference > 0 ? '+' : MINUS) + size;
}

/** Whether a difference rounds to nothing in the figure's unit. */
export function isEvenDifference(figure: RunnerFigure, difference: number): boolean {
  return figureDifferenceText(figure, difference) === figureDifferenceText(figure, 0);
}

/** Where a difference likely lies, for its tooltip: `likely −0.4 to +2.8 points`. */
export function figureRangeText(figure: RunnerFigure, difference: RangedRoomEstimate): string {
  const [low, high] = difference.ci;
  const { counted } = DIFFERENCES[FIGURES[figure].unit];

  return (
    'likely ' +
    figureDifferenceText(figure, low) +
    ' to ' +
    figureDifferenceText(figure, high) +
    ' ' +
    counted
  );
}
