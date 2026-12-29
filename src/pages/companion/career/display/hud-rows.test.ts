import { describe, expect, it } from 'vitest';
import { growRow, levelRow, levelRows, rowOf, snapToRow } from './hud-rows';
import type { TrainingGrid } from './training-grid';
import type { TrainingBlock } from './training-layout';

const row: TrainingGrid = {
  offerSpeed: { x: 0, y: 40, w: 20, h: 66 },
  offerStamina: { x: 20, y: 40, w: 20, h: 66 },
  offerPower: { x: 40, y: 40, w: 20, h: 66 }
};
const trainings: TrainingBlock[] = ['offerSpeed', 'offerStamina', 'offerPower'];

function heights(grid: TrainingGrid, blocks: TrainingBlock[]) {
  return blocks.map((block) => grid[block]?.h);
}

describe('HUD rows', () => {
  it('holds matching blocks that touch, but no panel, gap or other line', () => {
    const blocks: TrainingBlock[] = [...trainings, 'offerGuts', 'offerWit', 'card1', 'deck'];
    const grid: TrainingGrid = {
      ...row,
      offerGuts: { x: 61, y: 40, w: 20, h: 66 },
      offerWit: { x: 60, y: 41, w: 20, h: 66 },
      card1: { x: 60, y: 40, w: 50, h: 11 },
      deck: { x: 110, y: 40, w: 50, h: 80 }
    };
    expect(rowOf(grid, 'offerSpeed', blocks)).toEqual(trainings);
    expect(rowOf(grid, 'offerGuts', blocks)).toEqual(['offerGuts']);
    expect(rowOf(grid, 'deck', blocks)).toEqual(['deck']);
  });

  it('gives a joining block the height of the row', () => {
    const before: TrainingGrid = { ...row, offerGuts: { x: 100, y: 0, w: 20, h: 90 } };
    const after: TrainingGrid = { ...before, offerGuts: { x: 60, y: 40, w: 20, h: 90 } };
    const blocks: TrainingBlock[] = [...trainings, 'offerGuts'];
    const level = levelRow({ before, after, block: 'offerGuts', blocks });

    expect(heights(level, blocks)).toEqual([66, 66, 66, 66]);
  });

  it('resizes the whole row from either edge and leaves panels alone', () => {
    const before: TrainingGrid = { ...row, deck: { x: 60, y: 40, w: 60, h: 66 } };
    const after: TrainingGrid = { ...before, offerStamina: { x: 20, y: 30, w: 20, h: 76 } };
    const blocks: TrainingBlock[] = [...trainings, 'deck'];
    const level = levelRow({ before, after, block: 'offerStamina', blocks });

    for (const block of trainings) expect(level[block]).toMatchObject({ y: 30, h: 76 });
    expect(level.deck).toEqual(before.deck);
  });

  it('keeps the row as it is when a block leaves', () => {
    const after: TrainingGrid = { ...row, offerPower: { x: 120, y: 80, w: 20, h: 66 } };
    const level = levelRow({ before: row, after, block: 'offerPower', blocks: trainings });
    expect(level).toEqual(after);
  });

  it('moves the blocks below down only when a taller row reaches them', () => {
    const blocks: TrainingBlock[] = [...trainings, 'timeline', 'footer'];
    const grid: TrainingGrid = {
      ...row,
      timeline: { x: 0, y: 106, w: 192, h: 11 },
      footer: { x: 0, y: 117, w: 192, h: 8 }
    };
    const grown = growRow(grid, 'offerPower', 72, blocks);
    expect(heights(grown, trainings)).toEqual([72, 72, 72]);
    expect(grown.timeline?.y).toBe(112);
    expect(grown.footer?.y).toBe(123);

    const roomy: TrainingGrid = { ...grid, timeline: { x: 0, y: 112, w: 192, h: 5 } };
    expect(growRow(roomy, 'offerPower', 72, blocks).timeline?.y).toBe(112);
  });

  it('levels a saved row unless that would cover something', () => {
    const uneven: TrainingGrid = { ...row, offerStamina: { x: 20, y: 40, w: 20, h: 64 } };
    expect(heights(levelRows(uneven, trainings), trainings)).toEqual([66, 66, 66]);

    const crowded: TrainingGrid = { ...uneven, timeline: { x: 20, y: 104, w: 20, h: 11 } };
    expect(levelRows(crowded, [...trainings, 'timeline'])).toEqual(crowded);
  });

  it('keeps split stats of an older layout until they are edited', () => {
    const stats: TrainingGrid = {
      speed: { x: 0, y: 0, w: 20, h: 16 },
      stamina: { x: 20, y: 0, w: 20, h: 24 }
    };
    expect(levelRows(stats, ['speed', 'stamina'])).toEqual(stats);
  });

  it('snaps a block that is dropped almost in line', () => {
    const shared = { grid: row, block: 'offerGuts', blocks: trainings, layout: 'wide' } as const;
    const near = snapToRow({ ...shared, rect: { x: 62, y: 42, w: 20, h: 80 } });
    expect(near).toEqual({ x: 60, y: 40, w: 20, h: 66 });

    const far = { x: 64, y: 40, w: 20, h: 80 };
    expect(snapToRow({ ...shared, rect: far })).toEqual(far);
  });
});
