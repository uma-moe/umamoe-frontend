import { loadG1SaddleGroups } from '@/lib/game-data/racing/races';
import {
  calculatePlannerAffinity,
  emptyPlannerNodes,
  type PlannerAffinity,
  type PlannerPosition
} from '@/lib/lineage/planner';
import { VeteranAffinityEngine } from '@/lib/veterans/affinity/affinity-engine';
import { veteranAffinityRepository } from '@/lib/veterans/affinity/affinity-repository';
import type { ProfileVeteran } from '@/pages/profile/profile-repository';

const ancestorPositions: [number, PlannerPosition][] = [
  [10, 'p1'],
  [11, 'p1-1'],
  [12, 'p1-2'],
  [20, 'p2'],
  [21, 'p2-1'],
  [22, 'p2-2']
];

/**
 * The affinity she had in her own training, as the Lineage Planner scores it. Undefined for
 * archives from before the grandparents were stored, since a total without them would be too low.
 */
export function trainingAffinity(
  uma: ProfileVeteran,
  engine: VeteranAffinityEngine,
  groups: ReadonlyMap<number, number>
): PlannerAffinity | undefined {
  const ancestors = uma.succession_chara_array ?? [];
  if (!ancestors.some((ancestor) => ancestor.position_id % 10 !== 0)) return undefined;

  const nodes = emptyPlannerNodes();
  nodes.target.characterId = uma.card_id ?? null;
  for (const [positionId, position] of ancestorPositions) {
    const ancestor = ancestors.find((candidate) => candidate.position_id === positionId);
    if (!ancestor) continue;
    nodes[position].characterId = ancestor.card_id;
    nodes[position].winSaddleIds = ancestor.win_saddle_id_array ?? [];
  }

  return calculatePlannerAffinity(engine, nodes, groups) ?? undefined;
}

/** The dialog also works without affinity, so data that fails to load only hides it. */
export async function loadTrainingAffinity(
  uma: ProfileVeteran
): Promise<PlannerAffinity | undefined> {
  try {
    const [data, groups] = await Promise.all([
      veteranAffinityRepository.load(),
      loadG1SaddleGroups()
    ]);
    return trainingAffinity(uma, new VeteranAffinityEngine(data), groups);
  } catch {
    return undefined;
  }
}
