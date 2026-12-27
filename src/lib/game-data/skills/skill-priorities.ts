const core = 'Core';
const good = 'Good';
const skip = 'Skip';

// Setup lists, shared plans and live presets use different keys for the same tiers.
export const skillTier = {
  core,
  bonus: good,
  block: skip,
  needed: core,
  nice: good,
  avoid: skip,
  flex: good,
  ban: skip
} as const;

export const targetTierLabel = `${core} + ${good}`;

interface SkillPriorityCounts {
  core: number;
  good: number;
  skip?: number;
}

export function skillPrioritySummary({
  core: coreCount,
  good: goodCount,
  skip: skipCount
}: SkillPriorityCounts) {
  const targets = `${coreCount} ${core} / ${goodCount} ${good}`;
  return skipCount === undefined ? targets : `${targets} / ${skipCount} ${skip}`;
}
