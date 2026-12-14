import { parseRank, type PaceScenario, type PaceTurn } from '../turn-pace';
import { getParseTier, type AnalyzedTurnRow } from '../training-analysis';

export interface TurnPace {
  rank: number;
  point: PaceTurn;
  color: string;
  gap: number;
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
