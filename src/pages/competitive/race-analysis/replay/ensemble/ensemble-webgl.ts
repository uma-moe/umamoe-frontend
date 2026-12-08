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
const ATLAS_RADIUS = 16;
const STACKED_INTERIOR_ALPHA = 0.36;
const DENSITY_RADIUS_PX = 19;
const MIN_TRAIL_LENGTH_PX = 0.75;
const MAX_BACKING_PIXELS = 4_000_000;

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

const DOT_FRAG = `#version 300 es
precision mediump float;
uniform sampler2D uAtlas;
in vec2 vUv;
out vec4 fragColor;

void main() {
  vec2 sg = texture(uAtlas, vUv).rg;
  if (sg.r < 0.004 && sg.g < 0.004) discard;
  fragColor = vec4(sg.r, sg.g, 0.0, 0.0);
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
  fragColor = vec4(cov, 0.0, 0.0, 0.0);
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

const DENSITY_FRAG = `#version 300 es
precision mediump float;
in vec2 vLocal;
out vec4 fragColor;

void main() {
  float r2 = dot(vLocal, vLocal);
  if (r2 >= 1.0) discard;
  const float edge = 0.0111089965; // exp(-4.5)
  float w = (exp(-r2 * 4.5) - edge) / (1.0 - edge);
  fragColor = vec4(w, 0.0, 0.0, 0.0);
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
uniform vec3 uColor;
uniform vec3 uCoreColor;
uniform int uMode; // 0 = exact 1/N, 1 = boosted dots, 2 = density contours
uniform float uParam; // mode 0: -log(1 - dotAlpha), mode 1: 1/refPeak, mode 2: 1/peak
uniform float uOpacityScale;
uniform float uDark;
in vec2 vUv;
out vec4 fragColor;

void main() {
  vec2 covHalo = texture(uRunnerCov, vUv).rg;
  float cov = covHalo.r;
  float haloCov = covHalo.g;
  if (cov <= 1e-5 && haloCov <= 1e-5) discard;

  float a = 0.0;
  float core = 0.0;
  float haloAlpha = 0.0;

  if (uMode == 0) {
    a = 1.0 - exp(-cov * uParam);
    core = smoothstep(0.38, 0.92, a);
    float haloNorm = 1.0 - exp(-haloCov * uParam);
    haloAlpha = haloNorm * 0.42 * (1.0 - a);
  } else if (uMode == 1) {
    float norm = max(0.0, cov * uParam);
    // Keep isolated 1-race outliers subtle (~13%) while lifting mid clusters and glowing modal cores.
    float shaped = pow(norm, 1.15);
    a = 1.0 - exp(-2.35 * shaped);
    float ridge = 0.07 * smoothstep(0.48, 0.64, norm);
    a = min(0.97, a + ridge);
    core = smoothstep(0.52, 1.05, norm);
    float haloNorm = clamp(haloCov * uParam * 0.9, 0.0, 1.0);
    haloAlpha = haloNorm * 0.46 * (1.0 - a);
  } else {
    float norm = cov * uParam;
    if (norm < 0.08) discard;

    float fill =
      0.13 * smoothstep(0.09, 0.18, norm) +
      0.20 * smoothstep(0.38, 0.47, norm) +
      0.24 * smoothstep(0.68, 0.76, norm);

    float grad = max(0.018, length(vec2(dFdx(norm), dFdy(norm))));
    float ring1 = max(0.0, 1.0 - abs(norm - 0.18) / (grad * 1.30)) * 0.30;
    float ring2 = max(0.0, 1.0 - abs(norm - 0.45) / (grad * 1.20)) * 0.34;
    float ring3 = max(0.0, 1.0 - abs(norm - 0.74) / (grad * 1.15)) * 0.32;

    a = min(0.90, fill + ring1 + ring2 + ring3);
    core = smoothstep(0.68, 0.98, norm);
  }

  a *= uOpacityScale;
  haloAlpha *= uOpacityScale;
  float finalA = min(0.996, a + haloAlpha);
  if (finalA < 0.001) discard;

  vec3 col = mix(uColor, uCoreColor, core * 0.56);
  vec3 haloCol = uDark > 0.5 ? vec3(0.04, 0.09, 0.05) : vec3(0.96, 0.98, 0.96);
  vec3 finalCol = (col * a + haloCol * haloAlpha) / max(1e-4, finalA);
  float depth = -log(max(1e-4, 1.0 - finalA));
  fragColor = vec4(finalCol * depth, depth);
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
      outlineWidth: 3.2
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

function colorPair(
  hex: string,
  dark: boolean
): { base: [number, number, number]; core: [number, number, number] } {
  const [r, g, b] = parseHexRgb(hex);
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;

  if (dark) {
    return {
      base: [rn, gn, bn],
      core: [rn + (1 - rn) * 0.44, gn + (1 - gn) * 0.44, bn + (1 - bn) * 0.44]
    };
  }

  return {
    base: [rn, gn, bn],
    core: [rn * 0.32, gn * 0.32, bn * 0.32]
  };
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
    if (Number.isFinite(x) && Number.isFinite(y)) {
      if (x - pad < minX) minX = x - pad;
      if (x + pad > maxX) maxX = x + pad;
      if (y - pad < minY) minY = y - pad;
      if (y + pad > maxY) maxY = y + pad;
    }

    if (trails) {
      const tx = trails[i * 2]!;
      const ty = trails[i * 2 + 1]!;
      if (Number.isFinite(tx) && Number.isFinite(ty)) {
        if (tx - pad < minX) minX = tx - pad;
        if (tx + pad > maxX) maxX = tx + pad;
        if (ty - pad < minY) minY = ty - pad;
        if (ty + pad > maxY) maxY = ty + pad;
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
  #posCapacity = 0;
  #tailCapacity = 0;

  #dotProg: WebGLProgram;
  #dotVao: WebGLVertexArrayObject;
  #dotLoc: {
    resolution: WebGLUniformLocation | null;
    halfSize: WebGLUniformLocation | null;
    shapeIndex: WebGLUniformLocation | null;
    shapeCount: WebGLUniformLocation | null;
    atlas: WebGLUniformLocation | null;
  };

  #trailProg: WebGLProgram;
  #trailVao: WebGLVertexArrayObject;
  #trailLoc: {
    resolution: WebGLUniformLocation | null;
    halfWidth: WebGLUniformLocation | null;
  };

  #densityProg: WebGLProgram;
  #densityVao: WebGLVertexArrayObject;
  #densityLoc: {
    resolution: WebGLUniformLocation | null;
    halfSize: WebGLUniformLocation | null;
  };

  #accumProg: WebGLProgram;
  #accumVao: WebGLVertexArrayObject;
  #accumLoc: {
    runnerCov: WebGLUniformLocation | null;
    color: WebGLUniformLocation | null;
    coreColor: WebGLUniformLocation | null;
    mode: WebGLUniformLocation | null;
    param: WebGLUniformLocation | null;
    opacityScale: WebGLUniformLocation | null;
    dark: WebGLUniformLocation | null;
  };

  #resolveProg: WebGLProgram;
  #resolveVao: WebGLVertexArrayObject;
  #resolveLoc: {
    composite: WebGLUniformLocation | null;
  };

  #runnerFbo: FboTarget | undefined;
  #compositeFbo: FboTarget | undefined;
  #coarseGrid = new Float32Array(0);
  #lost = false;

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
      color: gl.getUniformLocation(accumProg, 'uColor'),
      coreColor: gl.getUniformLocation(accumProg, 'uCoreColor'),
      mode: gl.getUniformLocation(accumProg, 'uMode'),
      param: gl.getUniformLocation(accumProg, 'uParam'),
      opacityScale: gl.getUniformLocation(accumProg, 'uOpacityScale'),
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

  #uploadPos(points: Float32Array, count: number) {
    const gl = this.#gl;
    const needed = count * 2;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#posBuffer);
    if (needed > this.#posCapacity) {
      this.#posCapacity = Math.max(needed, this.#posCapacity * 2);
      gl.bufferData(gl.ARRAY_BUFFER, this.#posCapacity * 4, gl.DYNAMIC_DRAW);
    }

    gl.bufferSubData(gl.ARRAY_BUFFER, 0, points.subarray(0, needed));
  }

  #uploadTail(trails: Float32Array, count: number) {
    const gl = this.#gl;
    const needed = count * 2;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#tailBuffer);
    if (needed > this.#tailCapacity) {
      this.#tailCapacity = Math.max(needed, this.#tailCapacity * 2);
      gl.bufferData(gl.ARRAY_BUFFER, this.#tailCapacity * 4, gl.DYNAMIC_DRAW);
    }

    gl.bufferSubData(gl.ARRAY_BUFFER, 0, trails.subarray(0, needed));
  }

  /** Fast O(N) CPU estimate of local 2D overlap peak so Boosted and Density avoid GPU readbacks. */
  #estimateLocalPeak(
    cloud: ProjectedRunnerCloud,
    cellSize: number,
    width: number,
    height: number,
    multiplier: number
  ): number {
    const cell = Math.max(6, cellSize);
    const invCell = 1 / cell;
    const gw = Math.max(2, Math.ceil(width * invCell) + 1);
    const gh = Math.max(2, Math.ceil(height * invCell) + 1);
    const size = gw * gh;

    if (this.#coarseGrid.length < size) this.#coarseGrid = new Float32Array(size);
    this.#coarseGrid.fill(0, 0, size);

    const grid = this.#coarseGrid;
    const points = cloud.points;
    let peak = 0;

    for (let i = 0; i < cloud.races; i++) {
      const gx = points[i * 2]! * invCell;
      const gy = points[i * 2 + 1]! * invCell;
      if (!Number.isFinite(gx) || !Number.isFinite(gy)) continue;

      const x0 = Math.floor(gx);
      const y0 = Math.floor(gy);
      if (x0 < 0 || y0 < 0 || x0 >= gw - 1 || y0 >= gh - 1) continue;

      const fx = gx - x0;
      const fy = gy - y0;
      const fx0 = 1 - fx;
      const fy0 = 1 - fy;

      const i00 = y0 * gw + x0;
      const v00 = (grid[i00] = grid[i00]! + fx0 * fy0);
      const v10 = (grid[i00 + 1] = grid[i00 + 1]! + fx * fy0);
      const v01 = (grid[i00 + gw] = grid[i00 + gw]! + fx0 * fy);
      const v11 = (grid[i00 + gw + 1] = grid[i00 + gw + 1]! + fx * fy);

      if (v00 > peak) peak = v00;
      if (v10 > peak) peak = v10;
      if (v01 > peak) peak = v01;
      if (v11 > peak) peak = v11;
    }

    return Math.max(1, peak * multiplier);
  }

  render(
    context: Paint2D,
    ordered: ProjectedRunnerCloud[],
    dotRadius: number,
    scale: number,
    options: EnsembleDrawOptions
  ): boolean {
    if (this.isLost) return false;

    const { width, height, mode, opacityMode, trails, dark, pixelRatio } = options;
    const safeRatio = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
    let backingScale = Math.max(1, Math.min(2, safeRatio));
    const cssArea = Math.max(1, width * height);
    while (backingScale > 1 && cssArea * backingScale * backingScale > MAX_BACKING_PIXELS) {
      backingScale = Math.max(1, backingScale - 0.5);
    }

    const bw = Math.max(1, Math.ceil(width * backingScale));
    const bh = Math.max(1, Math.ceil(height * backingScale));
    if (this.#canvas.width !== bw || this.#canvas.height !== bh) {
      this.#canvas.width = bw;
      this.#canvas.height = bh;
    }

    if (!this.#ensureFbos(bw, bh)) return false;

    const gl = this.#gl;
    const runnerFbo = this.#runnerFbo!;
    const compositeFbo = this.#compositeFbo!;
    const isDensity = mode === 'density';
    const dotHalfSize = dotRadius * (ATLAS_TILE / (2 * ATLAS_RADIUS));
    const densityHalfSize = DENSITY_RADIUS_PX * Math.max(0.65, scale);
    const trailHalfWidth = Math.max(0.85, 1.35 * scale);
    const boundPad = isDensity ? densityHalfSize + 4 : dotHalfSize + 4;

    gl.viewport(0, 0, bw, bh);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);

    // Clear shared order-independent optical-depth composite buffer.
    gl.bindFramebuffer(gl.FRAMEBUFFER, compositeFbo.fbo);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const hasSpotlight = ordered.some((cloud) => cloud.hovered);
    const isBoostedDots = !isDensity && opacityMode === 'boosted';
    let boostedPeaks: number[] | undefined;
    let maxBoostedPeak = 0;
    if (isBoostedDots) {
      boostedPeaks = ordered.map((cloud) => {
        if (cloud.races <= 0) return 0;
        // Calibrate against the hollow-interior shape mask's ~0.42 average pixel fill so peaks hit norm ≈ 1.
        const p = this.#estimateLocalPeak(cloud, dotRadius * 1.6, width, height, 0.42);
        if (p > maxBoostedPeak) maxBoostedPeak = p;
        return p;
      });
    }

    let drewAny = false;

    for (let cloudIndex = 0; cloudIndex < ordered.length; cloudIndex++) {
      const cloud = ordered[cloudIndex]!;
      if (cloud.races <= 0) continue;

      const withTrails = !isDensity && trails && Boolean(cloud.trails);
      const bounds = measureCloudBounds(cloud, boundPad, width, height, withTrails);
      if (!bounds) continue;

      const sx = Math.max(0, Math.floor(bounds.x0 * backingScale) - 1);
      const sy = Math.max(0, Math.floor((height - bounds.y1) * backingScale) - 1);
      const sw = Math.min(bw - sx, Math.ceil((bounds.x1 - bounds.x0) * backingScale) + 3);
      const sh = Math.min(bh - sy, Math.ceil((bounds.y1 - bounds.y0) * backingScale) + 3);
      if (sw <= 0 || sh <= 0) continue;

      drewAny = true;

      // Pass 1: Accumulate this runner's exact floating-point coverage into runnerFbo.
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, runnerFbo.fbo);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(sx, sy, sw, sh);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.blendFunc(gl.ONE, gl.ONE);

      this.#uploadPos(cloud.points, cloud.races);

      if (isDensity) {
        gl.useProgram(this.#densityProg);
        gl.bindVertexArray(this.#densityVao);
        gl.uniform2f(this.#densityLoc.resolution, width, height);
        gl.uniform1f(this.#densityLoc.halfSize, densityHalfSize);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, cloud.races);
      } else {
        if (withTrails && cloud.trails) {
          this.#uploadTail(cloud.trails, cloud.races);
          gl.useProgram(this.#trailProg);
          gl.bindVertexArray(this.#trailVao);
          gl.uniform2f(this.#trailLoc.resolution, width, height);
          gl.uniform1f(this.#trailLoc.halfWidth, trailHalfWidth);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, cloud.races);
        }

        const shapeSlot = SHAPE_INDEX.get(cloud.shape) ?? 0;
        gl.useProgram(this.#dotProg);
        gl.bindVertexArray(this.#dotVao);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.#atlas);
        gl.uniform1i(this.#dotLoc.atlas, 0);
        gl.uniform2f(this.#dotLoc.resolution, width, height);
        gl.uniform1f(this.#dotLoc.halfSize, dotHalfSize);
        gl.uniform1f(this.#dotLoc.shapeIndex, shapeSlot);
        gl.uniform1f(this.#dotLoc.shapeCount, SHAPE_COUNT);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, cloud.races);
      }

      // Pass 2: Shade density & accumulate order-independently into compositeFbo.
      const { base, core } = colorPair(cloud.color, dark);
      let shaderMode = 1;
      let shaderParam = 1;

      if (isDensity) {
        shaderMode = 2;
        shaderParam =
          1 / this.#estimateLocalPeak(cloud, densityHalfSize * 0.62, width, height, 1.15);
      } else if (opacityMode === 'exact') {
        shaderMode = 0;
        const alpha = stackedDotOpacity(cloud.races, 'exact');
        shaderParam = -Math.log(Math.max(1e-6, 1 - Math.min(0.999999, alpha)));
      } else {
        const ownPeak = boostedPeaks?.[cloudIndex] ?? 1;
        const minFloor = Math.max(1.2, cloud.races * 0.004);
        const refPeak = Math.max(minFloor, ownPeak * 0.45 + maxBoostedPeak * 0.55);
        shaderParam = 1 / refPeak;
      }

      const opacityScale = hasSpotlight && !cloud.hovered ? 0.16 : 1;

      gl.bindFramebuffer(gl.FRAMEBUFFER, compositeFbo.fbo);
      gl.useProgram(this.#accumProg);
      gl.bindVertexArray(this.#accumVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, runnerFbo.texture);
      gl.uniform1i(this.#accumLoc.runnerCov, 0);
      gl.uniform3f(this.#accumLoc.color, base[0], base[1], base[2]);
      gl.uniform3f(this.#accumLoc.coreColor, core[0], core[1], core[2]);
      gl.uniform1i(this.#accumLoc.mode, shaderMode);
      gl.uniform1f(this.#accumLoc.param, shaderParam);
      gl.uniform1f(this.#accumLoc.opacityScale, opacityScale);
      gl.uniform1f(this.#accumLoc.dark, dark ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (drewAny) {
      gl.disable(gl.BLEND);
      gl.useProgram(this.#resolveProg);
      gl.bindVertexArray(this.#resolveVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, compositeFbo.texture);
      gl.uniform1i(this.#resolveLoc.composite, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.bindTexture(gl.TEXTURE_2D, null);

      context.save();
      context.imageSmoothingEnabled = Math.abs(backingScale - safeRatio) >= 0.01;
      context.drawImage(this.#canvas, 0, 0, bw, bh, 0, 0, width, height);
      context.restore();
    }

    gl.bindVertexArray(null);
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
