import type { PaceScenario, PaceTurn } from '../turn-pace';

// Illustrative cutoffs only for the built-in example logs.
function exampleReference(median: number, spread: number) {
  const percentiles = Array.from({ length: 101 }, (_, p) =>
    Math.round(median + ((p - 50) * spread) / 50)
  );
  return { anchors: [], percentiles };
}
export function examplePace(id: number): PaceScenario {
  const turns = new Map<number, PaceTurn>();
  for (let turn = 1; turn <= 72; turn++) {
    const t = turn - 1;
    const inheritances = Number(turn >= 31) + Number(turn >= 55);
    const median = Math.round(445 + 22 * t + 0.078 * t * t + 30 * inheritances);
    const spread = 75 + 3 * t;
    const stats = exampleReference(median, spread);
    turns.set(turn, {
      turn,
      runs: 101,
      stats,
      median,
      topTen: Math.round(median + 0.8 * spread),
      medianStats: [0.27, 0.16, 0.2, 0.13, 0.24].map((weight) => Math.round(weight * median)),
      medianSp: 12 * t,
      medianBonds: Math.min(6, Math.max(0, Math.floor((turn - 20) / 3)))
    });
  }
  return { id, runs: 101, rating: exampleReference(12800, 3100), turns };
}
