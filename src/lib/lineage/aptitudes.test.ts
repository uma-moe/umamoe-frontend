import { describe, expect, it } from 'vitest';
import { emptyPlannerNodes, type PlannerPosition, type PlannerSpark } from './planner';
import { resolveNodeAptitudes, resolveTreeAptitudes } from './aptitudes';

function pink(factorId: number, level: number, name = 'Pink'): PlannerSpark {
  return { factorId, name, type: 1, level };
}

function setNode(
  nodes: ReturnType<typeof emptyPlannerNodes>,
  position: PlannerPosition,
  characterId: number | null,
  sparks: PlannerSpark[] = []
): void {
  nodes[position] = { ...nodes[position], characterId, sparks };
}

describe('lineage aptitudes', () => {
  it('upgrades base grades from direct parents and grandparents', () => {
    const nodes = emptyPlannerNodes();
    // Grass Wonder: Medium B (6), Late A (7)
    setNode(nodes, 'target', 101101);
    setNode(nodes, 'p1', 100101, [pink(330, 2, 'Medium')]);
    setNode(nodes, 'p1-1', 101601, [pink(330, 2, 'Medium')]);
    setNode(nodes, 'p1-2', 100601, [pink(230, 2, 'Late')]);

    const summary = resolveNodeAptitudes(nodes, 'target');
    const medium = summary.entries.find((entry) => entry.field === 'proper_distance_middle');
    const late = summary.entries.find((entry) => entry.field === 'proper_running_style_sashi');

    expect(medium).toMatchObject({
      base: 6,
      grade: 7,
      stars: 4,
      boost: 'upgraded',
      sources: [
        { position: 'p1', relation: 'parent', stars: 2 },
        { position: 'p1-1', relation: 'grandparent', stars: 2 }
      ]
    });

    expect(late).toMatchObject({
      base: 7,
      grade: 7,
      stars: 2,
      boost: 'boosted',
      sources: [{ position: 'p1-2', relation: 'grandparent', stars: 2 }]
    });
  });

  it('ignores grandparents when the intermediate parent slot is empty', () => {
    const nodes = emptyPlannerNodes();
    // Mejiro Dober: Long F (2), End G (1)
    setNode(nodes, 'p2', 105901);
    // p2-1 and p2-2 are intentionally left empty
    setNode(nodes, 'p2-1-1', 106001, [pink(340, 2, 'Long')]);
    setNode(nodes, 'p2-1-2', 106201, [pink(340, 2, 'Long')]);
    setNode(nodes, 'p2-2-1', 100602, [pink(240, 3, 'End')]);
    setNode(nodes, 'p2-2-2', 100702, [pink(240, 2, 'End')]);

    const summary = resolveNodeAptitudes(nodes, 'p2');
    const long = summary.entries.find((entry) => entry.field === 'proper_distance_long');
    const end = summary.entries.find((entry) => entry.field === 'proper_running_style_oikomi');

    expect(long).toMatchObject({ base: 2, grade: 2, stars: 0, boost: 'none', sources: [] });
    expect(end).toMatchObject({ base: 1, grade: 1, stars: 0, boost: 'none', sources: [] });
  });

  it('passes all 3 great-grandparent pinks to layer 2, but only the own pink to layer 1', () => {
    const nodes = emptyPlannerNodes();
    // Special Week (layer 1): Turf A (7), Dirt G (1), Short F (2), End C (5)
    setNode(nodes, 'p1', 100101);
    // Narita Brian (layer 2): Dirt G (1), Short F (2), End D (4)
    setNode(nodes, 'p1-1', 101601);
    // Great-GP 1 (layer 3): [own = Dirt 3★, parent1 = Short 3★, parent2 = End 3★]
    setNode(nodes, 'p1-1-1', 105001, [
      pink(120, 3, 'Dirt'),
      pink(310, 3, 'Short'),
      pink(240, 3, 'End')
    ]);

    const all = resolveTreeAptitudes(nodes);

    // Layer 2 (p1-1) receives all three pinks from its direct parent slot
    expect(all['p1-1'].starsByField.proper_ground_dirt).toBe(3);
    expect(all['p1-1'].starsByField.proper_distance_short).toBe(3);
    expect(all['p1-1'].starsByField.proper_running_style_oikomi).toBe(3);

    // Layer 1 (p1) only receives index 0 (own pink = Dirt 3★), not the great-GP's parents
    expect(all.p1.starsByField.proper_ground_dirt).toBe(3);
    expect(all.p1.starsByField.proper_distance_short).toBe(0);
    expect(all.p1.starsByField.proper_running_style_oikomi).toBe(0);
  });

  it('still passes layer 3 pinks to layer 2 when the layer 3 slot has no character selected', () => {
    const nodes = emptyPlannerNodes();
    setNode(nodes, 'p1-1', 101601);
    setNode(nodes, 'p1-1-1', null, [pink(120, 3, 'Dirt'), pink(120, 1, 'Dirt')]);

    const summary = resolveNodeAptitudes(nodes, 'p1-1');
    const dirt = summary.entries.find((entry) => entry.field === 'proper_ground_dirt');

    expect(dirt).toMatchObject({ base: 1, grade: 3, stars: 4, boost: 'upgraded' });
  });
});
