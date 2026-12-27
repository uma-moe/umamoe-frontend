import type {
  StaminaEffectInput,
  StaminaExtraSkillInput,
  TraineeStats
} from '../../requests/stamina-request';

/**
 * The HP calculator's quick input: how many skills of each kind to add beyond her own, and the HP debuffs rivals
 * bring. `planEvents` turns her extra skills into what the simulator races. What happens between her and the other
 * runners, whether a debuff lands included, is not an input: the simulated field races it.
 */

export type StatKey = keyof TraineeStats;
export const STAT_KEYS: StatKey[] = ['speed', 'stamina', 'power', 'guts', 'wisdom'];

export interface SkillCounts {
  gold: number;
  white: number;
  unique: number;
}

/**
 * How rivals' HP debuffs are entered. Players read a number of debuffs in two ways, so both are on offer: how many are
 * in the `room`, some of which miss her, or how many `hit` her in every race. `usual` counts none and lets every race
 * draw what recent Champions Meetings had.
 */
export const DEBUFF_MODES = ['usual', 'room', 'hit'] as const;
export type DebuffMode = (typeof DEBUFF_MODES)[number];

export interface HpPlan {
  /** Recovery skills; the unique's heal and level apply to every unique counted. */
  recovery: SkillCounts & { uniquePercent: number; uniqueLevel: number };
  speed: SkillCounts;
  accel: SkillCounts;
  /** Green skills: ◎ and gold add 60 to a stat, ○ adds 40. */
  green: Record<StatKey, { gold: number; white: number }>;
  /** HP debuffs from the other two teams, by `countKey`. What the counts mean is up to `debuffMode`. */
  debuffs: Record<string, number>;
  debuffMode: DebuffMode;
}

/** Heal as a percent of maximum HP. Unique recovery grows 2% of its value per level above 1. */
export const RECOVERY_PERCENT = { gold: 5.5, white: 1.5 } as const;
export const UNIQUE_RECOVERY_TIERS = [1.5, 3.5, 5.5, 7.5, 9.5] as const;
export const UNIQUE_LEVEL_BONUS = 0.02;
/** Typical speed and acceleration skills: what they add and their base duration in seconds per 1,000 m of race. */
export const SPEED_SKILLS = {
  gold: { add: 0.35, seconds: 2.4 },
  white: { add: 0.15, seconds: 2.4 },
  unique: { add: 0.35, seconds: 5 }
} as const;

export const ACCEL_SKILLS = {
  gold: { add: 0.4, seconds: 3 },
  white: { add: 0.2, seconds: 3 },
  unique: { add: 0.4, seconds: 4 }
} as const;

export const GREEN_BONUS = { gold: 60, white: 40 } as const;
/** Upper bound of every counter; keeps the request well inside the simulator's limits. */
export const MAX_COUNT = 20;

export function createHpPlan(): HpPlan {
  const counts = () => ({ gold: 0, white: 0, unique: 0 });
  return {
    recovery: { ...counts(), uniquePercent: 3.5, uniqueLevel: 1 },
    speed: counts(),
    accel: counts(),
    green: Object.fromEntries(
      STAT_KEYS.map((key) => [key, { gold: 0, white: 0 }])
    ) as HpPlan['green'],
    debuffs: {},
    debuffMode: 'usual'
  };
}

/** Course layout the plan places events on, in metres from the start. */
export interface PlanCourse {
  distance: number;
  straights?: { start: number; end: number }[];
}

/** One placed event, for the course strip. */
export interface PlanMarker {
  kind: 'recovery' | 'speed' | 'accel';
  at: number;
  /** Metres of the stretch it can happen in, or roughly lasts. */
  length?: number;
  label: string;
}

/**
 * Adds a green bonus to a raw stat as the game applies it: on top of the stat after points above 1,200 count half.
 * The simulator halves raw points above 1,200 again, so up there the raw value grows by twice the bonus.
 */
export function withBonus(raw: number, bonus: number): number {
  const counted = (raw > 1200 ? 1200 + (raw - 1200) / 2 : raw) + bonus;
  return Math.round(counted > 1200 ? 1200 + (counted - 1200) * 2 : counted);
}

/** Raw stats with green skills added. */
export function planStats(stats: TraineeStats, plan: HpPlan): TraineeStats {
  const result = { ...stats };

  for (const key of STAT_KEYS)
    result[key] = withBonus(
      stats[key],
      plan.green[key].gold * GREEN_BONUS.gold + plan.green[key].white * GREEN_BONUS.white
    );
  return result;
}

export function uniqueRecovery(plan: HpPlan): number {
  return (
    Math.round(
      plan.recovery.uniquePercent *
        (1 + UNIQUE_LEVEL_BONUS * (plan.recovery.uniqueLevel - 1)) *
        1000
    ) / 1000
  );
}

const place = (value: number, distance: number) =>
  Math.min(distance - 10, Math.max(0, Math.round(value / 10) * 10));

function finalStraight(course: PlanCourse) {
  const last = [...(course.straights ?? [])].sort((a, b) => b.start - a.start)[0];
  return last && last.start > course.distance / 2 ? last.start : (course.distance * 5) / 6;
}

const TIERS = ['gold', 'white', 'unique'] as const;

/** Such as "3 gold, 1 unique"; empty when nothing is counted. */
const tally = (counts: SkillCounts) =>
  TIERS.filter((tier) => counts[tier] > 0)
    .map((tier) => counts[tier] + ' ' + tier)
    .join(', ');

/**
 * Turns the skills added to her into what the simulator races. Recovery lands somewhere in mid race, before the spurt
 * decision at two thirds of the race. Speed skills fire somewhere in the spurt, unique ones on the final straight, and
 * acceleration skills near its start.
 */
export function planEvents(
  plan: HpPlan,
  course: PlanCourse
): {
  effects: StaminaEffectInput[];
  extraSkills: StaminaExtraSkillInput[];
  markers: PlanMarker[];
} {
  const distance = course.distance;
  const midRace = place(distance / 6, distance);
  const decision = place((distance * 2) / 3, distance);
  const finalLeg = place((distance * 5) / 6, distance);

  const effects: StaminaEffectInput[] = [];
  const extraSkills: StaminaExtraSkillInput[] = [];
  const markers: PlanMarker[] = [];

  for (const tier of TIERS) {
    if (plan.recovery[tier] <= 0) continue;

    effects.push({
      count: plan.recovery[tier],
      hpPercent: tier === 'unique' ? uniqueRecovery(plan) : RECOVERY_PERCENT[tier],
      startDistanceM: midRace,
      endDistanceM: decision
    });
  }

  const recoveries = tally(plan.recovery);
  if (recoveries) {
    markers.push({
      kind: 'recovery',
      at: midRace,
      length: decision - midRace,
      label: 'Recovery (' + recoveries + ') in mid race'
    });
  }

  for (const tier of TIERS) {
    const speed = SPEED_SKILLS[tier];
    if (plan.speed[tier] > 0) {
      extraSkills.push({
        count: plan.speed[tier],
        stretch: tier === 'unique' ? 'final_straight' : 'spurt',
        baseDurationSeconds: speed.seconds,
        targetSpeedAddMps: speed.add
      });
    }

    const accel = ACCEL_SKILLS[tier];
    if (plan.accel[tier] > 0) {
      extraSkills.push({
        count: plan.accel[tier],
        stretch: 'spurt_start',
        baseDurationSeconds: accel.seconds,
        accelerationAddMps2: accel.add
      });
    }
  }

  const speeds = tally(plan.speed);
  if (speeds) {
    const onlyUnique = plan.speed.gold + plan.speed.white === 0;
    const from = onlyUnique ? finalStraight(course) : decision;
    markers.push({
      kind: 'speed',
      at: from,
      length: distance - from,
      label: 'Speed (' + speeds + ') in the spurt'
    });
  }

  const accels = tally(plan.accel);
  if (accels) {
    markers.push({
      kind: 'accel',
      at: decision,
      length: finalLeg - decision,
      label: 'Acceleration (' + accels + ') as the spurt starts'
    });
  }

  return { effects, extraSkills, markers };
}

/** Skill icons by what they do, as the game draws them: kind in the first four digits, tier in the last. */
export const SKILL_ICONS = {
  recovery: {
    white: 'utx_ico_skill_20021',
    gold: 'utx_ico_skill_20022',
    unique: 'utx_ico_skill_20023'
  },
  speed: {
    white: 'utx_ico_skill_20011',
    gold: 'utx_ico_skill_20012',
    unique: 'utx_ico_skill_20013'
  },
  accel: {
    white: 'utx_ico_skill_20041',
    gold: 'utx_ico_skill_20042',
    unique: 'utx_ico_skill_20043'
  },
  green: {
    speed: 'utx_ico_skill_10011',
    stamina: 'utx_ico_skill_10021',
    power: 'utx_ico_skill_10031',
    guts: 'utx_ico_skill_10041',
    wisdom: 'utx_ico_skill_10051'
  } satisfies Record<StatKey, string>
} as const;

export const STAT_LABELS: Record<StatKey, string> = {
  speed: 'Speed',
  stamina: 'Stamina',
  power: 'Power',
  guts: 'Guts',
  wisdom: 'Wit'
};
