import type { ReplayState } from '../replay-state.svelte';
import type {
  Point2D,
  ProjectedActiveSkill,
  ProjectedBellCurve,
  ProjectedQuantileSpan,
  ProjectedRunnerCloud
} from './draw-ensemble';
import { ensembleDotStyle, type EnsembleDisplayMode } from './ensemble-dots';
import { activeEnsembleSkillsAt } from './ensemble-skills';

const SPAN_CURVE_SEGMENTS = 8;
const NORMAL_LANE_STEP = 250;
const EMPTY_POINTS = new Float32Array(0);
const ZERO_POINT: Point2D = { x: 0, y: 0 };
const EMPTY_SPAN: ProjectedQuantileSpan = {
  p10: ZERO_POINT,
  p25: ZERO_POINT,
  p75: ZERO_POINT,
  p90: ZERO_POINT
};

export interface EnsembleProjectionPool {
  points: Map<number, Float32Array>;
  trails: Map<number, Float32Array>;
}

export function createEnsembleProjectionPool(): EnsembleProjectionPool {
  return {
    points: new Map(),
    trails: new Map()
  };
}

function rentBuffer(
  map: Map<number, Float32Array> | undefined,
  key: number,
  length: number
): Float32Array {
  if (!map) return new Float32Array(length);

  const existing = map.get(key);
  if (existing && existing.length >= length) {
    return existing.length === length ? existing : existing.subarray(0, length);
  }

  const fresh = new Float32Array(length);
  map.set(key, fresh);
  return fresh;
}

function sampleAlongDistance(
  from: number,
  to: number,
  lane: number,
  project: (distance: number, lane: number) => Point2D
): Point2D[] {
  const points: Point2D[] = [];
  for (let step = 0; step <= SPAN_CURVE_SEGMENTS; step++) {
    const distance = from + ((to - from) * step) / SPAN_CURVE_SEGMENTS;
    points.push(project(distance, lane));
  }

  return points;
}

function projectBellCurve(params: {
  min: number;
  max: number;
  density: Float32Array;
  peak: number;
  lane: number;
  p25Distance: number;
  medianDistance: number;
  p75Distance: number;
  writePoint: (distance: number, lane: number, out: Point2D) => void;
}): ProjectedBellCurve | undefined {
  const { min, max, density, peak, lane, p25Distance, medianDistance, p75Distance, writePoint } =
    params;
  const count = density.length;
  if (count < 3 || peak <= 0 || max <= min) return undefined;

  const span = max - min;
  const baseline: Point2D[] = new Array(count);
  const outwardRefs: Point2D[] = new Array(count);
  const tmp: Point2D = { x: 0, y: 0 };

  for (let i = 0; i < count; i++) {
    const d = min + (span * i) / (count - 1);
    writePoint(d, lane, tmp);
    baseline[i] = { x: tmp.x, y: tmp.y };

    writePoint(d, lane + NORMAL_LANE_STEP, tmp);
    outwardRefs[i] = { x: tmp.x, y: tmp.y };
  }

  const normals: Point2D[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const base = baseline[i]!;
    const outward = outwardRefs[i]!;
    const ox = outward.x - base.x;
    const oy = outward.y - base.y;

    const prev = baseline[Math.max(0, i - 1)]!;
    const next = baseline[Math.min(count - 1, i + 1)]!;
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const tLen = Math.hypot(tx, ty);

    let nx: number;
    let ny: number;

    if (tLen > 1e-4) {
      nx = -ty / tLen;
      ny = tx / tLen;
      if (nx * ox + ny * oy < 0) {
        nx = -nx;
        ny = -ny;
      }
    } else {
      const oLen = Math.hypot(ox, oy);
      if (oLen > 1e-4) {
        nx = ox / oLen;
        ny = oy / oLen;
      } else {
        nx = 0;
        ny = -1;
      }
    }

    normals[i] = { x: nx, y: ny };
  }

  const toIndex = (d: number) => Math.max(0, Math.min(count - 1, ((d - min) / span) * (count - 1)));

  return {
    baseline,
    normals,
    density,
    peak,
    p25Index: toIndex(p25Distance),
    medianIndex: toIndex(medianDistance),
    p75Index: toIndex(p75Distance)
  };
}

/**
 * Projects every visible runner's multi-race positions and quantiles into stage or map pixels.
 * Shared by both Race positions and Course map so every toggle and visual mode matches in both views.
 */
export function projectEnsembleClouds({
  replay,
  dark,
  mode,
  showSkills = true,
  project,
  projectInto,
  projectBatch,
  pool
}: {
  replay: ReplayState;
  dark: boolean;
  /** When supplied, skips projections unused by the active display mode. */
  mode?: EnsembleDisplayMode;
  /** Mirrors the replay's Display options -> Skills toggle. */
  showSkills?: boolean;
  project?: (distance: number, lane: number) => Point2D;
  /** Optional zero-allocation projector for high-race-count playback loops. */
  projectInto?: (distance: number, lane: number, out: Point2D) => void;
  /** Optional bulk typed-array projector avoiding per-dot closure calls. */
  projectBatch?: (
    distances: Float32Array,
    lanes: Float32Array,
    offset: number,
    count: number,
    out: Float32Array
  ) => void;
  /** Optional buffer pool to reuse Float32Arrays across 60 fps animation frames. */
  pool?: EnsembleProjectionPool;
}): ProjectedRunnerCloud[] {
  const sample = replay.ensembleFrame;
  if (!sample || sample.races === 0) return [];

  const toPoint = (distance: number, lane: number): Point2D => {
    if (project) return project(distance, lane);

    const out = { x: 0, y: 0 };
    projectInto?.(distance, lane, out);
    return out;
  };

  const writePoint =
    projectInto ??
    ((distance: number, lane: number, out: Point2D) => {
      const point = project!(distance, lane);
      out.x = point.x;
      out.y = point.y;
    });

  const skillsEnabled = Boolean(showSkills && replay.skillTrack);
  const selectedIndex = replay.runner?.index ?? -1;
  const hovered = replay.ensembleHovered;
  const visibleCount = replay.ensembleVisibleIndices.length;
  const needPoints = mode !== 'spread';
  const needTrails = mode === undefined || mode === 'dots';
  const needMedian = mode !== 'dots' || skillsEnabled || visibleCount <= 3 || hovered.size > 0;
  const needSpans = mode === undefined || mode === 'spread';
  const clouds: ProjectedRunnerCloud[] = [];
  const scratch: Point2D = { x: 0, y: 0 };

  for (const runner of replay.capture.runners) {
    if (!replay.isEnsembleRunnerVisible(runner.index)) continue;

    const summary = sample.runners[runner.index];
    if (!summary) continue;

    const style = ensembleDotStyle(runner.index, dark);
    const races = sample.races;
    const base = runner.index * races;
    const points = needPoints ? rentBuffer(pool?.points, runner.index, races * 2) : EMPTY_POINTS;
    const trails =
      needPoints && needTrails && sample.trailDistances && sample.trailLanes
        ? rentBuffer(pool?.trails, runner.index, races * 2)
        : undefined;

    if (needPoints) {
      if (projectBatch) {
        projectBatch(sample.distances, sample.lanes, base, races, points);
        if (trails && sample.trailDistances && sample.trailLanes) {
          projectBatch(sample.trailDistances, sample.trailLanes, base, races, trails);
        }
      } else {
        for (let race = 0; race < races; race++) {
          const slot = base + race;
          writePoint(sample.distances[slot]!, sample.lanes[slot]!, scratch);
          points[race * 2] = scratch.x;
          points[race * 2 + 1] = scratch.y;

          if (trails && sample.trailDistances && sample.trailLanes) {
            writePoint(sample.trailDistances[slot]!, sample.trailLanes[slot]!, scratch);
            trails[race * 2] = scratch.x;
            trails[race * 2 + 1] = scratch.y;
          }
        }
      }
    }

    let alongTrack = EMPTY_SPAN;
    let acrossLane = EMPTY_SPAN;
    let bellCurve: ProjectedBellCurve | undefined;

    if (needSpans) {
      const outerPath = sampleAlongDistance(
        summary.p10Distance,
        summary.p90Distance,
        summary.medianLane,
        toPoint
      );
      const innerPath = sampleAlongDistance(
        summary.p25Distance,
        summary.p75Distance,
        summary.medianLane,
        toPoint
      );

      alongTrack = {
        p10: outerPath[0]!,
        p25: innerPath[0]!,
        p75: innerPath[innerPath.length - 1]!,
        p90: outerPath[outerPath.length - 1]!,
        outerPath,
        innerPath
      };
      acrossLane = {
        p10: toPoint(summary.medianDistance, summary.p10Lane),
        p25: toPoint(summary.medianDistance, summary.p25Lane),
        p75: toPoint(summary.medianDistance, summary.p75Lane),
        p90: toPoint(summary.medianDistance, summary.p90Lane)
      };

      if (summary.bellCurve) {
        bellCurve = projectBellCurve({
          min: summary.bellCurve.min,
          max: summary.bellCurve.max,
          density: summary.bellCurve.density,
          peak: summary.bellCurve.peak,
          lane: summary.medianLane,
          p25Distance: summary.p25Distance,
          medianDistance: summary.medianDistance,
          p75Distance: summary.p75Distance,
          writePoint
        });
      }
    }

    let activeSkills: ProjectedActiveSkill[] | undefined;
    if (skillsEnabled) {
      const shouldShow =
        hovered.size > 0
          ? hovered.has(runner.index)
          : visibleCount <= 3 || runner.index === selectedIndex;

      if (shouldShow) {
        const firing = activeEnsembleSkillsAt(replay.skillTrack, runner.index, replay.time);
        if (firing.length > 0) {
          activeSkills = firing.slice(0, 2).map(({ skill, share }) => ({
            skillId: skill.skillId,
            name: skill.name,
            rarity: skill.rarity,
            debuff: skill.debuff,
            share
          }));
        }
      }
    }

    clouds.push({
      index: runner.index,
      name: runner.name,
      color: style.color,
      shape: style.shape,
      selected: runner.index === selectedIndex,
      hovered: hovered.has(runner.index),
      races,
      points,
      ...(trails ? { trails } : {}),
      median: needMedian ? toPoint(summary.medianDistance, summary.medianLane) : ZERO_POINT,
      medianDistance: summary.medianDistance,
      iqrDistance: Math.max(0, summary.p75Distance - summary.p25Distance),
      alongTrack,
      acrossLane,
      ...(bellCurve ? { bellCurve } : {}),
      ...(activeSkills ? { activeSkills } : {}),
      finishedCount: summary.finished
    });
  }

  return clouds;
}
