/**
 * How many copies of a spark are worth holding.
 *
 * The two things that judge a veteran — the roster's keep-or-cut label and the deletion
 * scan — have to answer this the same way, or they contradict each other on the same pool.
 * It lives here so there is one number, not two.
 */

/** Chance a spark activates during inheritance, by factor type and star level. */
const ACTIVATION: Record<number, readonly [number, number, number]> = {
  0: [70, 80, 90], // blue stat
  1: [1, 3, 5], // pink aptitude
  2: [1, 2, 3], // race
  3: [3, 6, 9], // white skill
  4: [3, 6, 9], // scenario
  5: [5, 10, 15] // green, a character's own unique
};

/** A 3★ pink is the yardstick: this many copies of one of those. */
const REFERENCE_ACTIVATION = 5;

/** Copies of a 5%-activation spark a player is assumed to want. */
export const DEFAULT_KEEP_COPIES = 3;

export function activationRate(type: number, level: number): number {
  const row = ACTIVATION[type];
  if (!row) return REFERENCE_ACTIVATION;
  return row[Math.min(Math.max(level, 1), 3) - 1]!;
}

/**
 * Copies worth holding of one spark. A blue activates 9 times in 10, so one copy is plenty;
 * a 5% pink wants the full keep count, and something rarer still wants more.
 */
export function copiesWorthKeeping(
  factor: { type: number; level: number },
  keepCopies = DEFAULT_KEEP_COPIES
): number {
  const rate = activationRate(factor.type, factor.level);
  return Math.max(1, Math.ceil((keepCopies * REFERENCE_ACTIVATION) / Math.max(rate, 1)));
}

/**
 * True when enough other veterans can pass this spark that losing one carrier costs nothing:
 * the copies left still meet what the spark is worth holding.
 */
export function sparkIsCovered(
  carriers: number,
  factor: { type: number; level: number },
  keepCopies = DEFAULT_KEEP_COPIES
): boolean {
  return carriers > copiesWorthKeeping(factor, keepCopies);
}
