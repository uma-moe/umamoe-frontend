import {
  isTierOverride,
  loopSkillKey,
  loopSkillTier,
  loopTierRank,
  type LoopStyle,
  type LoopTier,
  type TierOverride
} from '@/lib/game-data/skills/loop-skill-tiers';

/** Where a skill's tier came from. */
export type TierSource = 'seed' | 'player' | 'unrated' | 'ignored';

export interface SkillTierResolution {
  source: TierSource;
  tier?: LoopTier;
  /** Infinity when the skill is unrated or ignored, so it never wins a comparison. */
  rank: number;
  /**
   * A `+` variant. It still passes the skill by inspiration, but it does not improve
   * generation of the plain variant, so it is worth about half while looping.
   */
  plusVariant: boolean;
}

/** A `+` variant farms roughly like a skill two tiers worse. */
const PLUS_VARIANT_PENALTY = 2;

const PLUS_SUFFIX = /\s*\+\s*$/;

/** `Racing Spirit: Stamina +` scores as `Racing Spirit: Stamina`, one step down. */
export function skillBaseName(name: string): { base: string; plusVariant: boolean } {
  return PLUS_SUFFIX.test(name)
    ? { base: name.replace(PLUS_SUFFIX, ''), plusVariant: true }
    : { base: name, plusVariant: false };
}

/**
 * Player overrides, keyed by {@link loopSkillKey} so a rename that only changes case
 * or punctuation keeps matching. Only overrides live here — the shipped tier list
 * stays in code and keeps improving underneath them.
 */
export type TierOverrides = Readonly<Record<string, TierOverride>>;

export const NO_OVERRIDES: TierOverrides = {};

/** Sets one skill's tier, returning a new record. */
export function withTierOverride(
  overrides: TierOverrides,
  name: string,
  override: TierOverride
): TierOverrides {
  return { ...overrides, [loopSkillKey(name)]: override };
}

/** Hands a skill back to the shipped tier list. */
export function withoutTierOverride(overrides: TierOverrides, name: string): TierOverrides {
  const key = loopSkillKey(name);
  if (!(key in overrides)) return overrides;
  const { [key]: _removed, ...rest } = overrides;
  return rest;
}

export function tierOverrideFor(overrides: TierOverrides, name: string): TierOverride | undefined {
  return overrides[loopSkillKey(name)];
}

/**
 * The tier a skill is scored with: a player override beats the shipped list, and a
 * skill neither side knows is `unrated` rather than silently worthless.
 */
export function resolveSkillTier(
  name: string,
  overrides: TierOverrides,
  styles: readonly LoopStyle[]
): SkillTierResolution {
  const { base, plusVariant } = skillBaseName(name);
  const penalty = plusVariant ? PLUS_VARIANT_PENALTY : 0;
  const override = tierOverrideFor(overrides, name) ?? tierOverrideFor(overrides, base);

  if (override === 'ignore')
    return { source: 'ignored', rank: Number.POSITIVE_INFINITY, plusVariant };
  if (override !== undefined)
    return {
      source: 'player',
      tier: override,
      rank: loopTierRank(override) + penalty,
      plusVariant
    };

  const seed = loopSkillTier(base, styles);
  return seed === undefined
    ? { source: 'unrated', rank: Number.POSITIVE_INFINITY, plusVariant }
    : { source: 'seed', tier: seed, rank: loopTierRank(seed) + penalty, plusVariant };
}

/**
 * Reads overrides from the server. Anything unreadable is dropped rather than thrown,
 * so a stale or hand-edited row never takes the whole roster down.
 */
export function parseTierOverrides(raw: unknown): TierOverrides {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return NO_OVERRIDES;
  const overrides: Record<string, TierOverride> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!key.trim() || !isTierOverride(value)) continue;
    overrides[loopSkillKey(key)] = value;
  }
  return overrides;
}

export function encodeTierOverrides(overrides: TierOverrides): Record<string, TierOverride> {
  return { ...overrides };
}

export function tierOverrideCount(overrides: TierOverrides): number {
  return Object.keys(overrides).length;
}
