import { describe, expect, it } from 'vitest';
import type {
  CareerDeckPartner,
  CareerFacilityColumn,
  GrandMastersColor,
  GrandMastersFragmentSlot,
  ScenarioTrackerData
} from '@/components/game/career-types';
import {
  GM_RACES,
  computeGmBlueBurstBonus,
  computeGmLingeringBonuses,
  computeGmYellowBurstAnalysis,
  estimateGmRaceRewards,
  evaluateGmFacilityDecision,
  planGrandMastersStrategy
} from './career-gm';
import { analyzeEventChoicesForCareer, type EventSlotInCareerContext } from './career-events';
import { formatCareerCalendar } from './career-helper';
import { scoreFacilityEv, type TrainingEv } from './training-ev';

function makeSlots(colors: ReadonlyArray<GrandMastersColor | 'empty'>): GrandMastersFragmentSlot[] {
  return Array.from({ length: 8 }, (_, index) => ({
    index,
    color: colors[index] ?? 'empty',
    label: `Slot ${index + 1}`
  }));
}

function makeDeckPartner(overrides: Partial<CareerDeckPartner> = {}): CareerDeckPartner {
  return {
    slot: 1,
    supportCardId: 30028,
    charaId: 1068,
    name: 'Kitasan Black',
    type: 'speed',
    limitBreak: 4,
    bond: 85,
    cutoff: 80,
    trainingBondGain: 7,
    trainingUsefulBondGain: 0,
    reachesCutoff: false,
    isFriendOrGroup: false,
    isSpecialNpc: false,
    hasHint: false,
    facilityIndex: 0,
    isRainbowReady: true,
    ...overrides
  };
}

function makeAncestorsCard(): CareerDeckPartner {
  return makeDeckPartner({
    slot: 6,
    supportCardId: 30137,
    charaId: 9040,
    name: 'Ancestors & Guides',
    type: 'group',
    isFriendOrGroup: true,
    groupOutingSteps: [1, 0, 0]
  });
}

type FacilityInput = Omit<CareerFacilityColumn, keyof TrainingEv>;

function makeFacility(overrides: Partial<FacilityInput> = {}): CareerFacilityColumn {
  const facility: FacilityInput = {
    id: 'speed',
    facilityIndex: 0,
    statKey: 'speed',
    label: 'Speed',
    shortLabel: 'SPD',
    icon: 'speed',
    level: 3,
    currentStat: 600,
    statCap: 1500,
    rawGains: [25, 0, 10, 0, 0],
    compensatedGains: [25, 0, 10, 0, 0],
    totalRawGain: 35,
    totalCompensatedGain: 35,
    skillPointGain: 6,
    energyDelta: -20,
    energyRatio: 1.75,
    failRate: 0,
    rainbowCount: 0,
    hintCount: 0,
    totalBondGain: 14,
    usefulBondGain: 0,
    isRecommended: false,
    partners: [],
    ...overrides
  };

  return {
    ...facility,
    ...scoreFacilityEv({
      ...facility,
      skillPointGain: facility.skillPointGain ?? 0,
      breakpoints: 0,
      turn: 1
    })
  };
}

function evaluateOpeningOffer({
  column,
  fragments = makeSlots(['blue']),
  deckPartners = [],
  activeColor = null
}: {
  column: CareerFacilityColumn;
  fragments?: GrandMastersFragmentSlot[];
  deckPartners?: CareerDeckPartner[];
  activeColor?: GrandMastersColor | null;
}) {
  const strategy = planGrandMastersStrategy({
    turn: 5,
    energy: 80,
    maxEnergy: 100,
    mood: 4,
    goddessLevels: { red: 0, blue: 0, yellow: 0 },
    fragments,
    readyToAbsorb: false,
    activeGoddessColor: activeColor,
    raceBonusPct: 40
  });

  return evaluateGmFacilityDecision({
    column,
    strategy,
    fragments,
    readyToAbsorb: false,
    deckPartners,
    stats: [700, 500, 600, 400, 500],
    statCaps: [1500, 1400, 1500, 1300, 1300]
  });
}

function makeEventCareer(
  overrides: Partial<EventSlotInCareerContext> = {}
): EventSlotInCareerContext {
  return {
    turn: 44,
    maxTurns: 78,
    energy: 60,
    maxEnergy: 100,
    mood: 5,
    skillPoints: 300,
    fans: 40000,
    stats: [800, 500, 600, 400, 550],
    statCaps: [1500, 1400, 1500, 1300, 1300],
    ratingFloor: 14000,
    conditions: [],
    hasCharming: false,
    hasHotTopic: false,
    hasFastLearner: false,
    rawAptitudes: null,
    deckPartners: [],
    learnedSkills: [],
    skillHints: [],
    nextRaceFanDeficit: 0,
    scenarioId: 5,
    raceBonusPct: 40,
    hasNegativeCondition: false,
    ...overrides
  };
}

describe('Grand Masters decision engine', () => {
  it('reproduces exact multiplicative Race Bonus + 1.35x Red Burst race rewards across all 4 GM races', () => {
    const lv1 = { red: 1, blue: 1, yellow: 1 };
    const lv2 = { red: 2, blue: 2, yellow: 2 };
    const lv3 = { red: 3, blue: 3, yellow: 3 };

    const growUp = estimateGmRaceRewards(GM_RACES[0]!, lv1, 40);
    expect(growUp.redBoostedStat).toBe(36);
    expect(growUp.redStatEach).toBe(18);
    expect(growUp.redSp).toBe(131);

    const wbc = estimateGmRaceRewards(GM_RACES[1]!, lv2, 40);
    expect(wbc.redBoostedStat).toBe(46);
    expect(wbc.redStatEach).toBe(28);
    expect(wbc.redSp).toBe(169);

    const swbc = estimateGmRaceRewards(GM_RACES[2]!, lv3, 40);
    expect(swbc.redBoostedStat).toBe(55);
    expect(swbc.redStatEach).toBe(37);
    expect(swbc.redSp).toBe(217);

    const finals = estimateGmRaceRewards(GM_RACES[3]!, lv3, 40);
    expect(finals.redStatEach).toBe(37);
    expect(finals.redSp).toBe(151);

    const missedGate = estimateGmRaceRewards(GM_RACES[1]!, { red: 1, blue: 2, yellow: 1 }, 40);
    expect(missedGate.meetsRedGate).toBe(false);
    expect(missedGate.meetsYellowGate).toBe(false);
    expect(missedGate.redSp).toBe(113);
    expect(missedGate.redBoostedStat).toBe(28);
  });

  it('computes exact lingering permanent Training, Energy, Hint, and Event bonuses', () => {
    expect(computeGmLingeringBonuses({ red: 1, blue: 1, yellow: 1 }).trainingBonusPct).toBe(15);
    expect(computeGmLingeringBonuses({ red: 2, blue: 2, yellow: 2 }).trainingBonusPct).toBe(24);
    expect(computeGmLingeringBonuses({ red: 3, blue: 3, yellow: 3 }).trainingBonusPct).toBe(33);
    const late = computeGmLingeringBonuses({ red: 3, blue: 5, yellow: 3 });
    expect(late.trainingBonusPct).toBe(37);
    expect(late.redEnergyDiscountPct).toBe(18);
    expect(late.blueHintRatePct).toBe(35);
    expect(late.yellowEventEffectPct).toBe(20);
  });

  it('targets Blue first at 0/0/0, forces critical Red before WBC/SWBC, and holds Red 1-2 turns before WBC', () => {
    const opener = planGrandMastersStrategy({
      turn: 5,
      energy: 80,
      maxEnergy: 100,
      mood: 4,
      goddessLevels: { red: 0, blue: 0, yellow: 0 },
      fragments: makeSlots([]),
      readyToAbsorb: false,
      activeGoddessColor: null,
      raceBonusPct: 40
    });
    expect(opener.targetColor).toBe('blue');
    expect(opener.targetUrgency).toBe('recommended');

    const wbcPrep = planGrandMastersStrategy({
      turn: 44,
      energy: 65,
      maxEnergy: 100,
      mood: 5,
      goddessLevels: { red: 1, blue: 2, yellow: 2 },
      fragments: makeSlots([]),
      readyToAbsorb: false,
      activeGoddessColor: null,
      raceBonusPct: 40
    });
    expect(wbcPrep.targetColor).toBe('red');
    expect(wbcPrep.targetUrgency).toBe('critical');
    expect(wbcPrep.advisories.some((a) => a.text.includes('WBC'))).toBe(true);

    const holdRed = planGrandMastersStrategy({
      turn: 46,
      energy: 50,
      maxEnergy: 100,
      mood: 5,
      goddessLevels: { red: 1, blue: 2, yellow: 2 },
      fragments: makeSlots(['red', 'blue', 'red', 'yellow', 'red', 'blue', 'red', 'red']),
      readyToAbsorb: true,
      activeGoddessColor: null,
      raceBonusPct: 40
    });
    expect(holdRed.burstDirective).toBe('hold_for_race');
    expect(holdRed.targetLabel).toBe('Hold Darley');
  });

  it('computes exact Blue Burst stats/SP + Ancestors guarantee and Yellow Burst off-type rainbows', () => {
    const ancestors = makeAncestorsCard();
    const speedCard = makeDeckPartner({ slot: 1, charaId: 1068, type: 'speed', bond: 85 });
    const powerCard = makeDeckPartner({ slot: 2, charaId: 1045, type: 'power', bond: 90 });
    const witCard = makeDeckPartner({ slot: 3, charaId: 1052, type: 'wit', bond: 85 });
    const deck = [speedCard, powerCard, witCard, ancestors];

    const witPartners = [
      {
        id: 1068,
        name: 'Kitasan',
        bond: 85,
        bondGain: 7,
        usefulBondGain: 0,
        reachesCutoff: false,
        isRainbow: false,
        hasHint: true,
        isSpecialNpc: false
      },
      {
        id: 1045,
        name: 'Creek',
        bond: 90,
        bondGain: 7,
        usefulBondGain: 0,
        reachesCutoff: false,
        isRainbow: false,
        hasHint: true,
        isSpecialNpc: false
      },
      {
        id: 1052,
        name: 'Fine',
        bond: 85,
        bondGain: 7,
        usefulBondGain: 0,
        reachesCutoff: false,
        isRainbow: true,
        hasHint: true,
        isSpecialNpc: false
      },
      {
        id: 9040,
        name: 'Ancestors & Guides',
        bond: 65,
        bondGain: 5,
        usefulBondGain: 0,
        reachesCutoff: false,
        isRainbow: false,
        hasHint: false,
        isSpecialNpc: false
      }
    ];

    const blueWit = computeGmBlueBurstBonus(4, witPartners, deck);
    expect(blueWit.hintCardCount).toBe(3);
    expect(blueWit.extraSp).toBe(75);
    expect(blueWit.extraStats).toEqual([0, 0, 0, 0, 18]);
    expect(blueWit.guaranteesAncestors).toBe(true);

    const blueGuts = computeGmBlueBurstBonus(3, witPartners.slice(0, 2), deck);
    expect(blueGuts.extraStats).toEqual([2, 0, 2, 12, 0]);
    expect(blueGuts.extraSp).toBe(40);

    const yellowWit = computeGmYellowBurstAnalysis(4, witPartners, deck);
    expect(yellowWit.offTypeRainbowCount).toBe(2);
    expect(yellowWit.naturalRainbowCount).toBe(1);
  });

  it('scores GM display_id 24 fragment choices and recommends the strategic target color', () => {
    const tracker: ScenarioTrackerData = {
      kind: 'grand_masters',
      readyToAbsorb: false,
      unresolvedSlots: 0,
      fragments: makeSlots([]),
      goddessLevels: { red: 1, blue: 2, yellow: 2 },
      activeEffectLabel: null
    };

    const analyzed = analyzeEventChoicesForCareer({
      choices: [
        {
          choice_number: 1,
          branches: [
            {
              branch_index: 0,
              gains: [{ display_id: 24, effect_value_0: 1, effect_value_1: 0, effect_value_2: 0 }]
            }
          ]
        },
        {
          choice_number: 2,
          branches: [
            {
              branch_index: 0,
              gains: [{ display_id: 24, effect_value_0: 2, effect_value_1: 0, effect_value_2: 0 }]
            }
          ]
        },
        {
          choice_number: 3,
          branches: [
            {
              branch_index: 0,
              gains: [{ display_id: 24, effect_value_0: 3, effect_value_1: 0, effect_value_2: 0 }]
            }
          ]
        }
      ],
      career: makeEventCareer({ turn: 44, scenarioTracker: tracker }),
      spPlan: null,
      spStrategy: 'rating',
      spSort: 'efficiency',
      catalog: { skills: new Map() }
    });

    expect(analyzed[0]?.isRecommended).toBe(true);
    expect(analyzed[0]?.branches[0]?.impacts.some((i) => i.label.includes('Locks Darley'))).toBe(
      true
    );
    expect(analyzed[0]!.utilityScore).toBeGreaterThan(analyzed[1]!.utilityScore);
  });

  it('saves Godolphin cure-all when healthy and prioritizes it when debuffed', () => {
    const tracker: ScenarioTrackerData = {
      kind: 'grand_masters',
      readyToAbsorb: false,
      unresolvedSlots: 0,
      fragments: makeSlots(['blue']),
      goddessLevels: { red: 1, blue: 1, yellow: 1 },
      activeEffectLabel: null
    };

    const choices = [
      {
        choice_number: 1,
        branches: [
          {
            branch_index: 0,
            gains: [
              { display_id: 1, effect_value_0: 10, effect_value_1: 32, effect_value_2: 0 },
              { display_id: 1, effect_value_0: 1, effect_value_1: 12, effect_value_2: 0 }
            ]
          }
        ]
      },
      {
        choice_number: 2,
        branches: [
          {
            branch_index: 0,
            gains: [
              { display_id: 1, effect_value_0: 10, effect_value_1: 32, effect_value_2: 0 },
              { display_id: 1, effect_value_0: 1, effect_value_1: 12, effect_value_2: 0 },
              { display_id: 15, effect_value_0: 0, effect_value_1: 0, effect_value_2: 0 }
            ]
          }
        ]
      }
    ];

    const healthy = analyzeEventChoicesForCareer({
      choices,
      career: makeEventCareer({ turn: 30, energy: 45, conditions: [], scenarioTracker: tracker }),
      spPlan: null,
      spStrategy: 'rating',
      spSort: 'efficiency',
      catalog: { skills: new Map() }
    });
    expect(healthy[0]?.isRecommended).toBe(true);
    expect(healthy[1]?.branches[0]?.impacts.some((i) => i.label === 'Save cure for debuffs')).toBe(
      true
    );

    const debuffed = analyzeEventChoicesForCareer({
      choices,
      career: makeEventCareer({
        turn: 30,
        energy: 45,
        conditions: [{ id: 1, label: 'Night Owl', tone: 'danger' }],
        hasNegativeCondition: true,
        scenarioTracker: tracker
      }),
      spPlan: null,
      spStrategy: 'rating',
      spSort: 'efficiency',
      catalog: { skills: new Map() }
    });
    expect(debuffed[1]?.isRecommended).toBe(true);
    expect(debuffed[1]?.branches[0]?.impacts.some((i) => i.label === 'Cures Night Owl')).toBe(true);
  });

  it('adds Rest x2 shard action hint <=60% energy and Blue Burst facility EV lift', () => {
    const strat = planGrandMastersStrategy({
      turn: 30,
      energy: 55,
      maxEnergy: 100,
      mood: 5,
      goddessLevels: { red: 1, blue: 1, yellow: 1 },
      fragments: makeSlots(['blue']),
      readyToAbsorb: false,
      activeGoddessColor: 'blue',
      raceBonusPct: 40,
      actionShards: [{ label: 'Rest', color: 'blue', doubled: true }]
    });
    expect(strat.actionHints.rest?.badge).toBe('x2 Target');

    const col = makeFacility({
      facilityIndex: 4,
      statKey: 'wit',
      partners: [
        {
          id: 1068,
          name: 'Kitasan',
          bond: 85,
          bondGain: 7,
          usefulBondGain: 0,
          reachesCutoff: false,
          isRainbow: false,
          hasHint: true,
          isSpecialNpc: false
        },
        {
          id: 1045,
          name: 'Creek',
          bond: 90,
          bondGain: 7,
          usefulBondGain: 0,
          reachesCutoff: false,
          isRainbow: false,
          hasHint: true,
          isSpecialNpc: false
        }
      ]
    });
    const evalRes = evaluateGmFacilityDecision({
      column: col,
      strategy: strat,
      fragments: makeSlots(['blue']),
      readyToAbsorb: false,
      deckPartners: [
        makeDeckPartner({ slot: 1, charaId: 1068, type: 'speed' }),
        makeDeckPartner({ slot: 2, charaId: 1045, type: 'stamina' })
      ],
      stats: [700, 500, 600, 400, 500],
      statCaps: [1500, 1400, 1500, 1300, 1300]
    });
    expect(evalRes.blueBonus?.extraSp).toBe(50);
    expect(evalRes.evParts.blueBurst).toBe(62.5);
    expect(evalRes.evDelta).toBe(62.5);
    expect(evalRes.verdictTag).toBe('Blue +50 SP');
  });

  it('uses the Rec shard for the rest hint during Summer Camp', () => {
    const strategy = planGrandMastersStrategy({
      turn: 38,
      energy: 55,
      maxEnergy: 100,
      mood: 5,
      goddessLevels: { red: 1, blue: 1, yellow: 1 },
      fragments: makeSlots(['blue']),
      readyToAbsorb: false,
      activeGoddessColor: 'blue',
      raceBonusPct: 40,
      actionShards: [{ label: 'Rec', color: 'blue', doubled: true }]
    });

    expect(strategy.actionHints.rest?.badge).toBe('x2 Target');
  });

  it('scores both accepted shards and progress toward the target before rounding', () => {
    const column = makeFacility({ gmShardColor: 'blue', gmShardDoubled: true, failRate: 17 });
    const result = evaluateOpeningOffer({ column });

    expect(result.evParts.doubleShard).toBeCloseTo(7.47);
    expect(result.evParts.wisdomTarget).toBeCloseTo(8.3);
    expect(result.evDelta).toBe(15.8);
    expect(result.verdictTag).toBe('Target x2');
    expect(result.tooltipDetail).toContain('2 Godolphin shards');
    expect(result.tooltipDetail).toContain('Wisdom target');
  });

  it('keeps the double shard bonus when the second anchor eliminates the target', () => {
    const result = evaluateOpeningOffer({
      column: makeFacility({ gmShardColor: 'yellow', gmShardDoubled: true }),
      fragments: makeSlots(['red', 'yellow', 'red', 'yellow'])
    });

    expect(result.evParts.doubleShard).toBe(9);
    expect(result.evParts.wisdomTarget).toBe(-8);
    expect(result.evDelta).toBe(1);
    expect(result.verdictTag).toBe('Loses Blue');
  });

  it('only credits the first shard when the tablet has one slot left', () => {
    const result = evaluateOpeningOffer({
      column: makeFacility({ gmShardColor: 'blue', gmShardDoubled: true }),
      fragments: makeSlots(['blue', 'blue', 'blue', 'blue', 'blue', 'red', 'red'])
    });

    expect(result.evParts.doubleShard).toBe(0);
    expect(result.evParts.wisdomTarget).toBe(5);
    expect(result.evDelta).toBe(5);
    expect(result.tooltipDetail).toContain('overflows');
  });

  it('credits the Ancestors chance only outside the guaranteed Blue Burst event', () => {
    const ancestors = makeAncestorsCard();
    const column = makeFacility({
      partners: [
        {
          id: ancestors.charaId,
          name: ancestors.name,
          bond: 65,
          bondGain: 4,
          usefulBondGain: 0,
          reachesCutoff: false,
          isRainbow: false,
          hasHint: false,
          isSpecialNpc: false
        }
      ]
    });
    const offer = { column, deckPartners: [ancestors] };

    const chance = evaluateOpeningOffer(offer);
    const guaranteed = evaluateOpeningOffer({ ...offer, activeColor: 'blue' });

    expect(chance.evParts.ancestors).toBe(8);
    expect(chance.evParts.blueBurst).toBe(0);
    expect(chance.evDelta).toBe(8);
    expect(guaranteed.evParts.ancestors).toBe(0);
    expect(guaranteed.evParts.blueBurst).toBe(28);
    expect(guaranteed.evDelta).toBe(28);
  });

  it('formats Grand Masters T73-T77 as Finals Training and T78 as GM Finals', () => {
    expect(formatCareerCalendar(73, 5).label).toBe('GM Finals Training (1/5)');
    expect(formatCareerCalendar(77, 5).label).toBe('GM Finals Training (5/5)');
    expect(formatCareerCalendar(78, 5).label).toBe('GM Finals');
  });
});
