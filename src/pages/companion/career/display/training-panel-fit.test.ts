import { describe, expect, it } from 'vitest';
import { fitTrainingPanel } from './training-panel-fit';
import { DEFAULT_TRAINING_ORDER } from './training-layout';

describe('Adaptive training panels', () => {
  it('lets players keep a summary in a large panel or read a full panel by scrolling', () => {
    const summary = fitTrainingPanel('skills', 1024, 600, 'summary');
    const full = fitTrainingPanel('training', 110, 64, 'full');

    expect(summary.compact).toBe(true);
    expect(full).toEqual({ compact: false, zoom: 1 });
  });

  it.each(DEFAULT_TRAINING_ORDER)('enlarges %s when there is room on both axes', (panel) => {
    const fit = fitTrainingPanel(panel, 1024, 600);

    expect(fit.compact).toBe(false);
    expect(fit.zoom).toBeGreaterThan(1);
    expect(fit.zoom).toBeLessThanOrEqual(2);
  });

  it.each(DEFAULT_TRAINING_ORDER)('collapses %s into a summary in the smallest slot', (panel) => {
    expect(fitTrainingPanel(panel, 110, 32).compact).toBe(true);
  });

  it.each(['header', 'status', 'training'] as const)('keeps %s readable on a phone', (panel) => {
    expect(fitTrainingPanel(panel, 320, 225)).toEqual({ compact: false, zoom: 1 });
    expect(fitTrainingPanel(panel, 160, 225).compact).toBe(true);
  });

  it.each(DEFAULT_TRAINING_ORDER)('never shrinks %s below the selected text size', (panel) => {
    expect(fitTrainingPanel(panel, 320, 155).zoom).toBe(1);
  });

  it('keeps the timeline interactive in a single row', () => {
    expect(fitTrainingPanel('timeline', 320, 38)).toEqual({ compact: false, zoom: 1 });
    expect(fitTrainingPanel('timeline', 320, 24).compact).toBe(true);
  });

  it('reserves room for full training rows before increasing the zoom', () => {
    expect(fitTrainingPanel('training', 1080, 380).zoom).toBe(1);
    expect(fitTrainingPanel('training', 580, 600).zoom).toBe(1);
  });

  it('uses whichever dimension limits growth and caps the result at twice normal size', () => {
    expect(fitTrainingPanel('training', 780, 600).zoom).toBe(1.25);
    expect(fitTrainingPanel('training', 1024, 600).zoom).toBe(1.5);
    expect(fitTrainingPanel('footer', 1600, 360).zoom).toBe(2);
  });

  it('keeps a short skill list scrollable until its controls no longer fit', () => {
    expect(fitTrainingPanel('skills', 400, 128)).toEqual({ compact: false, zoom: 1 });
    expect(fitTrainingPanel('skills', 400, 80).compact).toBe(true);
  });
});
