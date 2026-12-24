export interface FinishPosition {
  average: number;
  count: number;
}

export function isFinishRank(rank: number | null): rank is number {
  return rank != null && Number.isInteger(rank) && rank >= 1 && rank <= 18;
}

export function averageFinish(ranks: readonly (number | null)[]): FinishPosition | undefined {
  let total = 0;
  let count = 0;

  for (const rank of ranks) {
    if (!isFinishRank(rank)) continue;

    total += rank;
    count++;
  }

  return count ? { average: total / count, count } : undefined;
}
