import { describe, expect, it } from 'vitest';
import { fitTrainingPanel } from './training-panel-fit';
import { DEFAULT_TRAINING_ORDER } from './training-layout';

describe('Adaptive training panels', () => {
  it.each(DEFAULT_TRAINING_ORDER)('keeps %s at normal size when it fits', (panel) => {
    expect(fitTrainingPanel(panel, 800, 400)).toEqual({ compact: false, zoom: 1 });
  });

  it.each(DEFAULT_TRAINING_ORDER)('collapses %s into a summary in the smallest slot', (panel) => {
    expect(fitTrainingPanel(panel, 110, 32).compact).toBe(true);
  });

  it('uses the available width to scale down the training table', () => {
    expect(fitTrainingPanel('training', 400, 375)).toEqual({ compact: false, zoom: 0.8 });
  });

  it('keeps a short skill list scrollable until its controls no longer fit', () => {
    expect(fitTrainingPanel('skills', 400, 128)).toEqual({ compact: false, zoom: 0.72 });
    expect(fitTrainingPanel('skills', 400, 80).compact).toBe(true);
  });
});
