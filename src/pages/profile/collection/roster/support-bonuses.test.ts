import { expect, it } from 'vitest';
import {
  SUPPORT_EFFECT_HINT_LEVELS,
  SUPPORT_EFFECT_TRAINING_EFF
} from '@/pages/companion/career/career-race';
import { supportBonuses } from './support-bonuses';

const effects = {
  rarity: 3,
  supportCardId: 30028,
  effects: [
    { effectType: SUPPORT_EFFECT_TRAINING_EFF, values: [-1, -1, 1, -1, -1, 5, 5, -1, -1, 10, -1] },
    { effectType: SUPPORT_EFFECT_HINT_LEVELS, values: [-1, -1, -1, 1, -1, 1, 1, -1, -1, 2, -1] }
  ],
  uniqueEffect: { lv: 30, type0: SUPPORT_EFFECT_TRAINING_EFF, value0: 5, type1: 19, value1: 20 }
};

it('compares base bonuses at distinct caps and highlights only actual improvements', () => {
  const view = supportBonuses({ effects, level: 30, currentCap: 30, nextCap: 35 });

  expect(view?.columns.map((column) => column.level)).toEqual([30, 35, 50]);
  expect(view?.rows[0]?.cells).toEqual([
    { text: '+5%', improved: false },
    { text: '+6%', improved: true },
    { text: '+10%', improved: true }
  ]);
  expect(view?.rows[1]?.cells[1]).toEqual({ text: '+1', improved: false });
});

it('does not invent a current level for cards that are missing', () => {
  const view = supportBonuses({ effects, level: null, currentCap: null, nextCap: null });

  expect(view?.columns).toEqual([
    { level: 30, label: '0 LB' },
    { level: 50, label: 'Max LB' }
  ]);
});

it('shows only one column for a fully upgraded card', () => {
  const view = supportBonuses({ effects, level: 50, currentCap: 50, nextCap: null });

  expect(view?.columns).toEqual([{ level: 50, label: 'Now' }]);
});
