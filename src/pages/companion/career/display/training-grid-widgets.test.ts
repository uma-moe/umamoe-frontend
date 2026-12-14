import { describe, expect, it } from 'vitest';
import { WIDGET_IDS } from '../widgets/widget';
import {
  bringPanelToFront,
  groupStats,
  overlappingBlocks,
  placeGridBlock,
  populateTrainingGrid,
  readLegacyTrainingGrid,
  readTrainingGrid,
  removeGridWidget,
  retainHiddenBlocks,
  splitStats,
  type TrainingGrid
} from './training-grid';
import { placementGuides } from './training-guides';
import { TRAINING_BLOCKS } from './training-layout';

const header = { x: 0, y: 0, w: 96, h: 56 };
const slot = { x: 0, y: 56, w: 48, h: 24 };

describe('Career Helper custom widget placement', () => {
  it.each(['wide', 'tall'] as const)(
    'packs new widgets after automatic rows in a %s window',
    (layout) => {
      const grid = populateTrainingGrid({
        rows: [['header']],
        layout,
        grid: undefined,
        widgets: [...WIDGET_IDS]
      });

      expect(grid.widget1?.y).toBe(grid.header?.h);
      expect(grid.widget2?.x).toBe(grid.widget1?.w);
      expect(Object.keys(grid)).toHaveLength(1 + WIDGET_IDS.length);
      expect(overlappingBlocks(grid)).toEqual([]);
      expect(readTrainingGrid(grid, layout)).toEqual(grid);
    }
  );

  it('uses the first free gap and reserves the previous position of a hidden widget', () => {
    const footer = { x: 0, y: 80, w: 96, h: 16 };
    const saved = { header, widget1: slot, footer };
    const visible = populateTrainingGrid({
      rows: [['header'], ['footer']],
      layout: 'tall',
      grid: saved,
      widgets: ['widget2']
    });

    expect(visible).toEqual({ header, footer, widget2: { ...slot, x: 48 } });
    expect(retainHiddenBlocks(visible, saved)).toMatchObject(saved);
  });

  it('includes widgets in movement guides and layers without displacing other panels', () => {
    const grid = { header, widget1: slot };
    const target = { ...slot, y: 0 };
    const guides = placementGuides({ grid, block: 'header', target: slot });
    const moved = placeGridBlock({ grid, block: 'widget1', rect: target, layout: 'tall' });

    expect(guides.overlaps).toEqual(['widget1']);
    expect(moved).toMatchObject({ header, widget1: target });
    expect(overlappingBlocks(moved)).toEqual(['header', 'widget1']);
    expect(readTrainingGrid(moved, 'tall')).toEqual(moved);
  });

  it('preserves widget sizes and layers across stat splitting and regrouping', () => {
    const saved = { header: { ...header, layer: 1 }, widget1: { ...slot, layer: 2 } };

    const split = splitStats(saved, 'tall');
    const grouped = groupStats(split);

    expect(split.widget1).toEqual(saved.widget1);
    expect(grouped).toEqual(saved);
  });

  it('normalizes layers when a widget is deleted from a full grid', () => {
    const grid: TrainingGrid = {};
    for (const block of TRAINING_BLOCKS) grid[block] = slot;

    const promoted = bringPanelToFront(grid, 'header');
    const reduced = removeGridWidget(promoted, 'widget1');

    expect(promoted.header?.layer).toBe(TRAINING_BLOCKS.length);
    expect(reduced?.widget1).toBeUndefined();
    expect(reduced?.header?.layer).toBe(TRAINING_BLOCKS.length - 1);
    expect(readTrainingGrid(reduced, 'tall')).toEqual(reduced);
  });

  it('removes the last slot and leaves absent or unrelated grids untouched', () => {
    const grid = { header };

    expect(removeGridWidget({ widget1: slot }, 'widget1')).toBeUndefined();
    expect(removeGridWidget(undefined, 'widget1')).toBeUndefined();
    expect(removeGridWidget(grid, 'widget1')).toBe(grid);
  });

  it('only accepts known widget slots in the current grid format', () => {
    expect(readTrainingGrid({ widget999: slot }, 'tall')).toBeUndefined();
    expect(readLegacyTrainingGrid({ widget1: { x: 0, y: 0, w: 6, h: 6 } }, 'tall')).toBeUndefined();
  });
});
