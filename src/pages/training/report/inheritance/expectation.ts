import { readTraineeLevel } from '@/lib/game-data/cards/trainee-upgrades';
import { get } from 'svelte/store';
import { decodeFactor, factorLoadingState, loadFactors } from '@/lib/game-data/factors/factors';
import { sparkProbability } from '@/lib/inheritance/sparks/spark-probability';
import {
  TREE_POSITIONS,
  calculatePlannerAffinity,
  canPlacePlannerCharacter,
  emptyPlannerNodes,
  plannerNodeAffinity,
  type PlannerPosition
} from '@/lib/lineage/planner';
import { VeteranAffinityEngine } from '@/lib/veterans/affinity/affinity-engine';
import { veteranAffinityRepository } from '@/lib/veterans/affinity/affinity-repository';

export interface InheritanceSource {
  potentialLevel?: number;
  positionId: number;
  cardId: number;
  encodedId: number;
  factorId: number;
  name: string;
  type: number;
  level: number;
  affinity: number;
  probability: number;
}

export interface InheritanceExpectation {
  basis: 'base';
  affinity: number;
  expectedPerRoll: number;
  expectedPerRun: number;
  sources: InheritanceSource[];
}

interface Ancestor {
  potentialLevel?: number;
  positionId: number;
  position: PlannerPosition;
  cardId: number;
  factors: number[];
}

const positions = new Map<number, PlannerPosition>([
  [10, 'p1'],
  [11, 'p1-1'],
  [12, 'p1-2'],
  [20, 'p2'],
  [21, 'p2-1'],
  [22, 'p2-2']
]);

export function lineageLabel(positionId: number | null) {
  if (positionId === null) return null;

  const position = positions.get(positionId);
  return TREE_POSITIONS.find((slot) => slot.position === position)?.label ?? null;
}

function positiveId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function readAncestor(row: unknown): Ancestor | null {
  if (!row || typeof row !== 'object') return null;
  if (!('position_id' in row && 'card_id' in row && 'factor_id_array' in row)) return null;

  const { position_id: positionId, card_id: cardId, factor_id_array: factors } = row;
  if (!positiveId(positionId) || !positiveId(cardId)) return null;

  const position = positions.get(positionId);
  if (!position || !Array.isArray(factors) || !factors.length || !factors.every(positiveId))
    return null;

  const potentialLevel = 'talent_level' in row ? readTraineeLevel(row.talent_level) : undefined;
  return { positionId, position, cardId, factors, potentialLevel };
}

function readLineage(parents: readonly unknown[], traineeCardId: number) {
  if (parents.length !== positions.size) return null;

  const nodes = emptyPlannerNodes();
  nodes.target.characterId = traineeCardId;
  const ancestors: Ancestor[] = [];

  for (const row of parents) {
    const ancestor = readAncestor(row);
    if (!ancestor) return null;

    const { position, cardId } = ancestor;
    if (nodes[position].characterId != null || !canPlacePlannerCharacter(nodes, position, cardId))
      return null;

    nodes[position].characterId = cardId;
    ancestors.push(ancestor);
  }

  return { nodes, ancestors };
}

export async function loadInheritanceExpectation(
  parents: readonly unknown[],
  traineeCardId: number | null | undefined
): Promise<InheritanceExpectation | null> {
  if (!positiveId(traineeCardId) || !Array.isArray(parents)) return null;

  const lineage = readLineage(parents, traineeCardId);
  if (!lineage) return null;

  const [data] = await Promise.all([veteranAffinityRepository.load(), loadFactors()]);
  const { error } = get(factorLoadingState);
  if (error) throw new Error(error);

  const engine = new VeteranAffinityEngine(data);
  const knownCard = (cardId: number) => engine.characterIds.includes(Math.floor(cardId / 100));
  if (!knownCard(traineeCardId) || lineage.ancestors.some(({ cardId }) => !knownCard(cardId)))
    return null;

  // Compact runs omit shared G1 wins. Only the base relationships can be measured.
  const tree = calculatePlannerAffinity(engine, lineage.nodes);
  if (!tree || !Number.isFinite(tree.relationTotal)) return null;

  const sources: InheritanceSource[] = [];
  let expectedPerRoll = 0;

  for (const { position, positionId, cardId, potentialLevel, factors } of lineage.ancestors) {
    const affinity = plannerNodeAffinity(tree, position);
    const seen = new Set<number>();

    for (const encodedId of factors) {
      const { id: factorId, type, level, name } = decodeFactor(encodedId);
      if (type < 0 || type > 5 || level < 1 || level > 3 || seen.has(factorId)) return null;

      seen.add(factorId);
      const probability = sparkProbability(type, level, affinity);
      sources.push({
        positionId,
        cardId,
        potentialLevel,
        encodedId,
        factorId,
        name,
        type,
        level,
        affinity,
        probability
      });
      expectedPerRoll += probability;
    }
  }

  return {
    basis: 'base',
    affinity: tree.relationTotal,
    expectedPerRoll,
    expectedPerRun: expectedPerRoll * 2,
    sources
  };
}
