import { parseConditions } from '../skills/skill-conditions';
import { DISTANCE_NAMES } from '../racing/courses';
import { runningStyleName } from '@/lib/race/replay/race-display';

/** The two ways a white skill spark is tied to one part of the field. */
export type SparkLockKind = 'style' | 'distance';

export interface SparkLock {
  kind: SparkLockKind;
  /** 1-4, in the game's own order: front/pace/late/end, sprint/mile/medium/long. */
  value: number;
}

export interface SparkLockOption extends SparkLock {
  /** Stable `<kind>-<value>` key, used for grouping and for the UI's pressed state. */
  key: string;
  label: string;
}

const LOCK_KEYS: Record<SparkLockKind, string> = {
  style: 'running_style',
  distance: 'distance_type'
};

/** Every group the Hide Sparks dialog can clear in one press. */
export const sparkLockOptions: SparkLockOption[] = (['style', 'distance'] as const).flatMap(
  (kind) =>
    [1, 2, 3, 4].map((value) => ({
      kind,
      value,
      key: `${kind}-${value}`,
      label:
        kind === 'style' ? runningStyleName(value) : (DISTANCE_NAMES[value] ?? `Distance ${value}`)
    }))
);

/**
 * The style and distance a skill's conditions tie it to. A tie only counts when every alternative
 * names the same value, so a skill that fires under two styles or distances is never locked.
 * Only `condition_1` reaches the skills resource, so a skill's `condition_2` is not checked.
 * `distance_type!=3` and `running_style_count_same` style keys are not ties and are ignored.
 */
export function sparkLocks(conditions: string | undefined): SparkLock[] {
  const alternatives = parseConditions(conditions ?? '').filter((terms) => terms.length > 0);
  if (!alternatives.length) return [];

  const locks: SparkLock[] = [];
  for (const kind of ['style', 'distance'] as const) {
    const values = alternatives.map(
      (terms) => terms.find((term) => term.key === LOCK_KEYS[kind] && term.op === '==')?.value
    );
    const [first] = values;
    if (first !== undefined && values.every((value) => value === first))
      locks.push({ kind, value: first });
  }

  return locks;
}

export interface SparkCandidate {
  id: number;
  /** The conditions of every skill the factor stands for; none for races, scenarios and stat sparks. */
  conditions: ReadonlyArray<string | undefined>;
}

/**
 * The locks shared by every skill with conditions behind a factor. Skills without catalog
 * conditions are ignored, and ranks that disagree leave the factor unlocked.
 */
export function sparkCandidateLocks(conditions: ReadonlyArray<string | undefined>): SparkLock[] {
  const defined = conditions.filter((entry) =>
    parseConditions(entry ?? '').some((terms) => terms.length > 0)
  );
  if (!defined.length) return [];

  const first = sparkLocks(defined[0]);
  if (!first.length) return [];

  return first.filter((lock) =>
    defined
      .slice(1)
      .every((entry) =>
        sparkLocks(entry).some((other) => other.kind === lock.kind && other.value === lock.value)
      )
  );
}

/** The factor ids each option hides. A locked skill belongs to one style and one distance at most. */
export function sparkLockGroups(candidates: Iterable<SparkCandidate>): Map<string, number[]> {
  const groups = new Map<string, number[]>(
    sparkLockOptions.map((option) => [option.key, [] as number[]])
  );

  for (const candidate of candidates)
    for (const lock of sparkCandidateLocks(candidate.conditions))
      groups.get(`${lock.kind}-${lock.value}`)?.push(candidate.id);

  return groups;
}
