import { describe, expect, it } from 'vitest';
import type { SkillEffectAlternative } from '@/lib/game-data/skills/skill-effects';
import type { SkillData } from '@/lib/game-data/skills/skills';
import { courseDebuffs } from './hp-debuffs';

const long = {
  runningStyle: 1,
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
  [skill(1, 'Long gold', 2, 'distance_type==4&phase_random==1&order>=5'), -0.01],
  [skill(2, 'Long white', 1, 'distance_type==4&phase_random==1&order>=5'), -0.005],
  [skill(3, 'Medium gold', 2, 'distance_type==3&phase==1&blocked_front_continuetime>=1'), -0.03],
  [skill(4, 'Late gold', 2, 'running_style==3&phase_random==2&order_rate>50'), -0.03],
  [skill(5, 'Rushed only', 2, 'phase==1&temptation_opponent_count_behind>=1'), -0.03],
  [skill(6, 'Unique', 5, 'phase==1&order>=2'), -0.005],
  [skill(7, 'Recovery', 2, 'phase==1'), 0.055]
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

describe('HP debuffs of a course', () => {
  it('takes the debuffs this distance allows, whatever style casts them, by when they land', () => {
    expect(courseDebuffs(catalog, effects, long)).toEqual({
      mid: {
        gold: { name: 'Long gold', percent: 1 },
        white: { name: 'Long white', percent: 0.5 },
        unique: { name: 'Unique', percent: 0.5 }
      },
      late: { gold: { name: 'Late gold', percent: 3 } }
    });
  });

  it('changes with the distance and skips HP costs of her own skills', () => {
    const own = new Map(effects).set(3, [
      { seconds: 0, variableDuration: false, effects: [{ kind: 9, value: -0.02, target: 1 }] }
    ]);
    const medium = { ...long, distanceType: 3, distance: 2400 };

    expect(courseDebuffs(catalog, effects, medium).mid.gold).toEqual({
      name: 'Medium gold',
      percent: 3
    });
    expect(courseDebuffs(catalog, own, medium).mid.gold).toBeUndefined();
  });
});
