import { describe, expect, it } from 'vitest';
import {
  computeParentSparkChancePct,
  planParentSkillBuys,
  sparkKeyForSkill
} from './career-end-planner';
import {
  DEMO_FINISH_LINEAGE_COUNTS,
  DEMO_FINISH_SKILL_CATALOG,
  DEMO_SPARK_FACTORS_BASE,
  DEMO_SPARK_FACTORS_CATALOG,
  DEMO_SPARK_FACTORS_REROLL2
} from './career-end-demos';
import { decodeFactorRoll } from './career-sparks';
import { DUMMY_SPARK_PRESETS, evaluateRollAcrossPresets } from './spark-presets';

describe('career-end-planner', () => {
  it('computes exact base% * 1.1^n spark generation rates across white, double-circle, and gold tiers', () => {
    expect(computeParentSparkChancePct('white', 0)).toBe(20);
    expect(computeParentSparkChancePct('double-circle', 0)).toBe(25);
    expect(computeParentSparkChancePct('gold', 0)).toBe(40);
    expect(computeParentSparkChancePct('white', 3)).toBe(26.6);
    expect(computeParentSparkChancePct('double-circle', 2)).toBe(30.3);
    expect(computeParentSparkChancePct('gold', 4)).toBe(58.6);
    expect(computeParentSparkChancePct('white', 6)).toBe(35.4);
    expect(computeParentSparkChancePct('white', 0, true)).toBe(10);
  });

  it('plans optimal SP parent buys prioritizing preset needed skills and lineage upgrades', () => {
    const pacePreset = DUMMY_SPARK_PRESETS.find((p) => p.id === 'loop-pace')!;
    const plan = planParentSkillBuys({
      spBudget: 720,
      hasFastLearner: true,
      learnedSkills: [
        { skillId: 200492, name: 'Nimble Navigator', level: 1, rarity: 'normal' },
        { skillId: 201322, name: 'Pace Chaser Corners ○', level: 1, rarity: 'normal' }
      ],
      skillHints: [
        { skillId: 201591, name: 'Uma Stan', hintLevel: 3, rarity: 'normal' },
        { skillId: 210101, name: 'Racing Spirit: Stamina', hintLevel: 2, rarity: 'normal' },
        { skillId: 200491, name: 'No Stopping Me!', hintLevel: 2, rarity: 'gold' },
        { skillId: 201321, name: 'Pace Chaser Corners ◎', hintLevel: 4, rarity: 'normal' },
        { skillId: 201651, name: 'Slipstream', hintLevel: 3, rarity: 'normal' },
        { skillId: 201611, name: 'Tail Held High', hintLevel: 2, rarity: 'normal' }
      ],
      skillsCatalog: DEMO_FINISH_SKILL_CATALOG,
      activePreset: pacePreset,
      lineageCounts: DEMO_FINISH_LINEAGE_COUNTS
    });

    expect(plan.spentSp).toBeLessThanOrEqual(720);
    expect(plan.afterExpectedNeeded).toBeGreaterThan(plan.beforeExpectedNeeded);
    const umaStan = plan.candidates.find((c) => c.skillId === 201591);
    const rsSta = plan.candidates.find((c) => c.skillId === 210101);
    const noStoppingMe = plan.candidates.find((c) => c.skillId === 200491);
    const paceCornersDouble = plan.candidates.find((c) => c.skillId === 201321);
    expect(umaStan?.recommended).toBe(true);
    expect(rsSta?.recommended).toBe(true);
    expect(rsSta?.finalChancePct).toBe(computeParentSparkChancePct('white', 5));
    expect(noStoppingMe?.bucket).toBe('needed');
    expect(noStoppingMe?.upgradesOwnedTier).toBe('white');
    expect(noStoppingMe?.tier).toBe('gold');
    expect(noStoppingMe?.ownedChancePct).toBe(computeParentSparkChancePct('white', 4));
    expect(noStoppingMe?.finalChancePct).toBe(computeParentSparkChancePct('gold', 4));
    expect(noStoppingMe?.marginalChancePct).toBe(29.3);
    expect(paceCornersDouble?.upgradesOwnedTier).toBe('white');
    expect(paceCornersDouble?.tier).toBe('double-circle');
    expect(paceCornersDouble?.marginalChancePct).toBe(
      Math.round(
        (computeParentSparkChancePct('double-circle', 2) -
          computeParentSparkChancePct('white', 2)) *
          10
      ) / 10
    );
  });

  it('treats an owned evolved skill as its gold skill and does not buy the family again', () => {
    const skillsCatalog = new Map(DEMO_FINISH_SKILL_CATALOG);
    skillsCatalog.set(110001211, {
      skill_id: 110001211,
      name: 'Evolved Navigator',
      rarity: 6,
      icon: '',
      evolvesFrom: 200491
    });

    const plan = planParentSkillBuys({
      spBudget: 720,
      hasFastLearner: false,
      learnedSkills: [
        { skillId: 110001211, name: 'Evolved Navigator', level: 1, rarity: 'evolved' }
      ],
      skillHints: [
        { skillId: 200491, name: 'No Stopping Me!', hintLevel: 2, rarity: 'gold' },
        { skillId: 200492, name: 'Nimble Navigator', hintLevel: 2, rarity: 'normal' },
        { skillId: 201591, name: 'Uma Stan', hintLevel: 3, rarity: 'normal' }
      ],
      skillsCatalog,
      activePreset: DUMMY_SPARK_PRESETS.find((preset) => preset.id === 'loop-pace')!
    });

    expect(plan.candidates.map((candidate) => candidate.skillId)).toEqual([201591]);
    expect(plan.beforeExpectedNeeded).toBeGreaterThan(0);
  });

  it.each([
    ['with catalog data', true],
    ['without catalog data', false]
  ])('lists a ○ skill when she owns its × version, %s', (_, hasCatalog) => {
    const white = { rarity: 1, icon: '', baseCost: 90 };
    const skillsCatalog = new Map([
      [200012, { ...white, skill_id: 200012, name: 'Right-Handed ○' }],
      [200013, { ...white, skill_id: 200013, name: 'Right-Handed ×' }]
    ]);

    const plan = planParentSkillBuys({
      spBudget: 500,
      hasFastLearner: false,
      learnedSkills: [{ skillId: 200013, name: 'Right-Handed ×', level: 1, rarity: 'normal' }],
      skillHints: [{ skillId: 200012, name: 'Right-Handed ○', hintLevel: 1, rarity: 'normal' }],
      skillsCatalog: hasCatalog ? skillsCatalog : undefined,
      activePreset: DUMMY_SPARK_PRESETS.find((preset) => preset.id === 'loop-pace')!
    });

    expect(plan.candidates).toMatchObject([
      { skillId: 200012, upgradesOwnedTier: null, recommended: true }
    ]);
  });

  it('evaluates a spark roll across multiple skill lists to highlight cross-preset parent usefulness', () => {
    const roll = decodeFactorRoll(
      DEMO_SPARK_FACTORS_REROLL2,
      DEMO_SPARK_FACTORS_CATALOG,
      DEMO_FINISH_SKILL_CATALOG
    );
    const summaries = evaluateRollAcrossPresets({
      roll,
      scenarioId: DEMO_SPARK_FACTORS_BASE.scenario_id,
      presets: DUMMY_SPARK_PRESETS,
      skillsCatalog: DEMO_FINISH_SKILL_CATALOG
    });

    const pace = summaries.find((s) => s.preset.id === 'loop-pace');
    const late11 = summaries.find((s) => s.preset.id === 'ladder-late-11');
    const front = summaries.find((s) => s.preset.id === 'loop-front');

    expect(pace?.neededHits).toBe(2);
    expect(pace?.niceHits).toBe(3);
    expect(pace?.usefulHits).toBe(5);
    expect(late11?.neededHits).toBe(4);
    expect(front?.neededHits).toBe(0);
    expect(sparkKeyForSkill(201322, 'Pace Chaser Corners ○')).toBe(
      sparkKeyForSkill(201321, 'Pace Chaser Corners ◎')
    );
  });
});
