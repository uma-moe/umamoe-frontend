import type { readScouts } from '../records/records-data';
export type Pull = ReturnType<typeof readScouts>['pulls'][number];

// Newest first. A gap requires both ends on the same banner and in the same pool.
export function pullHistory(rows: Pull[]) {
  const pools = new Map<
    string,
    {
      pull: Pull;
      count: number;
      last: { position: number; uid: string } | null;
      since: number | null;
      rares: number;
      gaps: number[];
    }
  >();
  const distances = new Map<string, number>();
  for (const pull of rows) {
    if (pull.banner === null) continue;
    const key = pull.type + '/' + pull.banner;
    const pool = pools.get(key) ?? { pull, count: 0, last: null, since: null, rares: 0, gaps: [] };
    if (pull.rarity === 3) {
      if (pool.since === null) pool.since = pool.count;
      if (pool.last !== null) {
        const gap = pool.count - pool.last.position;
        pool.gaps.push(gap);
        distances.set(pool.last.uid, gap);
      }
      pool.last = { position: pool.count, uid: pull.uid };
      pool.rares++;
    }
    pool.count++;
    pools.set(key, pool);
  }
  return { distances, pools: [...pools.values()] };
}

export function scoutCounters(rows: Pull[], trail: ReturnType<typeof pullHistory>) {
  return ['character', 'support'].flatMap((type) => {
    const pulls = rows.filter((p) => p.type === type);
    if (!pulls.length) return [];
    const rares = pulls.filter((p) => p.rarity === 3);
    const since = pulls.findIndex((p) => p.rarity === 3);
    const gaps = trail.pools.filter((p) => p.pull.type === type).flatMap((p) => p.gaps);
    const rates = [3, 2, 1].map((rarity) => ({
      rarity,
      total: pulls.filter((p) => p.rarity === rarity).length
    }));
    const known = rates.reduce((count, r) => count + r.total, 0);
    return [
      {
        type,
        count: pulls.length,
        rates,
        known,
        since: known === pulls.length ? (since < 0 ? '≥' + pulls.length : String(since)) : null,
        average: gaps.length ? gaps.reduce((total, n) => total + n, 0) / gaps.length : null,
        featured: pulls.filter((p) => p.pickup).length,
        free: pulls.filter((p) => p.free).length,
        recent: rares.slice(0, 6)
      }
    ];
  });
}
