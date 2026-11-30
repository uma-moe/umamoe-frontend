import { formatRaceTime } from '@/lib/race/replay/race-display';
import type { HistogramAxis } from '../simulation-comparison';
import { runnerColor } from '../simulation-report';
import type { SimulatorUma } from '../../simulator-uma';

export const person = (umas: SimulatorUma[], source: number) => ({
  name: umas[source]!.name,
  cardId: umas[source]!.cardId,
  color: runnerColor(source)
});

export const percent = (value: number) =>
  (value >= 99.95 || value <= 0.05 ? value.toFixed(0) : value.toFixed(1)) + '%';

export const racesLabel = (count: number, runs: number) =>
  count.toLocaleString('en-US') +
  ' race' +
  (count === 1 ? '' : 's') +
  ' (' +
  ((count / Math.max(1, runs)) * 100).toFixed(1) +
  '%)';

/** Decimals a finish-time axis needs for its ticks to read apart. */
export function finishTimeDigits(axis: HistogramAxis): number {
  if (axis.ticks.some((tick) => Math.abs(tick * 10 - Math.round(tick * 10)) > 1e-6)) return 2;
  return axis.ticks.some((tick) => !Number.isInteger(tick)) ? 1 : 0;
}

/** What one bar of a finish-time histogram holds; the end bars also take every faster or slower race. */
export function finishTimeBinTitle(
  axis: HistogramAxis,
  counts: number[],
  index: number,
  runs: number
): string {
  const clock = (value: number) => formatRaceTime(value, 2);
  const from = axis.min + index * axis.width,
    to = from + axis.width;

  let interval = clock(from) + '–' + clock(to);
  if (index === 0) interval = clock(to) + ' or faster';
  else if (index === axis.bins - 1) interval = clock(from) + ' or slower';

  return interval + ': ' + racesLabel(counts[index]!, runs);
}

export const ordinal = (place: number) =>
  place +
  (place % 100 >= 11 && place % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][place % 10] ?? 'th'));
