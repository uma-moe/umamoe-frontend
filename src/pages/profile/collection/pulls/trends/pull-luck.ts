import type { PullComparison } from '../../luck';
import type { Banner } from '../pull-data';
import {
  knownRarity,
  minimumCommunityTrainers,
  type Pull,
  type Samples,
  type PoolType
} from '../pull-history';
import { STANDARD_PREDICTED_GACHA_RATES as standard } from '@/lib/carat-planner/gacha/planner-gacha-rates';

interface Counts {
  attempts: number;
  hits: number;
  secondHits?: number;
}

function rates({ attempts, hits, secondHits }: Counts) {
  if (!attempts) return null;
  const high = hits / attempts;
  if (secondHits === undefined) return { high, middle: null, low: null, average: null };

  const middle = secondHits / attempts;
  const low = (attempts - hits - secondHits) / attempts;
  return { high, middle, low, average: 1 + middle + 2 * high };
}

export const baseOdds = {
  high: standard.topRarityRate,
  middle: standard.srRarityRate,
  low: standard.rRarityRate,
  average: 1 + standard.srRarityRate + 2 * standard.topRarityRate
};

export function isStandardScout(banner: Banner | undefined, pool: string) {
  return banner?.standard === true && banner.pool === pool;
}

export function luckSelection(pulls: Pull[], banners: ReadonlyMap<number, Banner>) {
  // Select before slicing so a guaranteed pull never displaces a standard draw in Last 50.
  const eligible = pulls.filter((row) => {
    if (row.banner === null || !knownRarity(row)) return false;

    return isStandardScout(banners.get(row.banner), row.type);
  });

  if (!eligible.length) {
    return { standard: false, draws: pulls.filter(knownRarity), excluded: 0 };
  }

  return { standard: true, draws: eligible, excluded: pulls.length - eligible.length };
}

interface CommunitySelection {
  samples: Samples;
  population?: PullComparison['population'];
  pool?: PoolType;
  banner?: number;
}

export function communityRates({ samples, population, pool, banner }: CommunitySelection) {
  const general = population !== undefined && banner === undefined;
  const groups: Counts[] = [];
  if (general) {
    const total = population.find((row) => row.metric === (pool ?? 'all'));
    if (total) return { attempts: total.attempts, general, odds: total.odds ?? rates(total) };

    // Older snapshots can contain only the individual pool counts.
    for (const row of population) {
      if (row.metric !== 'all' && (!pool || row.metric === pool)) groups.push(row);
    }
  } else {
    for (const { community } of samples) {
      if (!community || community.trainers < minimumCommunityTrainers) continue;
      if (pool && community.metric !== pool) continue;
      if (banner !== undefined && community.group !== banner) continue;

      if (banner !== undefined && community.odds) {
        return { attempts: community.attempts, general, odds: community.odds };
      }

      groups.push(community);
    }
  }

  let attempts = 0;
  let hits = 0;
  let secondHits: number | undefined = 0;
  for (const row of groups) {
    attempts += row.attempts;
    hits += row.hits;
    if (row.secondHits === undefined) secondHits = undefined;
    else if (secondHits !== undefined) secondHits += row.secondHits;
  }
  return { attempts, general, odds: rates({ attempts, hits, secondHits }) };
}

export function pullResults(pulls: Pull[], recent: boolean) {
  const window = recent ? pulls.slice(0, 50) : pulls;
  let hits = 0;
  let secondHits = 0;
  let count = 0;
  for (const row of window) {
    if (row.rarity === 3) hits++;
    else if (row.rarity === 2) secondHits++;
    else if (row.rarity !== 1) continue;
    count++;
  }

  return {
    count,
    excluded: window.length - count,
    odds: rates({ attempts: count, hits, secondHits }),
    steps: hits * 2 + secondHits
  };
}

export function pullTrend(pulls: Pull[], recent: boolean) {
  const points = [];
  let sum = 0;
  let count = 0;
  for (let i = pulls.length - 1; i >= 0; i--) {
    const row = pulls[i];
    if (!row) continue;
    if (row.rarity === 1 || row.rarity === 2 || row.rarity === 3) {
      sum += row.rarity;
      count++;
    }
    const expired = recent ? pulls[i + 50]?.rarity : null;
    if (expired === 1 || expired === 2 || expired === 3) {
      sum -= expired;
      count--;
    }
    const pull = pulls.length - i;
    if (recent && pull < 50) continue;
    points.push({ pull, date: row.date, count, average: count ? sum / count : null });
  }
  return points;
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

// The coefficient of x^k in (p1 + p2*x + p3*x²)^n is the chance of k rarity steps above 1.
function rarityDistribution(count: number) {
  let mass: Mass = { offset: 0, values: [1] };
  let block: Mass = { offset: 0, values: [baseOdds.low, baseOdds.middle, baseOdds.high] };
  while (count > 0) {
    if (count % 2 === 1) mass = combine(mass, block);
    count = Math.floor(count / 2);
    if (count > 0) block = combine(block, block);
  }
  return mass;
}

export function pullDistribution({ count, steps }: ReturnType<typeof pullResults>) {
  if (!count) return null;
  const mass = rarityDistribution(count);
  const mean = baseOdds.average - 1;
  const variance = baseOdds.middle + 4 * baseOdds.high - mean * mean;
  const width = 3.5 * Math.sqrt(count * variance);
  const first = Math.max(0, Math.floor(count * mean - width));
  const last = Math.min(2 * count, Math.ceil(count * mean + width));
  const points = [];
  let below = 0;
  for (const [index, probability] of mass.values.entries()) {
    const step = mass.offset + index;
    if (step >= first && step <= last) points.push({ average: 1 + step / count, probability });
    if (step < steps) below += probability;
  }
  const exact = mass.values[steps - mass.offset] ?? 0;
  // Split ties so a common result isn't treated as beating every matching history.
  const percentile = Math.min(1, below + exact / 2);
  return { points, percentile, average: 1 + steps / count, count };
}

export type Distribution = NonNullable<ReturnType<typeof pullDistribution>>;

export function rateLabel(value: number | null | undefined) {
  if (value == null) return '-';
  if (value > 0 && value < 0.00005) return '<0.01%';
  if (value > 0.99995 && value < 1) return '>99.99%';
  return Number((value * 100).toFixed(2)) + '%';
}

export function percentileLabel(value: number) {
  const rank = Math.round(value * 100);
  if (!rank) return 'Below 1st percentile';
  if (rank === 100) return 'Above 99th percentile';
  const suffix = new Intl.PluralRules('en', { type: 'ordinal' }).select(rank);
  const endings: Record<string, string> = { one: 'st', two: 'nd', few: 'rd' };
  return rank + (endings[suffix] ?? 'th') + ' percentile';
}
