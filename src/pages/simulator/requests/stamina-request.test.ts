import { describe, expect, it } from 'vitest';
import {
  MAX_EFFECT_TRIGGERS,
  aptitudeGradeNumber,
  buildStaminaRequest,
  type StaminaForm
} from './stamina-request';

function baseForm(): StaminaForm {
  return {
    courseId: 11103,
    raceInstanceId: 800023,
    seed: 42,
    ground: 1,
    weather: 1,
    season: 1,
    startTimeType: 2,
    stats: { speed: 1200, stamina: 900, power: 1000, guts: 600, wisdom: 800 },
    runningStyle: 'Nige',
    motivation: 3,
    distanceAptitudes: ['S', 'A', 'A', 'A'],
    styleAptitudes: ['A', 'A', 'A', 'A'],
    groundAptitudes: ['A', 'A']
  };
}

describe('stamina request', () => {
  it('maps aptitude grades to the simulator scale (8=S … 1=G)', () => {
    expect(aptitudeGradeNumber('S')).toBe(8);
    expect(aptitudeGradeNumber('A')).toBe(7);
    expect(aptitudeGradeNumber('C')).toBe(5);
    expect(aptitudeGradeNumber('G')).toBe(1);
  });

  it('builds the normalized stamina body', () => {
    const body = buildStaminaRequest(baseForm());

    expect(body.course_id).toBe(11103);
    expect(body.setup).toEqual({
      race_instance_id: 800023,
      race_type: 0,
      season: 1,
      weather: 1,
      ground_condition: 1,
      start_time_type: 2
    });

    expect(body.uma.aptitudes).toEqual({
      distance: [8, 7, 7, 7],
      running_style: [7, 7, 7, 7],
      ground: [7, 7]
    });

    expect(body.uma.running_style).toBe('Nige');
    expect(body.simulated_field).toBe(true);
    expect(body.full_spurt).toBe(false);
    expect(body.effects).toEqual([]);
    expect(body.extra_skills).toEqual([]);
  });

  it('sends her own skills for the simulator to race, and none when she has none', () => {
    const body = buildStaminaRequest({
      ...baseForm(),
      skills: [{ skillId: 200351 }, { skillId: 100231, level: 9 }, { skillId: 0 }]
    });

    expect(body.uma.skills).toEqual([
      { skill_id: 200351, level: 1 },
      { skill_id: 100231, level: 6 }
    ]);
    expect('skills' in buildStaminaRequest(baseForm()).uma).toBe(false);
  });

  it('normalizes the seed to an int32', () => {
    expect(buildStaminaRequest({ ...baseForm(), seed: 1.9 }).seed).toBe(1);
    expect(buildStaminaRequest({ ...baseForm(), seed: 2147483648 }).seed).toBe(-2147483648);
  });

  it('accepts a race type and falls back to Champions Meeting for unknown values', () => {
    expect(buildStaminaRequest({ ...baseForm(), raceType: 14 }).setup.race_type).toBe(14);
    expect(buildStaminaRequest({ ...baseForm(), raceType: 99 }).setup.race_type).toBe(0);
  });

  it('normalizes effects and drops rows that cannot trigger', () => {
    const body = buildStaminaRequest({
      ...baseForm(),
      courseDistanceM: 2000,
      effects: [
        { count: 3, hpPercent: 150, startDistanceM: 600, endDistanceM: 1200 },
        { count: 0, hpPercent: 10, startDistanceM: 100 },
        { count: 2, hpPercent: -5, startDistanceM: 2500 },
        { count: 2, hpPercent: 5, startDistanceM: 400, endDistanceM: 400 }
      ]
    });

    expect(body.effects).toEqual([
      { count: 3, hp_percent: 100, start_distance_m: 600, end_distance_m: 1200 },
      { count: 2, hp_percent: 5, start_distance_m: 400 }
    ]);
  });

  it('caps the total effect triggers at the documented limit', () => {
    const body = buildStaminaRequest({
      ...baseForm(),
      effects: Array.from({ length: 3 }, () => ({ count: 600, hpPercent: 1, startDistanceM: 100 }))
    });

    expect(body.effects).toEqual([
      { count: 600, hp_percent: 1, start_distance_m: 100 },
      { count: MAX_EFFECT_TRIGGERS - 600, hp_percent: 1, start_distance_m: 100 }
    ]);
  });

  it('writes extra skills with their stretch and leaves out the ones nobody counted', () => {
    const body = buildStaminaRequest({
      ...baseForm(),
      extraSkills: [
        { count: 2, stretch: 'spurt', baseDurationSeconds: 2.4, targetSpeedAddMps: 0.35 },
        { count: 1, stretch: 'spurt_start', baseDurationSeconds: 3, accelerationAddMps2: 0.2 },
        { count: 0, stretch: 'final_straight', baseDurationSeconds: 5, targetSpeedAddMps: 0.35 }
      ]
    });

    expect(body.extra_skills).toEqual([
      {
        count: 2,
        stretch: 'spurt',
        base_duration_seconds: 2.4,
        target_speed_add_mps: 0.35,
        acceleration_add_mps2: 0
      },
      {
        count: 1,
        stretch: 'spurt_start',
        base_duration_seconds: 3,
        target_speed_add_mps: 0,
        acceleration_add_mps2: 0.2
      }
    ]);
  });

  it('hands rivals the counted debuffs, one per opponent at most', () => {
    const body = buildStaminaRequest({
      ...baseForm(),
      rivalDebuffs: [
        { skillId: 201221, count: 3 },
        { skillId: 201222, count: 9 },
        { skillId: 110301, count: 0 }
      ]
    });

    expect(body.rival_debuffs).toEqual([
      { skill_id: 201221, count: 3 },
      { skill_id: 201222, count: 6 }
    ]);
  });

  it('sends what has to happen to her only when something does', () => {
    expect(buildStaminaRequest(baseForm())).not.toHaveProperty('forced_modes');
    expect(buildStaminaRequest({ ...baseForm(), forcedModes: {} })).not.toHaveProperty(
      'forced_modes'
    );
    expect(
      buildStaminaRequest({ ...baseForm(), forcedModes: { rushed: true, spot_struggle: false } })
        .forced_modes
    ).toEqual({ rushed: true, spot_struggle: false });
  });

  it('asks for sampled races within the limit', () => {
    expect(Object.hasOwn(buildStaminaRequest(baseForm()), 'samples')).toBe(false);
    expect(buildStaminaRequest({ ...baseForm(), samples: 200 }).samples).toBe(200);
    expect(buildStaminaRequest({ ...baseForm(), samples: 5000 }).samples).toBe(1000);
  });
});
