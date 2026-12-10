import {
  cloneLineup,
  findCharaConflict,
  slotEffectiveCandidate,
  slotEffectiveRunningStyle,
  type TtLineupState,
  type TtSlot,
  type TtSlotIndex
} from './tt-lineup-inference';
import type { TtCandidateCategoryMetrics, TtMetricsMatrix } from './tt-optimizer-client';
import {
  TT_CATEGORIES,
  type RunningStyleCode,
  type TtCategory,
  type TtVeteranCandidate
} from './tt-veterans';

export const FREE_UPGRADE_HIGHLIGHT_THRESHOLD = 50;
const STYLE_COLLISION_PENALTY = 2500;
const ALL_STYLE_CODES: readonly RunningStyleCode[] = [1, 2, 3, 4, 5];

export interface TtLineupSummary {
  totalScore: number;
  categoryScores: Record<TtCategory, number>;
  filledCount: number;
  evaluatedCount: number;
}

export interface TtPinnedSlot {
  category: TtCategory;
  slotIndex: TtSlotIndex;
  candidate: TtVeteranCandidate;
}

export interface TtOptimalLineupResult {
  lineup: TtLineupState;
  summary: TtLineupSummary;
  changedSlots: Array<{
    category: TtCategory;
    slotIndex: TtSlotIndex;
    before: TtVeteranCandidate | null;
    after: TtVeteranCandidate | null;
    deltaScore: number;
  }>;
  netDelta: number;
}

export interface TtFreeSwapSuggestion {
  candidate: TtVeteranCandidate;
  metrics: TtCandidateCategoryMetrics;
  deltaScore: number;
  winRateDelta: number;
  fullSpurtDelta: number;
  staminaCollapseDelta: number;
}

export interface TtCrossSlotSwapSuggestion {
  candidate: TtVeteranCandidate;
  metrics: TtCandidateCategoryMetrics;
  fromCategory: TtCategory;
  fromSlotIndex: TtSlotIndex;
  fromSlotCandidate: TtVeteranCandidate;
  blockedByLock: boolean;
  replacementCandidate: TtVeteranCandidate | null;
  slotDelta: number;
  netDelta: number;
  resultingLineup: TtLineupState | null;
}

export interface TtSlotSwapAdvice {
  category: TtCategory;
  slotIndex: TtSlotIndex;
  locked: boolean;
  currentCandidate: TtVeteranCandidate | null;
  currentMetrics: TtCandidateCategoryMetrics | null;
  freeUpgrades: TtFreeSwapSuggestion[];
  crossSlotSwaps: TtCrossSlotSwapSuggestion[];
  bestFreeDelta: number | null;
  hasUpgradeHighlight: boolean;
}

interface FlowEdge {
  to: number;
  rev: number;
  cap: number;
  cost: number;
}

function addFlowEdge(
  graph: FlowEdge[][],
  from: number,
  to: number,
  cap: number,
  cost: number
): number {
  const forwardIndex = graph[from]!.length;
  const backwardIndex = graph[to]!.length;
  graph[from]!.push({ to, rev: backwardIndex, cap, cost });
  graph[to]!.push({ to: from, rev: forwardIndex, cap: 0, cost: -cost });
  return forwardIndex;
}

function runMinCostFlow(graph: FlowEdge[][], source: number, sink: number): void {
  const nodeCount = graph.length;
  const dist = new Float64Array(nodeCount);
  const parentNode = new Int32Array(nodeCount);
  const parentEdge = new Int32Array(nodeCount);
  const inQueue = new Uint8Array(nodeCount);

  while (true) {
    dist.fill(Infinity);
    parentNode.fill(-1);
    parentEdge.fill(-1);
    inQueue.fill(0);

    const queue: number[] = [source];
    dist[source] = 0;
    inQueue[source] = 1;

    for (let head = 0; head < queue.length; head += 1) {
      const u = queue[head]!;
      inQueue[u] = 0;
      const edges = graph[u]!;
      for (let idx = 0; idx < edges.length; idx += 1) {
        const edge = edges[idx]!;
        if (edge.cap <= 0) continue;
        const nextDist = dist[u]! + edge.cost;
        if (nextDist < dist[edge.to]! - 1e-9) {
          dist[edge.to] = nextDist;
          parentNode[edge.to] = u;
          parentEdge[edge.to] = idx;
          if (!inQueue[edge.to]) {
            queue.push(edge.to);
            inQueue[edge.to] = 1;
          }
        }
      }
    }

    if (!Number.isFinite(dist[sink])) break;

    let v = sink;
    while (v !== source) {
      const u = parentNode[v]!;
      const edgeIdx = parentEdge[v]!;
      const edge = graph[u]![edgeIdx]!;
      edge.cap -= 1;
      graph[v]![edge.rev]!.cap += 1;
      v = u;
    }
  }
}

export function getCandidateMetrics(
  metrics: TtMetricsMatrix,
  candidate: TtVeteranCandidate | null | undefined,
  category: TtCategory
): TtCandidateCategoryMetrics | null {
  if (!candidate) return null;
  return metrics[category].get(candidate.buildSignature) ?? null;
}

export function computeLineupSummary(
  lineup: TtLineupState,
  metrics: TtMetricsMatrix
): TtLineupSummary {
  const categoryScores: Record<TtCategory, number> = {
    sprint: 0,
    mile: 0,
    medium: 0,
    long: 0,
    dirt: 0
  };
  let totalScore = 0;
  let filledCount = 0;
  let evaluatedCount = 0;

  for (const category of TT_CATEGORIES) {
    let catTotal = 0;
    for (let slotIndex = 0; slotIndex < 3; slotIndex += 1) {
      const effective = slotEffectiveCandidate(lineup.slots[category][slotIndex]!);
      if (!effective) continue;
      filledCount += 1;
      const m = getCandidateMetrics(metrics, effective, category);
      if (m) {
        evaluatedCount += 1;
        catTotal += m.mean_score;
      }
    }
    categoryScores[category] = catTotal;
    totalScore += catTotal;
  }

  return {
    totalScore,
    categoryScores,
    filledCount,
    evaluatedCount
  };
}

export function solveOptimalLineup(options: {
  eligibleByCategory: Record<TtCategory, readonly TtVeteranCandidate[]>;
  metrics: TtMetricsMatrix;
  baseLineup: TtLineupState;
  pinnedSlot?: TtPinnedSlot;
  preferUniqueStyles?: boolean;
}): TtOptimalLineupResult {
  const {
    eligibleByCategory,
    metrics,
    baseLineup,
    pinnedSlot,
    preferUniqueStyles = false
  } = options;
  const currentSummary = computeLineupSummary(baseLineup, metrics);

  const solved = cloneLineup(baseLineup);
  const fixedSlotsByCategory: Record<TtCategory, Map<TtSlotIndex, TtSlot>> = {
    sprint: new Map(),
    mile: new Map(),
    medium: new Map(),
    long: new Map(),
    dirt: new Map()
  };
  const fixedStylesByCategory: Record<TtCategory, Set<RunningStyleCode>> = {
    sprint: new Set(),
    mile: new Set(),
    medium: new Set(),
    long: new Set(),
    dirt: new Set()
  };
  const reservedCharaIds = new Set<number>();

  if (pinnedSlot) {
    const pinnedEffective = pinnedSlot.candidate;
    const pinnedSlotObj: TtSlot = {
      category: pinnedSlot.category,
      slotIndex: pinnedSlot.slotIndex,
      candidate: pinnedEffective,
      runningStyleOverride:
        pinnedEffective.runningStyle !==
        (baseLineup.slots[pinnedSlot.category][pinnedSlot.slotIndex]!.candidate?.runningStyle ??
          pinnedEffective.runningStyle)
          ? pinnedEffective.runningStyle
          : null,
      locked: baseLineup.slots[pinnedSlot.category][pinnedSlot.slotIndex]!.locked,
      inferredSource: baseLineup.slots[pinnedSlot.category][pinnedSlot.slotIndex]!.inferredSource
    };
    fixedSlotsByCategory[pinnedSlot.category].set(pinnedSlot.slotIndex, pinnedSlotObj);
    fixedStylesByCategory[pinnedSlot.category].add(slotEffectiveRunningStyle(pinnedSlotObj));
    if (pinnedEffective.charaId > 0) {
      reservedCharaIds.add(pinnedEffective.charaId);
    }
  }

  for (const category of TT_CATEGORIES) {
    for (let slotIndex = 0; slotIndex < 3; slotIndex += 1) {
      const idx = slotIndex as TtSlotIndex;
      if (pinnedSlot && pinnedSlot.category === category && pinnedSlot.slotIndex === idx) {
        continue;
      }
      const slot = baseLineup.slots[category][idx]!;
      if (!slot.locked) continue;
      fixedSlotsByCategory[category].set(idx, { ...slot });
      if (slot.candidate) {
        fixedStylesByCategory[category].add(slotEffectiveRunningStyle(slot));
        if (slot.candidate.charaId > 0) {
          reservedCharaIds.add(slot.candidate.charaId);
        }
      }
    }
  }

  const remainingCapacity: Record<TtCategory, number> = {
    sprint: 3 - fixedSlotsByCategory.sprint.size,
    mile: 3 - fixedSlotsByCategory.mile.size,
    medium: 3 - fixedSlotsByCategory.medium.size,
    long: 3 - fixedSlotsByCategory.long.size,
    dirt: 3 - fixedSlotsByCategory.dirt.size
  };

  const assignedByCategory: Record<
    TtCategory,
    Array<{ candidate: TtVeteranCandidate; score: number }>
  > = {
    sprint: [],
    mile: [],
    medium: [],
    long: [],
    dirt: []
  };

  if (!preferUniqueStyles) {
    const bestByCharaCategory = new Map<
      number,
      Partial<Record<TtCategory, { candidate: TtVeteranCandidate; score: number }>>
    >();

    for (const category of TT_CATEGORIES) {
      if (remainingCapacity[category] <= 0) continue;
      for (const candidate of eligibleByCategory[category]) {
        const charaKey =
          candidate.charaId > 0 ? candidate.charaId : -Math.abs(candidate.cardId || 1);
        if (candidate.charaId > 0 && reservedCharaIds.has(candidate.charaId)) continue;
        const m = getCandidateMetrics(metrics, candidate, category);
        if (!m) continue;
        let charaMap = bestByCharaCategory.get(charaKey);
        if (!charaMap) {
          charaMap = {};
          bestByCharaCategory.set(charaKey, charaMap);
        }
        const prev = charaMap[category];
        if (!prev || m.mean_score > prev.score) {
          charaMap[category] = { candidate, score: m.mean_score };
        }
      }
    }

    const charaKeys = [...bestByCharaCategory.keys()];
    const numCharas = charaKeys.length;
    const source = 0;
    const firstCharaNode = 1;
    const firstCatNode = firstCharaNode + numCharas;
    const sink = firstCatNode + TT_CATEGORIES.length;
    const nodeCount = sink + 1;

    const graph: FlowEdge[][] = Array.from({ length: nodeCount }, () => []);
    const trackedEdges: Array<{
      charaIndex: number;
      catIndex: number;
      fromNode: number;
      edgeIndex: number;
    }> = [];

    for (let i = 0; i < numCharas; i += 1) {
      const charaNode = firstCharaNode + i;
      addFlowEdge(graph, source, charaNode, 1, 0);
      const charaMap = bestByCharaCategory.get(charaKeys[i]!)!;
      for (let c = 0; c < TT_CATEGORIES.length; c += 1) {
        const category = TT_CATEGORIES[c]!;
        const best = charaMap[category];
        if (!best || remainingCapacity[category] <= 0) continue;
        const edgeIndex = addFlowEdge(graph, charaNode, firstCatNode + c, 1, -(best.score + 1));
        trackedEdges.push({ charaIndex: i, catIndex: c, fromNode: charaNode, edgeIndex });
      }
    }

    for (let c = 0; c < TT_CATEGORIES.length; c += 1) {
      const cap = remainingCapacity[TT_CATEGORIES[c]!];
      if (cap > 0) {
        addFlowEdge(graph, firstCatNode + c, sink, cap, 0);
      }
    }

    runMinCostFlow(graph, source, sink);

    for (const ref of trackedEdges) {
      const edge = graph[ref.fromNode]![ref.edgeIndex]!;
      if (edge.cap === 0) {
        const charaKey = charaKeys[ref.charaIndex]!;
        const category = TT_CATEGORIES[ref.catIndex]!;
        const picked = bestByCharaCategory.get(charaKey)?.[category];
        if (picked) assignedByCategory[category].push(picked);
      }
    }
  } else {
    const bestByCharaCatStyle = new Map<
      number,
      Partial<
        Record<
          TtCategory,
          Partial<Record<RunningStyleCode, { candidate: TtVeteranCandidate; score: number }>>
        >
      >
    >();

    for (const category of TT_CATEGORIES) {
      if (remainingCapacity[category] <= 0) continue;
      for (const candidate of eligibleByCategory[category]) {
        const charaKey =
          candidate.charaId > 0 ? candidate.charaId : -Math.abs(candidate.cardId || 1);
        if (candidate.charaId > 0 && reservedCharaIds.has(candidate.charaId)) continue;
        const m = getCandidateMetrics(metrics, candidate, category);
        if (!m) continue;
        let charaMap = bestByCharaCatStyle.get(charaKey);
        if (!charaMap) {
          charaMap = {};
          bestByCharaCatStyle.set(charaKey, charaMap);
        }
        let styleMap = charaMap[category];
        if (!styleMap) {
          styleMap = {};
          charaMap[category] = styleMap;
        }
        const style = candidate.runningStyle;
        const prev = styleMap[style];
        if (!prev || m.mean_score > prev.score) {
          styleMap[style] = { candidate, score: m.mean_score };
        }
      }
    }

    const charaKeys = [...bestByCharaCatStyle.keys()];
    const numCharas = charaKeys.length;
    const stylesPerCategory = ALL_STYLE_CODES.length;
    const source = 0;
    const firstCharaNode = 1;
    const firstStyleNode = firstCharaNode + numCharas;
    const firstCatNode = firstStyleNode + TT_CATEGORIES.length * stylesPerCategory;
    const sink = firstCatNode + TT_CATEGORIES.length;
    const nodeCount = sink + 1;

    const graph: FlowEdge[][] = Array.from({ length: nodeCount }, () => []);
    const trackedEdges: Array<{
      charaIndex: number;
      catIndex: number;
      style: RunningStyleCode;
      fromNode: number;
      edgeIndex: number;
    }> = [];

    for (let c = 0; c < TT_CATEGORIES.length; c += 1) {
      const category = TT_CATEGORIES[c]!;
      const cap = remainingCapacity[category];
      if (cap <= 0) continue;
      const catNode = firstCatNode + c;
      addFlowEdge(graph, catNode, sink, cap, 0);
      for (let s = 0; s < stylesPerCategory; s += 1) {
        const style = ALL_STYLE_CODES[s]!;
        const styleNode = firstStyleNode + c * stylesPerCategory + s;
        if (!fixedStylesByCategory[category].has(style)) {
          addFlowEdge(graph, styleNode, catNode, 1, 0);
          if (cap > 1) {
            addFlowEdge(graph, styleNode, catNode, cap - 1, STYLE_COLLISION_PENALTY);
          }
        } else {
          addFlowEdge(graph, styleNode, catNode, cap, STYLE_COLLISION_PENALTY);
        }
      }
    }

    for (let i = 0; i < numCharas; i += 1) {
      const charaNode = firstCharaNode + i;
      addFlowEdge(graph, source, charaNode, 1, 0);
      const charaMap = bestByCharaCatStyle.get(charaKeys[i]!)!;
      for (let c = 0; c < TT_CATEGORIES.length; c += 1) {
        const category = TT_CATEGORIES[c]!;
        if (remainingCapacity[category] <= 0) continue;
        const styleMap = charaMap[category];
        if (!styleMap) continue;
        for (let s = 0; s < stylesPerCategory; s += 1) {
          const style = ALL_STYLE_CODES[s]!;
          const best = styleMap[style];
          if (!best) continue;
          const styleNode = firstStyleNode + c * stylesPerCategory + s;
          const edgeIndex = addFlowEdge(graph, charaNode, styleNode, 1, -(best.score + 1));
          trackedEdges.push({
            charaIndex: i,
            catIndex: c,
            style,
            fromNode: charaNode,
            edgeIndex
          });
        }
      }
    }

    runMinCostFlow(graph, source, sink);

    for (const ref of trackedEdges) {
      const edge = graph[ref.fromNode]![ref.edgeIndex]!;
      if (edge.cap === 0) {
        const charaKey = charaKeys[ref.charaIndex]!;
        const category = TT_CATEGORIES[ref.catIndex]!;
        const picked = bestByCharaCatStyle.get(charaKey)?.[category]?.[ref.style];
        if (picked) assignedByCategory[category].push(picked);
      }
    }
  }

  for (const category of TT_CATEGORIES) {
    const fixed = fixedSlotsByCategory[category];
    const unlockedItems = [...assignedByCategory[category]].sort((a, b) => b.score - a.score);
    const unlockedIndices: TtSlotIndex[] = ([0, 1, 2] as const).filter((idx) => !fixed.has(idx));

    for (const [idx, fixedSlot] of fixed.entries()) {
      solved.slots[category][idx] = { ...fixedSlot };
    }

    for (let k = 0; k < unlockedIndices.length; k += 1) {
      const idx = unlockedIndices[k]!;
      const picked = unlockedItems[k];
      const baseSlot = baseLineup.slots[category][idx]!;
      solved.slots[category][idx] = picked
        ? {
            category,
            slotIndex: idx,
            candidate: picked.candidate,
            runningStyleOverride: null,
            locked: false,
            inferredSource: baseSlot.inferredSource
          }
        : {
            category,
            slotIndex: idx,
            candidate: null,
            runningStyleOverride: null,
            locked: false,
            inferredSource: baseSlot.inferredSource
          };
    }
  }

  const optimalSummary = computeLineupSummary(solved, metrics);
  const changedSlots: TtOptimalLineupResult['changedSlots'] = [];

  for (const category of TT_CATEGORIES) {
    for (let slotIndex = 0; slotIndex < 3; slotIndex += 1) {
      const idx = slotIndex as TtSlotIndex;
      const before = slotEffectiveCandidate(baseLineup.slots[category][idx]!);
      const after = slotEffectiveCandidate(solved.slots[category][idx]!);
      if ((before?.buildSignature ?? null) !== (after?.buildSignature ?? null)) {
        const beforeScore = getCandidateMetrics(metrics, before, category)?.mean_score ?? 0;
        const afterScore = getCandidateMetrics(metrics, after, category)?.mean_score ?? 0;
        changedSlots.push({
          category,
          slotIndex: idx,
          before,
          after,
          deltaScore: afterScore - beforeScore
        });
      }
    }
  }

  return {
    lineup: solved,
    summary: optimalSummary,
    changedSlots,
    netDelta: optimalSummary.totalScore - currentSummary.totalScore
  };
}

function findVacatedReplacement(
  baseLineup: TtLineupState,
  resultingLineup: TtLineupState,
  fromCategory: TtCategory,
  movedCandidate: TtVeteranCandidate
): TtVeteranCandidate | null {
  const beforeSignatures = new Set<string>();
  for (let i = 0; i < 3; i += 1) {
    const c = slotEffectiveCandidate(baseLineup.slots[fromCategory][i]!);
    if (c && c.charaId !== movedCandidate.charaId) {
      beforeSignatures.add(c.buildSignature);
    }
  }
  for (let i = 0; i < 3; i += 1) {
    const c = slotEffectiveCandidate(resultingLineup.slots[fromCategory][i]!);
    if (c && !beforeSignatures.has(c.buildSignature)) {
      return c;
    }
  }
  return null;
}

export function computeSlotSwapAdvice(options: {
  lineup: TtLineupState;
  eligibleByCategory: Record<TtCategory, readonly TtVeteranCandidate[]>;
  metrics: TtMetricsMatrix;
  preferUniqueStyles?: boolean;
}): Record<TtCategory, [TtSlotSwapAdvice, TtSlotSwapAdvice, TtSlotSwapAdvice]> {
  const { lineup, eligibleByCategory, metrics, preferUniqueStyles = false } = options;
  const currentSummary = computeLineupSummary(lineup, metrics);

  const out = {} as Record<TtCategory, [TtSlotSwapAdvice, TtSlotSwapAdvice, TtSlotSwapAdvice]>;

  for (const category of TT_CATEGORIES) {
    const adviceTriple: TtSlotSwapAdvice[] = [];
    for (let slotIndex = 0; slotIndex < 3; slotIndex += 1) {
      const idx = slotIndex as TtSlotIndex;
      const slot = lineup.slots[category][idx]!;
      const currentCandidate = slotEffectiveCandidate(slot);
      const currentMetrics = getCandidateMetrics(metrics, currentCandidate, category);
      const currentScore = currentMetrics?.mean_score ?? 0;
      const currentWin = currentMetrics?.win_rate ?? 0;
      const currentSpurt = currentMetrics?.full_spurt_rate ?? 0;
      const currentCollapse = currentMetrics?.stamina_collapse_rate ?? 0;

      const freeUpgrades: TtFreeSwapSuggestion[] = [];
      const crossSlotSwaps: TtCrossSlotSwapSuggestion[] = [];
      const seenSignatures = new Set<string>();

      for (const candidate of eligibleByCategory[category]) {
        if (seenSignatures.has(candidate.buildSignature)) continue;
        seenSignatures.add(candidate.buildSignature);
        if (currentCandidate && candidate.buildSignature === currentCandidate.buildSignature) {
          continue;
        }
        const candMetrics = getCandidateMetrics(metrics, candidate, category);
        if (!candMetrics) continue;

        const conflict = findCharaConflict(lineup, candidate.charaId, category, idx);
        if (!conflict) {
          freeUpgrades.push({
            candidate,
            metrics: candMetrics,
            deltaScore: candMetrics.mean_score - currentScore,
            winRateDelta: candMetrics.win_rate - currentWin,
            fullSpurtDelta: candMetrics.full_spurt_rate - currentSpurt,
            staminaCollapseDelta: candMetrics.stamina_collapse_rate - currentCollapse
          });
        } else {
          const fromSlotCandidate = slotEffectiveCandidate(conflict.slot)!;
          if (conflict.slot.locked) {
            crossSlotSwaps.push({
              candidate,
              metrics: candMetrics,
              fromCategory: conflict.category,
              fromSlotIndex: conflict.slotIndex,
              fromSlotCandidate,
              blockedByLock: true,
              replacementCandidate: null,
              slotDelta: candMetrics.mean_score - currentScore,
              netDelta: Number.NEGATIVE_INFINITY,
              resultingLineup: null
            });
          } else {
            const pinnedResult = solveOptimalLineup({
              eligibleByCategory,
              metrics,
              baseLineup: lineup,
              preferUniqueStyles,
              pinnedSlot: {
                category,
                slotIndex: idx,
                candidate
              }
            });
            const replacementCandidate = findVacatedReplacement(
              lineup,
              pinnedResult.lineup,
              conflict.category,
              candidate
            );
            crossSlotSwaps.push({
              candidate,
              metrics: candMetrics,
              fromCategory: conflict.category,
              fromSlotIndex: conflict.slotIndex,
              fromSlotCandidate,
              blockedByLock: false,
              replacementCandidate,
              slotDelta: candMetrics.mean_score - currentScore,
              netDelta: pinnedResult.summary.totalScore - currentSummary.totalScore,
              resultingLineup: pinnedResult.lineup
            });
          }
        }
      }

      freeUpgrades.sort(
        (a, b) =>
          b.deltaScore - a.deltaScore ||
          b.metrics.win_rate - a.metrics.win_rate ||
          a.candidate.name.localeCompare(b.candidate.name)
      );

      crossSlotSwaps.sort((a, b) => {
        if (a.blockedByLock !== b.blockedByLock) return a.blockedByLock ? 1 : -1;
        return b.netDelta - a.netDelta || b.slotDelta - a.slotDelta;
      });

      const bestFreeDelta = freeUpgrades.length > 0 ? freeUpgrades[0]!.deltaScore : null;
      const hasUpgradeHighlight =
        !slot.locked && bestFreeDelta !== null && bestFreeDelta >= FREE_UPGRADE_HIGHLIGHT_THRESHOLD;

      adviceTriple.push({
        category,
        slotIndex: idx,
        locked: slot.locked,
        currentCandidate,
        currentMetrics,
        freeUpgrades,
        crossSlotSwaps,
        bestFreeDelta,
        hasUpgradeHighlight
      });
    }
    out[category] = adviceTriple as [TtSlotSwapAdvice, TtSlotSwapAdvice, TtSlotSwapAdvice];
  }

  return out;
}
