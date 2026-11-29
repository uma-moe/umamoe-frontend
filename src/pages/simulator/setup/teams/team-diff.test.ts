import { describe, expect, it } from 'vitest';
import type { RaceCourse } from '@/lib/game-data/racing/courses';
import type { SkillData } from '@/lib/game-data/skills/skills';
import { createSimulatorUma, type SimulatorUma } from '../../simulator-uma';
import { diffTeams, planSkillVariants, suggestVariantName } from './team-diff';

const course: RaceCourse = {
  course_id: 10611,
  race_track_id: 10006,
  distance: 2000,
  distance_type: 3,
  surface: 1,
  turn: 2,
  course: 1
};

const skillCatalog = new Map<number, SkillData>([
  [200531, { skill_id: 200531, name: 'Professor of Curvature', icon: '', rarity: 2 } as SkillData],
  [201051, { skill_id: 201051, name: 'Taking the Lead', icon: '', rarity: 2 } as SkillData],
  [201052, { skill_id: 201052, name: 'Early Lead', icon: '', rarity: 1 } as SkillData],
  [200351, { skill_id: 200351, name: 'Groundwork', icon: '', rarity: 1 } as SkillData],
  [
    100201,
    { skill_id: 100201, name: 'View from the Lead Is Mine!', icon: '', rarity: 4 } as SkillData
  ]
]);

function makeUma(overrides: Partial<SimulatorUma> & { name: string }): SimulatorUma {
  const base = createSimulatorUma(overrides.name);
  return {
    ...base,
    ...overrides,
    trainee: { ...base.trainee, ...overrides.trainee }
  };
}

describe('team diff', () => {
  it('marks identical teams even when runners are in another order', () => {
    const suzuka = makeUma({
      name: 'Silence Suzuka',
      cardId: 100201,
      skills: [{ skillId: 201052, level: 1 }]
    });
    const oguri = makeUma({
      name: 'Oguri Cap',
      cardId: 100601,
      skills: [{ skillId: 200531, level: 1 }]
    });
    const seiun = makeUma({ name: 'Seiun Sky', cardId: 102001 });

    const diff = diffTeams(
      { umas: [suzuka, oguri, seiun] },
      { umas: [seiun, suzuka, oguri] },
      course
    );

    expect(diff.identical).toBe(true);
    expect(diff.runnerChanges).toEqual([]);
    expect(diff.swapped).toEqual([]);
  });

  it('detects added, removed, and level-changed skills on a matched runner', () => {
    const baseSuzuka = makeUma({
      name: 'Silence Suzuka',
      cardId: 100201,
      skills: [
        { skillId: 100201, level: 3 },
        { skillId: 201052, level: 1 }
      ]
    });
    const nextSuzuka = makeUma({
      name: 'Silence Suzuka',
      cardId: 100201,
      skills: [
        { skillId: 100201, level: 5 },
        { skillId: 201051, level: 1 }
      ]
    });

    const diff = diffTeams({ umas: [baseSuzuka] }, { umas: [nextSuzuka] }, course);

    expect(diff.identical).toBe(false);
    expect(diff.runnerChanges).toHaveLength(1);
    expect(diff.runnerChanges[0]!.addedSkills).toEqual([{ skillId: 201051, level: 1 }]);
    expect(diff.runnerChanges[0]!.removedSkills).toEqual([{ skillId: 201052, level: 1 }]);
    expect(diff.runnerChanges[0]!.levelChanges).toEqual([{ skillId: 100201, from: 3, to: 5 }]);
  });

  it('detects stat, running style, mood, aptitude, and fan changes', () => {
    const baseOguri = makeUma({
      name: 'Oguri Cap',
      cardId: 100601,
      fanCount: 100_000,
      trainee: {
        ...createSimulatorUma().trainee,
        speed: '1200',
        stamina: '900',
        runningStyle: 'Senko',
        motivation: '4',
        distanceAptitudes: ['A', 'A', 'A', 'A']
      }
    });
    const nextOguri = makeUma({
      name: 'Oguri Cap',
      cardId: 100601,
      fanCount: 250_000,
      trainee: {
        ...createSimulatorUma().trainee,
        speed: '1300',
        stamina: '850',
        runningStyle: 'Sashi',
        motivation: '5',
        distanceAptitudes: ['A', 'A', 'S', 'A']
      }
    });

    const diff = diffTeams({ umas: [baseOguri] }, { umas: [nextOguri] }, course);
    const change = diff.runnerChanges[0]!;

    expect(change.statChanges).toEqual([
      { key: 'speed', label: 'Speed', shortLabel: 'SPD', from: 1200, to: 1300, delta: 100 },
      { key: 'stamina', label: 'Stamina', shortLabel: 'STA', from: 900, to: 850, delta: -50 }
    ]);
    expect(change.styleChange).toEqual({ from: 'Pace', to: 'Late' });
    expect(change.moodChange).toEqual({ from: 'Good', to: 'Great' });
    expect(change.aptitudeChanges).toEqual([{ label: 'Medium', from: 'A', to: 'S' }]);
    expect(change.fansChange).toEqual({ from: 100_000, to: 250_000 });
  });

  it('reports different cards or outfits as runner swaps', () => {
    const suzuka = makeUma({ name: 'Silence Suzuka', cardId: 100201 });
    const oguri = makeUma({ name: 'Oguri Cap', cardId: 100601 });
    const christmasOguri = makeUma({ name: 'Oguri Cap', cardId: 100602 });

    const diff = diffTeams({ umas: [suzuka, oguri] }, { umas: [suzuka, christmasOguri] }, course);

    expect(diff.identical).toBe(false);
    expect(diff.runnerChanges).toEqual([]);
    expect(diff.swapped).toEqual([{ from: oguri, to: christmasOguri }]);
  });

  it('suggests concise, deduplicated names for skill, stat, and swap variants', () => {
    const base = makeUma({
      name: 'Silence Suzuka',
      cardId: 100201,
      skills: [{ skillId: 201052, level: 1 }]
    });

    const addedSkill = {
      ...base,
      skills: [...base.skills, { skillId: 201051, level: 1 }]
    };
    const swappedSkill = {
      ...base,
      skills: [{ skillId: 201051, level: 1 }]
    };
    const moreSpeed = {
      ...base,
      trainee: { ...base.trainee, speed: '1300' }
    };
    const maruzensky = makeUma({ name: 'Maruzensky', cardId: 100401 });

    expect(
      suggestVariantName(
        diffTeams({ umas: [base] }, { umas: [addedSkill] }, course),
        skillCatalog,
        'Fallback'
      )
    ).toBe('+ Taking the Lead');

    expect(
      suggestVariantName(
        diffTeams({ umas: [base] }, { umas: [addedSkill] }, course),
        skillCatalog,
        'Fallback',
        ['+ Taking the Lead']
      )
    ).toBe('+ Taking the Lead 2');

    expect(
      suggestVariantName(
        diffTeams({ umas: [base] }, { umas: [swappedSkill] }, course),
        skillCatalog,
        'Fallback'
      )
    ).toBe('+ Taking the Lead / − Early Lead');

    expect(
      suggestVariantName(
        diffTeams({ umas: [base] }, { umas: [moreSpeed] }, course),
        skillCatalog,
        'Fallback'
      )
    ).toBe('Silence Suzuka +100 SPD');

    expect(
      suggestVariantName(
        diffTeams({ umas: [base] }, { umas: [maruzensky] }, course),
        skillCatalog,
        'Fallback'
      )
    ).toBe('Maruzensky for Silence Suzuka');
  });

  it('plans combined and per-skill swap variants with unique names', () => {
    const suzuka = makeUma({
      name: 'Silence Suzuka',
      cardId: 100201,
      skills: [{ skillId: 201052, level: 1 }]
    });
    const teio = makeUma({ name: 'Tokai Teio', cardId: 100301 });
    const team = { name: 'Base CM', umas: [suzuka, teio] };

    const split = planSkillVariants({
      team,
      uma: suzuka,
      addedSkillIds: [201051, 200351],
      removedSkillIds: [201052],
      splitBySkill: true,
      skills: skillCatalog,
      usedNames: ['Base CM'],
      course
    });

    expect(split.map((item) => item.name)).toEqual([
      '+ Taking the Lead / − Early Lead',
      '+ Groundwork / − Early Lead'
    ]);
    expect(split[0]!.uma.skills.map((skill) => skill.skillId)).toEqual([201051]);
    expect(split[1]!.uma.skills.map((skill) => skill.skillId)).toEqual([200351]);

    const combined = planSkillVariants({
      team,
      uma: suzuka,
      addedSkillIds: [201051, 200351],
      removedSkillIds: [],
      splitBySkill: false,
      customName: 'Early accel package',
      skills: skillCatalog,
      usedNames: ['Base CM'],
      course
    });

    expect(combined).toHaveLength(1);
    expect(combined[0]!.name).toBe('Early accel package');
    expect(combined[0]!.uma.skills.map((skill) => skill.skillId)).toEqual([201052, 201051, 200351]);
  });
});
