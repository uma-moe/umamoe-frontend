import { describe, expect, it } from 'vitest';
import { layoutAxis, type AxisLayoutOptions } from './distribution-axis';

/** A margin axis from +10 on the left to -10 on the right, a tick every 2.5. */
const marginAxis = (options: Partial<AxisLayoutOptions> = {}): AxisLayoutOptions => ({
  ticks: [-10, -7.5, -5, -2.5, 0, 2.5, 5, 7.5, 10],
  text: (value) => (value > 0 ? '+' : '') + value,
  position: (value) => 50 - value * 5,
  width: 1000,
  ...options
});

const texts = (options: AxisLayoutOptions) => layoutAxis(options).labels.map((label) => label.text);

describe('layoutAxis', () => {
  it('labels every tick of a wide axis and draws the end ones inwards', () => {
    const { labels, sides } = layoutAxis(marginAxis());

    expect(labels.map((label) => label.text)).toEqual([
      '-10',
      '-7.5',
      '-5',
      '-2.5',
      '0',
      '+2.5',
      '+5',
      '+7.5',
      '+10'
    ]);
    expect(labels.at(0)).toMatchObject({ at: 100, anchor: 'end' });
    expect(labels.at(-1)).toMatchObject({ at: 0, anchor: 'start' });
    expect(sides).toEqual({ left: false, right: false });
  });

  it('thins the labels out from zero on a narrow axis', () => {
    const narrow = marginAxis({ width: 300 });

    expect(texts(narrow)).toEqual(['-10', '-5', '0', '+5', '+10']);
  });

  it('gives the ticks under the words at either end up to them', () => {
    const withSides = marginAxis({ sideWidths: { left: 100, right: 100 } });
    const layout = layoutAxis(withSides);

    expect(layout.sides).toEqual({ left: true, right: true });
    expect(layout.labels.map((label) => label.text)).toEqual([
      '-7.5',
      '-5',
      '-2.5',
      '0',
      '+2.5',
      '+5',
      '+7.5'
    ]);
  });

  it('says the zero text at zero and clears the ticks it covers', () => {
    const crowded = marginAxis({ width: 440, zeroText: '349 unchanged' });
    const roomy = marginAxis({ zeroText: '349 unchanged' });

    expect(texts(crowded)).toEqual(['-10', '-7.5', '-5', '349 unchanged', '+5', '+7.5', '+10']);
    expect(texts(roomy)).toContain('+2.5');
    expect(texts(roomy)).not.toContain('0');
  });

  it('drops the words of a side zero leaves no room for', () => {
    const alwaysAhead = marginAxis({
      ticks: [0, 2.5, 5, 7.5, 10],
      position: (value) => 100 - value * 10,
      sideWidths: { left: 100, right: 100 }
    });

    const layout = layoutAxis(alwaysAhead);

    expect(layout.sides).toEqual({ left: true, right: false });
    expect(layout.labels.at(0)).toMatchObject({ text: '0', anchor: 'end' });
  });

  it('drops both sides when they cannot share the axis', () => {
    const tiny = marginAxis({ width: 200, sideWidths: { left: 110, right: 120 } });

    expect(layoutAxis(tiny).sides).toEqual({ left: false, right: false });
  });
});
