import { raceAptitudes, type RaceAptitude } from '../../runner-profile';
import type { RaceCourse } from '@/lib/game-data/racing/courses';
import type { MonteCarloSkillInput } from '../../../requests/race-sim-request';
import { traineeStats } from '../../../setup/trainee';
import type { SimulatorUma } from '../../../simulator-uma';

const STATS = [
  { key: 'speed', label: 'Speed' },
  { key: 'stamina', label: 'Stamina' },
  { key: 'power', label: 'Power' },
  { key: 'guts', label: 'Guts' },
  { key: 'wisdom', label: 'Wit' }
] as const;

export type StatKey = (typeof STATS)[number]['key'];

export interface StatChange {
  key: StatKey;
  label: string;
  before: number;
  after: number;
}

export interface AptitudeChange {
  key: RaceAptitude['key'];
  before: RaceAptitude;
  after: RaceAptitude;
}

/** What an alternative build changes, for this race, compared with the runner's current build. */
export interface BuildChanges {
  stats: StatChange[];
  /** The course's surface or distance aptitude, or the style or its aptitude, where they differ. */
  aptitudes: AptitudeChange[];
  /** Skills the alternative adds or learns at another level. */
  added: MonteCarloSkillInput[];
  removed: MonteCarloSkillInput[];
}

export function buildChanges(
  current: SimulatorUma,
  alternative: SimulatorUma,
  course?: RaceCourse
): BuildChanges {
  const statsBefore = traineeStats(current.trainee),
    statsAfter = traineeStats(alternative.trainee);

  const stats = STATS.filter((stat) => statsAfter[stat.key] !== statsBefore[stat.key]).map(
    (stat): StatChange => ({
      ...stat,
      before: statsBefore[stat.key],
      after: statsAfter[stat.key]
    })
  );

  const aptitudesBefore = raceAptitudes(current, course);
  const aptitudes = raceAptitudes(alternative, course).flatMap((after, index): AptitudeChange[] => {
    const before = aptitudesBefore[index];
    const changed = before && (after.grade !== before.grade || after.label !== before.label);

    return changed ? [{ key: after.key, before, after }] : [];
  });

  const added = alternative.skills.filter(
    (skill) =>
      !current.skills.some((old) => old.skillId === skill.skillId && old.level === skill.level)
  );

  const removed = current.skills.filter(
    (skill) => !alternative.skills.some((next) => next.skillId === skill.skillId)
  );

  return { stats, aptitudes, added, removed };
}

export const isSameBuild = (changes: BuildChanges) =>
  changes.stats.length === 0 &&
  changes.aptitudes.length === 0 &&
  changes.added.length === 0 &&
  changes.removed.length === 0;
