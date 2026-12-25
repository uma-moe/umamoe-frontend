import { describe, expect, it } from 'vitest';
import { setupResourceFixtures } from '../../../../../tests/fixtures/resource-setup';
import { VeteranAffinityEngine } from '@/lib/veterans/affinity/affinity-engine';
import { computeSetupTargetCoverage } from '../setup/setup-coverage';
import {
  evaluateCandidate,
  summarizeParentBranch,
  type LineageBranchSummary,
  type LineageCandidate
} from '../setup/setup-parent-lineage';
import { pairPreview } from './parent-candidates';
import { availableParentSkills, parentFit } from './parent-fit';
import { parentPin } from './parent-pins';
import { companionParents } from './parent-sources';

setupResourceFixtures();

const engine = new VeteranAffinityEngine({
  chars: [1001, 1002, 1003, 1004],
  aff2: Array(16).fill(10),
  aff3: Array(64).fill(10)
});

function veterans() {
  const [first, second, alternate] = companionParents(
    {
      veterans: [
        {
          trained_chara_id: 1,
          card_id: 100201,
          factors: [2016003, 2000102, 10020102],
          succession_chara_array: [
            { position_id: 10, card_id: 100401, factor_id_array: [10040103, 1001002] }
          ]
        },
        { trained_chara_id: 2, card_id: 100301, factors: [2016001, 2016102] },
        { trained_chara_id: 3, card_id: 100302, factors: [2016103, 2016202, 2000203, 2000302] }
      ]
    },
    'test'
  ).map((veteran) => summarizeParentBranch(veteran));

  if (!first || !second || !alternate) throw new Error('Expected three eligible veterans');

  return { first, second, alternate };
}

function pair(parentOne: LineageBranchSummary, parentTwo: LineageBranchSummary) {
  return evaluateCandidate({
    mode: 'local-pairs',
    goal: 'run',
    traineeCardId: 100101,
    parentOne,
    parentTwo,
    affinity: { engine, g1SaddleGroups: new Map() },
    targets: {
      priority: 'balanced',
      blue: [],
      pink: [],
      white: [201610, 201620, 201630, 200030, 100100],
      skillWhite: [201600, 200010, 200020],
      green: [1002010, 1004010]
    }
  });
}

function comparison() {
  const { first, second, alternate } = veterans();
  const coverage = computeSetupTargetCoverage({
    coreSkillIds: [1],
    bonusSkillIds: [2, 3],
    whiteFactorIds: [201610, 201620, 201630, 200030, 100100],
    slot1: parentPin(alternate, String),
    slot2: null,
    deckSlots: [{ role: 'train', kind: 'speed', supportCardId: 30028, substitutes: [], why: null }],
    supportCardHintSkills: new Map([[30028, [2, 3]]]),
    skillCatalog: new Map([
      [1, { skill_id: 1, name: 'Groundwork', rarity: 1, icon: '' }],
      [2, { skill_id: 2, name: 'Right-Handed ◎', rarity: 1, icon: '' }],
      [3, { skill_id: 3, name: 'Left-Handed ○', rarity: 1, icon: '' }]
    ])
  });

  return { candidate: pair(first, second), coverage };
}

describe('parent fit', () => {
  it('leads with Core gains and a missing skill available on another pair', () => {
    const { first, second, alternate } = veterans();
    const candidate = pair(first, second);
    const alternatives = availableParentSkills([candidate, pair(first, alternate)]);
    const coverage = computeSetupTargetCoverage({
      coreSkillIds: [1, 2, 3],
      bonusSkillIds: [4],
      whiteFactorIds: [],
      slot1: null,
      slot2: null,
      deckSlots: [],
      supportCardHintSkills: null,
      skillCatalog: new Map([
        [1, { skill_id: 1, name: 'Sympathy', rarity: 1, icon: '' }],
        [2, { skill_id: 2, name: 'Shake It Out', rarity: 1, icon: '' }],
        [3, { skill_id: 3, name: 'Tail Held High', rarity: 1, icon: '' }],
        [4, { skill_id: 4, name: 'Groundwork', rarity: 1, icon: '' }]
      ])
    });

    const fit = parentFit({
      candidate,
      mode: 'pairs',
      coverage,
      alternatives,
      missingPartner: false
    });

    expect(fit.projected).toBe(2);
    expect(fit.missingCore).toBe(2);
    expect(fit.gained.map((spark) => spark.name)).toEqual(['Tail Held High', 'Groundwork']);
    expect(fit.missing.map((skill) => skill.label)).toEqual(['Shake It Out', 'Sympathy']);
  });

  it('leaves gold skills out because parents cannot give them', () => {
    const { first, second } = veterans();
    const coverage = computeSetupTargetCoverage({
      coreSkillIds: [1, 2],
      bonusSkillIds: [3],
      whiteFactorIds: [],
      slot1: null,
      slot2: null,
      deckSlots: [],
      supportCardHintSkills: null,
      skillCatalog: new Map([
        [1, { skill_id: 1, name: 'In Body and Mind', rarity: 2, icon: '' }],
        [2, { skill_id: 2, name: 'Sympathy', rarity: 1, icon: '' }],
        [3, { skill_id: 3, name: 'Groundwork', rarity: 1, icon: '' }]
      ])
    });

    const fit = parentFit({
      candidate: pair(first, second),
      mode: 'pairs',
      coverage,
      missingPartner: false
    });

    expect(coverage.uncoveredItems.map((item) => item.label)).toContain('In Body and Mind');
    expect(fit.missing.map((skill) => skill.label)).toEqual(['Sympathy']);
    expect(fit.missingCore).toBe(1);
    expect(fit.projected).toBe(1);
  });

  it('counts shared skills once and distinguishes retained, gained, lost and missing sources', () => {
    const { candidate, coverage } = comparison();

    const fit = parentFit({ candidate, mode: 'pairs', coverage, missingPartner: false });

    expect(coverage.totalCount).toBe(7);
    expect(coverage.coveredCount).toBe(5);
    expect(fit.projected).toBe(4);
    expect(fit.gained).toMatchObject([{ name: 'Groundwork', stars: 4 }]);
    expect(fit.fromParents).toMatchObject([{ name: 'Tail Held High' }]);
    expect(fit.alsoInDeck).toMatchObject([{ name: 'Right-Handed ○' }]);
    expect(fit.lost).toMatchObject([{ label: 'Shake It Out' }, { label: 'Tokyo Racecourse ○' }]);
    expect(fit.missing).toMatchObject([{ label: 'Sympathy' }]);
  });

  it('keeps race whites outside skill coverage and requires direct parents to roll target uniques', () => {
    const { candidate, coverage } = comparison();

    const fit = parentFit({ candidate, mode: 'pairs', coverage, missingPartner: false });

    expect(fit.otherSparks).toMatchObject([{ name: 'Japanese Derby' }]);
    expect(fit.missingUniques).toMatchObject([{ factorId: 1004010, stars: 3, directStars: 0 }]);
  });

  it.each([
    { source: 'deck', missingPartner: false, deckDataMissing: true },
    { source: 'partner', missingPartner: true, deckDataMissing: false }
  ])(
    'withholds predictions when the $source is unavailable',
    ({ missingPartner, deckDataMissing }) => {
      const { candidate, coverage } = comparison();

      const fit = parentFit({
        candidate,
        mode: 'slot1',
        coverage: { ...coverage, deckDataMissing },
        missingPartner
      });

      expect(fit.projected).toBeNull();
      expect(fit.gained).toEqual([]);
      expect(fit.lost).toEqual([]);
      expect(fit.missing).toEqual([]);
    }
  );

  it('can project a complete pair without claiming changes against an incomplete old pin', () => {
    const { candidate, coverage } = comparison();

    const fit = parentFit({
      candidate,
      mode: 'pairs',
      coverage: { ...coverage, parentDataMissing: true },
      missingPartner: false
    });

    expect(fit.projected).toBe(4);
    expect(fit.fromParents).toHaveLength(2);
    expect(fit.gained).toEqual([]);
    expect(fit.lost).toEqual([]);
  });
});

describe('ranked pair preview', () => {
  it('keeps the best owned ordering and prioritizes a different outfit before a repeated pair', () => {
    const { first, second, alternate } = veterans();
    const best = pair(first, second);
    const reversed = pair(second, first);
    const newOutfit = pair(first, alternate);

    const preview = pairPreview([best, reversed, newOutfit], 2);

    expect(preview).toEqual([best, newOutfit]);
  });

  it('fills remaining places with repeated pairs in their original rank order', () => {
    const { first, second, alternate } = veterans();
    const best = pair(first, second);
    const repeated = pair(second, first);
    const other = pair(first, alternate);
    const last = pair(alternate, first);

    const preview = pairPreview([best, repeated, other, last], 3);

    expect(preview).toEqual([best, other, repeated]);
  });

  it('distinguishes which outfit is borrowed in P2', () => {
    const { first, second, alternate } = veterans();
    const ranked: LineageCandidate[] = [
      { ...pair(first, second), mode: 'remote-borrow' },
      { ...pair(second, first), mode: 'remote-borrow' },
      { ...pair(first, alternate), mode: 'remote-borrow' }
    ];

    const preview = pairPreview(ranked, 2);

    expect(preview).toEqual([ranked[0], ranked[1]]);
  });
});
