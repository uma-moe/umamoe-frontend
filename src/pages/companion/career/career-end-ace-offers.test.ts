import { describe, expect, it } from 'vitest';
import { normalizeSkill, type SkillData } from '@/lib/game-data/skills/skills';
import { isFreeEvoOffer } from '@/pages/simulator/setup/build/skill-offers';
import { buildAceSkillOffers, nextAceOfferOverrides } from './career-end-ace-offers';
import type { CareerSkillHintData } from './career-helper';

function makeCatalog(): Map<number, SkillData> {
  const entries = [
    normalizeSkill({
      skill_id: 202192,
      name: 'Steady Pace',
      rarity: 1,
      base_cost: 160,
      icon: 'utx_ico_skill_20021.png'
    }),
    normalizeSkill({
      skill_id: 202191,
      name: 'Heart All Set',
      rarity: 2,
      base_cost: 180,
      icon: 'utx_ico_skill_20022.png'
    }),
    normalizeSkill({
      skill_id: 101303211,
      name: 'An Earnest Breather',
      rarity: 6,
      evolves_from: 202191,
      icon: 'utx_ico_skill_20026.png'
    }),
    normalizeSkill({
      skill_id: 101303111,
      name: 'Unrelated McQueen Evo',
      rarity: 6,
      evolves_from: 200351,
      icon: 'utx_ico_skill_20026.png'
    }),
    normalizeSkill({
      skill_id: 100101211,
      name: 'Other Trainee Evo',
      rarity: 6,
      evolves_from: 202191,
      icon: 'utx_ico_skill_20026.png'
    }),
    normalizeSkill({
      skill_id: 200352,
      name: 'Corner Recovery ○',
      rarity: 1,
      base_cost: 170,
      icon: 'utx_ico_skill_20021.png'
    }),
    normalizeSkill({
      skill_id: 200351,
      name: 'Swinging Maestro',
      rarity: 2,
      base_cost: 170,
      icon: 'utx_ico_skill_20022.png'
    })
  ];

  return new Map(entries.map((skill) => [skill.skill_id, skill]));
}

function hint(
  skillId: number,
  name: string,
  hintLevel = 0,
  rarity: CareerSkillHintData['rarity'] = 'normal'
): CareerSkillHintData {
  return { skillId, name, hintLevel, rarity };
}

describe('buildAceSkillOffers', () => {
  it('lists and optimizes a trainee evo at 0 SP when its gold skill is already bought', () => {
    const skillLookup = makeCatalog();

    const result = buildAceSkillOffers({
      cardId: 101303,
      learnedSkillIds: [202191],
      skillHints: [],
      skillLookup
    });

    expect(result.displayOffers.map((offer) => offer.skillId)).toEqual([101303211]);
    expect(result.displayOffers[0]?.cost).toBe(0);
    expect(result.displayOffers[0]?.needs).toBe('owned');
    expect(isFreeEvoOffer(result.displayOffers[0]!)).toBe(true);
    expect(result.unboughtEvoBaseById.size).toBe(0);
    expect(result.bundle.purchases).toEqual([
      {
        name: 'An Earnest Breather',
        cost: 0,
        skills: [101303211],
        replaces: [202191]
      }
    ]);
  });

  it('lists and optimizes a trainee evo at 0 SP linked to its unbought gold skill on offer', () => {
    const skillLookup = makeCatalog();

    const result = buildAceSkillOffers({
      cardId: 101303,
      learnedSkillIds: [202192],
      skillHints: [hint(202191, 'Heart All Set', 2, 'gold')],
      skillLookup
    });

    expect(result.displayOffers.map((offer) => offer.skillId)).toEqual([202191, 101303211]);
    expect(result.unboughtEvoBaseById.get(101303211)).toBe(202191);
    expect(result.bundle.purchases).toEqual([
      {
        name: 'Heart All Set',
        cost: 144,
        skills: [202191],
        replaces: [202192]
      },
      {
        name: 'An Earnest Breather',
        cost: 0,
        skills: [101303211],
        requires: [0],
        replaces: [202191]
      }
    ]);
  });

  it('omits a dropped evo from optimizer purchases while keeping it visible and keeping its gold active', () => {
    const skillLookup = makeCatalog();

    const result = buildAceSkillOffers({
      cardId: 101303,
      learnedSkillIds: [202192],
      skillHints: [hint(202191, 'Heart All Set', 1, 'gold')],
      skillLookup,
      skippedIds: new Set([101303211])
    });

    expect(result.displayOffers.map((offer) => offer.skillId)).toEqual([202191, 101303211]);
    expect(result.skippedByBaseIds.size).toBe(0);
    expect(result.bundle.purchases).toEqual([
      {
        name: 'Heart All Set',
        cost: 162,
        skills: [202191],
        replaces: [202192]
      }
    ]);
  });

  it('omits an evo when its unbought gold skill is dropped so the gold is not bundled back in', () => {
    const skillLookup = makeCatalog();

    const result = buildAceSkillOffers({
      cardId: 101303,
      learnedSkillIds: [],
      skillHints: [
        hint(202192, 'Steady Pace', 1, 'normal'),
        hint(202191, 'Heart All Set', 2, 'gold')
      ],
      skillLookup,
      lockedIds: new Set([101303211]),
      skippedIds: new Set([202191])
    });

    expect(result.displayOffers.map((offer) => offer.skillId)).toEqual([202192, 202191, 101303211]);
    expect(result.skippedByBaseIds.has(101303211)).toBe(true);
    expect(result.bundle.purchases).toEqual([
      {
        name: 'Steady Pace',
        cost: 144,
        skills: [202192]
      }
    ]);
    expect(result.bundle.locked).toEqual([]);
  });

  it('keeps an evo active for an already bought gold even if the gold ID lingers in skippedIds', () => {
    const skillLookup = makeCatalog();

    const result = buildAceSkillOffers({
      cardId: 101303,
      learnedSkillIds: [202191],
      skillHints: [],
      skillLookup,
      skippedIds: new Set([202191])
    });

    expect(result.skippedByBaseIds.size).toBe(0);
    expect(result.bundle.purchases.map((purchase) => purchase.skills)).toEqual([[101303211]]);
  });

  it('supports locking an evo and counts the required unbought gold in lockedCost', () => {
    const skillLookup = makeCatalog();

    const ownedGoldLocked = buildAceSkillOffers({
      cardId: 101303,
      learnedSkillIds: [202191],
      skillHints: [],
      skillLookup,
      lockedIds: new Set([101303211])
    });
    expect(ownedGoldLocked.bundle.locked).toEqual([0]);
    expect(ownedGoldLocked.bundle.lockedCost).toBe(0);

    const offeredGoldLocked = buildAceSkillOffers({
      cardId: 101303,
      learnedSkillIds: [202192],
      skillHints: [hint(202191, 'Heart All Set', 2, 'gold')],
      skillLookup,
      lockedIds: new Set([101303211])
    });
    expect(offeredGoldLocked.bundle.locked).toEqual([1]);
    expect(offeredGoldLocked.bundle.lockedCost).toBe(144);
  });

  it('filters evos by trainee cardId, released simulator skills, and already-owned evos', () => {
    const skillLookup = makeCatalog();
    const secondBranch = normalizeSkill({
      skill_id: 101303212,
      name: 'Alternate Breather',
      rarity: 6,
      evolves_from: 202191,
      icon: 'utx_ico_skill_20026.png'
    });
    skillLookup.set(secondBranch.skill_id, secondBranch);

    const releasedOnlyFirst = buildAceSkillOffers({
      cardId: 101303,
      learnedSkillIds: [202191],
      skillHints: [],
      skillLookup,
      released: new Set([202191, 101303211])
    });
    expect(releasedOnlyFirst.displayOffers.map((offer) => offer.skillId)).toEqual([101303211]);

    const bothBranches = buildAceSkillOffers({
      cardId: 101303,
      learnedSkillIds: [202191],
      skillHints: [],
      skillLookup,
      released: new Set([202191, 101303211, 101303212])
    });
    expect(bothBranches.bundle.purchases).toEqual([
      {
        name: 'An Earnest Breather',
        cost: 0,
        skills: [101303211],
        excludes: [1],
        replaces: [202191]
      },
      {
        name: 'Alternate Breather',
        cost: 0,
        skills: [101303212],
        excludes: [0],
        replaces: [202191]
      }
    ]);

    const alreadyOwnedEvo = buildAceSkillOffers({
      cardId: 101303,
      learnedSkillIds: [101303211],
      skillHints: [hint(202191, 'Heart All Set', 0, 'gold')],
      skillLookup
    });
    expect(alreadyOwnedEvo.displayOffers).toEqual([]);
    expect(alreadyOwnedEvo.bundle.purchases).toEqual([]);

    const missingCard = buildAceSkillOffers({
      cardId: 0,
      learnedSkillIds: [202191],
      skillHints: [],
      skillLookup
    });
    expect(missingCard.displayOffers).toEqual([]);
  });
});

describe('nextAceOfferOverrides', () => {
  it('cycles Auto, Locked, Dropped, and Auto for an evo with an owned gold skill', () => {
    const emptyBases = new Map<number, number>();
    const locked = nextAceOfferOverrides({
      skillId: 101303211,
      lockedIds: new Set(),
      skippedIds: new Set(),
      unboughtEvoBaseById: emptyBases
    });
    expect([...locked.lockedIds]).toEqual([101303211]);
    expect([...locked.skippedIds]).toEqual([]);

    const dropped = nextAceOfferOverrides({
      skillId: 101303211,
      lockedIds: locked.lockedIds,
      skippedIds: locked.skippedIds,
      unboughtEvoBaseById: emptyBases
    });
    expect([...dropped.lockedIds]).toEqual([]);
    expect([...dropped.skippedIds]).toEqual([101303211]);

    const restored = nextAceOfferOverrides({
      skillId: 101303211,
      lockedIds: dropped.lockedIds,
      skippedIds: dropped.skippedIds,
      unboughtEvoBaseById: emptyBases
    });
    expect([...restored.lockedIds]).toEqual([]);
    expect([...restored.skippedIds]).toEqual([]);
  });

  it('clears a locked evo when its unbought gold is dropped and restores the gold when clicking the evo', () => {
    const unboughtEvoBaseById = new Map([[101303211, 202191]]);

    const afterDropGold = nextAceOfferOverrides({
      skillId: 202191,
      lockedIds: new Set([202191, 101303211]),
      skippedIds: new Set(),
      unboughtEvoBaseById
    });
    expect([...afterDropGold.lockedIds]).toEqual([]);
    expect([...afterDropGold.skippedIds]).toEqual([202191]);

    const afterClickEvo = nextAceOfferOverrides({
      skillId: 101303211,
      lockedIds: afterDropGold.lockedIds,
      skippedIds: afterDropGold.skippedIds,
      unboughtEvoBaseById
    });
    expect([...afterClickEvo.lockedIds]).toEqual([]);
    expect([...afterClickEvo.skippedIds]).toEqual([]);
  });
});
