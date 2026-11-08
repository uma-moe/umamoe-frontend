import type { ProfileVeteran } from '@/pages/profile/profile-repository';
import {
  CORE_LOOP_RANK,
  LOOP_TIER_LABEL,
  type LoopStyle,
  type LoopTier
} from '@/lib/game-data/skills/loop-skill-tiers';
import {
  NO_OVERRIDES,
  resolveSkillTier,
  type SkillTierResolution,
  type TierOverrides
} from './loop-skill-preferences';
import {
  veteranCreationTime,
  veteranFactors,
  type ResolvedVeteranFactor
} from './profile-veterans';
import { sparkIsCovered } from './spark-copies';

export type VerdictTone = 'free-cut' | 'cut' | 'loop' | 'scarce' | 'keep';

/** How much the skills a veteran carries are worth farming at all. */
export type VerdictPriority = 'core' | 'useful' | 'filler' | 'none';

export interface LoopBranch {
  cardId: number;
  /** Base factor ids (star digit stripped) that most recent runs of this character share. */
  sparkIds: number[];
  /** How many runs of this character fell inside the activity window. */
  recentRuns: number;
  /** Recent runs are gaining sparks, so the branch is still being worked on. */
  rising: boolean;
}

export interface VeteranVerdict {
  tone: VerdictTone;
  label: string;
  reason: string;
  /** Distinct 3★ sparks this veteran can pass to a child it parents. */
  threeStars: number;
  /** 3★ sparks no other veteran in the pool can pass. */
  exclusive: string[];
  priority: VerdictPriority;
  /** The best-ranked skill it carries, when any tier is known. */
  bestTier?: LoopTier;
  /** 3★ sparks nothing has rated yet, so the verdict is a guess for these. */
  unrated: string[];
  /** How many veterans in the pool share this card. */
  copies: number;
  /** This veteran's own character also appears in its lineage. */
  lineageRepeats: boolean;
}

export interface VerdictOptions {
  /** The pool's clock. Defaults to the newest veteran so old uploads still read right. */
  now?: number;
  overrides?: TierOverrides;
  /** Defaults to the styles the pool itself shows the player breeding for. */
  styles?: readonly LoopStyle[];
}

const DAY = 86_400_000;
/** Only runs this recent say anything about what is being worked on now. */
const LOOP_WINDOW_DAYS = 60;
/** Below this a character is too sparsely played to call a loop. */
const LOOP_MIN_RUNS = 4;
/** Share of recent runs that must carry a spark for it to count as the loop's core. */
const LOOP_CORE_SHARE = 0.4;
/** At or above this many carriers, one more copy of an ordinary spark adds nothing. */
const CROWDED_CARRIERS = 10;
/** Sparks needed at each end of a run to read a quality trend. */
const TREND_SAMPLE = 3;
/** A style this rare in the pool is a side project, not what the player breeds for. */
const STYLE_SHARE_FLOOR = 0.1;

const STYLE_BY_RUNNING_STYLE: Record<number, LoopStyle> = {
  1: 'front',
  2: 'pace',
  3: 'late',
  4: 'end'
};

const ALL_STYLES: readonly LoopStyle[] = ['front', 'pace', 'late', 'end'];

interface Scored {
  factor: ResolvedVeteranFactor;
  resolution: SkillTierResolution;
  carriers: number;
}

interface PoolShape {
  copies: number;
  lineageRepeats: boolean;
}

/**
 * 3★ sparks a veteran can pass to a child it parents: its own plus both direct parents'.
 * Grandparents are excluded because they do not carry into the child directly.
 */
function parentSparks(veteran: ProfileVeteran): ResolvedVeteranFactor[] {
  const seen = new Map<number, ResolvedVeteranFactor>();
  for (const factor of veteranFactors(veteran, 'family'))
    if (factor.level === 3 && !seen.has(factor.id)) seen.set(factor.id, factor);
  return [...seen.values()];
}

function byCreation(left: ProfileVeteran, right: ProfileVeteran): number {
  return (veteranCreationTime(left) ?? 0) - (veteranCreationTime(right) ?? 0);
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** The pool's own clock: a freshly uploaded profile is scored against its newest run. */
function latestCreation(veterans: readonly ProfileVeteran[]): number {
  return veterans.reduce(
    (latest, veteran) => Math.max(latest, veteranCreationTime(veteran) ?? 0),
    0
  );
}

/** Styles the player actually breeds for, read from the veterans themselves. */
export function activeStyles(veterans: readonly ProfileVeteran[]): LoopStyle[] {
  const counts = new Map<LoopStyle, number>();
  let total = 0;
  for (const veteran of veterans) {
    const style = STYLE_BY_RUNNING_STYLE[veteran.running_style ?? 0];
    if (!style) continue;
    counts.set(style, (counts.get(style) ?? 0) + 1);
    total += 1;
  }
  if (!total) return [...ALL_STYLES];
  const active = [...counts]
    .filter(([, count]) => count / total >= STYLE_SHARE_FLOOR)
    .map(([style]) => style);
  return active.length ? active : [...ALL_STYLES];
}

function speak(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

function tierText(tier: LoopTier | undefined, plusVariant = false): string {
  if (tier === undefined) return plusVariant ? ' (plus variant)' : '';
  return plusVariant ? ` (${LOOP_TIER_LABEL[tier]}, plus variant)` : ` (${LOOP_TIER_LABEL[tier]})`;
}

function priorityOf(entries: Scored[]): VerdictPriority {
  let best = Number.POSITIVE_INFINITY;
  for (const entry of entries) best = Math.min(best, entry.resolution.rank);
  if (best <= CORE_LOOP_RANK) return 'core';
  if (best <= 2.5) return 'useful';
  if (Number.isFinite(best)) return 'filler';
  return 'none';
}

/**
 * A spark is redundant once losing one carrier still leaves enough copies to be worth
 * holding. Shared with the deletion scan so both call the same veteran the same thing.
 */
function isRedundant(entry: Scored): boolean {
  return sparkIsCovered(entry.carriers, entry.factor);
}

/**
 * Finds characters the player is currently looping: a run of recent veterans of one
 * character that share a spark package the whole run is converging on.
 */
export function detectLoopBranches(
  veterans: readonly ProfileVeteran[],
  now = latestCreation(veterans)
): LoopBranch[] {
  const byCharacter = new Map<number, ProfileVeteran[]>();
  for (const veteran of veterans) {
    if (veteran.card_id == null) continue;
    const group = byCharacter.get(veteran.card_id);
    if (group) group.push(veteran);
    else byCharacter.set(veteran.card_id, [veteran]);
  }

  const cutoff = now - LOOP_WINDOW_DAYS * DAY;
  const branches: LoopBranch[] = [];

  for (const [cardId, group] of byCharacter) {
    const recent = group
      .filter((veteran) => (veteranCreationTime(veteran) ?? 0) >= cutoff)
      .sort(byCreation);
    if (recent.length < LOOP_MIN_RUNS) continue;

    const frequency = new Map<number, number>();
    for (const veteran of recent)
      for (const factor of parentSparks(veteran))
        frequency.set(factor.id, (frequency.get(factor.id) ?? 0) + 1);

    const core = Math.max(2, Math.ceil(recent.length * LOOP_CORE_SHARE));
    const sparkIds = [...frequency].filter(([, count]) => count >= core).map(([id]) => id);
    if (!sparkIds.length) continue;

    const quality = recent.map((veteran) => parentSparks(veteran).length);
    const rising =
      quality.length >= TREND_SAMPLE * 2 &&
      mean(quality.slice(-TREND_SAMPLE)) > mean(quality.slice(0, TREND_SAMPLE)) + 1;

    branches.push({ cardId, sparkIds, recentRuns: recent.length, rising });
  }

  return branches.sort((left, right) => right.recentRuns - left.recentRuns);
}

/**
 * The rising loop a veteran belongs to: it is that character, and it carries every spark the
 * loop is converging on. Carrying one spark that happens to appear in another character's
 * loop does not make it part of that loop.
 */
export function loopFor(
  veteran: ProfileVeteran,
  branches: readonly LoopBranch[],
  sparkIds?: readonly number[]
): LoopBranch | undefined {
  const own = sparkIds ?? parentSparks(veteran).map((factor) => factor.id);
  return branches.find(
    (branch) => branch.cardId === veteran.card_id && branch.sparkIds.every((id) => own.includes(id))
  );
}

function describe(
  entries: Scored[],
  exclusive: Scored[],
  loop: LoopBranch | undefined,
  shape: PoolShape
): VeteranVerdict {
  const best = entries[0];
  const base = {
    threeStars: entries.length,
    exclusive: exclusive.map((entry) => entry.factor.name),
    priority: priorityOf(entries),
    bestTier: best?.resolution.tier,
    unrated: entries
      .filter((entry) => entry.resolution.source === 'unrated')
      .map((entry) => entry.factor.name),
    copies: shape.copies,
    lineageRepeats: shape.lineageRepeats
  };

  if (!entries.length)
    return {
      ...base,
      tone: 'free-cut',
      label: 'Free cut',
      reason: 'No 3★ spark in its own or its parents’ sets.'
    };

  if (exclusive.length) {
    const named = exclusive.map(
      (entry) =>
        `${entry.factor.name}${tierText(entry.resolution.tier, entry.resolution.plusVariant)}`
    );
    return {
      ...base,
      tone: 'scarce',
      label: 'Only copy',
      reason:
        entries.length === exclusive.length
          ? `Only veteran passing ${speak(named)}.`
          : `Only veteran passing ${speak(named)}. ${entries.length - exclusive.length} other 3★ spark${entries.length - exclusive.length === 1 ? '' : 's'}.`
    };
  }

  if (loop) {
    const coreSkills = loop.sparkIds
      .map((id) => entries.find((entry) => entry.factor.id === id)?.factor.name)
      .filter((name): name is string => Boolean(name));
    return {
      ...base,
      tone: 'loop',
      label: 'Loop hold',
      reason: `Active loop core: ${speak(coreSkills)}. ${loop.recentRuns} recent runs.`
    };
  }

  if (entries.every(isRedundant))
    return {
      ...base,
      tone: 'cut',
      label: 'Cut',
      reason: [
        `Nothing rare. Best ${best!.factor.name}${tierText(best!.resolution.tier, best!.resolution.plusVariant)}, on ${best!.carriers} other veterans.`,
        shape.copies > CROWDED_CARRIERS ? `${shape.copies} copies of this character.` : '',
        shape.lineageRepeats ? 'Repeats its own character in the lineage.' : ''
      ]
        .filter(Boolean)
        .join(' ')
    };

  const tightest = entries.find((entry) => !isRedundant(entry))!;
  const tier = tightest.resolution.tier;
  const suffix = tightest.resolution.plusVariant ? ', plus variant' : '';
  return {
    ...base,
    tone: 'keep',
    label: 'Keep',
    reason: tier
      ? `${tightest.factor.name} (${LOOP_TIER_LABEL[tier]}${suffix}), on ${tightest.carriers} other veterans.`
      : `${tightest.factor.name}, on ${tightest.carriers} other veterans.`
  };
}

/**
 * Labels every veteran in the pool by what it can pass to a child it parents, weighted by
 * how worth farming those 3★ skills are. 1★ and 2★ sparks decide nothing.
 */
export function rosterVerdicts(
  veterans: readonly ProfileVeteran[],
  { now = latestCreation(veterans), overrides = NO_OVERRIDES, styles }: VerdictOptions = {}
): Map<ProfileVeteran, VeteranVerdict> {
  const active = styles ?? activeStyles(veterans);
  const carriers = new Map<number, number>();
  const copies = new Map<number, number>();
  const scored = new Map<ProfileVeteran, Scored[]>();
  const shapes = new Map<ProfileVeteran, PoolShape>();

  for (const veteran of veterans) {
    const entries: Scored[] = [];
    for (const factor of parentSparks(veteran))
      entries.push({
        factor,
        resolution: resolveSkillTier(factor.name, overrides, active),
        carriers: 0
      });
    scored.set(veteran, entries);
    for (const entry of entries)
      carriers.set(entry.factor.id, (carriers.get(entry.factor.id) ?? 0) + 1);
    if (veteran.card_id != null)
      copies.set(veteran.card_id, (copies.get(veteran.card_id) ?? 0) + 1);
  }

  for (const veteran of veterans) {
    const own = veteran.card_id;
    shapes.set(veteran, {
      copies: (own != null && copies.get(own)) || 1,
      lineageRepeats:
        own != null && (veteran.succession_chara_array ?? []).some((node) => node.card_id === own)
    });
  }

  for (const entries of scored.values()) {
    for (const entry of entries) entry.carriers = carriers.get(entry.factor.id) ?? 0;
    // Rarest first, and within equal rarity the skill worth farming most.
    entries.sort(
      (left, right) =>
        left.carriers - right.carriers || left.resolution.rank - right.resolution.rank
    );
  }

  const loops = detectLoopBranches(veterans, now).filter((branch) => branch.rising);
  const verdicts = new Map<ProfileVeteran, VeteranVerdict>();

  for (const veteran of veterans) {
    const entries = scored.get(veteran)!;
    const exclusive = entries.filter((entry) => entry.carriers === 1);
    const loop = loopFor(
      veteran,
      loops,
      entries.map((entry) => entry.factor.id)
    );
    verdicts.set(veteran, describe(entries, exclusive, loop, shapes.get(veteran)!));
  }

  return verdicts;
}
