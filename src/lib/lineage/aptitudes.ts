import {
  APTITUDE_PINK_FACTOR,
  CARD_APTITUDE_FIELDS,
  cardAptitudes,
  emptyAptitudeStars,
  inheritedAptitudeGrade,
  type CardAptitudeField
} from '@/lib/game-data/card-aptitudes';
import {
  TREE_POSITIONS,
  type PlannerNode,
  type PlannerPosition,
  type PlannerSpark
} from './planner';

export type AptitudeBoostState = 'none' | 'upgraded' | 'boosted';

export interface AptitudePinkSource {
  position: PlannerPosition;
  relation: 'parent' | 'grandparent';
  stars: number;
}

export interface LineageAptitudeEntry {
  field: CardAptitudeField;
  base: number;
  grade: number;
  stars: number;
  boost: AptitudeBoostState;
  sources: AptitudePinkSource[];
}

export interface NodeAptitudeSummary {
  position: PlannerPosition;
  starsByField: Record<CardAptitudeField, number>;
  sourcesByField: Record<CardAptitudeField, AptitudePinkSource[]>;
  entries: LineageAptitudeEntry[];
}

const PINK_FACTOR_TO_FIELD = new Map<number, CardAptitudeField>(
  CARD_APTITUDE_FIELDS.map((field) => [APTITUDE_PINK_FACTOR[field], field])
);

const DIRECT_PARENTS_BY_POSITION: ReadonlyMap<PlannerPosition, readonly PlannerPosition[]> =
  (() => {
    const map = new Map<PlannerPosition, PlannerPosition[]>();
    for (const { position } of TREE_POSITIONS) map.set(position, []);
    for (const entry of TREE_POSITIONS) {
      if ('parentPosition' in entry) {
        map.get(entry.parentPosition)?.push(entry.position);
      }
    }

    return map;
  })();

function emptySourcesByField(): Record<CardAptitudeField, AptitudePinkSource[]> {
  return {
    proper_ground_turf: [],
    proper_ground_dirt: [],
    proper_distance_short: [],
    proper_distance_mile: [],
    proper_distance_middle: [],
    proper_distance_long: [],
    proper_running_style_nige: [],
    proper_running_style_senko: [],
    proper_running_style_sashi: [],
    proper_running_style_oikomi: []
  };
}

/**
 * Pink sparks on a node that can pass to its direct child.
 * On layer 3 (great-grandparents), all up to 3 pinks (own + its 2 parents) pass to layer 2.
 */
function directPinkSparks(node: PlannerNode | undefined): PlannerSpark[] {
  if (!node) return [];
  return node.sparks.filter((spark) => spark.type === 1 && spark.factorId > 0 && spark.level > 0);
}

/**
 * Pink sparks on a node that belong to the node itself and can reach a grandchild (2 hops).
 * Layer 3 packs [own, parent1, parent2]; only index 0 is the great-grandparent's own spark.
 */
function ownPinkSparks(node: PlannerNode | undefined): PlannerSpark[] {
  const pinks = directPinkSparks(node);
  if (!node || node.layer !== 3) return pinks;
  return pinks.slice(0, 1);
}

function addSparksToSummary(
  sparks: readonly PlannerSpark[],
  sourcePosition: PlannerPosition,
  relation: 'parent' | 'grandparent',
  starsByField: Record<CardAptitudeField, number>,
  sourcesByField: Record<CardAptitudeField, AptitudePinkSource[]>
): void {
  const contribution = emptyAptitudeStars();
  for (const spark of sparks) {
    const field = PINK_FACTOR_TO_FIELD.get(spark.factorId);
    if (field) contribution[field] += spark.level;
  }

  for (const field of CARD_APTITUDE_FIELDS) {
    const stars = contribution[field];
    if (stars <= 0) continue;
    starsByField[field] += stars;
    sourcesByField[field].push({ position: sourcePosition, relation, stars });
  }
}

/** Computes effective aptitudes and pink-spark sources for one planner position. */
export function resolveNodeAptitudes(
  nodes: Readonly<Record<PlannerPosition, PlannerNode>>,
  position: PlannerPosition
): NodeAptitudeSummary {
  const starsByField = emptyAptitudeStars();
  const sourcesByField = emptySourcesByField();

  const directParents = DIRECT_PARENTS_BY_POSITION.get(position) ?? [];
  for (const parentPosition of directParents) {
    const parentNode = nodes[parentPosition];
    addSparksToSummary(
      directPinkSparks(parentNode),
      parentPosition,
      'parent',
      starsByField,
      sourcesByField
    );

    // Grandparents only inherit through a populated intermediate parent slot.
    if (parentNode?.characterId == null) continue;

    const grandparents = DIRECT_PARENTS_BY_POSITION.get(parentPosition) ?? [];
    for (const grandparentPosition of grandparents) {
      addSparksToSummary(
        ownPinkSparks(nodes[grandparentPosition]),
        grandparentPosition,
        'grandparent',
        starsByField,
        sourcesByField
      );
    }
  }

  const node = nodes[position];
  const baseAptitudes = node?.characterId ? cardAptitudes(node.characterId) : undefined;
  const entries: LineageAptitudeEntry[] = baseAptitudes
    ? CARD_APTITUDE_FIELDS.map((field) => {
        const base = baseAptitudes[field];
        const stars = starsByField[field];
        const grade = inheritedAptitudeGrade(base, stars);
        const boost: AptitudeBoostState =
          grade > base ? 'upgraded' : stars > 0 ? 'boosted' : 'none';

        return {
          field,
          base,
          grade,
          stars,
          boost,
          sources: sourcesByField[field]
        };
      })
    : [];

  return { position, starsByField, sourcesByField, entries };
}

/** Computes effective aptitudes for every position in the lineage tree. */
export function resolveTreeAptitudes(
  nodes: Readonly<Record<PlannerPosition, PlannerNode>>
): Record<PlannerPosition, NodeAptitudeSummary> {
  return Object.fromEntries(
    TREE_POSITIONS.map(({ position }) => [position, resolveNodeAptitudes(nodes, position)])
  ) as Record<PlannerPosition, NodeAptitudeSummary>;
}
