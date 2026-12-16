import { describe, expect, it } from 'vitest';
import { normalizeSkill } from '@/lib/game-data/skills/skills';
import { upgradedSkill } from '@/lib/game-data/skills/skill-groups';
import {
  addOfferWithPrerequisites,
  baseCost,
  implicitlyLockedBy,
  isFreeEvoOffer,
  isInheritedUnique,
  offerCost,
  offerPurchases,
  offersWithEvolutions,
  removeOffer,
  setOfferHint,
  skillTier
} from './skill-offers';

const catalog = new Map(
  [
    { skill_id: 200351, name: 'Swinging Maestro', rarity: 2, base_cost: 170 },
    { skill_id: 200352, name: 'Corner Recovery ○', rarity: 1, base_cost: 170 },
    { skill_id: 200011, name: 'Right-Handed ◎', rarity: 1, base_cost: 110 },
    { skill_id: 200012, name: 'Right-Handed ○', rarity: 1, base_cost: 90 },
    { skill_id: 201601, name: 'Groundwork', rarity: 1, base_cost: 160 },
    // See Ya Later! is the gold of Playtime's Over!, one ID above it.
    { skill_id: 201661, name: "Playtime's Over!", rarity: 1, base_cost: 160 },
    { skill_id: 201662, name: 'See Ya Later!', rarity: 2, base_cost: 160 },
    // Blast Forward is the gold above Long Straightaways ◎, itself the upgrade of ○.
    { skill_id: 201171, name: 'Long Straightaways ◎', rarity: 1, base_cost: 110 },
    { skill_id: 201172, name: 'Long Straightaways ○', rarity: 1, base_cost: 100 },
    { skill_id: 201173, name: 'Blast Forward', rarity: 2, base_cost: 150 },
    { skill_id: 900201, name: 'Inherited unique', rarity: 1 },
    { skill_id: 200371, name: 'No cost data', rarity: 2 }
  ].map((entry) => [entry.skill_id, normalizeSkill(entry)])
);

describe('skills on offer', () => {
  it('takes the hint discount off the base cost, and Fast Learner another 10%', () => {
    expect([0, 1, 2, 3, 4, 5].map((hint) => offerCost(170, hint))).toEqual([
      170, 153, 136, 119, 110, 102
    ]);
    expect(offerCost(170, 5, true)).toBe(85);
  });

  it('buys a gold above a ◎ with every rank below it she lacks', () => {
    const alone = offerPurchases([{ skillId: 201173, hint: 0 }], [], catalog);
    expect(alone.purchases).toEqual([{ name: 'Blast Forward', cost: 360, skills: [201173] }]);
    expect(alone.priced[0]!.bundled?.map((skill) => skill.name)).toEqual([
      'Long Straightaways ◎',
      'Long Straightaways ○'
    ]);
    // With the ○ owned, the ◎ comes with it and the gold replaces the ○; with the ○ on offer, it needs it first.
    expect(offerPurchases([{ skillId: 201173, hint: 0 }], [201172], catalog).purchases).toEqual([
      { name: 'Blast Forward', cost: 260, skills: [201173], replaces: [201172] }
    ]);

    expect(
      offerPurchases(
        [
          { skillId: 201172, hint: 0 },
          { skillId: 201173, hint: 0 }
        ],
        [],
        catalog
      ).purchases
    ).toEqual([
      { name: 'Long Straightaways ○', cost: 100, skills: [201172] },
      { name: 'Blast Forward', cost: 260, skills: [201173], requires: [0], replaces: [201172] }
    ]);

    expect(
      offerPurchases(
        [
          { skillId: 201661, hint: 0 },
          { skillId: 201662, hint: 2 }
        ],
        [],
        catalog
      ).purchases
    ).toEqual([
      { name: "Playtime's Over!", cost: 160, skills: [201661] },
      { name: 'See Ya Later!', cost: 128, skills: [201662], requires: [0], replaces: [201661] }
    ]);
  });

  it('locks offers by their purchase index and prices them with what they need', () => {
    const { locked, lockedCost } = offerPurchases(
      [
        { skillId: 200371, hint: 0, locked: true },
        { skillId: 201172, hint: 0 },
        { skillId: 201601, hint: 0 },
        { skillId: 201173, hint: 0, locked: true }
      ],
      [],
      catalog
    );

    // The offer without cost data is left out, so Blast Forward is purchase 2; it needs the ○ (purchase 0) first.
    expect(locked).toEqual([2]);
    expect(lockedCost).toBe(100 + 260);
  });

  it('ties upgrades to what they upgrade: owned, on offer, or bought with them', () => {
    const { priced, missing, purchases } = offerPurchases(
      [
        { skillId: 200352, hint: 5 },
        { skillId: 200351, hint: 1 },
        { skillId: 200011, hint: 0 },
        { skillId: 201601, hint: 3 },
        { skillId: 900201, hint: 2 },
        { skillId: 200371, hint: 0 }
      ],
      [],
      catalog
    );

    expect(missing).toEqual([{ skillId: 200371, hint: 0 }]);
    expect(purchases).toEqual([
      { name: 'Corner Recovery ○', cost: 102, skills: [200352] },
      // The gold replaces the white it upgrades: by skill ID, so she races with the gold alone.
      { name: 'Swinging Maestro', cost: 153, skills: [200351], requires: [0], replaces: [200352] },
      // ◎ without its ○ on offer: both are bought, at both prices.
      { name: 'Right-Handed ◎', cost: 200, skills: [200011] },
      { name: 'Groundwork', cost: 112, skills: [201601] },
      { name: 'Inherited unique', cost: 160, skills: [900201] }
    ]);

    expect(priced.map((offer) => offer.needs)).toEqual([
      undefined,
      'offered',
      'bundled',
      undefined,
      undefined
    ]);
    // Owning the white makes the gold cost only its own price, and the gold replaces the owned white.
    const owned = offerPurchases([{ skillId: 200351, hint: 1 }], [200352], catalog);
    expect(owned.purchases).toEqual([
      { name: 'Swinging Maestro', cost: 153, skills: [200351], replaces: [200352] }
    ]);

    expect(owned.priced[0]!.needs).toBe('owned');
  });
});

describe('inherited uniques', () => {
  // The catalog flags inherited uniques as unique with a white rarity, as it does for Shooting Star.
  const inherited = normalizeSkill({
    skill_id: 900011,
    name: 'Shooting Star',
    rarity: 1,
    unique: true,
    inherited: true
  });

  it('recognises an inherited unique by its ID', () => {
    expect(isInheritedUnique(inherited)).toBe(true);
    expect(isInheritedUnique(catalog.get(200351)!)).toBe(false);
  });

  it('tints an inherited unique as a unique', () => {
    expect(skillTier(inherited)).toBe('unique');
  });
});

describe('evolved skill offers', () => {
  const evo = normalizeSkill({
    skill_id: 100101111,
    name: 'Gluttonous Ruler',
    rarity: 6,
    evolves_from: 200351,
    character_ids: [100101]
  });
  const evoCatalog = new Map([...catalog, [evo.skill_id, evo]]);

  it('tints an evolved skill as evolved and resolves its base gold skill', () => {
    expect(skillTier(evo)).toBe('evolved');
    expect(baseCost(evo)).toBe(0);
    expect(upgradedSkill(evo, evoCatalog)?.skill_id).toBe(200351);
  });

  it('prices an evolution at 0 SP when she owns or offers its base gold, and bundles gold plus white otherwise', () => {
    const ownsGold = offerPurchases([{ skillId: 100101111, hint: 0 }], [200351], evoCatalog);
    expect(ownsGold.purchases).toEqual([
      { name: 'Gluttonous Ruler', cost: 0, skills: [100101111], replaces: [200351] }
    ]);
    expect(ownsGold.priced[0]!.needs).toBe('owned');

    const withGold = offerPurchases(
      [
        { skillId: 200351, hint: 1 },
        { skillId: 100101111, hint: 0 }
      ],
      [200352],
      evoCatalog
    );
    expect(withGold.purchases[1]).toEqual({
      name: 'Gluttonous Ruler',
      cost: 0,
      skills: [100101111],
      requires: [0],
      replaces: [200351]
    });

    const standalone = offerPurchases([{ skillId: 100101111, hint: 1 }], [], evoCatalog);
    expect(standalone.purchases).toEqual([
      { name: 'Gluttonous Ruler', cost: 153 + 170, skills: [100101111] }
    ]);
    expect(standalone.priced[0]!.bundled?.map((s) => s.skill_id)).toEqual([200351, 200352]);
  });

  it('bundles all three lower tiers for an evolution of a 3-tier gold skill', () => {
    const firmEvo = normalizeSkill({
      skill_id: 100661111,
      name: 'Firm Course Evo',
      rarity: 6,
      evolves_from: 200154
    });
    const firmCatalog = new Map(
      [
        normalizeSkill({ skill_id: 200151, name: 'Firm Conditions ◎', rarity: 1, base_cost: 110 }),
        normalizeSkill({ skill_id: 200152, name: 'Firm Conditions ○', rarity: 1, base_cost: 90 }),
        normalizeSkill({ skill_id: 200153, name: 'Firm Conditions ×', rarity: 1, base_cost: 50 }),
        normalizeSkill({ skill_id: 200154, name: 'Firm Course Menace', rarity: 2, base_cost: 130 }),
        firmEvo
      ].map((skill) => [skill.skill_id, skill])
    );

    const standalone = offerPurchases([{ skillId: 100661111, hint: 0 }], [], firmCatalog);
    expect(standalone.purchases).toEqual([
      { name: 'Firm Course Evo', cost: 330, skills: [100661111] }
    ]);
    expect(standalone.priced[0]!.bundled?.map((skill) => skill.skill_id)).toEqual([
      200154, 200151, 200152
    ]);
  });

  it('never double-charges an evolution with base_cost metadata and rejects unlinked 0-SP evos', () => {
    const pricedEvo = normalizeSkill({
      skill_id: 100101112,
      name: 'Metadata Priced Evo',
      rarity: 6,
      base_cost: 170,
      evolves_from: 200351
    });
    const unlinkedZeroEvo = normalizeSkill({
      skill_id: 100101113,
      name: 'Unlinked Evo',
      rarity: 6,
      base_cost: 0
    });
    const lookup = new Map([
      ...evoCatalog,
      [pricedEvo.skill_id, pricedEvo],
      [unlinkedZeroEvo.skill_id, unlinkedZeroEvo]
    ]);

    expect(baseCost(pricedEvo)).toBe(0);
    expect(baseCost(unlinkedZeroEvo)).toBeUndefined();

    const result = offerPurchases(
      [
        { skillId: 200351, hint: 0 },
        { skillId: 100101112, hint: 0 },
        { skillId: 200352, hint: 0 },
        { skillId: 100101113, hint: 0 }
      ],
      [],
      lookup
    );

    // Purchases are topologically ordered (○ -> Gold -> Evo) and the evo costs 0 SP.
    expect(result.purchases).toEqual([
      { name: 'Corner Recovery ○', cost: 170, skills: [200352] },
      { name: 'Swinging Maestro', cost: 170, skills: [200351], requires: [0], replaces: [200352] },
      {
        name: 'Metadata Priced Evo',
        cost: 0,
        skills: [100101112],
        requires: [1],
        replaces: [200351]
      }
    ]);
    expect(isFreeEvoOffer(result.priced[2]!)).toBe(true);
    expect(result.missing).toEqual([{ skillId: 100101113, hint: 0 }]);
  });

  it('excludes owned skills and superseded lower ranks and mutually excludes competing evolutions', () => {
    const altEvo = normalizeSkill({
      skill_id: 407011,
      name: 'Scenario Maestro Evo',
      rarity: 6,
      evolves_from: 200351
    });
    const lookup = new Map([...evoCatalog, [altEvo.skill_id, altEvo]]);

    // Owning Swinging Maestro excludes both Swinging Maestro and Corner Recovery ○ from offers.
    const ownsGold = offerPurchases(
      [
        { skillId: 200352, hint: 3 },
        { skillId: 200351, hint: 1, locked: true },
        { skillId: 100101111, hint: 0 }
      ],
      [200351],
      lookup
    );
    expect(ownsGold.priced.map((offer) => offer.skillId)).toEqual([100101111]);
    expect(ownsGold.missing).toEqual([]);
    expect(ownsGold.locked).toEqual([]);

    // Competing evolutions of the same gold skill mutually exclude each other.
    const competing = offerPurchases(
      [
        { skillId: 200351, hint: 0 },
        { skillId: 100101111, hint: 0 },
        { skillId: 407011, hint: 0 }
      ],
      [200352],
      lookup
    );
    expect(competing.purchases[1]?.excludes).toEqual([2]);
    expect(competing.purchases[2]?.excludes).toEqual([1]);
  });

  it('offers every released branch for the outfit as a free, mutually exclusive upgrade', () => {
    const alternatives = [
      { skill_id: 100101121, name: 'Second branch' },
      { skill_id: 100101131, name: 'Unreleased' },
      { skill_id: 100101141, name: 'Different owner', character_ids: [100102] },
      { skill_id: 100102111, name: 'Different outfit' },
      { skill_id: 910001, name: 'Scenario upgrade' }
    ];
    const skillLookup = new Map(evoCatalog);
    for (const entry of alternatives) {
      skillLookup.set(
        entry.skill_id,
        normalizeSkill({ ...entry, rarity: 6, evolves_from: 200351 })
      );
    }

    const released = new Set(skillLookup.keys());
    released.delete(100101131);
    const offers = [{ skillId: 200351, hint: 2 }];
    const owned = [200352];

    const expanded = offersWithEvolutions({ offers, owned, skillLookup, released, cardId: 100101 });
    const { purchases } = offerPurchases(expanded, owned, skillLookup);

    expect(purchases).toMatchObject([
      { skills: [200351], cost: 136 },
      { skills: [100101111], cost: 0, requires: [0], excludes: [2] },
      { skills: [100101121], cost: 0, requires: [0], excludes: [1] }
    ]);
  });

  it('waits for a runner and skips an already owned evolution or a manual selection', () => {
    const setup = {
      offers: [{ skillId: 200351, hint: 0 }],
      owned: [],
      skillLookup: evoCatalog,
      released: new Set(evoCatalog.keys())
    };
    const manual = [...setup.offers, { skillId: evo.skill_id, hint: 0, locked: true }];

    const noRunner = offersWithEvolutions(setup);
    const owned = offersWithEvolutions({ ...setup, cardId: 100101, owned: [evo.skill_id] });
    const selected = offersWithEvolutions({ ...setup, cardId: 100101, offers: manual });

    expect(noRunner).toEqual(setup.offers);
    expect(owned).toEqual(setup.offers);
    expect(selected).toEqual(manual);
  });

  it('auto-adds prerequisites and matching card evolutions, syncs white ○/◎ hints, and tracks implied locks', () => {
    const selected = addOfferWithPrerequisites({
      offers: [],
      skillId: 200351,
      skillLookup: evoCatalog
    });

    const withGold = offersWithEvolutions({
      offers: selected,
      owned: [],
      skillLookup: evoCatalog,
      released: new Set(evoCatalog.keys()),
      cardId: 100101
    });

    expect(withGold.map((offer) => offer.skillId)).toEqual([200352, 200351, 100101111]);

    // Adding ◎ auto-adds ○, and changing hint on either syncs both.
    const withDoubleCircle = addOfferWithPrerequisites({
      offers: [],
      skillId: 200011,
      owned: [],
      skillLookup: evoCatalog
    });
    expect(withDoubleCircle).toEqual([
      { skillId: 200012, hint: 0 },
      { skillId: 200011, hint: 0 }
    ]);

    const hinted = setOfferHint({
      offers: withDoubleCircle,
      skillId: 200011,
      hint: 4,
      skillLookup: evoCatalog
    });
    expect(hinted).toEqual([
      { skillId: 200012, hint: 4 },
      { skillId: 200011, hint: 4 }
    ]);

    // Adding ◎ after ○ already has a hint inherits ○'s hint level.
    const inheritedHint = addOfferWithPrerequisites({
      offers: [{ skillId: 200012, hint: 3 }],
      skillId: 200011,
      owned: [],
      skillLookup: evoCatalog
    });
    expect(inheritedHint).toEqual([
      { skillId: 200012, hint: 3 },
      { skillId: 200011, hint: 3 }
    ]);

    // Removing the gold also removes an evo that directly evolves from it, leaving the white behind.
    const afterRemovingGold = removeOffer({
      offers: withGold,
      skillId: 200351,
      skillLookup: evoCatalog
    });
    expect(afterRemovingGold.map((offer) => offer.skillId)).toEqual([200352]);

    // Locking an evo marks its required gold and white as implicitly locked by it.
    const lockedTree = offerPurchases(
      withGold.map((offer) => (offer.skillId === 100101111 ? { ...offer, locked: true } : offer)),
      [],
      evoCatalog
    );
    expect(implicitlyLockedBy(lockedTree.priced)).toEqual(
      new Map([
        [200351, 'Gluttonous Ruler'],
        [200352, 'Gluttonous Ruler']
      ])
    );
  });
});
