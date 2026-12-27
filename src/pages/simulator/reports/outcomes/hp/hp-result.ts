import type { StaminaResult } from '../../../simulator-repository';
import { hpRaces, quantile } from './hp-needed';

export const whole = (value: number | null | undefined) =>
  value == null || !Number.isFinite(value) ? '-' : Math.round(value).toLocaleString('en-US');

export const signed = (value: number) => {
  let sign = '';
  if (Math.round(value) > 0) sign = '+';
  else if (Math.round(value) < 0) sign = '−';
  return sign + whole(Math.abs(value));
};

/** The smallest of 1, 2, 5, 10, 20, 50 … that is at least `value`. */
const nice = (value: number) => {
  const power = 10 ** Math.floor(Math.log10(Math.max(1, value)));
  return [1, 2, 5, 10].map((step) => step * power).find((step) => step >= value) ?? 10 * power;
};

export interface HpHistogram {
  counts: Array<{ from: number; count: number }>;
  step: number;
  start: number;
  end: number;
  low: number;
  high: number;
  median: number;
  ticks: number[];
  top: number;
  races: number;
}

function buildHpHistogram(values: number[]): HpHistogram | undefined {
  if (!values.length) return undefined;

  const sorted = [...values].sort((a, b) => a - b);
  const low = sorted[0]!;
  const high = sorted.at(-1)!;
  const median = quantile(sorted, 0.5) ?? low;

  const step = nice((high - low + 1) / 36);
  const start = Math.floor(low / step) * step;
  const end = (Math.floor(high / step) + 1) * step;

  const counts = Array.from(
    { length: Math.max(1, Math.round((end - start) / step)) },
    (_, index) => ({
      from: start + index * step,
      count: 0
    })
  );

  for (const value of values) {
    const bin = Math.min(counts.length - 1, Math.max(0, Math.floor((value - start) / step)));
    counts[bin]!.count++;
  }

  const every = nice((end - start) / 5);
  const ticks: number[] = [];
  for (let at = Math.ceil(start / every) * every; at <= end; at += every) {
    const share = (at - start) / Math.max(1, end - start);
    if (share > 0.1 && share < 0.86) ticks.push(at || 0);
  }

  return {
    counts,
    step,
    start,
    end,
    low,
    high,
    median,
    ticks,
    top: Math.max(1, ...counts.map((bin) => bin.count)),
    races: values.length
  };
}

/** Distribution of finish HP across sampled races (negative = HP deficit on exhaustion). */
export function finishHistogram(result: StaminaResult | undefined): HpHistogram | undefined {
  if (!result?.distribution) return undefined;
  return buildHpHistogram(hpRaces(result).map((race) => Math.round(race.finish)));
}

/**
 * Distribution of the HP she has to spare for a full spurt that reaches the finish, at the tighter of the spurt check
 * and the finish; negative when short.
 */
export function spareHistogram(result: StaminaResult | undefined): HpHistogram | undefined {
  const margins = result?.distribution?.full_spurt_margin_hp ?? [];

  return buildHpHistogram(
    margins.flatMap((margin) => (margin === null ? [] : [Math.round(margin)]))
  );
}
