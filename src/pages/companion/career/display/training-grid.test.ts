import { describe, expect, it } from 'vitest';
import {
  clampGridRect,
  gridColumns,
  placeGridBlock,
  populateTrainingGrid,
  readTrainingGrid,
  retainHiddenBlocks,
  type TrainingGrid
} from './training-grid';
import { DEFAULT_TRAINING_ORDER } from './training-layout';

const training = { x: 0, y: 0, w: 12, h: 12 };
const skills = { x: 12, y: 0, w: 12, h: 12 };
const deck = { x: 0, y: 12, w: 8, h: 6 };

describe('Career Helper grid population', () => {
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
      header: { x: 0, y: 0, w: 24, h: 12 },
      timeline: { x: 0, y: 12, w: 24, h: 7 },
      setup: { x: 0, y: 19, w: 24, h: 4 },
      training: { x: 0, y: 23, w: 12, h: 25 },
      skills: { x: 12, y: 23, w: 12, h: 25 },
      spotlight: { x: 0, y: 48, w: 24, h: 25 },
      deck: { x: 0, y: 73, w: 8, h: 21 },
      scenario: { x: 8, y: 73, w: 8, h: 21 },
      details: { x: 16, y: 73, w: 8, h: 21 },
      footer: { x: 0, y: 94, w: 24, h: 4 }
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
      deck: { x: 0, y: 0, w: 6, h: 21 },
      details: { x: 6, y: 0, w: 6, h: 21 },
      skills: { x: 0, y: 21, w: 12, h: 21 }
    });
  });

  it('retains visible slots and aligns a missing panel with a resized sibling', () => {
    const saved = { training: { ...training, w: 15, y: 40 }, deck };

    const visible = populateTrainingGrid({
      rows: [['training', 'skills']],
      layout: 'wide',
      grid: saved
    });

    expect(visible).toEqual({ training: saved.training, skills: { x: 15, y: 40, w: 9, h: 25 } });
    expect(saved.deck).toEqual(deck);
  });

  it('places a missing row in a nearby gap without moving saved rows', () => {
    const header = { x: 0, y: 0, w: 24, h: 15 };
    const footer = { x: 0, y: 22, w: 24, h: 5 };
    const visible = populateTrainingGrid({
      rows: [['header'], ['timeline'], ['footer']],
      layout: 'wide',
      grid: { header, footer }
    });

    expect(visible).toEqual({ header, timeline: { x: 0, y: 15, w: 24, h: 7 }, footer });
  });

  it('appends a pair together when the preferred row is occupied', () => {
    const header = { x: 0, y: 0, w: 24, h: 48 };
    const visible = populateTrainingGrid({
      rows: [['header'], ['training', 'skills']],
      layout: 'wide',
      grid: { header }
    });

    expect(visible.training).toEqual({ x: 0, y: 48, w: 12, h: 25 });
    expect(visible.skills).toEqual({ x: 12, y: 48, w: 12, h: 25 });
  });

  it('keeps restored panels on the grid even with nine full-width panels near the limit', () => {
    const saved: TrainingGrid = {};
    for (const [index, id] of DEFAULT_TRAINING_ORDER.filter((id) => id !== 'training').entries()) {
      saved[id] = { x: 0, y: index * 58, w: 24, h: 48 };
    }

    const visible = populateTrainingGrid({
      rows: DEFAULT_TRAINING_ORDER.map((id) => [id]),
      layout: 'wide',
      grid: saved
    });

    expect(visible).toMatchObject(saved);
    expect(visible.training).toEqual({ x: 0, y: 48, w: 24, h: 10 });
    expect(readTrainingGrid(visible, 'wide')).toEqual(visible);
  });

  it('retains hidden positions only where they do not conflict with visible changes', () => {
    const saved = { training, skills, deck };
    const visible = { training: { ...training, x: 12 } };

    const merged = retainHiddenBlocks(visible, saved);

    expect(merged).toEqual({ ...visible, deck });
    expect(retainHiddenBlocks(visible, undefined)).toEqual(visible);
    expect(retainHiddenBlocks({}, saved)).toEqual(saved);
    expect(populateTrainingGrid({ rows: [], layout: 'wide', grid: saved })).toEqual({});
  });
});

describe('Career Helper grid bounds', () => {
  it('uses the available columns and the minimum size of each panel', () => {
    const small = { x: 26, y: -3, w: 1, h: 1 };

    expect(gridColumns('wide')).toBe(24);
    expect(gridColumns('tall')).toBe(12);
    expect(clampGridRect('training', small, 'wide')).toEqual({ x: 12, y: 0, w: 12, h: 6 });
    expect(clampGridRect('training', small, 'tall')).toEqual({ x: 2, y: 0, w: 10, h: 6 });
    expect(clampGridRect('header', small, 'wide').w).toBe(15);
    expect(clampGridRect('header', small, 'tall').w).toBe(12);
    expect(clampGridRect('skills', small, 'wide').w).toBe(8);
    expect(clampGridRect('skills', small, 'tall').w).toBe(6);
    expect(clampGridRect('timeline', small, 'wide')).toEqual({ x: 17, y: 0, w: 7, h: 3 });
    expect(clampGridRect('scenario', small, 'tall')).toEqual({ x: 6, y: 0, w: 6, h: 6 });
  });

  it('snaps fractional coordinates and limits oversized panels', () => {
    const rect = { x: 3.2, y: 4.7, w: 12.5, h: 60 };

    expect(clampGridRect('skills', rect, 'wide')).toEqual({ x: 3, y: 5, w: 13, h: 48 });
    expect(clampGridRect('skills', rect, 'tall')).toEqual({ x: 0, y: 5, w: 12, h: 48 });
  });
});

describe('Career Helper grid placement', () => {
  it('keeps intentional gaps and leaves the input grid unchanged', () => {
    const grid = { training, skills };
    const rect = { ...training, x: 4, y: 30 };

    const next = placeGridBlock({ grid, block: 'training', rect, layout: 'wide' });

    expect(next).toEqual({ training: rect, skills });
    expect(grid.training).toEqual({ x: 0, y: 0, w: 12, h: 12 });
    expect(readTrainingGrid(next, 'wide')).toEqual(next);
  });

  it('swaps a single collider without changing its size', () => {
    const grid = { training, skills, deck };
    const rect = { ...training, y: 12 };

    const next = placeGridBlock({ grid, block: 'training', rect, layout: 'wide' });

    expect(next).toEqual({ training: rect, skills, deck: { ...deck, y: 0 } });
    expect(grid.deck.y).toBe(12);
  });

  it('uses the free edge of the source when a drag only vacates part of it', () => {
    const grid = { training: { ...training, x: 12 }, deck: { ...deck, y: 0 } };
    const rect = { ...training, x: 4 };

    const next = placeGridBlock({ grid, block: 'training', rect, layout: 'wide' });

    expect(next.deck).toEqual({ ...deck, x: 16, y: 0 });
    expect(readTrainingGrid(next, 'wide')).toEqual(next);
  });

  it('pushes larger colliders down when a swap cannot fit', () => {
    const grid = { training, deck };
    const rect = { ...deck, y: 0 };

    const next = placeGridBlock({ grid, block: 'deck', rect, layout: 'wide' });

    expect(next).toEqual({ training: { ...training, y: 6 }, deck: rect });
  });

  it('cascades a resize down through stacked panels without disturbing the next column', () => {
    const footer = { x: 0, y: 18, w: 24, h: 3 };
    const grid = { footer, deck, skills, training };
    const rect = { ...training, h: 15 };

    const next = placeGridBlock({ grid, block: 'training', rect, layout: 'wide' });

    expect(next).toEqual({
      training: rect,
      skills,
      deck: { ...deck, y: 15 },
      footer: { ...footer, y: 21 }
    });
    expect(readTrainingGrid(next, 'wide')).toEqual(next);
  });

  it('resolves multiple hits consistently regardless of key order', () => {
    const insert = (grid: TrainingGrid) =>
      placeGridBlock({
        grid,
        block: 'header',
        rect: { x: 1, y: 1, w: 27, h: 8 },
        layout: 'wide'
      });

    const next = insert({ training, skills, deck });

    expect(next).toEqual(insert({ deck, skills, training }));
    expect(next.header).toEqual({ x: 0, y: 1, w: 24, h: 8 });
    expect(next.training?.y).toBe(9);
    expect(next.skills?.y).toBe(9);
    expect(next.deck?.y).toBe(21);
    expect(readTrainingGrid(next, 'wide')).toEqual(next);
  });

  it('keeps the previous grid if a cascade would exceed the last row', () => {
    const grid = { deck: { ...deck, y: 506 } };
    const rect = { ...training, y: 500 };

    const next = placeGridBlock({ grid, block: 'training', rect, layout: 'tall' });

    expect(next).toEqual(grid);
  });
});

describe('Career Helper saved grids', () => {
  it('accepts a partial layout with touching edges and enforces the active column count', () => {
    const grid = { training, skills, deck };

    expect(readTrainingGrid(grid, 'wide')).toEqual(grid);
    expect(readTrainingGrid(grid, 'tall')).toBeUndefined();
    expect(readTrainingGrid({ training }, 'tall')).toEqual({ training });
  });

  it('rejects overlaps, unknown blocks and malformed grid objects', () => {
    const overlap = { training, skills: { ...skills, x: 11 } };

    expect(readTrainingGrid(overlap, 'wide')).toBeUndefined();
    expect(readTrainingGrid({ training, other: deck }, 'wide')).toBeUndefined();
    expect(readTrainingGrid({ training, constructor: skills }, 'wide')).toBeUndefined();
    expect(readTrainingGrid({}, 'wide')).toBeUndefined();
    expect(readTrainingGrid([], 'wide')).toBeUndefined();
    expect(readTrainingGrid(null, 'wide')).toBeUndefined();
  });

  it.each([
    { x: -1 },
    { x: 13 },
    { y: 9999 },
    { y: 1.5 },
    { w: '12' },
    { w: 10 },
    { h: 5 },
    { h: 49 },
    { h: Number.NaN },
    { x: Infinity },
    { extra: 1 }
  ])('rejects invalid rectangle fields %o', (fields) => {
    const grid = { training: { ...training, ...fields } };

    expect(readTrainingGrid(grid, 'wide')).toBeUndefined();
  });
});
