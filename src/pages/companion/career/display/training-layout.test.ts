import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TRAINING_ORDER,
  moveTrainingBlock,
  readTrainingOrder,
  separateSummaries,
  trainingRows,
  type TrainingBlock
} from './training-layout';

describe('Career Helper layout', () => {
  it('keeps summaries short while the other automatic cards share the available width', () => {
    const rows = separateSummaries(
      [['training', 'skills'], ['deck', 'scenario', 'details'], ['footer']],
      (block) => block === 'skills' || block === 'deck' || block === 'footer'
    );

    expect(rows).toEqual([['training'], ['skills'], ['deck'], ['scenario', 'details'], ['footer']]);
  });

  it('moves a panel across rows without changing the saved order until Apply', () => {
    const saved = [...DEFAULT_TRAINING_ORDER];
    const order = moveTrainingBlock(saved, 'training', 'deck');

    expect(saved).toEqual(DEFAULT_TRAINING_ORDER);
    expect(order.indexOf('training')).toBe(saved.indexOf('deck'));
    expect(readTrainingOrder(order)).toEqual(order);
    expect(moveTrainingBlock(order, 'training', 'skills')).toEqual(saved);
  });

  it('restores a complete layout for duplicate, missing or unrecognized blocks', () => {
    const rest = DEFAULT_TRAINING_ORDER.slice(1);
    expect(readTrainingOrder(rest)).toEqual(DEFAULT_TRAINING_ORDER);
    expect(readTrainingOrder(['timeline', ...rest])).toEqual(DEFAULT_TRAINING_ORDER);
    expect(readTrainingOrder(['other', ...rest])).toEqual(DEFAULT_TRAINING_ORDER);
  });

  it('keeps the original wide and docked layouts for a sample turn', () => {
    const order = [...DEFAULT_TRAINING_ORDER];
    const visible = (block: TrainingBlock) => block !== 'setup' && block !== 'spotlight';
    const wide = trainingRows({ order, layout: 'wide', visible });
    const tall = trainingRows({ order, layout: 'tall', visible });

    expect(wide).toEqual([
      ['header'],
      ['timeline'],
      ['training', 'skills'],
      ['deck', 'scenario', 'details'],
      ['footer']
    ]);
    expect(tall).toEqual([
      ['header'],
      ['timeline'],
      ['training'],
      ['deck', 'skills'],
      ['details'],
      ['footer']
    ]);
  });

  it.each(['wide', 'tall'] as const)(
    'shows an open event above the training offers in the default %s layout',
    (layout) => {
      const order = [...DEFAULT_TRAINING_ORDER];
      const blocks = trainingRows({ order, layout, visible: () => true }).flat();

      expect(blocks.slice(0, 2)).toEqual(['header', 'spotlight']);
      expect(blocks).toHaveLength(layout === 'wide' ? order.length : order.length - 1);
    }
  );

  it('keeps offers full width when docked and skips hidden panels without leaving empty rows', () => {
    const order = moveTrainingBlock([...DEFAULT_TRAINING_ORDER], 'skills', 'timeline');
    const visible = (block: TrainingBlock) => block !== 'deck' && block !== 'setup';
    const rows = trainingRows({ order, layout: 'tall', visible });

    expect(rows.flat()).toEqual(order.filter(visible));
    expect(rows).toContainEqual(['training']);
    expect(rows.every((row) => row.length >= 1 && row.length <= 2)).toBe(true);
  });

  it('lets docked players move Scenario independently while editing the default layout', () => {
    const rows = trainingRows({
      order: [...DEFAULT_TRAINING_ORDER],
      layout: 'tall',
      editing: true,
      visible: () => true
    });

    expect(rows.flat()).toEqual(DEFAULT_TRAINING_ORDER);
    expect(rows).toContainEqual(['training']);
    expect(rows.every((row) => row.length <= 2)).toBe(true);
  });
});
