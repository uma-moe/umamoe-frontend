import { describe, expect, it } from 'vitest';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type { ChoiceRewardOptionPayload } from '../companion-live-state';
import { analyzeEventChoicesForCareer } from './career-events';
import { solveSpKnapsack, type RawAptitudeValues } from './career-planner';
import { createCareerTarget } from './career-target';
import { GENERAL_SPARK_PRESET, type SparkSkillPreset } from './spark-presets';
import type { SetupDistance } from './setup/setup-library';

const MEDIUM_CORNERS = 201112;
const LONG_CORNERS = 201182;
const FRONT_CORNERS = 201252;
const CORNER_ADEPT = 200332;

function skill(id: number, name: string, conditions: string): [number, SkillData] {
  return [
    id,
    { skill_id: id, name, rarity: 1, icon: '', conditions, baseCost: 100, gradeValue: 217 }
  ];
}

const skills = new Map([
  skill(MEDIUM_CORNERS, 'Medium Corners ○', 'distance_type==3&corner!=0'),
  skill(LONG_CORNERS, 'Long Corners ○', 'distance_type==4&corner!=0'),
  skill(FRONT_CORNERS, 'Front Runner Corners ○', 'running_style==1&corner!=0'),
  skill(CORNER_ADEPT, 'Corner Adept ○', 'corner!=0')
]);

const goodAtMediumAndLong: RawAptitudeValues = {
  ground: ['A', 'G'],
  distance: ['G', 'C', 'A', 'A'],
  style: ['G', 'A', 'A', 'C']
};

function skillList(lists: Partial<SparkSkillPreset> = {}): SparkSkillPreset {
  return { ...GENERAL_SPARK_PRESET, id: 'long-ace', name: 'Ace', group: 'imported', ...lists };
}

function target(distances: SetupDistance[], lists?: Partial<SparkSkillPreset>) {
  return createCareerTarget({
    setup: { style: 'sashi', distances },
    skillList: skillList(lists),
    skills
  });
}

const statGains = [
  { display_id: 1, effect_value_0: 1, effect_value_1: 10, effect_value_2: 0 },
  { display_id: 1, effect_value_0: 2, effect_value_1: 5, effect_value_2: 0 }
];

function hint(skillId: number) {
  return [{ display_id: 6, effect_value_0: skillId, effect_value_1: 1, effect_value_2: 0 }];
}

function choices(...gains: ChoiceRewardOptionPayload['branches'][number]['gains'][]) {
  return gains.map((branchGains, index) => ({
    choice_number: index + 1,
    branches: [{ branch_index: 0, gains: branchGains }]
  }));
}

function analyze(
  options: ChoiceRewardOptionPayload[],
  careerTarget?: ReturnType<typeof createCareerTarget>
) {
  const skillPoints = 200;
  const ratingFloor = 5000;

  const analyzed = analyzeEventChoicesForCareer({
    choices: options,
    career: {
      turn: 20,
      maxTurns: 78,
      energy: 60,
      maxEnergy: 100,
      mood: 4,
      skillPoints,
      fans: 10000,
      stats: [400, 300, 300, 200, 300],
      statCaps: [1200, 1200, 1200, 1200, 1200],
      ratingFloor,
      conditions: [],
      hasCharming: false,
      hasHotTopic: false,
      hasFastLearner: false,
      rawAptitudes: goodAtMediumAndLong,
      deckPartners: [],
      learnedSkills: [],
      skillHints: [],
      nextRaceFanDeficit: 0
    },
    spPlan: solveSpKnapsack({
      budget: skillPoints,
      floorScore: ratingFloor,
      hasFastLearner: false,
      aptitudes: goodAtMediumAndLong,
      hints: [],
      strategy: 'rating',
      sortBy: 'efficiency'
    }),
    spStrategy: 'rating',
    spSort: 'efficiency',
    catalog: { skills },
    target: careerTarget
  });

  return analyzed.map(({ isRecommended, utilityScore, branches }) => ({
    isBest: isRecommended,
    score: utilityScore,
    tag: branches[0]?.skillInsights[0]?.slotTag
  }));
}

describe('event recommendations with an active setup', () => {
  it('does not recommend a Medium hint for a Long target', () => {
    const [stats, mediumHint] = analyze(choices(statGains, hint(MEDIUM_CORNERS)), target(['long']));

    expect(stats?.isBest).toBe(true);
    expect(mediumHint).toMatchObject({ isBest: false, score: 0 });
    expect(mediumHint?.tag).toContain('Off target');
    expect(mediumHint?.tag).not.toContain('Fit');
  });

  it('keeps rating the hint by aptitude without an active setup', () => {
    const [stats, mediumHint] = analyze(choices(statGains, hint(MEDIUM_CORNERS)));

    expect(stats?.isBest).toBe(false);
    expect(mediumHint?.isBest).toBe(true);
    expect(mediumHint?.tag).toContain('Fit');
  });

  it('counts Core more than Good, and Good more than a skill outside the list', () => {
    const offer = choices(hint(CORNER_ADEPT));
    const [unlisted] = analyze(offer, target(['long']));
    const [good] = analyze(offer, target(['long'], { nice_skill_ids: [CORNER_ADEPT] }));
    const [core] = analyze(offer, target(['long'], { skill_ids: [CORNER_ADEPT] }));

    expect(good?.score).toBeGreaterThan(unlisted?.score ?? 0);
    expect(core?.score).toBeGreaterThan(good?.score ?? 0);
  });

  it('adds nothing for a skill in Skip, even when it matches the target', () => {
    const skipLong = target(['long'], { avoid_skill_ids: [LONG_CORNERS] });

    const [, longHint] = analyze(choices(statGains, hint(LONG_CORNERS)), skipLong);

    expect(longHint).toMatchObject({ isBest: false, score: 0 });
    expect(longHint?.tag).not.toContain('Fit');
  });
});

describe('career target', () => {
  it('works out the distance from the Core skills when the list has none', () => {
    const { roleOf } = target([], { skill_ids: [LONG_CORNERS, CORNER_ADEPT] });

    expect(roleOf(MEDIUM_CORNERS, skills.get(MEDIUM_CORNERS))).toBe('off-target');
    expect(roleOf(LONG_CORNERS, skills.get(LONG_CORNERS))).toBe('core');
  });

  it('rejects no distance when neither the list nor its Core skills name one', () => {
    const { roleOf } = target([], { skill_ids: [CORNER_ADEPT] });

    expect(roleOf(MEDIUM_CORNERS, skills.get(MEDIUM_CORNERS))).toBeNull();
  });

  it('rejects skills for another running style, unless the player listed them', () => {
    const frontCorners = skills.get(FRONT_CORNERS);

    expect(target(['long']).roleOf(FRONT_CORNERS, frontCorners)).toBe('off-target');
    expect(
      target(['long'], { nice_skill_ids: [FRONT_CORNERS] }).roleOf(FRONT_CORNERS, frontCorners)
    ).toBe('good');
  });
});
