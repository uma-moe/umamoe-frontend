import type { Performer, TeamDistributionResponse } from '../../hakuraku-types';

/** Number of equal-width bins across 0% to 100% lower-bound win rate (`simdata-service.ts`). */
export const FIELD_BIN_COUNT = 33;

/** Selected slice of the Matching field histogram: inclusive `start` bin edge to exclusive `end` bin edge. */
export interface FieldRange {
  start: number;
  end: number;
}

export interface FieldRangeSummary {
  count: number;
  aboveCount: number;
  total: number;
  share: number | null;
  observedRange: [number, number] | null;
}

export function binEdgePercent(edge: number): number {
  const clamped = Math.max(0, Math.min(FIELD_BIN_COUNT, Math.round(edge)));
  return (clamped * 100) / FIELD_BIN_COUNT;
}

export function formatBinEdge(edge: number): string {
  const clamped = Math.max(0, Math.min(FIELD_BIN_COUNT, Math.round(edge)));
  if (clamped === 0) return '0%';
  if (clamped === FIELD_BIN_COUNT) return '100%';

  return ((clamped * 100) / FIELD_BIN_COUNT).toFixed(1) + '%';
}

export function formatFieldRange(range: FieldRange): string {
  return `${formatBinEdge(range.start)} - ${formatBinEdge(range.end)}`;
}

/** Matches SQL `GREATEST(0, LEAST(32, floor(lower_bound * 33)::int))`. */
export function lowerBoundBin(lowerBound: number): number {
  if (!Number.isFinite(lowerBound)) return -1;
  return Math.max(0, Math.min(FIELD_BIN_COUNT - 1, Math.floor(lowerBound * FIELD_BIN_COUNT)));
}

export function teamInFieldRange(team: Pick<Performer, 'ci'>, range: FieldRange): boolean {
  const bin = lowerBoundBin(team.ci[0]);
  return bin >= range.start && bin < range.end;
}

export function normalizeFieldRange(
  start: number | undefined,
  end: number | undefined
): FieldRange | undefined {
  const resolvedStart =
    start === undefined ? 0 : Math.max(0, Math.min(FIELD_BIN_COUNT - 1, Math.round(start)));
  const resolvedEnd =
    end === undefined ? FIELD_BIN_COUNT : Math.max(1, Math.min(FIELD_BIN_COUNT, Math.round(end)));

  if (resolvedStart >= resolvedEnd) {
    const safeEnd = Math.min(FIELD_BIN_COUNT, resolvedStart + 1);
    const safeStart = Math.max(0, safeEnd - 1);
    if (safeStart === 0 && safeEnd === FIELD_BIN_COUNT) return undefined;
    return { start: safeStart, end: safeEnd };
  }

  if (resolvedStart === 0 && resolvedEnd === FIELD_BIN_COUNT) return undefined;
  return { start: resolvedStart, end: resolvedEnd };
}

export function panFieldRange(range: FieldRange, deltaBins: number): FieldRange {
  const span = Math.max(1, Math.min(FIELD_BIN_COUNT, range.end - range.start));
  const nextStart = Math.max(
    0,
    Math.min(FIELD_BIN_COUNT - span, Math.round(range.start + deltaBins))
  );
  return { start: nextStart, end: nextStart + span };
}

export function sweepFieldRange(anchorEdge: number, currentEdge: number): FieldRange | undefined {
  const first = Math.max(0, Math.min(FIELD_BIN_COUNT, Math.round(anchorEdge)));
  const second = Math.max(0, Math.min(FIELD_BIN_COUNT, Math.round(currentEdge)));
  const start = Math.min(first, second);
  const end = Math.max(first, second);

  if (start === end) {
    const binStart = Math.min(FIELD_BIN_COUNT - 1, start);
    return normalizeFieldRange(binStart, binStart + 1);
  }

  return normalizeFieldRange(start, end);
}

export function summarizeFieldRange(
  distribution: TeamDistributionResponse | undefined,
  range: FieldRange | undefined
): FieldRangeSummary {
  if (!distribution) {
    return { count: 0, aboveCount: 0, total: 0, share: null, observedRange: null };
  }

  const start = range?.start ?? 0;
  const end = range?.end ?? FIELD_BIN_COUNT;
  let count = 0;
  let aboveCount = 0;
  let minObserved = Infinity;
  let maxObserved = -Infinity;

  for (const bin of distribution.bins) {
    if (bin.count <= 0) continue;

    if (bin.index >= end) {
      aboveCount += bin.count;
      continue;
    }

    if (bin.index >= start && bin.index < end) {
      count += bin.count;
      if (Number.isFinite(bin.observedMin) && bin.observedMin < minObserved) {
        minObserved = bin.observedMin;
      }
      if (Number.isFinite(bin.observedMax) && bin.observedMax > maxObserved) {
        maxObserved = bin.observedMax;
      }
    }
  }

  const total = distribution.totalTeams;
  const share = total > 0 ? count / total : null;
  const observedRange: [number, number] | null =
    count > 0 && Number.isFinite(minObserved) && Number.isFinite(maxObserved)
      ? [minObserved, maxObserved]
      : null;

  return { count, aboveCount, total, share, observedRange };
}

export const PERCENTILE_POINTS = 101;

export interface PercentileDelta {
  text: string;
  tone: 'positive' | 'negative' | 'neutral';
}

function clampUnit(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/**
 * Resolves a 0..100 lower-bound win-rate percentile curve (length 101, in [0, 1]).
 * Uses exact server-computed percentiles when present, falling back to a monotonic
 * piecewise-linear CDF inversion of the 33 histogram bins anchored at median and topDecile.
 */
export function resolvePercentileCurve(
  distribution: TeamDistributionResponse | undefined
): number[] | null {
  if (!distribution || distribution.totalTeams <= 0) return null;

  if (
    Array.isArray(distribution.percentiles) &&
    distribution.percentiles.length === PERCENTILE_POINTS &&
    distribution.percentiles.every((value) => typeof value === 'number' && Number.isFinite(value))
  ) {
    return distribution.percentiles.map(clampUnit);
  }

  const bins = distribution.bins
    .filter((bin) => bin.count > 0 && bin.index >= 0 && bin.index < FIELD_BIN_COUNT)
    .sort((a, b) => a.index - b.index);
  const binTotal = bins.reduce((sum, bin) => sum + bin.count, 0);
  if (binTotal <= 0) return null;

  const curve: number[] = [];
  for (let p = 0; p < PERCENTILE_POINTS; p++) {
    if (p === 0) {
      curve.push(clampUnit(bins[0]!.index / FIELD_BIN_COUNT));
      continue;
    }
    if (p === 100) {
      curve.push(clampUnit((bins[bins.length - 1]!.index + 1) / FIELD_BIN_COUNT));
      continue;
    }

    const target = (p / 100) * binTotal;
    let cumulative = 0;
    let value = (bins[bins.length - 1]!.index + 1) / FIELD_BIN_COUNT;

    for (const bin of bins) {
      const next = cumulative + bin.count;
      if (target <= next) {
        const fraction = bin.count > 0 ? (target - cumulative) / bin.count : 0;
        value = (bin.index + Math.max(0, Math.min(1, fraction))) / FIELD_BIN_COUNT;
        break;
      }
      cumulative = next;
    }

    curve.push(clampUnit(value));
  }

  const anchors: [number, number | null][] = [
    [50, distribution.median],
    [90, distribution.topDecile]
  ];
  for (const [index, anchor] of anchors) {
    if (anchor === null || !Number.isFinite(anchor)) continue;
    const clamped = clampUnit(anchor);
    curve[index] = clamped;
    for (let i = index - 1; i >= 0; i--) {
      if (curve[i]! > clamped) curve[i] = clamped;
      else break;
    }
    for (let i = index + 1; i < PERCENTILE_POINTS; i++) {
      if (curve[i]! < clamped) curve[i] = clamped;
      else break;
    }
  }

  return curve;
}

export function percentileAt(
  curve: readonly number[] | null | undefined,
  percentile: number
): number | null {
  if (!curve || curve.length !== PERCENTILE_POINTS) return null;
  const index = Math.max(0, Math.min(100, Math.round(percentile)));
  const value = curve[index];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function formatPercentileLabel(percentile: number): string {
  const p = Math.max(0, Math.min(100, Math.round(percentile)));
  if (p === 100) return 'Best (P100)';
  if (p === 50) return 'Median (P50)';
  if (p > 50) return `Top ${100 - p}% (P${p})`;
  if (p === 0) return 'Lowest (P0)';
  return `P${p} (bottom ${p}%)`;
}

export function formatPercentileDelta(
  matching: number | null,
  baseline: number | null
): PercentileDelta | null {
  if (matching === null || baseline === null) return null;
  const diffPp = (matching - baseline) * 100;
  if (!Number.isFinite(diffPp)) return null;
  if (Math.abs(diffPp) < 0.05) {
    return { text: '0.0pp', tone: 'neutral' };
  }
  const sign = diffPp > 0 ? '+' : '';
  return {
    text: `${sign}${diffPp.toFixed(1)}pp`,
    tone: diffPp > 0 ? 'positive' : 'negative'
  };
}
