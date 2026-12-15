import { STANDARD_PREDICTED_GACHA_RATES } from '@/lib/carat-planner/gacha/planner-gacha-rates';
import type { Banner } from './pull-data';
import type { readScouts } from '../../records/records-data';
import { compareLuck, type readLuck } from '../luck';

export type Pull = ReturnType<typeof readScouts>['pulls'][number];
export type Samples = ReturnType<typeof readLuck>;
export type PoolType = 'support' | 'character';

interface BannerResults {
  pull: Pull;
  count: number;
  last: { position: number; uid: string } | null;
  since: number | null;
  rares: number;
  featured: number;
  known: number;
  gaps: number[];
}

function knownRarity(pull: Pull) {
  return pull.rarity === 1 || pull.rarity === 2 || pull.rarity === 3;
}

export function averageGap(gaps: number[]) {
  return gaps.length ? gaps.reduce((total, n) => total + n, 0) / gaps.length : null;
}

// Newest first. A gap requires both ends on the same banner and in the same pool.
export function pullHistory(rows: Pull[]) {
  const pools = new Map<string, BannerResults>();
  const distances = new Map<string, number>();
  const firstHits = new Map<string, number>();
  for (const pull of rows) {
    if (pull.banner === null) continue;
    const key = pull.type + '/' + pull.banner;
    let pool = pools.get(key);
    if (!pool) {
      pool = { pull, count: 0, last: null, since: null, rares: 0, featured: 0, known: 0, gaps: [] };
      pools.set(key, pool);
    }

    if (pull.rarity === 3) {
      if (!pool.rares && pool.known === pool.count) pool.since = pool.count;
      if (pool.last !== null) {
        const gap = pool.count - pool.last.position;
        pool.gaps.push(gap);
        distances.set(pool.last.uid, gap);
      }

      pool.last = { position: pool.count, uid: pull.uid };
      pool.rares++;
    }

    if (knownRarity(pull)) pool.known++;
    else pool.last = null;
    if (pull.pickup) pool.featured++;
    pool.count++;
  }

  for (const pool of pools.values()) {
    if (pool.last) firstHits.set(pool.last.uid, pool.count - pool.last.position);
  }

  return { distances, firstHits, pools: [...pools.values()] };
}

export function reliableSamples(
  samples: Samples,
  corrected: ReadonlySet<string>,
  banners: ReadonlyMap<number, Banner>
) {
  return samples.filter((row) => {
    if (corrected.has(row.metric + '/' + row.group)) return false;
    const allRare = row.community && row.community.attempts === row.community.hits;
    return !(allRare && banners.get(row.group)?.standard);
  });
}

function poolComparison(
  type: PoolType,
  trail: History,
  samples: Samples,
  banners?: ReadonlyMap<number, Banner>
) {
  const personal = samples.filter((row) => row.metric === type);
  const community = compareLuck(personal);
  if (community.compared || !banners) return { ...community, standard: false };

  let attempts = 0;
  let hits = 0;
  for (const pool of trail.pools) {
    const { pull } = pool;
    if (pull.type !== type || pull.banner === null || !banners.get(pull.banner)?.standard) continue;
    attempts += pool.known;
    hits += pool.rares;
  }

  if (!attempts) return { ...community, standard: false };

  return {
    standard: true,
    attempts,
    hits,
    compared: attempts,
    comparedHits: hits,
    expected: attempts * STANDARD_PREDICTED_GACHA_RATES.topRarityRate
  };
}

const types: PoolType[] = ['character', 'support'];

export function scoutCounters(
  rows: Pull[],
  trail: ReturnType<typeof pullHistory>,
  samples: Samples = [],
  banners?: ReadonlyMap<number, Banner>
) {
  return types.flatMap((type) => {
    const pulls = rows.filter((p) => p.type === type);
    const luck = poolComparison(type, trail, samples, banners);
    if (!pulls.length && !luck.attempts) return [];

    const rares = pulls.filter((p) => p.rarity === 3);
    const first = pulls.findIndex((p) => p.rarity === 3 || !knownRarity(p));
    const gaps = trail.pools.filter((p) => p.pull.type === type).flatMap((p) => p.gaps);
    const rates = [3, 2, 1].map((rarity) => ({
      rarity,
      total: pulls.filter((p) => p.rarity === rarity).length
    }));
    const known = rates.reduce((count, r) => count + r.total, 0);
    let since: string | null = null;
    if (first < 0 && pulls.length) since = '≥' + pulls.length;
    else if (pulls[first]?.rarity === 3) since = String(first);

    return [
      {
        type,
        count: pulls.length,
        rates,
        known,
        since,
        average: averageGap(gaps),
        bestGap: gaps.length ? gaps.reduce((best, value) => Math.min(best, value)) : null,
        featured: pulls.filter((p) => p.pickup).length,
        free: pulls.filter((p) => p.free).length,
        recent: rares.slice(0, 8),
        luck
      }
    ];
  });
}

export type Counter = ReturnType<typeof scoutCounters>[number];
export type History = ReturnType<typeof pullHistory>;

export function rarityLabel(type: string, rarity: number | null) {
  if (rarity == null || rarity < 1 || rarity > 3) return '-';
  if (type === 'support') return ['-', 'R', 'SR', 'SSR'][rarity] ?? '-';

  return rarity + '★';
}
