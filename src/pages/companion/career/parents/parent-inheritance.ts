import { umaPortrait } from '@/lib/game-assets/art-links';
import type { GameDataEntry } from '@/lib/game-data/display-records';
import {
  inheritanceFactors,
  inheritanceFactorMetrics,
  type FactorOwner,
  type inheritanceAffinity
} from '@/lib/inheritance/sparks/inheritance-factors';
import { plannerAffinityBreakdown, plannerNodeAffinity } from '@/lib/lineage/planner';
import {
  factorTone,
  type LineageCandidate,
  type LineageGoal,
  type LineageTargetBreakdown
} from '../setup/setup-parent-lineage';

type Side = 'p1' | 'p2';

const sparkOrder = { white: 0, green: 1, blue: 2, pink: 3 };

export function meetsSparkTarget(target: LineageTargetBreakdown, goal: LineageGoal) {
  const needsParent = target.tone === 'green' || (goal === 'loop' && target.tone !== 'white');
  return needsParent ? target.directStars > 0 : target.stars > 0;
}

function nodePosition(side: Side, owner: FactorOwner) {
  if (owner === 'main') return side;
  return owner === 'left' ? (`${side}-1` as const) : (`${side}-2` as const);
}

// The ranking already calculated both branches, including the grandparents' shared wins.
export function branchAffinity(
  candidate: LineageCandidate,
  side: Side
): ReturnType<typeof inheritanceAffinity> {
  const tree = candidate.affinityBreakdown;
  const branch = side === 'p1' ? candidate.parentOne : candidate.parentTwo;
  const partner = side === 'p1' ? 'p2' : 'p1';

  return {
    total: tree?.total ?? null,
    base: tree?.relationTotal ?? null,
    race: tree?.race.total ?? 0,
    crossRace: tree?.race.parentPair ?? 0,
    source: (source) =>
      plannerNodeAffinity(tree, nodePosition(source.side === 'p1' ? side : partner, source.owner)),
    detail: (owner) => {
      if (owner === 'left' && !branch?.gp1?.cardId) return null;
      if (owner === 'right' && !branch?.gp2?.cardId) return null;

      const breakdown = plannerAffinityBreakdown(tree, nodePosition(side, owner));
      if (!breakdown || !tree) return null;

      const cross = owner === 'main' ? tree.shared : 0;
      return { ...breakdown, base: breakdown.base - cross, cross };
    }
  };
}

export function parentPortrait(
  id: number,
  name: (id: number) => string
): GameDataEntry | undefined {
  if (!id) return undefined;
  const title = name(id);

  return {
    id: String(id),
    kind: 'characters',
    title,
    detail: '',
    tags: [],
    image: umaPortrait(id),
    searchText: title.toLowerCase()
  };
}

export function lineageSparkRows(candidate: LineageCandidate) {
  const { parentOne, parentTwo, goal, targetBreakdown } = candidate;
  const targets = new Map(targetBreakdown.map((target) => [target.factorId, target]));
  const affinity = branchAffinity(candidate, 'p1');
  const factors = inheritanceFactors(parentOne.record, false, undefined, parentTwo?.record);

  const rows = factors.map((factor) => {
    const target = targets.get(factor.id);
    const tone = target?.tone ?? factorTone(factor.id);
    const matched = target !== undefined && meetsSparkTarget(target, goal);
    const showOrigin = tone === 'green' || (target !== undefined && !matched);
    const showChance = goal === 'run' && tone !== 'blue';
    const chance = showChance
      ? (target?.chancePct ?? inheritanceFactorMetrics(factor, affinity.source, true).chance)
      : undefined;

    return {
      id: factor.id,
      name: target?.name ?? factor.name,
      tone,
      matched,
      stars: factor.level,
      sources: factor.sources,
      chance,
      grandparentsOnly: showOrigin && !factor.sources.some((source) => source.owner === 'main')
    };
  });

  return rows.sort((a, b) => {
    if (a.matched !== b.matched) return a.matched ? -1 : 1;
    if (a.tone !== b.tone) return sparkOrder[a.tone] - sparkOrder[b.tone];
    if (goal === 'loop') return b.sources.length - a.sources.length || b.stars - a.stars;
    return (b.chance ?? 0) - (a.chance ?? 0) || b.stars - a.stars;
  });
}
