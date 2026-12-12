import type { MinimapScene } from '../minimap-scene';
import { createScratchCanvas } from '../../ensemble/ensemble-dots';
import {
  applyShadow,
  clearShadow,
  fillRoundedRect,
  strokeRoundedRect,
  type Paint2D
} from './canvas-paint';
import type { StagePalette } from './stage-palette';

const FRAME = 5;
const SHADOW_PAD = 12;

interface MinimapBaseCache {
  key: string;
  canvas: HTMLCanvasElement | OffscreenCanvas;
  logicalWidth: number;
  logicalHeight: number;
}

let minimapBaseCache: MinimapBaseCache | undefined;

function tracePolyline(
  context: Paint2D,
  points: { x: number; y: number }[],
  originX: number,
  originY: number,
  boundsX: number,
  boundsY: number,
  scale: number
) {
  context.beginPath();
  for (let index = 0; index < points.length; index++) {
    const point = points[index]!;
    const x = originX + FRAME + (point.x - boundsX) * scale;
    const y = originY + FRAME + (point.y - boundsY) * scale;
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
}

/** Strokes keep their width whatever the course's scale, as the overview's SVG drew them. */
export function drawMinimap(context: Paint2D, scene: MinimapScene, palette: StagePalette) {
  const { box, bounds } = scene;
  const scale = (box.width - FRAME * 2) / bounds.width;
  const dpr = Math.max(1, Math.min(2, context.getTransform?.().a || 1));
  const firstPt = scene.course[0];
  const lastPt = scene.course[scene.course.length - 1];
  const cacheKey = `${box.width.toFixed(1)}|${box.height.toFixed(1)}|${bounds.x.toFixed(1)}|${bounds.y.toFixed(1)}|${bounds.width.toFixed(1)}|${scene.course.length}|${firstPt?.x.toFixed(1) ?? 0}|${lastPt?.x.toFixed(1) ?? 0}|${dpr.toFixed(2)}|${palette.minimapBackground}|${palette.borderSubtle}|${palette.borderPrimary}`;

  // Cache static card, soft shadow, border, and full course loop so playback skips per-frame shadowBlur.
  if (!minimapBaseCache || minimapBaseCache.key !== cacheKey) {
    const logicalWidth = Math.ceil(box.width + SHADOW_PAD * 2);
    const logicalHeight = Math.ceil(box.height + SHADOW_PAD * 2);
    const scratch = createScratchCanvas(
      Math.max(1, Math.ceil(logicalWidth * dpr)),
      Math.max(1, Math.ceil(logicalHeight * dpr))
    );
    const scratchCtx = scratch?.getContext('2d') as Paint2D | null;
    if (scratch && scratchCtx) {
      scratchCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      scratchCtx.clearRect(0, 0, logicalWidth, logicalHeight);
      const localBox = { x: SHADOW_PAD, y: SHADOW_PAD, width: box.width, height: box.height };
      applyShadow(scratchCtx, { color: 'rgba(0, 0, 0, 0.25)', offsetY: 2, blur: 8 });
      fillRoundedRect(scratchCtx, localBox, 6, palette.minimapBackground);
      clearShadow(scratchCtx);
      strokeRoundedRect(scratchCtx, localBox, 6, palette.borderSubtle);

      scratchCtx.lineJoin = 'round';
      scratchCtx.lineCap = 'butt';
      scratchCtx.strokeStyle = palette.borderPrimary;
      scratchCtx.lineWidth = 3;
      tracePolyline(scratchCtx, scene.course, SHADOW_PAD, SHADOW_PAD, bounds.x, bounds.y, scale);
      scratchCtx.stroke();

      minimapBaseCache = { key: cacheKey, canvas: scratch, logicalWidth, logicalHeight };
    } else {
      minimapBaseCache = undefined;
    }
  }

  if (minimapBaseCache) {
    context.drawImage(
      minimapBaseCache.canvas,
      box.x - SHADOW_PAD,
      box.y - SHADOW_PAD,
      minimapBaseCache.logicalWidth,
      minimapBaseCache.logicalHeight
    );
  } else {
    applyShadow(context, { color: 'rgba(0, 0, 0, 0.25)', offsetY: 2, blur: 8 });
    fillRoundedRect(context, box, 6, palette.minimapBackground);
    clearShadow(context);
    strokeRoundedRect(context, box, 6, palette.borderSubtle);

    context.lineJoin = 'round';
    context.lineCap = 'butt';
    context.strokeStyle = palette.borderPrimary;
    context.lineWidth = 3;
    tracePolyline(context, scene.course, box.x, box.y, bounds.x, bounds.y, scale);
    context.stroke();
  }

  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.strokeStyle = palette.accentPrimary;
  context.lineWidth = 6;
  tracePolyline(context, scene.inView, box.x, box.y, bounds.x, bounds.y, scale);
  context.stroke();
  context.lineCap = 'butt';

  for (const dot of scene.dots) {
    const x = box.x + FRAME + (dot.x - bounds.x) * scale;
    const y = box.y + FRAME + (dot.y - bounds.y) * scale;
    context.fillStyle = dot.color;
    context.beginPath();
    context.arc(x, y, (dot.selected ? 9 : 6) * scale, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = dot.selected ? palette.textPrimary : palette.surface1;
    context.lineWidth = dot.selected ? 2 : 1;
    context.stroke();
  }
}
