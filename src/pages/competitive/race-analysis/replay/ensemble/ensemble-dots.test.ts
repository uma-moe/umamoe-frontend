import { describe, expect, it, vi } from 'vitest';
import type { Paint2D } from '../stage/canvas/canvas-paint';
import { drawEnsembleOverlay, type ProjectedRunnerCloud } from './draw-ensemble';
import {
  DotSpriteCache,
  ENSEMBLE_DOT_IDENTITIES,
  drawDotShape,
  ensembleDotStyle,
  formatDotOpacity,
  parseHexRgb,
  stackedDotOpacity
} from './ensemble-dots';

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex).map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function mockPaintContext(events?: string[]) {
  const calls: string[] = [];
  const alphas: number[] = [];
  const drawImages: Array<{ args: number[]; smoothing: boolean }> = [];
  let globalAlpha = 1;

  const context = {
    get globalAlpha() {
      return globalAlpha;
    },
    set globalAlpha(value: number) {
      globalAlpha = value;
      alphas.push(value);
    },
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    imageSmoothingEnabled: true,
    save: vi.fn(() => calls.push('save')),
    restore: vi.fn(() => calls.push('restore')),
    translate: vi.fn(() => calls.push('translate')),
    beginPath: vi.fn(() => calls.push('beginPath')),
    closePath: vi.fn(() => calls.push('closePath')),
    moveTo: vi.fn(() => calls.push('moveTo')),
    lineTo: vi.fn(() => calls.push('lineTo')),
    arc: vi.fn(() => calls.push('arc')),
    roundRect: vi.fn(() => calls.push('roundRect')),
    fill: vi.fn(() => calls.push('fill')),
    fillRect: vi.fn(() => calls.push('fillRect')),
    stroke: vi.fn(() => calls.push('stroke')),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    fillText: vi.fn((text: string) => calls.push('text:' + text)),
    measureText: vi.fn((text: string) => ({ width: text.length * 6 })),
    drawImage: vi.fn((_source: unknown, ...rest: number[]) => {
      calls.push('drawImage');
      drawImages.push({ args: rest, smoothing: context.imageSmoothingEnabled });
      events?.push('drawImage');
    }),
    setTransform: vi.fn(),
    clearRect: vi.fn()
  };

  return { context: context as unknown as Paint2D, calls, alphas, drawImages };
}

function spyScratchCanvas(events?: string[]) {
  const putImages: Array<{
    image: ImageData;
    width: number;
    height: number;
    rect: number[];
  }> = [];
  const clearRects: Array<{
    width: number;
    height: number;
    rect: [number, number, number, number];
  }> = [];
  const maskTransforms: Array<{ size: number; scaleX: number; scaleY: number }> = [];

  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement
  ) {
    const canvas = this;
    let lastTransform: number[] = [1, 0, 0, 1, 0, 0];

    return {
      ...mockPaintContext().context,
      setTransform: vi.fn((...args: number[]) => {
        lastTransform = args;
      }),
      clearRect: vi.fn((x: number, y: number, w: number, h: number) => {
        clearRects.push({
          width: canvas.width,
          height: canvas.height,
          rect: [x, y, w, h]
        });
        events?.push(`clearRect:${x},${y},${w},${h}`);
      }),
      createImageData: (width: number, height: number) => ({
        width,
        height,
        data: new Uint8ClampedArray(width * height * 4)
      }),
      // Return an opaque 3x3 center block so getMask extracts a valid deterministic mask in jsdom.
      getImageData: (_x: number, _y: number, width: number, height: number) => {
        maskTransforms.push({
          size: width,
          scaleX: lastTransform[0] ?? 1,
          scaleY: lastTransform[3] ?? 1
        });
        const data = new Uint8ClampedArray(width * height * 4);
        const mid = Math.floor(width / 2);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const idx = ((mid + dy) * width + (mid + dx)) * 4;
            data[idx] = 255;
            data[idx + 1] = 255;
            data[idx + 2] = 255;
            data[idx + 3] = 255;
          }
        }

        return { width, height, data };
      },
      putImageData: (image: ImageData, ...rest: number[]) => {
        putImages.push({ image, width: canvas.width, height: canvas.height, rect: rest });
        events?.push('putImageData');
      }
    } as unknown as CanvasRenderingContext2D;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext);

  return {
    putImages,
    clearRects,
    maskTransforms,
    restore: () => spy.mockRestore()
  };
}

function makeCloud(
  index: number,
  races: number,
  options: { withTrails?: boolean; stackedAt?: [number, number] } = {}
): ProjectedRunnerCloud {
  const points = new Float32Array(races * 2);
  const trails = options.withTrails ? new Float32Array(races * 2) : undefined;

  for (let race = 0; race < races; race++) {
    points[race * 2] = options.stackedAt ? options.stackedAt[0] : 100 + race * 2;
    points[race * 2 + 1] = options.stackedAt ? options.stackedAt[1] : 80 + (race % 5) * 10;

    if (trails) {
      trails[race * 2] = points[race * 2]! - 12;
      trails[race * 2 + 1] = points[race * 2 + 1]! - 2;
    }
  }

  const style = ensembleDotStyle(index, true);
  return {
    index,
    name: 'Uma ' + (index + 1),
    color: style.color,
    shape: style.shape,
    selected: index === 0,
    races,
    points,
    ...(trails ? { trails } : {}),
    median: { x: 150, y: 100 },
    alongTrack: {
      p10: { x: 110, y: 100 },
      p25: { x: 130, y: 100 },
      p75: { x: 170, y: 100 },
      p90: { x: 190, y: 100 }
    },
    acrossLane: {
      p10: { x: 150, y: 80 },
      p25: { x: 150, y: 90 },
      p75: { x: 150, y: 110 },
      p90: { x: 150, y: 120 }
    },
    finishedCount: 0
  };
}

describe('ensemble dot identities and opacity scaling', () => {
  it('assigns 18 unique shapes and 3:1+ contrast colors on dark and light turf and dirt', () => {
    expect(ENSEMBLE_DOT_IDENTITIES).toHaveLength(18);
    expect(new Set(ENSEMBLE_DOT_IDENTITIES.map((entry) => entry.shape)).size).toBe(18);
    expect(new Set(ENSEMBLE_DOT_IDENTITIES.map((entry) => entry.dark)).size).toBe(18);
    expect(new Set(ENSEMBLE_DOT_IDENTITIES.map((entry) => entry.light)).size).toBe(18);

    const surfaces = {
      darkTurf: '#2f5137',
      darkDirt: '#5e4734',
      lightTurf: '#86b77c',
      lightDirt: '#c09a6c'
    };

    for (const entry of ENSEMBLE_DOT_IDENTITIES) {
      expect(contrastRatio(entry.dark, surfaces.darkTurf)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(entry.dark, surfaces.darkDirt)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(entry.light, surfaces.lightTurf)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(entry.light, surfaces.lightDirt)).toBeGreaterThanOrEqual(3);
    }

    const firstDark = ensembleDotStyle(0, true);
    const firstLight = ensembleDotStyle(0, false);
    expect(firstDark.shape).toBe(firstLight.shape);
    expect(firstDark.color).not.toBe(firstLight.color);

    // Wrapping and edge indices stay deterministic and never throw.
    expect(ensembleDotStyle(18, true)).toEqual(firstDark);
    expect(ensembleDotStyle(-1, true)).toEqual(ensembleDotStyle(17, true));
    expect(ensembleDotStyle(Number.NaN, true)).toEqual(firstDark);

    // Every shape renders cleanly both plain and with centered outline halos.
    const paint = mockPaintContext();
    for (const entry of ENSEMBLE_DOT_IDENTITIES) {
      drawDotShape(paint.context, entry.shape, 7, entry.dark, { outline: '#111827' });
    }
    expect(paint.calls.length).toBeGreaterThan(100);
  });

  it('scales exact per-dot opacity by 1 / race count and boosts sparse batches cleanly', () => {
    expect(stackedDotOpacity(1, 'exact')).toBe(1);
    expect(stackedDotOpacity(0, 'exact')).toBe(1);
    expect(stackedDotOpacity(10, 'exact')).toBeCloseTo(0.1);
    expect(stackedDotOpacity(100, 'exact')).toBeCloseTo(0.01);
    expect(stackedDotOpacity(200, 'exact')).toBeCloseTo(0.005);
    expect(stackedDotOpacity(1000, 'exact')).toBeCloseTo(0.001);

    expect(stackedDotOpacity(1, 'boosted')).toBe(1);
    expect(stackedDotOpacity(100, 'boosted')).toBeCloseTo(0.1);
    expect(stackedDotOpacity(1000, 'boosted')).toBeGreaterThanOrEqual(0.03);
    expect(stackedDotOpacity(1000, 'boosted')).toBeLessThan(stackedDotOpacity(100, 'boosted'));

    expect(formatDotOpacity(1)).toBe('1');
    expect(formatDotOpacity(0.01)).toBe('0.01');
    expect(formatDotOpacity(0.005)).toBe('0.005');
    expect(parseHexRgb('#ff6680')).toEqual([255, 102, 128]);
    expect(parseHexRgb('invalid')).toEqual([255, 255, 255]);
  });

  it('renders exact 1/1000 stacking without 8-bit underflow, boosted dots with trails, density KDE, spread, and empty notice', () => {
    const sprites = new DotSpriteCache();
    const baseOptions = {
      width: 600,
      height: 300,
      opacityMode: 'exact' as const,
      trails: true,
      dark: true,
      pixelRatio: 1,
      totalRunners: 2,
      sprites,
      fontFamily: 'sans-serif',
      textColor: '#ffffff',
      pillBackground: '#111827',
      pillBorder: '#374151',
      medianOutline: '#111827'
    };

    const putImages: Array<{ image: ImageData; rect: number[] }> = [];
    const scratchGetContext = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation((() => ({
        ...mockPaintContext().context,
        createImageData: (width: number, height: number) => ({
          width,
          height,
          data: new Uint8ClampedArray(width * height * 4)
        }),
        // Return an opaque 3x3 center block so getMask extracts a valid deterministic mask in jsdom.
        getImageData: (_x: number, _y: number, width: number, height: number) => {
          const data = new Uint8ClampedArray(width * height * 4);
          const mid = Math.floor(width / 2);
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const idx = ((mid + dy) * width + (mid + dx)) * 4;
              data[idx] = 255;
              data[idx + 1] = 255;
              data[idx + 2] = 255;
              data[idx + 3] = 255;
            }
          }

          return { width, height, data };
        },
        putImageData: (image: ImageData, ...rest: number[]) => {
          putImages.push({ image, rect: rest });
        }
      })) as unknown as typeof HTMLCanvasElement.prototype.getContext);

    try {
      // Exact 1/1000 stacking: 1000 dots at (120, 100) must accumulate to 1 - 0.999^1000 (~0.632 -> 161/255).
      const thousand = mockPaintContext();
      drawEnsembleOverlay(thousand.context, [makeCloud(0, 1000, { stackedAt: [120, 100] })], {
        ...baseOptions,
        mode: 'dots',
        trails: false
      });
      expect(putImages).toHaveLength(1);
      const thousandPixel = (100 * 600 + 120) * 4;
      const thousandAlpha = putImages[0]!.image.data[thousandPixel + 3]!;
      expect(thousandAlpha).toBeGreaterThanOrEqual(158);
      expect(thousandAlpha).toBeLessThanOrEqual(164);

      // Multi-runner exact batch uploads ONE combined ImageData and blends overlapping runners.
      const beforeMulti = putImages.length;
      const multi = mockPaintContext();
      drawEnsembleOverlay(
        multi.context,
        [
          makeCloud(0, 500, { stackedAt: [140, 100] }),
          makeCloud(1, 500, { stackedAt: [140, 100] })
        ],
        { ...baseOptions, mode: 'dots', trails: false }
      );
      expect(putImages).toHaveLength(beforeMulti + 1);
      const multiAlpha = putImages.at(-1)!.image.data[(100 * 600 + 140) * 4 + 3]!;
      // Two stacked 0.632 layers via source-over give ~0.865 -> ~221/255.
      expect(multiAlpha).toBeGreaterThan(210);

      // Even a 10-dot sub-cluster inside a 1000-race batch stays non-zero (~3/255 instead of vanishing to 0).
      const sparseCloud = makeCloud(1, 1000, { stackedAt: [400, 150] });
      for (let race = 0; race < 10; race++) {
        sparseCloud.points[race * 2] = 200;
        sparseCloud.points[race * 2 + 1] = 150;
      }

      const sparse = mockPaintContext();
      drawEnsembleOverlay(sparse.context, [sparseCloud], {
        ...baseOptions,
        mode: 'dots',
        trails: false
      });
      const sparseAlpha = putImages.at(-1)!.image.data[(150 * 600 + 200) * 4 + 3]!;
      expect(sparseAlpha).toBeGreaterThanOrEqual(2);
      expect(sparseAlpha).toBeLessThanOrEqual(4);

      // Direct boosted path (dotAlpha = 0.1 >= 0.05) stamps sprites directly and stacks trails in batches.
      const boosted = mockPaintContext();
      drawEnsembleOverlay(boosted.context, [makeCloud(0, 100, { withTrails: true })], {
        ...baseOptions,
        mode: 'dots',
        opacityMode: 'boosted'
      });
      expect(boosted.alphas).toContain(0.1);
      expect(boosted.calls.filter((call) => call === 'stroke').length).toBeGreaterThan(1);
      expect(boosted.calls).toContain('drawImage');

      // Spread mode respects dotScale and draws bell curve fills, ridge strokes, bands, and medians.
      const spreadCloudA = makeCloud(0, 10);
      spreadCloudA.bellCurve = {
        baseline: Array.from({ length: 11 }, (_, i) => ({ x: 100 + i * 10, y: 100 })),
        normals: Array.from({ length: 11 }, () => ({ x: 0, y: -1 })),
        density: Float32Array.from([0, 0.02, 0.05, 0.1, 0.16, 0.2, 0.16, 0.1, 0.05, 0.02, 0]),
        peak: 0.2,
        p25Index: 3,
        medianIndex: 5,
        p75Index: 7
      };
      const spread = mockPaintContext();
      drawEnsembleOverlay(spread.context, [spreadCloudA, makeCloud(1, 10)], {
        ...baseOptions,
        mode: 'spread',
        dotScale: 0.5
      });
      expect(spread.calls).toContain('fill');
      expect(spread.calls).toContain('stroke');
      expect(spread.calls).toContain('drawImage');

      // Density KDE writes non-zero pixels strictly inside the runner's bounding rect.
      const beforeDensity = putImages.length;
      const density = mockPaintContext();
      drawEnsembleOverlay(density.context, [makeCloud(0, 40)], {
        ...baseOptions,
        mode: 'density'
      });
      expect(putImages).toHaveLength(beforeDensity + 1);
      const densityEntry = putImages.at(-1)!;
      const nonZeroAlphaPixels = Array.from(
        { length: densityEntry.image.data.length / 4 },
        (_, i) => densityEntry.image.data[i * 4 + 3]!
      ).filter((alpha) => alpha > 0);
      expect(nonZeroAlphaPixels.length).toBeGreaterThan(0);

      const empty = mockPaintContext();
      drawEnsembleOverlay(empty.context, [], {
        ...baseOptions,
        mode: 'dots',
        totalRunners: 9
      });
      expect(empty.calls).toContain('text:All Umas hidden. Toggle Umas below to compare.');

      const collapsed = mockPaintContext();
      drawEnsembleOverlay(collapsed.context, [makeCloud(0, 10)], {
        ...baseOptions,
        width: 0,
        height: 0,
        mode: 'dots'
      });
      expect(collapsed.calls).toEqual([]);
    } finally {
      scratchGetContext.mockRestore();
    }
  });

  it('rasterizes continuous gap-free trails in drawExactBatch across directions and clipped edges', () => {
    const sprites = new DotSpriteCache();
    const scratch = spyScratchCanvas();
    const baseOptions = {
      width: 400,
      height: 240,
      mode: 'dots' as const,
      opacityMode: 'exact' as const,
      trails: true,
      dark: true,
      pixelRatio: 1,
      totalRunners: 1,
      sprites,
      fontFamily: 'sans-serif',
      textColor: '#ffffff',
      pillBackground: '#111827',
      pillBorder: '#374151',
      medianOutline: '#111827'
    };

    const makeTrailCloud = (from: [number, number], to: [number, number], races = 100) => {
      const cloud = makeCloud(0, races, { stackedAt: to, withTrails: true });
      for (let race = 0; race < races; race++) {
        cloud.trails![race * 2] = from[0];
        cloud.trails![race * 2 + 1] = from[1];
      }

      return cloud;
    };

    const alphaAt = (image: ImageData, x: number, y: number) =>
      image.data[(y * image.width + x) * 4 + 3]!;

    try {
      // Long horizontal trail (120 px, beyond the old 80-step / 2 px cap) has zero gaps.
      drawEnsembleOverlay(
        mockPaintContext().context,
        [makeTrailCloud([120, 100], [240, 100])],
        baseOptions
      );
      const horiz = scratch.putImages.at(-1)!.image;
      const horizGaps: number[] = [];
      for (let x = 120; x <= 240; x++) {
        if (alphaAt(horiz, x, 100) === 0) horizGaps.push(x);
      }
      expect(horizGaps).toEqual([]);

      // Reversed horizontal trail (dx < 0) also stays continuous.
      drawEnsembleOverlay(
        mockPaintContext().context,
        [makeTrailCloud([260, 140], [160, 140])],
        baseOptions
      );
      const reversed = scratch.putImages.at(-1)!.image;
      const reversedGaps: number[] = [];
      for (let x = 160; x <= 260; x++) {
        if (alphaAt(reversed, x, 140) === 0) reversedGaps.push(x);
      }
      expect(reversedGaps).toEqual([]);

      // Vertical trail (|dy| > |dx|) covers every row continuously.
      drawEnsembleOverlay(
        mockPaintContext().context,
        [makeTrailCloud([180, 60], [180, 180])],
        baseOptions
      );
      const vertical = scratch.putImages.at(-1)!.image;
      const verticalGaps: number[] = [];
      for (let y = 60; y <= 180; y++) {
        if (alphaAt(vertical, 180, y) === 0) verticalGaps.push(y);
      }
      expect(verticalGaps).toEqual([]);

      // 150 px diagonal trail has zero gaps in every column along the slope.
      drawEnsembleOverlay(
        mockPaintContext().context,
        [makeTrailCloud([100, 70], [220, 160])],
        baseOptions
      );
      const diagonal = scratch.putImages.at(-1)!.image;
      const diagonalGaps: number[] = [];
      for (let x = 100; x <= 220; x++) {
        const y = Math.floor(70 + ((x + 0.5 - 100) / 120) * 90);
        if (alphaAt(diagonal, x, y) === 0) diagonalGaps.push(x);
      }
      expect(diagonalGaps).toEqual([]);

      // Trail starting offscreen left clips cleanly at x = 0 and stays gap-free to x = 60.
      drawEnsembleOverlay(
        mockPaintContext().context,
        [makeTrailCloud([-120, 100], [60, 100])],
        baseOptions
      );
      const clipped = scratch.putImages.at(-1)!.image;
      const clippedGaps: number[] = [];
      for (let x = 0; x <= 60; x++) {
        if (alphaAt(clipped, x, 100) === 0) clippedGaps.push(x);
      }
      expect(clippedGaps).toEqual([]);

      // Sub-threshold trail (< 0.75 px) is skipped, leaving only the 3x3 dot mask.
      drawEnsembleOverlay(
        mockPaintContext().context,
        [makeTrailCloud([119.6, 100], [120, 100])],
        baseOptions
      );
      const shortTrail = scratch.putImages.at(-1)!.image;
      expect(alphaAt(shortTrail, 117, 100)).toBe(0);
      expect(alphaAt(shortTrail, 120, 100)).toBeGreaterThan(0);

      // HiDPI (2x) trail stays gap-free across all 200 backing pixels of a 100 CSS px segment.
      drawEnsembleOverlay(mockPaintContext().context, [makeTrailCloud([100, 100], [200, 100])], {
        ...baseOptions,
        pixelRatio: 2
      });
      const hidpiTrail = scratch.putImages.at(-1)!.image;
      expect(hidpiTrail.width).toBe(800);
      const hidpiGaps: number[] = [];
      for (let x = 200; x <= 400; x++) {
        if (alphaAt(hidpiTrail, x, 200) === 0) hidpiGaps.push(x);
      }
      expect(hidpiGaps).toEqual([]);

      // Forward and reversed trails produce symmetric rounded caps and identical interior alpha.
      drawEnsembleOverlay(
        mockPaintContext().context,
        [makeTrailCloud([120, 100], [220, 100])],
        baseOptions
      );
      const forwardImg = scratch.putImages.at(-1)!.image;
      const forwardTail = alphaAt(forwardImg, 119, 100);
      const forwardMid = alphaAt(forwardImg, 170, 100);

      drawEnsembleOverlay(
        mockPaintContext().context,
        [makeTrailCloud([220, 100], [120, 100])],
        baseOptions
      );
      const backwardImg = scratch.putImages.at(-1)!.image;
      expect(forwardTail).toBeGreaterThan(0);
      expect(forwardTail).toBe(alphaAt(backwardImg, 220, 100));
      expect(forwardMid).toBe(alphaAt(backwardImg, 170, 100));

      // Moving a trail tail smoothly across sub-pixel positions tapers the edge pixel instead of snapping.
      drawEnsembleOverlay(
        mockPaintContext().context,
        [makeTrailCloud([120.2, 100], [200, 100])],
        baseOptions
      );
      const tailEarly = alphaAt(scratch.putImages.at(-1)!.image, 119, 100);
      drawEnsembleOverlay(
        mockPaintContext().context,
        [makeTrailCloud([120.8, 100], [200, 100])],
        baseOptions
      );
      const tailLate = alphaAt(scratch.putImages.at(-1)!.image, 119, 100);
      expect(tailEarly).toBeGreaterThan(tailLate);

      // Diagonal 2x HiDPI trail uses a rounded cap without a vertical wedge sticking behind the tail.
      drawEnsembleOverlay(mockPaintContext().context, [makeTrailCloud([100, 100], [120, 120])], {
        ...baseOptions,
        pixelRatio: 2
      });
      const diagHidpi = scratch.putImages.at(-1)!.image;
      expect(alphaAt(diagHidpi, 200, 200)).toBeGreaterThan(0);
      expect(alphaAt(diagHidpi, 200, 195)).toBe(0);

      // Overflowed trail deltas (Infinity length) are safely ignored without NaN corruption.
      drawEnsembleOverlay(
        mockPaintContext().context,
        [makeTrailCloud([-1e308, 100], [1e308, 100])],
        baseOptions
      );
      expect(scratch.putImages.length).toBeGreaterThan(0);
    } finally {
      scratch.restore();
    }
  });

  it('renders drawExactBatch at HiDPI scale, caps large dot counts and viewport area, preserves cross-runner alpha, and clears exactScratch dirty rects', () => {
    const sprites = new DotSpriteCache();
    const events: string[] = [];
    const scratch = spyScratchCanvas(events);
    const baseOptions = {
      width: 600,
      height: 300,
      mode: 'dots' as const,
      opacityMode: 'exact' as const,
      trails: false,
      dark: true,
      pixelRatio: 2,
      totalRunners: 18,
      sprites,
      fontFamily: 'sans-serif',
      textColor: '#ffffff',
      pillBackground: '#111827',
      pillBorder: '#374151',
      medianOutline: '#111827'
    };

    try {
      // Moderate dot count (200 dots) at DPR 2 renders at full 2x HiDPI with 1:1 drawImage and dirty-rect cleanup.
      const hidpi = mockPaintContext(events);
      drawEnsembleOverlay(
        hidpi.context,
        [
          makeCloud(0, 100, { stackedAt: [120, 100] }),
          makeCloud(1, 100, { stackedAt: [180, 120] })
        ],
        baseOptions
      );

      const hidpiUpload = scratch.putImages.at(-1)!;
      expect(hidpiUpload.image.width).toBe(1200);
      expect(hidpiUpload.image.height).toBe(600);
      expect(scratch.maskTransforms.some((entry) => entry.scaleX === 2 && entry.scaleY === 2)).toBe(
        true
      );
      expect(hidpiUpload.image.data[(200 * 1200 + 240) * 4 + 3]).toBeGreaterThan(0);

      const [, , ux0, uy0, uw, uh] = hidpiUpload.rect;
      const hidpiDraw = hidpi.drawImages.at(-1)!;
      expect(hidpiDraw.smoothing).toBe(false);
      expect(hidpiDraw.args).toEqual([ux0, uy0, uw, uh, ux0! / 2, uy0! / 2, uw! / 2, uh! / 2]);
      expect(scratch.clearRects[0]?.rect).toEqual([0, 0, 1200, 600]);
      expect(scratch.clearRects.at(-1)?.rect).toEqual([ux0, uy0, uw, uh]);
      expect(events.slice(-3)).toEqual([
        'putImageData',
        'drawImage',
        `clearRect:${ux0},${uy0},${uw},${uh}`
      ]);

      // Medium dot count (9 x 500 = 4,500 dots) at DPR 2 caps to 1.5x with bilinear smoothing enabled.
      events.length = 0;
      const mediumClouds = Array.from({ length: 9 }, (_, index) =>
        makeCloud(index, 500, { stackedAt: [100 + index * 20, 100] })
      );
      const medium = mockPaintContext(events);
      drawEnsembleOverlay(medium.context, mediumClouds, baseOptions);

      const mediumUpload = scratch.putImages.at(-1)!;
      expect(mediumUpload.image.width).toBe(900);
      expect(mediumUpload.image.height).toBe(450);
      const [, , mux0, muy0, muw, muh] = mediumUpload.rect;
      const mediumDraw = medium.drawImages.at(-1)!;
      expect(mediumDraw.smoothing).toBe(true);
      expect(mediumDraw.args[0]).toBe(mux0);
      expect(mediumDraw.args[4]).toBeCloseTo(mux0! / 1.5);
      expect(mediumDraw.args[6]).toBeCloseTo(muw! / 1.5);
      expect(events.slice(-3)).toEqual([
        'putImageData',
        'drawImage',
        `clearRect:${mux0},${muy0},${muw},${muh}`
      ]);

      // Large dot count (18 x 500 = 9,000 dots) at DPR 2 caps to 1x with bilinear upscaling and dirty-rect cleanup.
      events.length = 0;
      const largeClouds = Array.from({ length: 18 }, (_, index) =>
        makeCloud(index, 500, { stackedAt: [80 + index * 20, 120] })
      );
      const large = mockPaintContext(events);
      drawEnsembleOverlay(large.context, largeClouds, baseOptions);

      const largeUpload = scratch.putImages.at(-1)!;
      expect(largeUpload.image.width).toBe(600);
      expect(largeUpload.image.height).toBe(300);
      const [, , lux0, luy0, luw, luh] = largeUpload.rect;
      const largeDraw = large.drawImages.at(-1)!;
      expect(largeDraw.smoothing).toBe(true);
      expect(largeDraw.args).toEqual([lux0, luy0, luw, luh, lux0, luy0, luw, luh]);
      expect(events.slice(-3)).toEqual([
        'putImageData',
        'drawImage',
        `clearRect:${lux0},${luy0},${luw},${luh}`
      ]);

      // Fullscreen 4K viewport at DPR 2 caps buffer scale by pixel area to avoid huge allocations.
      events.length = 0;
      const huge = mockPaintContext(events);
      drawEnsembleOverlay(huge.context, [makeCloud(0, 100, { stackedAt: [200, 200] })], {
        ...baseOptions,
        width: 2560,
        height: 1440,
        pixelRatio: 2
      });
      const hugeUpload = scratch.putImages.at(-1)!;
      expect(hugeUpload.image.width).toBe(2560);
      expect(hugeUpload.image.height).toBe(1440);
      expect(huge.drawImages.at(-1)!.smoothing).toBe(true);

      // Ten runners each contributing a single 1/1000 dot at the same pixel accumulate without 8-bit underflow.
      const subPixelClouds = Array.from({ length: 10 }, (_, index) => {
        const cloud = makeCloud(index, 1000, { stackedAt: [450, 200] });
        cloud.points[0] = 150;
        cloud.points[1] = 100;
        return cloud;
      });
      drawEnsembleOverlay(mockPaintContext().context, subPixelClouds, {
        ...baseOptions,
        pixelRatio: 1
      });
      const subPixelUpload = scratch.putImages.at(-1)!.image;
      const combinedAlpha = subPixelUpload.data[(100 * 600 + 150) * 4 + 3]!;
      expect(combinedAlpha).toBeGreaterThanOrEqual(2);
      expect(combinedAlpha).toBeLessThanOrEqual(4);

      // Invalid pixelRatio safely falls back to 1x in both get() and getMask().
      const fallback = mockPaintContext();
      drawEnsembleOverlay(fallback.context, [makeCloud(0, 100, { stackedAt: [120, 100] })], {
        ...baseOptions,
        pixelRatio: Number.NaN
      });
      expect(scratch.putImages.at(-1)!.image.width).toBe(600);
      const safeSprite = sprites.get('circle', 7, '#ff6680', Number.NaN);
      expect(safeSprite).toBeDefined();
      expect((safeSprite!.source as HTMLCanvasElement).width).toBeGreaterThan(0);
    } finally {
      scratch.restore();
    }
  });

  it('clears densityScratch on resize, ignores non-finite points, and clears each runner dirty rect after drawImage', () => {
    const sprites = new DotSpriteCache();
    const events: string[] = [];
    const scratch = spyScratchCanvas(events);
    const options = {
      width: 480,
      height: 240,
      mode: 'density' as const,
      opacityMode: 'boosted' as const,
      trails: false,
      dark: true,
      pixelRatio: 1,
      totalRunners: 2,
      sprites,
      fontFamily: 'sans-serif',
      textColor: '#ffffff',
      pillBackground: '#111827',
      pillBorder: '#374151',
      medianOutline: '#111827'
    };

    const cloudWithNaN = makeCloud(0, 40, { stackedAt: [80, 80] });
    cloudWithNaN.points[0] = Number.NaN;
    cloudWithNaN.points[1] = Number.POSITIVE_INFINITY;
    const clouds = [cloudWithNaN, makeCloud(1, 40, { stackedAt: [320, 160] })];

    try {
      // Frame 1 at a new size (480x240 -> 120x60 grid) clears the full scratch canvas once,
      // then clears each runner's dirty rect immediately after drawImage.
      const frame1 = mockPaintContext(events);
      drawEnsembleOverlay(frame1.context, clouds, options);

      expect(scratch.putImages).toHaveLength(2);
      const [, , ax0, ay0, aw, ah] = scratch.putImages[0]!.rect;
      const [, , bx0, by0, bw, bh] = scratch.putImages[1]!.rect;

      expect(events.slice(0, 7)).toEqual([
        'clearRect:0,0,120,60',
        'putImageData',
        'drawImage',
        `clearRect:${ax0},${ay0},${aw},${ah}`,
        'putImageData',
        'drawImage',
        `clearRect:${bx0},${by0},${bw},${bh}`
      ]);

      // Transparent cells inside the runner's dirty rect also have zeroed RGB channels.
      const secondImage = scratch.putImages[1]!.image;
      const cornerPixel = (by0! * secondImage.width + bx0!) * 4;
      expect(secondImage.data[cornerPixel + 3]).toBe(0);
      expect(secondImage.data[cornerPixel]).toBe(0);
      expect(secondImage.data[cornerPixel + 1]).toBe(0);
      expect(secondImage.data[cornerPixel + 2]).toBe(0);

      // Frame 2 at the same size skips full-canvas clear and still clears each runner's dirty rect.
      events.length = 0;
      const frame2 = mockPaintContext(events);
      drawEnsembleOverlay(frame2.context, clouds, options);

      expect(events.slice(0, 6)).toEqual([
        'putImageData',
        'drawImage',
        `clearRect:${ax0},${ay0},${aw},${ah}`,
        'putImageData',
        'drawImage',
        `clearRect:${bx0},${by0},${bw},${bh}`
      ]);
    } finally {
      scratch.restore();
    }
  });

  it('draws native rarity skill callouts and short Spread runner callouts', () => {
    const sprites = new DotSpriteCache();
    const scratch = spyScratchCanvas();
    const paint = mockPaintContext();

    const leader = makeCloud(0, 100);
    leader.name = 'Nice Nature [Populated]';
    leader.medianDistance = 1650;
    leader.iqrDistance = 17.8;
    leader.activeSkills = [
      {
        skillId: 100201,
        name: 'Angling and Scheming',
        rarity: 'unique-main',
        debuff: false,
        share: 0.82
      }
    ];

    const chaser = makeCloud(1, 100);
    chaser.name = 'Grass Wonder [Populated]';
    chaser.median = { x: 120, y: 135 };
    chaser.medianDistance = 1638.25;
    chaser.iqrDistance = 18.2;

    try {
      drawEnsembleOverlay(paint.context, [leader, chaser], {
        width: 600,
        height: 300,
        mode: 'spread',
        opacityMode: 'boosted',
        trails: false,
        dark: true,
        pixelRatio: 1,
        totalRunners: 9,
        sprites,
        fontFamily: 'sans-serif',
        textColor: '#ffffff',
        pillBackground: '#111827',
        pillBorder: '#374151',
        medianOutline: '#111827'
      });

      expect(paint.calls).toContain('text:Nice Nature, Lead (±8.9m)');
      expect(paint.calls).toContain('text:Grass Wonder, -4.7 L (±9.1m)');
      expect(paint.calls).toContain('text:Angling and Scheming');
      expect(paint.calls).toContain('text:82%');
    } finally {
      scratch.restore();
    }
  });
});
