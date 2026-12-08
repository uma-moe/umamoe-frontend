import {
  fillRoundedRect,
  fitText,
  setFont,
  strokeRoundedRect,
  textWidth,
  type Box,
  type Paint2D
} from '../stage/canvas/canvas-paint';
import { calloutWidth, drawSkillCallout, SKILL_HEIGHT } from '../stage/canvas/draw-markers';
import type { SkillRarity } from '../stage/canvas/skill-chip-colors';
import {
  createScratchCanvas,
  drawDotShape,
  parseHexRgb,
  stackedDotOpacity,
  type DotMask,
  type DotSpriteCache,
  type EnsembleDisplayMode,
  type EnsembleDotShape,
  type EnsembleOpacityMode
} from './ensemble-dots';
import { renderEnsembleWebGL } from './ensemble-webgl';

export interface Point2D {
  x: number;
  y: number;
}

export interface ProjectedQuantileSpan {
  p10: Point2D;
  p25: Point2D;
  p75: Point2D;
  p90: Point2D;
  /** Optional sampled polyline points so spans follow curves on the course map. */
  outerPath?: Point2D[];
  innerPath?: Point2D[];
}

export interface ProjectedBellCurve {
  /** Sampled points along the runner's median-lane baseline from `min` to `max`. */
  baseline: Point2D[];
  /** Outward-rail screen-space unit normal at each baseline sample. */
  normals: Point2D[];
  /** Probability density (per metre) at each baseline sample. */
  density: Float32Array;
  /** Maximum value in `density`. */
  peak: number;
  /** Fractional indices along `baseline` marking p25, median, and p75. */
  p25Index: number;
  medianIndex: number;
  p75Index: number;
}

export interface ProjectedActiveSkill {
  skillId: number;
  name: string;
  rarity: SkillRarity;
  debuff: boolean;
  share: number;
}

/** One visible runner's multi-race cloud already projected into stage or map pixels. */
export interface ProjectedRunnerCloud {
  index: number;
  name: string;
  color: string;
  shape: EnsembleDotShape;
  selected: boolean;
  hovered?: boolean;
  races: number;
  /** Flat `[x0, y0, x1, y1, ...]` coordinates in logical CSS pixels. */
  points: Float32Array;
  /** Optional flat `[x0, y0, ...]` trailing coordinates for motion wakes. */
  trails?: Float32Array;
  median: Point2D;
  /** Median track progress in metres for Spread comparison labels. */
  medianDistance?: number;
  /** Interquartile track distance (p75 - p25) in metres. */
  iqrDistance?: number;
  alongTrack: ProjectedQuantileSpan;
  acrossLane: ProjectedQuantileSpan;
  bellCurve?: ProjectedBellCurve;
  activeSkills?: ProjectedActiveSkill[];
  finishedCount: number;
}

export interface EnsembleDrawOptions {
  width: number;
  height: number;
  mode: EnsembleDisplayMode;
  opacityMode: EnsembleOpacityMode;
  trails: boolean;
  dark: boolean;
  pixelRatio: number;
  totalRunners: number;
  sprites: DotSpriteCache;
  fontFamily: string;
  textColor: string;
  pillBackground: string;
  pillBorder: string;
  medianOutline: string;
  /** Optional bottom Y clip for the density glow so blurred clouds never bleed past the inside rail. */
  clipBottom?: number;
  /** Scales dot, median, and spread sizing when zoomed out on the course map (default 1). */
  dotScale?: number;
}

const DOT_RADIUS = 5.6;
const STACKED_INTERIOR_ALPHA = 0.36;
const MEDIAN_RADIUS = 7.5;
const SPREAD_MEDIAN_RADIUS = 7.5;
const METRES_PER_LENGTH = 2.5;
const VIEW_MARGIN = 24;
const DENSITY_CELL = 4;
const EXACT_ACCUM_THRESHOLD = 0.05;
const EXACT_MAX_SCALE = 2;
const EXACT_MEDIUM_DOT_LIMIT = 4000;
const EXACT_HIGH_DOT_LIMIT = 8000;
const EXACT_MAX_BUFFER_PIXELS = 3_000_000;
const EXP_LUT_SIZE = 1024;
const EXP_LUT_MAX = 8;
const EXP_LUT_MAX_INDEX = EXP_LUT_SIZE - 1;
const EXP_LUT_SCALE = EXP_LUT_MAX_INDEX / EXP_LUT_MAX;
const EXP_ALPHA_LUT = Float32Array.from(
  { length: EXP_LUT_SIZE },
  (_, index) => 1 - Math.exp(-index / EXP_LUT_SCALE)
);
const MAX_TRAIL_BATCHES = 4;
const MIN_TRAIL_LENGTH_PX = 0.75;
const TRAIL_PIXEL_WEIGHT = 0.34;
const BLUR_WEIGHTS = [0.04414, 0.11722, 0.21062, 0.25604, 0.21062, 0.11722, 0.04414] as const;
const BLUR_RADIUS = 3;
const BLUR_PASSES = 2;
const BLUR_PAD = BLUR_RADIUS * BLUR_PASSES + 2;

let exactScratch: HTMLCanvasElement | OffscreenCanvas | undefined;
let exactImage: ImageData | undefined;
let exactAccum = new Float32Array(0);
let exactPremul = new Float32Array(0);

let densityScratch: HTMLCanvasElement | OffscreenCanvas | undefined;
let densityImage: ImageData | undefined;
let densityGrid = new Float32Array(0);
let densityTemp = new Float32Array(0);

function ensureScratch(
  existing: HTMLCanvasElement | OffscreenCanvas | undefined,
  width: number,
  height: number
): { canvas: HTMLCanvasElement | OffscreenCanvas; context: CanvasRenderingContext2D } | undefined {
  const safeW = Math.max(1, Math.ceil(width));
  const safeH = Math.max(1, Math.ceil(height));
  let canvas = existing;
  let fresh = false;

  if (!canvas) {
    canvas = createScratchCanvas(safeW, safeH);
    if (!canvas) return undefined;
    fresh = true;
  } else if (canvas.width !== safeW || canvas.height !== safeH) {
    canvas.width = safeW;
    canvas.height = safeH;
    fresh = true;
  }

  const context = canvas.getContext('2d') as CanvasRenderingContext2D | null;
  if (
    !context ||
    typeof context.createImageData !== 'function' ||
    typeof context.putImageData !== 'function'
  ) {
    return undefined;
  }

  if (fresh && typeof context.clearRect === 'function') {
    context.clearRect(0, 0, safeW, safeH);
  }

  return { canvas, context };
}

function trailLineWidth(scale: number): number {
  return Math.max(1.2, 2.1 * scale);
}

function exactResolutionScale(
  pixelRatio: number,
  totalDots: number,
  width: number,
  height: number
): number {
  const safeRatio = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  let scale = Math.max(1, Math.min(EXACT_MAX_SCALE, Math.round(safeRatio * 2) / 2));
  if (scale <= 1) return 1;
  if (totalDots > EXACT_HIGH_DOT_LIMIT) return 1;
  if (totalDots > EXACT_MEDIUM_DOT_LIMIT) scale = Math.min(scale, 1.5);

  const cssArea = Math.max(1, width * height);
  while (scale > 1 && cssArea * scale * scale > EXACT_MAX_BUFFER_PIXELS) {
    scale = Math.max(1, scale - 0.5);
  }

  return scale;
}

function inBounds(x: number, y: number, width: number, height: number): boolean {
  return (
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    x >= -VIEW_MARGIN &&
    x <= width + VIEW_MARGIN &&
    y >= -VIEW_MARGIN &&
    y <= height + VIEW_MARGIN
  );
}

function stampRunnerDots(
  context: Paint2D,
  cloud: ProjectedRunnerCloud,
  radius: number,
  options: EnsembleDrawOptions
) {
  const { width, height, pixelRatio, sprites } = options;
  const sprite = sprites.get(
    cloud.shape,
    radius,
    cloud.color,
    pixelRatio,
    undefined,
    STACKED_INTERIOR_ALPHA
  );
  const points = cloud.points;

  if (sprite) {
    const half = sprite.size / 2;
    for (let race = 0; race < cloud.races; race++) {
      const x = points[race * 2]!;
      const y = points[race * 2 + 1]!;
      if (!inBounds(x, y, width, height)) continue;

      context.drawImage(sprite.source, x - half, y - half, sprite.size, sprite.size);
    }

    return;
  }

  for (let race = 0; race < cloud.races; race++) {
    const x = points[race * 2]!;
    const y = points[race * 2 + 1]!;
    if (!inBounds(x, y, width, height)) continue;

    context.save();
    context.translate(x, y);
    drawDotShape(context, cloud.shape, radius, cloud.color, {
      interiorAlpha: STACKED_INTERIOR_ALPHA
    });
    context.restore();
  }
}

/**
 * Draws trails in interleaved sub-batches so overlapping runs genuinely accumulate brightness
 * while staying proportional to `dotAlpha` and softer than the dots themselves.
 */
function drawRunnerTrails(
  context: Paint2D,
  cloud: ProjectedRunnerCloud,
  dotAlpha: number,
  scale: number,
  options: EnsembleDrawOptions
) {
  const trails = cloud.trails;
  if (!trails || cloud.races <= 0) return;

  const { width, height } = options;
  const points = cloud.points;
  const batches = Math.min(cloud.races, MAX_TRAIL_BATCHES);
  const trailAlpha = Math.max(0.008, Math.min(0.45, dotAlpha * 0.45));

  context.save();
  context.globalAlpha = trailAlpha;
  context.strokeStyle = cloud.color;
  context.lineWidth = trailLineWidth(scale);
  context.lineCap = 'round';

  for (let batch = 0; batch < batches; batch++) {
    let segments = 0;
    context.beginPath();

    for (let race = batch; race < cloud.races; race += batches) {
      const x = points[race * 2]!;
      const y = points[race * 2 + 1]!;
      const tx = trails[race * 2]!;
      const ty = trails[race * 2 + 1]!;
      if (!inBounds(x, y, width, height) && !inBounds(tx, ty, width, height)) continue;
      if (Math.hypot(x - tx, y - ty) < MIN_TRAIL_LENGTH_PX) continue;

      context.moveTo(tx, ty);
      context.lineTo(x, y);
      segments++;
    }

    if (segments > 0) context.stroke();
  }

  context.restore();
}

interface ExactTrailTarget {
  accum: Float32Array;
  width: number;
  height: number;
  originX: number;
  originY: number;
  halfWidth: number;
  minLength: number;
}

function addTrailCapColumn(
  accum: Float32Array,
  bw: number,
  bh: number,
  px: number,
  segment: {
    x0: number;
    y0: number;
    x1: number;
    segDx: number;
    segDy: number;
    invLenSq: number;
    slope: number;
    capReach: number;
    halfWidth: number;
  }
) {
  const { x0, y0, x1, segDx, segDy, invLenSq, slope, capReach, halfWidth } = segment;
  const cx = px + 0.5;
  const clampedX = cx < x0 ? x0 : cx > x1 ? x1 : cx;
  const yNear = y0 + (clampedX - x0) * slope;
  const py0 = Math.max(0, Math.floor(yNear - capReach));
  const py1 = Math.min(bh - 1, Math.floor(yNear + capReach));
  const relX = cx - x0;
  const radius = halfWidth + 0.5;

  for (let py = py0; py <= py1; py++) {
    const relY = py + 0.5 - y0;
    let u = (relX * segDx + relY * segDy) * invLenSq;
    if (u < 0) u = 0;
    else if (u > 1) u = 1;

    const nearX = relX - segDx * u;
    const nearY = relY - segDy * u;
    const cov = radius - Math.hypot(nearX, nearY);
    if (cov > 0) {
      accum[py * bw + px]! += (cov > 1 ? 1 : cov) * TRAIL_PIXEL_WEIGHT;
    }
  }
}

function addTrailCapRow(
  accum: Float32Array,
  bw: number,
  py: number,
  segment: {
    x0: number;
    y0: number;
    y1: number;
    segDx: number;
    segDy: number;
    invLenSq: number;
    slope: number;
    capReach: number;
    halfWidth: number;
  }
) {
  const { x0, y0, y1, segDx, segDy, invLenSq, slope, capReach, halfWidth } = segment;
  const cy = py + 0.5;
  const clampedY = cy < y0 ? y0 : cy > y1 ? y1 : cy;
  const xNear = x0 + (clampedY - y0) * slope;
  const px0 = Math.max(0, Math.floor(xNear - capReach));
  const px1 = Math.min(bw - 1, Math.floor(xNear + capReach));
  const relY = cy - y0;
  const radius = halfWidth + 0.5;
  const rowBase = py * bw;

  for (let px = px0; px <= px1; px++) {
    const relX = px + 0.5 - x0;
    let u = (relX * segDx + relY * segDy) * invLenSq;
    if (u < 0) u = 0;
    else if (u > 1) u = 1;

    const nearX = relX - segDx * u;
    const nearY = relY - segDy * u;
    const cov = radius - Math.hypot(nearX, nearY);
    if (cov > 0) {
      accum[rowBase + px]! += (cov > 1 ? 1 : cov) * TRAIL_PIXEL_WEIGHT;
    }
  }
}

function addTrailToBuffer(target: ExactTrailTarget, tx: number, ty: number, x: number, y: number) {
  const dx = x - tx;
  const dy = y - ty;
  const length = Math.hypot(dx, dy);
  if (!Number.isFinite(length) || length < target.minLength) return;

  const { accum, width: bw, height: bh, originX, originY, halfWidth } = target;
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);
  const horizontal = absDx >= absDy;
  const majorLen = horizontal ? absDx : absDy;
  const span = halfWidth * (length / majorLen);
  const pad = Math.ceil(span) + 1;

  // Clip the trail in local buffer coordinates so offscreen tails never waste rasterization steps.
  const lx0 = tx - originX;
  const ly0 = ty - originY;
  const clipMinX = -pad;
  const clipMaxX = bw + pad;
  const clipMinY = -pad;
  const clipMaxY = bh + pad;
  let t0 = 0;
  let t1 = 1;

  if (dx === 0) {
    if (lx0 < clipMinX || lx0 > clipMaxX) return;
  } else {
    const invDx = 1 / dx;
    let a = (clipMinX - lx0) * invDx;
    let b = (clipMaxX - lx0) * invDx;
    if (a > b) {
      const swap = a;
      a = b;
      b = swap;
    }

    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    if (t0 >= t1) return;
  }

  if (dy === 0) {
    if (ly0 < clipMinY || ly0 > clipMaxY) return;
  } else {
    const invDy = 1 / dy;
    let a = (clipMinY - ly0) * invDy;
    let b = (clipMaxY - ly0) * invDy;
    if (a > b) {
      const swap = a;
      a = b;
      b = swap;
    }

    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    if (t0 >= t1) return;
  }

  const ax = lx0 + dx * t0;
  const ay = ly0 + dy * t0;
  const bx = lx0 + dx * t1;
  const by = ly0 + dy * t1;
  const capRadius = halfWidth + 0.5;
  const capReach = span + 1;

  if (horizontal) {
    const forward = ax <= bx;
    const x0 = forward ? ax : bx;
    const y0 = forward ? ay : by;
    const x1 = forward ? bx : ax;
    const y1 = forward ? by : ay;
    const capStart = forward ? t0 === 0 : t1 === 1;
    const capEnd = forward ? t1 === 1 : t0 === 0;
    const minPx = Math.max(0, Math.floor(capStart ? x0 - capRadius : x0));
    const maxPx = Math.min(bw - 1, Math.floor(capEnd ? x1 + capRadius : x1));
    if (minPx > maxPx) return;

    const segDx = x1 - x0;
    const segDy = y1 - y0;
    const segLenSq = segDx * segDx + segDy * segDy;
    if (segLenSq <= 0) return;

    const slope = dy / dx;
    const margin = halfWidth * (absDy / length) + 0.5;
    const bodyStartX = Math.max(minPx, Math.ceil(x0 + margin - 0.5));
    const bodyEndX = Math.min(maxPx, Math.floor(x1 - margin - 0.5));
    const capSegment = {
      x0,
      y0,
      x1,
      segDx,
      segDy,
      invLenSq: 1 / segLenSq,
      slope,
      capReach,
      halfWidth
    };

    if (bodyStartX > bodyEndX) {
      for (let px = minPx; px <= maxPx; px++) {
        addTrailCapColumn(accum, bw, bh, px, capSegment);
      }

      return;
    }

    for (let px = minPx; px < bodyStartX; px++) {
      addTrailCapColumn(accum, bw, bh, px, capSegment);
    }

    if (absDy < 1e-4) {
      // Strictly horizontal trails stay on constant rows, so write row-major for cache locality.
      const top = y0 - span;
      const bottom = y0 + span;

      if (bottom > 0 && top < bh) {
        const py0 = top <= 0 ? 0 : top | 0;
        const py1 = bottom >= bh ? bh - 1 : bottom | 0;

        if (py0 === py1) {
          const ov = (py0 + 1 < bottom ? py0 + 1 : bottom) - (py0 > top ? py0 : top);
          if (ov > 0) {
            const w = ov * TRAIL_PIXEL_WEIGHT;
            const rowBase = py0 * bw;
            for (let px = bodyStartX; px <= bodyEndX; px++) accum[rowBase + px]! += w;
          }
        } else {
          const topOv = py0 + 1 - (py0 > top ? py0 : top);
          if (topOv > 0) {
            const w = topOv * TRAIL_PIXEL_WEIGHT;
            const rowBase = py0 * bw;
            for (let px = bodyStartX; px <= bodyEndX; px++) accum[rowBase + px]! += w;
          }

          for (let py = py0 + 1; py < py1; py++) {
            const rowBase = py * bw;
            for (let px = bodyStartX; px <= bodyEndX; px++) {
              accum[rowBase + px]! += TRAIL_PIXEL_WEIGHT;
            }
          }

          const botOv = (py1 + 1 < bottom ? py1 + 1 : bottom) - py1;
          if (botOv > 0) {
            const w = botOv * TRAIL_PIXEL_WEIGHT;
            const rowBase = py1 * bw;
            for (let px = bodyStartX; px <= bodyEndX; px++) accum[rowBase + px]! += w;
          }
        }
      }
    } else {
      let yCenter = y0 + (bodyStartX + 0.5 - x0) * slope;

      for (let px = bodyStartX; px <= bodyEndX; px++, yCenter += slope) {
        const top = yCenter - span;
        const bottom = yCenter + span;
        if (bottom <= 0 || top >= bh) continue;

        const py0 = top <= 0 ? 0 : top | 0;
        const py1 = bottom >= bh ? bh - 1 : bottom | 0;
        let idx = py0 * bw + px;

        if (py0 === py1) {
          const ov = (py0 + 1 < bottom ? py0 + 1 : bottom) - (py0 > top ? py0 : top);
          if (ov > 0) accum[idx]! += ov * TRAIL_PIXEL_WEIGHT;
        } else {
          const topOv = py0 + 1 - (py0 > top ? py0 : top);
          if (topOv > 0) accum[idx]! += topOv * TRAIL_PIXEL_WEIGHT;

          idx += bw;
          for (let py = py0 + 1; py < py1; py++, idx += bw) {
            accum[idx]! += TRAIL_PIXEL_WEIGHT;
          }

          const botOv = (py1 + 1 < bottom ? py1 + 1 : bottom) - py1;
          if (botOv > 0) accum[idx]! += botOv * TRAIL_PIXEL_WEIGHT;
        }
      }
    }

    for (let px = bodyEndX + 1; px <= maxPx; px++) {
      addTrailCapColumn(accum, bw, bh, px, capSegment);
    }

    return;
  }

  const forward = ay <= by;
  const x0 = forward ? ax : bx;
  const y0 = forward ? ay : by;
  const x1 = forward ? bx : ax;
  const y1 = forward ? by : ay;
  const capStart = forward ? t0 === 0 : t1 === 1;
  const capEnd = forward ? t1 === 1 : t0 === 0;
  const minPy = Math.max(0, Math.floor(capStart ? y0 - capRadius : y0));
  const maxPy = Math.min(bh - 1, Math.floor(capEnd ? y1 + capRadius : y1));
  if (minPy > maxPy) return;

  const segDx = x1 - x0;
  const segDy = y1 - y0;
  const segLenSq = segDx * segDx + segDy * segDy;
  if (segLenSq <= 0) return;

  const slope = dx / dy;
  const margin = halfWidth * (absDx / length) + 0.5;
  const bodyStartY = Math.max(minPy, Math.ceil(y0 + margin - 0.5));
  const bodyEndY = Math.min(maxPy, Math.floor(y1 - margin - 0.5));
  const capSegment = {
    x0,
    y0,
    y1,
    segDx,
    segDy,
    invLenSq: 1 / segLenSq,
    slope,
    capReach,
    halfWidth
  };

  if (bodyStartY > bodyEndY) {
    for (let py = minPy; py <= maxPy; py++) {
      addTrailCapRow(accum, bw, py, capSegment);
    }

    return;
  }

  for (let py = minPy; py < bodyStartY; py++) {
    addTrailCapRow(accum, bw, py, capSegment);
  }

  let xCenter = x0 + (bodyStartY + 0.5 - y0) * slope;

  for (let py = bodyStartY; py <= bodyEndY; py++, xCenter += slope) {
    const left = xCenter - span;
    const right = xCenter + span;
    if (right <= 0 || left >= bw) continue;

    const px0 = left <= 0 ? 0 : left | 0;
    const px1 = right >= bw ? bw - 1 : right | 0;
    const rowBase = py * bw;

    if (px0 === px1) {
      const ov = (px0 + 1 < right ? px0 + 1 : right) - (px0 > left ? px0 : left);
      if (ov > 0) accum[rowBase + px0]! += ov * TRAIL_PIXEL_WEIGHT;
    } else {
      const leftOv = px0 + 1 - (px0 > left ? px0 : left);
      if (leftOv > 0) accum[rowBase + px0]! += leftOv * TRAIL_PIXEL_WEIGHT;

      for (let px = px0 + 1; px < px1; px++) {
        accum[rowBase + px]! += TRAIL_PIXEL_WEIGHT;
      }

      const rightOv = (px1 + 1 < right ? px1 + 1 : right) - px1;
      if (rightOv > 0) accum[rowBase + px1]! += rightOv * TRAIL_PIXEL_WEIGHT;
    }
  }

  for (let py = bodyEndY + 1; py <= maxPy; py++) {
    addTrailCapRow(accum, bw, py, capSegment);
  }
}

interface ExactCloudPrep {
  cloud: ProjectedRunnerCloud;
  dotAlpha: number;
  mask: DotMask;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function measureExactBounds(params: {
  cloud: ProjectedRunnerCloud;
  mask: DotMask;
  bufWidth: number;
  bufHeight: number;
  exactScale: number;
  trailPad: number;
  withTrails: boolean;
}): { x0: number; y0: number; x1: number; y1: number } | undefined {
  const { cloud, mask, bufWidth, bufHeight, exactScale, trailPad, withTrails } = params;
  const points = cloud.points;
  const trails = withTrails ? cloud.trails : undefined;
  const pad = mask.half + 2;
  let minX = bufWidth;
  let minY = bufHeight;
  let maxX = -1;
  let maxY = -1;

  for (let race = 0; race < cloud.races; race++) {
    const x = points[race * 2]! * exactScale;
    const y = points[race * 2 + 1]! * exactScale;
    if (Number.isFinite(x) && Number.isFinite(y)) {
      if (x - pad < minX) minX = x - pad;
      if (x + pad > maxX) maxX = x + pad;
      if (y - pad < minY) minY = y - pad;
      if (y + pad > maxY) maxY = y + pad;
    }

    if (trails) {
      const tx = trails[race * 2]! * exactScale;
      const ty = trails[race * 2 + 1]! * exactScale;
      if (Number.isFinite(tx) && Number.isFinite(ty)) {
        if (tx - trailPad < minX) minX = tx - trailPad;
        if (tx + trailPad > maxX) maxX = tx + trailPad;
        if (ty - trailPad < minY) minY = ty - trailPad;
        if (ty + trailPad > maxY) maxY = ty + trailPad;
      }
    }
  }

  const x0 = Math.max(0, Math.floor(minX));
  const y0 = Math.max(0, Math.floor(minY));
  const x1 = Math.min(bufWidth - 1, Math.ceil(maxX));
  const y1 = Math.min(bufHeight - 1, Math.ceil(maxY));
  if (x0 > x1 || y0 > y1) return undefined;

  return { x0, y0, x1, y1 };
}

/**
 * Composites all small-alpha runners in floating-point coverage space and uploads ONE dirty rect
 * to the GPU per frame, preventing both 8-bit alpha underflow and per-runner GPU stalls.
 */
function drawExactBatch(
  context: Paint2D,
  batch: ExactCloudPrep[],
  config: {
    bufWidth: number;
    bufHeight: number;
    exactScale: number;
    trailHalfWidth: number;
  },
  options: EnsembleDrawOptions
): boolean {
  if (batch.length === 0) return true;

  const { bufWidth, bufHeight, exactScale, trailHalfWidth } = config;
  const scratch = ensureScratch(exactScratch, bufWidth, bufHeight);
  if (!scratch) return false;

  exactScratch = scratch.canvas;
  const scratchContext = scratch.context;

  let ux0 = bufWidth;
  let uy0 = bufHeight;
  let ux1 = -1;
  let uy1 = -1;
  for (const item of batch) {
    if (item.x0 < ux0) ux0 = item.x0;
    if (item.y0 < uy0) uy0 = item.y0;
    if (item.x1 > ux1) ux1 = item.x1;
    if (item.y1 > uy1) uy1 = item.y1;
  }

  if (ux0 > ux1 || uy0 > uy1) return true;

  if (!exactImage || exactImage.width !== bufWidth || exactImage.height !== bufHeight) {
    exactImage = scratchContext.createImageData(bufWidth, bufHeight);
  }

  const uw = ux1 - ux0 + 1;
  const uh = uy1 - uy0 + 1;
  const unionFloats = uw * uh * 4;
  if (exactPremul.length < unionFloats) exactPremul = new Float32Array(unionFloats);
  exactPremul.fill(0, 0, unionFloats);

  const minTrailLength = MIN_TRAIL_LENGTH_PX * exactScale;

  for (const { cloud, dotAlpha, mask, x0, y0, x1, y1 } of batch) {
    const bw = x1 - x0 + 1;
    const bh = y1 - y0 + 1;
    const area = bw * bh;
    if (exactAccum.length < area) exactAccum = new Float32Array(area);
    exactAccum.fill(0, 0, area);

    const points = cloud.points;
    const trails = options.trails ? cloud.trails : undefined;
    const trailTarget: ExactTrailTarget | undefined = trails
      ? {
          accum: exactAccum,
          width: bw,
          height: bh,
          originX: x0,
          originY: y0,
          halfWidth: trailHalfWidth,
          minLength: minTrailLength
        }
      : undefined;
    const dxArr = mask.dx;
    const dyArr = mask.dy;
    const wArr = mask.weight;
    const maskLen = wArr.length;

    for (let race = 0; race < cloud.races; race++) {
      const x = points[race * 2]! * exactScale;
      const y = points[race * 2 + 1]! * exactScale;
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;

      if (trailTarget && trails) {
        const tx = trails[race * 2]! * exactScale;
        const ty = trails[race * 2 + 1]! * exactScale;
        if (Number.isFinite(tx) && Number.isFinite(ty)) {
          addTrailToBuffer(trailTarget, tx, ty, x, y);
        }
      }

      const cx = Math.floor(x) - x0;
      const cy = Math.floor(y) - y0;
      if (
        cx + mask.half < 0 ||
        cx - mask.half >= bw ||
        cy + mask.half < 0 ||
        cy - mask.half >= bh
      ) {
        continue;
      }

      for (let k = 0; k < maskLen; k++) {
        const px = cx + dxArr[k]!;
        const py = cy + dyArr[k]!;
        if (px >= 0 && px < bw && py >= 0 && py < bh) {
          exactAccum[py * bw + px]! += wArr[k]!;
        }
      }
    }

    const [red, green, blue] = parseHexRgb(cloud.color);
    const negLogOneMinus = -Math.log(Math.max(Number.EPSILON, 1 - Math.min(0.999999, dotAlpha)));
    const uScale = negLogOneMinus * EXP_LUT_SCALE;
    const ox = x0 - ux0;
    const oy = y0 - uy0;

    for (let row = 0; row < bh; row++) {
      const srcRow = row * bw;
      const premulRow = ((oy + row) * uw + ox) << 2;

      for (let col = 0; col < bw; col++) {
        const coverage = exactAccum[srcRow + col]!;
        if (coverage <= 0) continue;

        const p = premulRow + (col << 2);
        const scaled = coverage * uScale;
        if (scaled >= EXP_LUT_MAX_INDEX) {
          exactPremul[p] = red;
          exactPremul[p + 1] = green;
          exactPremul[p + 2] = blue;
          exactPremul[p + 3] = 1;
          continue;
        }

        const lutIndex = scaled | 0;
        const a0 = EXP_ALPHA_LUT[lutIndex]!;
        const srcA = a0 + (EXP_ALPHA_LUT[lutIndex + 1]! - a0) * (scaled - lutIndex);
        const inv = 1 - srcA;
        exactPremul[p] = red * srcA + exactPremul[p]! * inv;
        exactPremul[p + 1] = green * srcA + exactPremul[p + 1]! * inv;
        exactPremul[p + 2] = blue * srcA + exactPremul[p + 2]! * inv;
        exactPremul[p + 3] = srcA + exactPremul[p + 3]! * inv;
      }
    }
  }

  const pixels = exactImage.data;
  const pixels32 = new Uint32Array(pixels.buffer, pixels.byteOffset, pixels.byteLength >> 2);
  for (let row = 0; row < uh; row++) {
    const premulRow = (row * uw) << 2;
    const dstRow = (uy0 + row) * bufWidth + ux0;

    for (let col = 0; col < uw; col++) {
      const p = premulRow + (col << 2);
      const alpha = exactPremul[p + 3]!;
      if (alpha < 0.5 / 255) {
        pixels32[dstRow + col] = 0;
        continue;
      }

      const pixel = (dstRow + col) << 2;
      const invA = 1 / alpha;
      pixels[pixel] = (exactPremul[p]! * invA + 0.5) | 0;
      pixels[pixel + 1] = (exactPremul[p + 1]! * invA + 0.5) | 0;
      pixels[pixel + 2] = (exactPremul[p + 2]! * invA + 0.5) | 0;
      const alphaByte = (alpha * 255 + 0.5) | 0;
      pixels[pixel + 3] = alphaByte > 255 ? 255 : alphaByte;
    }
  }

  context.save();
  context.imageSmoothingEnabled = Math.abs(exactScale - options.pixelRatio) >= 0.01;
  try {
    scratchContext.putImageData(exactImage, 0, 0, ux0, uy0, uw, uh);
    context.drawImage(
      exactScratch,
      ux0,
      uy0,
      uw,
      uh,
      ux0 / exactScale,
      uy0 / exactScale,
      uw / exactScale,
      uh / exactScale
    );
  } finally {
    context.restore();
    if (typeof scratchContext.clearRect === 'function') {
      scratchContext.clearRect(ux0, uy0, uw, uh);
    }
  }

  return true;
}

function adaptiveDotRadius(clouds: readonly ProjectedRunnerCloud[], scale: number): number {
  const maxRaces = clouds.reduce((acc, cloud) => Math.max(acc, cloud.races), 0);
  const base = maxRaces >= 400 ? 4.6 : maxRaces >= 150 ? 5.2 : DOT_RADIUS;
  return base * scale;
}

function drawStackedDots(
  context: Paint2D,
  ordered: ProjectedRunnerCloud[],
  scale: number,
  options: EnsembleDrawOptions
) {
  const dotRadius = adaptiveDotRadius(ordered, scale);
  if (renderEnsembleWebGL(context, ordered, dotRadius, scale, options)) {
    return;
  }

  const hasSpotlight = ordered.some((cloud) => cloud.hovered);
  let totalExactDots = 0;
  for (const cloud of ordered) {
    if (cloud.races <= 0) continue;
    if (stackedDotOpacity(cloud.races, options.opacityMode) < EXACT_ACCUM_THRESHOLD) {
      totalExactDots += cloud.races;
    }
  }

  const exactScale = exactResolutionScale(
    options.pixelRatio,
    totalExactDots,
    options.width,
    options.height
  );
  const bufWidth = Math.max(1, Math.ceil(options.width * exactScale));
  const bufHeight = Math.max(1, Math.ceil(options.height * exactScale));
  const trailHalfWidth = trailLineWidth(scale) * 0.5 * exactScale;
  const trailPad = Math.ceil(trailHalfWidth * Math.SQRT2) + 2;
  const exactBatch: ExactCloudPrep[] = [];

  const drawDirect = (cloud: ProjectedRunnerCloud, dotAlpha: number) => {
    const dim = hasSpotlight && !cloud.hovered ? 0.16 : 1;
    const effectiveAlpha = dotAlpha * dim;
    if (options.trails) drawRunnerTrails(context, cloud, effectiveAlpha, scale, options);

    context.save();
    context.globalAlpha = effectiveAlpha;
    stampRunnerDots(context, cloud, dotRadius, options);
    context.restore();
  };

  const flushExact = () => {
    if (exactBatch.length === 0) return;

    if (
      !drawExactBatch(
        context,
        exactBatch,
        { bufWidth, bufHeight, exactScale, trailHalfWidth },
        options
      )
    ) {
      for (const item of exactBatch) drawDirect(item.cloud, item.dotAlpha);
    }

    exactBatch.length = 0;
  };

  for (const cloud of ordered) {
    if (cloud.races <= 0) continue;

    const dotAlpha = stackedDotOpacity(cloud.races, options.opacityMode);

    if (dotAlpha < EXACT_ACCUM_THRESHOLD) {
      const mask = options.sprites.getMask(
        cloud.shape,
        dotRadius,
        exactScale,
        STACKED_INTERIOR_ALPHA
      );
      if (mask) {
        const bounds = measureExactBounds({
          cloud,
          mask,
          bufWidth,
          bufHeight,
          exactScale,
          trailPad,
          withTrails: options.trails
        });
        if (bounds) {
          exactBatch.push({ cloud, dotAlpha, mask, ...bounds });
        }

        continue;
      }
    }

    flushExact();
    drawDirect(cloud, dotAlpha);
  }

  flushExact();
}

function blurSeparableRect(
  source: Float32Array,
  scratch: Float32Array,
  gw: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
) {
  for (let y = y0; y <= y1; y++) {
    const row = y * gw;
    for (let x = x0; x <= x1; x++) {
      let sum = 0;
      for (let k = -BLUR_RADIUS; k <= BLUR_RADIUS; k++) {
        const sx = Math.max(x0, Math.min(x1, x + k));
        sum += source[row + sx]! * BLUR_WEIGHTS[k + BLUR_RADIUS]!;
      }

      scratch[row + x] = sum;
    }
  }

  for (let y = y0; y <= y1; y++) {
    const row = y * gw;
    for (let x = x0; x <= x1; x++) {
      let sum = 0;
      for (let k = -BLUR_RADIUS; k <= BLUR_RADIUS; k++) {
        const sy = Math.max(y0, Math.min(y1, y + k));
        sum += scratch[sy * gw + x]! * BLUR_WEIGHTS[k + BLUR_RADIUS]!;
      }

      source[row + x] = sum;
    }
  }
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function drawMedianAnchor(
  context: Paint2D,
  cloud: ProjectedRunnerCloud,
  radius: number,
  options: EnsembleDrawOptions,
  alpha = 1
) {
  const { median } = cloud;
  if (!inBounds(median.x, median.y, options.width, options.height)) return;

  const sprite = options.sprites.get(
    cloud.shape,
    radius,
    cloud.color,
    options.pixelRatio,
    options.medianOutline
  );

  context.save();
  if (alpha < 1) context.globalAlpha = alpha;
  if (sprite) {
    const half = sprite.size / 2;
    context.drawImage(sprite.source, median.x - half, median.y - half, sprite.size, sprite.size);
    context.restore();
    return;
  }

  context.translate(median.x, median.y);
  drawDotShape(context, cloud.shape, radius, cloud.color, { outline: options.medianOutline });
  context.restore();
}

function drawDensityClouds(
  context: Paint2D,
  ordered: ProjectedRunnerCloud[],
  scale: number,
  options: EnsembleDrawOptions
) {
  const medianRadius = MEDIAN_RADIUS * Math.max(0.65, scale);
  const hasSpotlight = ordered.some((cloud) => cloud.hovered);
  if (renderEnsembleWebGL(context, ordered, adaptiveDotRadius(ordered, scale), scale, options)) {
    for (const cloud of ordered) {
      const alpha = hasSpotlight && !cloud.hovered ? 0.24 : 1;
      drawMedianAnchor(context, cloud, medianRadius, options, alpha);
    }

    return;
  }

  const { width, height } = options;
  const gw = Math.max(2, Math.ceil(width / DENSITY_CELL));
  const gh = Math.max(2, Math.ceil(height / DENSITY_CELL));

  const scratch = ensureScratch(densityScratch, gw, gh);
  if (!scratch) {
    drawStackedDots(context, ordered, scale, { ...options, opacityMode: 'boosted' });
    return;
  }

  densityScratch = scratch.canvas;
  const scratchContext = scratch.context;

  const cells = gw * gh;
  if (densityGrid.length !== cells) {
    densityGrid = new Float32Array(cells);
    densityTemp = new Float32Array(cells);
  } else {
    densityGrid.fill(0);
  }

  if (!densityImage || densityImage.width !== gw || densityImage.height !== gh) {
    densityImage = scratchContext.createImageData(gw, gh);
  }

  const pixels = densityImage.data;
  const invCell = 1 / DENSITY_CELL;

  for (const cloud of ordered) {
    if (cloud.races <= 0) continue;

    let minX = gw;
    let minY = gh;
    let maxX = -1;
    let maxY = -1;
    let hits = 0;

    for (let race = 0; race < cloud.races; race++) {
      const gx = cloud.points[race * 2]! * invCell - 0.5;
      const gy = cloud.points[race * 2 + 1]! * invCell - 0.5;
      if (!Number.isFinite(gx) || !Number.isFinite(gy)) continue;

      const x0 = Math.floor(gx);
      const y0 = Math.floor(gy);
      if (x0 < -1 || y0 < -1 || x0 >= gw || y0 >= gh) continue;

      const fx = gx - x0;
      const fy = gy - y0;
      const fx0 = 1 - fx;
      const fy0 = 1 - fy;

      if (x0 >= 0 && y0 >= 0) {
        densityGrid[y0 * gw + x0]! += fx0 * fy0;
        if (x0 < minX) minX = x0;
        if (x0 > maxX) maxX = x0;
        if (y0 < minY) minY = y0;
        if (y0 > maxY) maxY = y0;
        hits++;
      }

      if (x0 + 1 < gw && y0 >= 0) {
        densityGrid[y0 * gw + x0 + 1]! += fx * fy0;
        if (x0 + 1 < minX) minX = x0 + 1;
        if (x0 + 1 > maxX) maxX = x0 + 1;
        if (y0 < minY) minY = y0;
        if (y0 > maxY) maxY = y0;
        hits++;
      }

      if (x0 >= 0 && y0 + 1 < gh) {
        densityGrid[(y0 + 1) * gw + x0]! += fx0 * fy;
        if (x0 < minX) minX = x0;
        if (x0 > maxX) maxX = x0;
        if (y0 + 1 < minY) minY = y0 + 1;
        if (y0 + 1 > maxY) maxY = y0 + 1;
        hits++;
      }

      if (x0 + 1 < gw && y0 + 1 < gh) {
        densityGrid[(y0 + 1) * gw + x0 + 1]! += fx * fy;
        if (x0 + 1 < minX) minX = x0 + 1;
        if (x0 + 1 > maxX) maxX = x0 + 1;
        if (y0 + 1 < minY) minY = y0 + 1;
        if (y0 + 1 > maxY) maxY = y0 + 1;
        hits++;
      }
    }

    if (hits === 0 || minX > maxX || minY > maxY) continue;

    const bx0 = Math.max(0, minX - BLUR_PAD);
    const by0 = Math.max(0, minY - BLUR_PAD);
    const bx1 = Math.min(gw - 1, maxX + BLUR_PAD);
    const by1 = Math.min(gh - 1, maxY + BLUR_PAD);

    for (let pass = 0; pass < BLUR_PASSES; pass++) {
      blurSeparableRect(densityGrid, densityTemp, gw, bx0, by0, bx1, by1);
    }

    let peak = 0;
    for (let y = by0; y <= by1; y++) {
      const row = y * gw;
      for (let x = bx0; x <= bx1; x++) {
        const value = densityGrid[row + x]!;
        if (value > peak) peak = value;
      }
    }

    if (peak > 0) {
      const [red, green, blue] = parseHexRgb(cloud.color);
      const invPeak = 1 / peak;

      for (let y = by0; y <= by1; y++) {
        const yPrev = Math.max(by0, y - 1) * gw;
        const yNext = Math.min(by1, y + 1) * gw;
        const row = y * gw;

        for (let x = bx0; x <= bx1; x++) {
          const index = row + x;
          const norm = densityGrid[index]! * invPeak;
          const pixel = index * 4;

          if (norm < 0.06) {
            pixels[pixel] = 0;
            pixels[pixel + 1] = 0;
            pixels[pixel + 2] = 0;
            pixels[pixel + 3] = 0;
            continue;
          }

          const fill =
            0.16 * smoothstep(0.065, 0.14, norm) +
            0.2 * smoothstep(0.28, 0.36, norm) +
            0.24 * smoothstep(0.58, 0.66, norm);

          const xPrev = Math.max(bx0, x - 1);
          const xNext = Math.min(bx1, x + 1);
          const gx = (densityGrid[row + xNext]! - densityGrid[row + xPrev]!) * 0.5 * invPeak;
          const gy = (densityGrid[yNext + x]! - densityGrid[yPrev + x]!) * 0.5 * invPeak;
          const grad = Math.max(0.025, Math.hypot(gx, gy));

          const outerRing = Math.max(0, 1 - Math.abs(norm - 0.12) / (grad * 1.15)) * 0.24;
          const midRing = Math.max(0, 1 - Math.abs(norm - 0.34) / (grad * 1.1)) * 0.28;
          const coreRing = Math.max(0, 1 - Math.abs(norm - 0.62) / (grad * 1.05)) * 0.26;
          const alpha = Math.min(0.88, fill + outerRing + midRing + coreRing);

          pixels[pixel] = red;
          pixels[pixel + 1] = green;
          pixels[pixel + 2] = blue;
          pixels[pixel + 3] = Math.round(alpha * 255);
        }
      }

      const bw = bx1 - bx0 + 1;
      const bh = by1 - by0 + 1;
      context.save();
      context.imageSmoothingEnabled = true;
      if (options.clipBottom !== undefined && typeof context.clip === 'function') {
        context.beginPath();
        context.rect(0, 0, options.width, options.clipBottom);
        context.clip();
      }
      try {
        scratchContext.putImageData(densityImage, 0, 0, bx0, by0, bw, bh);
        context.drawImage(
          densityScratch,
          bx0,
          by0,
          bw,
          bh,
          bx0 * DENSITY_CELL,
          by0 * DENSITY_CELL,
          bw * DENSITY_CELL,
          bh * DENSITY_CELL
        );
      } finally {
        context.restore();
        if (typeof scratchContext.clearRect === 'function') {
          scratchContext.clearRect(bx0, by0, bw, bh);
        }
      }
    }

    // Clear only this runner's touched rect so the next runner starts cleanly without zeroing the full grid.
    for (let y = by0; y <= by1; y++) {
      densityGrid.fill(0, y * gw + bx0, y * gw + bx1 + 1);
    }
  }

  for (const cloud of ordered) {
    const alpha = hasSpotlight && !cloud.hovered ? 0.24 : 1;
    drawMedianAnchor(context, cloud, medianRadius, options, alpha);
  }
}

function traceSmoothPolyline(context: Paint2D, points: readonly Point2D[], moveFirst = true) {
  if (points.length === 0) return;

  const first = points[0]!;
  if (moveFirst) context.moveTo(first.x, first.y);
  else context.lineTo(first.x, first.y);

  if (points.length === 1) return;
  if (points.length === 2 || typeof context.quadraticCurveTo !== 'function') {
    for (let i = 1; i < points.length; i++) {
      context.lineTo(points[i]!.x, points[i]!.y);
    }

    return;
  }

  for (let i = 1; i < points.length - 1; i++) {
    const curr = points[i]!;
    const next = points[i + 1]!;
    context.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5);
  }

  const last = points[points.length - 1]!;
  context.lineTo(last.x, last.y);
}

function strokePolyline(
  context: Paint2D,
  points: readonly Point2D[],
  color: string,
  lineWidth: number,
  alpha: number,
  smooth = false
) {
  if (points.length < 2) return;

  const first = points[0]!;
  const last = points[points.length - 1]!;
  if (points.length === 2 && Math.hypot(last.x - first.x, last.y - first.y) < 0.5) return;

  context.save();
  context.globalAlpha = alpha;
  context.strokeStyle = color;
  context.lineWidth = lineWidth;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.beginPath();
  if (smooth) {
    traceSmoothPolyline(context, points, true);
  } else {
    context.moveTo(first.x, first.y);
    for (let i = 1; i < points.length; i++) {
      context.lineTo(points[i]!.x, points[i]!.y);
    }
  }

  context.stroke();
  context.restore();
}

function interpolateCurvePoint(points: readonly Point2D[], index: number): Point2D {
  const last = points.length - 1;
  const clamped = Math.max(0, Math.min(last, index));
  const lo = Math.floor(clamped);
  const hi = Math.min(last, lo + 1);
  const frac = clamped - lo;
  const a = points[lo]!;
  const b = points[hi]!;
  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac
  };
}

function bellFillStyle(
  context: Paint2D,
  baseRef: Point2D,
  peakRef: Point2D,
  color: string,
  topAlpha: number,
  bottomAlpha: number
): string | CanvasGradient {
  if (typeof context.createLinearGradient !== 'function') return color;

  const [r, g, b] = parseHexRgb(color);
  const gradient = context.createLinearGradient(peakRef.x, peakRef.y, baseRef.x, baseRef.y);
  gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${topAlpha.toFixed(3)})`);
  gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, ${bottomAlpha.toFixed(3)})`);
  return gradient;
}

function fillBellSlice(
  context: Paint2D,
  baseline: readonly Point2D[],
  ridge: readonly Point2D[],
  fromIndex: number,
  toIndex: number,
  color: string,
  topAlpha: number,
  bottomAlpha: number,
  peakBase: Point2D,
  peakTop: Point2D,
  opacityScale: number
) {
  if (toIndex <= fromIndex + 1e-3 || baseline.length < 2) return;

  const firstInt = Math.ceil(fromIndex);
  const lastInt = Math.floor(toIndex);
  const startBase = interpolateCurvePoint(baseline, fromIndex);
  const endBase = interpolateCurvePoint(baseline, toIndex);
  const startRidge = interpolateCurvePoint(ridge, fromIndex);
  const endRidge = interpolateCurvePoint(ridge, toIndex);

  const ridgeSlice: Point2D[] = [endRidge];
  for (let i = lastInt; i >= firstInt; i--) {
    ridgeSlice.push(ridge[i]!);
  }
  ridgeSlice.push(startRidge);

  const hasGradient = typeof context.createLinearGradient === 'function';

  context.save();
  context.globalAlpha = hasGradient ? opacityScale : topAlpha * opacityScale;
  context.fillStyle = bellFillStyle(context, peakBase, peakTop, color, topAlpha, bottomAlpha);
  context.beginPath();
  context.moveTo(startBase.x, startBase.y);
  for (let i = firstInt; i <= lastInt; i++) {
    context.lineTo(baseline[i]!.x, baseline[i]!.y);
  }
  context.lineTo(endBase.x, endBase.y);
  traceSmoothPolyline(context, ridgeSlice, false);
  context.closePath();
  context.fill();
  context.restore();
}

function drawEndTick(
  context: Paint2D,
  anchor: Point2D,
  normal: Point2D,
  halfLength: number,
  color: string,
  lineWidth: number,
  alpha: number
) {
  strokePolyline(
    context,
    [
      { x: anchor.x - normal.x * halfLength, y: anchor.y - normal.y * halfLength },
      { x: anchor.x + normal.x * halfLength, y: anchor.y + normal.y * halfLength }
    ],
    color,
    lineWidth,
    alpha
  );
}

function drawSpreadBellCurve(
  context: Paint2D,
  cloud: ProjectedRunnerCloud,
  runnerHeight: number,
  strokeScale: number,
  dark: boolean,
  opacityScale: number
): Point2D | undefined {
  const bell = cloud.bellCurve;
  if (!bell || bell.baseline.length < 3 || bell.peak <= 0) return undefined;

  const count = bell.baseline.length;
  const invPeak = 1 / bell.peak;
  const ridge: Point2D[] = new Array(count);
  let peakIdx = 0;
  let maxDensity = -1;

  for (let i = 0; i < count; i++) {
    const density = bell.density[i]!;
    if (density > maxDensity) {
      maxDensity = density;
      peakIdx = i;
    }

    const base = bell.baseline[i]!;
    const normal = bell.normals[i]!;
    const h = runnerHeight * (density * invPeak);
    ridge[i] = { x: base.x + normal.x * h, y: base.y + normal.y * h };
  }

  const peakBase = bell.baseline[peakIdx]!;
  const peakTop = ridge[peakIdx]!;

  // Soft vertical-gradient fill under full bell, plus richer middle-50% (p25 to p75) interquartile core.
  fillBellSlice(
    context,
    bell.baseline,
    ridge,
    0,
    count - 1,
    cloud.color,
    dark ? 0.18 : 0.2,
    dark ? 0.02 : 0.03,
    peakBase,
    peakTop,
    opacityScale
  );
  fillBellSlice(
    context,
    bell.baseline,
    ridge,
    bell.p25Index,
    bell.p75Index,
    cloud.color,
    dark ? 0.34 : 0.36,
    dark ? 0.07 : 0.09,
    peakBase,
    peakTop,
    opacityScale
  );

  // Delicate p25 and p75 hairline guides inside the bell curve.
  const p25Base = interpolateCurvePoint(bell.baseline, bell.p25Index);
  const p25Top = interpolateCurvePoint(ridge, bell.p25Index);
  const p75Base = interpolateCurvePoint(bell.baseline, bell.p75Index);
  const p75Top = interpolateCurvePoint(ridge, bell.p75Index);
  strokePolyline(context, [p25Base, p25Top], cloud.color, 1 * strokeScale, 0.38 * opacityScale);
  strokePolyline(context, [p75Base, p75Top], cloud.color, 1 * strokeScale, 0.38 * opacityScale);

  // Contrast halo beneath the smooth bell ridge keeps overlapping Umas clearly separated.
  const emphasized = Boolean(cloud.hovered || cloud.selected);
  const ridgeWidth = (emphasized ? 2.2 : 1.75) * strokeScale;
  strokePolyline(
    context,
    ridge,
    dark ? 'rgba(10, 20, 14, 0.72)' : 'rgba(255, 255, 255, 0.78)',
    ridgeWidth + 2.2 * strokeScale,
    0.72 * opacityScale,
    true
  );
  strokePolyline(
    context,
    ridge,
    cloud.color,
    ridgeWidth,
    (emphasized ? 0.98 : 0.88) * opacityScale,
    true
  );

  // Vertical median stem and subtle apex dot connecting the baseline marker up to the bell curve.
  const medianBase = interpolateCurvePoint(bell.baseline, bell.medianIndex);
  const medianTop = interpolateCurvePoint(ridge, bell.medianIndex);
  strokePolyline(
    context,
    [medianBase, medianTop],
    cloud.color,
    1.5 * strokeScale,
    0.76 * opacityScale
  );

  context.save();
  context.globalAlpha = 0.95 * opacityScale;
  context.fillStyle = cloud.color;
  context.beginPath();
  context.arc(medianTop.x, medianTop.y, 2.6 * strokeScale, 0, Math.PI * 2);
  context.fill();
  context.restore();

  return peakTop;
}

function shortRunnerName(name: string): string {
  const cleaned = name.replace(/\s*\[[^\]]*]\s*$/, '').trim();
  return cleaned || name;
}

function placePill(
  anchor: Point2D,
  pillW: number,
  pillH: number,
  preferBelow: boolean,
  placed: Box[],
  options: EnsembleDrawOptions
): Box {
  const x = Math.max(6, Math.min(options.width - pillW - 6, anchor.x - pillW / 2));
  const minY = 28;
  const maxY = Math.max(minY, options.height - pillH - 20);
  let y = preferBelow
    ? Math.max(minY, Math.min(maxY, anchor.y + 12))
    : Math.max(minY, Math.min(maxY, anchor.y - pillH - 8));

  for (let pass = 0; pass < 3; pass++) {
    let shifted = false;
    for (const box of placed) {
      const horizOverlap = x < box.x + box.width + 4 && x + pillW + 4 > box.x;
      const vertOverlap = y < box.y + box.height + 3 && y + pillH + 3 > box.y;
      if (horizOverlap && vertOverlap) {
        const up = box.y - pillH - 4;
        const down = box.y + box.height + 4;
        if (preferBelow) {
          y = down <= maxY ? down : Math.max(minY, up);
        } else {
          y = up >= minY ? up : Math.min(maxY, down);
        }

        shifted = true;
      }
    }

    if (!shifted) break;
  }

  const box: Box = { x, y, width: pillW, height: pillH };
  placed.push(box);
  return box;
}

function drawSpreadCallouts(
  context: Paint2D,
  items: ReadonlyArray<{ anchor: Point2D; color: string; text: string }>,
  placed: Box[],
  options: EnsembleDrawOptions
) {
  setFont(context, 600, 10.5, options.fontFamily);
  const paddingX = 6;
  const pillH = 19;

  for (const item of items) {
    const label = fitText(context, item.text, Math.min(220, Math.max(90, options.width - 24)));
    const pillW = textWidth(context, label) + paddingX * 2 + 8;
    const box = placePill(item.anchor, pillW, pillH, false, placed, options);

    fillRoundedRect(context, box, 9.5, options.pillBackground);
    strokeRoundedRect(context, box, 9.5, options.pillBorder);

    context.save();
    context.fillStyle = item.color;
    context.beginPath();
    context.arc(box.x + 7, box.y + pillH / 2, 2.7, 0, Math.PI * 2);
    context.fill();

    context.fillStyle = options.textColor;
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    context.fillText(label, box.x + 13, box.y + pillH / 2 + 0.5);
    context.restore();
  }
}

function drawActiveSkills(
  context: Paint2D,
  ordered: ProjectedRunnerCloud[],
  placed: Box[],
  options: EnsembleDrawOptions
) {
  const hasSpotlight = ordered.some((cloud) => cloud.hovered);
  const showAllVisible = ordered.length <= 3;
  const calloutPalette = {
    dark: options.dark,
    surface1: options.pillBackground,
    fontFamily: options.fontFamily
  };

  for (const cloud of ordered) {
    if (!cloud.activeSkills?.length) continue;
    if (!inBounds(cloud.median.x, cloud.median.y, options.width, options.height)) continue;

    if (hasSpotlight) {
      if (!cloud.hovered) continue;
    } else if (!showAllVisible && !cloud.selected) {
      continue;
    }

    const items = cloud.activeSkills.slice(0, 2);

    for (const skill of items) {
      const pct = Math.round(skill.share * 100) + '%';
      setFont(context, 600, 10, options.fontFamily);
      const callout = {
        kind: 'skill' as const,
        key: String(skill.skillId),
        name: fitText(context, skill.name, 134),
        timer: pct,
        rarity: skill.rarity,
        debuff: skill.debuff
      };

      const width = calloutWidth(context, callout, options.fontFamily);
      const box = placePill(
        cloud.median,
        width,
        SKILL_HEIGHT,
        options.mode === 'spread',
        placed,
        options
      );

      drawSkillCallout(
        context,
        callout,
        { x: box.x, top: box.y, width: box.width },
        calloutPalette
      );
    }
  }
}

function drawSpreadEnvelopes(
  context: Paint2D,
  ordered: ProjectedRunnerCloud[],
  scale: number,
  placed: Box[],
  options: EnsembleDrawOptions
) {
  const strokeScale = Math.max(0.55, scale);
  const hasSpotlight = ordered.some((cloud) => cloud.hovered);
  const spotlightCount = hasSpotlight ? ordered.filter((cloud) => cloud.hovered).length : 0;
  const activeCount = hasSpotlight ? spotlightCount : ordered.length;
  const baseBellHeight =
    (activeCount <= 2 ? 68 : activeCount <= 4 ? 52 : 36) * Math.max(0.55, scale);

  let maxPeak = 0;
  let leadMedianDist = -Infinity;
  for (const cloud of ordered) {
    const peak = cloud.bellCurve?.peak ?? 0;
    if (peak > maxPeak) maxPeak = peak;
    if (cloud.medianDistance !== undefined && cloud.medianDistance > leadMedianDist) {
      leadMedianDist = cloud.medianDistance;
    }
  }

  const callouts: Array<{ anchor: Point2D; color: string; text: string }> = [];
  const showCallouts = hasSpotlight || ordered.length <= 2;

  for (const cloud of ordered) {
    if (cloud.races <= 0) continue;

    const opacityScale = hasSpotlight && !cloud.hovered ? 0.16 : 1;

    strokePolyline(
      context,
      cloud.acrossLane.outerPath ?? [cloud.acrossLane.p10, cloud.acrossLane.p90],
      cloud.color,
      1.6 * strokeScale,
      0.34 * opacityScale
    );
    strokePolyline(
      context,
      cloud.acrossLane.innerPath ?? [cloud.acrossLane.p25, cloud.acrossLane.p75],
      cloud.color,
      3.2 * strokeScale,
      0.56 * opacityScale
    );

    let peakAnchor: Point2D | undefined;
    if (cloud.bellCurve && maxPeak > 0) {
      const relative = Math.sqrt(Math.max(0, cloud.bellCurve.peak / maxPeak));
      let runnerHeight = baseBellHeight * (0.38 + 0.62 * relative);
      const midNormal = cloud.bellCurve.normals[cloud.bellCurve.normals.length >> 1];
      if (midNormal && midNormal.y < -0.5) {
        runnerHeight = Math.min(runnerHeight, Math.max(16, cloud.median.y - 36));
      }

      peakAnchor = drawSpreadBellCurve(
        context,
        cloud,
        runnerHeight,
        strokeScale,
        options.dark,
        opacityScale
      );
    }

    strokePolyline(
      context,
      cloud.alongTrack.outerPath ?? [cloud.alongTrack.p10, cloud.alongTrack.p90],
      cloud.color,
      4 * strokeScale,
      0.36 * opacityScale
    );
    strokePolyline(
      context,
      cloud.alongTrack.innerPath ?? [cloud.alongTrack.p25, cloud.alongTrack.p75],
      cloud.color,
      6.2 * strokeScale,
      0.76 * opacityScale
    );

    // Crisp perpendicular end-caps marking exact p10 and p90 outer bounds.
    const capNormal = cloud.bellCurve?.normals[0] ?? { x: 0, y: -1 };
    const endNormal = cloud.bellCurve?.normals[cloud.bellCurve.normals.length - 1] ?? capNormal;
    drawEndTick(
      context,
      cloud.alongTrack.p10,
      capNormal,
      4.2 * strokeScale,
      cloud.color,
      1.5 * strokeScale,
      0.62 * opacityScale
    );
    drawEndTick(
      context,
      cloud.alongTrack.p90,
      endNormal,
      4.2 * strokeScale,
      cloud.color,
      1.5 * strokeScale,
      0.62 * opacityScale
    );

    if (
      showCallouts &&
      (!hasSpotlight || cloud.hovered) &&
      cloud.medianDistance !== undefined &&
      Number.isFinite(leadMedianDist)
    ) {
      const gapMetres = Math.max(0, leadMedianDist - cloud.medianDistance);
      const gapText =
        gapMetres < 0.25 ? 'Lead' : `-${(gapMetres / METRES_PER_LENGTH).toFixed(1)} L`;
      const halfIqr = (cloud.iqrDistance ?? 0) * 0.5;
      const spreadText = halfIqr >= 0.2 ? ` (±${halfIqr.toFixed(1)}m)` : '';
      const namePrefix = shortRunnerName(cloud.name);
      const metric = ordered.length > 1 ? gapText + spreadText : `±${halfIqr.toFixed(1)}m`;
      callouts.push({
        anchor: peakAnchor ?? cloud.median,
        color: cloud.color,
        text: `${namePrefix}, ${metric}`
      });
    }
  }

  const medianRadius = SPREAD_MEDIAN_RADIUS * Math.max(0.65, scale);
  for (const cloud of ordered) {
    const alpha = hasSpotlight && !cloud.hovered ? 0.24 : 1;
    drawMedianAnchor(context, cloud, medianRadius, options, alpha);
  }

  // Draw compact comparison pills last (at most 2, or hovered runner) so they stay unobstructed.
  if (callouts.length > 0 && callouts.length <= 3) {
    drawSpreadCallouts(context, callouts, placed, options);
  }
}

function drawEmptyNotice(context: Paint2D, options: EnsembleDrawOptions) {
  const message = 'All Umas hidden. Toggle Umas below to compare.';
  setFont(context, 600, 12, options.fontFamily);
  const width = textWidth(context, message) + 24;
  const height = 32;
  const box = {
    x: (options.width - width) / 2,
    y: (options.height - height) / 2,
    width,
    height
  };

  fillRoundedRect(context, box, 8, options.pillBackground);
  strokeRoundedRect(context, box, 8, options.pillBorder);
  context.fillStyle = options.textColor;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(message, options.width / 2, options.height / 2);
}

/**
 * Shared ensemble renderer used by both the race positions stage and the course map overlay.
 */
export function drawEnsembleOverlay(
  context: Paint2D,
  clouds: ProjectedRunnerCloud[],
  options: EnsembleDrawOptions
) {
  if (options.width <= 0 || options.height <= 0) return;

  if (clouds.length === 0) {
    if (options.totalRunners > 0) drawEmptyNotice(context, options);
    return;
  }

  const ordered = [...clouds].sort(
    (a, b) =>
      Number(Boolean(a.hovered)) - Number(Boolean(b.hovered)) ||
      Number(a.selected) - Number(b.selected)
  );
  const scale = Math.max(0.35, Math.min(1.25, options.dotScale ?? 1));
  const placedPills: Box[] = [];

  if (options.mode === 'density') {
    drawDensityClouds(context, ordered, scale, options);
  } else if (options.mode === 'spread') {
    drawSpreadEnvelopes(context, ordered, scale, placedPills, options);
  } else {
    drawStackedDots(context, ordered, scale, options);

    const hasSpotlight = ordered.some((cloud) => cloud.hovered);
    if (options.opacityMode !== 'exact' && (ordered.length <= 3 || hasSpotlight)) {
      const anchorRadius = Math.max(5.5, adaptiveDotRadius(ordered, scale) * 1.15);
      for (const cloud of ordered) {
        if (cloud.races <= 0) continue;
        if (hasSpotlight && !cloud.hovered) continue;
        drawMedianAnchor(context, cloud, anchorRadius, options, 0.96);
      }
    }
  }

  if (ordered.some((cloud) => cloud.activeSkills && cloud.activeSkills.length > 0)) {
    drawActiveSkills(context, ordered, placedPills, options);
  }
}
