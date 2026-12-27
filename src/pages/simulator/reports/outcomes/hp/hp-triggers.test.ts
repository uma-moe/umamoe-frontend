import { describe, expect, it } from 'vitest';
import type { SkillEffectAlternative } from '@/lib/game-data/skills/skill-effects';
import type { SkillData } from '@/lib/game-data/skills/skills';
import { createHpPlan, type PlanMarker } from '../../../setup/hp/hp-plan';
import type { StaminaResult } from '../../../simulator-repository';
import { buildHpTriggers, classifySkillEffects } from './hp-triggers';

const catalog = new Map<number, SkillData>([
  [
    200351,
    { skill_id: 200351, name: 'Swinging Maestro', rarity: 2, icon: 'utx_ico_skill_20022.webp' }
  ],
  [
    200132,
    {
      skill_id: 200132,
      name: 'Professor of Curvature',
      rarity: 2,
      icon: 'utx_ico_skill_20012.webp'
    }
  ],
  [
    200532,
    { skill_id: 200532, name: 'No Stopping Me!', rarity: 2, icon: 'utx_ico_skill_20042.webp' }
  ],
  [
    200012,
    { skill_id: 200012, name: 'Right-Handed ○', rarity: 1, icon: 'utx_ico_skill_10011.webp' }
  ],
  [900001, { skill_id: 900001, name: 'Hybrid Unique', rarity: 4, icon: 'utx_ico_skill_20013.webp' }]
]);

const effects = new Map<number, SkillEffectAlternative[]>([
  [
    200351,
    [{ seconds: 0, variableDuration: false, effects: [{ kind: 9, value: 0.055, target: 1 }] }]
  ],
  [
    200132,
    [{ seconds: 2.4, variableDuration: false, effects: [{ kind: 27, value: 0.35, target: 1 }] }]
  ],
  [
    200532,
    [{ seconds: 3, variableDuration: false, effects: [{ kind: 31, value: 0.4, target: 1 }] }]
  ],
  [200012, [{ seconds: 0, variableDuration: false, effects: [{ kind: 1, value: 40, target: 1 }] }]],
  [
    900001,
    [
      {
        seconds: 4,
        variableDuration: false,
        effects: [
          { kind: 27, value: 0.25, target: 1 },
          { kind: 31, value: 0.2, target: 1 }
        ]
      }
    ]
  ]
]);

describe('HP trigger classification', () => {
  it('classifies recovery, velocity, acceleration, passive, and multi-effect skills', () => {
    expect(classifySkillEffects(200351, effects, catalog)).toEqual({
      kind: 'recovery',
      tags: ['recovery']
    });
    expect(classifySkillEffects(200132, effects, catalog)).toEqual({
      kind: 'velocity',
      tags: ['velocity']
    });
    expect(classifySkillEffects(200532, effects, catalog)).toEqual({
      kind: 'accel',
      tags: ['accel']
    });
    expect(classifySkillEffects(200012, effects, catalog)).toEqual({
      kind: 'passive',
      tags: ['passive']
    });
    expect(classifySkillEffects(900001, effects, catalog)).toEqual({
      kind: 'velocity',
      tags: ['velocity', 'accel']
    });
  });

  it('falls back to skill icons when effect mechanics are unavailable', () => {
    const empty = new Map<number, SkillEffectAlternative[]>();
    expect(classifySkillEffects(200132, empty, catalog).kind).toBe('velocity');
    expect(classifySkillEffects(200351, empty, catalog).kind).toBe('recovery');
    expect(classifySkillEffects(200532, empty, catalog).kind).toBe('accel');
    expect(classifySkillEffects(200012, empty, catalog).kind).toBe('passive');
  });

  it('combines observed skill activations, unfired build skills, and extra plan triggers', () => {
    const plan = createHpPlan();
    plan.green.speed.white = 1;

    const markers: PlanMarker[] = [
      { kind: 'speed', at: 1600, length: 400, label: 'Speed (1 white) in the spurt' }
    ];

    const result = {
      max_hp: 2400,
      skill_activations: [
        { skill_id: 200012, time_seconds: 0, distance_m: 0 },
        { skill_id: 200351, time_seconds: 54.0, distance_m: 1120 },
        { skill_id: 200132, time_seconds: 62.5, distance_m: 1240 }
      ],
      skill_hp: [
        { skill_id: 200012, hp: -6.4 },
        { skill_id: 200351, hp: 131.8 },
        { skill_id: 200132, hp: -3.1 }
      ],
      skill_races: { 200351: 0.92, 200132: 0.9, 200532: 0.4, 200012: 1 },
      mode_races: { rushed: 0.11 },
      mode_seconds: { rushed: Array.from({ length: 24 }, (_, i) => (i === 2 ? 0.55 : 0)) }
    } as Partial<StaminaResult> as StaminaResult;

    const summary = buildHpTriggers({
      result,
      umaSkills: [
        { skillId: 200351, level: 1 },
        { skillId: 200132, level: 1 },
        { skillId: 200532, level: 1 },
        { skillId: 200012, level: 1 }
      ],
      markers,
      debuffs: [{ name: 'Stamina Siphon', count: 3 }],
      plan,
      distance: 2400,
      catalog,
      effects
    });

    expect(summary.hasObservation).toBe(true);
    expect(summary.firedCount).toBe(3);
    expect(summary.owned.map((s) => [s.name, s.kind, s.fired])).toEqual([
      ['Right-Handed ○', 'passive', true],
      ['Swinging Maestro', 'recovery', true],
      ['Professor of Curvature', 'velocity', true],
      ['No Stopping Me!', 'accel', false]
    ]);
    const maestro = summary.owned.find((s) => s.skillId === 200351);
    expect(maestro?.hpPercent).toBeCloseTo(5.5);
    expect(maestro?.hpDelta).toBeCloseTo(132);
    expect(maestro?.rate).toBe(0.92);
    expect(summary.owned.map((s) => s.hpImpact)).toEqual([-6.4, 131.8, -3.1, undefined]);

    expect(summary.extra.map((e) => [e.kind, e.label])).toEqual([
      ['velocity', 'Velocity (1 white) in the spurt'],
      ['debuff', 'Stamina Siphon ×3'],
      ['passive', 'Speed ○ +40'],
      ['mode', 'Rushed in 11%']
    ]);

    // Course events omit passives (distance 0) and keep active owned triggers, placed plan windows and race modes.
    expect(summary.courseEvents.map((e) => [e.source, e.kind, e.at])).toEqual([
      ['owned', 'recovery', 1120],
      ['owned', 'velocity', 1240],
      ['plan', 'velocity', 1600],
      ['race', 'mode', 200]
    ]);
  });
});
