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
