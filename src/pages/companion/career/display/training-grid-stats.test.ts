import { describe, expect, it } from 'vitest';
import { HUD_PARTS } from './hud-parts';
import {
  MAX_GRID_ROWS,
  addGridBlock,
  bringPanelToFront,
  dockPart,
  gridColumns,
  groupStats,
  hasSplitStats,
  overlappingBlocks,
  placeGridBlock,
  populateTrainingGrid,
  readTrainingGrid,
  retainHiddenBlocks,
  sendPanelToBack,
  splitStats,
  type TrainingGrid
} from './training-grid';

const customGrid = {
  header: { x: 17, y: 12, w: 123, h: 50, layer: 1 },
  timeline: { x: 0, y: 62, w: 192, h: 28, layer: 2 },
  deck: { x: 120, y: 90, w: 72, h: 50, layer: 3 }
};

describe('Career Helper stat panels', () => {
  it('splits the bottom of an uneven header without leaving gaps or moving neighbors', () => {
    const split = splitStats(customGrid, 'wide');

    expect(hasSplitStats(split)).toBe(true);
    expect(split).toMatchObject({
      header: { ...customGrid.header, h: 34, reservedStatRows: 16 },
      speed: { x: 17, y: 46, w: 25, h: 16 },
      stamina: { x: 42, y: 46, w: 24, h: 16 },
      power: { x: 66, y: 46, w: 25, h: 16 },
      guts: { x: 91, y: 46, w: 24, h: 16 },
      wit: { x: 115, y: 46, w: 25, h: 16 },
      timeline: customGrid.timeline,
      deck: customGrid.deck
    });
    expect(splitStats(split, 'wide')).toEqual(split);
    expect(groupStats(split)).toEqual(customGrid);
  });

  it('finds a separate row for a minimum-size header whose next row is occupied', () => {
    const grid = {
      header: { x: 0, y: 0, w: 16, h: 8, layer: 1 },
      timeline: { x: 0, y: 8, w: 96, h: 24, layer: 2 }
    };

    const split = splitStats(grid, 'tall');

    expect(split.header).toEqual(grid.header);
    expect(split.timeline).toEqual(grid.timeline);
    expect(split.speed).toMatchObject({ x: 0, y: 32, w: 19, h: 16 });
    expect(split.wit).toMatchObject({ x: 77, y: 32, w: 19, h: 16 });
    expect(overlappingBlocks(split)).toEqual([]);
    expect(groupStats(split)).toEqual(grid);
  });

  it('preserves hidden stat and panel slots when another stat moves', () => {
    const power = { x: 35, y: 150, w: 44, h: 24 };
    const saved = placeGridBlock({
      grid: splitStats(customGrid, 'wide'),
      block: 'power',
      rect: power,
      layout: 'wide'
    });
    const visible = populateTrainingGrid({
      grid: saved,
      rows: [['header'], ['timeline']],
      parts: ['speed', 'stamina', 'guts', 'wit'],
      layout: 'wide'
    });
    expect(visible.power).toBeUndefined();
    expect(visible.deck).toBeUndefined();

    const speed = { x: 88, y: 150, w: 30, h: 36 };
    const moved = placeGridBlock({
      grid: retainHiddenBlocks(visible, saved),
      block: 'speed',
      rect: speed,
      layout: 'wide'
    });

    expect(moved).toMatchObject({ speed, power, deck: customGrid.deck });
    expect(readTrainingGrid(moved, 'wide')).toEqual(moved);
    expect(groupStats(moved)).toEqual(customGrid);
  });

  it('restores reserved space at the new header position within the grid limit', () => {
    const moved = placeGridBlock({
      grid: splitStats(customGrid, 'wide'),
      block: 'header',
      rect: { x: 20, y: MAX_GRID_ROWS - 40, w: 110, h: 34 },
      layout: 'wide'
    });

    const grouped = groupStats(moved);

    expect(grouped.header).toMatchObject({ x: 20, y: MAX_GRID_ROWS - 40, w: 110, h: 40 });
    expect(grouped.header?.reservedStatRows).toBeUndefined();
    expect(readTrainingGrid(grouped, 'wide')).toEqual(grouped);
  });

  it('keeps single stats that stand alone and drops orphaned reserved header rows', () => {
    const split = splitStats(customGrid, 'wide');
    const partial = { ...split };
    delete partial.wit;

    expect(hasSplitStats(undefined)).toBe(false);
    expect(hasSplitStats(partial)).toBe(false);
    expect(readTrainingGrid(partial, 'wide')).toEqual(partial);
    expect(readTrainingGrid({ header: split.header }, 'wide')).toBeUndefined();
  });

  it('returns the reserved header rows with the last stat', () => {
    const split = splitStats(customGrid, 'wide');
    const one = ['stamina', 'power', 'guts', 'wit'] as const;

    const last = one.reduce((grid, part) => dockPart(grid, part) ?? {}, split);

    expect(last.speed).toEqual(split.speed && { ...split.speed, layer: expect.any(Number) });
    expect(dockPart(last, 'speed')?.header).toMatchObject({ ...customGrid.header, layer: 1 });
  });

  it('separates the remaining stats around one that already stands alone', () => {
    const alone = addGridBlock(customGrid, 'power', 'wide');

    const split = splitStats(alone, 'wide');

    expect(hasSplitStats(split)).toBe(true);
    expect(split.power).toMatchObject({ x: alone.power?.x, y: alone.power?.y });
    expect(split.header).toMatchObject(customGrid.header);
  });
});

describe('Career Helper parts', () => {
  it('places every part in an opening without covering anything', () => {
    for (const layout of ['wide', 'tall'] as const) {
      const header = { x: 0, y: 0, w: gridColumns(layout), h: 56 };
      const grid = HUD_PARTS.reduce<TrainingGrid>(
        (placed, part) => addGridBlock(placed, part, layout),
        { header }
      );

      expect(Object.keys(grid)).toHaveLength(1 + HUD_PARTS.length);
      expect(overlappingBlocks(grid)).toEqual([]);
      expect(readTrainingGrid(grid, layout)).toEqual(grid);
    }
  });

  it('moves a block behind the others and back', () => {
    const grid = {
      deck: { x: 0, y: 0, w: 60, h: 40, layer: 1 },
      energy: { x: 0, y: 0, w: 40, h: 12, layer: 2 }
    };

    const behind = sendPanelToBack(grid, 'energy');

    expect(overlappingBlocks(behind)).toEqual(['energy', 'deck']);
    expect(overlappingBlocks(bringPanelToFront(behind, 'energy'))).toEqual(['deck', 'energy']);
  });
});
