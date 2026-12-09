import type { Paint2D } from '../stage/canvas/canvas-paint';

export type EnsembleDisplayMode = 'dots' | 'density' | 'spread';
export type EnsembleOpacityMode = 'exact' | 'boosted';

export type EnsembleDotShape =
  | 'circle'
  | 'diamond'
  | 'ring'
  | 'square'
  | 'triangle'
  | 'cross'
  | 'bullseye'
  | 'triangle-down'
  | 'star'
  | 'hexagon'
  | 'diamond-ring'
  | 'square-ring'
  | 'x-mark'
  | 'pill'
  | 'triangle-ring'
  | 'chevron'
  | 'square-dot'
  | 'double-ring';

export interface EnsembleDotIdentity {
  shape: EnsembleDotShape;
  dark: string;
  light: string;
  label: string;
}

export interface EnsembleDotStyle {
  shape: EnsembleDotShape;
  color: string;
  label: string;
}

/**
 * Eighteen distinct color and shape pairs validated to clear 3:1 contrast on both dark and light
 * turf and dirt track surfaces, plus high contrast on UI chips.
 */
export const ENSEMBLE_DOT_IDENTITIES: readonly EnsembleDotIdentity[] = [
  { shape: 'circle', dark: '#ff6680', light: '#9e0028', label: 'Circle' },
  { shape: 'diamond', dark: '#2ee0ff', light: '#003e6b', label: 'Diamond' },
  { shape: 'ring', dark: '#ffe038', light: '#4f2c00', label: 'Ring' },
  { shape: 'square', dark: '#d48cff', light: '#4c127a', label: 'Square' },
  { shape: 'triangle', dark: '#ff9838', light: '#7d2000', label: 'Triangle' },
  { shape: 'cross', dark: '#ff72e8', light: '#7a005a', label: 'Plus' },
  { shape: 'bullseye', dark: '#3bf5cc', light: '#00493b', label: 'Bullseye' },
  { shape: 'triangle-down', dark: '#f8fafc', light: '#111827', label: 'Down triangle' },
  { shape: 'star', dark: '#7aa8ff', light: '#16298c', label: 'Star' },
  { shape: 'hexagon', dark: '#c8ff3d', light: '#244700', label: 'Hexagon' },
  { shape: 'diamond-ring', dark: '#ff8ea4', light: '#8f0a34', label: 'Hollow diamond' },
  { shape: 'square-ring', dark: '#52ebff', light: '#00475c', label: 'Hollow square' },
  { shape: 'x-mark', dark: '#ffd059', light: '#5c3100', label: 'Cross' },
  { shape: 'pill', dark: '#e0b8ff', light: '#58137d', label: 'Capsule' },
  { shape: 'triangle-ring', dark: '#ffaa5c', light: '#6e2200', label: 'Hollow triangle' },
  { shape: 'chevron', dark: '#8ab8ff', light: '#10347a', label: 'Chevron' },
  { shape: 'square-dot', dark: '#ff88c8', light: '#700842', label: 'Framed dot' },
  { shape: 'double-ring', dark: '#dbe4f0', light: '#243042', label: 'Double ring' }
];

export function ensembleDotStyle(index: number, dark: boolean): EnsembleDotStyle {
  const safe = Number.isFinite(index) ? Math.trunc(index) : 0;
  const count = ENSEMBLE_DOT_IDENTITIES.length;
  const slot = ((safe % count) + count) % count;
  const identity = ENSEMBLE_DOT_IDENTITIES[slot]!;

  return {
    shape: identity.shape,
    color: dark ? identity.dark : identity.light,
    label: identity.label
  };
}

/**
 * Per-dot alpha for stacked races. Exact mode uses `1 / raceCount` (so 100 races = 0.01).
 * Boosted mode scales as `1 / sqrt(raceCount)` so sparse 2D clouds remain legible at high counts.
 */
export function stackedDotOpacity(raceCount: number, mode: EnsembleOpacityMode): number {
  const races = Math.max(1, Math.floor(raceCount));
  if (races <= 1) return 1;
  if (mode === 'exact') return 1 / races;

  return Math.min(0.85, Math.max(0.03, 1 / Math.sqrt(races)));
}

export function formatDotOpacity(alpha: number): string {
  if (alpha >= 0.999) return '1';
  if (alpha >= 0.01) return Number(alpha.toFixed(3)).toString();

  return Number(alpha.toFixed(4)).toString();
}

export function parseHexRgb(hex: string): [number, number, number] {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return [255, 255, 255];

  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16)
  ];
}

function tracePolygon(context: Paint2D, vertices: readonly [number, number][]) {
  context.beginPath();
  vertices.forEach(([x, y], index) => {
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  });
  context.closePath();
}

function paintFilled(context: Paint2D, outlinePad: number, interiorAlpha?: number) {
  if (outlinePad > 0) {
    context.lineWidth = outlinePad * 2;
    context.stroke();
    context.fill();
    return;
  }

  if (interiorAlpha !== undefined && interiorAlpha < 1) {
    const previousAlpha = context.globalAlpha;
    context.globalAlpha = previousAlpha * interiorAlpha;
    context.fill();
    context.globalAlpha = previousAlpha;
    context.stroke();
    return;
  }

  context.fill();
}

function paintStroked(context: Paint2D, width: number, outlinePad: number) {
  context.lineWidth = width + outlinePad * 2;
  context.stroke();
}

function renderShapeGeometry(
  context: Paint2D,
  shape: EnsembleDotShape,
  r: number,
  strokeWidth: number,
  outlinePad: number,
  interiorAlpha?: number
) {
  const rimWidth = Math.max(1.25, r * 0.28);
  const fillShape = () => {
    if (outlinePad === 0 && interiorAlpha !== undefined && interiorAlpha < 1) {
      context.lineWidth = rimWidth;
    }

    paintFilled(context, outlinePad, interiorAlpha);
  };

  switch (shape) {
    case 'circle':
      context.beginPath();
      context.arc(0, 0, r, 0, Math.PI * 2);
      fillShape();
      return;
    case 'diamond':
      tracePolygon(context, [
        [0, -r * 1.15],
        [r * 1.15, 0],
        [0, r * 1.15],
        [-r * 1.15, 0]
      ]);
      fillShape();
      return;
    case 'ring':
      context.beginPath();
      context.arc(0, 0, r * 0.86, 0, Math.PI * 2);
      paintStroked(context, strokeWidth, outlinePad);
      return;
    case 'square':
      context.beginPath();
      context.roundRect(-r * 0.86, -r * 0.86, r * 1.72, r * 1.72, r * 0.25);
      fillShape();
      return;
    case 'triangle':
      tracePolygon(context, [
        [0, -r * 1.12],
        [r * 1.05, r * 0.86],
        [-r * 1.05, r * 0.86]
      ]);
      fillShape();
      return;
    case 'cross': {
      const arm = r * 1.05;
      context.lineCap = 'round';
      context.beginPath();
      context.moveTo(-arm, 0);
      context.lineTo(arm, 0);
      context.moveTo(0, -arm);
      context.lineTo(0, arm);
      paintStroked(context, strokeWidth * 1.1, outlinePad);
      return;
    }
    case 'bullseye':
      context.beginPath();
      context.arc(0, 0, r * 0.9, 0, Math.PI * 2);
      paintStroked(context, strokeWidth * 0.85, outlinePad);
      context.beginPath();
      context.arc(0, 0, r * 0.42, 0, Math.PI * 2);
      fillShape();
      return;
    case 'triangle-down':
      tracePolygon(context, [
        [-r * 1.05, -r * 0.86],
        [r * 1.05, -r * 0.86],
        [0, r * 1.12]
      ]);
      fillShape();
      return;
    case 'star': {
      const outer = r * 1.2;
      const inner = r * 0.44;
      const vertices: [number, number][] = [];
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4 - Math.PI / 2;
        const dist = i % 2 === 0 ? outer : inner;
        vertices.push([Math.cos(angle) * dist, Math.sin(angle) * dist]);
      }

      tracePolygon(context, vertices);
      fillShape();
      return;
    }
    case 'hexagon': {
      const vertices: [number, number][] = Array.from({ length: 6 }, (_, i) => {
        const angle = (i * Math.PI) / 3 - Math.PI / 6;
        return [Math.cos(angle) * r * 1.04, Math.sin(angle) * r * 1.04];
      });
      tracePolygon(context, vertices);
      fillShape();
      return;
    }
    case 'diamond-ring':
      tracePolygon(context, [
        [0, -r * 1.02],
        [r * 1.02, 0],
        [0, r * 1.02],
        [-r * 1.02, 0]
      ]);
      paintStroked(context, strokeWidth * 0.9, outlinePad);
      return;
    case 'square-ring':
      context.beginPath();
      context.roundRect(-r * 0.82, -r * 0.82, r * 1.64, r * 1.64, r * 0.22);
      paintStroked(context, strokeWidth * 0.9, outlinePad);
      return;
    case 'x-mark': {
      const arm = r * 0.82;
      context.lineCap = 'round';
      context.beginPath();
      context.moveTo(-arm, -arm);
      context.lineTo(arm, arm);
      context.moveTo(arm, -arm);
      context.lineTo(-arm, arm);
      paintStroked(context, strokeWidth * 1.1, outlinePad);
      return;
    }
    case 'pill':
      context.beginPath();
      context.roundRect(-r * 1.18, -r * 0.56, r * 2.36, r * 1.12, r * 0.56);
      fillShape();
      return;
    case 'triangle-ring':
      tracePolygon(context, [
        [0, -r * 1.0],
        [r * 0.95, r * 0.78],
        [-r * 0.95, r * 0.78]
      ]);
      paintStroked(context, strokeWidth * 0.9, outlinePad);
      return;
    case 'chevron':
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.beginPath();
      context.moveTo(-r * 0.45, -r * 0.88);
      context.lineTo(r * 0.65, 0);
      context.lineTo(-r * 0.45, r * 0.88);
      paintStroked(context, strokeWidth * 1.08, outlinePad);
      return;
    case 'square-dot':
      context.beginPath();
      context.roundRect(-r * 0.84, -r * 0.84, r * 1.68, r * 1.68, r * 0.2);
      paintStroked(context, strokeWidth * 0.82, outlinePad);
      context.beginPath();
      context.arc(0, 0, r * 0.36, 0, Math.PI * 2);
      fillShape();
      return;
    case 'double-ring':
      context.beginPath();
      context.arc(0, 0, r * 0.96, 0, Math.PI * 2);
      paintStroked(context, strokeWidth * 0.68, outlinePad);
      context.beginPath();
      context.arc(0, 0, r * 0.46, 0, Math.PI * 2);
      paintStroked(context, strokeWidth * 0.68, outlinePad);
      return;
  }
}

export function drawDotShape(
  context: Paint2D,
  shape: EnsembleDotShape,
  radius: number,
  color: string,
  options?: { outline?: string; outlineWidth?: number; interiorAlpha?: number }
) {
  const strokeWidth = Math.max(1.6, radius * 0.38);

  context.save();
  context.lineJoin = 'round';
  context.lineCap = 'butt';

  if (options?.outline) {
    const pad = options.outlineWidth ?? 1.8;
    context.fillStyle = options.outline;
    context.strokeStyle = options.outline;
    renderShapeGeometry(context, shape, radius, strokeWidth, pad);
  }

  context.fillStyle = color;
  context.strokeStyle = color;
  renderShapeGeometry(context, shape, radius, strokeWidth, 0, options?.interiorAlpha);
  context.restore();
}

export interface DotSprite {
  source: HTMLCanvasElement | OffscreenCanvas;
  size: number;
}

/** Sparse non-zero alpha coverage mask for exact floating-point dot accumulation. */
export interface DotMask {
  dx: Int16Array;
  dy: Int16Array;
  weight: Float32Array;
  half: number;
}

function quantizePixelRatio(pixelRatio: number): number {
  const safeRatio = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  return Math.max(1, Math.min(3, Math.round(safeRatio * 2) / 2));
}

/**
 * Pre-renders each runner's dot shape onto a tiny offscreen canvas so hundreds of stacked dots
 * stamp in a single `drawImage` loop without rebuilding paths every frame, and caches sparse alpha
 * masks for exact sub-1% opacity accumulation.
 */
export class DotSpriteCache {
  #entries = new Map<string, DotSprite>();
  #masks = new Map<string, DotMask>();

  get(
    shape: EnsembleDotShape,
    radius: number,
    color: string,
    pixelRatio: number,
    outline?: string,
    interiorAlpha?: number
  ): DotSprite | undefined {
    const scale = quantizePixelRatio(pixelRatio);
    const roundedRadius = Math.round(radius * 4) / 4;
    const fillTag = interiorAlpha !== undefined ? interiorAlpha.toFixed(2) : '1';
    const key = `${shape}|${roundedRadius}|${color}|${scale}|${outline ?? ''}|${fillTag}`;
    const cached = this.#entries.get(key);
    if (cached) return cached;

    const size = Math.ceil(roundedRadius * 3.8);
    const backing = Math.ceil(size * scale);
    const canvas = createScratchCanvas(backing, backing);
    const ctx = canvas?.getContext('2d') as Paint2D | null;
    if (!canvas || !ctx) return undefined;

    ctx.setTransform(scale, 0, 0, scale, (size * scale) / 2, (size * scale) / 2);
    drawDotShape(
      ctx,
      shape,
      roundedRadius,
      color,
      outline || interiorAlpha !== undefined ? { outline, interiorAlpha } : undefined
    );

    const sprite: DotSprite = { source: canvas, size };
    if (this.#entries.size > 160) this.#entries.clear();
    this.#entries.set(key, sprite);
    return sprite;
  }

  getMask(
    shape: EnsembleDotShape,
    radius: number,
    pixelRatio = 1,
    interiorAlpha?: number
  ): DotMask | undefined {
    const scale = quantizePixelRatio(pixelRatio);
    const roundedRadius = Math.round(radius * 4) / 4;
    const fillTag = interiorAlpha !== undefined ? interiorAlpha.toFixed(2) : '1';
    const key = `${shape}|${roundedRadius}|${scale}|${fillTag}`;
    const cached = this.#masks.get(key);
    if (cached) return cached;

    const size = Math.max(4, Math.ceil(roundedRadius * 3.8 * scale));
    const oddSize = size % 2 === 0 ? size + 1 : size;
    const half = (oddSize - 1) >> 1;
    const canvas = createScratchCanvas(oddSize, oddSize);
    const ctx = canvas?.getContext('2d') as CanvasRenderingContext2D | null;
    if (!canvas || !ctx || typeof ctx.getImageData !== 'function') return undefined;

    ctx.setTransform(scale, 0, 0, scale, half + 0.5, half + 0.5);
    drawDotShape(
      ctx as unknown as Paint2D,
      shape,
      roundedRadius,
      '#ffffff',
      interiorAlpha !== undefined ? { interiorAlpha } : undefined
    );

    const pixels = ctx.getImageData(0, 0, oddSize, oddSize).data;
    const xs: number[] = [];
    const ys: number[] = [];
    const weights: number[] = [];

    for (let y = 0; y < oddSize; y++) {
      for (let x = 0; x < oddSize; x++) {
        const alpha = pixels[(y * oddSize + x) * 4 + 3] ?? 0;
        if (alpha === 0) continue;

        xs.push(x - half);
        ys.push(y - half);
        weights.push(alpha / 255);
      }
    }

    if (weights.length === 0) return undefined;

    const mask: DotMask = {
      dx: Int16Array.from(xs),
      dy: Int16Array.from(ys),
      weight: Float32Array.from(weights),
      half
    };

    if (this.#masks.size > 96) this.#masks.clear();
    this.#masks.set(key, mask);
    return mask;
  }

  clear() {
    this.#entries.clear();
    this.#masks.clear();
  }
}

export function createScratchCanvas(
  width: number,
  height: number
): HTMLCanvasElement | OffscreenCanvas | undefined {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
  if (typeof document !== 'undefined') {
    const element = document.createElement('canvas');
    element.width = width;
    element.height = height;
    return element;
  }

  return undefined;
}
