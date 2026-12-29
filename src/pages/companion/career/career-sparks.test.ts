import { afterEach, describe, expect, it } from 'vitest';
import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
import type { SkillData } from '@/lib/game-data/skills/skills';
import {
  careerPacketLineage,
  extractPacketWinSaddleIds,
  type LiveCareerPacketPayload
} from '../companion-live-state';
import type { MasterFactorEntry } from './local-master';
import {
  applySparkLoopPreset,
  blueStarDistribution,
  collectWhiteCandidateProbs,
  compareFactorRolls,
  computeLiveSparkReadiness,
  computeSparkRerollOdds,
  countDistinctG1SparkWins,
  decodeFactorId,
  decodeFactorRoll,
  deriveLoopWhiteKeysFromCandidates,
  evaluateInspirationRoll,
  extractEligiblePinkKeys,
  formatSparkOneInN,
  formatSparkPct,
  formatSparkRarityOdds,
  formatSparkRaritySummary,
  getSparkLoopPreset,
  isPlusSparkName,
  loadStoredSparkTargets,
  loopSkillWhiteTargetKey,
  pickSparkDistributionMilestones,
  rankStarDistribution,
  SAMPLE_CAREER_FACTORS,
  SAMPLE_CAREER_FACTORS_REROLL_CANDIDATES,
  SAMPLE_CAREER_FACTORS_REROLL_MID,
  SAMPLE_FACTORS_CATALOG,
  saveStoredSparkTargets,
  scenarioIconForSpark,
  scenarioSparkLabel,
  scoreDecodedSparkRoll,
  SPARK_LOOP_PRESETS,
  SPARK_TARGETS_STORAGE_KEY,
  storedSparkTargetsToRerollTargets,
  stripPlusSuffix,
  whiteCandidateKeyForFactor,
  whiteCandidateMatchesTargetKey,
  type PinkAptitudeKey,
  type SparkWhiteCountBucket
} from './career-sparks';

function makeSkillsCatalog(): Map<number, SkillData> {
  return new Map<number, SkillData>([
    [
      100061,
      {
        skill_id: 100061,
        name: 'Triumphant Pulse',
        rarity: 4,
        icon: 'utx_ico_skill_20013',
        unique: true
      }
    ],
    [
      900061,
      {
        skill_id: 900061,
        name: 'Triumphant Pulse (Inherited)',
        rarity: 4,
        icon: 'utx_ico_skill_20013',
        inherited: true
      }
    ],
    [
      200331,
      { skill_id: 200331, name: 'Professor of Curvature', rarity: 2, icon: 'utx_ico_skill_20012' }
    ],
    [200332, { skill_id: 200332, name: 'Corner Adept ○', rarity: 1, icon: 'utx_ico_skill_20011' }],
    [
      200351,
      { skill_id: 200351, name: 'Straightaway Adept ◎', rarity: 1, icon: 'utx_ico_skill_20011' }
    ],
    [
      200999,
      {
        skill_id: 200999,
        name: 'Out of Sorts ×',
        rarity: 1,
        icon: 'utx_ico_skill_20014',
        gradeValue: -100
      }
    ]
  ]);
}

describe('career-sparks decoding and probabilities', () => {
  it('decodes blue, pink, green, race, and scenario sparks with catalog fallback', () => {
    const skills = makeSkillsCatalog();

    expect(decodeFactorId(103, SAMPLE_FACTORS_CATALOG, skills)).toMatchObject({
      id: 103,
      name: 'Speed',
      color: 'blue',
      stars: 3,
      statIndex: 0
    });
    expect(decodeFactorId(502)).toMatchObject({
      name: 'Wit',
      color: 'blue',
      stars: 2,
      statIndex: 4
    });
    expect(decodeFactorId(3403)).toMatchObject({
      name: 'Long',
      color: 'pink',
      stars: 3,
      aptitudeKey: 'long'
    });
    expect(decodeFactorId(10060102, SAMPLE_FACTORS_CATALOG, skills)).toMatchObject({
      name: 'Triumphant Pulse',
      color: 'green',
      stars: 2
    });
    expect(decodeFactorId(1000101, SAMPLE_FACTORS_CATALOG, skills)).toMatchObject({
      name: 'February S.',
      color: 'white',
      whiteKind: 'race',
      stars: 1
    });
    expect(decodeFactorId(3000102, SAMPLE_FACTORS_CATALOG, skills)).toMatchObject({
      name: 'URA Finale',
      color: 'white',
      whiteKind: 'scenario',
      stars: 2
    });

    const roll = decodeFactorRoll(
      [0, -5, 103, 3202, 10060102, 1000101, 3000102, 2003302],
      SAMPLE_FACTORS_CATALOG,
      skills
    );
    expect(roll.blue?.statIndex).toBe(0);
    expect(roll.pink?.aptitudeKey).toBe('mile');
    expect(roll.green?.stars).toBe(2);
    expect(roll.whiteCount).toBe(3);
    expect(roll.whiteStarTotal).toBe(5);
    expect(roll.whites.map((w) => w.stars)).toEqual([2, 2, 1]);
  });

  it('computes blue and rank star distributions across thresholds', () => {
    expect(blueStarDistribution(0)).toEqual([0.9, 0.1, 0]);
    expect(blueStarDistribution(599)).toEqual([0.9, 0.1, 0]);
    expect(blueStarDistribution(600)).toEqual([0.5, 0.45, 0.05]);
    expect(blueStarDistribution(1099)).toEqual([0.5, 0.45, 0.05]);
    expect(blueStarDistribution(1100)).toEqual([0.2, 0.7, 0.1]);

    expect(rankStarDistribution(15000)).toEqual([0.5, 0.45, 0.05]);
    expect(rankStarDistribution(17500)).toEqual([0.2, 0.7, 0.1]);
    expect(rankStarDistribution(28800)).toEqual([0.175, 0.7, 0.125]);
  });

  it('deduplicates G1 saddle groups and extracts eligible A/S pink keys', () => {
    const g1Map = new Map<number, number>([
      [10, 37],
      [11, 37],
      [14, 24]
    ]);
    expect(countDistinctG1SparkWins([10, 11, 14, 999], g1Map)).toBe(2);
    expect(countDistinctG1SparkWins([10, 10, 14])).toBe(2);
    expect(countDistinctG1SparkWins([])).toBe(0);

    expect(
      extractEligiblePinkKeys({
        ground: ['S', 'B'],
        distance: ['C', 'A', 'B', 'A'],
        style: ['G', 'A', 'S', 'D']
      })
    ).toEqual(['turf', 'mile', 'long', 'pace', 'late']);

    expect(
      extractEligiblePinkKeys({
        ground: [6, 6],
        distance: [5, 5, 5, 5],
        style: [5, 5, 5, 5]
      })
    ).toEqual(['turf']);
    expect(extractEligiblePinkKeys(null)).toEqual(['turf', 'medium', 'pace']);
  });

  describe('evolved skills', () => {
    const skills = new Map<number, SkillData>([
      [200541, { skill_id: 200541, name: 'Escape Artist', rarity: 2, icon: '' }],
      [
        102001211,
        {
          skill_id: 102001211,
          name: 'Breakaway Scheme',
          rarity: 6,
          icon: '',
          evolvesFrom: 200541
        }
      ]
    ]);

    it('rolls the white spark of the gold skill at the gold chance', () => {
      const odds = computeSparkRerollOdds({
        factors: { ...SAMPLE_CAREER_FACTORS, skill_ids: [102001211], win_saddle_ids: [] },
        targets: {
          priority: 'balanced',
          wantedBlueStats: new Set(),
          wantedPinkKeys: new Set()
        },
        factorsCatalog: new Map([
          [2005401, { id: 2005401, name: 'Fast-Paced', factorType: 4, rarity: 1 }]
        ]),
        skillsCatalog: skills
      });

      const candidate = odds.whiteCandidates.find((entry) => entry.key === 'skill:20054');

      expect(candidate).toMatchObject({ id: 200541, name: 'Fast-Paced', isGoldSource: true });
      expect(candidate?.procPct).toBe(40);
    });

    it('counts the skill once when its gold skill is also listed', () => {
      const probs = collectWhiteCandidateProbs({
        skillIds: [200541, 102001211],
        skillsCatalog: skills,
        g1WinCount: 0,
        includeScenario: false
      });

      expect(probs).toEqual([0.4]);
    });
  });

  it('filters non-white-eligible skills and weights gold/double-circle skills accurately', () => {
    const skills = makeSkillsCatalog();
    const probs = collectWhiteCandidateProbs({
      skillIds: [100061, 900061, 200331, 200331, 200351, 200332, 200999],
      skillsCatalog: skills,
      g1WinCount: 2,
      includeScenario: true
    });
    expect(probs).toEqual([0.4, 0.25, 0.2, 0.2, 0.2, 0.2]);

    const noScenario = collectWhiteCandidateProbs({
      skillIds: [200332],
      skillsCatalog: skills,
      g1WinCount: 1,
      includeScenario: false
    });
    expect(noScenario).toEqual([0.2, 0.2]);
  });
});

describe('career-sparks scoring, readiness, reroll odds, and comparison', () => {
  it('uses each veteran once for a skill and preserves each direct parent’s best stars', () => {
    const lineage = careerPacketLineage({
      capture_id: 'test',
      turn: 78,
      card_id: 100601,
      scenario_id: 1,
      fans: 0,
      deck_ids: [],
      kind: 'home',
      career_static: {},
      data: {
        single_mode_load_common: {
          chara_info: {
            succession_chara_array: [
              { position_id: 20, card_id: 100401, factor_id_array: [2003301, 2003303] },
              {
                position_id: 10,
                card_id: 100301,
                factor_info_array: [{ factor_id: 200330, level: 2 }]
              },
              { position_id: 11, card_id: 100201, factor_id_array: [2003301] },
              { position_id: 11, card_id: 100201, factor_id_array: [2003301] },
              { position_id: 111, card_id: 100901, factor_id_array: [2003302] },
              null
            ]
          }
        }
      }
    });
    const targets = {
      priority: 'whites' as const,
      wantedBlueStats: new Set<number>(),
      wantedPinkKeys: new Set<PinkAptitudeKey>(),
      wantedWhiteKeys: new Set(['skill:20033'])
    };
    const factors = {
      ...SAMPLE_CAREER_FACTORS,
      factors: [103],
      skill_ids: [200331],
      win_saddle_ids: [],
      lineage
    };

    const odds = computeSparkRerollOdds({
      factors,
      targets,
      factorsCatalog: SAMPLE_FACTORS_CATALOG,
      skillsCatalog: makeSkillsCatalog()
    });

    const key = 'skill:20033';
    expect(odds.lineage.memberCount).toBe(3);
    expect(odds.lineage.counts.get(key)).toBe(3);
    const starsByParent = odds.lineage.parents.map((parent) => [
      parent.cardId,
      parent.stars.get(key)
    ]);
    expect(starsByParent).toEqual([
      [100301, 2],
      [100401, 3]
    ]);
    expect(odds.whiteCandidates.find((skill) => skill.key === key)?.procPct).toBe(53.2);
    expect(odds.betterTargetsOneRollPct).toBe(53.2);
    expect(odds.expectedWhites).toBe(0.7);
  });

  it('respects a zero reroll budget and omits unavailable parent columns', () => {
    const odds = computeSparkRerollOdds({
      factors: { ...SAMPLE_CAREER_FACTORS, max_reroll_count: 0 },
      targets: { priority: 'balanced', wantedBlueStats: new Set(), wantedPinkKeys: new Set() }
    });

    expect(odds.rerollsRemaining).toBe(0);
    expect(odds.betterTargetsRemainingPct).toBe(0);
    expect(odds.lineage.parents).toEqual([]);
  });

  it('computes live spark readiness and closest stat threshold nudge', () => {
    const readiness = computeLiveSparkReadiness({
      stats: [1150, 540, 1085, 450, 720],
      rawAptitudes: {
        ground: ['A', 'C'],
        distance: ['B', 'A', 'A', 'D'],
        style: ['C', 'A', 'B', 'G']
      },
      learnedSkillIds: [200331, 200332],
      skillsCatalog: makeSkillsCatalog(),
      g1WinCount: 3
    });

    expect(readiness.any3StarBluePct).toBe(4);
    expect(readiness.closestNudge).toEqual({
      shortLabel: 'PWR',
      target: 1100,
      deficit: 15,
      gainPct: 1
    });
    expect(readiness.eligiblePinkKeys).toEqual(['turf', 'mile', 'medium', 'pace']);
    expect(readiness.pinkPerAptPct).toBe(25);
    expect(readiness.expectedWhites).toBe(1.4);
  });

  it('computes reroll odds, white buckets, and user-facing verdicts cleanly', () => {
    const rerollResult = computeSparkRerollOdds({
      factors: SAMPLE_CAREER_FACTORS,
      targets: {
        priority: 'balanced',
        wantedBlueStats: new Set([0, 2]),
        wantedPinkKeys: new Set(['mile', 'medium'])
      },
      factorsCatalog: SAMPLE_FACTORS_CATALOG,
      skillsCatalog: makeSkillsCatalog()
    });

    expect(rerollResult.verdict).toBe('reroll');
    expect(rerollResult.verdictLabel).toBe('Reroll');
    expect(rerollResult.wanted3StarBluePct).toBe(4);
    expect(rerollResult.targetPinkHitPct).toBe(40);
    expect(rerollResult.whiteCountBuckets.filter((b) => b.isOriginal)).toHaveLength(1);

    const bucketSum = rerollResult.whiteCountBuckets.reduce((acc, b) => acc + b.pct, 0);
    expect(bucketSum).toBeGreaterThan(98);
    expect(bucketSum).toBeLessThan(102);

    expect(rerollResult.summary).not.toMatch(/[\u2014\u00B7;]/);
    expect(rerollResult.verdictLabel).not.toMatch(/[\u2014\u00B7;]/);

    const strongKeep = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        factors: [103, 3203, 10060103, 2003302, 2001302, 1000102, 1001202, 1002302, 3000102]
      },
      targets: {
        priority: 'balanced',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set()
      },
      factorsCatalog: SAMPLE_FACTORS_CATALOG
    });

    expect(strongKeep.verdict).toBe('keep');
    expect(strongKeep.verdictLabel).toBe('Keep');
    expect(strongKeep.betterOverallPct).toBeLessThan(20);
    expect(strongKeep.currentRarity.topPct).toBeLessThan(2);
    expect(strongKeep.currentRarity.oneInN).toBeGreaterThanOrEqual(50);
    expect(strongKeep.currentRarity.rarityTier).toBe('mythic');
    expect(strongKeep.currentRarity.rarityLabel).toBe('God Roll');

    const starBucketSum = strongKeep.whiteStarBuckets.reduce((acc, b) => acc + b.pct, 0);
    expect(starBucketSum).toBeGreaterThan(98);
    expect(starBucketSum).toBeLessThan(102);

    const qualityBucketSum = strongKeep.rollQualityBuckets.reduce((acc, b) => acc + b.pct, 0);
    expect(qualityBucketSum).toBeGreaterThan(98);
    expect(qualityBucketSum).toBeLessThan(102);

    expect(strongKeep.blueStarPoolPct.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 0);
    expect(strongKeep.rankStarPoolPct.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 0);

    const withCandidate = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        candidate_factors: [...SAMPLE_CAREER_FACTORS_REROLL_CANDIDATES],
        reroll_count: 1,
        stage: 'reroll'
      },
      targets: {
        priority: 'balanced',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set()
      },
      factorsCatalog: SAMPLE_FACTORS_CATALOG,
      skillsCatalog: makeSkillsCatalog()
    });
    expect(withCandidate.candidateRarity).not.toBeNull();
    expect(withCandidate.candidateRarity!.topPct).toBeLessThan(withCandidate.currentRarity.topPct);
    expect(withCandidate.candidateRarity!.oneInN).toBeGreaterThan(
      withCandidate.currentRarity.oneInN
    );
    expect(withCandidate.currentRarity.pinkBottomPct).toBeCloseTo(20, 0);
    expect(withCandidate.candidateRarity!.pinkTopPct).toBeCloseTo(80, 0);
    expect(withCandidate.candidateRarity!.pinkBottomPct).toBeCloseTo(90, 0);
    expect(withCandidate.currentRarity.blueBottomPct).toBeCloseTo(
      withCandidate.blueStarPoolPct[0],
      0
    );
    expect(withCandidate.rollQualityBuckets.some((b) => b.isCandidate)).toBe(true);
  });

  it('shifts scoring weights according to target priority', () => {
    const roll3BlueNoWhites = decodeFactorRoll([103, 2201], SAMPLE_FACTORS_CATALOG);
    const roll1BlueManyWhites = decodeFactorRoll(
      [401, 2201, 2003302, 2001302, 1000102, 1001202, 3000102],
      SAMPLE_FACTORS_CATALOG
    );

    const bluePriorityDiff =
      scoreDecodedSparkRoll(roll3BlueNoWhites, {
        priority: 'blue',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set()
      }) -
      scoreDecodedSparkRoll(roll1BlueManyWhites, {
        priority: 'blue',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set()
      });

    const whitePriorityDiff =
      scoreDecodedSparkRoll(roll3BlueNoWhites, {
        priority: 'whites',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set()
      }) -
      scoreDecodedSparkRoll(roll1BlueManyWhites, {
        priority: 'whites',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set()
      });

    expect(bluePriorityDiff).toBeGreaterThan(0);
    expect(whitePriorityDiff).toBeLessThan(0);
  });

  it('compares original and reroll factor sets with clear user-facing deltas', () => {
    const rerollWins = compareFactorRolls({
      originalIds: SAMPLE_CAREER_FACTORS.factors,
      rerollIds: SAMPLE_CAREER_FACTORS_REROLL_CANDIDATES,
      targets: {
        priority: 'balanced',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set()
      },
      factorsCatalog: SAMPLE_FACTORS_CATALOG,
      skillsCatalog: makeSkillsCatalog()
    });

    expect(rerollWins.winner).toBe('reroll');
    expect(rerollWins.blueDeltaStars).toBe(2);
    expect(rerollWins.pinkDeltaStars).toBe(1);
    expect(rerollWins.whiteDeltaCount).toBe(3);
    expect(rerollWins.summary).toContain('Pick Reroll');
    expect(rerollWins.summary).not.toContain('pts');
    expect(rerollWins.summary).not.toMatch(/[\u2014\u00B7;]/);

    const originalWins = compareFactorRolls({
      originalIds: SAMPLE_CAREER_FACTORS_REROLL_CANDIDATES,
      rerollIds: SAMPLE_CAREER_FACTORS.factors,
      targets: {
        priority: 'balanced',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set()
      },
      factorsCatalog: SAMPLE_FACTORS_CATALOG
    });

    expect(originalWins.winner).toBe('original');
    expect(originalWins.summary).toContain('Keep Original');
    expect(originalWins.summary).not.toContain('pts');
    expect(originalWins.summary).not.toMatch(/[\u2014\u00B7;]/);

    const tied = compareFactorRolls({
      originalIds: [103, 3202, 2003302],
      rerollIds: [103, 3202, 2003302],
      targets: {
        priority: 'balanced',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set()
      },
      factorsCatalog: SAMPLE_FACTORS_CATALOG
    });

    expect(tied.winner).toBe('tie');
    expect(tied.blueDeltaStars).toBe(0);
    expect(tied.pinkDeltaStars).toBe(0);
    expect(tied.whiteDeltaCount).toBe(0);
    expect(tied.summary).not.toMatch(/[\u2014\u00B7;]/);
  });

  it('evaluates inspiration roll quality from live event and Turn 30->31 / 54->55 history diff', () => {
    const skills = makeSkillsCatalog();

    const beforeT30 = {
      turn: 30,
      cardId: 100601,
      scenarioId: 5,
      stats: [520, 380, 460, 290, 410] as [number, number, number, number, number],
      energy: 70,
      skillPoints: 300,
      fans: 24000,
      mood: 4,
      evaluationValue: 9200,
      aptitudes: {
        ground: [7, 6] as [number, number],
        distance: [3, 7, 7, 6] as [number, number, number, number],
        style: [3, 7, 7, 4] as [number, number, number, number]
      },
      skillTips: [{ group_id: 20033, rarity: 1, level: 1 }],
      timestamp: '2026-12-07T10:00:00Z'
    };

    const afterT31 = {
      ...beforeT30,
      turn: 31,
      stats: [562, 396, 488, 302, 430] as [number, number, number, number, number],
      aptitudes: {
        ground: [7, 6] as [number, number],
        distance: [3, 8, 7, 6] as [number, number, number, number],
        style: [3, 7, 7, 4] as [number, number, number, number]
      },
      skillTips: [
        { group_id: 20033, rarity: 1, level: 3 },
        { group_id: 20035, rarity: 1, level: 2 }
      ]
    };

    const highEval = evaluateInspirationRoll({
      turn: 31,
      beforeEntry: beforeT30,
      afterEntry: afterT31,
      inspirationEvent: {
        capture_id: 'insp-31',
        turn: 31,
        card_id: 100601,
        scenario_id: 5,
        factors: [
          { factor_id: 103, position_id: 1, chara_id: 100101, level: 3 },
          { factor_id: 3202, position_id: 2, chara_id: 100201, level: 2 },
          { factor_id: 2003302, position_id: 1, chara_id: 100101, level: 2 },
          { factor_id: 3000102, position_id: 2, chara_id: 100201, level: 2 }
        ],
        stats: [562, 396, 488, 302, 430],
        aptitudes: afterT31.aptitudes,
        skill_tips: afterT31.skillTips
      },
      factorsCatalog: SAMPLE_FACTORS_CATALOG,
      skillsCatalog: skills
    });

    expect(highEval.phaseLabel).toBe('Classic Inspiration');
    expect(highEval.verdict).toBe('high');
    expect(highEval.verdictLabel).toBe('High Roll');
    expect(highEval.hasStatDiff).toBe(true);
    expect(highEval.totalStatGain).toBe(118);
    expect(highEval.aptitudeUpgrades).toEqual([
      { category: 'distance', label: 'Mile', fromGrade: 'A', toGrade: 'S', isS: true }
    ]);
    expect(highEval.hintGains).toHaveLength(2);
    expect(highEval.totalSpSaved).toBeGreaterThan(0);
    expect(highEval.proccedSparks.map((s) => s.color)).toEqual(['blue', 'pink', 'white', 'white']);
    expect(highEval.summaryLine).not.toMatch(/[\u2014\u00B7;]/);

    const historyOnly = evaluateInspirationRoll({
      turn: 55,
      beforeEntry: {
        ...beforeT30,
        turn: 54,
        skillTips: []
      },
      afterEntry: {
        ...beforeT30,
        turn: 55,
        stats: [540, 390, 470, 295, 415],
        skillTips: []
      },
      factorsCatalog: SAMPLE_FACTORS_CATALOG,
      skillsCatalog: skills
    });

    expect(historyOnly.phaseLabel).toBe('Senior Inspiration');
    expect(historyOnly.hasStatDiff).toBe(true);
    expect(historyOnly.totalStatGain).toBe(50);
    expect(historyOnly.proccedSparks).toEqual([]);
    expect(historyOnly.verdict).toBe('low');
    expect(historyOnly.summaryLine).not.toMatch(/[\u2014\u00B7;]/);
  });

  it('extracts win_saddle_id_array from single_mode_load_common-wrapped packets for spark readiness', () => {
    const wrappedPacket: LiveCareerPacketPayload = {
      capture_id: 'cap-wrapped-78',
      turn: 78,
      card_id: 100601,
      scenario_id: 5,
      fans: 280000,
      deck_ids: [30028],
      kind: 'home',
      career_static: {},
      data: {
        single_mode_load_common: {
          chara_info: { card_id: 100601 },
          race_history: [],
          win_saddle_id_array: [10, 11, 14, 15, 27]
        }
      }
    };

    const g1Groups = new Map<number, number>([
      [10, 37],
      [11, 37],
      [14, 24],
      [15, 25],
      [27, 42]
    ]);
    const saddleIds = extractPacketWinSaddleIds(wrappedPacket);
    expect(saddleIds).toEqual([10, 11, 14, 15, 27]);

    const readiness = computeLiveSparkReadiness({
      stats: [1200, 720, 1140, 520, 840],
      rawAptitudes: {
        ground: ['A', 'B'],
        distance: ['C', 'A', 'A', 'B'],
        style: ['C', 'A', 'A', 'C']
      },
      learnedSkillIds: [200331, 200332],
      skillsCatalog: makeSkillsCatalog(),
      winSaddleIds: saddleIds,
      g1SaddleGroups: g1Groups
    });

    expect(readiness.whiteCandidateCount).toBe(7);
    expect(readiness.expectedWhites).toBe(1.6);
  });
});

describe('career-sparks view-model additions and formatting helpers', () => {
  it('exposes whiteCount rarity metrics with clamping and rounding', () => {
    const zeroWhites = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        factors: [101, 2201, 10060101],
        candidate_factors: [103, 3202, 10060102, 2003302, 2001302, 1001202, 1002301, 3000102]
      },
      targets: {
        priority: 'balanced',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set()
      },
      factorsCatalog: SAMPLE_FACTORS_CATALOG,
      skillsCatalog: makeSkillsCatalog()
    });

    expect(zeroWhites.currentRarity.whiteCountTopPct).toBe(100);
    expect(zeroWhites.currentRarity.whiteCountBottomPct).toBeGreaterThan(0);
    expect(zeroWhites.currentRarity.whiteCountBottomPct).toBeLessThan(100);
    expect(zeroWhites.currentRarity.whiteCountOneInN).toBe(1);
    expect(zeroWhites.candidateRarity).not.toBeNull();
    expect(zeroWhites.candidateRarity!.whiteCountTopPct).toBeLessThan(
      zeroWhites.currentRarity.whiteCountTopPct
    );
    expect(zeroWhites.candidateRarity!.whiteCountOneInN).toBeGreaterThan(1);

    const extremeWhites = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        skill_ids: [200332],
        win_saddle_ids: [],
        factors: [
          101, 2201, 10060101, 2003302, 2001302, 1000101, 1001202, 1002301, 3000102, 2003502,
          2004602, 2006502, 2010402
        ]
      },
      targets: {
        priority: 'balanced',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set()
      },
      factorsCatalog: SAMPLE_FACTORS_CATALOG,
      skillsCatalog: makeSkillsCatalog()
    });

    expect(extremeWhites.currentRarity.whiteCountTopPct).toBe(0.1);
    expect(extremeWhites.currentRarity.whiteCountOneInN).toBe(2000);
    expect(extremeWhites.currentRarity.whiteCountBottomPct).toBe(100);
  });

  it('computes expectedTotalStars, pinkPerAptPct, rareRollPct, and blueStatTiers', () => {
    const odds = computeSparkRerollOdds({
      factors: SAMPLE_CAREER_FACTORS,
      targets: {
        priority: 'balanced',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set()
      },
      factorsCatalog: SAMPLE_FACTORS_CATALOG,
      skillsCatalog: makeSkillsCatalog()
    });

    const [b1, b2, b3] = odds.blueStarPoolPct;
    const [r1, r2, r3] = odds.rankStarPoolPct;
    const expBlue = (b1 + 2 * b2 + 3 * b3) / 100;
    const expPink = (r1 + 2 * r2 + 3 * r3) / 100;
    expect(odds.expectedTotalStars).toBe(
      Math.round((expBlue + expPink + odds.expectedWhiteStars) * 10) / 10
    );

    expect(odds.pinkPerAptPct).toBe(20);
    expect(odds.rareRollPct).toBeGreaterThan(0);
    expect(odds.rareRollPct).toBeLessThanOrEqual(12);

    expect(odds.blueStatTiers).toEqual([
      { statIndex: 0, shortLabel: 'SPD', value: 1180, starPoolPct: [20, 70, 10], threeStarPct: 10 },
      { statIndex: 1, shortLabel: 'STA', value: 640, starPoolPct: [50, 45, 5], threeStarPct: 5 },
      { statIndex: 2, shortLabel: 'PWR', value: 1120, starPoolPct: [20, 70, 10], threeStarPct: 10 },
      { statIndex: 3, shortLabel: 'GUT', value: 480, starPoolPct: [90, 10, 0], threeStarPct: 0 },
      { statIndex: 4, shortLabel: 'WIT', value: 760, starPoolPct: [50, 45, 5], threeStarPct: 5 }
    ]);

    const threeAptOdds = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        aptitudes: {
          ground: [7, 4],
          distance: [4, 7, 4, 4],
          style: [4, 7, 4, 4]
        }
      },
      targets: {
        priority: 'balanced',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set()
      },
      factorsCatalog: SAMPLE_FACTORS_CATALOG
    });
    expect(threeAptOdds.pinkPerAptPct).toBe(33.3);
  });

  it('picks distribution milestones cleanly without zero-count, bogus 1-in-1, or star duplication', () => {
    const sampleBuckets: SparkWhiteCountBucket[] = [
      { count: 0, label: '0★', pct: 8, cumAtLeastPct: 100, isOriginal: false },
      { count: 1, label: '1★', pct: 12, cumAtLeastPct: 92, isOriginal: false },
      { count: 2, label: '2★', pct: 20, cumAtLeastPct: 80, isOriginal: false },
      { count: 3, label: '3★', pct: 18, cumAtLeastPct: 60, isOriginal: true },
      { count: 4, label: '4★', pct: 15, cumAtLeastPct: 42, isOriginal: false },
      { count: 5, label: '5★', pct: 12, cumAtLeastPct: 27, isOriginal: false },
      { count: 6, label: '6★+', pct: 15, cumAtLeastPct: 15, isOriginal: false }
    ];

    const milestones = pickSparkDistributionMilestones(sampleBuckets, '★');
    expect(milestones).toHaveLength(4);
    expect(milestones.every((m) => !m.label.startsWith('0'))).toBe(true);
    expect(milestones.every((m) => !m.label.includes('★★'))).toBe(true);
    expect(milestones[0]).toEqual({ label: '1★+', pctText: '92%', subText: '' });
    expect(milestones[3]).toEqual({ label: '6★+', pctText: '15%', subText: '1 in 7' });
    for (const m of milestones) {
      expect(m.subText).not.toBe('1 in 1');
      expect(m.label).not.toMatch(/[\u2014\u00B7;]/);
      expect(m.pctText).not.toMatch(/[\u2014\u00B7;]/);
      expect(m.subText).not.toMatch(/[\u2014\u00B7;]/);
    }

    const fewBuckets: SparkWhiteCountBucket[] = [
      { count: 0, label: '0', pct: 40, cumAtLeastPct: 100, isOriginal: false },
      { count: 1, label: '1', pct: 35, cumAtLeastPct: 60, isOriginal: true },
      { count: 2, label: '2+', pct: 25, cumAtLeastPct: 25, isOriginal: false }
    ];
    expect(pickSparkDistributionMilestones(fewBuckets, '')).toEqual([
      { label: '1+', pctText: '60%', subText: '' },
      { label: '2+', pctText: '25%', subText: '1 in 4' }
    ]);

    expect(
      pickSparkDistributionMilestones(
        [{ count: 0, label: '0', pct: 100, cumAtLeastPct: 100, isOriginal: true }],
        ''
      )
    ).toEqual([]);
  });

  it('formats spark percentages, 1-in-N odds, and rarity summaries without forbidden punctuation', () => {
    expect(formatSparkPct(0)).toBe('0%');
    expect(formatSparkPct(-2)).toBe('0%');
    expect(formatSparkPct(Number.NaN)).toBe('0%');
    expect(formatSparkPct(0.001)).toBe('<0.01%');
    expect(formatSparkPct(0.026)).toBe('0.03%');
    expect(formatSparkPct(4.26)).toBe('4.3%');
    expect(formatSparkPct(10)).toBe('10%');
    expect(formatSparkPct(58.4)).toBe('58%');

    expect(formatSparkOneInN(0)).toBe('1 in 10k+');
    expect(formatSparkOneInN(Number.NaN)).toBe('1 in 10k+');
    expect(formatSparkOneInN(20)).toBe('1 in 5');
    expect(formatSparkOneInN(1.1)).toBe('1 in 91');
    expect(formatSparkOneInN(0.05)).toBe('1 in 2.0k');
    expect(formatSparkOneInN(66.7)).toBe('');
    expect(formatSparkOneInN(99.9)).toBe('');
    expect(formatSparkOneInN(100)).toBe('');

    expect(formatSparkRarityOdds(1.1, 99.5)).toBe('1 in 91');
    expect(formatSparkRarityOdds(98.2, 1.8)).toBe('Bottom 2%');
    expect(formatSparkRarityOdds(99.9, 0.2)).toBe('Bottom 1%');
    expect(formatSparkRarityOdds(55, 62)).toBe('Top 55%');

    expect(formatSparkRaritySummary(0, 100)).toBe('Top <0.1% (1 in 10k+)');
    expect(formatSparkRaritySummary(1.1, 99.5)).toBe('Top 1.1% (1 in 91)');
    expect(formatSparkRaritySummary(98.2, 1.8)).toBe('Bottom 2%');
    expect(formatSparkRaritySummary(55, 62)).toBe('Top 55%');

    const strings = [
      formatSparkPct(0),
      formatSparkPct(4.2),
      formatSparkPct(65),
      formatSparkOneInN(0),
      formatSparkOneInN(0.05),
      formatSparkOneInN(1.1),
      formatSparkOneInN(66.7),
      formatSparkOneInN(99.9),
      formatSparkRarityOdds(1.1, 99.5),
      formatSparkRarityOdds(98.2, 1.8),
      formatSparkRarityOdds(55, 62),
      formatSparkRaritySummary(0, 100),
      formatSparkRaritySummary(1.1, 99.5),
      formatSparkRaritySummary(98.2, 1.8),
      formatSparkRaritySummary(55, 62)
    ];
    for (const s of strings) {
      expect(s).not.toMatch(/[\u2014\u00B7;]/);
    }
  });

  it('computes parent-loop white candidates, combined target hit math, and loop scoring', () => {
    const skills = makeSkillsCatalog();
    const cornerKey = whiteCandidateKeyForFactor(
      decodeFactorId(2003302, SAMPLE_FACTORS_CATALOG, skills)
    );
    expect(cornerKey).toBe('skill:20033');
    expect(
      whiteCandidateKeyForFactor(decodeFactorId(3000102, SAMPLE_FACTORS_CATALOG, skills))
    ).toBe('scenario');

    const odds = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        candidate_factors: [...SAMPLE_CAREER_FACTORS_REROLL_CANDIDATES],
        reroll_count: 1,
        max_reroll_count: 3,
        stage: 'reroll'
      },
      targets: {
        priority: 'whites',
        wantedBlueStats: new Set([0]),
        wantedPinkKeys: new Set(['mile']),
        wantedWhiteKeys: new Set(['skill:20033', 'scenario'])
      },
      factorsCatalog: SAMPLE_FACTORS_CATALOG,
      skillsCatalog: skills
    });

    const cornerCand = odds.whiteCandidates.find((c) => c.key === 'skill:20033');
    const scenarioCand = odds.whiteCandidates.find((c) => c.key === 'scenario');
    expect(cornerCand).toMatchObject({
      procPct: 40,
      rolledStars: 2,
      candidateStars: 2
    });
    expect(scenarioCand).toMatchObject({
      name: 'URA Finale',
      procPct: 20,
      rolledStars: 0,
      candidateStars: 2
    });

    expect(odds.loopTargets.hasAnyTarget).toBe(true);
    expect(odds.loopTargets.selectedWhiteCount).toBe(2);
    expect(odds.loopTargets.currentWhiteHits).toBe(1);
    expect(odds.loopTargets.candidateWhiteHits).toBe(2);
    expect(odds.loopTargets.allWhitesOneRollPct).toBeCloseTo(8.0, 1);
    expect(odds.loopTargets.anyWhiteOneRollPct).toBeCloseTo(52.0, 1);
    expect(odds.loopTargets.blueTargetOneRollPct).toBeCloseTo(20.0, 1);
    expect(odds.loopTargets.pinkTargetOneRollPct).toBeCloseTo(20.0, 1);
    expect(odds.loopTargets.fullTargetOneRollPct).toBeCloseTo(0.3, 1);
    expect(odds.loopTargets.expectedRollsToHit).toBe(312);

    const rollWithLoopWhite = decodeFactorRoll(
      [302, 1102, 2003302],
      SAMPLE_FACTORS_CATALOG,
      skills
    );
    const rollWithoutLoopWhite = decodeFactorRoll(
      [302, 1102, 2001302],
      SAMPLE_FACTORS_CATALOG,
      skills
    );
    const loopTargets = {
      priority: 'balanced' as const,
      wantedBlueStats: new Set<number>(),
      wantedPinkKeys: new Set<'turf'>(),
      wantedWhiteKeys: new Set(['skill:20033'])
    };
    expect(scoreDecodedSparkRoll(rollWithLoopWhite, loopTargets)).toBeGreaterThan(
      scoreDecodedSparkRoll(rollWithoutLoopWhite, loopTargets)
    );
  });

  it('computes multi-reroll DP optimal stopping and step progression accurately', () => {
    const skills = makeSkillsCatalog();
    const baseTargets = {
      priority: 'balanced' as const,
      wantedBlueStats: new Set<number>(),
      wantedPinkKeys: new Set<'mile'>()
    };

    const roll0 = computeSparkRerollOdds({
      factors: SAMPLE_CAREER_FACTORS,
      targets: baseTargets,
      factorsCatalog: SAMPLE_FACTORS_CATALOG,
      skillsCatalog: skills
    });

    expect(roll0.rerollsUsed).toBe(0);
    expect(roll0.maxRerolls).toBe(3);
    expect(roll0.rerollsRemaining).toBe(3);
    expect(roll0.shouldContinueRerolling).toBe(true);
    expect(roll0.rerollSteps.map((s) => s.rolls)).toEqual([1, 2, 3]);
    expect(roll0.rerollSteps[1]!.any3StarBluePct).toBeGreaterThan(
      roll0.rerollSteps[0]!.any3StarBluePct
    );
    expect(roll0.rerollSteps[2]!.any3StarBluePct).toBeGreaterThan(
      roll0.rerollSteps[1]!.any3StarBluePct
    );
    expect(roll0.rerollSteps[2]!.stoppingScore).toBeGreaterThanOrEqual(
      roll0.rerollSteps[1]!.stoppingScore
    );
    expect(roll0.rerollSteps[2]!.stoppingTopPct).toBeLessThanOrEqual(
      roll0.rerollSteps[0]!.stoppingTopPct
    );

    const expected3Blue = Math.round((1 - Math.pow(1 - 0.06, 3)) * 1000) / 10;
    expect(roll0.rerollSteps[2]!.any3StarBluePct).toBeCloseTo(expected3Blue, 1);

    const midReroll = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        candidate_factors: [...SAMPLE_CAREER_FACTORS_REROLL_MID],
        reroll_count: 1,
        max_reroll_count: 3,
        stage: 'reroll'
      },
      targets: baseTargets,
      factorsCatalog: SAMPLE_FACTORS_CATALOG,
      skillsCatalog: skills
    });
    expect(midReroll.rerollsRemaining).toBe(2);
    expect(midReroll.bestRollSource).toBe('candidate');
    expect(midReroll.shouldContinueRerolling).toBe(true);
    expect(midReroll.bestBetterRemainingPct).toBeGreaterThan(midReroll.bestBetterOneRollPct);

    const godRollReroll = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        factors: [...SAMPLE_CAREER_FACTORS_REROLL_MID],
        candidate_factors: [...SAMPLE_CAREER_FACTORS_REROLL_CANDIDATES],
        reroll_count: 2,
        max_reroll_count: 3,
        stage: 'reroll'
      },
      targets: baseTargets,
      factorsCatalog: SAMPLE_FACTORS_CATALOG,
      skillsCatalog: skills
    });
    expect(godRollReroll.rerollsRemaining).toBe(1);
    expect(godRollReroll.bestRollSource).toBe('candidate');
    expect(godRollReroll.shouldContinueRerolling).toBe(false);
    expect(godRollReroll.bestBetterRemainingPct).toBeLessThan(5);

    const fiveRerolls = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        max_reroll_count: 5
      },
      targets: baseTargets,
      factorsCatalog: SAMPLE_FACTORS_CATALOG,
      skillsCatalog: skills
    });
    expect(fiveRerolls.rerollSteps.map((s) => s.rolls)).toEqual([1, 2, 3, 5]);
  });
});

describe('loop-aware spark scoring, presets, readiness, and persistence', () => {
  const FORBIDDEN_PUNCTUATION = /[\u2014\u2013\u00B7;]/;

  afterEach(() => {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(SPARK_TARGETS_STORAGE_KEY);
    }
  });

  it('fixes scenario 3 vs 4 factor mapping and scenario labels', () => {
    expect(scenarioSparkLabel(1)).toBe('URA Finale');
    expect(scenarioSparkLabel(2)).toBe('Unity Cup');
    expect(scenarioSparkLabel(3)).toBe('Grand Concert');
    expect(scenarioSparkLabel(4)).toBe('Trackblazer');
    expect(scenarioSparkLabel(5)).toBe('Grandmasters');
    expect(scenarioSparkLabel(6)).toBe("Project L'Arc");
    expect(scenarioSparkLabel(7)).toBe('U.A.F.');

    expect(scenarioIconForSpark(300030, undefined)).toContain('/scenarios/4/');
    expect(scenarioIconForSpark(300040, undefined)).toContain('/scenarios/3/');
    expect(scenarioIconForSpark(3000302, undefined)).toContain('/scenarios/4/');
    expect(scenarioIconForSpark(3000402, undefined)).toContain('/scenarios/3/');
    expect(scenarioIconForSpark(3000402, 'Grand Concert')).toContain('/scenarios/3/');
    expect(scenarioIconForSpark(3000602, "Project L'Arc")).toContain('/scenarios/6/');

    expect(decodeFactorId(3000302)).toMatchObject({
      whiteKind: 'scenario',
      name: 'Trackblazer',
      stars: 2
    });
    expect(decodeFactorId(3000402)).toMatchObject({
      whiteKind: 'scenario',
      name: 'Grand Concert',
      stars: 2
    });
  });

  it('matches loop skills name-first without sample catalog collisions and maps gold aliases', () => {
    const sampleOdds = computeSparkRerollOdds({
      factors: SAMPLE_CAREER_FACTORS,
      targets: applySparkLoopPreset('front'),
      factorsCatalog: SAMPLE_FACTORS_CATALOG
    });

    const stdDist = sampleOdds.whiteCandidates.find((c) => c.key === 'skill:20053');
    const homestretch = sampleOdds.whiteCandidates.find((c) => c.key === 'skill:20046');
    expect(stdDist?.name).toBe('Standard Distance ○');
    expect(stdDist?.loopSkillId).toBeUndefined();
    expect(homestretch?.name).toBe('Homestretch Haste');
    expect(homestretch?.loopSkillId).toBeUndefined();

    const loopFactorsCatalog = new Map<number, MasterFactorEntry>([
      [2016002, { id: 2016002, name: 'Groundwork', factorType: 4, rarity: 2 }],
      [2005302, { id: 2005302, name: 'Early Lead', factorType: 4, rarity: 2 }],
      [2004902, { id: 2004902, name: 'Nimble Navigator', factorType: 4, rarity: 2 }],
      [2004602, { id: 2004602, name: 'Ramp Up', factorType: 4, rarity: 2 }],
      [2100502, { id: 2100502, name: 'Ignited Spirit WIT', factorType: 6, rarity: 2 }],
      [2100992, { id: 2100992, name: 'Ignited Spirit WIT+', factorType: 6, rarity: 2 }],
      [3000102, { id: 3000102, name: 'URA Finale', factorType: 6, rarity: 2 }],
      [3000112, { id: 3000112, name: 'URA Finale+', factorType: 6, rarity: 2 }]
    ]);
    const loopSkillsCatalog = new Map<number, SkillData>([
      [201602, { skill_id: 201602, name: 'Groundwork', rarity: 1, icon: '' }],
      [200531, { skill_id: 200531, name: 'Taking the Lead', rarity: 2, icon: '' }],
      [200491, { skill_id: 200491, name: 'No Stopping Me!', rarity: 2, icon: '' }],
      [200461, { skill_id: 200461, name: "It's On!", rarity: 2, icon: '' }]
    ]);

    const frontGoldOdds = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        skill_ids: [201602, 200531, 200491, 200461],
        factors: [103, 1201, 2005302, 2100502, 3000102],
        win_saddle_ids: []
      },
      targets: {
        priority: 'whites',
        loopRole: 'front',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set(['dirt'])
      },
      factorsCatalog: loopFactorsCatalog,
      skillsCatalog: loopSkillsCatalog
    });

    const earlyLeadCand = frontGoldOdds.whiteCandidates.find((c) => c.key === 'skill:20053');
    expect(earlyLeadCand).toMatchObject({
      name: 'Early Lead',
      procPct: 40,
      isGoldSource: true,
      goldAliasOf: 'Taking the Lead',
      loopSkillId: 'early-lead',
      loopTier: 'core',
      rolledStars: 2
    });

    const noCatalogFactorFallback = decodeFactorId(2016002);
    expect(noCatalogFactorFallback.name).toBe('Spark #2016002');
    expect(
      scoreDecodedSparkRoll(
        {
          blue: null,
          pink: null,
          green: null,
          whites: [noCatalogFactorFallback],
          whiteCount: 1,
          whiteStarTotal: 2
        },
        applySparkLoopPreset('front')
      )
    ).toBeGreaterThan(
      scoreDecodedSparkRoll(
        {
          blue: null,
          pink: null,
          green: null,
          whites: [decodeFactorId(2099902)],
          whiteCount: 1,
          whiteStarTotal: 2
        },
        applySparkLoopPreset('front')
      )
    );
  });

  it('keeps scenario-linked skills and + variants distinct, discounts + by 0.5x, and emits warnings', () => {
    expect(isPlusSparkName('Ignited Spirit WIT+')).toBe(true);
    expect(isPlusSparkName('Racing Spirit Stamina＋')).toBe(true);
    expect(isPlusSparkName('URA Finale⁺')).toBe(true);
    expect(isPlusSparkName('Ignited Spirit WIT')).toBe(false);
    expect(stripPlusSuffix('Ignited Spirit WIT+')).toBe('ignited spirit wit');

    const catalog = new Map<number, MasterFactorEntry>([
      [2100502, { id: 2100502, name: 'Ignited Spirit WIT', factorType: 6, rarity: 2 }],
      [2100992, { id: 2100992, name: 'Ignited Spirit WIT+', factorType: 6, rarity: 2 }],
      [3000102, { id: 3000102, name: 'URA Finale', factorType: 6, rarity: 2 }],
      [3000112, { id: 3000112, name: 'URA Finale+', factorType: 6, rarity: 2 }],
      [3010102, { id: 3010102, name: 'Racing Spirit Stamina', factorType: 7, rarity: 2 }]
    ]);

    const ignitedKey = whiteCandidateKeyForFactor(decodeFactorId(2100502, catalog));
    const ignitedPlusKey = whiteCandidateKeyForFactor(decodeFactorId(2100992, catalog));
    const racingStamKey = whiteCandidateKeyForFactor(decodeFactorId(3010102, catalog));
    const uraKey = whiteCandidateKeyForFactor(decodeFactorId(3000102, catalog));
    const uraPlusKey = whiteCandidateKeyForFactor(decodeFactorId(3000112, catalog));

    expect(ignitedKey).toBe('skill:21005');
    expect(ignitedPlusKey).toBe('skill:21009:plus');
    expect(racingStamKey).toBe('skill:30101');
    expect(uraKey).toBe('scenario');
    expect(uraPlusKey).toBe('scenario:plus');
    expect(new Set([ignitedKey, ignitedPlusKey, racingStamKey, uraKey, uraPlusKey]).size).toBe(5);

    const frontTargets = applySparkLoopPreset('front');
    const nonPlusRoll = decodeFactorRoll([101, 1101, 2100502], catalog);
    const plusRoll = decodeFactorRoll([101, 1101, 2100992], catalog);
    const diff =
      scoreDecodedSparkRoll(nonPlusRoll, frontTargets) -
      scoreDecodedSparkRoll(plusRoll, frontTargets);
    expect(diff).toBeCloseTo(18, 1);

    const oddsWithPlus = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        factors: [101, 1101, 2100992, 3000112],
        skill_ids: [210052],
        win_saddle_ids: []
      },
      targets: frontTargets,
      factorsCatalog: catalog
    });
    expect(oddsWithPlus.plusWarnings.length).toBe(2);
    expect(oddsWithPlus.plusWarnings.some((w) => w.includes('Unity Cup'))).toBe(true);
    expect(oddsWithPlus.loopTargets.coreHitCount).toBe(0);
    for (const warning of oddsWithPlus.plusWarnings) {
      expect(warning).not.toMatch(FORBIDDEN_PUNCTUATION);
    }
  });

  it('rewards Dirt Pink under loop roles and aligns DP scores with scoreDecodedSparkRoll', () => {
    const loopFactorsCatalog = new Map<number, MasterFactorEntry>([
      ...SAMPLE_FACTORS_CATALOG,
      [1201, { id: 1201, name: 'Dirt', factorType: 2, rarity: 1 }],
      [1203, { id: 1203, name: 'Dirt', factorType: 2, rarity: 3 }],
      [2016002, { id: 2016002, name: 'Groundwork', factorType: 4, rarity: 2 }],
      [2015902, { id: 2015902, name: 'Uma Stan', factorType: 4, rarity: 2 }],
      [2004902, { id: 2004902, name: 'Nimble Navigator', factorType: 4, rarity: 2 }],
      [2006402, { id: 2006402, name: 'Straightaway Spurt', factorType: 4, rarity: 2 }],
      [1001202, { id: 1001202, name: 'Takarazuka Kinen', factorType: 5, rarity: 2 }]
    ]);

    const frontTargets = applySparkLoopPreset('front', {
      eligiblePinkKeys: ['turf', 'dirt', 'mile', 'medium', 'front']
    });

    const turfRoll = decodeFactorRoll([401, 1101, 2016002], loopFactorsCatalog);
    const dirtRoll = decodeFactorRoll([401, 1201, 2016002], loopFactorsCatalog);
    expect(
      scoreDecodedSparkRoll(dirtRoll, frontTargets) - scoreDecodedSparkRoll(turfRoll, frontTargets)
    ).toBeGreaterThanOrEqual(20);

    const endTargets = applySparkLoopPreset('end');
    const raceRoll = decodeFactorRoll([401, 1101, 1001202], loopFactorsCatalog);
    const noLoopRaceRoll = decodeFactorRoll([401, 1101, 1001202], loopFactorsCatalog);
    expect(scoreDecodedSparkRoll(raceRoll, endTargets)).toBeGreaterThan(
      scoreDecodedSparkRoll(noLoopRaceRoll, applySparkLoopPreset('none'))
    );

    const racePrograms = new Map<number, RaceProgramEntry>([
      [
        24,
        {
          id: '24',
          programId: 24,
          raceInstanceId: 24,
          name: 'Takarazuka Kinen',
          shortName: 'Takarazuka',
          grade: 'G1',
          month: 6,
          half: 2,
          turnLabel: 'Jun Late',
          years: ['classic', 'senior']
        }
      ],
      [
        37,
        {
          id: '37',
          programId: 37,
          raceInstanceId: 37,
          name: 'Arima Kinen',
          shortName: 'Arima',
          grade: 'G1',
          month: 12,
          half: 2,
          turnLabel: 'Dec Late',
          years: ['classic', 'senior']
        }
      ]
    ]);
    const g1Map = new Map<number, number>([
      [10, 37],
      [11, 37],
      [14, 24]
    ]);

    const alignedOdds = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        aptitudes: {
          ground: [7, 7],
          distance: [3, 7, 7, 6],
          style: [7, 7, 4, 4]
        },
        factors: [401, 1201, 2016002, 1001202],
        candidate_factors: [103, 1203, 2016002, 2015902, 2004902, 1001202],
        skill_ids: [201602, 201592, 200492],
        win_saddle_ids: [10, 11, 14],
        reroll_count: 1,
        max_reroll_count: 3,
        stage: 'reroll'
      },
      targets: frontTargets,
      factorsCatalog: loopFactorsCatalog,
      g1SaddleGroups: g1Map,
      racePrograms
    });

    expect(alignedOdds.loopRole).toBe('front');
    expect(alignedOdds.raceCandidateCount).toBe(2);
    const raceCands = alignedOdds.whiteCandidates.filter((c) => c.kind === 'race');
    expect(raceCands).toHaveLength(2);
    expect(raceCands.find((c) => c.key === 'race:24')).toMatchObject({
      name: 'Takarazuka Kinen',
      procPct: 20,
      rolledStars: 2,
      candidateStars: 2
    });
    expect(raceCands.find((c) => c.key === 'race:37')).toMatchObject({
      name: 'Arima Kinen',
      procPct: 20
    });

    expect(alignedOdds.currentCompositeScore).toBe(
      scoreDecodedSparkRoll(alignedOdds.current, frontTargets)
    );
    expect(alignedOdds.currentRarity.score).toBe(
      scoreDecodedSparkRoll(alignedOdds.current, frontTargets)
    );
    const decodedCandidate = decodeFactorRoll(
      [103, 1203, 2016002, 2015902, 2004902, 1001202],
      loopFactorsCatalog
    );
    expect(alignedOdds.candidateRarity?.score).toBe(
      scoreDecodedSparkRoll(decodedCandidate, frontTargets)
    );

    const cmp = compareFactorRolls({
      originalIds: [401, 1201, 2016002, 1001202],
      rerollIds: [103, 1203, 2016002, 2015902, 2004902, 1001202],
      targets: frontTargets,
      factorsCatalog: loopFactorsCatalog
    });
    expect(cmp.winner).toBe('reroll');
    expect(alignedOdds.bestRollSource).toBe('candidate');
    expect(alignedOdds.decisionHeadline).not.toMatch(FORBIDDEN_PUNCTUATION);
    for (const r of alignedOdds.decisionReasons) {
      expect(r).not.toMatch(FORBIDDEN_PUNCTUATION);
    }
    expect(alignedOdds.loopTargets.coreTotalCount).toBe(6);
    expect(alignedOdds.loopTargets.coreHitCount).toBe(1);
    expect(alignedOdds.loopTargets.matchedCoreNames).toEqual(['Groundwork']);
  });

  it('surfaces Agnes Tachyon Research Report candidates and persists shared targets cleanly', () => {
    const tachyonCatalog = new Map<number, MasterFactorEntry>([
      ...SAMPLE_FACTORS_CATALOG,
      [101, { id: 101, name: 'Speed', factorType: 1, rarity: 1 }],
      [1102, { id: 1102, name: 'Turf', factorType: 2, rarity: 2 }],
      [2015903, { id: 2015903, name: 'Uma Stan', factorType: 4, rarity: 3 }],
      [2004902, { id: 2004902, name: 'Nimble Navigator', factorType: 4, rarity: 2 }]
    ]);

    const upgradeableOdds = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        factors: [101, 1102, 2015903, 2004902],
        skill_ids: [201592, 200492],
        win_saddle_ids: []
      },
      targets: applySparkLoopPreset('non-front'),
      factorsCatalog: tachyonCatalog
    });
    expect(upgradeableOdds.tachyonNote).toContain('Agnes Tachyon Research Report');
    expect(upgradeableOdds.tachyonNote).not.toMatch(FORBIDDEN_PUNCTUATION);

    const maxedOdds = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        factors: [103, 3203, 2015903, 2004902],
        skill_ids: [201592, 200492],
        win_saddle_ids: []
      },
      targets: applySparkLoopPreset('non-front'),
      factorsCatalog: tachyonCatalog
    });
    expect(maxedOdds.tachyonNote).toBeNull();

    saveStoredSparkTargets({
      loopRole: 'front',
      priority: 'whites',
      wantedBlueStats: [0, 4],
      wantedPinkKeys: ['dirt'],
      wantedWhiteKeys: [],
      hasExplicitWhiteSelection: false
    });
    const loaded = loadStoredSparkTargets();
    expect(loaded).toEqual({
      loopRole: 'front',
      priority: 'whites',
      wantedBlueStats: [0, 4],
      wantedPinkKeys: ['dirt'],
      wantedWhiteKeys: [],
      hasExplicitWhiteSelection: false
    });

    const gwOdds = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        skill_ids: [201602, 201612],
        win_saddle_ids: []
      },
      targets: applySparkLoopPreset('front'),
      factorsCatalog: new Map([
        [2016002, { id: 2016002, name: 'Groundwork', factorType: 4, rarity: 2 }],
        [2016102, { id: 2016102, name: 'Tail Held High', factorType: 4, rarity: 2 }]
      ])
    });
    const derived = deriveLoopWhiteKeysFromCandidates('front', gwOdds.whiteCandidates);
    expect(derived.has('skill:20160')).toBe(true);
    expect(derived.has('skill:20161')).toBe(true);

    const autoResolved = storedSparkTargetsToRerollTargets(loaded, {
      whiteCandidates: gwOdds.whiteCandidates
    });
    expect(autoResolved.wantedWhiteKeys?.has('skill:20160')).toBe(true);

    const explicitCleared = storedSparkTargetsToRerollTargets(
      { ...loaded, hasExplicitWhiteSelection: true },
      { whiteCandidates: gwOdds.whiteCandidates }
    );
    expect(explicitCleared.wantedWhiteKeys?.size).toBe(0);

    for (const preset of SPARK_LOOP_PRESETS) {
      expect(getSparkLoopPreset(preset.id).id).toBe(preset.id);
      expect(preset.description).not.toMatch(FORBIDDEN_PUNCTUATION);
    }
  });

  it('computes extended live spark readiness for loop roles, hints, scenario fit, and G1 rotation', () => {
    const skills = new Map<number, SkillData>([
      ...makeSkillsCatalog(),
      [201602, { skill_id: 201602, name: 'Groundwork', rarity: 1, icon: '' }],
      [200531, { skill_id: 200531, name: 'Taking the Lead', rarity: 2, icon: '' }],
      [201262, { skill_id: 201262, name: 'Dodging Danger', rarity: 1, icon: '' }]
    ]);

    const readiness = computeLiveSparkReadiness({
      stats: [1150, 560, 1080, 450, 720],
      rawAptitudes: {
        ground: ['A', 'B'],
        distance: ['C', 'A', 'A', 'B'],
        style: ['A', 'A', 'B', 'G']
      },
      learnedSkillIds: [201602, 200531],
      skillsCatalog: skills,
      winSaddleIds: [10, 11, 14, 15, 27],
      g1SaddleGroups: new Map([
        [10, 37],
        [11, 37],
        [14, 24],
        [15, 25],
        [27, 42]
      ]),
      scenarioId: 2,
      skillHints: [{ skillId: 201262, name: 'Dodging Danger', rarity: 'normal', hintLevel: 3 }],
      targets: applySparkLoopPreset('front'),
      rankScore: 18500,
      turn: 42,
      maxTurns: 78
    });

    expect(readiness.loopRole).toBe('front');
    expect(readiness.dirtEligible).toBe(false);
    expect(readiness.dirtFixNeeded).toBe(true);
    expect(readiness.rankStarPoolPct).toEqual([20, 70, 10]);
    expect(readiness.statNudges.length).toBe(2);
    expect(readiness.statNudges[0]?.shortLabel).toBe('PWR');
    expect(readiness.scenarioFit.scenarioId).toBe(2);
    expect(readiness.scenarioFit.loopMatch).toBe('ideal');
    expect(readiness.scenarioFit.plusWarning).toContain('Unity Race');
    expect(readiness.g1RaceReadiness.distinctG1Wins).toBe(4);
    expect(readiness.g1RaceReadiness.whiteContribution).toBe(0.8);
    expect(readiness.readinessScore).toBeGreaterThan(0);
    expect(readiness.readinessScore).toBeLessThanOrEqual(100);

    const gwEntry = readiness.loopSkills.find((s) => s.skillId === 'groundwork');
    const elEntry = readiness.loopSkills.find((s) => s.skillId === 'early-lead');
    const ddEntry = readiness.loopSkills.find((s) => s.skillId === 'dodging-danger');
    expect(gwEntry).toMatchObject({ status: 'learned', procPct: 20, tier: 'core' });
    expect(elEntry).toMatchObject({ status: 'learned', procPct: 40, tier: 'core' });
    expect(ddEntry).toMatchObject({ status: 'hinted', hintLevel: 3, procPct: 20, tier: 'core' });

    expect(readiness.scenarioFit.note).not.toMatch(FORBIDDEN_PUNCTUATION);
    expect(readiness.scenarioFit.plusWarning).not.toMatch(FORBIDDEN_PUNCTUATION);
    expect(readiness.g1RaceReadiness.rotationTip).not.toMatch(FORBIDDEN_PUNCTUATION);
    for (const sk of readiness.loopSkills) {
      expect(sk.sourceHint).not.toMatch(FORBIDDEN_PUNCTUATION);
    }
  });

  it('reclassifies scenario-linked loop skills >= 3_000_000 as whiteKind skill and scores their loop bonus', () => {
    const catalog = new Map<number, MasterFactorEntry>([
      [3010102, { id: 3010102, name: 'Racing Spirit Stamina', factorType: 7, rarity: 2 }],
      [3099902, { id: 3099902, name: 'Unrelated Scenario Spark', factorType: 6, rarity: 2 }]
    ]);

    const decoded = decodeFactorId(3010102, catalog);
    expect(decoded.whiteKind).toBe('skill');

    const frontTargets = applySparkLoopPreset('front');
    const rsScore = scoreDecodedSparkRoll(
      {
        blue: null,
        pink: null,
        green: null,
        whites: [decoded],
        whiteCount: 1,
        whiteStarTotal: 2
      },
      frontTargets
    );
    const unrelatedScore = scoreDecodedSparkRoll(
      {
        blue: null,
        pink: null,
        green: null,
        whites: [decodeFactorId(3099902, catalog)],
        whiteCount: 1,
        whiteStarTotal: 2
      },
      frontTargets
    );
    expect(rsScore).toBeGreaterThan(unrelatedScore);
  });

  it('matches selected G1 race targets between whiteCandidates (race:groupId) and decoded race factors', () => {
    const racePrograms = new Map<number, RaceProgramEntry>([
      [
        24,
        {
          id: '24',
          programId: 24,
          raceInstanceId: 24,
          name: 'Takarazuka Kinen',
          shortName: 'Takarazuka',
          grade: 'G1',
          month: 6,
          half: 2,
          turnLabel: 'Jun Late',
          years: ['classic', 'senior']
        }
      ]
    ]);
    const g1Map = new Map<number, number>([[14, 24]]);
    const catalog = new Map<number, MasterFactorEntry>([
      ...SAMPLE_FACTORS_CATALOG,
      [1001202, { id: 1001202, name: 'Takarazuka Kinen', factorType: 5, rarity: 2 }]
    ]);

    const payload = {
      ...SAMPLE_CAREER_FACTORS,
      stats: [1180, 640, 1120, 480, 760] as [number, number, number, number, number],
      aptitudes: {
        ground: [7, 4] as [number, number],
        distance: [3, 7, 3, 3] as [number, number, number, number],
        style: [3, 7, 3, 3] as [number, number, number, number]
      },
      factors: [103, 3202, 1001202],
      candidate_factors: [],
      skill_ids: [],
      win_saddle_ids: [14],
      reroll_count: 0,
      max_reroll_count: 3,
      stage: 'finish' as const
    };

    const withRaceTarget = computeSparkRerollOdds({
      factors: payload,
      targets: {
        priority: 'whites',
        loopRole: 'none',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set(),
        wantedWhiteKeys: new Set(['race:24'])
      },
      factorsCatalog: catalog,
      g1SaddleGroups: g1Map,
      racePrograms
    });
    const withoutRaceTarget = computeSparkRerollOdds({
      factors: payload,
      targets: {
        priority: 'whites',
        loopRole: 'none',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set(),
        wantedWhiteKeys: new Set()
      },
      factorsCatalog: catalog,
      g1SaddleGroups: g1Map,
      racePrograms
    });

    expect(withRaceTarget.currentRarity.score).toBeGreaterThan(
      withoutRaceTarget.currentRarity.score
    );
    expect(withRaceTarget.currentRarity.topPct).toBeLessThanOrEqual(
      withoutRaceTarget.currentRarity.topPct
    );
  });

  it('produces canonical skill: keys via loopSkillWhiteTargetKey and normalizes legacy loop: stored keys', () => {
    expect(loopSkillWhiteTargetKey('racing-spirit-stamina')).toBe('skill:racing spirit stamina');
    expect(loopSkillWhiteTargetKey('racing-spirit-power')).toBe('skill:racing spirit power');
    expect(loopSkillWhiteTargetKey('ignited-spirit-wit')).toBe('skill:ignited spirit wit');

    const catalog = new Map<number, MasterFactorEntry>([
      [3010102, { id: 3010102, name: 'Racing Spirit Stamina', factorType: 7, rarity: 2 }],
      [3010112, { id: 3010112, name: 'Racing Spirit Stamina+', factorType: 7, rarity: 2 }]
    ]);
    const nonPlus = decodeFactorId(3010102, catalog);
    const plus = decodeFactorId(3010112, catalog);

    const targets = storedSparkTargetsToRerollTargets({
      loopRole: 'none',
      priority: 'whites',
      wantedBlueStats: [],
      wantedPinkKeys: [],
      wantedWhiteKeys: ['loop:racing-spirit-stamina'],
      hasExplicitWhiteSelection: true
    });
    expect(targets.wantedWhiteKeys?.has('skill:racing spirit stamina')).toBe(true);
    expect(targets.wantedWhiteKeys?.has('loop:racing-spirit-stamina')).toBe(false);
    expect(whiteCandidateMatchesTargetKey(nonPlus, targets.wantedWhiteKeys)).toBe(true);
    expect(whiteCandidateMatchesTargetKey(plus, targets.wantedWhiteKeys)).toBe(false);

    const storageMap = new Map<string, string>();
    const prevStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => storageMap.get(k) ?? null,
        setItem: (k: string, v: string) => storageMap.set(k, v),
        removeItem: (k: string) => storageMap.delete(k)
      }
    });
    try {
      storageMap.set(
        SPARK_TARGETS_STORAGE_KEY,
        JSON.stringify({
          loopRole: 'none',
          priority: 'whites',
          wantedBlueStats: [],
          wantedPinkKeys: [],
          wantedWhiteKeys: ['loop:racing-spirit-power']
        })
      );
      const loaded = loadStoredSparkTargets();
      expect(loaded.wantedWhiteKeys).toEqual(['skill:racing spirit power']);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: prevStorage
      });
    }
  });

  it('aligns compareFactorRolls winner, bestRollSource, and decisionHeadline when 0 < |scoreDiff| < 1', () => {
    const targets = {
      priority: 'balanced' as const,
      loopRole: 'none' as const,
      wantedBlueStats: new Set<number>(),
      wantedPinkKeys: new Set<PinkAptitudeKey>(['dirt']),
      wantedWhiteKeys: new Set<string>()
    };
    const originalIds = [102, 1103];
    const rerollIds = [102, 1102, 2003301];

    const comparison = compareFactorRolls({
      originalIds,
      rerollIds,
      targets,
      factorsCatalog: SAMPLE_FACTORS_CATALOG
    });
    expect(comparison.rerollScore - comparison.originalScore).toBe(-0.5);
    expect(comparison.winner).toBe('original');

    const odds = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        factors: originalIds,
        candidate_factors: rerollIds,
        reroll_count: 1,
        max_reroll_count: 3
      },
      targets,
      factorsCatalog: SAMPLE_FACTORS_CATALOG
    });
    expect((odds.candidateRarity?.score ?? 0) - odds.currentRarity.score).toBe(-0.5);
    expect(odds.bestRollSource).toBe('original');
    expect(odds.decisionHeadline).toMatch(/^Keep Original/);
  });

  it('computes exact Poisson-binomial neededTargetBuckets and multi-reroll upgrade odds', () => {
    const skills = makeSkillsCatalog();
    const odds = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        candidate_factors: [...SAMPLE_CAREER_FACTORS_REROLL_MID],
        reroll_count: 1,
        max_reroll_count: 3,
        stage: 'reroll'
      },
      targets: {
        priority: 'whites',
        loopRole: 'non-front',
        wantedBlueStats: new Set<number>(),
        wantedPinkKeys: new Set<PinkAptitudeKey>(),
        wantedWhiteKeys: new Set(['skill:20033', 'scenario', 'skill:20104', 'skill:20065'])
      },
      factorsCatalog: SAMPLE_FACTORS_CATALOG,
      skillsCatalog: skills
    });

    expect(odds.neededTargetBuckets.map((b) => b.count)).toEqual([0, 1, 2, 3, 4]);
    const pctSum = odds.neededTargetBuckets.reduce((acc, b) => acc + b.pct, 0);
    expect(pctSum).toBeGreaterThan(99);
    expect(pctSum).toBeLessThan(101);
    expect(odds.expectedNeededHits).toBeCloseTo(1.0, 1);
    expect(odds.neededTargetBuckets[1]!.isOriginal).toBe(true);
    expect(odds.neededTargetBuckets[2]!.isCandidate).toBe(true);
    expect(odds.betterTargetsOneRollPct).toBeCloseTo(odds.neededTargetBuckets[3]!.cumAtLeastPct, 1);
    expect(odds.betterTargetsRemainingPct).toBeGreaterThan(odds.betterTargetsOneRollPct);
  });

  it('prefers rarity 1 white skills for inverted skill pairs and resolves green uniques without factorsCatalog', () => {
    const invertedSkills = new Map<number, SkillData>([
      [201591, { skill_id: 201591, name: 'Uma Stan', rarity: 1, icon: 'utx_ico_skill_20011' }],
      [201592, { skill_id: 201592, name: 'Superstan', rarity: 2, icon: 'utx_ico_skill_20012' }],
      [201651, { skill_id: 201651, name: 'Slipstream', rarity: 1, icon: 'utx_ico_skill_20011' }],
      [201652, { skill_id: 201652, name: 'Perfect Spot!', rarity: 2, icon: 'utx_ico_skill_20012' }],
      [
        201661,
        { skill_id: 201661, name: "Playtime's Over!", rarity: 1, icon: 'utx_ico_skill_20011' }
      ],
      [201662, { skill_id: 201662, name: 'See Ya Later!', rarity: 2, icon: 'utx_ico_skill_20012' }],
      [202341, { skill_id: 202341, name: 'Maestro of the Mud', rarity: 2, icon: '' }],
      [202342, { skill_id: 202342, name: 'Muddy ◎', rarity: 1, icon: '' }],
      [202343, { skill_id: 202343, name: 'Muddy ○', rarity: 1, icon: '' }],
      [
        100581,
        {
          skill_id: 100581,
          name: 'I Never Goof Up!',
          rarity: 5,
          unique: true,
          icon: 'utx_ico_skill_20013'
        }
      ],
      [
        110061,
        {
          skill_id: 110061,
          name: 'Festive Miracle',
          rarity: 5,
          unique: true,
          icon: 'utx_ico_skill_20023'
        }
      ]
    ]);

    expect(decodeFactorId(2015902, undefined, invertedSkills).name).toBe('Uma Stan');
    expect(decodeFactorId(2016502, undefined, invertedSkills).name).toBe('Slipstream');
    expect(decodeFactorId(2016602, undefined, invertedSkills).name).toBe("Playtime's Over!");
    expect(decodeFactorId(2023402, undefined, invertedSkills).name).toBe('Muddy ○');
    expect(decodeFactorId(10580101, undefined, invertedSkills).name).toBe('I Never Goof Up!');
    expect(decodeFactorId(10060201, undefined, invertedSkills).name).toBe('Festive Miracle');

    const odds = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        card_id: 105801,
        factors: [301, 3302, 10580101, 2015902, 2016502, 2016602],
        candidate_factors: [],
        skill_ids: [201591, 201652, 201662],
        win_saddle_ids: []
      },
      targets: {
        priority: 'balanced',
        loopRole: 'none',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set(),
        wantedWhiteKeys: new Set()
      },
      skillsCatalog: invertedSkills
    });

    const candidateNames = odds.whiteCandidates
      .filter((c) => c.kind === 'skill')
      .map((c) => ({ name: c.name, procPct: c.procPct, stars: c.rolledStars }));
    expect(candidateNames).toEqual(
      expect.arrayContaining([
        { name: 'Uma Stan', procPct: 20, stars: 2 },
        { name: 'Slipstream', procPct: 40, stars: 2 },
        { name: "Playtime's Over!", procPct: 40, stars: 2 }
      ])
    );
  });

  it('resolves won G1 races by saddle and group IDs without misindexing succession_factor and deduplicates abbreviated spark names', () => {
    const factorsCatalog = new Map<number, MasterFactorEntry>([
      [301, { id: 301, name: 'Power', factorType: 1, rarity: 1 }],
      [3302, { id: 3302, name: 'Medium', factorType: 2, rarity: 2 }],
      [10580101, { id: 10580101, name: 'I Never Goof Up!', factorType: 3, rarity: 1 }],
      [1001002, { id: 1001002, name: 'Japanese Derby', factorType: 5, rarity: 2 }],
      [1001603, { id: 1001603, name: 'Tenno Sho (Autumn)', factorType: 5, rarity: 3 }],
      [1002201, { id: 1002201, name: 'Asahi Hai F.S.', factorType: 5, rarity: 1 }],
      [1002402, { id: 1002402, name: 'Hopeful S.', factorType: 5, rarity: 2 }],
      [1003001, { id: 1003001, name: 'Tokyo Daishoten', factorType: 5, rarity: 1 }]
    ]);
    const g1SaddleGroups = new Map<number, number>([
      [12, 22],
      [15, 30],
      [34, 38]
    ]);
    const racePrograms = new Map<number, RaceProgramEntry>([
      [
        166,
        {
          id: '101001',
          programId: 166,
          raceInstanceId: 101001,
          name: 'Tokyo Yushun (Japanese Derby)',
          shortName: 'Japanese Derby',
          grade: 'G1',
          month: 5,
          half: 2,
          turnLabel: 'May Late',
          years: ['classic'],
          hasG1Spark: true,
          g1SaddleId: 12,
          g1GroupId: 22
        }
      ],
      [
        180,
        {
          id: '101601',
          programId: 180,
          raceInstanceId: 101601,
          name: 'Tenno Sho (Autumn)',
          shortName: 'Tenno Sho (Autumn)',
          grade: 'G1',
          month: 10,
          half: 2,
          turnLabel: 'Oct Late',
          years: ['senior'],
          hasG1Spark: true,
          g1SaddleId: 15,
          g1GroupId: 30
        }
      ],
      [
        192,
        {
          id: '102401',
          programId: 192,
          raceInstanceId: 102401,
          name: 'Hopeful Stakes',
          shortName: 'Hopeful Stakes',
          grade: 'G1',
          month: 12,
          half: 2,
          turnLabel: 'Dec Late',
          years: ['junior'],
          hasG1Spark: true,
          g1SaddleId: 34,
          g1GroupId: 38
        }
      ]
    ]);

    const odds = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        card_id: 105801,
        factors: [301, 3302, 10580101, 1001002, 1001603, 1002402],
        candidate_factors: [],
        skill_ids: [200332],
        win_saddle_ids: [12, 15, 34]
      },
      targets: {
        priority: 'balanced',
        loopRole: 'none',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set(),
        wantedWhiteKeys: new Set()
      },
      factorsCatalog,
      g1SaddleGroups,
      racePrograms
    });

    const raceCandidates = odds.whiteCandidates.filter((c) => c.kind === 'race');
    expect(raceCandidates).toHaveLength(3);
    expect(raceCandidates.map((c) => ({ name: c.name, stars: c.rolledStars }))).toEqual(
      expect.arrayContaining([
        { name: 'Japanese Derby', stars: 2 },
        { name: 'Tenno Sho (Autumn)', stars: 3 },
        { name: 'Hopeful S.', stars: 2 }
      ])
    );
  });
});
