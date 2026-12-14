export interface TrainingRoll {
  turn: number;
  chance: number;
  hit: boolean;
}

export function trialDistribution(probabilitiesOfSuccess: number[]) {
  const probabilities = [1];
  let expected = 0;
  for (const p of probabilitiesOfSuccess) {
    if (!Number.isFinite(p) || p < 0 || p > 1) throw new RangeError('Invalid probability');
    if (p === 0) continue;
    expected += p;
    // Descend so each term still uses the previous turn's probabilities.
    for (let i = probabilities.length; i >= 0; i--) {
      probabilities[i] = (probabilities[i] ?? 0) * (1 - p) + (probabilities[i - 1] ?? 0) * p;
    }
  }
  return { expected, probabilities };
}

export function chanceLabel(n: number) {
  if (n > 0 && n < 0.001) return '<0.1%';
  if (n < 1 - 1e-12 && n > 0.999) return '>99.9%';
  return (100 * n).toFixed(1) + '%';
}

export function observedRolls(chances: number[], hits: number) {
  const { expected, probabilities } = trialDistribution(chances);
  const below = probabilities.slice(0, hits).reduce((a, b) => a + b, 0);
  const equal = probabilities[hits] ?? 0;
  const above = probabilities.slice(hits + 1).reduce((a, b) => a + b, 0);
  const high = hits >= expected;

  return { expected, high, tail: (high ? above : below) + equal, percentile: below + 0.5 * equal };
}
