/**
 * Builds the `/api/sim/stamina` body from the page's form state: her race in a simulated field.
 *
 * Kept pure and separate from the component: this is the contract with the simulator, and it is the part worth
 * testing. `effects` are normalized here, so the page can hand over raw rows without validating them.
 */

import type { MonteCarloSkill, MonteCarloSkillInput } from './race-sim-request';

export const APTITUDE_GRADES = ['S', 'A', 'B', 'C', 'D', 'E', 'F', 'G'] as const;
export type AptitudeGrade = (typeof APTITUDE_GRADES)[number];

/** The simulator scales grades as 8=S … 1=G. */
export function aptitudeGradeNumber(grade: AptitudeGrade): number {
  return APTITUDE_GRADES.length - APTITUDE_GRADES.indexOf(grade);
}

/**
 * `race_type` values worth sending: Champions Meeting, career and Team Trials. The simulator also accepts 5 and 8,
 * which run a synthetic race exactly like 0, and 7, which runs like 6; they only matter for captured replays.
 */
export const RACE_TYPES = [0, 6, 14] as const;
export type RaceType = (typeof RACE_TYPES)[number];

/** `effects` limits: at most 256 groups totalling at most 1024 triggers. */
export const MAX_EFFECT_GROUPS = 256;
export const MAX_EFFECT_TRIGGERS = 1024;
/** Runners of the other two teams, each of whom can bring one copy of a debuff. */
export const OPPONENTS = 6;
/** Races sampled per request, at most. */
export const MAX_STAMINA_SAMPLES = 1000;

export interface TraineeStats {
  speed: number;
  stamina: number;
  power: number;
  guts: number;
  wisdom: number;
}

/** The simulator's `setup` block. */
export interface RaceSetup {
  race_instance_id: number;
  race_type: number;
  season: number;
  weather: number;
  ground_condition: number;
  start_time_type: number;
}

/** Flat race setup as a form holds it; `buildRaceSetup` writes the body shape. */
export interface RaceSetupInput {
  raceInstanceId: number;
  /** Defaults to 0 (Champions Meeting) when missing or unknown. */
  raceType?: number;
  season: number;
  weather: number;
  ground: number;
  startTimeType: number;
}

/** An HP effect row before normalization. */
export interface StaminaEffectInput {
  count: number;
  /** Positive heals, negative drains; a percent of max HP. */
  hpPercent: number;
  startDistanceM: number;
  /**
   * Omit to fire every trigger at `startDistanceM`. With it, one race spreads the triggers evenly over the window (a lone
   * one in the middle), and sampled races drop each at a random point of it.
   */
  endDistanceM?: number;
}

export interface StaminaEffect {
  count: number;
  hp_percent: number;
  start_distance_m: number;
  end_distance_m?: number;
}

/** Skills beside her own that need no ID; each fires once at a random point of its stretch. */
export interface StaminaExtraSkillInput {
  count: number;
  stretch: 'spurt' | 'spurt_start' | 'final_straight';
  /** As skills list it, in seconds per 1,000 m. */
  baseDurationSeconds: number;
  targetSpeedAddMps?: number;
  accelerationAddMps2?: number;
}

/** An HP debuff the other two teams bring, owned by `count` of their runners. */
export interface RivalDebuffInput {
  skillId: number;
  count: number;
}

/** What happens to her in every race or in none; a mode left out is up to the race. */
export interface ForcedModes {
  rushed?: boolean;
  /** Only for a Front Runner or a Runaway. */
  spot_struggle?: boolean;
}

export interface StaminaForm extends RaceSetupInput {
  courseId: number;
  seed: number;
  stats: TraineeStats;
  runningStyle: string;
  motivation: number;
  /** Sprint, Mile, Medium, Long. */
  distanceAptitudes: Array<AptitudeGrade>;
  /** Nige, Senko, Sashi, Oikomi. */
  styleAptitudes: Array<AptitudeGrade>;
  /** Turf, Dirt. */
  groundAptitudes: Array<AptitudeGrade>;
  /** Her own skills; the simulator races them, passives included. */
  skills?: Array<MonteCarloSkillInput>;
  /** Races to sample on seeds `seed`, `seed + 1`, …; one when left out. */
  samples?: number;
  /** Optional course length; when set, effect rows at or past the finish are dropped. */
  courseDistanceM?: number;
  effects?: Array<StaminaEffectInput>;
  extraSkills?: Array<StaminaExtraSkillInput>;
  rivalDebuffs?: Array<RivalDebuffInput>;
  forcedModes?: ForcedModes;
}

/** Writes the simulator's `setup` block, clamping the ranges the API documents. */
export function buildRaceSetup(input: RaceSetupInput): RaceSetup {
  return {
    race_instance_id: clampInt(input.raceInstanceId, 0, Number.MAX_SAFE_INTEGER, 0),
    race_type: raceTypeValue(input.raceType),
    season: clampInt(input.season, 1, 5, 1),
    weather: clampInt(input.weather, 1, 4, 1),
    ground_condition: clampInt(input.ground, 1, 4, 1),
    start_time_type: clampInt(input.startTimeType, 1, 4, 2)
  };
}

export function buildStaminaRequest(form: StaminaForm) {
  const skills = buildSkills(form.skills ?? []);
  const extraSkills = (form.extraSkills ?? []).filter((extra) => extra.count > 0);

  return {
    course_id: form.courseId,
    seed: toInt32(form.seed),
    setup: buildRaceSetup(form),
    uma: {
      stats: form.stats,
      running_style: form.runningStyle,
      motivation: form.motivation,
      aptitudes: {
        distance: form.distanceAptitudes.map(aptitudeGradeNumber),
        running_style: form.styleAptitudes.map(aptitudeGradeNumber),
        ground: form.groundAptitudes.map(aptitudeGradeNumber)
      },
      single_mode_team_rank: 0,
      ...(skills.length ? { skills } : {})
    },
    simulated_field: true,
    full_spurt: false,
    ...(form.samples !== undefined && form.samples !== 1
      ? { samples: clampInt(form.samples, 1, MAX_STAMINA_SAMPLES, 1) }
      : {}),
    effects: buildEffects(form.effects ?? [], form.courseDistanceM),
    extra_skills: extraSkills.map((extra) => ({
      count: extra.count,
      stretch: extra.stretch,
      base_duration_seconds: extra.baseDurationSeconds,
      target_speed_add_mps: extra.targetSpeedAddMps ?? 0,
      acceleration_add_mps2: extra.accelerationAddMps2 ?? 0
    })),
    rival_debuffs: (form.rivalDebuffs ?? [])
      .filter((debuff) => debuff.count > 0)
      .map((debuff) => ({
        skill_id: debuff.skillId,
        count: Math.min(OPPONENTS, Math.round(debuff.count))
      })),
    ...(Object.keys(form.forcedModes ?? {}).length ? { forced_modes: form.forcedModes } : {})
  };
}

/**
 * Normalizes effect rows: keeps every trigger on the course and before the
 * finish, clamps counts/percentages and drops rows that cannot trigger.
 */
function buildEffects(
  effects: Array<StaminaEffectInput>,
  courseDistanceM?: number
): Array<StaminaEffect> {
  const finish =
    courseDistanceM !== undefined && Number.isFinite(courseDistanceM) && courseDistanceM > 0
      ? courseDistanceM
      : Number.POSITIVE_INFINITY;

  const built: Array<StaminaEffect> = [];
  let triggers = 0;

  for (const effect of effects) {
    if (built.length >= MAX_EFFECT_GROUPS || triggers >= MAX_EFFECT_TRIGGERS) break;
    if (!Number.isFinite(effect.count) || effect.count < 1) continue;
    const start = effect.startDistanceM;
    if (!Number.isFinite(start) || start < 0 || start >= finish) continue;

    const remaining = MAX_EFFECT_TRIGGERS - triggers;
    const count = Math.min(clampInt(effect.count, 1, MAX_EFFECT_TRIGGERS, 1), remaining);
    const body: StaminaEffect = {
      count,
      hp_percent: clampNumber(effect.hpPercent, -100, 100, 0),
      start_distance_m: start
    };

    const end = effect.endDistanceM;
    if (end !== undefined && Number.isFinite(end) && end > start && end < finish) {
      body.end_distance_m = end;
    }

    built.push(body);
    triggers += count;
  }

  return built;
}

/** Skill rows as the simulator takes them: positive IDs, levels 1 … 6. */
export function buildSkills(skills: Array<MonteCarloSkillInput>): Array<MonteCarloSkill> {
  const built: Array<MonteCarloSkill> = [];
  for (const skill of skills) {
    if (!Number.isFinite(skill.skillId) || skill.skillId <= 0) continue;
    built.push({
      skill_id: Math.round(skill.skillId),
      level: clampInt(skill.level ?? 1, 1, 6, 1)
    });
  }

  return built;
}

function raceTypeValue(raceType: number | undefined): number {
  if (raceType !== undefined && RACE_TYPES.some((candidate) => candidate === raceType)) {
    return raceType;
  }

  return 0;
}

/** `seed` is an int32 in the contract; a typed float or overflow is normalized, not sent raw. */
function toInt32(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.trunc(value) | 0;
}

function clampInt(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}
