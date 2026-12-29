import { describe, expect, it } from 'vitest';
import { energyWidget } from '../widgets/widget-example';
import { WIDGET_IDS } from '../widgets/widget';
import { decodeLayout, encodeLayout, importLayout } from './layout-code';
import { failTone, readLook } from './hud-look';
import { applyStarter, HUD_STARTERS } from './hud-starters';
import {
  duplicateLayout,
  layoutNames,
  MAX_PRESETS,
  readTrainingDisplay,
  switchLayout
} from './training-display';

describe('layout codes', () => {
  it('restores the settings, look and visible widgets', async () => {
    const shared = readTrainingDisplay({
      active: 'Race day',
      look: { palette: 'plain', colors: { speed: '#FF00AA' } },
      widgets: [energyWidget('widget1')],
      grids: { tall: { widget1: { x: 0, y: 0, w: 48, h: 24 } } },
      gridVersion: 2
    });

    const { name, display } = await decodeLayout(await encodeLayout(shared));

    expect(name).toBe('Race day');
    expect(display.look).toEqual(shared.look);
    expect(display.grids).toEqual(shared.grids);
    expect(display.widgets).toEqual(shared.widgets);
  });

  it('moves an imported widget and its position to a free slot', async () => {
    const shared = readTrainingDisplay({
      active: 'My layout',
      widgets: [energyWidget('widget1')],
      grids: { tall: { widget1: { x: 0, y: 0, w: 48, h: 24 } } },
      gridVersion: 2
    });
    const own = { ...energyWidget('widget1'), name: 'Mine', css: 'body { color: red }' };
    const current = readTrainingDisplay({ widgets: [own] });

    const { display } = importLayout(current, await decodeLayout(await encodeLayout(shared)));

    expect(display.active).toBe('My layout 2');
    expect(display.grids.tall).toEqual({ widget2: { x: 0, y: 0, w: 48, h: 24 } });
    expect(display.widgets.map(({ id, visible }) => [id, visible])).toEqual([
      ['widget1', false],
      ['widget2', true]
    ]);
    expect(switchLayout(display, 'My layout').widgets[0]?.visible).toBe(true);
  });

  it('names the widgets that do not fit', () => {
    const full = WIDGET_IDS.map((id, index) => ({
      ...energyWidget(id),
      css: `body { padding: ${index}px }`
    }));
    const shared = {
      name: 'Gauge',
      display: readTrainingDisplay({ widgets: [energyWidget('widget1')] })
    };

    expect(importLayout(readTrainingDisplay({ widgets: full }), shared).skipped).toEqual([
      'Energy gauge'
    ]);
  });

  it.each(['', 'nonsense', btoa('{}')])('rejects %j', async (code) => {
    await expect(decodeLayout(code)).rejects.toThrow(/layout code/);
  });
});

describe('named layouts', () => {
  it('keeps unsaved changes with the layout they belong to', () => {
    const first = readTrainingDisplay({ panels: { deck: false } });
    const copy = duplicateLayout(first, first.active);
    const changed = { ...copy, panels: { ...copy.panels, skills: false } };

    const back = switchLayout(changed, 'My layout');
    const again = switchLayout(back, 'My layout 2');

    expect(back.panels).toEqual(first.panels);
    expect(again.panels).toEqual(changed.panels);
    expect(readTrainingDisplay(JSON.parse(JSON.stringify(again)))).toEqual(again);
  });

  it('stops at the layout limit', () => {
    let display = readTrainingDisplay(null);
    for (let index = 0; index < MAX_PRESETS + 3; index++) {
      display = duplicateLayout(display, 'Copy');
    }

    expect(layoutNames(display)).toHaveLength(MAX_PRESETS + 1);
    expect(new Set(layoutNames(display)).size).toBe(MAX_PRESETS + 1);
  });

  it.each(HUD_STARTERS)('$name replaces settings but keeps widgets and layouts', (starter) => {
    const current = duplicateLayout(
      readTrainingDisplay({ widgets: [energyWidget('widget1')] }),
      'Mine'
    );

    const next = applyStarter(current, starter);

    expect(layoutNames(next)).toEqual(layoutNames(current));
    expect(next.widgets).toEqual([{ ...energyWidget('widget1'), visible: false }]);
    expect(readTrainingDisplay(next)).toEqual(next);
  });
});

describe('look', () => {
  it('drops invalid colors and keeps the danger threshold above caution', () => {
    const look = readLook({
      colors: { speed: 'red;}', wit: '#00ff00', other: '#111111' },
      failWarn: 30,
      failDanger: 10
    });

    expect(look.colors).toEqual({ wit: '#00ff00' });
    expect(look.failDanger).toBe(30);
    expect(failTone(29, look)).toBe('safe');
    expect(failTone(30, look)).toBe('danger');
    expect(failTone(null, look)).toBe('safe');
  });
});
