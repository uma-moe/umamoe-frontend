import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ScopeData, SkillPoint } from '@/pages/tools/skill-explorer/skill-explorer-data';
import {
  estimateSparkChance,
  solveSpKnapsack,
  type PlannedSkillHintInput,
  type RawAptitudeValues
} from './career-planner';
import {
  extractExplorerSkillPoints,
  loadCareerExplorerPoints,
  resolveCareerExplorerSelection
} from './career-skill-explorer';

function makeSkillPoint(skillId: number, expected: number, win = expected): SkillPoint {
  return {
    skillId,
    win,
    winAlone: win,
    expected,
    rate: 1,
    mean: 0.5,
    courses: 10,
    sections: new Array<number>(24).fill(0),
    forced: 0
  };
}

describe('estimateSparkChance', () => {
  it('returns expected white spark percentages by rarity and symbol', () => {
    expect(estimateSparkChance('normal', 'Corner Adept ○')).toBe(20);
    expect(estimateSparkChance('normal', 'Standard Distance ◎')).toBe(25);
    expect(estimateSparkChance('special', 'Groundwork')).toBe(20);
    expect(estimateSparkChance('special', 'Right-Handed ◎')).toBe(25);
    expect(estimateSparkChance('gold', 'Professor of Curvature')).toBe(40);
    expect(estimateSparkChance('evolved', 'Genius Professor')).toBe(40);
    expect(estimateSparkChance('unique-inherited', 'Triumphant Pulse')).toBeNull();
    expect(estimateSparkChance('unique-main', 'Triumphant Pulse')).toBeNull();
    expect(estimateSparkChance('normal', 'Hanshin Racecourse ×')).toBeNull();
  });
});

describe('solveSpKnapsack with and without Skill Explorer data', () => {
  const aptitudes: RawAptitudeValues = {
    ground: ['A', 'E'],
    distance: ['E', 'A', 'A', 'B'],
    style: ['D', 'A', 'B', 'E']
  };

  it('preserves exact backward-compatible behavior when explorerPointsBySkillId is omitted or null', () => {
    const hints: PlannedSkillHintInput[] = [
      {
        skillId: 200331,
        name: 'Professor of Curvature',
        hintLevel: 2,
        rarity: 'gold',
        skillData: {
          skill_id: 200331,
          name: 'Professor of Curvature',
          rarity: 2,
          icon: '',
          baseCost: 180,
          gradeValue: 508
        }
      },
      {
        skillId: 200332,
        name: 'Corner Adept ○',
        hintLevel: 3,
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
    ];

    const omitted = solveSpKnapsack({
      budget: 200,
      floorScore: 14000,
      hasFastLearner: false,
      aptitudes,
      hints,
      strategy: 'rating',
      sortBy: 'efficiency'
    });
    const withNull = solveSpKnapsack({
      budget: 200,
      floorScore: 14000,
      hasFastLearner: false,
      aptitudes,
      hints,
      strategy: 'rating',
      sortBy: 'efficiency',
      explorerPointsBySkillId: null
    });

    expect(omitted).toEqual(withNull);
    expect(omitted.rows[0]?.explorerWinPts).toBeNull();
    expect(omitted.rows[0]?.explorerWinPer100Sp).toBeNull();
    expect(omitted.ceilingScore).toBe(14000 + 508);
  });

  it('scales fractional explorerWinPts for Int32Array DP without truncating positive values to zero', () => {
    const hints: PlannedSkillHintInput[] = [
      {
        skillId: 201001,
        name: 'Fractional Low Skill',
        hintLevel: 0,
        rarity: 'normal',
        skillData: {
          skill_id: 201001,
          name: 'Fractional Low Skill',
          rarity: 1,
          icon: '',
          baseCost: 120,
          gradeValue: 217
        }
      },
      {
        skillId: 201002,
        name: 'Fractional Better Skill',
        hintLevel: 0,
        rarity: 'normal',
        skillData: {
          skill_id: 201002,
          name: 'Fractional Better Skill',
          rarity: 1,
          icon: '',
          baseCost: 120,
          gradeValue: 217
        }
      },
      {
        skillId: 201003,
        name: 'Tiny Fractional Skill',
        hintLevel: 0,
        rarity: 'normal',
        skillData: {
          skill_id: 201003,
          name: 'Tiny Fractional Skill',
          rarity: 1,
          icon: '',
          baseCost: 120,
          gradeValue: 100
        }
      }
    ];

    const explorerMap = new Map<number, SkillPoint>([
      [201001, makeSkillPoint(201001, 0.25)],
      [201002, makeSkillPoint(201002, 0.45)],
      [201003, makeSkillPoint(201003, 0.003)]
    ]);

    const plan = solveSpKnapsack({
      budget: 120,
      floorScore: 10000,
      hasFastLearner: false,
      aptitudes,
      hints,
      strategy: 'race',
      sortBy: 'explorer',
      explorerPointsBySkillId: explorerMap
    });

    expect(plan.rows[0]?.skillId).toBe(201002);
    expect(plan.rows[0]?.recommended).toBe(true);
    expect(plan.rows[0]?.explorerWinPts).toBeCloseTo(0.45, 4);
    expect(plan.rows[0]?.explorerWinPer100Sp).toBeCloseTo((0.45 * 100) / 120, 4);

    const tinyPlan = solveSpKnapsack({
      budget: 120,
      floorScore: 10000,
      hasFastLearner: false,
      aptitudes,
      hints: [hints[2]!],
      strategy: 'race',
      sortBy: 'explorer',
      explorerPointsBySkillId: explorerMap
    });
    expect(tinyPlan.pickedCount).toBe(1);
    expect(tinyPlan.rows[0]?.recommended).toBe(true);
  });

  it('matches 900xxx inherited uniques, protects negative skills, and falls back for missing IDs', () => {
    const hints: PlannedSkillHintInput[] = [
      {
        skillId: 900061,
        name: 'Triumphant Pulse',
        hintLevel: 1,
        rarity: 'unique-inherited',
        skillData: {
          skill_id: 900061,
          name: 'Triumphant Pulse',
          rarity: 1,
          icon: '',
          baseCost: 200,
          gradeValue: 180
        }
      },
      {
        skillId: 200331,
        name: 'Weak Expensive Gold',
        hintLevel: 0,
        rarity: 'gold',
        skillData: {
          skill_id: 200331,
          name: 'Weak Expensive Gold',
          rarity: 2,
          icon: '',
          baseCost: 180,
          gradeValue: 508
        }
      },
      {
        skillId: 200999,
        name: 'Unindexed Skill',
        hintLevel: 5,
        rarity: 'normal',
        skillData: {
          skill_id: 200999,
          name: 'Unindexed Skill',
          rarity: 1,
          icon: '',
          baseCost: 120,
          gradeValue: 217
        }
      },
      {
        skillId: 200053,
        name: 'Hanshin Racecourse ×',
        hintLevel: 5,
        rarity: 'normal',
        skillData: {
          skill_id: 200053,
          name: 'Hanshin Racecourse ×',
          rarity: 1,
          icon: '',
          baseCost: 50,
          gradeValue: -129
        }
      }
    ];

    const explorerMap = new Map<number, SkillPoint>([
      [900061, makeSkillPoint(900061, 4.2)],
      [200331, makeSkillPoint(200331, 0.35)],
      [200053, makeSkillPoint(200053, 5.0)]
    ]);

    const racePlan = solveSpKnapsack({
      budget: 200,
      floorScore: 14000,
      hasFastLearner: false,
      aptitudes,
      hints,
      strategy: 'race',
      sortBy: 'explorer',
      explorerPointsBySkillId: explorerMap
    });

    const inherited = racePlan.rows.find((r) => r.skillId === 900061)!;
    const unindexed = racePlan.rows.find((r) => r.skillId === 200999)!;
    const negative = racePlan.rows.find((r) => r.skillId === 200053)!;

    expect(racePlan.rows[0]?.skillId).toBe(900061);
    expect(inherited.recommended).toBe(true);
    expect(inherited.sparkChancePct).toBeNull();
    expect(inherited.explorerWinPts).toBeCloseTo(4.2, 4);
    expect(inherited.explorerWinPer100Sp).toBeCloseTo((4.2 * 100) / 180, 4);
    expect(racePlan.ceilingScore).toBe(14000 + 180);

    expect(unindexed.explorerWinPts).toBeNull();
    expect(unindexed.explorerWinPer100Sp).toBeNull();
    expect(unindexed.ratingPoints).toBe(217);

    expect(negative.recommended).toBe(false);
    expect(negative.explorerWinPts).toBeNull();
    expect(negative.sparkChancePct).toBeNull();
  });

  it('handles zero SP budget and preserves fractional Skill Explorer ordering between 0.004, 0.01, and 0.02', () => {
    const hints: PlannedSkillHintInput[] = [
      {
        skillId: 202001,
        name: 'Tiny 0.004',
        hintLevel: 0,
        rarity: 'normal',
        skillData: {
          skill_id: 202001,
          name: 'Tiny 0.004',
          rarity: 1,
          icon: '',
          baseCost: 120,
          gradeValue: 217
        }
      },
      {
        skillId: 202002,
        name: 'Small 0.01',
        hintLevel: 0,
        rarity: 'normal',
        skillData: {
          skill_id: 202002,
          name: 'Small 0.01',
          rarity: 1,
          icon: '',
          baseCost: 120,
          gradeValue: 217
        }
      },
      {
        skillId: 202003,
        name: 'Better 0.02',
        hintLevel: 0,
        rarity: 'normal',
        skillData: {
          skill_id: 202003,
          name: 'Better 0.02',
          rarity: 1,
          icon: '',
          baseCost: 120,
          gradeValue: 217
        }
      }
    ];
    const explorerMap = new Map<number, SkillPoint>([
      [202001, makeSkillPoint(202001, 0.004)],
      [202002, makeSkillPoint(202002, 0.01)],
      [202003, makeSkillPoint(202003, 0.02)]
    ]);

    const zeroBudget = solveSpKnapsack({
      budget: 0,
      floorScore: 14000,
      hasFastLearner: false,
      aptitudes,
      hints,
      strategy: 'race',
      sortBy: 'explorer',
      explorerPointsBySkillId: explorerMap
    });
    expect(zeroBudget.pickedCount).toBe(0);
    expect(zeroBudget.spentSp).toBe(0);
    expect(zeroBudget.remainingSp).toBe(0);
    expect(zeroBudget.ceilingScore).toBe(14000);
    expect(zeroBudget.rows[0]?.explorerWinPts).toBeCloseTo(0.02, 4);

    const tieBreak004Vs01 = solveSpKnapsack({
      budget: 120,
      floorScore: 14000,
      hasFastLearner: false,
      aptitudes,
      hints: hints.slice(0, 2),
      strategy: 'race',
      sortBy: 'explorer',
      explorerPointsBySkillId: explorerMap
    });
    expect(tieBreak004Vs01.rows[0]?.skillId).toBe(202002);
    expect(tieBreak004Vs01.rows.find((r) => r.skillId === 202002)?.recommended).toBe(true);
    expect(tieBreak004Vs01.rows.find((r) => r.skillId === 202001)?.recommended).toBe(false);

    const pick02 = solveSpKnapsack({
      budget: 120,
      floorScore: 14000,
      hasFastLearner: false,
      aptitudes,
      hints,
      strategy: 'race',
      sortBy: 'explorer',
      explorerPointsBySkillId: explorerMap
    });
    expect(pick02.rows.find((r) => r.skillId === 202003)?.recommended).toBe(true);
  });
});

describe('career-skill-explorer aptitude mapping and offline fallback', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('maps RawAptitudeValues to scope and styleKey with Turf tie-breaker and fallback', () => {
    expect(resolveCareerExplorerSelection(null)).toEqual({
      scope: { kind: 'group', surface: 'all', distance: 'all' },
      styleKey: 'all'
    });

    expect(
      resolveCareerExplorerSelection({
        ground: ['A', 'A'],
        distance: ['E', 'A', 'S', 'B'],
        style: ['F', 'B', 'A', 'C']
      })
    ).toEqual({
      scope: { kind: 'group', surface: '1', distance: '3' },
      styleKey: '3'
    });

    expect(
      resolveCareerExplorerSelection({
        ground: ['C', 'A'],
        distance: ['A', 'B', 'C', 'D'],
        style: ['A', 'A', 'E', 'F']
      })
    ).toEqual({
      scope: { kind: 'group', surface: '2', distance: '1' },
      styleKey: '1'
    });

    const fallbackAptitudes = {
      ground: ['A', 'G'],
      distance: ['E', 'E', 'E', 'A'],
      style: [] as unknown as RawAptitudeValues['style']
    } as RawAptitudeValues;
    expect(resolveCareerExplorerSelection(fallbackAptitudes)).toEqual({
      scope: { kind: 'group', surface: '1', distance: '4' },
      styleKey: 'all'
    });
  });

  it('extracts SkillPoint map by styleKey with all-style fallback', () => {
    const ptPace = makeSkillPoint(200332, 1.8);
    const ptAll = makeSkillPoint(200331, 2.4);
    const scopeData: ScopeData = {
      courses: 5,
      styles: {
        '1': [],
        '2': [ptPace],
        '3': [],
        '4': [],
        all: [ptAll, ptPace]
      },
      margins: {}
    };

    const paceMap = extractExplorerSkillPoints(scopeData, '2');
    expect(paceMap.size).toBe(1);
    expect(paceMap.get(200332)).toBe(ptPace);

    const fallbackMap = extractExplorerSkillPoints(scopeData, '3');
    expect(fallbackMap.size).toBe(2);
    expect(fallbackMap.get(200331)).toBe(ptAll);
  });

  it('loads Skill Explorer points via dynamic import and returns null silently when offline', async () => {
    const pt = makeSkillPoint(200332, 2.1);
    const mockScopeData: ScopeData = {
      courses: 3,
      styles: {
        '1': [],
        '2': [pt],
        '3': [],
        '4': [],
        all: [pt]
      },
      margins: {}
    };

    vi.doMock('@/pages/tools/skill-explorer/skill-explorer-data', () => ({
      loadScope: vi.fn().mockResolvedValue(mockScopeData)
    }));

    const { loadCareerExplorerPoints: loadMocked } = await import('./career-skill-explorer');
    const loaded = await loadMocked({
      ground: ['A', 'G'],
      distance: ['E', 'A', 'B', 'C'],
      style: ['D', 'A', 'C', 'E']
    });
    expect(loaded?.get(200332)?.expected).toBe(2.1);

    vi.doMock('@/pages/tools/skill-explorer/skill-explorer-data', () => ({
      loadScope: vi.fn().mockRejectedValue(new Error('Network offline'))
    }));
    vi.resetModules();

    const { loadCareerExplorerPoints: loadOffline } = await import('./career-skill-explorer');
    const offline = await loadOffline(null);
    expect(offline).toBeNull();
  });
});
