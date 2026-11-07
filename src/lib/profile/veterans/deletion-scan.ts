import type { ProfileVeteran } from '@/pages/profile/profile-repository';
import { NO_OVERRIDES, resolveSkillTier, type TierOverrides } from './loop-skill-preferences';
import { activeStyles, detectLoopBranches } from './roster-verdict';
import { veteranFactors } from './profile-veterans';

export type ScanTier = 'free' | 'safe' | 'risky' | 'protected';

export interface ScanOptions {
  /** Copies to keep of a spark that passes 5% of the time. Rarer ones need more. */
  keepCarriers: number;
  /** Only sparks at this star level or above count as worth keeping. */
  minLevel: 2 | 3;
  /** Never suggest a veteran that is the only carrier of something. */
  protectSoleCarriers: boolean;
  /** Never suggest a veteran carrying the core of a loop still being worked on. */
  protectLoops: boolean;
  /** Spark ids the player is deliberately farming; these keep extra copies. */
  prioritySparks?: readonly number[];
  /** Use the player's skill ratings when judging how valuable a spark is. */
  useRatings: boolean;
  overrides?: TierOverrides;
}

export const DEFAULT_SCAN_OPTIONS: ScanOptions = {
  keepCarriers: 3,
  minLevel: 3,
  protectSoleCarriers: true,
  protectLoops: true,
  prioritySparks: [],
  useRatings: true,
  overrides: NO_OVERRIDES
};

/**
 * Chance a spark activates during inheritance, by factor type and star level.
 * Blue passes almost always; whites and pinks are rare enough that copies matter.
 */
const ACTIVATION: Record<number, readonly [number, number, number]> = {
  0: [70, 80, 90], // blue stat
  1: [1, 3, 5], // pink aptitude
  2: [1, 2, 3], // race
  3: [3, 6, 9], // white skill
  4: [3, 6, 9], // scenario
  5: [5, 10, 15] // green, a character's own unique
};

/** A 3★ pink is the yardstick: `keepCarriers` copies of one of those. */
const REFERENCE_ACTIVATION = 5;

function activationRate(type: number, level: number): number {
  const row = ACTIVATION[type];
  if (!row) return REFERENCE_ACTIVATION;
  return row[Math.min(Math.max(level, 1), 3) - 1]!;
}

/**
 * How many copies of this spark are worth holding. A 90% blue needs one; a 5% pink
 * needs `keepCarriers`; something rarer still needs more.
 */
function keepTargetFor(keepCarriers: number, rate: number): number {
  return Math.max(1, Math.ceil((keepCarriers * REFERENCE_ACTIVATION) / Math.max(rate, 1)));
}

export interface ScanPass {
  name: string;
  level: number;
  /** Losing this veteran would drop the spark under its keep target. */
  atRisk: boolean;
}

export interface ScanEntry {
  veteran: ProfileVeteran;
  tier: ScanTier;
  /** Rank in the suggested deletion order, 1-based. Null for protected. */
  order: number | null;
  /** Sparks that drop to or below the keep threshold if this veteran goes. */
  atRisk: string[];
  /** Distinct sparks this veteran can pass to a child it parents. */
  sparks: number;
  /** Those sparks, so a verdict can be checked rather than taken on faith. */
  passes: ScanPass[];
  /** How many veterans share this card. */
  copies: number;
  reason: string;
}

export interface ScanReport {
  entries: ScanEntry[];
  counts: Record<ScanTier, number>;
  /** Highest safe order number, i.e. how many can go before a spark gets thin. */
  safeCount: number;
}

/** Sparks a veteran passes to a child it parents: its own plus both parents'. */
function familySparks(veteran: ProfileVeteran, minLevel: number) {
  const seen = new Map<number, { name: string; level: number; type: number }>();
  for (const factor of veteranFactors(veteran, 'family')) {
    if (factor.level < minLevel) continue;
    const current = seen.get(factor.id);
    if (!current || factor.level > current.level)
      seen.set(factor.id, { name: factor.name, level: factor.level, type: factor.type });
  }
  return seen;
}

/**
 * Ranks every veteran as a deletion candidate, safest first.
 *
 * The order is not a per-veteran score: each removal is applied before the next is
 * judged, so the list reads "delete these top-down". A veteran at the top can go
 * without thinning anything; one further down starts costing carriers.
 */
export function scanForDeletion(
  veterans: readonly ProfileVeteran[],
  options: Partial<ScanOptions> = {}
): ScanReport {
  const { keepCarriers, minLevel, protectSoleCarriers, protectLoops, prioritySparks, useRatings } =
    {
      ...DEFAULT_SCAN_OPTIONS,
      ...options
    };
  const overrides = options.overrides ?? NO_OVERRIDES;
  const styles = activeStyles(veterans);
  const priority = new Set(prioritySparks ?? []);

  const counts = new Map<number, number>();
  const sparks = new Map<
    ProfileVeteran,
    Map<number, { name: string; level: number; type: number }>
  >();
  const copies = new Map<number, number>();

  for (const veteran of veterans) {
    const own = familySparks(veteran, minLevel);
    sparks.set(veteran, own);
    for (const id of own.keys()) counts.set(id, (counts.get(id) ?? 0) + 1);
    if (veteran.card_id != null)
      copies.set(veteran.card_id, (copies.get(veteran.card_id) ?? 0) + 1);
  }

  /**
   * Copies worth holding of one spark. Activation decides the count: a blue that
   * passes 90% of the time needs one, a 5% pink needs `keepCarriers`. A spark the
   * player nominated as a farm target keeps `keepCarriers` extra on top.
   */
  const targetFor = (spark: { type: number; level: number }, id: number): number => {
    const base = keepTargetFor(keepCarriers, activationRate(spark.type, spark.level));
    return priority.has(id) ? base + keepCarriers : base;
  };

  const loopCore = new Set<number>();
  if (protectLoops) {
    const branches = detectLoopBranches(veterans).filter((branch) => branch.rising);
    for (const branch of branches) for (const id of branch.sparkIds) loopCore.add(id);
  }

  /** Sparks whose value decides how bad losing this veteran would be. */
  const valueOf = (name: string): number => {
    if (!useRatings) return 0;
    const rank = resolveSkillTier(name, overrides, styles).rank;
    return Number.isFinite(rank) ? rank : 0;
  };

  const live = new Map(counts);

  const protectedBecause = (veteran: ProfileVeteran, own: Map<number, { name: string }>) => {
    if (protectSoleCarriers) {
      const sole = [...own.keys()].filter((id) => (live.get(id) ?? 0) <= 1);
      if (sole.length) return 'Only copy of something';
    }
    if (protectLoops && [...own.keys()].some((id) => loopCore.has(id)))
      return 'Carries an active loop';
    return null;
  };

  const pool = new Set(veterans);
  const entries: ScanEntry[] = [];
  let order = 0;

  while (pool.size) {
    let best: ProfileVeteran | undefined;
    let bestCost = Infinity;
    let bestSparks = Infinity;
    // Higher rank means a less valuable skill, so a higher rank is a better candidate.
    let bestRank = -Infinity;
    let bestCopies = -Infinity;

    for (const veteran of pool) {
      const own = sparks.get(veteran)!;
      if (protectedBecause(veteran, own)) continue;

      const cost = [...own.entries()].filter(
        ([id, spark]) => (live.get(id) ?? 0) <= targetFor(spark, id)
      ).length;
      const rank = own.size ? Math.min(...[...own.values()].map((s) => valueOf(s.name))) : 0;
      const shared = (veteran.card_id != null && copies.get(veteran.card_id)) || 1;

      const better =
        cost < bestCost ||
        (cost === bestCost &&
          (own.size < bestSparks ||
            (own.size === bestSparks &&
              (rank > bestRank || (rank === bestRank && shared > bestCopies)))));

      if (better) {
        best = veteran;
        bestCost = cost;
        bestSparks = own.size;
        bestRank = rank;
        bestCopies = shared;
      }
    }

    if (!best) break;

    const own = sparks.get(best)!;
    const passes: ScanPass[] = [...own.entries()]
      .map(([id, spark]) => ({
        name: spark.name,
        level: spark.level,
        atRisk: (live.get(id) ?? 0) <= targetFor(spark, id)
      }))
      .sort((left, right) => right.level - left.level || left.name.localeCompare(right.name));
    const atRisk = passes.filter((spark) => spark.atRisk).map((spark) => spark.name);
    const tier: ScanTier = own.size === 0 ? 'free' : bestCost === 0 ? 'safe' : 'risky';

    entries.push({
      veteran: best,
      tier,
      order: ++order,
      atRisk,
      sparks: own.size,
      passes,
      copies: (best.card_id != null && copies.get(best.card_id)) || 1,
      reason:
        own.size === 0
          ? `No ${minLevel}★ spark to pass on.`
          : bestCost === 0
            ? 'Every spark it passes has copies to spare.'
            : `Would leave too few copies of ${atRisk.slice(0, 2).join(', ')}${atRisk.length > 2 ? ` +${atRisk.length - 2}` : ''}.`
    });

    for (const id of own.keys()) live.set(id, (live.get(id) ?? 1) - 1);
    pool.delete(best);
  }

  // Whatever the sweep would not touch is either protected or a tie it kept.
  for (const veteran of pool) {
    const own = sparks.get(veteran)!;
    entries.push({
      veteran,
      tier: 'protected',
      order: null,
      atRisk: [],
      sparks: own.size,
      passes: [...own.entries()]
        .map(([, spark]) => ({ name: spark.name, level: spark.level, atRisk: false }))
        .sort((left, right) => right.level - left.level || left.name.localeCompare(right.name)),
      copies: (veteran.card_id != null && copies.get(veteran.card_id)) || 1,
      reason: protectedBecause(veteran, own) ?? 'Kept by the scan'
    });
  }

  const countsByTier: Record<ScanTier, number> = { free: 0, safe: 0, risky: 0, protected: 0 };
  for (const entry of entries) countsByTier[entry.tier] += 1;

  return {
    entries,
    counts: countsByTier,
    safeCount: countsByTier.free + countsByTier.safe
  };
}

export interface PoolSpark {
  id: number;
  name: string;
  type: number;
  /** Highest star level present in the pool. */
  best: number;
  carriers: number;
}

/** Distinct sparks the pool can pass, so the scan can be pointed at the ones you want. */
export function poolSparks(veterans: readonly ProfileVeteran[], minLevel: 2 | 3 = 3): PoolSpark[] {
  const found = new Map<number, PoolSpark>();

  for (const veteran of veterans) {
    for (const [id, spark] of familySparks(veteran, minLevel)) {
      const entry = found.get(id);
      if (entry) {
        entry.best = Math.max(entry.best, spark.level);
        entry.carriers += 1;
      } else {
        found.set(id, { id, name: spark.name, type: spark.type, best: spark.level, carriers: 1 });
      }
    }
  }

  return [...found.values()].sort(
    (left, right) => left.carriers - right.carriers || left.name.localeCompare(right.name)
  );
}
