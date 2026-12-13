import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FactorMetadata } from '@/lib/game-data/factors/factors';
import { loadFactors } from '@/lib/game-data/factors/factors';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type { SupportCardData } from '@/lib/game-data/support-cards/support-card-details';
import { emptyPlannerNodes, type PlannerPosition } from '@/lib/lineage/planner';
import type { VeteranRecord } from '@/lib/veterans/generated/veteran-record';
import { veteranRepository } from '@/lib/veterans/collection/veteran-repository';
import { activeWorkspaceId, setAccountWorkspaces } from '@/lib/workspaces/workspace-state';
import { companionRepository } from '@/pages/companion/companion-repository';
import {
  profileRepository,
  type ProfileResponse,
  type ProfileVeteran
} from '@/pages/profile/profile-repository';
import { authRepository } from '@/services/auth/auth-repository';
import { authUser } from '@/services/auth/auth-state';
import { resourceCache } from '@/services/resources/resource-cache';
import {
  GRANDMASTER_CARDS,
  GRANDMASTER_CARD_TYPES,
  matchGrandmasterCardToOwnedRoster
} from './grandmaster-cards-data';
import {
  LINEAGE_RAMP_STEPS,
  RACE_AND_SPARK_RULES,
  SCENARIO_PATH_GUIDES,
  SIDE_GRADE_AND_RENTAL_NOTES,
  TACHYON_UPGRADE_PRIORITIES,
  generationChancePct,
  recommendedRampStep,
  recommendedScenarioForState
} from './loop-guide-data';
import {
  computeAutoStage,
  computeInbreeding,
  computeLineageSkillCoverage,
  detectLineageDirtPinks,
  evaluateVeteranLoopFit,
  isDirtPinkSpark,
  loadSyncedCompanionData,
  resolveSyncedAccountId,
  summarizeLoopStage
} from './loop-progress';
import {
  LOOP_SKILLS,
  LOOP_SKILL_INFO_NOTES,
  defaultPinnedSkillIdsForStyle,
  isCoreSkillForStyle,
  loopSkillsForStyle,
  matchSkillInCatalog
} from './loop-skills-data';
import {
  clearLoopPlanState,
  defaultLoopPlanState,
  loadLoopPlanState,
  normalizeLoopPlanState,
  saveLoopPlanState
} from './loop-storage';
import {
  ANCESTOR_COVERAGE_POSITIONS,
  DIRT_PINK_FACTOR_ID,
  GRANDPARENT_POSITIONS,
  LOOP_STATE_STORAGE_KEY,
  type GrandmasterCardLB,
  type GrandmasterCardType,
  type LoopPlanState
} from './loop-types';

const GRANDMASTER_CSV_PATH = join(
  homedir(),
  'Downloads',
  'Loopacord _ Independent Training Research - Grandmaster Card Data.csv'
);

function parseRfc4180Csv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index]!;
    if (inQuotes) {
      if (ch === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      continue;
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

function parseDiamondLb(token: string): GrandmasterCardLB {
  const filled = [...token.trim()].filter((ch) => ch === '◆').length;
  return Math.max(0, Math.min(4, filled)) as GrandmasterCardLB;
}

function makeVeteran(overrides: Partial<ProfileVeteran> = {}): ProfileVeteran {
  return {
    id: 1,
    member_id: null,
    distance_type: 2,
    card_id: 100101,
    running_style: 1,
    speed: 1200,
    stamina: 800,
    power: 900,
    guts: 600,
    wiz: 900,
    rank_score: 18500,
    inheritance: {
      blue_sparks: [],
      pink_sparks: [],
      green_sparks: [],
      white_sparks: [],
      blue_stars_sum: 3,
      pink_stars_sum: 3,
      green_stars_sum: 2,
      white_stars_sum: 6
    },
    ...overrides
  };
}

function makeVeteranRecord(recordId: string, cardId: number, trainedCharaId = 5001): VeteranRecord {
  return {
    schemaVersion: 1,
    recordId,
    trainedCharaId,
    cardId,
    rankScore: 18500,
    stats: {
      speed: 1200,
      stamina: 800,
      power: 900,
      guts: 600,
      wisdom: 900
    },
    skills: [],
    factors: [{ id: 201600, level: 3 }],
    parents: []
  };
}

function makeSupportCard(overrides: Partial<SupportCardData> = {}): SupportCardData {
  return {
    id: '30001',
    name: 'Eishin Flash',
    rarity: 3,
    type: 'speed',
    release_date: '2021-01-01',
    isReleased_en: true,
    cardName: 'Eishin Flash',
    ...overrides
  };
}

describe('Loop Planner domain math and guide datasets', () => {
  it('computes generationChancePct across 0/6 to 6/6 for White, Double Circle, and Gold', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map((count) => generationChancePct('white', count))).toEqual([
      20, 22, 24.2, 26.6, 29.3, 32.2, 35.4
    ]);

    expect(
      [0, 1, 2, 3, 4, 5, 6].map((count) => generationChancePct('double-circle', count))
    ).toEqual([25, 27.5, 30.3, 33.3, 36.6, 40.3, 44.3]);

    expect([0, 1, 2, 3, 4, 5, 6].map((count) => generationChancePct('gold', count))).toEqual([
      40, 44, 48.4, 53.2, 58.6, 64.4, 70.9
    ]);

    expect(generationChancePct('white', -3)).toBe(20);
    expect(generationChancePct('gold', 12)).toBe(70.9);
    expect(generationChancePct('double-circle', 3.9)).toBe(33.3);
  });

  it('covers 0/6 to 6/6 ramp steps, all 4 scenarios, and auto scenario selection', () => {
    expect(LINEAGE_RAMP_STEPS.map((step) => step.stage)).toEqual([0, 3, 4, 5, 6]);
    expect(recommendedRampStep(0).id).toBe('step-0-ura-seed');
    expect(recommendedRampStep(2).id).toBe('step-0-ura-seed');
    expect(recommendedRampStep(3).id).toBe('step-1-three-sixth');
    expect(recommendedRampStep(4).id).toBe('step-2-four-sixth');
    expect(recommendedRampStep(5).id).toBe('step-3-five-sixth');
    expect(recommendedRampStep(6).id).toBe('step-4-six-sixth');

    expect(SCENARIO_PATH_GUIDES.map((guide) => guide.id)).toEqual([
      'ura',
      'unity',
      'trackblazer',
      'grand-concert'
    ]);
    expect(recommendedScenarioForState('front', 'manual', 0).id).toBe('ura');
    expect(recommendedScenarioForState('non-front', 'independent', 2).id).toBe('ura');
    expect(recommendedScenarioForState('front', 'independent', 3).id).toBe('unity');
    expect(recommendedScenarioForState('front', 'independent', 4).id).toBe('unity');
    expect(recommendedScenarioForState('front', 'independent', 5).id).toBe('grand-concert');
    expect(recommendedScenarioForState('non-front', 'independent', 3).id).toBe('grand-concert');
    expect(recommendedScenarioForState('non-front', 'manual', 6).id).toBe('trackblazer');
    expect(recommendedScenarioForState('non-front', 'manual', 4).id).toBe('unity');
    expect(recommendedScenarioForState('front', 'manual', 0, 'grand-concert').id).toBe(
      'grand-concert'
    );

    expect(TACHYON_UPGRADE_PRIORITIES.map((item) => item.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(RACE_AND_SPARK_RULES.map((rule) => rule.id)).toEqual([
      'g1-rotation',
      'uma-inbreeding',
      'dirt-pinks',
      'plus-vs-non-plus',
      'tachyon-spark-research'
    ]);
    expect(SIDE_GRADE_AND_RENTAL_NOTES.map((rule) => rule.id)).toEqual([
      'side-grade-rule',
      'rental-skip-risk'
    ]);
  });
});

describe('Grandmaster card dataset and owned roster matching', () => {
  it('contains all 102 valid entries with exact type counts and zero template rows', () => {
    expect(GRANDMASTER_CARDS).toHaveLength(102);
    expect(new Set(GRANDMASTER_CARDS.map((card) => card.id)).size).toBe(102);

    const countsByType = new Map<GrandmasterCardType, number>();
    for (const type of GRANDMASTER_CARD_TYPES) countsByType.set(type, 0);
    for (const card of GRANDMASTER_CARDS) {
      countsByType.set(card.textType, (countsByType.get(card.textType) ?? 0) + 1);
      expect(card.score).toBeGreaterThan(0);
      expect(card.totalCardStat).toBeGreaterThan(0);
    }

    expect(Object.fromEntries(countsByType)).toEqual({
      Speed: 35,
      Power: 18,
      Stamina: 13,
      Guts: 8,
      Friend: 18,
      Group: 10
    });
  });

  it('handles Yaeno Muteki trailing dash, Haru Urara zeroed hints, and duplicate Eishin Flash Speed cards', () => {
    const yaeno0Lb = GRANDMASTER_CARDS.find((card) => card.id === 'Power:Yaeno Muteki:0:Generic');
    expect(yaeno0Lb).toEqual({
      id: 'Power:Yaeno Muteki:0:Generic',
      cardName: 'Yaeno Muteki',
      textType: 'Power',
      lb: 0,
      lbLabel: '0LB',
      score: 1.76,
      totalCardStat: 178,
      estimatedSpYield: 317,
      specializations: ['Generic'],
      stats: { speed: 23, stamina: 46, power: 63, guts: 23, wit: 23, sp: 130 },
      raceBonus: 0,
      averageHintValue: 156,
      hintLevel: 2,
      frequency: 40,
      hintsPerRun: 4
    });

    const haruUrara = GRANDMASTER_CARDS.find((card) => card.id === 'Guts:Haru Urara:4:None');
    expect(haruUrara).toEqual({
      id: 'Guts:Haru Urara:4:None',
      cardName: 'Haru Urara',
      textType: 'Guts',
      lb: 4,
      lbLabel: 'MLB',
      score: 2.56,
      totalCardStat: 269,
      estimatedSpYield: 361,
      specializations: ['None'],
      stats: { speed: 53, stamina: 24, power: 49, guts: 119, wit: 24, sp: 235 },
      raceBonus: 10,
      averageHintValue: 0,
      hintLevel: 0,
      frequency: 0,
      hintsPerRun: 0
    });

    const eishinMediumLate = GRANDMASTER_CARDS.find(
      (card) => card.id === 'Speed:Eishin Flash:4:Medium/Late'
    );
    const eishinLate = GRANDMASTER_CARDS.find((card) => card.id === 'Speed:Eishin Flash:4:Late');
    expect(eishinMediumLate?.specializations).toEqual(['Medium', 'Late']);
    expect(eishinMediumLate?.score).toBe(2.27);
    expect(eishinLate?.specializations).toEqual(['Late']);
    expect(eishinLate?.score).toBe(2.07);
    expect(eishinMediumLate?.id).not.toBe(eishinLate?.id);
  });

  it('cross-checks all 102 entries against the source Grandmaster Card Data CSV when present', () => {
    if (!existsSync(GRANDMASTER_CSV_PATH)) return;

    const rows = parseRfc4180Csv(readFileSync(GRANDMASTER_CSV_PATH, 'utf8'));
    const validRows = rows.slice(1).filter((row) => Boolean(row[3]?.trim()));
    expect(validRows).toHaveLength(102);

    const lbLabels = ['0LB', '1LB', '2LB', '3LB', 'MLB'] as const;
    validRows.forEach((row, index) => {
      const lb = parseDiamondLb(row[2] ?? '');
      const specializations = (row[7] ?? '')
        .split(/\r?\n/)
        .map((part) => part.trim())
        .filter(Boolean);
      const cardName = (row[3] ?? '').trim();
      const textType = (row[21] ?? '').trim() as GrandmasterCardType;
      const expectedId = `${textType}:${cardName}:${lb}:${specializations.join('/')}`;

      expect(GRANDMASTER_CARDS[index]).toEqual({
        id: expectedId,
        cardName,
        textType,
        lb,
        lbLabel: lbLabels[lb],
        score: Number(row[4]),
        totalCardStat: Number(row[5]),
        estimatedSpYield: Number(row[6]),
        specializations,
        stats: {
          speed: Number(row[9]),
          stamina: Number(row[10]),
          power: Number(row[11]),
          guts: Number(row[12]),
          wit: Number(row[13]),
          sp: Number(row[14])
        },
        raceBonus: Number(row[15]),
        averageHintValue: Number(row[16]),
        hintLevel: Number(row[17]),
        frequency: Number(row[18]),
        hintsPerRun: Number(row[19])
      });
    });
  });

  it('matches Grandmaster cards to owned roster and flags ambiguous multi-variant matches', () => {
    const eishinMlb = GRANDMASTER_CARDS.find(
      (card) => card.id === 'Speed:Eishin Flash:4:Medium/Late'
    )!;
    const eishin3Lb = GRANDMASTER_CARDS.find(
      (card) => card.id === 'Speed:Eishin Flash:3:Medium/Late'
    )!;
    const yaenoPower = GRANDMASTER_CARDS.find(
      (card) => card.id === 'Power:Yaeno Muteki:4:Generic'
    )!;

    const supportCards: SupportCardData[] = [
      makeSupportCard({ id: '20010', name: 'Eishin Flash', type: 'speed', rarity: 2 }),
      makeSupportCard({ id: '30010', name: 'Eishin Flash', type: 'speed', rarity: 3 }),
      makeSupportCard({ id: '30055', name: 'Yaeno Muteki', type: 'guts', rarity: 3 })
    ];

    const singleOwned = new Map<number, number>([[20010, 4]]);
    expect(matchGrandmasterCardToOwnedRoster(eishinMlb, supportCards, singleOwned)).toEqual({
      matched: true,
      exactLbMatch: true,
      ambiguousMatch: false,
      matchedSupportCardIds: [20010],
      preferredSupportCardId: 20010,
      bestOwnedLimitBreak: 4
    });

    const multiOwned = new Map<number, number>([
      [20010, 4],
      [30010, 3]
    ]);
    expect(matchGrandmasterCardToOwnedRoster(eishin3Lb, supportCards, multiOwned)).toEqual({
      matched: true,
      exactLbMatch: true,
      ambiguousMatch: true,
      matchedSupportCardIds: [30010, 20010],
      preferredSupportCardId: 30010,
      bestOwnedLimitBreak: 4
    });

    const lowerLbOwned = new Map<number, number>([[30010, 1]]);
    expect(matchGrandmasterCardToOwnedRoster(eishinMlb, supportCards, lowerLbOwned)).toEqual({
      matched: true,
      exactLbMatch: false,
      ambiguousMatch: false,
      matchedSupportCardIds: [30010],
      preferredSupportCardId: 30010,
      bestOwnedLimitBreak: 1
    });

    expect(
      matchGrandmasterCardToOwnedRoster(yaenoPower, supportCards, new Map([[30055, 4]]))
    ).toEqual({
      matched: false,
      exactLbMatch: false,
      ambiguousMatch: false,
      matchedSupportCardIds: [],
      preferredSupportCardId: null,
      bestOwnedLimitBreak: null
    });
  });
});

describe('Loop target skills, info notes, and catalog matching', () => {
  it('covers required Front and Non-Front loop skills and info notes', () => {
    const byName = new Map(LOOP_SKILLS.map((skill) => [skill.name, skill]));

    const expectedNames = [
      'Groundwork',
      'Early Lead',
      'Taking the Lead',
      'Dodging Danger',
      'Prudent Positioning',
      'Ignited Spirit WIT',
      'Racing Spirit Stamina',
      'Uma Stan',
      'Nimble Navigator',
      'No Stopping Me!',
      'Racing Spirit Power',
      'Restraint',
      'Straightaway Spurt',
      'Head-On',
      'Full Throttle',
      'Tail Held High',
      'Ramp Up',
      "It's On!"
    ];

    for (const name of expectedNames) {
      expect(byName.has(name)).toBe(true);
    }

    expect(byName.get('Dodging Danger')?.comboGroup).toBe('Lane Combo');
    expect(byName.get('Prudent Positioning')?.comboGroup).toBe('Lane Combo');
    expect(byName.get('Ignited Spirit WIT')?.comboGroup).toBe('Lane Combo');
    expect(byName.get('Ignited Spirit WIT')?.hasPlusVariant).toBe(true);
    expect(byName.get('Tail Held High')?.comboGroup).toBe('Tail Combo');
    expect(byName.get('Early Lead')?.goldVariantName).toBe('Taking the Lead');
    expect(byName.get('Taking the Lead')?.baseSparkName).toBe('Early Lead');
    expect(byName.get('Nimble Navigator')?.goldVariantName).toBe('No Stopping Me!');
    expect(byName.get('No Stopping Me!')?.baseSparkName).toBe('Nimble Navigator');
    expect(byName.get('Ramp Up')?.goldVariantName).toBe("It's On!");
    expect(byName.get("It's On!")?.baseSparkName).toBe('Ramp Up');
    expect(byName.get('Restraint')?.factorId).toBe(202160);

    expect(LOOP_SKILL_INFO_NOTES.map((note) => note.id)).toEqual([
      'generic-over-style',
      'tiers-unordered',
      'future-anniversary-shifts',
      'gametora-datamine-caveat'
    ]);

    const straightawaySpurt = byName.get('Straightaway Spurt')!;
    expect(isCoreSkillForStyle(straightawaySpurt, 'end')).toBe(true);
    expect(isCoreSkillForStyle(straightawaySpurt, 'non-front')).toBe(false);
    expect(defaultPinnedSkillIdsForStyle('front')).toEqual([
      'groundwork',
      'early-lead',
      'dodging-danger',
      'prudent-positioning',
      'ignited-spirit-wit',
      'racing-spirit-stamina'
    ]);
    expect(loopSkillsForStyle('non-front')[0]?.priority).toBe('core');
  });

  it('resolves catalog factor IDs and icons while remaining safe without catalog data', () => {
    const groundwork = LOOP_SKILLS.find((skill) => skill.id === 'groundwork')!;
    const noStoppingMe = LOOP_SKILLS.find((skill) => skill.id === 'no-stopping-me')!;

    expect(matchSkillInCatalog(groundwork)).toEqual({
      skill: groundwork,
      factorId: 201600,
      baseFactorId: 201600,
      skillId: null,
      icon: undefined,
      releasedInCatalog: false
    });

    const factorCatalog = new Map<number, FactorMetadata>([
      [201600, { id: '201600', text: 'Groundwork', type: 3 }],
      [200490, { id: '200490', text: 'Nimble Navigator', type: 3 }]
    ]);
    const skillsMap = new Map<number, SkillData>([
      [
        901600,
        {
          skill_id: 901600,
          name: 'Groundwork',
          icon: 'utx_ico_skill_900',
          inherited: true
        } as SkillData
      ],
      [
        20160,
        {
          skill_id: 20160,
          name: 'Groundwork',
          icon: 'utx_ico_skill_10011',
          inherited: false
        } as SkillData
      ],
      [
        20049,
        {
          skill_id: 20049,
          name: 'Nimble Navigator',
          icon: 'utx_ico_skill_10021',
          inherited: false
        } as SkillData
      ]
    ]);

    const matchedGroundwork = matchSkillInCatalog(groundwork, factorCatalog, skillsMap);
    expect(matchedGroundwork.factorId).toBe(201600);
    expect(matchedGroundwork.skillId).toBe(20160);
    expect(matchedGroundwork.icon).toContain('10011');
    expect(matchedGroundwork.releasedInCatalog).toBe(true);

    const matchedGold = matchSkillInCatalog(noStoppingMe, factorCatalog, skillsMap);
    expect(matchedGold.baseFactorId).toBe(200490);
    expect(matchedGold.skillId).toBe(20049);
    expect(matchedGold.releasedInCatalog).toBe(true);
  });
});

describe('Lineage coverage engine, inbreeding, and Dirt Pinks', () => {
  it('counts 0/6..6/6 across parent and grandparent slots only, tracks plus separately, and maps Gold to base spark', () => {
    const nodes = emptyPlannerNodes();
    const ignitedWit = { factorId: 210050, name: 'Ignited Spirit WIT', type: 4, level: 2 };
    const ignitedWitPlus = { factorId: 210099, name: 'Ignited Spirit WIT+', type: 4, level: 2 };
    const nimble = { factorId: 200490, name: 'Nimble Navigator', type: 3, level: 1 };

    nodes.target.sparks = [ignitedWit, nimble];
    nodes['p1-1-1'].sparks = [ignitedWit, nimble];
    nodes['p2-2-2'].sparks = [ignitedWit, nimble];

    const excludedOnlyCoverage = computeLineageSkillCoverage(nodes);
    expect(excludedOnlyCoverage.find((entry) => entry.skillId === 'ignited-spirit-wit')).toEqual({
      skillId: 'ignited-spirit-wit',
      lineageCount: 0,
      plusCount: 0,
      hasPlusWarning: false,
      generationChancePct: 20
    });

    for (const position of ANCESTOR_COVERAGE_POSITIONS) {
      nodes[position].sparks = [nimble, nimble];
    }
    nodes.p1.sparks.push(ignitedWit, ignitedWitPlus);
    nodes.p2.sparks.push(ignitedWitPlus);
    nodes['p1-1'].sparks.push(ignitedWit);

    const populatedCoverage = computeLineageSkillCoverage(nodes);
    expect(populatedCoverage.find((entry) => entry.skillId === 'ignited-spirit-wit')).toEqual({
      skillId: 'ignited-spirit-wit',
      lineageCount: 2,
      plusCount: 2,
      hasPlusWarning: true,
      generationChancePct: 24.2
    });
    expect(populatedCoverage.find((entry) => entry.skillId === 'nimble-navigator')).toEqual({
      skillId: 'nimble-navigator',
      lineageCount: 6,
      plusCount: 0,
      hasPlusWarning: false,
      generationChancePct: 35.4
    });
    expect(populatedCoverage.find((entry) => entry.skillId === 'no-stopping-me')).toEqual({
      skillId: 'no-stopping-me',
      lineageCount: 6,
      plusCount: 0,
      hasPlusWarning: false,
      generationChancePct: 70.9
    });
  });

  it('computes inbreeding across grandparent slots only and detects Dirt Pinks across ancestors', () => {
    const nodes = emptyPlannerNodes();
    expect(computeInbreeding(nodes)).toEqual({ count: 0, status: 'ideal' });

    nodes.target.characterId = 100101;
    nodes.p1.characterId = 100102;
    nodes['p1-1-1'].characterId = 100103;
    nodes['p1-1'].characterId = 100201;
    nodes['p1-2'].characterId = 100301;
    nodes['p2-1'].characterId = 100401;
    nodes['p2-2'].characterId = 100501;
    expect(computeInbreeding(nodes)).toEqual({ count: 0, status: 'ideal' });

    nodes['p1-2'].characterId = 100102;
    expect(computeInbreeding(nodes)).toEqual({ count: 1, status: 'acceptable' });

    nodes['p2-1'].characterId = 1001;
    expect(computeInbreeding(nodes)).toEqual({ count: 2, status: 'warning' });
    expect(GRANDPARENT_POSITIONS).toEqual(['p1-1', 'p1-2', 'p2-1', 'p2-2']);

    const dirtById = { factorId: DIRT_PINK_FACTOR_ID, name: 'Dirt', type: 1, level: 2 };
    const dirtByName = { factorId: 999, name: 'dirt', type: 1, level: 1 };
    const turfPink = { factorId: 110, name: 'Turf', type: 1, level: 3 };
    const fakeDirtWhite = { factorId: DIRT_PINK_FACTOR_ID, name: 'Dirt', type: 3, level: 3 };

    expect(isDirtPinkSpark(dirtById)).toBe(true);
    expect(isDirtPinkSpark(dirtByName)).toBe(true);
    expect(isDirtPinkSpark(turfPink)).toBe(false);
    expect(isDirtPinkSpark(fakeDirtWhite)).toBe(false);

    nodes.target.sparks = [dirtById];
    nodes.p2.sparks = [dirtById, turfPink];
    nodes['p2-2-1'].sparks = [dirtByName, fakeDirtWhite];

    expect(detectLineageDirtPinks(nodes)).toEqual({
      hasAny: true,
      positions: ['p2', 'p2-2-1'],
      totalStars: 3
    });
  });
});

describe('Auto stage, veteran loop fit, companion sync fallback, and localStorage persistence', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    authUser.set(null);
    setAccountWorkspaces([]);
    activeWorkspaceId.set('local');
    clearLoopPlanState();
  });

  it('computes auto stage from active style core skills and summarizes bottlenecks', () => {
    const nodes = emptyPlannerNodes();
    const coreFrontIds = new Set(defaultPinnedSkillIdsForStyle('front'));
    for (const position of ['p1', 'p2', 'p1-1', 'p1-2', 'p2-1'] as PlannerPosition[]) {
      nodes[position].characterId = 100201;
      nodes[position].sparks = LOOP_SKILLS.filter((skill) => coreFrontIds.has(skill.id)).map(
        (skill, index) => ({
          factorId: skill.factorId ?? 990000 + index,
          name: skill.name,
          type: skill.sourceType === 'scenario' ? 4 : 3,
          level: 2
        })
      );
    }
    nodes['p1-2'].sparks = nodes['p1-2'].sparks.filter(
      (spark) => spark.name !== 'Ignited Spirit WIT'
    );

    const coverage = computeLineageSkillCoverage(nodes);
    expect(computeAutoStage(coverage, 'front')).toBe(4);

    const summaryAuto = summarizeLoopStage(nodes, coverage, {
      styleGoal: 'front',
      stageMode: 'auto',
      manualStage: 1
    });
    expect(summaryAuto.autoStage).toBe(4);
    expect(summaryAuto.effectiveStage).toBe(4);
    expect(summaryAuto.bottleneckSkillId).toBe('ignited-spirit-wit');
    expect(summaryAuto.bottleneckSkillName).toBe('Ignited Spirit WIT');
    expect(summaryAuto.hasAnyAncestor).toBe(true);

    const summaryManual = summarizeLoopStage(nodes, coverage, {
      styleGoal: 'front',
      stageMode: 'manual',
      manualStage: 2
    });
    expect(summaryManual.effectiveStage).toBe(2);
    expect(summaryManual.autoStage).toBe(4);
  });

  it('evaluates veteran loop fit, Dirt Pinks, plus penalties, and Agnes Tachyon GP/GGP candidacy', async () => {
    vi.spyOn(resourceCache, 'load').mockResolvedValue([
      { id: '10', text: 'Speed', type: 0 },
      { id: '110', text: 'Turf', type: 1 },
      { id: '120', text: 'Dirt', type: 1 },
      { id: '201600', text: 'Groundwork', type: 3 },
      { id: '201590', text: 'Uma Stan', type: 3 },
      { id: '210050', text: 'Ignited Spirit WIT', type: 4 },
      { id: '210099', text: 'Ignited Spirit WIT+', type: 4 }
    ]);
    await loadFactors(true);

    const candidateVeteran = makeVeteran({
      id: 'vet-tachyon',
      factor_info_array: [
        { factor_id: 10, level: 2 },
        { factor_id: 120, level: 2 },
        { factor_id: 201600, level: 3 },
        { factor_id: 201590, level: 2 }
      ],
      succession_chara_array: [
        {
          position_id: 10,
          card_id: 100201,
          rank: 10,
          rarity: 3,
          talent_level: 3,
          factor_id_array: [2016003, 2100992]
        },
        {
          position_id: 20,
          card_id: 100301,
          rank: 10,
          rarity: 3,
          talent_level: 3,
          factor_id_array: [1201]
        }
      ]
    });

    const fit = evaluateVeteranLoopFit(candidateVeteran);
    expect(fit.matchedSkillIds).toEqual(['groundwork', 'uma-stan']);
    expect(fit.matchedWhiteCount).toBe(2);
    expect(fit.totalWhiteLineageCopies).toBe(3);
    expect(fit.plusVariantSkillIds).toEqual(['ignited-spirit-wit']);
    expect(fit.hasDirtPink).toBe(true);
    expect(fit.dirtPinkStars).toBe(3);
    expect(fit.blueStars).toBe(2);
    expect(fit.pinkStars).toBe(2);
    expect(fit.tachyonCandidate).toBe(true);
    expect(fit.tachyonReason).toContain('Agnes Tachyon');
    expect(fit.score).toBe(3 * 10 + 2 * 15 + (12 + 3 * 2) + 8 - 4);

    const maxedVeteran = makeVeteran({
      id: 'vet-maxed',
      factor_info_array: [
        { factor_id: 10, level: 3 },
        { factor_id: 110, level: 3 },
        { factor_id: 201600, level: 3 },
        { factor_id: 201590, level: 3 }
      ]
    });
    const maxedFit = evaluateVeteranLoopFit(maxedVeteran);
    expect(maxedFit.tachyonCandidate).toBe(false);
    expect(maxedFit.tachyonReason).toBeNull();
  });

  it('deduplicates gold-alias target skills by canonical white spark when evaluating veteran loop fit', async () => {
    vi.spyOn(resourceCache, 'load').mockResolvedValue([
      { id: '10', text: 'Speed', type: 0 },
      { id: '110', text: 'Turf', type: 1 },
      { id: '200460', text: 'Ramp Up', type: 3 },
      { id: '200490', text: 'Nimble Navigator', type: 3 },
      { id: '200530', text: 'Early Lead', type: 3 }
    ]);
    await loadFactors(true);

    const nimbleOnlyVeteran = makeVeteran({
      id: 'vet-nimble-only',
      factor_info_array: [
        { factor_id: 10, level: 2 },
        { factor_id: 110, level: 2 },
        { factor_id: 200490, level: 2 }
      ]
    });
    const nimbleFit = evaluateVeteranLoopFit(nimbleOnlyVeteran, loopSkillsForStyle('non-front'));
    expect(nimbleFit.matchedSkillIds).toEqual(['nimble-navigator']);
    expect(nimbleFit.matchedWhiteCount).toBe(1);
    expect(nimbleFit.totalWhiteLineageCopies).toBe(1);
    expect(nimbleFit.tachyonCandidate).toBe(false);

    const rampUpOnlyVeteran = makeVeteran({
      id: 'vet-ramp-up-only',
      factor_info_array: [
        { factor_id: 10, level: 2 },
        { factor_id: 110, level: 2 },
        { factor_id: 200460, level: 2 }
      ]
    });
    const rampUpFit = evaluateVeteranLoopFit(rampUpOnlyVeteran, loopSkillsForStyle('non-front'));
    expect(rampUpFit.matchedSkillIds).toEqual(['ramp-up']);
    expect(rampUpFit.matchedWhiteCount).toBe(1);
    expect(rampUpFit.totalWhiteLineageCopies).toBe(1);
    expect(rampUpFit.tachyonCandidate).toBe(false);

    const goldFirstOrder = [
      LOOP_SKILLS.find((skill) => skill.id === 'its-on')!,
      LOOP_SKILLS.find((skill) => skill.id === 'ramp-up')!
    ];
    const goldFirstFit = evaluateVeteranLoopFit(rampUpOnlyVeteran, goldFirstOrder);
    expect(goldFirstFit.matchedSkillIds).toEqual(['ramp-up']);
    expect(goldFirstFit.matchedWhiteCount).toBe(1);

    const earlyLeadOnlyVeteran = makeVeteran({
      id: 'vet-early-lead-only',
      factor_info_array: [
        { factor_id: 10, level: 2 },
        { factor_id: 110, level: 2 },
        { factor_id: 200530, level: 2 }
      ]
    });
    const earlyLeadFit = evaluateVeteranLoopFit(earlyLeadOnlyVeteran, loopSkillsForStyle('front'));
    expect(earlyLeadFit.matchedSkillIds).toEqual(['early-lead']);
    expect(earlyLeadFit.matchedWhiteCount).toBe(1);
    expect(earlyLeadFit.totalWhiteLineageCopies).toBe(1);
    expect(earlyLeadFit.tachyonCandidate).toBe(false);
  });

  it('loads synced companion data with fallback resilience when remote or local sources reject', async () => {
    vi.spyOn(veteranRepository, 'query').mockResolvedValue([]);
    const standalone = await loadSyncedCompanionData();
    expect(standalone.source).toBe('standalone');
    expect(standalone.accountId).toBe('');
    expect(standalone.veterans).toEqual([]);
    expect(standalone.supportRoster.size).toBe(0);
    expect(standalone.warnings).toEqual([]);

    authUser.set({ id: 'user-1', email: 'trainer@example.com' } as never);
    setAccountWorkspaces([{ accountId: 'acc-1', label: 'Trainer' }]);
    activeWorkspaceId.set('account:acc-1');

    vi.spyOn(profileRepository, 'load').mockRejectedValue(new Error('503 Unavailable'));
    vi.spyOn(veteranRepository, 'query').mockResolvedValue([makeVeteranRecord('rec-1', 100201)]);
    vi.spyOn(companionRepository, 'getSupportRoster').mockResolvedValue([
      {
        account_id: 'acc-1',
        support_card_id: 30010,
        limit_break: 4,
        level: 50,
        experience: 0,
        updated_at: '2026-12-07T00:00:00Z'
      }
    ]);

    const partialRemoteFailure = await loadSyncedCompanionData();
    expect(partialRemoteFailure.accountId).toBe('acc-1');
    expect(partialRemoteFailure.source).toBe('synced');
    expect(partialRemoteFailure.veterans).toHaveLength(1);
    expect(partialRemoteFailure.supportRoster.get(30010)).toBe(4);
    expect(partialRemoteFailure.warnings).toEqual([
      'Synced account veterans could not be loaded. Showing available local data.'
    ]);

    vi.spyOn(profileRepository, 'load').mockResolvedValue({
      veterans: [makeVeteran({ id: 'remote-1', card_id: 100401 })]
    } as ProfileResponse);
    vi.spyOn(veteranRepository, 'query').mockRejectedValue(new Error('IDB blocked'));
    vi.spyOn(companionRepository, 'getSupportRoster').mockRejectedValue(new Error('503'));

    const partialLocalAndRosterFailure = await loadSyncedCompanionData();
    expect(partialLocalAndRosterFailure.source).toBe('synced');
    expect(partialLocalAndRosterFailure.veterans).toHaveLength(1);
    expect(partialLocalAndRosterFailure.supportRoster.size).toBe(0);
    expect(partialLocalAndRosterFailure.warnings).toEqual([
      'Local device veterans could not be read from browser storage.',
      'Synced support card roster could not be loaded.'
    ]);

    setAccountWorkspaces([]);
    vi.spyOn(authRepository, 'linkedAccounts').mockResolvedValue([
      {
        account_id: 'acc-verified',
        verification_status: 'verified',
        trainer_name: 'Verified'
      } as never
    ]);
    expect(await resolveSyncedAccountId()).toBe('acc-verified');
  });

  beforeEach(() => {
    clearLoopPlanState();
  });

  it('handles empty, corrupt, and valid localStorage loop state without throwing', () => {
    expect(loadLoopPlanState(false)).toEqual(defaultLoopPlanState(false));
    expect(loadLoopPlanState(true).stageMode).toBe('auto');

    window.localStorage.setItem(LOOP_STATE_STORAGE_KEY, '{corrupt json');
    expect(loadLoopPlanState(false)).toEqual(defaultLoopPlanState(false));

    window.localStorage.setItem(
      LOOP_STATE_STORAGE_KEY,
      JSON.stringify({
        styleGoal: 'invalid-style',
        runMode: 'independent',
        stageMode: 'auto',
        manualStage: 99,
        selectedScenario: 'unknown',
        pinnedSkillIds: ['groundwork', 42, 'groundwork'],
        customFactorIds: [201600, -5, 'bad', 201600],
        completedStepIds: ['step-0-ura-seed', '']
      })
    );

    expect(
      normalizeLoopPlanState(JSON.parse(window.localStorage.getItem(LOOP_STATE_STORAGE_KEY)!))
    ).toEqual({
      version: 1,
      styleGoal: 'non-front',
      runMode: 'independent',
      stageMode: 'auto',
      manualStage: 0,
      selectedScenario: 'auto',
      pinnedSkillIds: ['groundwork'],
      customFactorIds: [201600],
      completedStepIds: ['step-0-ura-seed']
    });

    const savedState: LoopPlanState = {
      version: 1,
      styleGoal: 'front',
      runMode: 'independent',
      stageMode: 'manual',
      manualStage: 5,
      selectedScenario: 'grand-concert',
      pinnedSkillIds: ['groundwork', 'ignited-spirit-wit'],
      customFactorIds: [201600],
      completedStepIds: ['step-0-ura-seed', 'step-3-five-sixth']
    };
    saveLoopPlanState(savedState);
    expect(loadLoopPlanState(true)).toEqual(savedState);
  });
});

describe('Copy hygiene across all loop planner datasets', () => {
  it('contains zero em dashes, middle dots, or semicolons in all user-facing copy strings', () => {
    const forbiddenPattern = /[—·;]/;
    const allStrings: string[] = [];

    for (const skill of LOOP_SKILLS) {
      allStrings.push(
        skill.name,
        skill.sourcesSummary,
        skill.details,
        ...(skill.baseSparkName ? [skill.baseSparkName] : []),
        ...(skill.goldVariantName ? [skill.goldVariantName] : []),
        ...(skill.comboGroup ? [skill.comboGroup] : [])
      );
    }

    for (const note of LOOP_SKILL_INFO_NOTES) {
      allStrings.push(note.title, note.summary, note.tag);
    }

    for (const step of LINEAGE_RAMP_STEPS) {
      allStrings.push(step.label, step.title, step.recipe, step.goal, step.tip);
    }

    for (const guide of SCENARIO_PATH_GUIDES) {
      allStrings.push(
        guide.name,
        guide.shortName,
        guide.role,
        guide.manualSummary,
        guide.independentSummary,
        guide.plusAvoidanceRule,
        ...guide.highlights
      );
    }

    for (const priority of TACHYON_UPGRADE_PRIORITIES) {
      allStrings.push(priority.target, priority.goal, priority.reason);
    }

    for (const rule of [...SIDE_GRADE_AND_RENTAL_NOTES, ...RACE_AND_SPARK_RULES]) {
      allStrings.push(rule.title, rule.summary, ...rule.bullets);
    }

    const offending = allStrings.filter((text) => forbiddenPattern.test(text));
    expect(offending).toEqual([]);
  });
});
