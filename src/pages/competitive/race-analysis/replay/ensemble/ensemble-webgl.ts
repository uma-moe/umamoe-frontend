import type { Paint2D } from '../stage/canvas/canvas-paint';
import {
  ENSEMBLE_DOT_IDENTITIES,
  createScratchCanvas,
  drawDotShape,
  parseHexRgb,
  stackedDotOpacity,
  type EnsembleDotShape
} from './ensemble-dots';
import type { EnsembleDrawOptions, ProjectedRunnerCloud } from './draw-ensemble';

const SHAPE_COUNT = ENSEMBLE_DOT_IDENTITIES.length;
const SHAPE_INDEX = new Map<EnsembleDotShape, number>(
  ENSEMBLE_DOT_IDENTITIES.map((entry, index) => [entry.shape, index])
);
const ATLAS_TILE = 64;
// Tight packing (24px shape + 4.8px halo = 28.8px inside 32px half-tile) cuts dot quad fragment area by 2.25x.
const ATLAS_RADIUS = 24;
const ATLAS_OUTLINE_WIDTH = 4.8;
const STACKED_INTERIOR_ALPHA = 0.36;
const DENSITY_RADIUS_PX = 19;
const MIN_TRAIL_LENGTH_PX = 0.75;
const MAX_DOT_BACKING_PIXELS = 1_500_000;
const MAX_DENSITY_BACKING_PIXELS = 420_000;

const QUAD_CORNERS = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
const UNIT_QUAD = new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]);

const DOT_VERT = `#version 300 es
in vec2 aCorner;
in vec2 aPos;
uniform vec2 uResolution;
uniform float uHalfSize;
uniform float uShapeIndex;
uniform float uShapeCount;
out vec2 vUv;

void main() {
  if (!(aPos.x == aPos.x && aPos.y == aPos.y) || abs(aPos.x) > 1e6 || abs(aPos.y) > 1e6) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    vUv = vec2(0.0);
    return;
  }

  vec2 px = aPos + aCorner * uHalfSize;
  vec2 clip = (px / uResolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  vec2 local = aCorner * 0.5 + 0.5;
  float clampedX = clamp(local.x, 0.02, 0.98);
  vUv = vec2((uShapeIndex + clampedX) / uShapeCount, local.y);
}
`;

// Replicates (shape, halo) into both RG and BA so colorMask packs two runners into one RGBA16F pass.
const DOT_FRAG = `#version 300 es
precision mediump float;
uniform sampler2D uAtlas;
in vec2 vUv;
out vec4 fragColor;

void main() {
  vec2 sg = texture(uAtlas, vUv).rg;
  if (sg.r < 0.004 && sg.g < 0.004) discard;
  fragColor = vec4(sg.r, sg.g, sg.r, sg.g);
}
`;

const TRAIL_VERT = `#version 300 es
in vec2 aCorner;
in vec2 aHead;
in vec2 aTail;
uniform vec2 uResolution;
uniform float uHalfWidth;
out vec2 vLocal;

void main() {
  if (!(aHead.x == aHead.x && aHead.y == aHead.y && aTail.x == aTail.x && aTail.y == aTail.y)) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    vLocal = vec2(0.0);
    return;
  }

  vec2 delta = aHead - aTail;
  float len = length(delta);
  if (len < ${MIN_TRAIL_LENGTH_PX.toFixed(2)} || len > 1e5) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    vLocal = vec2(0.0);
    return;
  }

  vec2 dir = delta / len;
  vec2 perp = vec2(-dir.y, dir.x);
  float along = aCorner.x * 0.5 + 0.5;
  vec2 px = mix(aTail, aHead, along) + perp * (aCorner.y * (uHalfWidth + 0.6));
  vec2 clip = (px / uResolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  vLocal = vec2(along, aCorner.y);
}
`;

const TRAIL_FRAG = `#version 300 es
precision mediump float;
in vec2 vLocal;
out vec4 fragColor;

void main() {
  float edge = 1.0 - smoothstep(0.45, 1.0, abs(vLocal.y));
  float taper = vLocal.x * vLocal.x;
  float cov = edge * taper * 0.24;
  if (cov < 0.002) discard;
  fragColor = vec4(cov, 0.0, cov, 0.0);
}
`;

const DENSITY_VERT = `#version 300 es
in vec2 aCorner;
in vec2 aPos;
uniform vec2 uResolution;
uniform float uHalfSize;
out vec2 vLocal;

void main() {
  if (!(aPos.x == aPos.x && aPos.y == aPos.y) || abs(aPos.x) > 1e6 || abs(aPos.y) > 1e6) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    vLocal = vec2(2.0);
    return;
  }

  vec2 px = aPos + aCorner * uHalfSize;
  vec2 clip = (px / uResolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  vLocal = aCorner;
}
`;

// Replicates density weight across RGBA so colorMask packs up to four runners per RGBA16F pass.
const DENSITY_FRAG = `#version 300 es
precision mediump float;
in vec2 vLocal;
out vec4 fragColor;

void main() {
  float r2 = dot(vLocal, vLocal);
  if (r2 >= 1.0) discard;
  const float edge = 0.0111089965; // exp(-4.5)
  float w = (exp(-r2 * 4.5) - edge) / (1.0 - edge);
  fragColor = vec4(w);
}
`;

const FULLSCREEN_VERT = `#version 300 es
in vec2 aUnit;
out vec2 vUv;

void main() {
  vUv = aUnit;
  gl_Position = vec4(aUnit * 2.0 - 1.0, 0.0, 1.0);
}
`;

const ACCUMULATE_FRAG = `#version 300 es
precision mediump float;
uniform sampler2D uRunnerCov;
uniform int uMode; // 0 = exact 1/N, 1 = boosted dots, 2 = density contours
uniform int uCount; // 1..2 for dots (RG, BA), 1..4 for density (R, G, B, A)
uniform vec3 uColor[4];
uniform vec3 uCoreColor[4];
uniform float uParam[4];
uniform float uOpacityScale[4];
uniform float uDark;
in vec2 vUv;
out vec4 fragColor;

vec4 shadeDot(vec2 covHalo, int idx, vec3 haloCol) {
  float cov = covHalo.r;
  float haloCov = covHalo.g;
  if (cov <= 1e-5 && haloCov <= 1e-5) return vec4(0.0);

  float a = 0.0;
  float core = 0.0;
  float haloAlpha = 0.0;
  float param = uParam[idx];

  if (uMode == 0) {
    a = 1.0 - exp(-cov * param);
    core = smoothstep(0.38, 0.92, a);
    float haloNorm = 1.0 - exp(-haloCov * param);
    haloAlpha = haloNorm * 0.42 * (1.0 - a);
  } else {
    float norm = max(0.0, cov * param);
    float shaped = pow(norm, 1.15);
    a = 1.0 - exp(-2.35 * shaped);
    float ridge = 0.07 * smoothstep(0.48, 0.64, norm);
    a = min(0.97, a + ridge);
    core = smoothstep(0.52, 1.05, norm);
    float haloNorm = clamp(haloCov * param * 0.9, 0.0, 1.0);
    haloAlpha = haloNorm * 0.46 * (1.0 - a);
  }

  float opacityScale = uOpacityScale[idx];
  a *= opacityScale;
  haloAlpha *= opacityScale;
  float finalA = min(0.996, a + haloAlpha);
  if (finalA < 0.001) return vec4(0.0);

  vec3 col = mix(uColor[idx], uCoreColor[idx], core * 0.56);
  vec3 finalCol = (col * a + haloCol * haloAlpha) / max(1e-4, finalA);
  float depth = -log(max(1e-4, 1.0 - finalA));
  return vec4(finalCol * depth, depth);
}

vec4 shadeDensity(float cov, int idx) {
  float norm = cov * uParam[idx];
  float grad = max(0.018, length(vec2(dFdx(norm), dFdy(norm))));
  if (norm < 0.08) return vec4(0.0);

  float fill =
    0.13 * smoothstep(0.09, 0.18, norm) +
    0.20 * smoothstep(0.38, 0.47, norm) +
    0.24 * smoothstep(0.68, 0.76, norm);

  float ring1 = max(0.0, 1.0 - abs(norm - 0.18) / (grad * 1.30)) * 0.30;
  float ring2 = max(0.0, 1.0 - abs(norm - 0.45) / (grad * 1.20)) * 0.34;
  float ring3 = max(0.0, 1.0 - abs(norm - 0.74) / (grad * 1.15)) * 0.32;

  float a = min(0.90, fill + ring1 + ring2 + ring3) * uOpacityScale[idx];
  if (a < 0.001) return vec4(0.0);

  float core = smoothstep(0.68, 0.98, norm);
  vec3 col = mix(uColor[idx], uCoreColor[idx], core * 0.56);
  float depth = -log(max(1e-4, 1.0 - a));
  return vec4(col * depth, depth);
}

void main() {
  vec4 raw = texture(uRunnerCov, vUv);
  vec4 total = vec4(0.0);

  if (uMode == 2) {
    total += shadeDensity(raw.r, 0);
    if (uCount > 1) total += shadeDensity(raw.g, 1);
    if (uCount > 2) total += shadeDensity(raw.b, 2);
    if (uCount > 3) total += shadeDensity(raw.a, 3);
  } else {
    vec3 haloCol = uDark > 0.5 ? vec3(0.04, 0.09, 0.05) : vec3(0.96, 0.98, 0.96);
    total += shadeDot(raw.rg, 0, haloCol);
    if (uCount > 1) total += shadeDot(raw.ba, 1, haloCol);
  }

  if (total.a < 1e-5) discard;
  fragColor = total;
}
`;

const RESOLVE_FRAG = `#version 300 es
precision mediump float;
uniform sampler2D uComposite;
in vec2 vUv;
out vec4 fragColor;

void main() {
  vec4 acc = texture(uComposite, vUv);
  float depth = acc.a;
  if (depth < 0.001) discard;

  float alpha = 1.0 - exp(-depth);
  vec3 rgb = clamp(acc.rgb / depth, 0.0, 1.0);
  fragColor = vec4(rgb * alpha, alpha);
}
`;

interface FboTarget {
  fbo: WebGLFramebuffer;
  texture: WebGLTexture;
  width: number;
  height: number;
}

interface PreparedCloud {
  cloud: ProjectedRunnerCloud;
  withTrails: boolean;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  posFloatOffset: number;
  tailFloatOffset: number;
  ownPeak: number;
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;

  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }

  return shader;
}

function createProgram(
  gl: WebGL2RenderingContext,
  vertSource: string,
  fragSource: string
): WebGLProgram | null {
  const vert = compileShader(gl, gl.VERTEX_SHADER, vertSource);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, fragSource);
  if (!vert || !frag) {
    if (vert) gl.deleteShader(vert);
    if (frag) gl.deleteShader(frag);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vert);
    gl.deleteShader(frag);
    return null;
  }

  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.deleteShader(vert);
  gl.deleteShader(frag);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  return program;
}

/**
 * Builds a 2-channel RGBA atlas: R = crisp shape (full rim + translucent interior),
 * G = perimeter contrast halo strictly outside the shape edge.
 */
function buildAtlasPixels(): { width: number; height: number; data: Uint8Array } | undefined {
  const width = SHAPE_COUNT * ATLAS_TILE;
  const height = ATLAS_TILE;
  const shapeCanvas = createScratchCanvas(width, height);
  const haloCanvas = createScratchCanvas(width, height);
  const shapeCtx = shapeCanvas?.getContext('2d') as CanvasRenderingContext2D | null;
  const haloCtx = haloCanvas?.getContext('2d') as CanvasRenderingContext2D | null;
  if (!shapeCanvas || !haloCanvas || !shapeCtx || !haloCtx) return undefined;

  shapeCtx.clearRect(0, 0, width, height);
  haloCtx.clearRect(0, 0, width, height);

  for (let i = 0; i < SHAPE_COUNT; i++) {
    const identity = ENSEMBLE_DOT_IDENTITIES[i]!;
    const cx = i * ATLAS_TILE + ATLAS_TILE / 2;
    const cy = ATLAS_TILE / 2;

    shapeCtx.save();
    shapeCtx.translate(cx, cy);
    drawDotShape(shapeCtx as unknown as Paint2D, identity.shape, ATLAS_RADIUS, '#ffffff', {
      interiorAlpha: STACKED_INTERIOR_ALPHA
    });
    shapeCtx.restore();

    haloCtx.save();
    haloCtx.translate(cx, cy);
    drawDotShape(haloCtx as unknown as Paint2D, identity.shape, ATLAS_RADIUS, '#ffffff', {
      outline: '#ffffff',
      outlineWidth: ATLAS_OUTLINE_WIDTH
    });
    haloCtx.restore();
  }

  const shapePixels = shapeCtx.getImageData(0, 0, width, height).data;
  const haloPixels = haloCtx.getImageData(0, 0, width, height).data;
  const packed = new Uint8Array(width * height * 4);

  for (let i = 0; i < packed.length; i += 4) {
    const s = shapePixels[i + 3] ?? 0;
    const h = haloPixels[i + 3] ?? 0;
    packed[i] = s;
    packed[i + 1] = h > s ? h - s : 0;
    packed[i + 2] = 0;
    packed[i + 3] = 255;
  }

  return { width, height, data: packed };
}

const colorCache = new Map<
  string,
  { base: [number, number, number]; core: [number, number, number] }
>();

function colorPair(
  hex: string,
  dark: boolean
): { base: [number, number, number]; core: [number, number, number] } {
  const key = (dark ? 'd:' : 'l:') + hex;
  const cached = colorCache.get(key);
  if (cached) return cached;

  const [r, g, b] = parseHexRgb(hex);
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;

  const result: { base: [number, number, number]; core: [number, number, number] } = dark
    ? {
        base: [rn, gn, bn],
        core: [rn + (1 - rn) * 0.44, gn + (1 - gn) * 0.44, bn + (1 - bn) * 0.44]
      }
    : {
        base: [rn, gn, bn],
        core: [rn * 0.32, gn * 0.32, bn * 0.32]
      };

  colorCache.set(key, result);
  return result;
}

function measureCloudBounds(
  cloud: ProjectedRunnerCloud,
  pad: number,
  width: number,
  height: number,
  withTrails: boolean
): { x0: number; y0: number; x1: number; y1: number } | undefined {
  const points = cloud.points;
  const trails = withTrails ? cloud.trails : undefined;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let i = 0; i < cloud.races; i++) {
    const x = points[i * 2]!;
    const y = points[i * 2 + 1]!;
    if (x === x && y === y) {
      const lx = x - pad;
      const rx = x + pad;
      const ty = y - pad;
      const by = y + pad;
      if (lx < minX) minX = lx;
      if (rx > maxX) maxX = rx;
      if (ty < minY) minY = ty;
      if (by > maxY) maxY = by;
    }

    if (trails) {
      const tx = trails[i * 2]!;
      const ty = trails[i * 2 + 1]!;
      if (tx === tx && ty === ty) {
        const lx = tx - pad;
        const rx = tx + pad;
        const top = ty - pad;
        const bot = ty + pad;
        if (lx < minX) minX = lx;
        if (rx > maxX) maxX = rx;
        if (top < minY) minY = top;
        if (bot > maxY) maxY = bot;
      }
    }
  }

  const x0 = Math.max(0, Math.floor(minX));
  const y0 = Math.max(0, Math.floor(minY));
  const x1 = Math.min(width, Math.ceil(maxX));
  const y1 = Math.min(height, Math.ceil(maxY));
  if (x0 >= x1 || y0 >= y1) return undefined;

  return { x0, y0, x1, y1 };
}

class EnsembleWebGLRenderer {
  #canvas: HTMLCanvasElement;
  #gl: WebGL2RenderingContext;
  #atlas: WebGLTexture;
  #quadBuffer: WebGLBuffer;
  #unitBuffer: WebGLBuffer;
  #posBuffer: WebGLBuffer;
  #tailBuffer: WebGLBuffer;
  #packedPos = new Float32Array(0);
  #packedTail = new Float32Array(0);

  #dotProg: WebGLProgram;
  #dotVao: WebGLVertexArrayObject;
  #dotPosLoc: number;
  #dotLoc: {
    resolution: WebGLUniformLocation | null;
    halfSize: WebGLUniformLocation | null;
    shapeIndex: WebGLUniformLocation | null;
    shapeCount: WebGLUniformLocation | null;
    atlas: WebGLUniformLocation | null;
  };

  #trailProg: WebGLProgram;
  #trailVao: WebGLVertexArrayObject;
  #trailHeadLoc: number;
  #trailTailLoc: number;
  #trailLoc: {
    resolution: WebGLUniformLocation | null;
    halfWidth: WebGLUniformLocation | null;
  };

  #densityProg: WebGLProgram;
  #densityVao: WebGLVertexArrayObject;
  #densityPosLoc: number;
  #densityLoc: {
    resolution: WebGLUniformLocation | null;
    halfSize: WebGLUniformLocation | null;
  };

  #accumProg: WebGLProgram;
  #accumVao: WebGLVertexArrayObject;
  #accumLoc: {
    runnerCov: WebGLUniformLocation | null;
    mode: WebGLUniformLocation | null;
    count: WebGLUniformLocation | null;
    color: WebGLUniformLocation | null;
    coreColor: WebGLUniformLocation | null;
    param: WebGLUniformLocation | null;
    opacityScale: WebGLUniformLocation | null;
    dark: WebGLUniformLocation | null;
  };
  #batchColors = new Float32Array(12);
  #batchCoreColors = new Float32Array(12);
  #batchParams = new Float32Array(4);
  #batchOpacities = new Float32Array(4);

  #resolveProg: WebGLProgram;
  #resolveVao: WebGLVertexArrayObject;
  #resolveLoc: {
    composite: WebGLUniformLocation | null;
  };

  #runnerFbo: FboTarget | undefined;
  #compositeFbo: FboTarget | undefined;
  #coarseGrid = new Float32Array(0);
  #lost = false;
  #lastRenderTimestamp = 0;
  #emaRenderMs = 0;
  #adaptiveScaleFactor = 1;
  #fastStreak = 0;

  static create(): EnsembleWebGLRenderer | undefined {
    if (typeof document === 'undefined') return undefined;

    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance'
    });
    if (!gl || typeof gl.getExtension !== 'function') return undefined;

    const hasHalfFloat = Boolean(
      gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
    );
    if (!hasHalfFloat) return undefined;

    try {
      return new EnsembleWebGLRenderer(canvas, gl);
    } catch {
      return undefined;
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.#canvas = canvas;
    this.#gl = gl;

    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.#lost = true;
    });

    const dotProg = createProgram(gl, DOT_VERT, DOT_FRAG);
    const trailProg = createProgram(gl, TRAIL_VERT, TRAIL_FRAG);
    const densityProg = createProgram(gl, DENSITY_VERT, DENSITY_FRAG);
    const accumProg = createProgram(gl, FULLSCREEN_VERT, ACCUMULATE_FRAG);
    const resolveProg = createProgram(gl, FULLSCREEN_VERT, RESOLVE_FRAG);
    if (!dotProg || !trailProg || !densityProg || !accumProg || !resolveProg) {
      throw new Error('Shader compilation failed');
    }

    this.#dotProg = dotProg;
    this.#trailProg = trailProg;
    this.#densityProg = densityProg;
    this.#accumProg = accumProg;
    this.#resolveProg = resolveProg;

    const atlasPixels = buildAtlasPixels();
    const atlas = gl.createTexture();
    if (!atlasPixels || !atlas) throw new Error('Atlas creation failed');

    gl.bindTexture(gl.TEXTURE_2D, atlas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      atlasPixels.width,
      atlasPixels.height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      atlasPixels.data
    );
    gl.generateMipmap(gl.TEXTURE_2D);
    this.#atlas = atlas;

    const quadBuffer = gl.createBuffer();
    const unitBuffer = gl.createBuffer();
    const posBuffer = gl.createBuffer();
    const tailBuffer = gl.createBuffer();
    if (!quadBuffer || !unitBuffer || !posBuffer || !tailBuffer) {
      throw new Error('Buffer creation failed');
    }

    this.#quadBuffer = quadBuffer;
    this.#unitBuffer = unitBuffer;
    this.#posBuffer = posBuffer;
    this.#tailBuffer = tailBuffer;

    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, QUAD_CORNERS, gl.STATIC_DRAW);

    gl.bindBuffer(gl.ARRAY_BUFFER, unitBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, UNIT_QUAD, gl.STATIC_DRAW);

    // Dot VAO
    const dotVao = gl.createVertexArray();
    if (!dotVao) throw new Error('VAO failed');
    gl.bindVertexArray(dotVao);
    const dotCornerLoc = gl.getAttribLocation(dotProg, 'aCorner');
    const dotPosLoc = gl.getAttribLocation(dotProg, 'aPos');
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.enableVertexAttribArray(dotCornerLoc);
    gl.vertexAttribPointer(dotCornerLoc, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
    gl.enableVertexAttribArray(dotPosLoc);
    gl.vertexAttribPointer(dotPosLoc, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(dotPosLoc, 1);
    this.#dotVao = dotVao;
    this.#dotPosLoc = dotPosLoc;
    this.#dotLoc = {
      resolution: gl.getUniformLocation(dotProg, 'uResolution'),
      halfSize: gl.getUniformLocation(dotProg, 'uHalfSize'),
      shapeIndex: gl.getUniformLocation(dotProg, 'uShapeIndex'),
      shapeCount: gl.getUniformLocation(dotProg, 'uShapeCount'),
      atlas: gl.getUniformLocation(dotProg, 'uAtlas')
    };

    // Trail VAO
    const trailVao = gl.createVertexArray();
    if (!trailVao) throw new Error('VAO failed');
    gl.bindVertexArray(trailVao);
    const trailCornerLoc = gl.getAttribLocation(trailProg, 'aCorner');
    const trailHeadLoc = gl.getAttribLocation(trailProg, 'aHead');
    const trailTailLoc = gl.getAttribLocation(trailProg, 'aTail');
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.enableVertexAttribArray(trailCornerLoc);
    gl.vertexAttribPointer(trailCornerLoc, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
    gl.enableVertexAttribArray(trailHeadLoc);
    gl.vertexAttribPointer(trailHeadLoc, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(trailHeadLoc, 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, tailBuffer);
    gl.enableVertexAttribArray(trailTailLoc);
    gl.vertexAttribPointer(trailTailLoc, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(trailTailLoc, 1);
    this.#trailVao = trailVao;
    this.#trailHeadLoc = trailHeadLoc;
    this.#trailTailLoc = trailTailLoc;
    this.#trailLoc = {
      resolution: gl.getUniformLocation(trailProg, 'uResolution'),
      halfWidth: gl.getUniformLocation(trailProg, 'uHalfWidth')
    };

    // Density splat VAO
    const densityVao = gl.createVertexArray();
    if (!densityVao) throw new Error('VAO failed');
    gl.bindVertexArray(densityVao);
    const densCornerLoc = gl.getAttribLocation(densityProg, 'aCorner');
    const densPosLoc = gl.getAttribLocation(densityProg, 'aPos');
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.enableVertexAttribArray(densCornerLoc);
    gl.vertexAttribPointer(densCornerLoc, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
    gl.enableVertexAttribArray(densPosLoc);
    gl.vertexAttribPointer(densPosLoc, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(densPosLoc, 1);
    this.#densityVao = densityVao;
    this.#densityPosLoc = densPosLoc;
    this.#densityLoc = {
      resolution: gl.getUniformLocation(densityProg, 'uResolution'),
      halfSize: gl.getUniformLocation(densityProg, 'uHalfSize')
    };

    // Fullscreen accumulate VAO
    const accumVao = gl.createVertexArray();
    if (!accumVao) throw new Error('VAO failed');
    gl.bindVertexArray(accumVao);
    const accumUnitLoc = gl.getAttribLocation(accumProg, 'aUnit');
    gl.bindBuffer(gl.ARRAY_BUFFER, unitBuffer);
    gl.enableVertexAttribArray(accumUnitLoc);
    gl.vertexAttribPointer(accumUnitLoc, 2, gl.FLOAT, false, 0, 0);
    this.#accumVao = accumVao;
    this.#accumLoc = {
      runnerCov: gl.getUniformLocation(accumProg, 'uRunnerCov'),
      mode: gl.getUniformLocation(accumProg, 'uMode'),
      count: gl.getUniformLocation(accumProg, 'uCount'),
      color:
        gl.getUniformLocation(accumProg, 'uColor') ?? gl.getUniformLocation(accumProg, 'uColor[0]'),
      coreColor:
        gl.getUniformLocation(accumProg, 'uCoreColor') ??
        gl.getUniformLocation(accumProg, 'uCoreColor[0]'),
      param:
        gl.getUniformLocation(accumProg, 'uParam') ?? gl.getUniformLocation(accumProg, 'uParam[0]'),
      opacityScale:
        gl.getUniformLocation(accumProg, 'uOpacityScale') ??
        gl.getUniformLocation(accumProg, 'uOpacityScale[0]'),
      dark: gl.getUniformLocation(accumProg, 'uDark')
    };

    // Fullscreen resolve VAO
    const resolveVao = gl.createVertexArray();
    if (!resolveVao) throw new Error('VAO failed');
    gl.bindVertexArray(resolveVao);
    const resolveUnitLoc = gl.getAttribLocation(resolveProg, 'aUnit');
    gl.bindBuffer(gl.ARRAY_BUFFER, unitBuffer);
    gl.enableVertexAttribArray(resolveUnitLoc);
    gl.vertexAttribPointer(resolveUnitLoc, 2, gl.FLOAT, false, 0, 0);
    this.#resolveVao = resolveVao;
    this.#resolveLoc = {
      composite: gl.getUniformLocation(resolveProg, 'uComposite')
    };

    gl.bindVertexArray(null);

    // Probe a tiny RGBA16F FBO upfront to verify hardware renderability.
    if (!this.#ensureFbos(16, 16)) throw new Error('RGBA16F FBO unsupported');
  }

  get isLost(): boolean {
    return this.#lost || this.#gl.isContextLost();
  }

  #createFbo(width: number, height: number): FboTarget | undefined {
    const gl = this.#gl;
    const texture = gl.createTexture();
    const fbo = gl.createFramebuffer();
    if (!texture || !fbo) return undefined;

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(texture);
      return undefined;
    }

    return { fbo, texture, width, height };
  }

  #deleteFbo(target: FboTarget | undefined) {
    if (!target) return;
    this.#gl.deleteFramebuffer(target.fbo);
    this.#gl.deleteTexture(target.texture);
  }

  #ensureFbos(width: number, height: number): boolean {
    if (
      this.#runnerFbo &&
      this.#compositeFbo &&
      this.#runnerFbo.width === width &&
      this.#runnerFbo.height === height
    ) {
      return true;
    }

    this.#deleteFbo(this.#runnerFbo);
    this.#deleteFbo(this.#compositeFbo);
    this.#runnerFbo = this.#createFbo(width, height);
    this.#compositeFbo = this.#createFbo(width, height);
    return Boolean(this.#runnerFbo && this.#compositeFbo);
  }

  /**
   * Fast O(N) CPU estimate of local 2D overlap peak scoped tightly to the cloud's screen bounds,
   * so we clear and splat only the occupied region instead of the full canvas grid.
   */
  #estimateLocalPeak(
    cloud: ProjectedRunnerCloud,
    cellSize: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    multiplier: number
  ): number {
    const cell = Math.max(6, cellSize);
    const invCell = 1 / cell;
    const gw = Math.max(2, Math.ceil((x1 - x0) * invCell) + 2);
    const gh = Math.max(2, Math.ceil((y1 - y0) * invCell) + 2);
    const size = gw * gh;

    if (this.#coarseGrid.length < size) this.#coarseGrid = new Float32Array(size);
    this.#coarseGrid.fill(0, 0, size);

    const grid = this.#coarseGrid;
    const points = cloud.points;
    const races = cloud.races;
    const step = races >= 600 ? 3 : races >= 300 ? 2 : 1;
    let peak = 0;

    for (let i = 0; i < races; i += step) {
      const px = points[i * 2]!;
      const py = points[i * 2 + 1]!;
      if (px !== px || py !== py) continue;

      const gx = (px - x0) * invCell;
      const gy = (py - y0) * invCell;
      const cx = Math.floor(gx);
      const cy = Math.floor(gy);
      if (cx < 0 || cy < 0 || cx >= gw - 1 || cy >= gh - 1) continue;

      const fx = gx - cx;
      const fy = gy - cy;
      const fx0 = 1 - fx;
      const fy0 = 1 - fy;

      const i00 = cy * gw + cx;
      const v00 = (grid[i00] = grid[i00]! + fx0 * fy0);
      const v10 = (grid[i00 + 1] = grid[i00 + 1]! + fx * fy0);
      const v01 = (grid[i00 + gw] = grid[i00 + gw]! + fx0 * fy);
      const v11 = (grid[i00 + gw + 1] = grid[i00 + gw + 1]! + fx * fy);

      if (v00 > peak) peak = v00;
      if (v10 > peak) peak = v10;
      if (v01 > peak) peak = v01;
      if (v11 > peak) peak = v11;
    }

    return Math.max(1, peak * step * multiplier);
  }

  render(
    context: Paint2D,
    ordered: ProjectedRunnerCloud[],
    dotRadius: number,
    scale: number,
    options: EnsembleDrawOptions
  ): boolean {
    if (this.isLost) return false;

    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    const isAnimating = this.#lastRenderTimestamp > 0 && now - this.#lastRenderTimestamp < 400;
    this.#lastRenderTimestamp = now;
    if (!isAnimating) {
      // Static / paused frames always render at full crisp resolution.
      this.#adaptiveScaleFactor = 1;
      this.#emaRenderMs = 0;
      this.#fastStreak = 0;
    }

    const { width, height, mode, opacityMode, trails, dark, pixelRatio } = options;
    const isDensity = mode === 'density';
    const safeRatio = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;

    let totalDots = 0;
    for (let i = 0; i < ordered.length; i++) totalDots += ordered[i]!.races;

    // Density mode draws 38px Gaussian blurs, so 1x (or lower under heavy GPU load) stays smooth and light.
    // Stacked dots cap at 1.5x under heavy multi-runner loads and adapt smoothly on slow/software GPUs.
    let backingScale: number;
    const cssArea = Math.max(1, width * height);
    if (isDensity) {
      backingScale = Math.min(1, safeRatio) * this.#adaptiveScaleFactor;
      if (cssArea * backingScale * backingScale > MAX_DENSITY_BACKING_PIXELS) {
        backingScale = Math.sqrt(MAX_DENSITY_BACKING_PIXELS / cssArea);
      }
      backingScale = Math.max(0.4, backingScale);
    } else {
      const cap = totalDots > 4000 ? 1.5 : 2;
      backingScale = Math.min(cap, safeRatio) * this.#adaptiveScaleFactor;
      while (backingScale > 1 && cssArea * backingScale * backingScale > MAX_DOT_BACKING_PIXELS) {
        backingScale = Math.max(1, backingScale - 0.25);
      }
      backingScale = Math.max(0.6, backingScale);
    }
    // Quantize scale to 1/8 steps so FBOs are not repeatedly reallocated during adaptive scaling.
    backingScale = Math.round(backingScale * 8) / 8;

    const bw = Math.max(1, Math.ceil(width * backingScale));
    const bh = Math.max(1, Math.ceil(height * backingScale));
    if (this.#canvas.width !== bw || this.#canvas.height !== bh) {
      this.#canvas.width = bw;
      this.#canvas.height = bh;
    }

    if (!this.#ensureFbos(bw, bh)) return false;

    const dotHalfSize = dotRadius * (ATLAS_TILE / (2 * ATLAS_RADIUS));
    const densityHalfSize = DENSITY_RADIUS_PX * Math.max(0.65, scale);
    const trailHalfWidth = Math.max(0.85, 1.35 * scale);
    const boundPad = isDensity ? densityHalfSize + 4 : dotHalfSize + 4;
    const isBoostedDots = !isDensity && opacityMode === 'boosted';

    // Prepare tight bounds, local peaks, and packed vertex buffer offsets in one CPU pass.
    const prepared: PreparedCloud[] = [];
    let totalPosFloats = 0;
    let totalTailFloats = 0;
    let maxBoostedPeak = 0;
    let ux0 = bw;
    let uy0 = bh;
    let ux1 = 0;
    let uy1 = 0;

    for (let i = 0; i < ordered.length; i++) {
      const cloud = ordered[i]!;
      if (cloud.races <= 0) continue;

      const withTrails = !isDensity && trails && Boolean(cloud.trails);
      const bounds = measureCloudBounds(cloud, boundPad, width, height, withTrails);
      if (!bounds) continue;

      const sx = Math.max(0, Math.floor(bounds.x0 * backingScale) - 1);
      const sy = Math.max(0, Math.floor((height - bounds.y1) * backingScale) - 1);
      const sw = Math.min(bw - sx, Math.ceil((bounds.x1 - bounds.x0) * backingScale) + 3);
      const sh = Math.min(bh - sy, Math.ceil((bounds.y1 - bounds.y0) * backingScale) + 3);
      if (sw <= 0 || sh <= 0) continue;

      if (sx < ux0) ux0 = sx;
      if (sy < uy0) uy0 = sy;
      if (sx + sw > ux1) ux1 = sx + sw;
      if (sy + sh > uy1) uy1 = sy + sh;

      let ownPeak = 1;
      if (isBoostedDots) {
        ownPeak = this.#estimateLocalPeak(
          cloud,
          dotRadius * 1.6,
          bounds.x0,
          bounds.y0,
          bounds.x1,
          bounds.y1,
          0.42
        );
        if (ownPeak > maxBoostedPeak) maxBoostedPeak = ownPeak;
      } else if (isDensity) {
        ownPeak = this.#estimateLocalPeak(
          cloud,
          densityHalfSize * 0.62,
          bounds.x0,
          bounds.y0,
          bounds.x1,
          bounds.y1,
          1.15
        );
      }

      const floats = cloud.races * 2;
      prepared.push({
        cloud,
        withTrails,
        x0: bounds.x0,
        y0: bounds.y0,
        x1: bounds.x1,
        y1: bounds.y1,
        sx,
        sy,
        sw,
        sh,
        posFloatOffset: totalPosFloats,
        tailFloatOffset: withTrails ? totalTailFloats : -1,
        ownPeak
      });
      totalPosFloats += floats;
      if (withTrails) totalTailFloats += floats;
    }

    if (prepared.length === 0) return true;

    const uw = ux1 - ux0;
    const uh = uy1 - uy0;
    if (uw <= 0 || uh <= 0) return true;

    const gl = this.#gl;
    const runnerFbo = this.#runnerFbo!;
    const compositeFbo = this.#compositeFbo!;

    // Upload all visible runners' points (and trails) in ONE bufferData call per frame to prevent driver stalls.
    if (this.#packedPos.length < totalPosFloats) {
      this.#packedPos = new Float32Array(Math.max(totalPosFloats, this.#packedPos.length * 2));
    }
    for (let i = 0; i < prepared.length; i++) {
      const item = prepared[i]!;
      this.#packedPos.set(item.cloud.points.subarray(0, item.cloud.races * 2), item.posFloatOffset);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#posBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.#packedPos.subarray(0, totalPosFloats), gl.STREAM_DRAW);

    if (totalTailFloats > 0) {
      if (this.#packedTail.length < totalTailFloats) {
        this.#packedTail = new Float32Array(Math.max(totalTailFloats, this.#packedTail.length * 2));
      }
      for (let i = 0; i < prepared.length; i++) {
        const item = prepared[i]!;
        if (item.tailFloatOffset >= 0 && item.cloud.trails) {
          this.#packedTail.set(
            item.cloud.trails.subarray(0, item.cloud.races * 2),
            item.tailFloatOffset
          );
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.#tailBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, this.#packedTail.subarray(0, totalTailFloats), gl.STREAM_DRAW);
    }

    // Sort spatially by X so paired runners overlap tightly and keep scissor regions small.
    prepared.sort((a, b) => a.sx - b.sx);

    const maxGroup = isDensity ? 4 : 2;
    const areaOverheadLimit = isDensity ? 1.55 : 1.38;
    const batches: Array<{
      items: PreparedCloud[];
      sx: number;
      sy: number;
      sw: number;
      sh: number;
    }> = [];

    let cursor = 0;
    while (cursor < prepared.length) {
      const first = prepared[cursor]!;
      const items = [first];
      let gx0 = first.sx;
      let gy0 = first.sy;
      let gx1 = first.sx + first.sw;
      let gy1 = first.sy + first.sh;
      let sumArea = first.sw * first.sh;
      cursor++;

      while (items.length < maxGroup && cursor < prepared.length) {
        const next = prepared[cursor]!;
        const nx0 = next.sx < gx0 ? next.sx : gx0;
        const ny0 = next.sy < gy0 ? next.sy : gy0;
        const nx1 = next.sx + next.sw > gx1 ? next.sx + next.sw : gx1;
        const ny1 = next.sy + next.sh > gy1 ? next.sy + next.sh : gy1;
        const nextSum = sumArea + next.sw * next.sh;
        const unionArea = (nx1 - nx0) * (ny1 - ny0);
        if (unionArea <= nextSum * areaOverheadLimit) {
          items.push(next);
          gx0 = nx0;
          gy0 = ny0;
          gx1 = nx1;
          gy1 = ny1;
          sumArea = nextSum;
          cursor++;
        } else {
          break;
        }
      }

      batches.push({ items, sx: gx0, sy: gy0, sw: gx1 - gx0, sh: gy1 - gy0 });
    }

    const hasSpotlight = ordered.some((cloud) => cloud.hovered);

    gl.viewport(0, 0, bw, bh);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.enable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);

    // Clear compositeFbo ONLY inside the union dirty rect of all clouds.
    gl.bindFramebuffer(gl.FRAMEBUFFER, compositeFbo.fbo);
    gl.scissor(ux0, uy0, uw, uh);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.blendFunc(gl.ONE, gl.ONE);

    for (let b = 0; b < batches.length; b++) {
      const batch = batches[b]!;
      const count = batch.items.length;

      // Pass 1: Accumulate 1..2 dot clouds (RG, BA) or 1..4 density clouds (R, G, B, A) into runnerFbo.
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, runnerFbo.fbo);
      gl.scissor(batch.sx, batch.sy, batch.sw, batch.sh);
      gl.colorMask(true, true, true, true);
      gl.clear(gl.COLOR_BUFFER_BIT);

      if (isDensity) {
        gl.useProgram(this.#densityProg);
        gl.bindVertexArray(this.#densityVao);
        gl.uniform2f(this.#densityLoc.resolution, width, height);
        gl.uniform1f(this.#densityLoc.halfSize, densityHalfSize);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.#posBuffer);

        for (let k = 0; k < count; k++) {
          const item = batch.items[k]!;
          gl.colorMask(k === 0, k === 1, k === 2, k === 3);
          gl.scissor(item.sx, item.sy, item.sw, item.sh);
          gl.vertexAttribPointer(
            this.#densityPosLoc,
            2,
            gl.FLOAT,
            false,
            0,
            item.posFloatOffset * 4
          );
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, item.cloud.races);
        }
      } else {
        // Draw trails first for any runner in this pair that has trails enabled.
        let trailProgramBound = false;
        for (let k = 0; k < count; k++) {
          const item = batch.items[k]!;
          if (!item.withTrails || item.tailFloatOffset < 0) continue;

          if (!trailProgramBound) {
            gl.useProgram(this.#trailProg);
            gl.bindVertexArray(this.#trailVao);
            gl.uniform2f(this.#trailLoc.resolution, width, height);
            gl.uniform1f(this.#trailLoc.halfWidth, trailHalfWidth);
            trailProgramBound = true;
          }

          gl.colorMask(k === 0, false, k === 1, false);
          gl.scissor(item.sx, item.sy, item.sw, item.sh);
          gl.bindBuffer(gl.ARRAY_BUFFER, this.#posBuffer);
          gl.vertexAttribPointer(
            this.#trailHeadLoc,
            2,
            gl.FLOAT,
            false,
            0,
            item.posFloatOffset * 4
          );
          gl.bindBuffer(gl.ARRAY_BUFFER, this.#tailBuffer);
          gl.vertexAttribPointer(
            this.#trailTailLoc,
            2,
            gl.FLOAT,
            false,
            0,
            item.tailFloatOffset * 4
          );
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, item.cloud.races);
        }

        gl.useProgram(this.#dotProg);
        gl.bindVertexArray(this.#dotVao);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.#atlas);
        gl.uniform1i(this.#dotLoc.atlas, 0);
        gl.uniform2f(this.#dotLoc.resolution, width, height);
        gl.uniform1f(this.#dotLoc.halfSize, dotHalfSize);
        gl.uniform1f(this.#dotLoc.shapeCount, SHAPE_COUNT);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.#posBuffer);

        for (let k = 0; k < count; k++) {
          const item = batch.items[k]!;
          const shapeSlot = SHAPE_INDEX.get(item.cloud.shape) ?? 0;
          gl.colorMask(k === 0, k === 0, k === 1, k === 1);
          gl.scissor(item.sx, item.sy, item.sw, item.sh);
          gl.uniform1f(this.#dotLoc.shapeIndex, shapeSlot);
          gl.vertexAttribPointer(this.#dotPosLoc, 2, gl.FLOAT, false, 0, item.posFloatOffset * 4);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, item.cloud.races);
        }
      }

      // Pass 2: Shade all runners in the batch in ONE pass into compositeFbo.
      gl.colorMask(true, true, true, true);
      gl.scissor(batch.sx, batch.sy, batch.sw, batch.sh);

      const shaderMode = isDensity ? 2 : opacityMode === 'exact' ? 0 : 1;
      for (let k = 0; k < count; k++) {
        const item = batch.items[k]!;
        const { base, core } = colorPair(item.cloud.color, dark);
        const c3 = k * 3;
        this.#batchColors[c3] = base[0];
        this.#batchColors[c3 + 1] = base[1];
        this.#batchColors[c3 + 2] = base[2];
        this.#batchCoreColors[c3] = core[0];
        this.#batchCoreColors[c3 + 1] = core[1];
        this.#batchCoreColors[c3 + 2] = core[2];

        if (isDensity) {
          this.#batchParams[k] = 1 / item.ownPeak;
        } else if (opacityMode === 'exact') {
          const alpha = stackedDotOpacity(item.cloud.races, 'exact');
          this.#batchParams[k] = -Math.log(Math.max(1e-6, 1 - Math.min(0.999999, alpha)));
        } else {
          const minFloor = Math.max(1.2, item.cloud.races * 0.004);
          const refPeak = Math.max(minFloor, item.ownPeak * 0.45 + maxBoostedPeak * 0.55);
          this.#batchParams[k] = 1 / refPeak;
        }

        this.#batchOpacities[k] = hasSpotlight && !item.cloud.hovered ? 0.16 : 1;
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, compositeFbo.fbo);
      gl.useProgram(this.#accumProg);
      gl.bindVertexArray(this.#accumVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, runnerFbo.texture);
      gl.uniform1i(this.#accumLoc.runnerCov, 0);
      gl.uniform1i(this.#accumLoc.mode, shaderMode);
      gl.uniform1i(this.#accumLoc.count, count);
      gl.uniform3fv(this.#accumLoc.color, this.#batchColors);
      gl.uniform3fv(this.#accumLoc.coreColor, this.#batchCoreColors);
      gl.uniform1fv(this.#accumLoc.param, this.#batchParams);
      gl.uniform1fv(this.#accumLoc.opacityScale, this.#batchOpacities);
      gl.uniform1f(this.#accumLoc.dark, dark ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // Pass 3: Resolve ONLY the union dirty rect into the default framebuffer and blit that exact rect.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.scissor(ux0, uy0, uw, uh);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.BLEND);
    gl.useProgram(this.#resolveProg);
    gl.bindVertexArray(this.#resolveVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, compositeFbo.texture);
    gl.uniform1i(this.#resolveLoc.composite, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindVertexArray(null);

    const srcX = ux0;
    const srcY = bh - uy1;
    const dstX = (srcX / bw) * width;
    const dstY = (srcY / bh) * height;
    const dstW = (uw / bw) * width;
    const dstH = (uh / bh) * height;

    context.save();
    context.imageSmoothingEnabled = Math.abs(backingScale - safeRatio) >= 0.01;
    context.drawImage(this.#canvas, srcX, srcY, uw, uh, dstX, dstY, dstW, dstH);
    context.restore();

    if (isAnimating && typeof performance !== 'undefined') {
      const elapsed = performance.now() - now;
      this.#emaRenderMs =
        this.#emaRenderMs === 0 ? elapsed : this.#emaRenderMs * 0.6 + elapsed * 0.4;
      if (this.#emaRenderMs > 14 && this.#adaptiveScaleFactor > 0.5) {
        this.#adaptiveScaleFactor = Math.max(0.5, this.#adaptiveScaleFactor - 0.25);
        this.#emaRenderMs = 0;
        this.#fastStreak = 0;
      } else if (this.#emaRenderMs < 3.5 && this.#adaptiveScaleFactor < 1) {
        this.#fastStreak++;
        if (this.#fastStreak >= 20) {
          this.#adaptiveScaleFactor = Math.min(1, this.#adaptiveScaleFactor + 0.125);
          this.#emaRenderMs = 0;
          this.#fastStreak = 0;
        }
      } else {
        this.#fastStreak = 0;
      }
    }

    return true;
  }
}

let sharedRenderer: EnsembleWebGLRenderer | null | undefined;

/**
 * Renders stacked dots or 2D density contours on the GPU using WebGL2 half-float accumulation,
 * returning false when WebGL2 float FBOs are unavailable so the Canvas 2D fallback runs seamlessly.
 */
export function renderEnsembleWebGL(
  context: Paint2D,
  ordered: ProjectedRunnerCloud[],
  dotRadius: number,
  scale: number,
  options: EnsembleDrawOptions
): boolean {
  if (sharedRenderer === undefined || sharedRenderer?.isLost) {
    sharedRenderer = EnsembleWebGLRenderer.create() ?? null;
  }

  if (!sharedRenderer) return false;

  return sharedRenderer.render(context, ordered, dotRadius, scale, options);
}
