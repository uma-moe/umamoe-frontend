import type { Pull, Samples } from '../pull-history';
import type { Banner } from '../pull-data';
import { STANDARD_PREDICTED_GACHA_RATES } from '@/lib/carat-planner/gacha/planner-gacha-rates';
import { binomialProbabilities } from '@/lib/carat-planner/gacha/planner-pull-probability';

interface Outcome {
  hit: number;
  rate: number | null;
  source: 'base' | 'community' | null;
  date: string;
}

export function pullOutcomes(rows: Pull[], samples: Samples, banners: ReadonlyMap<number, Banner>) {
  const rates = new Map<string, number>();
  for (const row of samples) {
    if (row.community)
      rates.set(row.metric + '/' + row.group, row.community.hits / row.community.attempts);
  }

  const outcomes: Outcome[] = [];

  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (!row || (row.rarity !== 1 && row.rarity !== 2 && row.rarity !== 3)) continue;
    const rate = rates.get(row.type + '/' + row.banner);
    const standard = row.banner !== null && banners.get(row.banner)?.standard;
    let reference: number | null = null;
    let source: Outcome['source'] = null;
    if (rate !== undefined) {
      reference = rate;
      source = 'community';
    } else if (standard) {
      reference = STANDARD_PREDICTED_GACHA_RATES.topRarityRate;
      source = 'base';
    }
    outcomes.push({ hit: Number(row.rarity === 3), rate: reference, source, date: row.date });
  }

  return outcomes;
}

export function pullTrend(outcomes: Outcome[], rolling: boolean) {
  const size = rolling && outcomes.length > 50 ? 50 : outcomes.length;
  const points = [];
  let hits = 0;
  let expected = 0;
  let unknown = 0;
  for (const [i, outcome] of outcomes.entries()) {
    hits += outcome.hit;
    expected += outcome.rate ?? 0;
    if (outcome.rate === null) unknown++;
    const expired = outcomes[i - size];
    if (expired) {
      hits -= expired.hit;
      expected -= expired.rate ?? 0;
      if (expired.rate === null) unknown--;
    }
    const count = Math.min(size, i + 1);
    if (rolling && count < size) continue;
    points.push({
      pull: i + 1,
      date: outcome.date,
      count,
      hits,
      expected: unknown === 0 ? expected : null
    });
  }
  return { points };
}
export type Trend = ReturnType<typeof pullTrend>;

interface Mass {
  offset: number;
  values: number[];
}

// Limit the convolution to the numerically significant tails for long pull histories.
function trim(values: number[], offset = 0): Mass {
  let start = 0;
  let end = values.length - 1;
  while (start < end && (values[start] ?? 0) < 1e-15) start++;
  while (end > start && (values[end] ?? 0) < 1e-15) end--;
  return { offset: offset + start, values: values.slice(start, end + 1) };
}

function combine(left: Mass, right: Mass): Mass {
  const result = Array<number>(left.values.length + right.values.length - 1).fill(0);
  for (const [i, p] of left.values.entries()) {
    for (let j = 0; j < right.values.length; j++) {
      result[i + j] = (result[i + j] ?? 0) + p * (right.values[j] ?? 0);
    }
  }
  return trim(result, left.offset + right.offset);
}

export function pullDistribution(outcomes: Outcome[], recent: boolean) {
  const window = recent ? outcomes.slice(-50) : outcomes;
  const rates = new Map<number, number>();
  let hits = 0;
  let expected = 0;
  let base = 0;
  let community = 0;
  let variance = 0;
  for (const { hit, rate, source } of window) {
    if (rate === null) continue;
    if (source === 'community') community++;
    else base++;
    hits += hit;
    expected += rate;
    variance += rate * (1 - rate);
    rates.set(rate, (rates.get(rate) ?? 0) + 1);
  }
  const count = base + community;
  if (!count) return null;

  // Each rate gives one binomial group. Combining them preserves different banner odds.
  let mass: Mass = { offset: 0, values: [1] };
  for (const [rate, draws] of rates) {
    mass = combine(mass, trim(binomialProbabilities(draws, rate)));
  }

  const width = Math.max(3, 4 * Math.sqrt(variance));
  const first = Math.max(0, Math.min(hits - 1, Math.floor(expected - width)));
  const last = Math.min(count, Math.max(hits + 1, Math.ceil(expected + width)));
  const points = [];
  let atLeast = 0;
  for (let k = Math.max(last, mass.offset + mass.values.length - 1); k >= first; k--) {
    const probability = mass.values[k - mass.offset] ?? 0;
    const atMost = Math.max(0, 1 - atLeast);
    atLeast += probability;
    if (k <= last) points.push({ hits: k, probability, atMost, atLeast: Math.min(1, atLeast) });
  }
  points.reverse();
  const actual = points[hits - first];
  if (!actual) throw new Error('Observed result outside the pull range.');

  const below = hits + 1e-10 < expected;
  const chance = below ? actual.atMost : actual.atLeast;
  return {
    points,
    actual,
    expected,
    count,
    community,
    base,
    excluded: window.length - count,
    below,
    chance
  };
}

export type Distribution = NonNullable<ReturnType<typeof pullDistribution>>;

export function chanceLabel(chance: number) {
  if (chance < 0.0001) return '<0.01%';
  if (chance >= 0.9995 && chance < 1 - 1e-10) return '>99.9%';
  return Number((chance * 100).toFixed(chance < 0.01 ? 2 : 1)) + '%';
}
