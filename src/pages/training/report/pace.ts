import { parseRank, type PaceScenario, type PaceTurn } from '../turn-pace';
import { getParseTier, type AnalyzedTurnRow } from '../training-analysis';

export interface TurnPace {
  rank: number;
  point: PaceTurn;
  color: string;
  gap: number;
}

export function nextRatingTarget(scenario: PaceScenario, rating: number, rank: number) {
  const { anchors, percentiles } = scenario.rating;
  const targets = percentiles ? [25, 50, 75, 90, 95, 99, 100].map((p) => percentiles[p]) : anchors;

  for (const cutoff of targets) {
    if (cutoff == null || cutoff <= rating) continue;

    // Rounded ratings and ties can move the displayed percentile across a cutoff.
    const score = Math.ceil(cutoff);
    const target = parseRank(score, scenario.rating);
    if (target !== null && target >= 25 && target > rank) {
      return { rank: target, rating: score, gap: score - rating };
    }
  }

  return null;
}

export function paceReport(rows: AnalyzedTurnRow[], scenario: PaceScenario | undefined) {
  const turns = new Map<number, TurnPace>();
  let peak: { turn: number; rank: number } | undefined;
  let rise: { turn: number; change: number } | undefined;
  let drop: { turn: number; change: number } | undefined;

  for (const row of rows) {
    const point = scenario?.turns.get(row.turn);
    if (!row.recorded.stats || !point || row.stats.some((v) => v <= 0)) continue;

    const rank = parseRank(row.statSum, point.stats);
    if (rank === null) continue;
    const turn = row.turn;
    turns.set(turn, {
      rank,
      point,
      color: getParseTier(rank).color,
      gap: row.statSum - Math.round(point.median)
    });
    if (!peak || rank > peak.rank) peak = { turn, rank };

    // Each snapshot precedes the choice. Credit the shift to the preceding turn.
    const previous = turns.get(turn - 1);
    if (!previous) continue;
    const change = rank - previous.rank;
    if (change > (rise?.change ?? 0)) rise = { turn: turn - 1, change };
    if (change < (drop?.change ?? 0)) drop = { turn: turn - 1, change };
  }

  return { turns, peak, rise, drop };
}
