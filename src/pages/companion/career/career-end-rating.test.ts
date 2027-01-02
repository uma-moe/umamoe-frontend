import { describe, expect, it } from 'vitest';
import type { SkillData } from '@/lib/game-data/skills/skills';
import { buildAceSkillOffers } from './career-end-ace-offers';
import { planParentSkillBuys } from './career-end-planner';
import { estimateRatingAfterBuys } from './career-end-rating';
import type { RawAptitudeValues } from './career-planner';
import { GENERAL_SPARK_PRESET } from './spark-presets';

function skill(overrides: Partial<SkillData> & Pick<SkillData, 'skill_id' | 'name'>): SkillData {
  return { rarity: 1, icon: 'utx_ico_skill_20021.png', baseCost: 160, ...overrides };
}

const white = skill({ skill_id: 202192, name: 'Steady Pace', gradeValue: 200 });
const gold = skill({
  skill_id: 202191,
  name: 'Heart All Set',
  rarity: 2,
  baseCost: 180,
  gradeValue: 500
});
const evo = skill({
  skill_id: 101303211,
  name: 'An Earnest Breather',
  rarity: 6,
  baseCost: undefined,
  evolvesFrom: 202191,
  gradeValue: 600
});
const mileSkill = skill({
  skill_id: 201002,
  name: 'Mile Skill',
  gradeValue: 200,
  conditions: 'distance_type==2'
});
const catalog = new Map([white, gold, evo, mileSkill].map((entry) => [entry.skill_id, entry]));

const aptitudes: RawAptitudeValues = {
  distance: ['G', 'A', 'B', 'G'],
  style: ['A', 'A', 'A', 'A'],
  ground: ['A', 'G']
};

const learnedWhite = { skillId: 202192, name: 'Steady Pace', rarity: 'normal', level: 1 } as const;
const learnedGold = { skillId: 202191, name: 'Heart All Set', rarity: 'gold', level: 1 } as const;
const whiteHint = { ...learnedWhite, hintLevel: 0 };
const goldHint = { ...learnedGold, hintLevel: 0 };
const mileHint = { skillId: 201002, name: 'Mile Skill', rarity: 'normal', hintLevel: 0 } as const;
const plannedEvo = { skillId: 101303211, name: 'An Earnest Breather', rarity: 'evolved' } as const;

type EstimateInput = Parameters<typeof estimateRatingAfterBuys>[0];

function estimate(overrides: Partial<EstimateInput>) {
  return estimateRatingAfterBuys({
    currentScore: 11_470,
    learnedSkills: [],
    plannedSkills: [],
    skillsCatalog: catalog,
    aptitudes,
    ...overrides
  });
}

describe('estimateRatingAfterBuys', () => {
  it('adds the game rating of a planned skill', () => {
    expect(estimate({ plannedSkills: [whiteHint] })?.score).toBe(11_470 + 200);
  });

  it('scales a skill by the aptitude it depends on', () => {
    expect(estimate({ plannedSkills: [mileHint] })?.score).toBe(11_470 + 220);
  });

  it('removes the owned white skill that a planned gold replaces', () => {
    const result = estimate({ learnedSkills: [learnedWhite], plannedSkills: [goldHint] });

    expect(result?.score).toBe(11_470 + 500 - 200);
  });

  it('counts only the gold when its white skill is planned too', () => {
    expect(estimate({ plannedSkills: [whiteHint, goldHint] })?.score).toBe(11_470 + 500);
  });

  it('removes the owned gold skill that an evolution replaces', () => {
    const result = estimate({ learnedSkills: [learnedGold], plannedSkills: [plannedEvo] });

    expect(result?.score).toBe(11_470 + 600 - 500);
  });

  it('has no estimate when every planned skill is already covered', () => {
    const result = estimate({
      learnedSkills: [learnedGold],
      plannedSkills: [whiteHint, goldHint]
    });

    expect(result).toBeNull();
  });

  it('counts the points to the next rank from the estimated score', () => {
    const result = estimate({ currentScore: 11_900, plannedSkills: [whiteHint] });

    expect(result?.nextRank.currentRank.label).toBe('A+');
    expect(result?.nextRank).toMatchObject({ nextRankLabel: 'S', pointsToNext: 2400 });
  });
});

describe('rating after the buys planned on the finish screen', () => {
  function loopingScore(overrides: { locked?: number[]; skipped?: number[] }) {
    const skillHints = [whiteHint, goldHint, mileHint];
    const plan = planParentSkillBuys({
      spBudget: 340,
      hasFastLearner: false,
      learnedSkills: [],
      skillHints,
      skillsCatalog: catalog,
      activePreset: GENERAL_SPARK_PRESET,
      lockedSkillIds: new Set(overrides.locked),
      skippedSkillIds: new Set(overrides.skipped)
    });
    const plannedIds = new Set(plan.candidates.filter((c) => c.recommended).map((c) => c.skillId));

    return estimate({ plannedSkills: skillHints.filter((h) => plannedIds.has(h.skillId)) })?.score;
  }

  it('follows locked and dropped skills in Looping', () => {
    const withGoldLocked = loopingScore({ locked: [202191] });
    const withChainDropped = loopingScore({ skipped: [202191, 202192] });

    expect(withGoldLocked).toBe(11_470 + 500);
    expect(withChainDropped).toBe(11_470 + 220);
  });

  it('counts an Ace build with a gold skill and its evolution once', () => {
    const { bundle } = buildAceSkillOffers({
      cardId: 101303,
      learnedSkillIds: [202192],
      skillHints: [goldHint],
      skillLookup: new Map([...catalog, [evo.skill_id, { ...evo, characterIds: [101303] }]])
    });
    const plannedSkills = bundle.priced.map((offer) => ({
      skillId: offer.skillId,
      name: offer.skill.name,
      rarity: 'gold' as const
    }));

    expect(plannedSkills.map((planned) => planned.skillId)).toEqual([202191, 101303211]);
    expect(estimate({ learnedSkills: [learnedWhite], plannedSkills })?.score).toBe(
      11_470 + 600 - 200
    );
  });
});
