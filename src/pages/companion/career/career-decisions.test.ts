import { describe, expect, it } from 'vitest';
import type { ClientEnvelope } from '@/services/client/generated/client-envelope';
import {
  parseCareerFactorsFromVeteransDelta,
  parseLiveCareerFactors,
  parseLiveRaceResult
} from '../companion-live-state';
import {
  analyzeEventChoicesForCareer,
  buildPreviewSpPlan,
  SAMPLE_LIVE_EVENT_EFFECTS
} from './career-events';
import {
  buildLiveCareerViewModel,
  SAMPLE_CAREER_PACKET,
  SAMPLE_CAREER_TURN,
  type CareerGameCatalog
} from './career-helper';
import { solveSpKnapsack } from './career-planner';
import {
  computeDeckBonuses,
  computeRaceRewardEstimate,
  countConsecutiveRecentRaces,
  evaluateSupportCardEffect,
  findCurrentTurnOptionalRaces,
  resolveSupportCardLevel,
  turnToCalendarSlot
} from './career-race';
import {
  blueStarDistribution,
  compareFactorRolls,
  computeLiveSparkReadiness,
  computeSparkRerollOdds,
  countDistinctG1SparkWins,
  decodeFactorId,
  SAMPLE_CAREER_FACTORS
} from './career-sparks';
import { decodeChoiceRewardGain, parseLocalMasterCatalog } from './local-master';

function emptyCatalog(): CareerGameCatalog {
  return {
    characters: new Map(),
    supportCards: new Map(),
    skills: new Map(),
    racePrograms: new Map()
  };
}

describe('career-race: deck bonuses, race reward math, and today optional races', () => {
  it('interpolates support card passive effects and resolves exact card level from exp', () => {
    const levelsMap = new Map<number, number[]>([[3, [0, 100, 250, 500, 800, 1200]]]);
    expect(resolveSupportCardLevel({ rarity: 3, limitBreak: 4, exp: 550, levelsMap })).toEqual({
      level: 4,
      exact: true
    });
    expect(resolveSupportCardLevel({ rarity: 3, limitBreak: 0, exp: null, levelsMap })).toEqual({
      level: 30,
      exact: false
    });

    // Locked before Lv.40, then 5 -> 15 linearly between Lv.40 and Lv.50
    const row = {
      effectType: 15,
      values: [-1, -1, -1, -1, -1, -1, -1, -1, 5, -1, 15]
    };
    expect(evaluateSupportCardEffect(row, 35)).toBe(0);
    expect(evaluateSupportCardEffect(row, 40)).toBe(5);
    expect(evaluateSupportCardEffect(row, 45)).toBe(10);
    expect(evaluateSupportCardEffect(row, 50)).toBe(15);
  });

  it('sums deck Race/Fan bonuses including unique effects and reports exact breakpoints', () => {
    const effects = new Map([
      [
        30028,
        {
          supportCardId: 30028,
          rarity: 3,
          effects: [
            { effectType: 15, values: [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5] },
            { effectType: 16, values: [15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15] }
          ],
          uniqueEffect: { lv: 40, type0: 15, value0: 5, type1: 25, value1: 20 }
        }
      ],
      [
        30025,
        {
          supportCardId: 30025,
          rarity: 3,
          effects: [
            { effectType: 15, values: [10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10] },
            { effectType: 16, values: [20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20] }
          ],
          uniqueEffect: null
        }
      ]
    ]);

    const bonuses = computeDeckBonuses({
      deckSlots: [
        { slot: 1, supportCardId: 30028, limitBreak: 4, exp: null },
        { slot: 2, supportCardId: 30025, limitBreak: 4, exp: null }
      ],
      supportCardEffects: effects
    });

    expect(bonuses.hasMasterData).toBe(true);
    expect(bonuses.raceBonusPct).toBe(20);
    expect(bonuses.fanBonusPct).toBe(35);
    expect(bonuses.nextRaceBreakpoint?.targetPct).toBe(34);
    expect(bonuses.nextRaceBreakpoint?.deficitPct).toBe(14);
    expect(bonuses.perCard.get(30028)?.eventRecoveryPct).toBe(20);
  });

  it('floors race rewards accurately at 33%, 34%, 50%, and 67% Race Bonus breakpoints', () => {
    const goal33 = computeRaceRewardEstimate({
      grade: 'G1',
      isGoal: true,
      raceBonusPct: 33,
      fanBonusPct: 0
    });
    const goal34 = computeRaceRewardEstimate({
      grade: 'G1',
      isGoal: true,
      raceBonusPct: 34,
      fanBonusPct: 0
    });
    const goal67 = computeRaceRewardEstimate({
      grade: 'G1',
      isGoal: true,
      raceBonusPct: 67,
      fanBonusPct: 0
    });
    expect(goal33.statPerType).toBe(3);
    expect(goal33.totalStats).toBe(15);
    expect(goal34.statPerType).toBe(4);
    expect(goal34.totalStats).toBe(20);
    expect(goal34.spGain).toBe(60);
    expect(goal67.statPerType).toBe(5);
    expect(goal67.totalStats).toBe(25);

    const optG1 = computeRaceRewardEstimate({
      grade: 'G1',
      isGoal: false,
      baseFans: 15000,
      raceBonusPct: 50,
      fanBonusPct: 60,
      ground: 1,
      nextFanDeficit: 20000,
      hasG1Spark: true
    });
    expect(optG1.statPerType).toBe(15);
    expect(optG1.spGain).toBe(67);
    expect(optG1.fanGain).toBe(24000);
    expect(optG1.clearsFanGate).toBe(true);
    expect(optG1.hintChancePct).toBe(10);

    const finals = computeRaceRewardEstimate({
      grade: 'G1',
      isGoal: true,
      finaleStage: 'finals',
      raceBonusPct: 50,
      fanBonusPct: 0
    });
    expect(finals.statPerType).toBe(15);
    expect(finals.totalStats).toBe(75);
    expect(finals.spGain).toBe(120);
  });

  it('matches current-turn optional races and ranks eligible aptitude-fit G1 races first', () => {
    expect(turnToCalendarSlot(12)).toBeNull();
    expect(turnToCalendarSlot(13)).toEqual({ year: 'junior', month: 7, half: 1 });
    expect(turnToCalendarSlot(36)).toEqual({ year: 'classic', month: 6, half: 2 });
    expect(turnToCalendarSlot(73)).toBeNull();

    const racePrograms = new Map([
      [
        1,
        {
          id: '1',
          programId: 1,
          raceInstanceId: 1,
          name: 'Takarazuka Kinen',
          shortName: 'Takarazuka Kinen',
          grade: 'G1' as const,
          month: 6,
          half: 2,
          turnLabel: 'Jun Late',
          years: ['classic' as const, 'senior' as const],
          needFanCount: 20000,
          distance: 2200,
          ground: 1,
          fanCount: 15000,
          hasG1Spark: true
        }
      ],
      [
        2,
        {
          id: '2',
          programId: 2,
          raceInstanceId: 2,
          name: 'Teio Sho',
          shortName: 'Teio Sho',
          grade: 'G1' as const,
          month: 6,
          half: 2,
          turnLabel: 'Jun Late',
          years: ['classic' as const, 'senior' as const],
          needFanCount: 10000,
          distance: 2000,
          ground: 2,
          fanCount: 12000,
          hasG1Spark: true
        }
      ],
      [
        3,
        {
          id: '3',
          programId: 3,
          raceInstanceId: 3,
          name: 'High-Fan Locked G1',
          shortName: 'Locked G1',
          grade: 'G1' as const,
          month: 6,
          half: 2,
          turnLabel: 'Jun Late',
          years: ['classic' as const],
          needFanCount: 100000,
          distance: 2000,
          ground: 1,
          fanCount: 20000,
          hasG1Spark: true
        }
      ]
    ]);

    const today = findCurrentTurnOptionalRaces({
      turn: 36,
      fans: 30000,
      rawAptitudes: {
        ground: ['A', 'G'],
        distance: ['E', 'A', 'A', 'B'],
        style: ['D', 'A', 'A', 'C']
      },
      racePrograms,
      raceBonusPct: 35,
      fanBonusPct: 50,
      nextFanDeficit: 0
    });

    expect(today.map((r) => r.name)).toEqual([
      'Takarazuka Kinen',
      'Teio Sho',
      'High-Fan Locked G1'
    ]);
    expect(today[0]?.aptitudeFit).toBe('ideal');
    expect(today[1]?.aptitudeFit).toBe('mismatch');
    expect(today[2]?.eligible).toBe(false);
    expect(today[2]?.fanDeficit).toBe(70000);
  });

  it('skips route-variant duplicate programs and counts consecutive recent races for fatigue warning', () => {
    const programs = new Map([
      [
        74,
        {
          id: '101201',
          programId: 74,
          raceInstanceId: 101201,
          name: 'Takarazuka Kinen',
          shortName: 'Takarazuka Kinen',
          grade: 'G1' as const,
          month: 6,
          half: 2,
          turnLabel: 'Jun Late',
          years: ['classic' as const, 'senior' as const],
          needFanCount: 20000,
          distance: 2200,
          ground: 1,
          fanCount: 15000,
          hasG1Spark: true
        }
      ],
      [
        1071,
        {
          id: '102501',
          programId: 1071,
          baseProgramId: 74,
          raceInstanceId: 102501,
          name: 'Takarazuka Kinen',
          shortName: 'Takarazuka Kinen',
          grade: 'G1' as const,
          month: 6,
          half: 2,
          turnLabel: 'Jun Late',
          years: ['senior' as const],
          needFanCount: 20000,
          distance: 2200,
          ground: 1,
          fanCount: 15000,
          hasG1Spark: true
        }
      ]
    ]);
    const today = findCurrentTurnOptionalRaces({
      turn: 60,
      fans: 50000,
      rawAptitudes: null,
      racePrograms: programs,
      raceBonusPct: 35,
      fanBonusPct: 50,
      nextFanDeficit: 0
    });
    expect(today).toHaveLength(1);
    expect(today[0]?.programId).toBe(74);

    expect(
      countConsecutiveRecentRaces({
        turn: 36,
        cardId: 100601,
        scenarioId: 1,
        turnHistory: [
          { turn: 33, cardId: 100601, scenarioId: 1, fans: 10000 },
          { turn: 34, cardId: 100601, scenarioId: 1, fans: 10000 },
          { turn: 35, cardId: 100601, scenarioId: 1, fans: 18000 },
          { turn: 36, cardId: 100601, scenarioId: 1, fans: 28000 }
        ]
      })
    ).toBe(2);

    expect(
      countConsecutiveRecentRaces({
        turn: 37,
        cardId: 100601,
        scenarioId: 1,
        turnHistory: [
          { turn: 35, cardId: 100601, scenarioId: 1, fans: 18000 },
          { turn: 36, cardId: 100601, scenarioId: 1, fans: 28000 },
          { turn: 37, cardId: 100601, scenarioId: 1, fans: 28000 }
        ]
      })
    ).toBe(0);
  });
});

describe('career-events: direct career slot-in, SP Planner integration, and previews', () => {
  it('detects energy overcap waste, maxed mood, rainbow bond unlock, SP hint savings, and early chain end', () => {
    const skills = new Map([
      [
        200332,
        {
          skill_id: 200332,
          name: 'Corner Adept ○',
          rarity: 1,
          icon: 'utx_ico_skill_20011',
          baseCost: 180,
          gradeValue: 217,
          description: '',
          conditions: 'mile pace'
        }
      ]
    ]);
    const catalog = {
      skills,
      charaNames: new Map([[1068, 'Kitasan Black']]),
      conditions: new Map([[1, 'Night Owl']]),
      supportCardCharaIds: new Map([[30028, 1068]])
    };

    const rawAptitudes = {
      ground: ['A', 'B'] as ['A', 'B'],
      distance: ['E', 'A', 'A', 'B'] as ['E', 'A', 'A', 'B'],
      style: ['E', 'A', 'A', 'D'] as ['E', 'A', 'A', 'D']
    };

    const hints = [
      {
        skillId: 200332,
        name: 'Corner Adept ○',
        hintLevel: 2,
        rarity: 'normal' as const,
        skillData: skills.get(200332)
      }
    ];
    const spPlan = solveSpKnapsack({
      budget: 200,
      floorScore: 14000,
      hasFastLearner: false,
      aptitudes: rawAptitudes,
      hints,
      strategy: 'rating',
      sortBy: 'efficiency'
    });

    const analyzed = analyzeEventChoicesForCareer({
      choices: SAMPLE_LIVE_EVENT_EFFECTS.choices,
      career: {
        turn: 24,
        maxTurns: 78,
        energy: 88,
        maxEnergy: 100,
        mood: 5,
        skillPoints: 200,
        fans: 20000,
        stats: [600, 450, 520, 350, 480],
        statCaps: [1600, 1200, 1400, 1200, 1300],
        ratingFloor: 14000,
        conditions: [],
        hasCharming: true,
        hasHotTopic: false,
        hasFastLearner: false,
        rawAptitudes,
        deckPartners: [
          {
            slot: 1,
            supportCardId: 30028,
            charaId: 1,
            name: 'Kitasan Black',
            type: 'speed',
            limitBreak: 4,
            bond: 75,
            cutoff: 80,
            trainingBondGain: 0,
            trainingUsefulBondGain: 0,
            reachesCutoff: false,
            isFriendOrGroup: false,
            isSpecialNpc: false,
            hasHint: false,
            facilityIndex: 0,
            isRainbowReady: false
          }
        ],
        learnedSkills: [],
        skillHints: hints,
        nextRaceFanDeficit: 0
      },
      spPlan,
      spStrategy: 'rating',
      spSort: 'efficiency',
      catalog,
      chainStepLabel: 'Chain 2/3'
    });

    expect(analyzed).toHaveLength(2);
    const top = analyzed[0]!;
    const bottom = analyzed[1]!;

    expect(top.isRecommended).toBe(true);
    expect(top.verdictBadge).toBe('REC');
    expect(top.branches[0]?.skillInsights[0]?.slotTag).toContain('Hint Lv.2 -> Lv.4');
    expect(top.branches[0]?.skillInsights[0]?.spSaved).toBeGreaterThan(0);
    // 75 bond + 5 event + 2 Charming = 82 -> unlocks Rainbow!
    expect(top.preview.bondDeltasBySlot.get(1)).toBe(7);
    expect(top.branches[0]?.impacts.some((p) => p.label.includes('Rainbow'))).toBe(true);
    expect(top.preview.statDeltas).toEqual([15, 0, 10, 0, 0]);

    // Bottom choice overflows energy 88 + 25 = 113 -> 13 wasted, mood already Great, ends Chain 2/3!
    expect(bottom.endsChain).toBe(true);
    expect(bottom.branches[0]?.impacts.some((p) => p.label.includes('13 wasted'))).toBe(true);
    expect(bottom.branches[0]?.impacts.some((p) => p.label === 'Mood maxed')).toBe(true);
    expect(bottom.branches[0]?.impacts.some((p) => p.label === 'Ends Chain Early!')).toBe(true);
  });

  it('recognizes when a cure effect clears an active Night Owl vs no active debuff', () => {
    const cureChoices = [
      {
        choice_number: 1,
        branches: [
          {
            branch_index: 0,
            gains: [{ display_id: 10, effect_value_0: 1, effect_value_1: 0, effect_value_2: 0 }]
          }
        ]
      }
    ];
    const baseCareer = {
      turn: 30,
      maxTurns: 78,
      energy: 60,
      maxEnergy: 100,
      mood: 4,
      skillPoints: 300,
      fans: 10000,
      stats: [600, 500, 500, 400, 500] as const,
      statCaps: [1200, 1200, 1200, 1200, 1200] as const,
      ratingFloor: 10000,
      hasCharming: false,
      hasHotTopic: false,
      hasFastLearner: false,
      rawAptitudes: null,
      deckPartners: [],
      learnedSkills: [],
      skillHints: [],
      nextRaceFanDeficit: 0
    };
    const catalog = { skills: new Map(), conditions: new Map([[1, 'Night Owl']]) };

    const withDebuff = analyzeEventChoicesForCareer({
      choices: cureChoices,
      career: { ...baseCareer, conditions: [{ id: 1, label: 'Night Owl', tone: 'danger' }] },
      spPlan: null,
      spStrategy: 'rating',
      spSort: 'efficiency',
      catalog
    });
    const withoutDebuff = analyzeEventChoicesForCareer({
      choices: cureChoices,
      career: { ...baseCareer, conditions: [] },
      spPlan: null,
      spStrategy: 'rating',
      spSort: 'efficiency',
      catalog
    });

    expect(withDebuff[0]?.branches[0]?.impacts[0]?.label).toBe('Cures Night Owl');
    expect(withoutDebuff[0]?.branches[0]?.impacts[0]?.label).toBe('No debuff');
    expect(withDebuff[0]!.utilityScore).toBeGreaterThan(withoutDebuff[0]!.utilityScore);
  });

  it('handles lowest-bond 27-30, prevented 38-40, chain skills 31-32, direct skill dedup, multi-branch RNG, and off-deck bonds', () => {
    const skills = new Map([
      [
        200331,
        {
          skill_id: 200331,
          name: 'Professor of Curvature',
          rarity: 2,
          icon: 'utx_ico_skill_20012',
          baseCost: 180,
          gradeValue: 508,
          description: '',
          conditions: 'mile'
        }
      ],
      [
        200332,
        {
          skill_id: 200332,
          name: 'Corner Adept ○',
          rarity: 1,
          icon: 'utx_ico_skill_20011',
          baseCost: 180,
          gradeValue: 217,
          description: '',
          conditions: 'mile'
        }
      ]
    ]);
    const catalog = {
      skills,
      charaNames: new Map([
        [1068, 'Kitasan Black'],
        [1045, 'Super Creek'],
        [1001, 'Special Week'],
        [1099, 'Off-Deck Support']
      ]),
      conditions: new Map([
        [1, 'Night Owl'],
        [10, 'Practice Perfect']
      ]),
      supportCardCharaIds: new Map([
        [30028, 1068],
        [30016, 1045],
        [30025, 1001]
      ])
    };
    const rawAptitudes = {
      ground: ['A', 'G'] as ['A', 'G'],
      distance: ['E', 'A', 'A', 'B'] as ['E', 'A', 'A', 'B'],
      style: ['D', 'A', 'A', 'C'] as ['D', 'A', 'A', 'C']
    };
    const hints = [
      {
        skillId: 200332,
        name: 'Corner Adept ○',
        hintLevel: 3,
        rarity: 'normal' as const,
        skillData: skills.get(200332)
      }
    ];
    const spPlan = solveSpKnapsack({
      budget: 200,
      floorScore: 10000,
      hasFastLearner: false,
      aptitudes: rawAptitudes,
      hints,
      strategy: 'rating',
      sortBy: 'efficiency'
    });

    const baseCareer = {
      turn: 24,
      maxTurns: 78,
      energy: 60,
      maxEnergy: 100,
      mood: 4,
      skillPoints: 200,
      fans: 10000,
      stats: [800, 500, 600, 350, 550] as const,
      statCaps: [1200, 1200, 1200, 1200, 1200] as const,
      ratingFloor: 10000,
      conditions: [{ id: 10, label: 'Practice Perfect', tone: 'success' }],
      hasCharming: false,
      hasHotTopic: false,
      hasFastLearner: false,
      rawAptitudes,
      deckPartners: [
        {
          slot: 1,
          supportCardId: 30028,
          charaId: 1,
          name: 'Kitasan Black',
          type: 'speed' as const,
          limitBreak: 4,
          bond: 40,
          cutoff: 80,
          trainingBondGain: 0,
          trainingUsefulBondGain: 0,
          reachesCutoff: false,
          isFriendOrGroup: false,
          isSpecialNpc: false,
          hasHint: false,
          facilityIndex: 0,
          isRainbowReady: false
        },
        {
          slot: 2,
          supportCardId: 30016,
          charaId: 2,
          name: 'Super Creek',
          type: 'stamina' as const,
          limitBreak: 4,
          bond: 76,
          cutoff: 80,
          trainingBondGain: 0,
          trainingUsefulBondGain: 0,
          reachesCutoff: false,
          isFriendOrGroup: false,
          isSpecialNpc: false,
          hasHint: false,
          facilityIndex: 1,
          isRainbowReady: false
        },
        {
          slot: 3,
          supportCardId: 30025,
          charaId: 3,
          name: 'Special Week',
          type: 'speed' as const,
          limitBreak: 4,
          bond: 90,
          cutoff: 80,
          trainingBondGain: 0,
          trainingUsefulBondGain: 0,
          reachesCutoff: false,
          isFriendOrGroup: false,
          isSpecialNpc: false,
          hasHint: false,
          facilityIndex: 0,
          isRainbowReady: true
        }
      ],
      learnedSkills: [],
      skillHints: hints,
      nextRaceFanDeficit: 0
    };

    const analyzed = analyzeEventChoicesForCareer({
      choices: [
        {
          choice_number: 1,
          branches: [
            {
              branch_index: 0,
              gains: [
                // display_id 29: lowest-friendship card +5 EXCLUDING Kitasan (1068) -> hits Super Creek (slot 2, 76->81 Rainbow!)
                { display_id: 29, effect_value_0: 1068, effect_value_1: 5, effect_value_2: 0 },
                // display_id 38: Energy -20 prevented by Practice Perfect (10) -> prevented!
                { display_id: 38, effect_value_0: 10, effect_value_1: 20, effect_value_2: 10 },
                // display_id 40: Night Owl (1) prevented by Practice Perfect (10) -> prevented!
                { display_id: 40, effect_value_0: 1, effect_value_1: 10, effect_value_2: 0 },
                // display_id 31: Future chain gold skill Professor of Curvature (200331)
                { display_id: 31, effect_value_0: 3, effect_value_1: 200331, effect_value_2: 0 },
                // display_id 4: Off-deck chara 1099 -> ignored in preview
                { display_id: 4, effect_value_0: 1099, effect_value_1: 10, effect_value_2: 0 }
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
                // Direct gain of Corner Adept (200332) which is ALREADY in skillHints -> must not double-count in knapsack!
                { display_id: 7, effect_value_0: 200332, effect_value_1: 0, effect_value_2: 0 },
                // JP display_id 57: lowest stat (Guts idx 3 = 350) +15
                { display_id: 57, effect_value_0: 15, effect_value_1: 0, effect_value_2: 0 }
              ]
            },
            {
              branch_index: 1,
              gains: [
                { display_id: 2, effect_value_0: 10, effect_value_1: 25, effect_value_2: 0 },
                { display_id: 9, effect_value_0: 1, effect_value_1: 0, effect_value_2: 0 }
              ]
            }
          ]
        }
      ],
      career: baseCareer,
      spPlan,
      spStrategy: 'rating',
      spSort: 'efficiency',
      catalog
    });

    const c1 = analyzed[0]!;
    const c2 = analyzed[1]!;

    // Lowest bond excluded Kitasan (slot 1) -> gave +5 to Super Creek (slot 2), unlocking Rainbow!
    expect(c1.preview.bondDeltasBySlot.has(1)).toBe(false);
    expect(c1.preview.bondDeltasBySlot.get(2)).toBe(5);
    expect(c1.preview.energyDelta).toBeNull();
    expect(c1.branches[0]?.hasBadConditionRisk).toBe(false);
    expect(
      c1.branches[0]?.impacts.some((p) => p.label.includes('Super') && p.label.includes('Rainbow'))
    ).toBe(true);
    expect(c1.branches[0]?.impacts.some((p) => p.label.includes('Safe'))).toBe(true);
    expect(c1.branches[0]?.skillInsights[0]?.slotTag).toContain('Chain #3');
    expect(c1.preview.highlightedSkillIds.has(200331)).toBe(true);

    // Choice 2 is RNG; branch 0 gets direct Corner Adept without double-counting the existing hint (ceiling delta == 0!)
    expect(c2.isRng).toBe(true);
    expect(c2.branches[0]?.spCeilingDelta).toBe(0);
    expect(c2.branches[0]?.skillInsights[0]?.slotTag).toMatch(/^Free \+\d+ Eval$/);
    expect(c2.branches[0]?.impacts.some((p) => /\+\d+ Eval pts$/.test(p.label))).toBe(true);
    expect(c2.branches[0]?.preview.statDeltas).toEqual([0, 0, 0, 15, 0]);
    expect(c2.branches[1]?.hasBadConditionRisk).toBe(true);

    // Empty hint list (estimatedFromBank=true) gaining a new hint must never produce negative spCeilingDelta
    const emptyPlan = solveSpKnapsack({
      budget: 120,
      floorScore: 10000,
      hasFastLearner: false,
      aptitudes: rawAptitudes,
      hints: [],
      strategy: 'rating',
      sortBy: 'efficiency'
    });
    expect(emptyPlan.estimatedFromBank).toBe(true);
    const fromEmpty = analyzeEventChoicesForCareer({
      choices: [
        {
          choice_number: 1,
          branches: [
            {
              branch_index: 0,
              gains: [
                { display_id: 6, effect_value_0: 200332, effect_value_1: 1, effect_value_2: 0 }
              ]
            }
          ]
        }
      ],
      career: { ...baseCareer, skillPoints: 120, skillHints: [] },
      spPlan: emptyPlan,
      spStrategy: 'rating',
      spSort: 'efficiency',
      catalog
    });
    expect(fromEmpty[0]?.branches[0]?.spCeilingDelta).toBeGreaterThanOrEqual(0);
    expect(fromEmpty[0]?.branches[0]?.skillInsights[0]?.slotTag).toContain('New Hint Lv.1');

    // Strip JP <atlas=.../> tags cleanly in local-master decoder
    const jpDecoded = decodeChoiceRewardGain(
      { display_id: 45, effect_value_0: 30, effect_value_1: 0, effect_value_2: 0 },
      {
        skills,
        choiceRewards: new Map([
          [
            45,
            {
              dispType: 0,
              t0: 1,
              t1: 0,
              t2: 0,
              text: '<atlas=SingleModeScenarioPioneer sprite=utx_ico_pioneer_resource_s_00/> 発展Pt <color=#FF6D26>+{0}</color>'
            }
          ]
        ])
      }
    );
    expect(jpDecoded[0]?.label).toBe('発展Pt +30');
  });
});

describe('career-sparks: mid-run readiness and exact post-career reroll odds', () => {
  it('decodes blue, pink, green, and white factor IDs accurately', () => {
    expect(decodeFactorId(303)).toMatchObject({
      color: 'blue',
      statIndex: 2,
      stars: 3,
      name: 'Power'
    });
    expect(decodeFactorId(2201)).toMatchObject({
      color: 'pink',
      aptitudeKey: 'pace',
      stars: 1,
      name: 'Pace'
    });
    expect(decodeFactorId(3202)).toMatchObject({
      color: 'pink',
      aptitudeKey: 'mile',
      stars: 2,
      name: 'Mile'
    });
    expect(decodeFactorId(10060103)).toMatchObject({ color: 'green', stars: 3 });
    expect(decodeFactorId(2003302)).toMatchObject({
      color: 'white',
      whiteKind: 'skill',
      stars: 2
    });
    expect(decodeFactorId(1000101)).toMatchObject({
      color: 'white',
      whiteKind: 'race',
      stars: 1
    });
  });

  it('computes exact live spark readiness, accurate 600-1099 blue rates, and distinct G1 saddle filtering', () => {
    expect(blueStarDistribution(599)).toEqual([0.9, 0.1, 0.0]);
    expect(blueStarDistribution(760)).toEqual([0.5, 0.45, 0.05]);
    expect(blueStarDistribution(1100)).toEqual([0.2, 0.7, 0.1]);

    // Saddle map: 10 -> group 37 (Arima), 14 & 147 -> group 24 (Takarazuka), while 1 (title), 40 (G2), 74 (G3) are non-G1!
    const g1Map = new Map<number, number>([
      [10, 37],
      [14, 24],
      [147, 24]
    ]);
    expect(countDistinctG1SparkWins([1, 10, 40, 74, 14, 147], g1Map)).toBe(2);

    const readiness = computeLiveSparkReadiness({
      stats: [1150, 560, 620, 400, 1080],
      rawAptitudes: {
        ground: ['A', 'G'],
        distance: ['E', 'A', 'A', 'B'],
        style: ['D', 'A', 'C', 'G']
      },
      learnedSkillIds: [200332, 200352],
      winSaddleIds: [1, 10, 40, 74, 14, 147],
      g1SaddleGroups: g1Map
    });

    // 1150 -> 2%, 560 -> 0%, 620 -> 1%, 400 -> 0%, 1080 -> 1% => 4.0%
    expect(readiness.any3StarBluePct).toBe(4.0);
    // WIT 1080 is only 20 away from 1100 (closer than STA 560 which is 40 away from 600)
    expect(readiness.closestNudge).toEqual({
      shortLabel: 'WIT',
      target: 1100,
      deficit: 20,
      gainPct: 1.0
    });
    expect(readiness.eligiblePinkKeys).toEqual(['turf', 'mile', 'medium', 'pace']);
    expect(readiness.pinkPerAptPct).toBe(25);
    // 2 normal skills (0.4) + 2 distinct G1 wins (0.4) + 1 scenario (0.2) = 1.0
    expect(readiness.expectedWhites).toBe(1.0);
  });

  it('recommends REROLL on a weak 1★ roll and KEEP on a 3★ multi-white roll with exact target math', () => {
    const weakOdds = computeSparkRerollOdds({
      factors: SAMPLE_CAREER_FACTORS,
      targets: {
        priority: 'balanced',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set()
      }
    });

    // Stats: [1180, 640, 1120, 480, 760] -> 2% + 1% + 2% + 0% + 1% = 6.0% any 3★ Blue
    expect(weakOdds.any3StarBluePct).toBe(6.0);
    expect(weakOdds.betterOverallPct).toBeGreaterThan(65);
    expect(weakOdds.verdict).toBe('reroll');

    // Filtering Pink to Mile out of 5 eligible A/S aptitudes (Turf, Mile, Medium, Pace, Late) -> 20%
    const filteredOdds = computeSparkRerollOdds({
      factors: SAMPLE_CAREER_FACTORS,
      targets: {
        priority: 'pink',
        wantedBlueStats: new Set([0, 2]),
        wantedPinkKeys: new Set(['mile'])
      }
    });
    expect(filteredOdds.eligiblePinkKeys).toEqual(['turf', 'mile', 'medium', 'pace', 'late']);
    expect(filteredOdds.targetPinkHitPct).toBe(20);
    // Speed (1180) + Power (1120) -> 0.2*10% + 0.2*10% = 4.0% wanted 3★ Blue
    expect(filteredOdds.wanted3StarBluePct).toBe(4.0);

    // God roll: 3★ Speed + 3★ Mile + 6 whites -> strongly KEEP
    const strongOdds = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        factors: [103, 3203, 10060103, 2003302, 2003502, 2001302, 1000102, 1000202, 3000102]
      },
      targets: {
        priority: 'balanced',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set()
      }
    });
    expect(strongOdds.betterOverallPct).toBeLessThan(10);
    expect(strongOdds.verdict).toBe('keep');

    const cmp = compareFactorRolls({
      originalIds: [401, 2201, 2003301],
      rerollIds: [103, 3202, 2003302, 1000102],
      targets: {
        priority: 'balanced',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set()
      }
    });
    expect(cmp.winner).toBe('reroll');
    expect(cmp.blueDeltaStars).toBe(2);
    expect(cmp.whiteDeltaCount).toBe(1);
  });
});

describe('wire parsers and master catalog enrichment', () => {
  it('parses career.factors, career.race_result, and veterans.delta fallback cleanly', () => {
    const factorsEnv: ClientEnvelope = {
      protocolVersion: 1,
      messageId: 'm1',
      sequence: 1,
      timestamp: '2026-12-06T00:00:00Z',
      type: 'career.factors',
      mode: 'snapshot',
      payload: {
        capture_id: 'c1',
        trained_chara_id: 55,
        card_id: 100601,
        scenario_id: 5,
        rank_score: 18500,
        rarity: 4,
        stats: [1200, 700, 1100, 500, 800],
        aptitudes: { ground: [7, 6], distance: [3, 7, 7, 6], style: [3, 7, 7, 4] },
        factors: [401, 2201],
        candidate_factors: [103, 2202],
        reroll_count: 1,
        max_reroll_count: 1,
        skill_ids: [200332],
        win_saddle_ids: [1001],
        stage: 'reroll'
      }
    };
    const parsedFactors = parseLiveCareerFactors(factorsEnv);
    expect(parsedFactors?.stage).toBe('reroll');
    expect(parsedFactors?.candidate_factors).toEqual([103, 2202]);

    const raceEnv: ClientEnvelope = {
      protocolVersion: 1,
      messageId: 'm2',
      sequence: 2,
      timestamp: '2026-12-06T00:00:01Z',
      type: 'career.race_result',
      mode: 'event',
      payload: {
        capture_id: 'c2',
        turn: 36,
        program_id: 1020,
        result_rank: 1,
        stat_gains: [15, 0, 0, 0, 0],
        skill_points: 67,
        energy_delta: -15,
        fans: 24000
      }
    };
    const parsedRace = parseLiveRaceResult(raceEnv);
    expect(parsedRace?.skill_points).toBe(67);
    expect(parsedRace?.fans).toBe(24000);

    const deltaEnv: ClientEnvelope = {
      protocolVersion: 1,
      messageId: 'm3',
      sequence: 3,
      timestamp: '2026-12-06T00:00:02Z',
      type: 'veterans.delta',
      mode: 'delta',
      payload: {
        upserts: [
          {
            trained_chara_id: 77,
            card_id: 100601,
            scenario_id: 1,
            rank_score: 16200,
            rarity: 3,
            speed: 1120,
            stamina: 620,
            power: 900,
            guts: 450,
            wiz: 650,
            proper_ground_turf: 7,
            proper_ground_dirt: 6,
            proper_distance_short: 3,
            proper_distance_mile: 7,
            proper_distance_middle: 7,
            proper_distance_long: 6,
            proper_running_style_nige: 3,
            proper_running_style_senko: 7,
            proper_running_style_sashi: 7,
            proper_running_style_oikomi: 4,
            factor_info_array: [
              { factor_id: 501, level: 0 },
              { factor_id: 2201, level: 0 }
            ],
            skill_array: [{ skill_id: 200332, level: 1 }],
            win_saddle_id_array: [1001, 1002]
          }
        ]
      }
    };
    const fromDelta = parseCareerFactorsFromVeteransDelta(deltaEnv, 100601);
    expect(fromDelta?.factors).toEqual([501, 2201]);
    expect(fromDelta?.stats).toEqual([1120, 620, 900, 450, 650]);
  });

  it('parses enriched support effects, race course fields, and factors from master catalog wire JSON', () => {
    const cat = parseLocalMasterCatalog({
      source: 'local_master_mdb',
      region: 'global',
      support_cards: [
        {
          id: 30028,
          chara_id: 1068,
          name: '[Fire at My Heels] Kitasan Black',
          title: '[Fire at My Heels]',
          chara_name: 'Kitasan Black',
          rarity: 3,
          command_id: 101,
          support_card_type: 1,
          effects: [{ effect_type: 15, values: [-1, -1, -1, -1, -1, -1, -1, -1, 5, 5, 5] }],
          unique_effect: { lv: 30, type_0: 8, value_0: 10, type_1: 0, value_1: 0 }
        }
      ],
      support_card_levels: { '3': [0, 100, 250] },
      races: [
        {
          id: 1020,
          base_program_id: 0,
          race_instance_id: 1020,
          race_id: 1020,
          name: 'Takarazuka Kinen',
          grade: 100,
          thumbnail_id: 1020,
          month: 6,
          half: 2,
          race_permission: 3,
          need_fan_count: 20000,
          distance: 2200,
          ground: 1,
          fan_count: 15000,
          filly_only: false,
          has_g1_spark: true
        }
      ],
      g1_saddle_groups: { '10': 37, '14': 24 },
      factors: {
        '103': { name: 'Speed', factor_type: 1, rarity: 3 },
        '2202': { name: 'Mile', factor_type: 2, rarity: 2 }
      }
    });

    expect(cat.supportCardCharaIds.get(30028)).toBe(1068);
    expect(cat.supportCardEffects.get(30028)?.effects[0]?.effectType).toBe(15);
    expect(cat.supportCardLevels.get(3)).toEqual([0, 100, 250]);
    expect(cat.racePrograms.get(1020)?.distance).toBe(2200);
    expect(cat.racePrograms.get(1020)?.hasG1Spark).toBe(true);
    expect(cat.g1SaddleGroups.get(10)).toBe(37);
    expect(cat.factors.get(103)?.name).toBe('Speed');

    const vm = buildLiveCareerViewModel({
      turn: SAMPLE_CAREER_TURN,
      packet: SAMPLE_CAREER_PACKET,
      catalog: emptyCatalog(),
      isSample: true
    });
    expect(vm?.deckBonuses.hasMasterData).toBe(true);
    expect(vm?.deckBonuses.raceBonusPct).toBeGreaterThan(0);
    expect(vm?.bestRaceToday?.name).toBe('Takarazuka Kinen');
    expect(vm?.sparkReadiness.any3StarBluePct).toBeGreaterThan(0);
    expect(vm?.sparkReadiness.expectedWhites).toBeGreaterThanOrEqual(1.4);
  });

  it('preserves Skill Explorer win points inside buildPreviewSpPlan during facility or event preview', () => {
    const previewPlan = buildPreviewSpPlan({
      career: {
        skillPoints: 200,
        ratingFloor: 14000,
        hasFastLearner: false,
        rawAptitudes: {
          ground: ['A', 'E'],
          distance: ['E', 'A', 'A', 'B'],
          style: ['D', 'A', 'B', 'E']
        },
        learnedSkills: [],
        skillHints: [
          {
            skillId: 200332,
            name: 'Corner Adept ○',
            hintLevel: 2,
            rarity: 'normal',
            skillData: {
              skill_id: 200332,
              name: 'Corner Adept ○',
              rarity: 1,
              icon: '',
              baseCost: 180,
              gradeValue: 217
            }
          }
        ]
      },
      skillsCatalog: new Map(),
      spDelta: 20,
      strategy: 'race',
      sortBy: 'explorer',
      explorerPointsBySkillId: new Map([
        [
          200332,
          {
            skillId: 200332,
            win: 1.9,
            winAlone: 1.9,
            expected: 1.9,
            rate: 1,
            mean: 0.5,
            courses: 10,
            sections: new Array<number>(24).fill(0),
            forced: 0
          }
        ]
      ])
    });

    expect(previewPlan.rows[0]?.explorerWinPts).toBeCloseTo(1.9, 4);
    expect(previewPlan.rows[0]?.explorerWinPer100Sp).toBeGreaterThan(0);
  });
});
