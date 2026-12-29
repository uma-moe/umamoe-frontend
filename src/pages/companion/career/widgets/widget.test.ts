import { describe, expect, it } from 'vitest';
import { setBlockVisible, readTrainingDisplay, updateWidgets } from '../display/training-display';
import { MAX_WIDGET_CSS, MAX_WIDGET_SOURCE, readWidgets } from './widget';
import { energyWidget } from './widget-example';

const widget = energyWidget('widget1');
const slot = { x: 24, y: 120, w: 48, h: 24 };

describe('local HUD widgets', () => {
  it('preserves a hidden widget, its code and positions across both layouts', () => {
    const saved = readTrainingDisplay({
      gridVersion: 2,
      widgets: [widget],
      grids: { tall: { widget1: slot }, wide: { widget1: { ...slot, x: 120 } } }
    });

    const hidden = setBlockVisible(saved, widget.id, false);
    const restored = readTrainingDisplay(JSON.parse(JSON.stringify(hidden)));

    expect(saved.widgets[0]?.visible).toBe(true);
    expect(restored.widgets).toEqual([{ ...widget, visible: false }]);
    expect(restored.grids.tall?.widget1).toEqual(slot);
    expect(restored.grids.wide?.widget1?.x).toBe(120);
  });

  it('clears both placements when deleting a widget or reloading a missing definition', () => {
    const grids = { tall: { widget1: slot }, wide: { widget1: slot, header: { ...slot, y: 0 } } };
    const saved = readTrainingDisplay({ gridVersion: 2, widgets: [widget], grids });

    const deleted = updateWidgets(saved, []);
    const invalid = readTrainingDisplay({ ...saved, widgets: [{ ...widget, source: null }] });

    expect(deleted.grids.tall).toBeUndefined();
    expect(deleted.grids.wide).toEqual({ header: grids.wide.header });
    expect(invalid).toEqual(deleted);
  });

  it('only accepts valid, bounded local definitions and ignores duplicate IDs', () => {
    const widgets = readWidgets([
      { ...widget, id: '__proto__' },
      { ...widget, css: 'a'.repeat(MAX_WIDGET_CSS + 1) },
      { ...widget, source: 'x'.repeat(MAX_WIDGET_SOURCE + 1) },
      { ...widget, visible: 'true' },
      { ...widget, key: 'private' },
      { ...widget, name: 'Duplicate' }
    ]);

    expect(widgets).toEqual([widget]);
  });
});
