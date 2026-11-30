import { skillIcon } from '@/lib/game-assets/art-links';
import { resolveEncodedSkill, type SkillData } from '@/lib/game-data/skills/skills';
import { formatRaceTime } from '@/lib/race/replay/race-display';
import {
  courseSegments,
  type Course
} from '@/pages/competitive/race-analysis/replay/replay-course';
import { skillDistributions } from './skill-distributions';
import { quantile } from '../outcomes/hp/hp-needed';
import { simulatorSampleSummary } from '../../simulator-results';
import type { MonteCarloResult, SimulatorProc } from '../../simulator-repository';

/** A half-second grid over the replay clock; each point counts the races that start the skill within a second of it. */
export const STEP = 0.5,
  REACH = 1;

/** A skill whose starts nearly all fall within this many metres always fires at the same spot. */
export const FIXED_METRES = 40;

/** A skill's range spans this share of its starts, leaving out the rare early and late ones. */
const RANGE_SHARE = 0.95;

/** The middle half, the median, and the stretch most of a skill's starts fall in. */
function startSpread(sorted: number[]) {
  const tail = (1 - RANGE_SHARE) / 2;

  return {
    low: quantile(sorted, tail)!,
    q1: quantile(sorted, 0.25)!,
    median: quantile(sorted, 0.5)!,
    q3: quantile(sorted, 0.75)!,
    high: quantile(sorted, 1 - tail)!
  };
}

/** What a skill does, which decides the chart line its row is drawn in the colour of. */
export type SkillKind = 'speed' | 'acceleration' | 'recovery' | 'rivals' | 'other';

export const SKILL_KIND_LABELS: Record<SkillKind, string> = {
  speed: 'Speed',
  acceleration: 'Acceleration',
  recovery: 'Recovery',
  rivals: 'Slows or drains rivals',
  other: 'Other'
};

/** A skill is drawn in the colour of the chart line it moves; the section sets the signal colours. */
export const SKILL_KIND_COLORS: Record<SkillKind, string> = {
  speed: 'var(--signal-speed)',
  acceleration: 'var(--signal-acceleration)',
  recovery: 'var(--signal-recovery)',
  rivals: 'var(--accent-warning)',
  other: 'var(--text-secondary)'
};

/** Effect types of a proc, as the game's skill data numbers them. */
const HP_RATE = 9,
  CURRENT_SPEED = 21,
  CURRENT_SPEED_WITH_DECELERATION = 22,
  TARGET_SPEED = 27,
  ACCELERATION = 31;

const SPEED_EFFECTS = [TARGET_SPEED, CURRENT_SPEED, CURRENT_SPEED_WITH_DECELERATION];

interface ProcEffect {
  type: number;
  /** The effect lands on the runner who fired the skill. */
  self: boolean;
  value: number;
}

/** The effects one activation applied; a proc's targets are a bit per runner slot. */
function procEffects(result: MonteCarloResult, run: number, proc: SimulatorProc): ProcEffect[] {
  const trace = result.skill_procs?.[run];
  if (!trace) return [];

  const ownSlot = 1 << proc[0];
  return trace.effects
    .slice(proc[8], proc[8] + proc[9])
    .map(([, type, targets, value]) => ({ type, self: (targets & ownSlot) !== 0, value }));
}

const isOwnSpeed = (effect: ProcEffect) =>
  effect.self && effect.value > 0 && SPEED_EFFECTS.includes(effect.type);

/** The effect a skill is known for: her own speed first, then acceleration, recovery, and what it does to rivals. */
function headlineEffect(effects: ProcEffect[]): { kind: SkillKind; effect?: ProcEffect } {
  const own = (type: number) =>
    effects.find((effect) => effect.self && effect.value > 0 && effect.type === type);

  const speed = effects.find(isOwnSpeed);
  if (speed) return { kind: 'speed', effect: speed };

  const acceleration = own(ACCELERATION);
  if (acceleration) return { kind: 'acceleration', effect: acceleration };

  const recovery = own(HP_RATE);
  if (recovery) return { kind: 'recovery', effect: recovery };

  const onRivals = effects.find((effect) => !effect.self && effect.value < 0);
  if (onRivals) return { kind: 'rivals', effect: onRivals };

  return { kind: 'other' };
}

const signed = (value: number, digits: number) =>
  (value < 0 ? '−' : '+') + Math.abs(value).toFixed(digits);

/** The headline effect's size in the unit of the chart line it moves. */
function effectLabel(type: number, value: number): string {
  if (type === HP_RATE) return signed(value * 100, 1) + '% HP';
  if (type === ACCELERATION) return signed(value, 2) + ' m/s²';
  if (SPEED_EFFECTS.includes(type)) return signed(value, 2) + ' m/s';
  return '';
}

/** Course sections named as in the Course strip, placed on the replay clock where the mean race's leader enters them. */
export function windowSections(
  course: Course | undefined,
  timeAt: (distance: number) => number | undefined,
  startTime: number
) {
  const parts = courseSegments(course, true),
    seen = new Map<string, number>();

  return parts.map((part) => {
    let label = part.label;
    if (label === 'Unspecified') label = part.start === 0 ? 'Start' : 'Between sections';
    const total = parts.filter((other) => other.label === part.label).length,
      count = (seen.get(label) ?? 0) + 1;

    seen.set(label, count);
    return {
      start: part.start,
      end: part.end,
      name: total > 1 && part.label !== 'Unspecified' ? label + ' ' + count : label,
      from: part.start <= 0 ? startTime : (timeAt(part.start) ?? startTime)
    };
  });
}

export type WindowSection = ReturnType<typeof windowSections>[number];

/** The replay clock's half-second grid between startTime and endTime. */
export function windowGrid(startTime: number, endTime: number) {
  const span = Math.max(1, endTime - startTime);
  const points = Math.max(2, Math.ceil(span / STEP) + 1);
  return {
    startTime,
    span,
    points,
    pointOf: (value: number) =>
      Math.max(0, Math.min(points - 1, Math.round((value - startTime) / STEP))),
    at: (value: number) => Math.max(0, Math.min(100, ((value - startTime) / span) * 100))
  };
}

export type WindowGrid = ReturnType<typeof windowGrid>;

/** Each learned skill that fired: what it does, when it usually acts and where on the course it starts. */
export function windowSkills(
  result: MonteCarloResult,
  runner: number,
  owned: number[],
  skillLookup: Map<number, SkillData>,
  grid: WindowGrid,
  sections: WindowSection[]
) {
  const sectionAt = (distance: number) =>
    sections.find(
      (section, index) =>
        distance >= section.start && (distance < section.end || index === sections.length - 1)
    )?.name ?? 'The race';

  const { points, pointOf, at } = grid;
  const table = skillDistributions(result, runner, owned).rows.filter(
    (row) => owned.includes(row.id) && row.triggered
  );

  return table.map((row) => {
    const resolved = resolveEncodedSkill(skillLookup, row.id),
      name = resolved.skill?.name ?? 'Skill ' + row.id;

    const passive = row.procs.every(({ proc }) => proc[6] < 0),
      starts = row.procs.map(({ proc }) => proc[4]).sort((a, b) => a - b),
      distances = row.procs.map(({ proc }) => proc[5]).sort((a, b) => a - b);

    // A race counts once per grid point, even when the skill starts twice near it.
    const counts = new Int32Array(points),
      stamp = new Int32Array(points),
      reach = Math.round(REACH / STEP);

    for (const { run, proc } of row.procs) {
      const centre = pointOf(proc[4]);
      for (
        let index = Math.max(0, centre - reach);
        index <= Math.min(points - 1, centre + reach);
        index++
      )
        if (stamp[index] !== run + 1) {
          stamp[index] = run + 1;
          counts[index]!++;
        }
    }

    const share = Array.from(counts, (count) => count / Math.max(1, result.runs));
    const summary = simulatorSampleSummary(starts)!,
      lasting = row.procs.map(({ proc }) => proc[6]).filter((value) => value > 0);

    const duration = lasting.length ? simulatorSampleSummary(lasting)!.median : 0;
    const spread = startSpread(starts),
      metres = startSpread(distances);

    const places = new Map<string, Set<number>>();
    for (const { run, proc } of row.procs) {
      const place = sectionAt(proc[5]);
      places.set(place, (places.get(place) ?? new Set()).add(run));
    }

    // Every activation of a skill applies the same effects, scaled, so the first one names what it does.
    const first = row.procs[0]!;
    const headline = headlineEffect(procEffects(result, first.run, first.proc));
    const sizes = headline.effect
      ? row.procs.flatMap(({ run, proc }) =>
          procEffects(result, run, proc)
            .filter((effect) => effect.type === headline.effect!.type)
            .map((effect) => effect.value)
        )
      : [];

    const size = simulatorSampleSummary(sizes)?.median;

    return {
      id: row.id,
      name,
      description: resolved.skill?.description ?? '',
      icon: skillIcon(resolved.skill?.icon),
      rate: row.rate,
      races: row.triggered,
      passive,
      summary,
      /** How far into the race it starts, in metres. */
      metres,
      distances,
      fixed: metres.high - metres.low <= FIXED_METRES,
      duration,
      share,
      kind: headline.kind,
      effect: headline.effect && size !== undefined ? effectLabel(headline.effect.type, size) : '',
      /** Where it is usually active on the clock, in percent: from its usual start for as long as it lasts. */
      active: { from: at(spread.median), to: at(spread.median + duration) },
      /** When it starts, in percent of the clock: the stretch 95% of its starts fall in, and their middle half. */
      range: { from: at(spread.low), to: at(spread.high) },
      middle: { from: at(spread.q1), to: at(spread.q3) },
      places: [...places]
        .map(([place, runs]) => ({ place, share: runs.size / Math.max(1, result.runs) }))
        .sort((a, b) => b.share - a.share)
    };
  });
}

export type WindowSkill = ReturnType<typeof windowSkills>[number];

/**
 * The speed her skills add at each grid point, averaged over every race of the batch, in m/s: a skill that fires in
 * half the races adds half its speed. Undefined when no skill of hers adds speed.
 */
export function skillSpeedBonus(result: MonteCarloResult, runner: number, grid: WindowGrid) {
  const total = new Float64Array(grid.points);

  result.skill_procs?.forEach((trace, run) => {
    for (const proc of trace.activations) {
      const lasts = proc[6];
      if (proc[0] !== runner || lasts <= 0) continue;

      const added = procEffects(result, run, proc)
        .filter(isOwnSpeed)
        .reduce((sum, effect) => sum + effect.value, 0);
      if (added <= 0) continue;

      const from = grid.pointOf(proc[4]),
        to = grid.pointOf(proc[4] + lasts);

      for (let index = from; index <= to; index++) total[index]! += added;
    }
  });

  const values = Array.from(total, (sum) => sum / Math.max(1, result.runs));
  const peak = Math.max(...values);
  if (peak <= 0) return undefined;

  return { values, peak, peakTime: grid.startTime + values.indexOf(peak) * STEP };
}

export type SkillSpeedBonus = NonNullable<ReturnType<typeof skillSpeedBonus>>;

/**
 * How the skill's starts spread over the course between the ends of its range, as bar heights from 0 to 1 of the
 * fullest bin. The rare starts outside the range are left out, so one stray race does not flatten the shape.
 */
export function startHistogram(skill: WindowSkill, bins: number) {
  const { low, high } = skill.metres;
  const span = Math.max(Number.EPSILON, high - low),
    counts = Array<number>(bins).fill(0);

  for (const distance of skill.distances) {
    if (distance < low || distance > high) continue;
    counts[Math.min(bins - 1, Math.floor(((distance - low) / span) * bins))]!++;
  }

  const fullest = Math.max(1, ...counts);
  return {
    bars: counts.map((count) => count / fullest),
    /** Where a distance sits between the ends, from 0 to 1. */
    at: (distance: number) => Math.max(0, Math.min(1, (distance - low) / span))
  };
}

export type WindowTip = {
  skill: WindowSkill;
  /** The moment under the pointer, when it is over the skill's lane and not over its name. */
  moment?: number;
  x: number;
  below: number;
  above: number;
};

export const clock = (value: number) => formatRaceTime(Math.max(0, value), 1);
export const pct = (value: number) => Math.round(value) + '%';
export const metresLabel = (value: number) => Math.round(value).toLocaleString('en-US') + ' m';
export const timing = (skill: WindowSkill) =>
  skill.fixed
    ? 'Usually starts at ' + metresLabel(skill.metres.median) + ', ' + skill.places[0]!.place
    : 'Usually starts at ' +
      metresLabel(skill.metres.median) +
      ', 95% of its starts fall between ' +
      metresLabel(skill.metres.low) +
      ' and ' +
      metresLabel(skill.metres.high);

export const lasting = (skill: WindowSkill) =>
  skill.duration ? 'lasts about ' + skill.duration.toFixed(1) + ' s' : 'instant effect';

export const describe = (skill: WindowSkill) =>
  skill.name +
  ' fires in ' +
  pct(skill.rate) +
  ' of races. ' +
  (skill.effect ? SKILL_KIND_LABELS[skill.kind] + ' ' + skill.effect + '. ' : '') +
  timing(skill) +
  ', ' +
  lasting(skill) +
  '.';
