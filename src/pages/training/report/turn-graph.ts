import type { Metric } from '../logs/compare';
import type { CareerStep } from './turns';
import type { TurnPace } from './pace';
import type { FriendshipBoard } from './placement-luck';

export interface Sample {
  turn: number;
  value: number | null;
}

export function rollingGains(samples: Sample[]) {
  const recent: number[] = [];
  let previous: number | undefined;
  return samples.map(({ turn, value }) => {
    if (previous !== turn - 1 || value === null) recent.length = 0;
    previous = turn;
    if (value === null) return null;

    recent.push(value);
    if (recent.length > 5) recent.shift();

    return recent.length === 5 ? recent.reduce((sum, gain) => sum + gain, 0) / 5 : null;
  });
}

export function graphPoints(
  steps: CareerStep[],
  metric: Metric,
  pace: ReadonlyMap<number, TurnPace>,
  boards: ReadonlyMap<number, FriendshipBoard>
) {
  const samples = steps.map((step) => ({ turn: step.row.turn, value: step.gain(metric) }));
  const means = rollingGains(samples);

  return samples.map(({ turn, value }, index) => ({
    turn,
    gain: value,
    mean: means[index] ?? null,
    rank: pace.get(turn)?.rank ?? null,
    luck: boards.get(turn)?.percentile ?? null
  }));
}

export type GraphPoint = ReturnType<typeof graphPoints>[number];
export type Series = Exclude<keyof GraphPoint, 'turn'>;

export function traceSegments(points: GraphPoint[], key: Series) {
  const segments: { turn: number; value: number }[][] = [];
  for (const point of points) {
    const value = point[key];
    if (value === null) continue;
    const previous = segments.at(-1);
    const sample = { turn: point.turn, value };
    if (previous && previous.at(-1)?.turn === point.turn - 1) previous.push(sample);
    else segments.push([sample]);
  }
  return segments;
}

export function gainScale(
  samples: (number | null)[],
  range: 'includeZero' | 'observed' = 'includeZero'
) {
  const measured = samples.filter((value) => value !== null);
  if (range === 'includeZero' || !measured.length) measured.push(0);

  const low = Math.min(...measured);
  const high = Math.max(...measured);
  const span = Math.max(4, high - low);
  const unit = 10 ** Math.floor(Math.log10(span / 4));
  const step = ([1, 2, 2.5, 5, 10].find((factor) => factor * unit >= span / 4) ?? 10) * unit;
  const min = Math.floor(low / step) * step;
  const max = high === low ? min + step * 4 : Math.ceil(high / step) * step;
  const ticks = Array.from(
    { length: Math.round((max - min) / step) + 1 },
    (_, i) => min + i * step
  );
  return { min, max, ticks };
}

export function seriesPath(
  points: GraphPoint[],
  key: Series,
  x: (turn: number) => number,
  y: (key: Series, value: number) => number
) {
  let line = '';
  let fill = '';
  const singles: { turn: number; value: number }[] = [];
  for (const segment of traceSegments(points, key)) {
    const start = segment[0];
    const end = segment.at(-1);
    if (!start || !end) continue;
    if (start === end) {
      singles.push(start);
      continue;
    }

    const path = segment
      .map(({ turn, value }, index) => `${index === 0 ? 'M' : 'L'}${x(turn)} ${y(key, value)}`)
      .join('');
    line += path;

    if (key === 'gain') {
      const zero = y(key, 0);
      fill += `${path}L${x(end.turn)} ${zero}L${x(start.turn)} ${zero}Z`;
    }
  }

  return { key, line, fill, singles };
}
