import type { AptitudeGradeValue } from '@/components/game/AptitudeGrade.svelte';
import type {
  ExplorerScope,
  ScopeData,
  SkillPoint,
  StyleKey
} from '@/pages/tools/skill-explorer/skill-explorer-data';
import type { RawAptitudeValues } from './career-planner';

export interface CareerExplorerSelection {
  scope: ExplorerScope;
  styleKey: StyleKey;
}

const APTITUDE_RANK: Record<AptitudeGradeValue, number> = {
  S: 8,
  A: 7,
  B: 6,
  C: 5,
  D: 4,
  E: 3,
  F: 2,
  G: 1
};

const DISTANCE_KEYS = ['1', '2', '3', '4'] as const;
const STYLE_KEYS = ['1', '2', '3', '4'] as const;

function gradeRank(grade: AptitudeGradeValue | undefined): number {
  return grade ? (APTITUDE_RANK[grade] ?? 0) : 0;
}

function pickBestIndex(grades: readonly AptitudeGradeValue[]): number {
  let bestIdx = -1;
  let bestRank = 0;
  for (let i = 0; i < grades.length; i += 1) {
    const rank = gradeRank(grades[i]);
    if (rank > bestRank) {
      bestRank = rank;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function resolveCareerExplorerSelection(
  aptitudes: RawAptitudeValues | null
): CareerExplorerSelection {
  if (!aptitudes) {
    return {
      scope: { kind: 'group', surface: 'all', distance: 'all' },
      styleKey: 'all'
    };
  }

  const turfRank = gradeRank(aptitudes.ground[0]);
  const dirtRank = gradeRank(aptitudes.ground[1]);
  const surface: 'all' | '1' | '2' =
    turfRank === 0 && dirtRank === 0 ? 'all' : turfRank >= dirtRank ? '1' : '2';

  const bestDistanceIdx = pickBestIndex(aptitudes.distance);
  const distance: 'all' | '1' | '2' | '3' | '4' =
    bestDistanceIdx >= 0 ? (DISTANCE_KEYS[bestDistanceIdx] ?? 'all') : 'all';

  const bestStyleIdx = pickBestIndex(aptitudes.style);
  const styleKey: StyleKey = bestStyleIdx >= 0 ? (STYLE_KEYS[bestStyleIdx] ?? 'all') : 'all';

  return {
    scope: { kind: 'group', surface, distance },
    styleKey
  };
}

export function extractExplorerSkillPoints(
  scopeData: ScopeData,
  styleKey: StyleKey
): Map<number, SkillPoint> {
  const points =
    scopeData.styles[styleKey].length > 0 ? scopeData.styles[styleKey] : scopeData.styles.all;
  return new Map(points.map((point) => [point.skillId, point]));
}

export async function loadCareerExplorerPoints(
  aptitudes: RawAptitudeValues | null
): Promise<Map<number, SkillPoint> | null> {
  if (typeof fetch === 'undefined') return null;
  const { scope, styleKey } = resolveCareerExplorerSelection(aptitudes);
  try {
    const { loadScope } = await import('@/pages/tools/skill-explorer/skill-explorer-data');
    const scopeData = await loadScope(scope);
    return extractExplorerSkillPoints(scopeData, styleKey);
  } catch {
    return null;
  }
}
