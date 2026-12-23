import { defaultPreference, placementLuck, type StatSupport } from './placement-luck';
import type { CareerStep } from './turns';

interface Moment {
  kind: 'friendship' | 'training';
  turn: number;
  step: CareerStep;
  label: string;
  cause: string;
  chance: number;
  lucky: boolean;
}

export function luckMoments(
  steps: CareerStep[],
  cards: StatSupport[],
  preferred = defaultPreference(cards)
) {
  const placements = placementLuck({ steps, cards, preferred });
  const { boards } = placements;
  const moments: Moment[] = [];
  for (const step of steps) {
    const turn = step.row.turn;
    const board = boards.get(turn);
    if (board && board.tail < 0.5) {
      const label =
        board.hits === 0 ? 'No friendships' : board.hits + ' of ' + board.ready + ' on stat';
      const cause = board.expected.toFixed(2) + ' expected / ' + board.taken + ' taken';
      moments.push({
        kind: 'friendship',
        turn,
        step,
        label,
        cause,
        chance: board.tail,
        lucky: board.high
      });
    }

    const { row, risk } = step;
    if (
      row.action !== 'training' ||
      row.inferred ||
      row.outcome === null ||
      risk === null ||
      risk <= 0 ||
      risk >= 100
    )
      continue;

    const failed = row.outcome;
    const chance = (failed ? risk : 100 - risk) / 100;
    if (chance >= 0.5) continue;

    const label = step.action + (failed ? ' failed' : ' succeeded');
    const cause = risk + '% failure risk';
    moments.push({ kind: 'training', turn, step, label, cause, chance, lucky: !failed });
  }

  moments.sort((a, b) => a.chance - b.chance || a.turn - b.turn);
  return {
    boards,
    placements,
    moments,
    lucky: moments.find((m) => m.lucky),
    unlucky: moments.find((m) => !m.lucky)
  };
}
