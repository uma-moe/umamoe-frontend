import { LABEL_ROW, SECTION_RIBBON, SLOPE_RIBBON } from '../../course-ribbons';
import { OPEN_DOOR_RADIANS } from '../../replay-gate';
import {
  BANDS_BOTTOM,
  START_LINE_INSET,
  type CourseScene,
  type StageGate,
  type StageGeometry
} from '../position-scene';
import {
  brighten,
  fillRoundedRect,
  setFont,
  textWidth,
  type Paint2D,
  type TextShadow
} from './canvas-paint';
import { createScratchCanvas } from '../../ensemble/ensemble-dots';
import type { StagePalette } from './stage-palette';

const RIBBON_TEXT = '#10161d';
const FINISH_SQUARE = 5;
const FINISH_LIGHT = '#f5f5f5';
const FINISH_DARK = '#151515';
// Course colours are pale on the light theme's grass.
const LIGHT_START_LINE_BRIGHTNESS = 0.62;

export function labelShadow(palette: StagePalette): TextShadow {
  return palette.dark
    ? { color: 'rgba(0, 0, 0, 0.45)', offsetY: 1, blur: 2 }
    : { color: 'rgba(255, 255, 255, 0.5)', offsetY: 1, blur: 1 };
}

// Thin lines sit on half pixels so they render sharp instead of smeared across two.
const crisp = (value: number) => Math.round(value) + 0.5;

function verticalLine(context: Paint2D, x: number, top: number, bottom: number) {
  context.moveTo(x, top);
  context.lineTo(x, bottom);
}

function drawGround(
  context: Paint2D,
  scene: CourseScene,
  { size, railY }: StageGeometry,
  palette: StagePalette
) {
  context.fillStyle = palette.trackSurface;
  context.fillRect(0, 0, size.width, size.height);
  context.fillStyle = palette.trackInfield;
  context.fillRect(0, railY, size.width, size.height - railY);

  context.fillStyle = palette.trackStripe;
  for (const stripe of scene.stripes) context.fillRect(stripe.x, 0, stripe.width, railY);

  context.globalAlpha = 0.45;
  context.strokeStyle = palette.trackMarking;
  context.lineWidth = 1;
  context.beginPath();
  for (const y of scene.laneGuides) {
    context.moveTo(0, crisp(y));
    context.lineTo(size.width, crisp(y));
  }
  context.stroke();

  context.globalAlpha = 0.16;
  for (const zone of scene.keepZones) {
    context.fillStyle = zone.color;
    context.fillRect(zone.x, BANDS_BOTTOM, zone.width, railY - BANDS_BOTTOM);
  }

  context.globalAlpha = 0.9;
  for (const band of scene.sectionBands) {
    context.fillStyle = band.color;
    context.fillRect(band.x, 0, band.width, SECTION_RIBBON);
  }
  for (const band of scene.slopeBands) {
    context.fillStyle = band.color;
    context.fillRect(band.x, SECTION_RIBBON, band.width, SLOPE_RIBBON);
  }
  context.globalAlpha = 1;
}

function drawStartLines(
  context: Paint2D,
  scene: CourseScene,
  { railY }: StageGeometry,
  palette: StagePalette
) {
  context.save();
  context.lineWidth = 2.5;
  context.lineCap = 'round';
  context.setLineDash([0, 7]);
  context.globalAlpha = palette.dark ? 0.85 : 1;
  for (const line of scene.startLines) {
    const color = line.color ?? palette.trackInk;
    context.strokeStyle = palette.dark ? color : brighten(color, LIGHT_START_LINE_BRIGHTNESS);
    context.beginPath();
    verticalLine(
      context,
      Math.round(line.x),
      BANDS_BOTTOM + START_LINE_INSET,
      railY - START_LINE_INSET
    );
    context.stroke();
  }
  context.restore();
}

function drawRail(
  context: Paint2D,
  scene: CourseScene,
  { size, railY }: StageGeometry,
  palette: StagePalette
) {
  context.strokeStyle = palette.trackRail;

  context.globalAlpha = 0.6;
  context.lineWidth = 2;
  context.beginPath();
  for (const x of scene.boundaries) verticalLine(context, x, 0, railY);
  context.stroke();

  context.globalAlpha = 0.7;
  context.lineWidth = 1;
  context.beginPath();
  for (const x of scene.posts) verticalLine(context, crisp(x), railY - 6, railY);
  context.stroke();
  context.globalAlpha = 1;

  context.strokeStyle = palette.trackPole;
  context.lineWidth = 3;
  context.beginPath();
  for (const x of scene.poles) verticalLine(context, x, railY - 14, railY + 2);
  context.stroke();

  context.strokeStyle = palette.trackRail;
  context.beginPath();
  context.moveTo(0, Math.round(railY) + 0.5);
  context.lineTo(size.width, Math.round(railY) + 0.5);
  context.stroke();
}

const GATE_BEAM = 6;
const GATE_FRAME = 3;
const GATE_PAD = 12;

interface GateSpriteCache {
  key: string;
  canvas: HTMLCanvasElement | OffscreenCanvas;
  logicalWidth: number;
  logicalHeight: number;
  originX: number;
  originY: number;
}

let gateSpriteCache: GateSpriteCache | undefined;

function renderGateGeometry(
  context: Paint2D,
  stalls: StageGate['stalls'],
  front: number,
  depth: number,
  open: boolean,
  font: string
) {
  const back = front - depth;
  const top = stalls[0]?.from ?? 0;
  const bottom = stalls.at(-1)?.to ?? 0;

  context.globalAlpha = 0.92;
  fillRoundedRect(
    context,
    {
      x: back - GATE_FRAME,
      y: top - GATE_FRAME,
      width: depth + GATE_FRAME * 2,
      height: bottom - top + GATE_FRAME * 2
    },
    4,
    '#262d33'
  );
  context.globalAlpha = 1;

  // Batch all stall interiors into a single path fill.
  context.fillStyle = '#3a434b';
  context.beginPath();
  for (const stall of stalls) {
    context.roundRect(
      back + GATE_BEAM / 2,
      stall.from + 1.5,
      depth - GATE_BEAM,
      Math.max(0, stall.to - stall.from - 3),
      2
    );
  }
  context.fill();

  context.strokeStyle = '#aeb8c1';
  context.lineWidth = 1.5;
  context.beginPath();
  for (let i = 1; i < stalls.length; i++) {
    const stall = stalls[i]!;
    context.moveTo(back + GATE_BEAM / 2, stall.from);
    context.lineTo(front - GATE_BEAM / 2, stall.from);
  }
  context.stroke();

  if (open) {
    const hinge = front + GATE_BEAM / 2;
    const sinOpen = Math.sin(OPEN_DOOR_RADIANS);
    const cosOpen = Math.cos(OPEN_DOOR_RADIANS);
    context.strokeStyle = '#e4e9ed';
    context.lineWidth = 2.5;
    context.lineCap = 'round';
    context.beginPath();
    for (const stall of stalls) {
      const length = (stall.to - stall.from) / 2 - 2;
      const reach = length * sinOpen;
      const drop = length * cosOpen;
      context.moveTo(hinge, stall.from + 2);
      context.lineTo(hinge + reach, stall.from + 2 + drop);
      context.moveTo(hinge, stall.to - 2);
      context.lineTo(hinge + reach, stall.to - 2 - drop);
    }
    context.stroke();
    context.lineCap = 'butt';
  }

  for (const beam of [back, front]) {
    fillRoundedRect(
      context,
      {
        x: beam - GATE_BEAM / 2,
        y: top - GATE_FRAME - 2,
        width: GATE_BEAM,
        height: bottom - top + (GATE_FRAME + 2) * 2
      },
      GATE_BEAM / 2,
      '#e4e9ed'
    );
    context.strokeStyle = '#1d2329';
    context.lineWidth = 1;
    context.stroke();
  }

  // Batch all gate-number badges into one fill before drawing numbers.
  context.fillStyle = '#1d2329';
  context.beginPath();
  for (const stall of stalls) {
    context.roundRect(back - 6, stall.centre - 6, 12, 12, 2);
  }
  context.fill();

  setFont(context, 700, 8.5, font);
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';
  context.fillStyle = '#f2f4f6';
  for (const stall of stalls) {
    context.fillText(String(stall.gate), back, stall.centre + 3);
  }
}

// Each stall closes with two leaves hinged on its partitions, hidden under the front beam.
// Cached as an offscreen sprite so scrolling past the gate costs a single drawImage instead of 40 paths/texts.
function drawGate(context: Paint2D, { stalls, front, depth, open }: StageGate, font: string) {
  if (stalls.length === 0) return;

  const back = front - depth;
  const top = stalls[0]!.from;
  const bottom = stalls[stalls.length - 1]!.to;
  const scale = Math.max(1, Math.min(2, context.getTransform?.()?.a || 1));

  let maxDoorReach = 0;
  if (open) {
    const sinOpen = Math.sin(OPEN_DOOR_RADIANS);
    for (const stall of stalls) {
      const reach = Math.max(0, (stall.to - stall.from) / 2 - 2) * sinOpen;
      if (reach > maxDoorReach) maxDoorReach = reach;
    }
  }

  const originX = GATE_PAD;
  const originY = GATE_PAD;
  const logicalWidth = Math.ceil(depth + maxDoorReach + GATE_BEAM + GATE_PAD * 2);
  const logicalHeight = Math.ceil(bottom - top + GATE_PAD * 2);

  let key = `${depth.toFixed(1)}|${open ? 1 : 0}|${scale.toFixed(2)}|${font}|${stalls.length}`;
  for (const stall of stalls) {
    key += `:${stall.gate},${(stall.from - top).toFixed(1)},${(stall.to - top).toFixed(1)}`;
  }

  if (!gateSpriteCache || gateSpriteCache.key !== key) {
    const bw = Math.max(1, Math.ceil(logicalWidth * scale));
    const bh = Math.max(1, Math.ceil(logicalHeight * scale));
    const scratch = createScratchCanvas(bw, bh);
    const scratchCtx = scratch?.getContext('2d') as Paint2D | null;
    if (scratch && scratchCtx) {
      scratchCtx.setTransform(scale, 0, 0, scale, 0, 0);
      scratchCtx.clearRect(0, 0, logicalWidth, logicalHeight);
      const localStalls = stalls.map((stall) => ({
        gate: stall.gate,
        from: stall.from - top + originY,
        to: stall.to - top + originY,
        centre: stall.centre - top + originY
      }));
      renderGateGeometry(scratchCtx, localStalls, originX + depth, depth, open, font);
      gateSpriteCache = { key, canvas: scratch, logicalWidth, logicalHeight, originX, originY };
    } else {
      renderGateGeometry(context, stalls, front, depth, open, font);
      return;
    }
  }

  context.drawImage(
    gateSpriteCache.canvas,
    back - gateSpriteCache.originX,
    top - gateSpriteCache.originY,
    gateSpriteCache.logicalWidth,
    gateSpriteCache.logicalHeight
  );
}

function drawFinishLine(context: Paint2D, x: number, railY: number) {
  const left = x - FINISH_SQUARE;
  context.save();
  context.beginPath();
  context.rect(left, 0, FINISH_SQUARE * 2, railY);
  context.clip();

  // The checks repeat a 10px tile: light at top right and bottom left, dark in the others.
  for (let top = 0, row = 0; top < railY; top += FINISH_SQUARE, row++) {
    context.fillStyle = row % 2 === 0 ? FINISH_DARK : FINISH_LIGHT;
    context.fillRect(left, top, FINISH_SQUARE, FINISH_SQUARE);
    context.fillStyle = row % 2 === 0 ? FINISH_LIGHT : FINISH_DARK;
    context.fillRect(left + FINISH_SQUARE, top, FINISH_SQUARE, FINISH_SQUARE);
  }
  context.restore();
}

interface LaneLabelsSpriteCache {
  key: string;
  canvas: HTMLCanvasElement | OffscreenCanvas;
  logicalWidth: number;
  logicalHeight: number;
}

let laneLabelsSpriteCache: LaneLabelsSpriteCache | undefined;

function drawLaneLabelsCached(
  context: Paint2D,
  scene: CourseScene,
  palette: StagePalette,
  height: number
) {
  if (scene.laneLabels.length === 0) return;

  const scale = Math.max(1, Math.min(2, context.getTransform?.()?.a || 1));
  const shadow = labelShadow(palette);
  let key = `${height.toFixed(0)}|${scale.toFixed(2)}|${palette.trackInk}|${shadow.color}|${palette.fontFamily}`;
  for (const label of scene.laneLabels) {
    key += `:${label.text}@${label.y.toFixed(1)}`;
  }

  if (!laneLabelsSpriteCache || laneLabelsSpriteCache.key !== key) {
    const logicalWidth = 56;
    const logicalHeight = Math.max(1, Math.ceil(height));
    const scratch = createScratchCanvas(
      Math.max(1, Math.ceil(logicalWidth * scale)),
      Math.max(1, Math.ceil(logicalHeight * scale))
    );
    const scratchCtx = scratch?.getContext('2d') as Paint2D | null;
    if (scratch && scratchCtx) {
      scratchCtx.setTransform(scale, 0, 0, scale, 0, 0);
      scratchCtx.clearRect(0, 0, logicalWidth, logicalHeight);
      setFont(scratchCtx, 400, 9, palette.fontFamily);
      scratchCtx.textAlign = 'left';
      scratchCtx.textBaseline = 'bottom';
      scratchCtx.globalAlpha = 0.8;
      scratchCtx.fillStyle = shadow.color;
      for (const label of scene.laneLabels) {
        scratchCtx.fillText(label.text, 6, label.y - 1 + shadow.offsetY);
      }
      scratchCtx.fillStyle = palette.trackInk;
      for (const label of scene.laneLabels) {
        scratchCtx.fillText(label.text, 6, label.y - 1);
      }
      laneLabelsSpriteCache = { key, canvas: scratch, logicalWidth, logicalHeight };
    } else {
      laneLabelsSpriteCache = undefined;
    }
  }

  if (laneLabelsSpriteCache) {
    context.drawImage(
      laneLabelsSpriteCache.canvas,
      0,
      0,
      laneLabelsSpriteCache.logicalWidth,
      laneLabelsSpriteCache.logicalHeight
    );
    return;
  }

  setFont(context, 400, 9, palette.fontFamily);
  context.textAlign = 'left';
  context.textBaseline = 'bottom';
  context.globalAlpha = 0.8;
  context.fillStyle = shadow.color;
  for (const label of scene.laneLabels) {
    context.fillText(label.text, 6, label.y - 1 + shadow.offsetY);
  }
  context.fillStyle = palette.trackInk;
  for (const label of scene.laneLabels) context.fillText(label.text, 6, label.y - 1);
  context.globalAlpha = 1;
}

/** Draws all course, axis, and ribbon labels grouped by font so `context.font` switches at most 3x per frame. */
function drawAllCourseText(
  context: Paint2D,
  scene: CourseScene,
  geometry: StageGeometry,
  palette: StagePalette
) {
  const font = palette.fontFamily;
  const middle = LABEL_ROW + 6;
  const shadow = labelShadow(palette);
  context.textBaseline = 'middle';

  // Section bars (no text).
  for (const label of scene.labels) {
    if (label.kind === 'section') {
      context.fillStyle = label.color ?? palette.trackInk;
      context.fillRect(label.x, LABEL_ROW, 2, 12);
    }
  }

  let hasPhase = false;
  let hasBold = false;
  for (const label of scene.labels) {
    if (label.kind === 'phase') hasPhase = true;
    else hasBold = true;
  }

  // Font group 1: 600 10px (section + boundary course labels).
  if (hasBold) {
    setFont(context, 600, 10, font);
    context.textAlign = 'left';
    context.fillStyle = shadow.color;
    for (const label of scene.labels) {
      if (label.kind === 'phase') continue;
      context.fillText(
        label.text,
        label.x + (label.kind === 'section' ? 6 : 4),
        middle + shadow.offsetY
      );
    }
    for (const label of scene.labels) {
      if (label.kind === 'phase') continue;
      context.fillStyle = label.kind === 'boundary' ? palette.trackRail : palette.trackInk;
      context.fillText(label.text, label.x + (label.kind === 'section' ? 6 : 4), middle);
    }
  }

  // Font group 2: 400 10px (phase labels + bottom distance ticks combined under one font switch).
  if (hasPhase || scene.distanceLabels.length > 0) {
    setFont(context, 400, 10, font);
    if (hasPhase) {
      context.textAlign = 'left';
      context.fillStyle = shadow.color;
      for (const label of scene.labels) {
        if (label.kind !== 'phase') continue;
        context.fillText(label.text, label.x + 4, middle + shadow.offsetY);
      }
      context.fillStyle = palette.trackInk;
      for (const label of scene.labels) {
        if (label.kind !== 'phase') continue;
        context.fillText(label.text, label.x + 4, middle);
      }
    }

    if (scene.distanceLabels.length > 0) {
      context.fillStyle = palette.trackInk;
      context.textAlign = 'center';
      for (const label of scene.distanceLabels) context.fillText(label.text, label.x, label.y);
    }
  }

  // Font group 3: 700 9px (position-keep zone badges + sticky ribbon names combined under one font switch).
  if (scene.keepZones.length > 0 || scene.stickyNames.length > 0) {
    setFont(context, 700, 9, font);
    context.textAlign = 'left';
    for (const zone of scene.keepZones) {
      const width = textWidth(context, zone.label) + 8;
      fillRoundedRect(
        context,
        { x: zone.x + 2, y: zone.labelTop, width, height: 12 },
        3,
        zone.color
      );
      context.fillStyle = RIBBON_TEXT;
      context.fillText(zone.label, zone.x + 6, zone.labelTop + 6);
    }

    if (scene.stickyNames.length > 0) {
      context.fillStyle = RIBBON_TEXT;
      for (const name of scene.stickyNames) {
        const y = name.kind === 'section' ? 7 : SECTION_RIBBON + 6;
        context.fillText(name.text, name.x, y);
      }
    }
  }

  drawLaneLabelsCached(context, scene, palette, geometry.railY);
}

/** The track, its markings and labels, beneath the runners. */
export function drawCourse(
  context: Paint2D,
  scene: CourseScene,
  geometry: StageGeometry,
  palette: StagePalette
) {
  drawGround(context, scene, geometry, palette);
  drawStartLines(context, scene, geometry, palette);
  drawRail(context, scene, geometry, palette);
  if (scene.gate) drawGate(context, scene.gate, palette.fontFamily);
  if (scene.finishX !== undefined) drawFinishLine(context, scene.finishX, geometry.railY);
  drawAllCourseText(context, scene, geometry, palette);
}
