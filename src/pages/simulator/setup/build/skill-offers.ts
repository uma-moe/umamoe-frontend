import { isEvoSkill, type SkillData } from '@/lib/game-data/skills/skills';
import {
  characterEvolutions,
  isUnbuyableSkill,
  prerequisiteSkills,
  supersededByOwned,
  upgradedSkill,
  whiteHintSiblings
} from '@/lib/game-data/skills/skill-groups';
import type { OptimizePurchaseInput } from '../../requests/optimize-request';

/**
 * Skills on offer at the end of a career, priced the way the game prices them: the base cost less the hint discount,
 * with gold and ◎ skills tied to the skill they upgrade. These become the optimizer's purchases.
 */

/** A skill she can buy, with the hint level she has for it (0 for none). */
export interface SkillOffer {
  skillId: number;
  hint: number;
  /** A non-negotiable: every build the search considers buys it. */
  locked?: boolean;
  /** The base offer owns overrides so removing it resets the choices for its branches. */
  evolutionChoices?: Record<number, 'locked' | 'removed'>;
}

/** The game's tier of a skill, for its tint: an evolved skill, a unique, a gold skill, or a white one. */
export function skillTier(skill: SkillData): 'evolved' | 'unique' | 'gold' | 'white' {
  if (isEvoSkill(skill)) return 'evolved';
  // The catalog gives inherited uniques a white rarity.
  if (skill.rarity >= 3 || isInheritedUnique(skill)) return 'unique';
  if (skill.rarity === 2) return 'gold';

  return 'white';
}

/** Percent of the base cost taken off by each hint level, 0 to 5. */
export const HINT_DISCOUNT = [0, 10, 20, 30, 35, 40] as const;
/** Fast Learner takes another 10% off every skill, added to the hint discount. */
export const FAST_LEARNER_DISCOUNT = 10;
/** Inherited uniques cost 200 SP before discounts. */
export const INHERITED_UNIQUE_COST = 200;
export const MAX_HINT = 5;

/** What one skill costs at a hint level, rounded down as the game shows it. */
export function offerCost(base: number, hint: number, fastLearner = false): number {
  const discount =
    HINT_DISCOUNT[Math.min(MAX_HINT, Math.max(0, Math.round(hint)))]! +
    (fastLearner ? FAST_LEARNER_DISCOUNT : 0);

  // Whole percents keep the arithmetic exact: 170 at 30% off is 119, not 118.99….
  return Math.floor((base * (100 - discount)) / 100);
}

/** Inherited uniques are numbered from 900000: the unique's ID with its leading digit replaced by 9. */
export function isInheritedUnique(skill: SkillData): boolean {
  return skill.skill_id >= 900_000 && skill.skill_id < 1_000_000;
}

/** A skill's base cost: its catalog cost, the inherited unique cost, or 0 for an evolution step on a known base skill. */
export function baseCost(skill: SkillData): number | undefined {
  if (isInheritedUnique(skill)) return INHERITED_UNIQUE_COST;
  if (isEvoSkill(skill)) {
    if (skill.evolvesFrom != null) return 0;
    return skill.baseCost != null && skill.baseCost > 0 ? skill.baseCost : undefined;
  }

  return skill.baseCost;
}

/** Whether a skill can appear in the shop picker: released, named, buyable (not personal unique or negative debuff). */
export function isBuyableOfferSkill(
  skill: SkillData,
  skillLookup: ReadonlyMap<number, SkillData>,
  released?: ReadonlySet<number>
): boolean {
  if (released !== undefined && !released.has(skill.skill_id)) return false;
  if (!skill.name) return false;
  if (!isInheritedUnique(skill) && skill.unique) return false;
  if (isUnbuyableSkill(skill, skillLookup)) return false;

  return baseCost(skill) != null;
}

/** One offer, priced, with what it needs. */
export interface PricedOffer extends SkillOffer {
  skill: SkillData;
  /** Before the hint discount. */
  base: number;
  /** With the hint discount; includes the skill it upgrades when that is neither owned nor on offer. */
  cost: number;
  /** The skill it upgrades. */
  upgrades?: SkillData;
  /** How the skill it upgrades is covered. */
  needs?: 'owned' | 'offered' | 'bundled';
  /** The ranks below it she neither owns nor has on offer, bought with it: Blast Forward without either straightaway. */
  bundled?: SkillData[];
  /** The skill down its group it builds on and replaces: one she owns, or one on offer it needs bought first. */
  buildsOn?: { skill: SkillData; owned: boolean };
}

/** An evolution whose base gold skill is already owned or on offer costs 0 SP and takes no hint of its own. */
export function isFreeEvoOffer(offer: PricedOffer): boolean {
  return isEvoSkill(offer.skill) && offer.base === 0 && offer.needs !== 'bundled';
}

export function offersWithEvolutions({
  offers,
  owned,
  skillLookup,
  released,
  cardId
}: {
  offers: SkillOffer[];
  owned: readonly number[];
  skillLookup: ReadonlyMap<number, SkillData>;
  released: ReadonlySet<number>;
  cardId?: number;
}): SkillOffer[] {
  if (cardId == null || !offers.length) return offers;

  const selected = new Map(offers.map((offer) => [offer.skillId, offer]));
  const excluded = supersededByOwned(owned, skillLookup);
  const automatic: SkillOffer[] = [];

  for (const evolution of characterEvolutions(cardId, skillLookup, released)) {
    const { skill_id: skillId, evolvesFrom } = evolution;
    if (evolvesFrom == null || selected.has(skillId) || excluded.has(skillId)) continue;

    const base = selected.get(evolvesFrom);
    if (!base || excluded.has(evolvesFrom)) continue;

    const baseSkill = skillLookup.get(evolvesFrom);
    if (!baseSkill || !isBuyableOfferSkill(baseSkill, skillLookup, released)) continue;
    if (!isBuyableOfferSkill(evolution, skillLookup, released)) continue;

    const choice = base.evolutionChoices?.[skillId];
    if (choice === 'removed') continue;

    automatic.push({ skillId, hint: 0, ...(choice === 'locked' ? { locked: true } : {}) });
  }

  return automatic.length ? [...offers, ...automatic] : offers;
}

/** Manual selections and their prerequisites stay on offer across runner changes. */
export function addOfferWithPrerequisites({
  offers,
  skillId,
  owned = [],
  skillLookup,
  released
}: {
  offers: ReadonlyArray<SkillOffer>;
  skillId: number;
  owned?: ReadonlyArray<number>;
  skillLookup: ReadonlyMap<number, SkillData>;
  released?: ReadonlySet<number>;
}): SkillOffer[] {
  if (!Number.isInteger(skillId) || skillId <= 0) return [...offers];

  const skill = skillLookup.get(skillId);
  if (!skill || !isBuyableOfferSkill(skill, skillLookup, released)) return [...offers];

  const excluded = supersededByOwned(owned, skillLookup);
  if (excluded.has(skillId)) return [...offers];

  const prerequisites = prerequisiteSkills(skill, skillLookup).reverse();

  const next = offers.map((offer) => ({ ...offer }));
  const present = new Map(next.map((offer) => [offer.skillId, offer]));

  for (const candidate of [...prerequisites, skill]) {
    if (present.has(candidate.skill_id) || excluded.has(candidate.skill_id)) continue;
    if (!isBuyableOfferSkill(candidate, skillLookup, released)) continue;

    let hint = 0;
    for (const sibling of whiteHintSiblings(candidate, skillLookup)) {
      const siblingOffer = present.get(sibling.skill_id);
      if (siblingOffer && siblingOffer.hint > hint) hint = siblingOffer.hint;
    }

    const added: SkillOffer = { skillId: candidate.skill_id, hint };
    next.push(added);
    present.set(candidate.skill_id, added);
  }

  return next;
}

/** Sets an offer's hint level (0 to 5) and keeps white ○ and ◎ siblings in the same group synced. */
export function setOfferHint({
  offers,
  skillId,
  hint,
  skillLookup
}: {
  offers: ReadonlyArray<SkillOffer>;
  skillId: number;
  hint: number;
  skillLookup: ReadonlyMap<number, SkillData>;
}): SkillOffer[] {
  const clamped = Math.min(MAX_HINT, Math.max(0, Math.round(hint)));
  const skill = skillLookup.get(skillId);
  const synced = new Set<number>([skillId]);
  if (skill) {
    for (const sibling of whiteHintSiblings(skill, skillLookup)) {
      synced.add(sibling.skill_id);
    }
  }

  return offers.map((offer) =>
    synced.has(offer.skillId) ? { ...offer, hint: clamped } : { ...offer }
  );
}

/** Removes an offer and any evolved offer that directly evolves from it so removing a gold does not leave a bundled evo. */
export function removeOffer({
  offers,
  skillId,
  skillLookup
}: {
  offers: ReadonlyArray<SkillOffer>;
  skillId: number;
  skillLookup: ReadonlyMap<number, SkillData>;
}): SkillOffer[] {
  const baseId = skillLookup.get(skillId)?.evolvesFrom;
  const kept: SkillOffer[] = [];

  for (const offer of offers) {
    if (offer.skillId === skillId) continue;

    const candidate = skillLookup.get(offer.skillId);
    if (candidate?.evolvesFrom === skillId && isEvoSkill(candidate)) continue;

    if (offer.skillId === baseId) {
      kept.push({
        ...offer,
        evolutionChoices: { ...offer.evolutionChoices, [skillId]: 'removed' }
      });
    } else {
      kept.push(offer);
    }
  }

  return kept;
}

/**
 * Orders offers so every prerequisite on offer appears before any upgrade that requires it, keeping input order
 * everywhere else.
 */
function orderPrerequisitesFirst(
  offers: PricedOffer[],
  owned: ReadonlySet<number>,
  skillLookup: ReadonlyMap<number, SkillData>
): PricedOffer[] {
  const byId = new Map(offers.map((offer) => [offer.skillId, offer]));
  const ordered: PricedOffer[] = [];
  const placed = new Set<number>();
  const visiting = new Set<number>();

  function directDependency(skill: SkillData): PricedOffer | undefined {
    const visited = new Set<number>([skill.skill_id]);
    let tier = upgradedSkill(skill, skillLookup);
    while (tier && !visited.has(tier.skill_id)) {
      visited.add(tier.skill_id);
      if (owned.has(tier.skill_id)) return undefined;
      const offered = byId.get(tier.skill_id);
      if (offered) return offered;
      tier = upgradedSkill(tier, skillLookup);
    }

    return undefined;
  }

  function visit(offer: PricedOffer) {
    if (placed.has(offer.skillId) || visiting.has(offer.skillId)) return;
    visiting.add(offer.skillId);
    const dependency = directDependency(offer.skill);
    if (dependency) visit(dependency);
    visiting.delete(offer.skillId);
    placed.add(offer.skillId);
    ordered.push(offer);
  }

  for (const offer of offers) visit(offer);
  return ordered;
}

/**
 * Prices the offers and turns them into the optimizer's purchases. An upgrade needs the skill it upgrades and, as in
 * the game, replaces it: when she owns it, the upgrade costs only its own price and removes the owned skill; when it
 * is on offer, the upgrade requires that purchase and removes its skill; otherwise the upgrade is bought together with
 * it, at both prices, and so on down its group (a gold above a ◎ with the ◎ and the ○). `replaces` lists skill IDs.
 * Already-owned skills (and lower ranks they supersede) are skipped; offers without a known cost are left out.
 */
export function offerPurchases(
  offers: SkillOffer[],
  owned: number[],
  skillLookup: Map<number, SkillData>,
  fastLearner = false
): {
  priced: PricedOffer[];
  missing: SkillOffer[];
  purchases: OptimizePurchaseInput[];
  locked: number[];
  lockedCost: number;
} {
  const excluded = supersededByOwned(owned, skillLookup);
  const ownedSet = new Set(owned);
  const initialPriced: PricedOffer[] = [],
    missing: SkillOffer[] = [];

  const seen = new Set<number>();
  for (const offer of offers) {
    if (excluded.has(offer.skillId)) continue;

    const skill = skillLookup.get(offer.skillId);
    const base = skill && baseCost(skill);
    if (!skill || base == null || seen.has(offer.skillId)) {
      if (!seen.has(offer.skillId)) missing.push(offer);
      continue;
    }

    seen.add(offer.skillId);
    initialPriced.push({ ...offer, skill, base, cost: offerCost(base, offer.hint, fastLearner) });
  }

  const priced = orderPrerequisitesFirst(initialPriced, ownedSet, skillLookup);
  const byId = new Map(priced.map((offer) => [offer.skillId, offer]));
  const index = new Map(priced.map((offer, position) => [offer.skillId, position]));

  for (const offer of priced) {
    const lower = upgradedSkill(offer.skill, skillLookup);
    if (!lower) continue;
    offer.upgrades = lower;
    // Down the group until a skill she owns or one on offer: every rank in between is bought with the upgrade.
    const visited = new Set<number>([offer.skillId]);
    let tier: SkillData | undefined = lower;
    while (
      tier &&
      !visited.has(tier.skill_id) &&
      !ownedSet.has(tier.skill_id) &&
      !index.has(tier.skill_id)
    ) {
      visited.add(tier.skill_id);
      (offer.bundled ??= []).push(tier);
      const tierBase = baseCost(tier);
      // An evolution itself costs 0 SP, so a hint entered on a standalone evo offer discounts its bundled base gold.
      let tierHint = tier === lower && isEvoSkill(offer.skill) ? offer.hint : 0;
      if (tierHint === 0 && tier.rarity === 1) {
        for (const sibling of whiteHintSiblings(tier, skillLookup)) {
          const siblingOffer = byId.get(sibling.skill_id);
          if (siblingOffer && siblingOffer.hint > tierHint) tierHint = siblingOffer.hint;
        }
      }

      offer.cost += tierBase == null ? 0 : offerCost(tierBase, tierHint, fastLearner);
      tier = upgradedSkill(tier, skillLookup);
    }

    if (tier) offer.buildsOn = { skill: tier, owned: ownedSet.has(tier.skill_id) };

    if (offer.bundled) offer.needs = 'bundled';
    else offer.needs = offer.buildsOn?.owned ? 'owned' : 'offered';
  }

  // Competing upgrades that replace the same skill or evolve from the same gold are mutually exclusive.
  const exclusiveGroups = new Map<string, number[]>();
  const recordExclusive = (key: string, position: number) => {
    const group = exclusiveGroups.get(key);
    if (group) group.push(position);
    else exclusiveGroups.set(key, [position]);
  };

  priced.forEach((offer, position) => {
    if (offer.buildsOn) recordExclusive(`builds:${offer.buildsOn.skill.skill_id}`, position);
    if (isEvoSkill(offer.skill) && offer.skill.evolvesFrom != null) {
      recordExclusive(`evo:${offer.skill.evolvesFrom}`, position);
    }
  });

  const excludesByPosition = new Map<number, number[]>();
  for (const group of exclusiveGroups.values()) {
    if (group.length < 2) continue;
    for (const position of group) {
      const others = excludesByPosition.get(position) ?? [];
      for (const peer of group) {
        if (peer !== position && !others.includes(peer)) others.push(peer);
      }
      excludesByPosition.set(position, others);
    }
  }

  const purchases = priced.map((offer, position): OptimizePurchaseInput => {
    const on = offer.buildsOn;
    const lower = on && !on.owned ? index.get(on.skill.skill_id) : undefined;
    const replaced = on?.skill.skill_id;
    const excludes = excludesByPosition.get(position);
    return {
      name: offer.skill.name,
      cost: offer.cost,
      skills: [offer.skillId],
      ...(lower !== undefined ? { requires: [lower] } : {}),
      ...(excludes && excludes.length > 0 ? { excludes } : {}),
      ...(replaced !== undefined ? { replaces: [replaced] } : {})
    };
  });

  const locked = priced.flatMap((offer, position) => (offer.locked ? [position] : []));
  return { priced, missing, purchases, locked, lockedCost: lockedCost(purchases, locked) };
}

/** Maps each non-locked prerequisite's skill ID to the name of the locked higher-tier offer that pulls it in. */
export function implicitlyLockedBy(priced: ReadonlyArray<PricedOffer>): Map<number, string> {
  const byId = new Map(priced.map((offer) => [offer.skillId, offer]));
  const result = new Map<number, string>();

  for (const offer of priced) {
    if (!offer.locked) continue;
    const visited = new Set<number>([offer.skillId]);
    let current =
      offer.buildsOn && !offer.buildsOn.owned ? byId.get(offer.buildsOn.skill.skill_id) : undefined;
    while (current && !visited.has(current.skillId)) {
      visited.add(current.skillId);
      if (!current.locked && !result.has(current.skillId)) {
        result.set(current.skillId, offer.skill.name);
      }
      current =
        current.buildsOn && !current.buildsOn.owned
          ? byId.get(current.buildsOn.skill.skill_id)
          : undefined;
    }
  }

  return result;
}

/** What the locked purchases cost, each with the purchases it needs, counted once. */
function lockedCost(purchases: OptimizePurchaseInput[], locked: number[]): number {
  const bought = new Set<number>();
  const pending = [...locked];
  for (let index = pending.pop(); index !== undefined; index = pending.pop()) {
    if (bought.has(index)) continue;
    bought.add(index);
    pending.push(...(purchases[index]?.requires ?? []));
  }

  let cost = 0;
  for (const index of bought) cost += purchases[index]?.cost ?? 0;
  return cost;
}
