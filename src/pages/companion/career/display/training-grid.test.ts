import { describe, expect, it } from 'vitest';
import {
  GRID_COLUMN_STEPS,
  GRID_ROW_HEIGHT,
  GRID_ROW_STEPS,
  clampGridRect,
  gridColumns,
  placeGridBlock,
  populateTrainingGrid,
  readLegacyTrainingGrid,
  readTrainingGrid,
  retainHiddenBlocks,
  type TrainingGrid
} from './training-grid';
import { DEFAULT_TRAINING_ORDER } from './training-layout';

const training = { x: 0, y: 0, w: 96, h: 48 };
const skills = { x: 96, y: 0, w: 96, h: 48 };
const deck = { x: 0, y: 48, w: 64, h: 24 };

describe('Career Helper grid population', () => {
  it('uses eight horizontal and four vertical steps per original grid cell', () => {
    expect(GRID_COLUMN_STEPS).toBe(8);
    expect(GRID_ROW_STEPS).toBe(4);
    expect(GRID_ROW_HEIGHT).toBe(4);
    expect(gridColumns('wide')).toBe(192);
    expect(gridColumns('tall')).toBe(96);
  });

  it('initializes full rows, halves and thirds using the tallest panel to start the next row', () => {
    const grid = populateTrainingGrid({
      rows: [
        ['header'],
        ['timeline'],
        ['setup'],
        ['training', 'skills'],
        ['spotlight'],
        ['deck', 'scenario', 'details'],
        ['footer']
      ],
      layout: 'wide',
      grid: undefined
    });

    expect(grid).toEqual({
      header: { x: 0, y: 0, w: 192, h: 48 },
      timeline: { x: 0, y: 48, w: 192, h: 28 },
      setup: { x: 0, y: 76, w: 192, h: 16 },
      training: { x: 0, y: 92, w: 96, h: 100 },
      skills: { x: 96, y: 92, w: 96, h: 100 },
      spotlight: { x: 0, y: 192, w: 192, h: 100 },
      deck: { x: 0, y: 292, w: 64, h: 84 },
      scenario: { x: 64, y: 292, w: 64, h: 84 },
      details: { x: 128, y: 292, w: 64, h: 84 },
      footer: { x: 0, y: 376, w: 192, h: 16 }
    });
    expect(readTrainingGrid(grid, 'wide')).toEqual(grid);
  });

  it('splits a compact row when equal widths would make panels too narrow', () => {
    const grid = populateTrainingGrid({
      rows: [['deck', 'details', 'skills']],
      layout: 'tall',
      grid: undefined
    });

    expect(grid).toEqual({
      deck: { x: 0, y: 0, w: 48, h: 84 },
      details: { x: 48, y: 0, w: 48, h: 84 },
      skills: { x: 0, y: 84, w: 96, h: 84 }
    });
  });

  it('keeps new panels in full-sized integer slots even when a row contains every block', () => {
    for (const layout of ['wide', 'tall'] as const) {
      const grid = populateTrainingGrid({
        rows: [[...DEFAULT_TRAINING_ORDER]],
        layout,
        grid: undefined
      });

      expect(Object.keys(grid)).toHaveLength(DEFAULT_TRAINING_ORDER.length);
      expect(grid.header?.w).toBe(gridColumns(layout));
      expect(Object.values(grid).every((rect) => rect.w >= 48)).toBe(true);
      expect(readTrainingGrid(grid, layout)).toEqual(grid);
    }
  });

  it('retains visible slots and aligns a missing panel with a resized sibling', () => {
    const saved = { training: { ...training, w: 120, y: 160 }, deck };

    const visible = populateTrainingGrid({
      rows: [['training', 'skills']],
      layout: 'wide',
      grid: saved
    });

    expect(visible).toEqual({
      training: saved.training,
      skills: { x: 120, y: 160, w: 72, h: 100 }
    });
    expect(saved.deck).toEqual(deck);
  });

  it('places a missing row in a nearby gap without moving saved rows', () => {
    const header = { x: 0, y: 0, w: 192, h: 60 };
    const footer = { x: 0, y: 88, w: 192, h: 20 };
    const visible = populateTrainingGrid({
      rows: [['header'], ['timeline'], ['footer']],
      layout: 'wide',
      grid: { header, footer }
    });

    expect(visible).toEqual({ header, timeline: { x: 0, y: 60, w: 192, h: 28 }, footer });
  });

  it('appends a pair together when the preferred row is occupied', () => {
    const header = { x: 0, y: 0, w: 192, h: 192 };
    const visible = populateTrainingGrid({
      rows: [['header'], ['training', 'skills']],
      layout: 'wide',
      grid: { header }
    });

    expect(visible.training).toEqual({ x: 0, y: 192, w: 96, h: 100 });
    expect(visible.skills).toEqual({ x: 96, y: 192, w: 96, h: 100 });
  });

  it('keeps restored panels on the grid even with nine full-width panels near the limit', () => {
    const saved: TrainingGrid = {};
    for (const [index, id] of DEFAULT_TRAINING_ORDER.filter((id) => id !== 'training').entries()) {
      saved[id] = { x: 0, y: index * 232, w: 192, h: 192 };
    }

    const visible = populateTrainingGrid({
      rows: DEFAULT_TRAINING_ORDER.map((id) => [id]),
      layout: 'wide',
      grid: saved
    });

    expect(visible).toMatchObject(saved);
    expect(visible.training).toEqual({ x: 0, y: 192, w: 192, h: 40 });
    expect(readTrainingGrid(visible, 'wide')).toEqual(visible);
  });

  it('retains hidden positions only where they do not conflict with visible changes', () => {
    const saved = { training, skills, deck };
    const visible = { training: { ...training, x: 96 } };

    const merged = retainHiddenBlocks(visible, saved);

    expect(merged).toEqual({ ...visible, deck });
    expect(retainHiddenBlocks(visible, undefined)).toEqual(visible);
    expect(retainHiddenBlocks({}, saved)).toEqual(saved);
    expect(populateTrainingGrid({ rows: [], layout: 'wide', grid: saved })).toEqual({});
  });
});

describe('Career Helper grid bounds', () => {
  it.each(DEFAULT_TRAINING_ORDER)('allows %s to shrink to the minimum tile size', (block) => {
    const small = { x: 208, y: -12, w: 8, h: 4 };

    expect(clampGridRect(block, small, 'wide')).toEqual({ x: 176, y: 0, w: 16, h: 8 });
    expect(clampGridRect(block, small, 'tall')).toEqual({ x: 80, y: 0, w: 16, h: 8 });
  });

  it('snaps fractional coordinates and limits oversized panels', () => {
    const rect = { x: 24.2, y: 19.7, w: 103.5, h: 240 };

    expect(clampGridRect('skills', rect, 'wide')).toEqual({ x: 24, y: 20, w: 104, h: 192 });
    expect(clampGridRect('skills', rect, 'tall')).toEqual({ x: 0, y: 20, w: 96, h: 192 });
  });
});

describe('Career Helper grid placement', () => {
  it('drops a small panel at the top and pushes larger overlapping panels down', () => {
    const header = { x: 0, y: 0, w: 192, h: 48 };
    const timeline = { x: 0, y: 48, w: 192, h: 28 };
    const grid = { header, timeline, footer: { x: 0, y: 180, w: 16, h: 8 } };
    const rect = { ...grid.footer, y: 0 };

    const next = placeGridBlock({ grid, block: 'footer', rect, layout: 'wide' });

    expect(next).toEqual({
      header: { ...header, y: 8 },
      timeline: { ...timeline, y: 56 },
      footer: rect
    });
    expect(readTrainingGrid(next, 'wide')).toEqual(next);
  });

  it('swaps upward into an occupied slot without moving the dragged panel down', () => {
    const top = { x: 16, y: 0, w: 16, h: 8 };
    const bottom = { ...top, y: 2040 };
    const grid = { training: top, header: bottom };

    const next = placeGridBlock({ grid, block: 'header', rect: top, layout: 'tall' });

    expect(next).toEqual({ training: bottom, header: top });
  });

  it('keeps intentional gaps and leaves the input grid unchanged', () => {
    const grid = { training, skills };
    const rect = { ...training, x: 32, y: 120 };

    const next = placeGridBlock({ grid, block: 'training', rect, layout: 'wide' });

    expect(next).toEqual({ training: rect, skills });
    expect(grid.training).toEqual({ x: 0, y: 0, w: 96, h: 48 });
    expect(readTrainingGrid(next, 'wide')).toEqual(next);
  });

  it('swaps a single collider without changing its size', () => {
    const grid = { training, skills, deck };
    const rect = { ...training, y: 48 };

    const next = placeGridBlock({ grid, block: 'training', rect, layout: 'wide' });

    expect(next).toEqual({ training: rect, skills, deck: { ...deck, y: 0 } });
    expect(grid.deck.y).toBe(48);
  });

  it('uses the free edge of the source when a drag only vacates part of it', () => {
    const grid = { training: { ...training, x: 96 }, deck: { ...deck, y: 0 } };
    const rect = { ...training, x: 32 };

    const next = placeGridBlock({ grid, block: 'training', rect, layout: 'wide' });

    expect(next.deck).toEqual({ ...deck, x: 128, y: 0 });
    expect(readTrainingGrid(next, 'wide')).toEqual(next);
  });

  it('pushes larger colliders down when a swap cannot fit', () => {
    const grid = { training, deck };
    const rect = { ...deck, y: 0 };

    const next = placeGridBlock({ grid, block: 'deck', rect, layout: 'wide' });

    expect(next).toEqual({ training: { ...training, y: 24 }, deck: rect });
  });

  it('cascades a resize down through stacked panels without disturbing the next column', () => {
    const footer = { x: 0, y: 72, w: 192, h: 12 };
    const grid = { footer, deck, skills, training };
    const rect = { ...training, h: 60 };

    const next = placeGridBlock({ grid, block: 'training', rect, layout: 'wide' });

    expect(next).toEqual({
      training: rect,
      skills,
      deck: { ...deck, y: 60 },
      footer: { ...footer, y: 84 }
    });
    expect(readTrainingGrid(next, 'wide')).toEqual(next);
  });

  it('resolves multiple hits consistently regardless of key order', () => {
    const insert = (grid: TrainingGrid) =>
      placeGridBlock({
        grid,
        block: 'header',
        rect: { x: 8, y: 4, w: 216, h: 32 },
        layout: 'wide'
      });

    const next = insert({ training, skills, deck });

    expect(next).toEqual(insert({ deck, skills, training }));
    expect(next.header).toEqual({ x: 0, y: 4, w: 192, h: 32 });
    expect(next.training?.y).toBe(36);
    expect(next.skills?.y).toBe(36);
    expect(next.deck?.y).toBe(84);
    expect(readTrainingGrid(next, 'wide')).toEqual(next);
  });

  it('keeps the previous grid if a cascade would exceed the last row', () => {
    const grid = { deck: { ...deck, y: 2024 } };
    const rect = { ...training, y: 2000 };

    const next = placeGridBlock({ grid, block: 'training', rect, layout: 'tall' });

    expect(next).toEqual(grid);
  });
});

describe('Career Helper saved grids', () => {
  it('preserves fine positions and sizes that fall between original cells', () => {
    const grid = { training: { x: 1, y: 3, w: 37, h: 13 }, header: { x: 38, y: 1, w: 19, h: 17 } };

    expect(readTrainingGrid(grid, 'tall')).toEqual(grid);
    expect(readTrainingGrid(grid, 'wide')).toEqual(grid);
  });

  it('restores small panels at their saved sizes for both layouts', () => {
    const saved: TrainingGrid = {};
    for (const [index, id] of DEFAULT_TRAINING_ORDER.entries()) {
      saved[id] = { x: 80, y: index * 8, w: 16, h: 8 };
    }

    for (const layout of ['tall', 'wide'] as const) {
      const grid = readTrainingGrid(JSON.parse(JSON.stringify(saved)), layout);
      const restored = populateTrainingGrid({ rows: [[...DEFAULT_TRAINING_ORDER]], layout, grid });

      expect(grid).toEqual(saved);
      expect(restored).toEqual(saved);
    }
  });

  it('accepts a partial layout with touching edges and enforces the active column count', () => {
    const grid = { training, skills, deck };

    expect(readTrainingGrid(grid, 'wide')).toEqual(grid);
    expect(readTrainingGrid(grid, 'tall')).toBeUndefined();
    expect(readTrainingGrid({ training }, 'tall')).toEqual({ training });
  });

  it('rejects overlaps, unknown blocks and malformed grid objects', () => {
    const overlap = { training, skills: { ...skills, x: 88 } };

    expect(readTrainingGrid(overlap, 'wide')).toBeUndefined();
    expect(readTrainingGrid({ training, other: deck }, 'wide')).toBeUndefined();
    expect(readTrainingGrid({ training, constructor: skills }, 'wide')).toBeUndefined();
    expect(readTrainingGrid({}, 'wide')).toBeUndefined();
    expect(readTrainingGrid([], 'wide')).toBeUndefined();
    expect(readTrainingGrid(null, 'wide')).toBeUndefined();
  });

  it.each([
    { x: -8 },
    { x: 104 },
    { y: 39996 },
    { y: 1.5 },
    { w: '12' },
    { w: 15 },
    { h: 7 },
    { h: 196 },
    { h: Number.NaN },
    { x: Infinity },
    { extra: 1 }
  ])('rejects invalid rectangle fields %o', (fields) => {
    const grid = { training: { ...training, ...fields } };

    expect(readTrainingGrid(grid, 'wide')).toBeUndefined();
  });
});

describe('Career Helper legacy grid migration', () => {
  it('preserves positions, sizes and gaps in a wide layout', () => {
    const legacy = {
      training: { x: 0, y: 31, w: 13, h: 25 },
      skills: { x: 13, y: 31, w: 11, h: 21 },
      timeline: { x: 2, y: 4, w: 20, h: 7 }
    };

    const grid = readLegacyTrainingGrid(legacy, 'wide');

    expect(grid).toEqual({
      training: { x: 0, y: 124, w: 104, h: 100 },
      skills: { x: 104, y: 124, w: 88, h: 84 },
      timeline: { x: 16, y: 16, w: 160, h: 28 }
    });
    expect(readTrainingGrid(grid, 'wide')).toEqual(grid);
    expect(readLegacyTrainingGrid(legacy, 'tall')).toBeUndefined();
  });

  it('keeps minimum-size panels at the bottom right corner of a tall layout', () => {
    const legacy = { header: { x: 10, y: 510, w: 2, h: 2 } };

    expect(readLegacyTrainingGrid(legacy, 'tall')).toEqual({
      header: { x: 80, y: 2040, w: 16, h: 8 }
    });
  });

  it('rejects invalid legacy slots before scaling them into fine coordinates', () => {
    const rect = { x: 0, y: 0, w: 12, h: 12 };
    const grid = { training: rect };

    expect(readLegacyTrainingGrid({ ...grid, deck: rect }, 'wide')).toBeUndefined();
    expect(readLegacyTrainingGrid({ ...grid, missing: rect }, 'wide')).toBeUndefined();
    expect(readLegacyTrainingGrid({ training: { ...rect, x: 0.125 } }, 'wide')).toBeUndefined();
    expect(readLegacyTrainingGrid({ training: { ...rect, h: 6.25 } }, 'wide')).toBeUndefined();
    expect(readLegacyTrainingGrid({ training: { ...rect, y: 501 } }, 'wide')).toBeUndefined();
    expect(readLegacyTrainingGrid({ training: { ...rect, w: 25 } }, 'wide')).toBeUndefined();
    expect(readLegacyTrainingGrid({ training: { ...rect, h: 1 } }, 'wide')).toBeUndefined();
    expect(readLegacyTrainingGrid({ training: { ...rect, x: '1' } }, 'wide')).toBeUndefined();
  });
});
