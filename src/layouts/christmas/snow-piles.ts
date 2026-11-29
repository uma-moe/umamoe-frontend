export type SnowSurfaceKind = 'hero-card' | 'panel' | 'compact-card' | 'strip';

export interface SnowPileOptions {
  maxHeight: number;
  kind?: SnowSurfaceKind;
  cornerRadius?: number;
  inset?: number;
  allowIcicles?: boolean;
}

export interface SnowPuffSpawn {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  glint?: boolean;
}

export interface SnowIcicle {
  pos: number;
  length: number;
  width: number;
}

export interface SnowPile {
  heights: Float32Array;
  baseHeights: Float32Array;
  droops: Float32Array;
  kind: SnowSurfaceKind;
  cornerRadius: number;
  inset: number;
  seed: number;
  hovered: boolean;
  shakeCooldown: number;
  glintPhase: number;
  icicles: SnowIcicle[];
  lastLeft: number;
  lastTop: number;
  lastWidth: number;
}

function seededNoise(seed: number, index: number): number {
  const value = Math.sin(seed * 127.1 + index * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

/** Smoothly tapers snow near rounded card ends; full-width strips flow gently edge-to-edge. */
function edgeEnvelope(t: number, kind: SnowSurfaceKind): number {
  if (kind === 'strip') return 1;
  const edge = Math.min(t, 1 - t) / 0.085;
  if (edge >= 1) return 1;
  return edge * edge * (3 - 2 * edge);
}

/** Follows the card's actual rounded top border so snow hugs corners instead of bridging flat. */
function cornerDropAt(x: number, left: number, width: number, radius: number): number {
  if (radius <= 0) return 0;
  const right = left + width;
  const fromLeft = x - left;
  const fromRight = right - x;
  const dist = Math.min(fromLeft, fromRight);
  if (dist >= radius) return 0;
  const clamped = Math.max(0, radius - dist);
  return radius - Math.sqrt(Math.max(0, radius * radius - clamped * clamped));
}

function columnsForKind(kind: SnowSurfaceKind): number {
  if (kind === 'strip') return 56;
  if (kind === 'panel') return 42;
  return 36;
}

export function createSnowPile(
  seed: number,
  maxHeightOrOptions: number | SnowPileOptions
): SnowPile {
  const options: SnowPileOptions =
    typeof maxHeightOrOptions === 'number'
      ? { maxHeight: maxHeightOrOptions, kind: 'hero-card' }
      : maxHeightOrOptions;

  const kind: SnowSurfaceKind = options.kind ?? 'hero-card';
  const maxHeight = options.maxHeight;
  const cols = columnsForKind(kind);
  const cornerRadius =
    options.cornerRadius ?? (kind === 'strip' ? 0 : kind === 'hero-card' ? 12 : 10);
  const inset = options.inset ?? (kind === 'strip' ? -2 : 5);
  const allowIcicles = options.allowIcicles ?? (kind === 'hero-card' || kind === 'panel');

  const heights = new Float32Array(cols);
  const baseHeights = new Float32Array(cols);
  const droops = new Float32Array(cols);

  if (kind === 'strip') {
    // Full-width rolling winter snowbank across stats bars and footers.
    const crestA = 0.14 + seededNoise(seed, 1) * 0.16;
    const crestB = 0.44 + seededNoise(seed, 2) * 0.14;
    const crestC = 0.74 + seededNoise(seed, 3) * 0.16;

    for (let col = 0; col < cols; col++) {
      const t = col / (cols - 1);
      const hillA = Math.exp(-Math.pow((t - crestA) / 0.14, 2)) * 0.42;
      const hillB = Math.exp(-Math.pow((t - crestB) / 0.16, 2)) * 0.36;
      const hillC = Math.exp(-Math.pow((t - crestC) / 0.14, 2)) * 0.4;
      const baseRoll = 0.24 + 0.08 * Math.sin(t * Math.PI * 5 + seed * 1.7);
      const clamped = Math.min(maxHeight * 0.72, (baseRoll + hillA + hillB + hillC) * maxHeight);
      heights[col] = clamped;
      baseHeights[col] = clamped;

      const wave = 0.5 + 0.5 * Math.sin(t * Math.PI * 9 + seed * 2.3);
      droops[col] = 1 + wave * 1.8;
    }

    return {
      heights,
      baseHeights,
      droops,
      kind,
      cornerRadius,
      inset,
      seed,
      hovered: false,
      shakeCooldown: 0,
      glintPhase: seededNoise(seed, 21) * Math.PI * 2,
      icicles: [],
      lastLeft: 0,
      lastTop: 0,
      lastWidth: 0
    };
  }

  // Give each card an asymmetric, organic winter silhouette (heavy shoulder + soft secondary puff).
  const biasLeft = seed % 2 === 1;
  const mainPeak = biasLeft
    ? 0.16 + seededNoise(seed, 1) * 0.18
    : 0.66 + seededNoise(seed, 1) * 0.18;
  const secondPeak = biasLeft
    ? 0.64 + seededNoise(seed, 2) * 0.2
    : 0.16 + seededNoise(seed, 2) * 0.2;
  const thirdPeak = 0.42 + seededNoise(seed, 3) * 0.16;

  const mainAmp = 0.56 + seededNoise(seed, 4) * 0.18;
  const secondAmp = 0.34 + seededNoise(seed, 5) * 0.18;
  const thirdAmp = 0.1 + seededNoise(seed, 6) * 0.14;

  const mainSpread = 0.17 + seededNoise(seed, 7) * 0.06;
  const secondSpread = 0.14 + seededNoise(seed, 8) * 0.06;

  const droopScale = kind === 'compact-card' ? 0.58 : kind === 'panel' ? 0.76 : 1;

  for (let col = 0; col < cols; col++) {
    const t = col / (cols - 1);
    const env = edgeEnvelope(t, kind);

    const moundMain = Math.exp(-Math.pow((t - mainPeak) / mainSpread, 2)) * mainAmp;
    const moundSecond = Math.exp(-Math.pow((t - secondPeak) / secondSpread, 2)) * secondAmp;
    const moundMid = Math.exp(-Math.pow((t - thirdPeak) / 0.15, 2)) * thirdAmp;
    const thinFrost = 0.1 + 0.04 * Math.sin(t * Math.PI * 2 + seed * 2.1);

    const raw = (thinFrost + moundMain + moundSecond + moundMid) * maxHeight * env;
    const clamped = Math.min(maxHeight * 0.72, raw);
    heights[col] = clamped;
    baseHeights[col] = clamped;

    const lobeCount = 4 + Math.floor(seededNoise(seed, 10) * 3);
    const softWave = 0.5 + 0.5 * Math.sin(t * Math.PI * lobeCount + seed * 1.9);
    const weight = Math.min(1, clamped / Math.max(1, maxHeight * 0.55));
    droops[col] = (1.4 + softWave * 3.6 * (0.45 + 0.55 * weight)) * droopScale * env;
  }

  // Place 1-2 dainty translucent crystal icicles beneath the fullest overhangs on spacious cards.
  const icicles: SnowIcicle[] = [];
  if (allowIcicles) {
    const lengthScale = kind === 'panel' ? 0.75 : 1;
    if (seededNoise(seed, 12) > 0.25) {
      icicles.push({
        pos: Math.min(0.84, Math.max(0.16, mainPeak + (seededNoise(seed, 13) - 0.5) * 0.08)),
        length: (5.8 + seededNoise(seed, 14) * 5) * lengthScale,
        width: 2.1 + seededNoise(seed, 15) * 0.8
      });
    }

    if (kind === 'hero-card' && seededNoise(seed, 16) > 0.5) {
      icicles.push({
        pos: Math.min(0.86, Math.max(0.14, secondPeak + (seededNoise(seed, 17) - 0.5) * 0.06)),
        length: 4.5 + seededNoise(seed, 18) * 3.8,
        width: 1.8 + seededNoise(seed, 19) * 0.7
      });
    }
  }

  return {
    heights,
    baseHeights,
    droops,
    kind,
    cornerRadius,
    inset,
    seed,
    hovered: false,
    shakeCooldown: 0,
    glintPhase: seededNoise(seed, 21) * Math.PI * 2,
    icicles,
    lastLeft: 0,
    lastTop: 0,
    lastWidth: 0
  };
}

export function snowHeightAt(pile: SnowPile, x: number, left: number, width: number): number {
  if (width <= 0) return 0;
  const cols = pile.heights.length;
  const t = (x - left) / width;
  if (t < 0 || t > 1) return 0;
  const exact = t * (cols - 1);
  const index = Math.min(cols - 2, Math.max(0, Math.floor(exact)));
  const frac = exact - index;
  return pile.heights[index]! * (1 - frac) + pile.heights[index + 1]! * frac;
}

/** Deposits a landed snowflake softly with rounded Gaussian spread so mounds stay pillowy. */
export function depositSnow(
  pile: SnowPile,
  x: number,
  left: number,
  width: number,
  amount: number,
  maxHeight: number
): void {
  const cols = pile.heights.length;
  const t = (x - left) / width;
  const margin = pile.kind === 'strip' ? 0 : 0.03;
  if (t < margin || t > 1 - margin) return;

  const center = Math.round(t * (cols - 1));
  const minCol = pile.kind === 'strip' ? 0 : 1;
  const maxCol = pile.kind === 'strip' ? cols - 1 : cols - 2;

  for (let offset = -3; offset <= 3; offset++) {
    const col = center + offset;
    if (col < minCol || col > maxCol) continue;
    const weight = Math.exp(-(offset * offset) / 3.4);
    const env = edgeEnvelope(col / (cols - 1), pile.kind);
    pile.heights[col] = Math.min(maxHeight * env, pile.heights[col]! + amount * weight * env);
  }
}

/** Gently smooths steep ledges so drifts always stay pillowy and natural. */
export function relaxSnowPile(pile: SnowPile, dt: number): void {
  const cols = pile.heights.length;
  const rate = Math.min(0.28, dt * 1.8);
  for (let col = 1; col < cols - 1; col++) {
    const avg = (pile.heights[col - 1]! + pile.heights[col + 1]!) * 0.5;
    const diff = avg - pile.heights[col]!;
    if (Math.abs(diff) > 0.45) pile.heights[col]! += diff * rate;
  }

  if (pile.shakeCooldown > 0) pile.shakeCooldown = Math.max(0, pile.shakeCooldown - dt);
  pile.glintPhase += dt * 1.65;
}

/** Shakes a soft powdery snow puff off a card when hovered or clicked while keeping a tidy frost cap. */
export function shakeSnowPile(pile: SnowPile, rect: DOMRect, strength = 0.42): SnowPuffSpawn[] {
  const cols = pile.heights.length;
  const puffs: SnowPuffSpawn[] = [];
  const step = rect.width / (cols - 1);

  for (let col = 2; col < cols - 2; col++) {
    const height = pile.heights[col]!;
    if (height < 2) continue;

    const shed = height * strength;
    const minDusting = Math.min(height, 1.3);
    pile.heights[col] = Math.max(minDusting, height - shed);

    if (col % 2 === 0 || shed > 3.2) {
      const x = rect.left + col * step;
      const y = rect.top - height * 0.55;
      puffs.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 78,
        vy: -26 - Math.random() * 58,
        size: 1.8 + Math.min(2.6, shed * 0.34),
        glint: col % 7 === 0
      });
    }
  }

  return puffs;
}

/** Brushes a delicate splash of sparkling snow powder where the pointer sweeps across a drift. */
export function scoopSnowPile(
  pile: SnowPile,
  rect: DOMRect,
  pointerX: number,
  pointerY: number,
  pointerVx: number
): SnowPuffSpawn[] {
  const cols = pile.heights.length;
  const pad = pile.kind === 'strip' ? 0 : 6;
  if (pointerX < rect.left + pad || pointerX > rect.right - pad) return [];

  const localHeight = snowHeightAt(pile, pointerX, rect.left, rect.width);
  if (localHeight < 2) return [];

  const crestY = rect.top - localHeight;
  if (pointerY < crestY - 10 || pointerY > rect.top + 8) return [];

  const puffs: SnowPuffSpawn[] = [];
  const center = Math.round(((pointerX - rect.left) / rect.width) * (cols - 1));
  const step = rect.width / (cols - 1);
  const minCol = pile.kind === 'strip' ? 0 : 1;
  const maxCol = pile.kind === 'strip' ? cols - 1 : cols - 2;

  for (let offset = -2; offset <= 2; offset++) {
    const col = center + offset;
    if (col < minCol || col > maxCol) continue;
    const factor = offset === 0 ? 0.4 : Math.abs(offset) === 1 ? 0.25 : 0.12;
    const removed = pile.heights[col]! * factor;
    if (removed < 0.5) continue;

    pile.heights[col] = Math.max(1, pile.heights[col]! - removed);
    puffs.push({
      x: rect.left + col * step,
      y: rect.top - pile.heights[col]! - 1.5,
      vx: pointerVx * 0.38 + (Math.random() - 0.5) * 52,
      vy: -32 - Math.random() * 48,
      size: 1.7 + Math.random() * 2,
      glint: offset === 0
    });
  }

  return puffs;
}

function traceSmoothContour(
  ctx: CanvasRenderingContext2D,
  xs: number[],
  topYs: number[],
  botYs: number[],
  startY: number,
  endY: number,
  flatEnds: boolean
): void {
  const last = xs.length - 1;
  ctx.beginPath();
  ctx.moveTo(xs[0]!, startY);

  for (let col = 1; col < last; col++) {
    const midX = (xs[col]! + xs[col + 1]!) * 0.5;
    const midY = (topYs[col]! + topYs[col + 1]!) * 0.5;
    ctx.quadraticCurveTo(xs[col]!, topYs[col]!, midX, midY);
  }

  ctx.quadraticCurveTo(xs[last]!, topYs[last]!, xs[last]!, endY);
  if (flatEnds) ctx.lineTo(xs[last]!, botYs[last]!);

  for (let col = last - 1; col > 0; col--) {
    const midX = (xs[col]! + xs[col - 1]!) * 0.5;
    const midY = (botYs[col]! + botYs[col - 1]!) * 0.5;
    ctx.quadraticCurveTo(xs[col]!, botYs[col]!, midX, midY);
  }

  if (flatEnds) {
    ctx.lineTo(xs[0]!, botYs[0]!);
    ctx.lineTo(xs[0]!, startY);
  } else {
    ctx.quadraticCurveTo(xs[0]!, botYs[0]!, xs[0]!, startY);
  }

  ctx.closePath();
}

function drawFourPointGlint(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  alpha: number,
  light: boolean
): void {
  if (alpha <= 0.05) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = light ? '#8ec5fc' : '#ffffff';
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.quadraticCurveTo(x + size * 0.16, y - size * 0.16, x + size, y);
  ctx.quadraticCurveTo(x + size * 0.16, y + size * 0.16, x, y + size);
  ctx.quadraticCurveTo(x - size * 0.16, y + size * 0.16, x - size, y);
  ctx.quadraticCurveTo(x - size * 0.16, y - size * 0.16, x, y - size);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawIcicle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  length: number,
  light: boolean
): void {
  ctx.save();
  const grad = ctx.createLinearGradient(x, y, x, y + length);
  grad.addColorStop(0, light ? 'rgb(222 240 255 / 0.88)' : 'rgb(235 247 255 / 0.85)');
  grad.addColorStop(0.55, light ? 'rgb(168 210 248 / 0.72)' : 'rgb(176 220 255 / 0.55)');
  grad.addColorStop(1, light ? 'rgb(138 190 242 / 0.25)' : 'rgb(215 240 255 / 0.12)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(x - width * 0.55, y - 0.8);
  ctx.quadraticCurveTo(x - width * 0.24, y + length * 0.55, x, y + length);
  ctx.quadraticCurveTo(x + width * 0.24, y + length * 0.55, x + width * 0.55, y - 0.8);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgb(255 255 255 / 0.78)';
  ctx.lineWidth = 0.65;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - width * 0.16, y + 1);
  ctx.lineTo(x - width * 0.05, y + length * 0.58);
  ctx.stroke();
  ctx.restore();
}

export function drawSnowPile(
  ctx: CanvasRenderingContext2D,
  pile: SnowPile,
  rect: DOMRect,
  light: boolean
): void {
  const width = rect.width;
  if (width < 48) return;

  const cols = pile.heights.length;
  const radius = Math.min(pile.cornerRadius, width * 0.12);
  const startInset = pile.inset;
  const left = rect.left + startInset;
  const span = width - startInset * 2;
  const top = rect.top + 0.5;
  const step = span / (cols - 1);

  let maxH = 0;
  let peakCol = Math.floor(cols / 2);
  let secondPeakCol = -1;
  let secondPeakH = 0;

  for (let col = 0; col < cols; col++) {
    const h = pile.heights[col]!;
    if (h > maxH) {
      maxH = h;
      peakCol = col;
    }
  }

  if (maxH < 1.1) return;

  for (let col = 3; col < cols - 3; col++) {
    if (Math.abs(col - peakCol) < 7) continue;
    const h = pile.heights[col]!;
    if (h > secondPeakH) {
      secondPeakH = h;
      secondPeakCol = col;
    }
  }

  const xs: number[] = [];
  const topYs: number[] = [];
  const botYs: number[] = [];

  for (let col = 0; col < cols; col++) {
    const x = left + col * step;
    const h = pile.heights[col]!;
    const cornerDrop = cornerDropAt(x, rect.left, rect.width, radius);
    const fillRatio = Math.min(1, h / 7.5);
    const droop = pile.droops[col]! * (0.38 + 0.62 * fillRatio);

    xs.push(x);
    topYs.push(top + cornerDrop - h);
    botYs.push(top + cornerDrop + 0.8 + droop);
  }

  const endDropLeft = cornerDropAt(xs[0]!, rect.left, rect.width, radius);
  const endDropRight = cornerDropAt(xs[cols - 1]!, rect.left, rect.width, radius);
  const startY = pile.kind === 'strip' ? topYs[0]! : top + endDropLeft + 1;
  const endY = pile.kind === 'strip' ? topYs[cols - 1]! : top + endDropRight + 1;

  ctx.save();

  // 1. Subtle translucent crystalline icicles hanging gently behind the snow lip.
  if (pile.icicles.length && maxH > 4.6) {
    for (const icicle of pile.icicles) {
      const col = Math.min(cols - 4, Math.max(3, Math.round(icicle.pos * (cols - 1))));
      const localH = pile.heights[col]!;
      if (localH < 3.2) continue;
      const scale = Math.min(1, localH / 9);
      drawIcicle(
        ctx,
        xs[col]!,
        botYs[col]! - 1,
        icicle.width,
        icicle.length * (0.55 + 0.45 * scale),
        light
      );
    }
  }

  // 2. Soft ambient shadow cast onto the surface beneath the snow overhang.
  ctx.shadowColor = light ? 'rgb(44 82 132 / 0.15)' : 'rgb(3 10 24 / 0.38)';
  ctx.shadowBlur = light ? 5 : 7;
  ctx.shadowOffsetY = 2;

  const snowBodyGrad = ctx.createLinearGradient(0, top - maxH - 1, 0, top + 6);
  snowBodyGrad.addColorStop(0, '#ffffff');
  snowBodyGrad.addColorStop(0.58, light ? '#f5faff' : '#f1f7ff');
  snowBodyGrad.addColorStop(1, light ? '#d4e6f9' : '#cfe2f7');

  const flatEnds = pile.kind === 'strip';
  traceSmoothContour(ctx, xs, topYs, botYs, startY, endY, flatEnds);
  ctx.fillStyle = snowBodyGrad;
  ctx.fill();

  // 3. Soft periwinkle-blue lower volume band clipped inside the snow shape.
  ctx.save();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.clip();

  ctx.beginPath();
  ctx.moveTo(xs[0]!, botYs[0]! + 6);
  for (let col = 0; col < cols - 1; col++) {
    const shadeY0 = botYs[col]! - 1.5 - Math.min(2.2, pile.heights[col]! * 0.14);
    const shadeY1 = botYs[col + 1]! - 1.5 - Math.min(2.2, pile.heights[col + 1]! * 0.14);
    const midX = (xs[col]! + xs[col + 1]!) * 0.5;
    const midY = (shadeY0 + shadeY1) * 0.5;
    if (col === 0) ctx.lineTo(xs[0]!, shadeY0);
    ctx.quadraticCurveTo(xs[col]!, shadeY0, midX, midY);
  }

  ctx.lineTo(xs[cols - 1]!, botYs[cols - 1]! + 6);
  ctx.closePath();

  const celShadeGrad = ctx.createLinearGradient(0, top - 2, 0, top + 6);
  celShadeGrad.addColorStop(0, light ? 'rgb(164 202 240 / 0.16)' : 'rgb(154 194 238 / 0.22)');
  celShadeGrad.addColorStop(1, light ? 'rgb(138 182 228 / 0.48)' : 'rgb(132 178 228 / 0.54)');
  ctx.fillStyle = celShadeGrad;
  ctx.fill();

  const highlightCols =
    secondPeakCol >= 0 && secondPeakH > 4 ? [peakCol, secondPeakCol] : [peakCol];
  ctx.fillStyle = 'rgb(255 255 255 / 0.88)';
  for (const col of highlightCols) {
    const h = pile.heights[col]!;
    if (h < 3.6) continue;
    const rx = Math.min(24, Math.max(9, h * 1.7));
    const ry = Math.min(2.6, Math.max(1.1, h * 0.22));
    ctx.beginPath();
    ctx.ellipse(xs[col]!, topYs[col]! + ry + 1, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // 4. Delicate crisp rim stroke so white snow reads clearly in both light and dark modes.
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  traceSmoothContour(ctx, xs, topYs, botYs, startY, endY, flatEnds);
  ctx.strokeStyle = light ? 'rgb(138 180 226 / 0.5)' : 'rgb(224 242 255 / 0.34)';
  ctx.lineWidth = light ? 0.95 : 0.72;
  ctx.stroke();

  // 5. Gentle four-point frost glint twinkling softly on the crest peak.
  if (maxH > 4.2 && pile.kind !== 'compact-card') {
    const twinkle = 0.18 + 0.82 * Math.pow(Math.max(0, Math.sin(pile.glintPhase)), 5);
    drawFourPointGlint(ctx, xs[peakCol]!, topYs[peakCol]! + 1.4, 3.4, twinkle * 0.84, light);
  }

  ctx.restore();
}
