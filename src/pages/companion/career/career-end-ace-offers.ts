import { characterEvolutions, supersededByOwned } from '@/lib/game-data/skills/skill-groups';
import type { SkillData } from '@/lib/game-data/skills/skills';
import {
  offerPurchases,
  type PricedOffer,
  type SkillOffer
} from '@/pages/simulator/setup/build/skill-offers';
import type { CareerSkillHintData } from './career-helper';

export interface AceSkillOffersInput {
  cardId?: number;
  learnedSkillIds: readonly number[];
  skillHints: readonly CareerSkillHintData[];
  skillLookup: Map<number, SkillData>;
  released?: ReadonlySet<number>;
  hasFastLearner?: boolean;
  lockedIds?: ReadonlySet<number>;
  skippedIds?: ReadonlySet<number>;
}

export interface AceSkillOffersResult {
  displayOffers: PricedOffer[];
  bundle: ReturnType<typeof offerPurchases>;
  /** Evo IDs excluded from the optimizer because their unbought gold skill is dropped. */
  skippedByBaseIds: ReadonlySet<number>;
  /** Maps each listed evo ID to its unbought gold skill ID. */
  unboughtEvoBaseById: ReadonlyMap<number, number>;
}

export function buildAceSkillOffers({
  cardId,
  learnedSkillIds,
  skillHints,
  skillLookup,
  released,
  hasFastLearner = false,
  lockedIds,
  skippedIds
}: AceSkillOffersInput): AceSkillOffersResult {
  const owned = new Set(learnedSkillIds);
  const superseded = supersededByOwned(learnedSkillIds, skillLookup);
  const displayOffersInput: SkillOffer[] = [];
  const activeOffersInput: SkillOffer[] = [];
  const hintedIds = new Set<number>();

  for (const hint of skillHints) {
    if (owned.has(hint.skillId) || superseded.has(hint.skillId) || hintedIds.has(hint.skillId)) {
      continue;
    }

    hintedIds.add(hint.skillId);
    const offer: SkillOffer = {
      skillId: hint.skillId,
      hint: hint.hintLevel,
      locked: Boolean(lockedIds?.has(hint.skillId))
    };
    displayOffersInput.push(offer);

    if (!skippedIds?.has(hint.skillId)) {
      activeOffersInput.push(offer);
    }
  }

  const skippedByBaseIds = new Set<number>();
  const unboughtEvoBaseById = new Map<number, number>();
  const releasedFilter = released && released.size > 0 ? released : undefined;

  if (cardId != null && cardId > 0) {
    for (const evo of characterEvolutions(cardId, skillLookup, releasedFilter)) {
      const baseId = evo.evolvesFrom;
      if (baseId == null || superseded.has(evo.skill_id) || hintedIds.has(evo.skill_id)) {
        continue;
      }

      const baseOwned = owned.has(baseId);
      const baseOffered = !baseOwned && !superseded.has(baseId) && hintedIds.has(baseId);
      if (!baseOwned && !baseOffered) continue;

      if (baseOffered) {
        unboughtEvoBaseById.set(evo.skill_id, baseId);
      }

      // Leaving an evo in the optimizer after its unbought gold is dropped would bundle the gold back in.
      const baseDropped = baseOffered && Boolean(skippedIds?.has(baseId));
      if (baseDropped) {
        skippedByBaseIds.add(evo.skill_id);
      }

      const offer: SkillOffer = {
        skillId: evo.skill_id,
        hint: 0,
        locked: !baseDropped && Boolean(lockedIds?.has(evo.skill_id))
      };
      displayOffersInput.push(offer);

      if (!baseDropped && !skippedIds?.has(evo.skill_id)) {
        activeOffersInput.push(offer);
      }
    }
  }

  const ownedList = [...learnedSkillIds];
  const display = offerPurchases(displayOffersInput, ownedList, skillLookup, hasFastLearner);
  const bundle = offerPurchases(activeOffersInput, ownedList, skillLookup, hasFastLearner);

  return {
    displayOffers: display.priced,
    bundle,
    skippedByBaseIds,
    unboughtEvoBaseById
  };
}

export function nextAceOfferOverrides({
  skillId,
  lockedIds,
  skippedIds,
  unboughtEvoBaseById
}: {
  skillId: number;
  lockedIds: ReadonlySet<number>;
  skippedIds: ReadonlySet<number>;
  unboughtEvoBaseById: ReadonlyMap<number, number>;
}): { lockedIds: Set<number>; skippedIds: Set<number> } {
  const nextLocked = new Set(lockedIds);
  const nextSkipped = new Set(skippedIds);
  const unboughtBaseId = unboughtEvoBaseById.get(skillId);

  if (unboughtBaseId !== undefined && nextSkipped.has(unboughtBaseId)) {
    nextSkipped.delete(unboughtBaseId);
    nextSkipped.delete(skillId);
    return { lockedIds: nextLocked, skippedIds: nextSkipped };
  }

  if (nextLocked.has(skillId)) {
    nextLocked.delete(skillId);
    nextSkipped.add(skillId);

    for (const [evoId, baseId] of unboughtEvoBaseById) {
      if (baseId === skillId) nextLocked.delete(evoId);
    }
  } else if (nextSkipped.has(skillId)) {
    nextSkipped.delete(skillId);
  } else {
    nextLocked.add(skillId);
  }

  return { lockedIds: nextLocked, skippedIds: nextSkipped };
}
