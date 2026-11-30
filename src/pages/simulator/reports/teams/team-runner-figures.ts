import type { ComparedRaces, RangedRoomEstimate } from '../../simulator-repository';

/** What a compared runner is read by, each higher when her race went better. */
export const RUNNER_FIGURES = ['winRate', 'fullSpurt', 'survived', 'finishHp'] as const;

export type RunnerFigure = (typeof RUNNER_FIGURES)[number];

/** One runner's figures room by room: a share counts 1 in a room it held in, HP is what she finished with. */
export type RunnerRooms = Record<RunnerFigure, number[]>;

export const RUNNER_FIGURE_LABELS: Record<RunnerFigure, string> = {
  winRate: 'Win rate',
  fullSpurt: 'Full spurt',
  survived: 'Survived',
  finishHp: 'Finish HP'
};

/** The engine's code for a full spurt, at the finish and at a spurt check alike. */
const FULL_SPURT = 1;

/** Two-sided 95% of a normal distribution. */
const RANGE_95 = 1.96;

const MINUS = '−';

/** A spurt is full only when her first check already allowed it, as the multi-race analysis counts one. */
function ranFullSpurt(races: ComparedRaces, room: number): boolean {
  const finishedOnFullSpurt = races.spurt[room] === FULL_SPURT;
  const firstCheck = races.check_result[room] ?? FULL_SPURT;

  return finishedOnFullSpurt && firstCheck === FULL_SPURT;
}

export function runnerRooms(races: ComparedRaces): RunnerRooms {
  return {
    winRate: races.place.map((place) => Number(place === 1)),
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

const isShare = (figure: RunnerFigure) => figure !== 'finishHp';

/** A figure as its cell shows it: a share as `42.1%`, HP as `1,409`. */
export function figureText(figure: RunnerFigure, value: number): string {
  if (isShare(figure)) return (value * 100).toFixed(1) + '%';

  return Math.round(value).toLocaleString('en-US');
}

/** A difference in the figure's own unit with its sign: `+1.2` points of a share, `−129` HP, `0.0` when even. */
export function figureDifferenceText(figure: RunnerFigure, difference: number): string {
  const size = isShare(figure)
    ? Math.abs(difference * 100).toFixed(1)
    : Math.round(Math.abs(difference)).toLocaleString('en-US');
  if (Number(size.replace(/,/g, '')) === 0) return size;

  return (difference > 0 ? '+' : MINUS) + size;
}

/** Whether a difference rounds to nothing in the figure's unit. */
export function isEvenDifference(figure: RunnerFigure, difference: number): boolean {
  return figureDifferenceText(figure, difference) === figureDifferenceText(figure, 0);
}

/** Where a difference likely lies, for its tooltip: `likely −0.4 to +2.8 points`. */
export function figureRangeText(figure: RunnerFigure, difference: RangedRoomEstimate): string {
  const [low, high] = difference.ci;
  const unit = isShare(figure) ? 'points' : 'HP';

  return (
    'likely ' +
    figureDifferenceText(figure, low) +
    ' to ' +
    figureDifferenceText(figure, high) +
    ' ' +
    unit
  );
}
