import { describe, expect, it } from 'vitest';
import type { SkillEffectAlternative } from '@/lib/game-data/skills/skill-effects';
import type { SkillData } from '@/lib/game-data/skills/skills';
import { broughtDebuffs, courseDebuffs, landedDebuffs, simpleDebuffs } from './hp-debuffs';

const PACE_CHASER = 2;
const FRONT_RUNNER = 1;
const MILE = 2;
const LONG = 4;
const none = { gold: 0, white: 0, unique: 0 };
const long = {
  runningStyle: PACE_CHASER,
  distanceType: 4,
  surface: 1,
  rotation: 1,
  ground: 1,
  weather: 1,
  season: 1,
  trackId: 10008,
  distance: 3200
};

const SKILLS: Array<[SkillData, number]> = [
  [skill(201441, 'All-Seeing Eyes', 2, 'running_style==3&phase_random==2&order_rate>50'), -0.03],
  [skill(201221, 'Stamina Siphon', 2, 'distance_type==4&phase_random==1&order>=5'), -0.01],
  [skill(201222, 'Stamina Eater', 1, 'distance_type==4&phase_random==1&order>=5'), -0.005],
  [skill(201161, 'Medium only', 2, 'distance_type==3&phase==1'), -0.03],
  [
    skill(
      200871,
      'Flustered Pace Chasers',
      1,
      'running_style_count_senko_otherself>=1&phase_random==1'
    ),
    -0.01
  ],
  [skill(200772, 'Trick', 2, 'phase==1&temptation_opponent_count_behind>=1'), -0.03],
  [skill(110301, 'Fangs', 5, 'phase==1&order>=2'), -0.005],
  [skill(910301, 'Fangs, inherited', 1, 'phase==1&order>=2'), -0.0025],
  [skill(102501211, 'Evolved Siphon', 6, 'distance_type==4&phase_random==1&order>=5'), -0.01],
  [skill(200351, 'Recovery', 2, 'phase==1'), 0.055]
];

function skill(id: number, name: string, rarity: number, conditions: string): SkillData {
  return { skill_id: id, name, rarity, icon: '', conditions };
}

const catalog = new Map(SKILLS.map(([entry]) => [entry.skill_id, entry]));
const effects = new Map<number, SkillEffectAlternative[]>(
  SKILLS.map(([entry, value]) => [
    entry.skill_id,
    [{ seconds: 0, variableDuration: false, effects: [{ kind: 9, value, target: 9 }] }]
  ])
);

describe('HP debuffs rivals can use on her', () => {
  it('lists what this distance and her style allow, before the spurt check first', () => {
    const listed = courseDebuffs(catalog, effects, long);

    expect(listed.map(({ name, tier, percent, late }) => [name, tier, percent, late])).toEqual([
      ['Stamina Siphon', 'gold', 1, false],
      ['Flustered Pace Chasers', 'white', 1, false],
      ['Stamina Eater', 'white', 0.5, false],
      ['Fangs', 'unique', 0.5, false],
      ['All-Seeing Eyes', 'gold', 3, true]
    ]);
  });

  it('adds the golds another skill can fire here, after the others', () => {
    const escapades = skill(910071, '564 Escapades', 1, 'distance_rate_after_random==50');
    const firing = new Map(effects).set(910071, [
      { seconds: 3, variableDuration: false, effects: [{ kind: 37, value: 1, target: 1 }] }
    ]);

    const listed = courseDebuffs(new Map(catalog).set(910071, escapades), firing, long);

    expect(listed.at(-1)).toMatchObject({
      name: 'Medium only',
      window: [0.5, 1],
      firedBy: '564 Escapades'
    });
    expect(listed.filter(({ firedBy }) => firedBy)).toHaveLength(1);
    // Those counted for a race it works in on its own stay there.
    const brought = (debuffs: Record<string, number>) =>
      broughtDebuffs(listed, LONG, { simpleDebuffs: none, debuffs, detailedDebuffs: true });
    expect(brought({ 201161: 3 })).toEqual([]);
    expect(brought({ 'fired-201161': 2 })).toMatchObject([{ skillId: 201161, count: 2 }]);
    expect(listed.map(({ name }) => name)).not.toContain('Trick');
  });

  it('leaves out debuffs for another running style and HP a skill costs its owner', () => {
    const own = new Map(effects).set(201221, [
      { seconds: 0, variableDuration: false, effects: [{ kind: 9, value: -0.02, target: 1 }] }
    ]);

    const listed = courseDebuffs(catalog, own, { ...long, runningStyle: FRONT_RUNNER });

    expect(listed.map(({ name }) => name)).toEqual(['Stamina Eater', 'Fangs', 'All-Seeing Eyes']);
  });

  it('lands counted debuffs on her in the part of the race they fire in', () => {
    const counted = broughtDebuffs(courseDebuffs(catalog, effects, long), LONG, {
      simpleDebuffs: none,
      detailedDebuffs: true,
      debuffs: { 201221: 3, 201441: 1 }
    });

    expect(landedDebuffs(counted, 3000)).toEqual([
      { count: 3, hpPercent: -1, startDistanceM: 500, endDistanceM: 2000 },
      { count: 1, hpPercent: -3, startDistanceM: 2000, endDistanceM: 2500 }
    ]);
  });

  it('brings only counted debuffs that work in the race', () => {
    const listed = courseDebuffs(catalog, effects, long);

    const brought = broughtDebuffs(listed, LONG, {
      simpleDebuffs: none,
      detailedDebuffs: true,
      debuffs: { 201221: 3, 201222: 0, 201161: 3 }
    });

    expect(brought.map(({ skillId, count }) => [skillId, count])).toEqual([[201221, 3]]);
  });

  it('counts a tier as the usual skill of the distance, or skills by name, never both', () => {
    const listed = courseDebuffs(catalog, effects, long);
    const mile = courseDebuffs(catalog, effects, { ...long, distanceType: MILE });
    const counts = { simpleDebuffs: { gold: 5, white: 2, unique: 0 }, debuffs: { 201221: 3 } };

    const simple = broughtDebuffs(listed, LONG, { ...counts, detailedDebuffs: false });
    const detailed = broughtDebuffs(listed, LONG, { ...counts, detailedDebuffs: true });

    expect(simple.map(({ name, count }) => [name, count])).toEqual([
      ['Stamina Siphon', 5],
      ['Stamina Eater', 2]
    ]);
    expect(detailed.map(({ name, count }) => [name, count])).toEqual([['Stamina Siphon', 3]]);
    expect(simpleDebuffs(mile, MILE).gold?.name).toBe('All-Seeing Eyes');
    expect(simpleDebuffs(mile, MILE).white).toBeUndefined();
  });
});
