import {
  decodeFactor,
  decodeFactorEntry,
  type FactorCategory
} from '@/lib/game-data/factors/factors';
import { umaPortrait } from '@/lib/game-assets/art-links';
import { type CharacterData } from '@/lib/game-data/characters';
import type {
  FactorInfoEntry,
  ProfileVeteran,
  SuccessionChara
} from '@/pages/profile/profile-repository';
import {
  aptitudeGrade,
  distanceName,
  runningStyleName,
  scenarioName,
  totalStats
} from '../profile-display';

export type VeteranSortField =
  | 'total'
  | 'rank_score'
  | 'speed'
  | 'stamina'
  | 'power'
  | 'guts'
  | 'wiz'
  | 'blue'
  | 'pink'
  | 'green'
  | 'name'
  | 'creation_time';
export type FactorTone = 'blue' | 'pink' | 'green' | 'white';
export type AncestorScope = 'parent' | 'grandparent' | 'greatgrandparent';
export type FactorScope = AncestorScope | 'family' | 'p1' | 'p2';
/** `ancestry` is what a trainee inherits from: both parents and all four grandparents. */
export type FactorSource = FactorScope | 'ancestry';
export interface VeteranFactorFilter {
  factorId: number;
  minLevel: number;
  maxLevel?: number;
  operator?: 'and' | 'or';
  scope: FactorScope;
  mode?: 'minimum' | 'exact' | 'total';
}

export function veteranBaseStat(value: number | null | undefined, mood: number): number | null {
  if (value == null || !Number.isFinite(value) || value < 0) return null;
  // Mechanics: https://github.com/jalbarrang/torena-sim/blob/main/honse-sim/src/primitives/runner/stats.rs
  const capped = Math.min(value, 1200) + Math.floor(Math.max(0, value - 1200) / 2);
  return capped * (1 + mood * 0.02);
}

export function veteranCreationTime(veteran: ProfileVeteran): number | null {
  const timestamp = Date.parse(veteran.creation_time ?? veteran.create_time ?? '');
  return Number.isFinite(timestamp) ? timestamp : null;
}

export interface ResolvedVeteranFactor {
  id: number;
  encodedId: number;
  name: string;
  level: number;
  type: number;
  category: FactorCategory;
  tone: FactorTone;
}

export interface VeteranFilterState {
  query: string;
  distance: number | number[] | null;
  style: number | number[] | null;
  minTotal: number;
  stats: Record<'speed' | 'stamina' | 'power' | 'guts' | 'wiz', [number, number]>;
  aptitudes: Partial<Record<keyof ProfileVeteran, string>>;
  skills: number[];
  include: Partial<Record<AncestorScope, number[]>>;
  exclude: Partial<Record<AncestorScope, number[]>>;
  factors: VeteranFactorFilter[];
  raceIds: number[];
}

export interface VeteranDisplayRecord {
  veteran: ProfileVeteran;
  name: string;
  image?: string;
  scenario: string;
  distance: string;
  style: string;
  total: number;
  skills: number[];
  factors: ResolvedVeteranFactor[];
}

const gradeOrder = ['S', 'A', 'B', 'C', 'D', 'E', 'F', 'G'];
const directParentPositions = [10, 20];
const positions: Record<Exclude<FactorSource, 'parent'>, number[]> = {
  p1: [10],
  p2: [20],
  family: directParentPositions,
  ancestry: [10, 11, 12, 20, 21, 22],
  grandparent: directParentPositions,
  greatgrandparent: [11, 12, 21, 22]
};

function toneForType(type: number): FactorTone {
  if (type === 0) return 'blue';
  if (type === 1) return 'pink';
  if (type === 5) return 'green';
  return 'white';
}

export function encodedSkills(veteran: ProfileVeteran): number[] {
  return veteran.skill_array?.length
    ? veteran.skill_array.map((skill) => skill.skill_id * 10 + skill.level)
    : (veteran.skills ?? []);
}

export function resolveVeteranFactors(node: {
  factor_info_array?: FactorInfoEntry[] | null;
  factor_id_array?: number[] | null;
  factors?: number[] | null;
}): ResolvedVeteranFactor[] {
  const entries = node.factor_info_array?.length
    ? node.factor_info_array.map((factor) => {
        const decoded = decodeFactorEntry(factor.factor_id, factor.level);
        return { encodedId: decoded.id * 10 + decoded.level, level: decoded.level };
      })
    : (node.factor_id_array ?? node.factors ?? []).map((encodedId) => ({
        encodedId,
        level: decodeFactor(encodedId).level
      }));

  const order: Record<FactorTone, number> = { blue: 0, pink: 1, green: 2, white: 3 };

  return entries
    .map(({ encodedId, level }) => {
      const decoded = decodeFactor(encodedId);
      return { ...decoded, encodedId, level, tone: toneForType(decoded.type) };
    })
    .sort((left, right) => order[left.tone] - order[right.tone]);
}

export function factorStarSum(veteran: ProfileVeteran, tone: Exclude<FactorTone, 'white'>): number {
  const family = veteranFactors(veteran, 'family');
  if (family.length)
    return family
      .filter((factor) => factor.tone === tone)
      .reduce((sum, factor) => sum + factor.level, 0);
  const inherited = veteran.inheritance;
  if (tone === 'blue') return inherited?.blue_stars_sum ?? 0;
  if (tone === 'pink') return inherited?.pink_stars_sum ?? 0;
  return inherited?.green_stars_sum ?? 0;
}

function ancestorNodes(
  veteran: ProfileVeteran,
  scope: FactorSource
): Array<ProfileVeteran | SuccessionChara> {
  if (scope === 'parent') return [veteran];

  const ancestors = (veteran.succession_chara_array ?? []).filter((node) =>
    positions[scope].includes(node.position_id)
  );

  return scope === 'family' ? [veteran, ...ancestors] : ancestors;
}

export function veteranFactors(
  veteran: ProfileVeteran,
  scope: FactorScope
): ResolvedVeteranFactor[] {
  return ancestorNodes(veteran, scope).flatMap(resolveVeteranFactors);
}

export function veteranFactorTotals(
  veteran: ProfileVeteran,
  scope: FactorSource = 'family'
): Array<ResolvedVeteranFactor & { ownStars: number }> {
  const totals = new Map<number, ResolvedVeteranFactor & { ownStars: number }>();

  for (const node of ancestorNodes(veteran, scope)) {
    for (const factor of resolveVeteranFactors(node)) {
      const current = totals.get(factor.id);
      const ownStars = node === veteran ? factor.level : 0;

      if (current) {
        current.level += factor.level;
        current.ownStars += ownStars;
      } else {
        totals.set(factor.id, { ...factor, ownStars });
      }
    }
  }

  return [...totals.values()];
}

export function matchesVeteranFactor(
  filter: VeteranFactorFilter,
  factor: ResolvedVeteranFactor
): boolean {
  if (filter.factorId !== factor.id) return false;
  if (filter.mode === 'exact') return factor.level === filter.minLevel;

  return (
    factor.level >= filter.minLevel && (filter.maxLevel == null || factor.level <= filter.maxLevel)
  );
}

function matchesAncestorIds(
  veteran: ProfileVeteran,
  scope: AncestorScope,
  ids: number[],
  excluded: boolean
): boolean {
  if (!ids.length) return true;
  const values =
    scope === 'parent'
      ? veteran.card_id == null
        ? []
        : [veteran.card_id]
      : (veteran.succession_chara_array ?? [])
          .filter((node) => positions[scope].includes(node.position_id))
          .map((node) => node.card_id);

  const match = values.some((id) => ids.includes(id));
  return excluded ? !match : match;
}

function matchesAptitude(
  veteran: ProfileVeteran,
  field: keyof ProfileVeteran,
  minimum: string | undefined
): boolean {
  if (!minimum) return true;
  const actual = aptitudeGrade(veteran[field] as number | null | undefined);
  return gradeOrder.indexOf(actual) <= gradeOrder.indexOf(minimum);
}

export function filterAndSortVeterans(
  veterans: ProfileVeteran[],
  filters: VeteranFilterState,
  sortField: VeteranSortField,
  sortDirection: 'asc' | 'desc',
  characters: Map<number, CharacterData>
): ProfileVeteran[] {
  const query = filters.query.trim().toLocaleLowerCase();
  // Database semantics: OR joins alternatives; AND starts another required group.
  const groups: VeteranFactorFilter[][] = [];
  for (const filter of filters.factors) {
    if (filter.operator === 'or' && groups.length) groups[groups.length - 1]!.push(filter);
    else groups.push([filter]);
  }

  const key = (filter: VeteranFactorFilter) =>
    [
      filter.factorId,
      filter.scope,
      filter.minLevel,
      filter.maxLevel ?? '',
      filter.mode ?? 'minimum'
    ].join('|');

  const requiredCounts = new Map<string, number>();
  for (const group of groups)
    if (group.length === 1)
      requiredCounts.set(key(group[0]!), (requiredCounts.get(key(group[0]!)) ?? 0) + 1);
  const result = veterans.filter((veteran) => {
    if (
      query &&
      !(characters.get(veteran.card_id ?? -1)?.name ?? `Character ${veteran.card_id ?? ''}`)
        .toLocaleLowerCase()
        .includes(query)
    )
      return false;
    if (
      filters.distance != null &&
      (Array.isArray(filters.distance)
        ? !filters.distance.includes(veteran.distance_type ?? -1)
        : veteran.distance_type !== filters.distance)
    )
      return false;
    if (
      filters.style != null &&
      (Array.isArray(filters.style)
        ? !filters.style.includes(veteran.running_style ?? -1)
        : veteran.running_style !== filters.style)
    )
      return false;
    if (filters.minTotal > 0 && totalStats(veteran) < filters.minTotal) return false;
    for (const field of ['speed', 'stamina', 'power', 'guts', 'wiz'] as const) {
      const [minimum, maximum] = filters.stats[field];
      const value = veteran[field] ?? 0;
      if (value < minimum || value > maximum) return false;
    }

    for (const [field, grade] of Object.entries(filters.aptitudes)) {
      if (!matchesAptitude(veteran, field as keyof ProfileVeteran, grade)) return false;
    }

    if (filters.skills.length) {
      const available = encodedSkills(veteran);
      if (
        !filters.skills.every(
          (skill) =>
            available.includes(skill) ||
            available.some((encoded) => Math.floor(encoded / 10) === skill)
        )
      )
        return false;
    }

    for (const scope of ['parent', 'grandparent', 'greatgrandparent'] as const) {
      if (!matchesAncestorIds(veteran, scope, filters.include[scope] ?? [], false)) return false;
      if (!matchesAncestorIds(veteran, scope, filters.exclude[scope] ?? [], true)) return false;
    }

    if (!groups.length) return true;

    const factorsByScope = new Map<FactorScope, ResolvedVeteranFactor[]>();
    const totalsByScope = new Map<FactorScope, ResolvedVeteranFactor[]>();

    return groups.every((group) =>
      group.some((filter) => {
        const { scope, mode } = filter;
        const byScope = mode === 'total' ? totalsByScope : factorsByScope;
        let factors = byScope.get(scope);
        if (!factors) {
          factors =
            mode === 'total' ? veteranFactorTotals(veteran, scope) : veteranFactors(veteran, scope);
          byScope.set(scope, factors);
        }

        const required =
          mode !== 'total' && group.length === 1 ? (requiredCounts.get(key(filter)) ?? 1) : 1;
        if (required === 1) return factors.some((factor) => matchesVeteranFactor(filter, factor));

        return factors.filter((factor) => matchesVeteranFactor(filter, factor)).length >= required;
      })
    );
  });

  function sortableValue(veteran: ProfileVeteran): string | number | null {
    if (sortField === 'creation_time') return veteranCreationTime(veteran);
    if (sortField === 'total') return totalStats(veteran);
    if (sortField === 'name')
      return characters.get(veteran.card_id ?? -1)?.name ?? `Character ${veteran.card_id ?? ''}`;
    if (sortField === 'blue' || sortField === 'pink' || sortField === 'green')
      return factorStarSum(veteran, sortField);
    return veteran[sortField] ?? 0;
  }

  return result.sort((left, right) => {
    const a = sortableValue(left);
    const b = sortableValue(right);
    if (a == null || b == null) return a == null ? (b == null ? 0 : 1) : -1;
    const comparison = typeof a === 'string' ? a.localeCompare(String(b)) : a - Number(b);
    return sortDirection === 'asc' ? comparison : -comparison;
  });
}

export function veteranDisplay(
  veteran: ProfileVeteran,
  characters: Map<number, CharacterData>
): VeteranDisplayRecord {
  const entry = characters.get(veteran.card_id ?? -1);
  return {
    veteran,
    name: entry?.name ?? `Character ${veteran.card_id ?? 'Unknown'}`,
    image: veteran.card_id ? umaPortrait(veteran.card_id) : undefined,
    scenario: scenarioName(veteran.scenario_id),
    distance: distanceName(veteran.distance_type),
    style: runningStyleName(veteran.running_style),
    total: totalStats(veteran),
    skills: encodedSkills(veteran),
    factors: resolveVeteranFactors(veteran)
  };
}

export function computeVeteranStatBounds(
  veterans: ProfileVeteran[]
): Record<'speed' | 'stamina' | 'power' | 'guts' | 'wiz', [number, number]> {
  return Object.fromEntries(
    (['speed', 'stamina', 'power', 'guts', 'wiz'] as const).map((field) => {
      const values = veterans.map((veteran) => veteran[field] ?? 0).filter((value) => value > 0);
      return [
        field,
        values.length
          ? [Math.floor(Math.min(...values) / 50) * 50, Math.ceil(Math.max(...values) / 50) * 50]
          : [0, 1500]
      ];
    })
  ) as Record<'speed' | 'stamina' | 'power' | 'guts' | 'wiz', [number, number]>;
}

export function activeVeteranFilterCount(
  filters: VeteranFilterState,
  bounds: VeteranFilterState['stats']
): number {
  let count =
    Number(Boolean(filters.query)) +
    Number(filters.distance != null) +
    Number(filters.style != null) +
    Number(filters.minTotal > 0);

  for (const field of ['speed', 'stamina', 'power', 'guts', 'wiz'] as const)
    if (
      filters.stats[field][0] !== bounds[field][0] ||
      filters.stats[field][1] !== bounds[field][1]
    )
      count += 1;
  count +=
    Object.values(filters.aptitudes).filter(Boolean).length +
    filters.skills.length +
    filters.factors.length +
    filters.raceIds.length;
  for (const scope of ['parent', 'grandparent', 'greatgrandparent'] as const)
    count += (filters.include[scope]?.length ?? 0) + (filters.exclude[scope]?.length ?? 0);
  return count;
}
