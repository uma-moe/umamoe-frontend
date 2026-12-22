import { observedRolls, type TrainingRoll } from '@/pages/training/report/rolls';

export const stretchSize = 20;
export const thresholds = [2, 2.5, 3];

export interface RunRolls {
  id: string;
  trials: readonly TrainingRoll[] | null;
}

interface TurnRef {
  id: string;
  turn: number;
}

export interface Stretch {
  first: TurnRef;
  last: TurnRef;
  start: number;
  end: number;
  hits: number;
  expected: number;
  score: number;
  percentile: number;
  tail: number;
  high: boolean;
}

export function scoreStretches(runs: readonly RunRolls[], lowerIsBetter: boolean) {
  const complete: Stretch[] = [];

  let first: TurnRef | undefined;
  let last: TurnRef | undefined;
  const chances: number[] = [];
  let hits = 0;
  let variance = 0;
  let count = 0;

  function finish() {
    if (!first || !last || variance <= 0) return null;
    const { expected, high, tail, percentile } = observedRolls(chances, hits);
    const difference = lowerIsBetter ? expected - hits : hits - expected;

    return {
      first,
      last,
      start: count - chances.length + 1,
      end: count,
      hits,
      expected,
      score: difference / Math.sqrt(variance),
      percentile: lowerIsBetter ? 1 - percentile : percentile,
      tail,
      high
    };
  }

  for (const { id, trials } of runs) {
    if (!trials) continue;

    for (const trial of trials) {
      const { chance, hit, turn } = trial;
      if (!Number.isFinite(chance) || chance <= 0 || chance >= 1) continue;

      if (chances.length === 0) first = { id, turn };
      last = { id, turn };
      chances.push(chance);
      hits += Number(hit);
      variance += chance * (1 - chance);
      count++;

      if (chances.length < stretchSize) continue;

      const stretch = finish();
      if (stretch) complete.push(stretch);

      chances.length = 0;
      hits = 0;
      variance = 0;
    }
  }

  const pending = chances.length ? finish() : null;

  let best: Stretch | undefined;
  let worst: Stretch | undefined;
  for (const stretch of complete) {
    if (!best || stretch.percentile > best.percentile) best = stretch;
    if (!worst || stretch.percentile < worst.percentile) worst = stretch;
  }

  return { complete, pending, count, best, worst };
}

export function scoreText(score: number) {
  const rounded = Math.round(score * 100) / 100;
  return (rounded > 0 ? '+' : '') + rounded.toFixed(2);
}
