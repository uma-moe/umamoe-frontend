import { observedRolls } from '../rolls';
import { itemLabel, type RewardResult } from './receipts';

export function rewardItems(rows: RewardResult[]) {
  const ids = new Set<number>();
  const known = new Set<number>();
  const hits = new Map<number, number>();
  for (const row of rows) {
    for (const id of row.items.keys()) {
      ids.add(id);
      hits.set(id, (hits.get(id) ?? 0) + 1);
    }
    if (row.source === 'races') {
      for (const id of row.chances.keys()) {
        ids.add(id);
        known.add(id);
      }
    }
  }

  function priority(id: number) {
    if (known.has(id)) return 0;
    return hits.get(id) === rows.length ? 2 : 1;
  }

  return [...ids].sort(
    (a, b) => priority(a) - priority(b) || itemLabel(a).localeCompare(itemLabel(b))
  );
}

export function dropLuck(rows: RewardResult[], id: number, earlier: RewardResult[] = []) {
  let total = 0;
  let hits = 0;
  let measuredHits = 0;
  const chances: number[] = [];
  for (const row of rows) {
    const quantity = row.items.get(id) ?? 0;
    total += quantity;
    if (quantity > 0) hits++;
    if (row.source !== 'races') continue;
    const chance = row.chances.get(id);
    if (chance == null) continue;
    chances.push(chance);
    if (quantity > 0) measuredHits++;
  }

  const actual = { total, hits };
  if (chances.length) {
    const estimate = observedRolls(chances, measuredHits);
    return {
      ...actual,
      kind: 'game' as const,
      measuredHits,
      attempts: chances.length,
      ...estimate
    };
  }

  const size = rows.length;
  if (!size || rows[0]?.source === 'races' || earlier.length < size + 9)
    return { ...actual, kind: 'unrated' as const };

  // Each earlier window is the same size and excludes the selected results.
  let running = 0;
  const totals: number[] = [];
  for (const [i, row] of earlier.entries()) {
    running += row.items.get(id) ?? 0;
    if (i >= size) running -= earlier[i - size]?.items.get(id) ?? 0;
    if (i >= size - 1) totals.push(running);
  }

  const average = totals.reduce((a, b) => a + b, 0) / totals.length;
  const rank = totals.reduce((sum, n) => sum + Number(n < total) + 0.5 * Number(n === total), 0);
  const constant = totals.every((n) => n === total);
  const percentile = constant ? null : rank / totals.length;
  return { ...actual, kind: 'history' as const, percentile, average, windows: totals.length };
}
