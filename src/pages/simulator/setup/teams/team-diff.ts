import type { RaceCourse } from '@/lib/game-data/racing/courses';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type { MonteCarloSkillInput } from '../../requests/race-sim-request';
import { MAX_TEAM_NAME } from '../../requests/teams-request';
import { raceAptitudes, runnerStyle } from '../../reports/runner-profile';
import type { SimulatorUma } from '../../simulator-uma';
import { traineeMotivation, traineeStats } from '../trainee';
import type { StatKey } from '../runner/editor/uma-draft';

const STAT_META: ReadonlyArray<{ key: StatKey; label: string; shortLabel: string }> = [
  { key: 'speed', label: 'Speed', shortLabel: 'SPD' },
  { key: 'stamina', label: 'Stamina', shortLabel: 'STA' },
  { key: 'power', label: 'Power', shortLabel: 'PWR' },
  { key: 'guts', label: 'Guts', shortLabel: 'GUT' },
  { key: 'wisdom', label: 'Wit', shortLabel: 'WIT' }
];

const MOOD_NAMES = ['Awful', 'Bad', 'Normal', 'Good', 'Great'] as const;

export interface StatDiff {
  key: StatKey;
  label: string;
  shortLabel: string;
  from: number;
  to: number;
  delta: number;
}

export interface SkillLevelDiff {
  skillId: number;
  from: number;
  to: number;
}

export interface AptitudeDiff {
  label: string;
  from: string;
  to: string;
}

export interface RunnerDiff {
  uma: SimulatorUma;
  baselineUma: SimulatorUma;
  addedSkills: MonteCarloSkillInput[];
  removedSkills: MonteCarloSkillInput[];
  levelChanges: SkillLevelDiff[];
  statChanges: StatDiff[];
  styleChange?: { from: string; to: string };
  moodChange?: { from: string; to: string };
  aptitudeChanges: AptitudeDiff[];
  fansChange?: { from?: number; to?: number };
}

export interface TeamDiff {
  identical: boolean;
  swapped: Array<{ from: SimulatorUma; to: SimulatorUma }>;
  addedRunners: SimulatorUma[];
  removedRunners: SimulatorUma[];
  runnerChanges: RunnerDiff[];
}

export function diffRunner(
  baselineUma: SimulatorUma,
  uma: SimulatorUma,
  course?: RaceCourse
): RunnerDiff | undefined {
  const baseSkills = new Map(baselineUma.skills.map((skill) => [skill.skillId, skill]));
  const nextSkills = new Map(uma.skills.map((skill) => [skill.skillId, skill]));

  const addedSkills = uma.skills.filter((skill) => !baseSkills.has(skill.skillId));
  const removedSkills = baselineUma.skills.filter((skill) => !nextSkills.has(skill.skillId));

  const levelChanges: SkillLevelDiff[] = [];
  for (const skill of uma.skills) {
    const previous = baseSkills.get(skill.skillId);
    if (!previous) continue;

    const from = previous.level ?? 1;
    const to = skill.level ?? 1;
    if (from !== to) levelChanges.push({ skillId: skill.skillId, from, to });
  }

  const baseStats = traineeStats(baselineUma.trainee);
  const nextStats = traineeStats(uma.trainee);
  const statChanges: StatDiff[] = [];
  for (const stat of STAT_META) {
    const from = baseStats[stat.key];
    const to = nextStats[stat.key];
    if (from !== to) {
      statChanges.push({ ...stat, from, to, delta: to - from });
    }
  }

  const styleChange =
    baselineUma.trainee.runningStyle !== uma.trainee.runningStyle
      ? { from: runnerStyle(baselineUma, true), to: runnerStyle(uma, true) }
      : undefined;

  const baseMood = traineeMotivation(baselineUma.trainee);
  const nextMood = traineeMotivation(uma.trainee);
  const moodChange =
    baseMood !== nextMood
      ? { from: MOOD_NAMES[baseMood - 1] ?? 'Normal', to: MOOD_NAMES[nextMood - 1] ?? 'Normal' }
      : undefined;

  const baseAptitudes = raceAptitudes(baselineUma, course);
  const nextAptitudes = raceAptitudes(uma, course);
  const aptitudeChanges: AptitudeDiff[] = [];
  for (let index = 0; index < nextAptitudes.length; index++) {
    const before = baseAptitudes[index];
    const after = nextAptitudes[index];
    if (before && after && before.grade !== after.grade) {
      aptitudeChanges.push({ label: after.label, from: before.grade, to: after.grade });
    }
  }

  const baseFans = baselineUma.fanCount ?? undefined;
  const nextFans = uma.fanCount ?? undefined;
  const fansChange = baseFans !== nextFans ? { from: baseFans, to: nextFans } : undefined;

  const hasChanges =
    addedSkills.length > 0 ||
    removedSkills.length > 0 ||
    levelChanges.length > 0 ||
    statChanges.length > 0 ||
    styleChange !== undefined ||
    moodChange !== undefined ||
    aptitudeChanges.length > 0 ||
    fansChange !== undefined;

  if (!hasChanges) return undefined;

  return {
    uma,
    baselineUma,
    addedSkills,
    removedSkills,
    levelChanges,
    statChanges,
    styleChange,
    moodChange,
    aptitudeChanges,
    fansChange
  };
}

/** Matches runners by card first, then name for cardless builds, so reordered slots still diff cleanly. */
export function diffTeams(
  baseline: { umas: SimulatorUma[] },
  team: { umas: SimulatorUma[] },
  course?: RaceCourse
): TeamDiff {
  const matchedBase = new Set<number>();
  const pairs = new Map<number, number>();

  for (let teamIndex = 0; teamIndex < team.umas.length; teamIndex++) {
    const candidate = team.umas[teamIndex]!;
    if (candidate.cardId === undefined) continue;

    const sameSlot =
      teamIndex < baseline.umas.length &&
      !matchedBase.has(teamIndex) &&
      baseline.umas[teamIndex]!.cardId === candidate.cardId;

    const baseIndex = sameSlot
      ? teamIndex
      : baseline.umas.findIndex(
          (base, index) => !matchedBase.has(index) && base.cardId === candidate.cardId
        );

    if (baseIndex >= 0) {
      matchedBase.add(baseIndex);
      pairs.set(teamIndex, baseIndex);
    }
  }

  for (let teamIndex = 0; teamIndex < team.umas.length; teamIndex++) {
    if (pairs.has(teamIndex)) continue;

    const candidate = team.umas[teamIndex]!;
    const trimmed = candidate.name.trim();
    if (!trimmed) continue;

    const baseIndex = baseline.umas.findIndex(
      (base, index) =>
        !matchedBase.has(index) &&
        (base.cardId === undefined || candidate.cardId === undefined) &&
        base.name.trim() === trimmed
    );

    if (baseIndex >= 0) {
      matchedBase.add(baseIndex);
      pairs.set(teamIndex, baseIndex);
    }
  }

  const remainingTeam: number[] = [];
  for (let index = 0; index < team.umas.length; index++) {
    if (!pairs.has(index)) remainingTeam.push(index);
  }

  const remainingBase: number[] = [];
  for (let index = 0; index < baseline.umas.length; index++) {
    if (!matchedBase.has(index)) remainingBase.push(index);
  }

  const swapped: Array<{ from: SimulatorUma; to: SimulatorUma }> = [];
  const pairedExtras = Math.min(remainingBase.length, remainingTeam.length);
  for (let index = 0; index < pairedExtras; index++) {
    const baseIndex = remainingBase[index]!;
    const teamIndex = remainingTeam[index]!;
    const baseUma = baseline.umas[baseIndex]!;
    const teamUma = team.umas[teamIndex]!;

    if (baseUma.cardId === undefined && teamUma.cardId === undefined) {
      pairs.set(teamIndex, baseIndex);
    } else {
      swapped.push({ from: baseUma, to: teamUma });
    }
  }

  const removedRunners = remainingBase.slice(pairedExtras).map((index) => baseline.umas[index]!);
  const addedRunners = remainingTeam.slice(pairedExtras).map((index) => team.umas[index]!);

  const runnerChanges: RunnerDiff[] = [];
  for (let teamIndex = 0; teamIndex < team.umas.length; teamIndex++) {
    const baseIndex = pairs.get(teamIndex);
    if (baseIndex === undefined) continue;

    const change = diffRunner(baseline.umas[baseIndex]!, team.umas[teamIndex]!, course);
    if (change) runnerChanges.push(change);
  }

  const identical =
    swapped.length === 0 &&
    addedRunners.length === 0 &&
    removedRunners.length === 0 &&
    runnerChanges.length === 0;

  return { identical, swapped, addedRunners, removedRunners, runnerChanges };
}

function skillLabel(skillId: number, skills: Map<number, SkillData>): string {
  return skills.get(skillId)?.name ?? 'Skill ' + skillId;
}

function signedDelta(delta: number): string {
  return (delta > 0 ? '+' : '−') + Math.abs(delta);
}

function clipName(text: string, limit: number): string {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (cleaned.length <= limit) return cleaned;

  return cleaned.slice(0, Math.max(1, limit - 1)).trimEnd() + '…';
}

function makeUniqueName(candidate: string, usedNames?: Iterable<string>): string {
  const taken = new Set(usedNames ?? []);
  const base = clipName(candidate, MAX_TEAM_NAME);
  if (!taken.has(base)) return base;

  let suffix = 2;
  while (true) {
    const tag = ' ' + suffix;
    const next = clipName(candidate, MAX_TEAM_NAME - tag.length) + tag;
    if (!taken.has(next)) return next;
    suffix++;
  }
}

/** Suggests a concise variant name from what changed against the source team. */
export function suggestVariantName(
  diff: TeamDiff,
  skills: Map<number, SkillData>,
  fallback: string,
  usedNames?: Iterable<string>
): string {
  if (diff.identical) return makeUniqueName(fallback, usedNames);

  if (
    diff.swapped.length === 1 &&
    diff.runnerChanges.length === 0 &&
    diff.addedRunners.length === 0 &&
    diff.removedRunners.length === 0
  ) {
    const swap = diff.swapped[0]!;
    const full = swap.to.name + ' for ' + swap.from.name;
    return makeUniqueName(full.length <= MAX_TEAM_NAME ? full : 'With ' + swap.to.name, usedNames);
  }

  if (
    diff.runnerChanges.length === 1 &&
    diff.swapped.length === 0 &&
    diff.addedRunners.length === 0 &&
    diff.removedRunners.length === 0
  ) {
    const change = diff.runnerChanges[0]!;
    const hasSkillEdits =
      change.addedSkills.length > 0 ||
      change.removedSkills.length > 0 ||
      change.levelChanges.length > 0;
    const hasNonSkillEdits =
      change.statChanges.length > 0 ||
      change.styleChange !== undefined ||
      change.moodChange !== undefined ||
      change.aptitudeChanges.length > 0 ||
      change.fansChange !== undefined;

    if (hasSkillEdits && !hasNonSkillEdits) {
      const { addedSkills, removedSkills, levelChanges } = change;

      if (addedSkills.length === 1 && removedSkills.length === 0 && levelChanges.length === 0) {
        return makeUniqueName('+ ' + skillLabel(addedSkills[0]!.skillId, skills), usedNames);
      }

      if (removedSkills.length === 1 && addedSkills.length === 0 && levelChanges.length === 0) {
        return makeUniqueName('− ' + skillLabel(removedSkills[0]!.skillId, skills), usedNames);
      }

      if (addedSkills.length === 1 && removedSkills.length === 1 && levelChanges.length === 0) {
        const added = skillLabel(addedSkills[0]!.skillId, skills);
        const removed = skillLabel(removedSkills[0]!.skillId, skills);
        const paired = '+ ' + added + ' / − ' + removed;
        return makeUniqueName(
          paired.length <= MAX_TEAM_NAME ? paired : '+ ' + added + ' swap',
          usedNames
        );
      }

      if (addedSkills.length > 1 && removedSkills.length === 0 && levelChanges.length === 0) {
        return makeUniqueName(
          '+ ' + skillLabel(addedSkills[0]!.skillId, skills) + ' +' + (addedSkills.length - 1),
          usedNames
        );
      }

      if (removedSkills.length > 1 && addedSkills.length === 0 && levelChanges.length === 0) {
        return makeUniqueName(
          '− ' + skillLabel(removedSkills[0]!.skillId, skills) + ' +' + (removedSkills.length - 1),
          usedNames
        );
      }

      if (levelChanges.length === 1 && addedSkills.length === 0 && removedSkills.length === 0) {
        const level = levelChanges[0]!;
        return makeUniqueName(skillLabel(level.skillId, skills) + ' Lv ' + level.to, usedNames);
      }

      return makeUniqueName(change.uma.name + ' skills', usedNames);
    }

    if (!hasSkillEdits && hasNonSkillEdits) {
      const nonSkillKinds =
        Number(change.statChanges.length > 0) +
        Number(change.styleChange !== undefined) +
        Number(change.moodChange !== undefined) +
        Number(change.aptitudeChanges.length > 0) +
        Number(change.fansChange !== undefined);

      if (nonSkillKinds === 1) {
        if (change.statChanges.length === 1) {
          const stat = change.statChanges[0]!;
          return makeUniqueName(
            change.uma.name + ' ' + signedDelta(stat.delta) + ' ' + stat.shortLabel,
            usedNames
          );
        }

        if (change.statChanges.length > 1) {
          return makeUniqueName(change.uma.name + ' stats', usedNames);
        }

        if (change.styleChange) {
          return makeUniqueName(change.uma.name + ' (' + change.styleChange.to + ')', usedNames);
        }

        if (change.aptitudeChanges.length === 1) {
          const aptitude = change.aptitudeChanges[0]!;
          return makeUniqueName(
            change.uma.name + ' ' + aptitude.label + ' ' + aptitude.to,
            usedNames
          );
        }

        if (change.moodChange) {
          return makeUniqueName(change.uma.name + ' (' + change.moodChange.to + ')', usedNames);
        }
      }
    }

    return makeUniqueName(change.uma.name + ' variant', usedNames);
  }

  return makeUniqueName(fallback, usedNames);
}

export interface PlannedSkillVariant {
  key: string;
  name: string;
  uma: SimulatorUma;
}

function withSkillEdits(
  uma: SimulatorUma,
  addIds: number[],
  removeIds: ReadonlySet<number>
): SimulatorUma {
  const next = structuredClone(uma);
  const kept = next.skills.filter((skill) => !removeIds.has(skill.skillId));
  const existing = new Set(kept.map((skill) => skill.skillId));
  const appended = addIds
    .filter((skillId) => !existing.has(skillId))
    .map((skillId) => ({ skillId, level: 1 }));

  next.skills = [...kept, ...appended];
  return next;
}

/** Builds one combined skill variant or one separate variant per added skill, each with a unique name. */
export function planSkillVariants({
  team,
  uma,
  addedSkillIds,
  removedSkillIds,
  splitBySkill,
  customName = '',
  skills,
  usedNames,
  course
}: {
  team: { name: string; umas: SimulatorUma[] };
  uma: SimulatorUma;
  addedSkillIds: number[];
  removedSkillIds: number[];
  splitBySkill: boolean;
  customName?: string;
  skills: Map<number, SkillData>;
  usedNames?: Iterable<string>;
  course?: RaceCourse;
}): PlannedSkillVariant[] {
  if (addedSkillIds.length === 0 && removedSkillIds.length === 0) return [];

  const removed = new Set(removedSkillIds);
  const splitting = splitBySkill && addedSkillIds.length >= 2;
  if (!splitting) {
    const updated = withSkillEdits(uma, addedSkillIds, removed);
    const draft = { umas: team.umas.map((item) => (item.id === uma.id ? updated : item)) };
    const suggested = suggestVariantName(
      diffTeams(team, draft, course),
      skills,
      team.name + ' variant',
      usedNames
    );
    const name = customName.trim().slice(0, MAX_TEAM_NAME).trim() || suggested;
    return [{ key: 'single', name, uma: updated }];
  }

  const taken = new Set(usedNames ?? []);
  return addedSkillIds.map((skillId) => {
    const updated = withSkillEdits(uma, [skillId], removed);
    const draft = { umas: team.umas.map((item) => (item.id === uma.id ? updated : item)) };
    const name = suggestVariantName(
      diffTeams(team, draft, course),
      skills,
      team.name + ' variant',
      taken
    );
    taken.add(name);
    return { key: String(skillId), name, uma: updated };
  });
}
