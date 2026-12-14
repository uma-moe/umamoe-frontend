import type { FriendshipBoard } from './placement-luck';
import { observedRolls } from './rolls';
import type { CareerStep } from './turns';

interface TurnRolls {
  turn: number;
  chances: number[];
  successes: number;
}

export function careerRolls(
  steps: CareerStep[],
  boards: ReadonlyMap<number, FriendshipBoard>,
  metric: 'friendship' | 'success'
): TurnRolls[] {
  return steps.map(({ row, risk }) => {
    const turn = row.turn;
    if (metric === 'friendship') {
      const board = boards.get(turn);
      return {
        turn,
        chances: board?.cards.map((card) => card.chance) ?? [],
        successes: board?.hits ?? 0
      };
    }
    const known = row.action === 'training' && !row.inferred && row.outcome !== null;
    if (!known || risk === null || risk <= 0 || risk >= 100)
      return { turn, chances: [], successes: 0 };
    return { turn, chances: [1 - risk / 100], successes: row.outcome ? 0 : 1 };
  });
}

export function luckWindows(rows: TurnRolls[], size = 10) {
  const windows = [];
  for (let i = size - 1; i < rows.length; i++) {
    const end = rows[i];
    const start = rows[i - size + 1];
    if (!end || !start || end.turn - start.turn !== size - 1) continue;

    const range = rows.slice(i - size + 1, i + 1);
    const chances = range.flatMap((row) => row.chances);
    if (!chances.length) continue;
    const successes = range.reduce((sum, row) => sum + row.successes, 0);
    const { percentile, expected } = observedRolls(chances, successes);
    const last = range.findLast((row) => row.chances.length > 0);
    if (!last) continue;
    windows.push({
      start: start.turn,
      end: end.turn,
      turn: last.turn,
      successes,
      expected,
      attempts: chances.length,
      percentile: Math.round(100 * percentile)
    });
  }
  return windows;
}
