import type {
  StaminaEffectInput,
  StaminaExtraSkillInput,
  TraineeStats
} from '../../requests/stamina-request';
import type { CourseDebuffs } from './hp-debuffs';

/**
 * The HP calculator's quick input: how many skills of each kind to add beyond her own, and the HP debuffs to expect
 * from other runners. `planEvents` turns it into the HP changes and extra skills the simulator races. What happens
 * between her and the other runners is not an input: the simulated field races it.
 */

export type StatKey = keyof TraineeStats;
export const STAT_KEYS: StatKey[] = ['speed', 'stamina', 'power', 'guts', 'wisdom'];

export interface SkillCounts {
  gold: number;
  white: number;
  unique: number;
}

export interface HpPlan {
  /** Recovery skills; the unique's heal and level apply to every unique counted. */
  recovery: SkillCounts & { uniquePercent: number; uniqueLevel: number };
  speed: SkillCounts;
  accel: SkillCounts;
  /** Green skills: ◎ and gold add 60 to a stat, ○ adds 40. */
  green: Record<StatKey, { gold: number; white: number }>;
  /** HP debuffs other runners' skills hit her with by the spurt check, and after it, by the skill's tier. */
  debuffs: SkillCounts;
  lateDebuffs: SkillCounts;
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
    debuffs: counts(),
    lateDebuffs: counts()
  };
}

/** Course layout the plan places events on, in metres from the start. */
export interface PlanCourse {
  distance: number;
  straights?: { start: number; end: number }[];
}

/** One placed event, for the course strip. */
export interface PlanMarker {
  kind: 'recovery' | 'debuff' | 'speed' | 'accel';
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
 * Turns the plan into what the simulator races. Recovery and most HP debuffs land somewhere in mid race, before the
 * spurt decision at two thirds of the race, and late ones after it, for what each takes on this course. Speed skills
 * fire somewhere in the spurt, unique ones on the final straight, and acceleration skills near its start.
 */
export function planEvents(
  plan: HpPlan,
  course: PlanCourse,
  debuffs: CourseDebuffs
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

  const hpChanges = (
    counts: SkillCounts,
    percentOf: (tier: keyof SkillCounts) => number,
    from: number,
    to: number,
    marker: Pick<PlanMarker, 'kind'> & { name: string; where: string }
  ) => {
    const landing = { gold: 0, white: 0, unique: 0 };
    for (const tier of TIERS) {
      const hpPercent = percentOf(tier);
      if (counts[tier] <= 0 || hpPercent === 0) continue;

      landing[tier] = counts[tier];
      effects.push({ count: counts[tier], hpPercent, startDistanceM: from, endDistanceM: to });
    }

    const landed = tally(landing);
    if (landed) {
      markers.push({
        kind: marker.kind,
        at: from,
        length: to - from,
        label: marker.name + ' (' + landed + ') ' + marker.where
      });
    }
  };

  hpChanges(
    plan.recovery,
    (tier) => (tier === 'unique' ? uniqueRecovery(plan) : RECOVERY_PERCENT[tier]),
    midRace,
    decision,
    { kind: 'recovery', name: 'Recovery', where: 'in mid race' }
  );
  hpChanges(plan.debuffs, (tier) => -(debuffs.mid[tier]?.percent ?? 0), midRace, decision, {
    kind: 'debuff',
    name: 'HP debuffs',
    where: 'in mid race'
  });
  hpChanges(plan.lateDebuffs, (tier) => -(debuffs.late[tier]?.percent ?? 0), decision, finalLeg, {
    kind: 'debuff',
    name: 'Late HP debuffs',
    where: 'after the spurt check'
  });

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
  /** Other runners' skills that tire her; the game has no unique icon for them, so a unique shows as gold. */
  debuffs: {
    white: 'utx_ico_skill_30051',
    gold: 'utx_ico_skill_30052',
    unique: 'utx_ico_skill_30052'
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
