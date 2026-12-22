import { statNames, valueAt } from '../logs/compare';
import type { AnalyzedTurnRow } from '../training-analysis';
import type { PaceTurn } from '../turn-pace';
import { gainScale } from './turn-graph';

export const turnMetrics = ['Stats', ...statNames, 'SP', 'Fans', 'Orange bonds'] as const;
export type TurnMetric = (typeof turnMetrics)[number];

const years = ['Junior', 'Classic', 'Senior', 'Finals'] as const;

export function metricLabel(metric: TurnMetric) {
  if (metric === 'Stats') return 'Total stats';
  if (metric === 'SP') return 'Unspent SP';

  return metric;
}

function yearOf(turn: number) {
  return years[Math.floor((turn - 1) / 24)] ?? 'Finals';
}

export function turnWindow(points: PaceTurn[], metric: TurnMetric, selected: string) {
  const available = new Set<string>();
  for (const point of points) {
    if (readings(point, metric).median != null) available.add(yearOf(point.turn));
  }

  const options = years.filter((year) => available.has(year));
  const year = options.find((year) => year === selected);

  return {
    options,
    year,
    points: year ? points.filter((point) => yearOf(point.turn) === year) : points
  };
}

export function readings(point: PaceTurn, metric: TurnMetric) {
  switch (metric) {
    case 'Stats':
      return { median: point.median, high: point.topTen };
    case 'SP':
      return { median: point.medianSp, high: point.highSp };
    case 'Fans':
      return { median: point.medianFans, high: undefined };
    case 'Orange bonds':
      return { median: point.medianBonds, high: undefined };
    default: {
      const index = statNames.indexOf(metric);
      return { median: point.medianStats[index], high: point.highStats?.[index] };
    }
  }
}

export function runValue(row: AnalyzedTurnRow | undefined, metric: TurnMetric) {
  if (!row) return undefined;
  if (metric === 'Fans') return row.recorded.fans ? row.fans : undefined;
  if (metric === 'Orange bonds') return row.bonds.size ? row.orangeBonds : undefined;

  return valueAt(row, metric) ?? undefined;
}

export function turnTrend(
  turns: PaceTurn[],
  metric: TurnMetric,
  run?: ReadonlyMap<number, AnalyzedTurnRow>
) {
  const values = turns.flatMap((point) => {
    const { median, high } = readings(point, metric);
    if (median == null) return [];

    const gap = high == null ? undefined : high - median;
    const personal = runValue(run?.get(point.turn), metric);
    const delta = personal == null ? undefined : personal - median;

    // Snapshots precede the action and can include events before the next turn.
    const next = runValue(run?.get(point.turn + 1), metric);
    const net = personal == null || next == null ? undefined : next - personal;
    return [{ point, median, high, gap, personal, delta, next, net }];
  });

  let lastMeasured: number | undefined;
  let lastChange: number | undefined;
  let widest: { turn: number; gap: number } | undefined;
  let jump: { turn: number; change: number } | undefined;
  for (const [i, sample] of values.entries()) {
    const { point, gap, personal, net } = sample;
    if (personal != null) lastMeasured = point.turn;
    if (net != null) lastChange = point.turn;

    if (gap == null) continue;

    if (!widest || gap > widest.gap) widest = { turn: point.turn, gap };

    // Successive published rows may skip turns below the minimum sample.
    const previous = values[i - 1];
    if (previous?.gap == null || previous.point.turn !== point.turn - 1) continue;

    const change = gap - previous.gap;
    if (change > 0 && (!jump || change > jump.change)) jump = { turn: point.turn, change };
  }

  const barKey: 'net' | 'gap' = run ? 'net' : 'gap';
  return { values, widest, jump, lastMeasured, lastChange, barKey };
}

type Trend = ReturnType<typeof turnTrend>;
export type TurnSample = Trend['values'][number];

export function trendPlot(trend: Trend, width: number, year?: string) {
  const { values } = trend;
  const first = values[0]?.point.turn ?? 1;
  const last = values.at(-1)?.point.turn ?? first;
  const samples = values.flatMap(({ median, high, personal }) => [
    median,
    high ?? null,
    personal ?? null
  ]);
  const scale = gainScale(samples, year ? 'observed' : 'includeZero');
  const height = width < 520 ? 242 : 286;
  const left = scale.max >= 100000 || trend.lastMeasured != null ? 60 : 46;
  const right = Math.max(width - 10, left + 1);
  const stride = (right - left) / (last - first + 1);
  const bottom = height - 23;
  const top = year ? 10 : 26;
  let upperBar = 0;
  let lowerBar = 0;
  for (const sample of values) {
    const value = sample[trend.barKey];
    if (value == null) continue;

    upperBar = Math.max(upperBar, value);
    lowerBar = Math.min(lowerBar, value);
  }

  const hasBars = upperBar > lowerBar;
  const barScale = hasBars ? 48 / (upperBar - lowerBar) : 0;
  const zero = bottom + lowerBar * barScale;
  const baseline = hasBars ? bottom - 66 : bottom;
  const x = (turn: number) => left + stride * (turn - first + 0.5);
  const y = (value: number) =>
    baseline - ((baseline - top) * (value - scale.min)) / (scale.max - scale.min);
  const ticks = [first];
  const step = [1, 2, 3, 4, 6, 8, 12, 24].find((n) => n * stride >= 35) ?? 24;

  for (let turn = first + 1; turn < last; turn++) {
    const nearEdge = Math.min(turn - first, last - turn) * stride < 32;
    if (turn % step === 0 && !nearEdge) ticks.push(turn);
  }

  if (first !== last) ticks.push(last);

  const phases = year
    ? []
    : years.flatMap((name, i) => {
        const start = Math.max(first, i * 24 + 1);
        const end = Math.min(last, i === 3 ? last : (i + 1) * 24);
        if (end < start) return [];

        return [
          {
            name,
            left: x(start) - stride / 2,
            center: x((start + end) / 2),
            width: (end - start + 1) * stride
          }
        ];
      });

  function line(key: 'median' | 'high' | 'personal') {
    let path = '';
    let previous: number | undefined;
    const singles: { x: number; y: number }[] = [];
    for (const [i, sample] of values.entries()) {
      const value = sample[key];
      if (value == null) continue;

      const turn = sample.point.turn;
      const connected = previous === turn - 1;
      const next = values[i + 1];
      if (!connected && (next?.[key] == null || next.point.turn !== turn + 1)) {
        singles.push({ x: x(turn), y: y(value) });
      }

      path += (connected ? 'L' : 'M') + x(turn) + ' ' + y(value);
      previous = turn;
    }

    return { key, path, singles };
  }

  const lines = [line('median'), line('high')];
  if (trend.lastMeasured != null) lines.push(line('personal'));

  return {
    left,
    right,
    top,
    baseline,
    bottom,
    height,
    first,
    last,
    scale,
    stride,
    ticks,
    phases,
    x,
    y,
    hasBars,
    upperBar,
    lowerBar,
    zero,
    barScale,
    lines
  };
}
