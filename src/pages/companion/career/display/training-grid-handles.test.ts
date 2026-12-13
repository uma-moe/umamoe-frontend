import { describe, expect, it } from 'vitest';
import { placeGridBlock, type GridRect } from './training-grid';
import { adjustPanel } from './training-grid-handles';

describe('Grid resize handles', () => {
  const panel = {
    block: 'timeline',
    layout: 'wide',
    start: { x: 40, y: 28, w: 96, h: 40 }
  } as const;

  it.each([
    { handle: 'nw', dx: 400, dy: 200, expected: { x: 120, y: 60, w: 16, h: 8 } },
    { handle: 'n', dx: 0, dy: 200, expected: { x: 40, y: 60, w: 96, h: 8 } },
    { handle: 'ne', dx: -400, dy: 200, expected: { x: 40, y: 60, w: 16, h: 8 } },
    { handle: 'e', dx: -400, dy: 0, expected: { x: 40, y: 28, w: 16, h: 40 } },
    { handle: 'se', dx: -400, dy: -200, expected: { x: 40, y: 28, w: 16, h: 8 } },
    { handle: 's', dx: 0, dy: -200, expected: { x: 40, y: 28, w: 96, h: 8 } },
    { handle: 'sw', dx: 400, dy: -200, expected: { x: 120, y: 28, w: 16, h: 8 } },
    { handle: 'w', dx: 400, dy: 0, expected: { x: 120, y: 28, w: 16, h: 40 } }
  ] as const)(
    'anchors opposite edges when $handle hits minimum size',
    ({ handle, dx, dy, expected }) => {
      const rect = adjustPanel({ ...panel, handle, dx, dy });

      expect(rect).toEqual(expected);
    }
  );

  it('keeps the bottom right corner fixed through repeated shrink steps', () => {
    let start: GridRect = { x: 0, y: 1992, w: 96, h: 56 };

    for (let step = 0; step < 100; step++) {
      start = adjustPanel({ block: 'header', layout: 'tall', start, handle: 'nw', dx: 1, dy: 1 });
      expect(start.x + start.w).toBe(96);
      expect(start.y + start.h).toBe(2048);
    }

    expect(start).toEqual({ x: 80, y: 2040, w: 16, h: 8 });
  });

  it('clamps growth to the remaining rows without moving the panel during placement', () => {
    const start = { x: 24, y: 2028, w: 24, h: 8 };
    const grid = { training: start };

    const rect = adjustPanel({
      block: 'training',
      layout: 'tall',
      start,
      handle: 'se',
      dx: 16,
      dy: 200
    });
    const next = placeGridBlock({ grid, block: 'training', rect, layout: 'tall' });

    expect(rect).toEqual({ x: 24, y: 2028, w: 40, h: 20 });
    expect(next.training).toEqual(rect);
  });

  it('moves a small panel up to row zero without changing its size', () => {
    const start = { x: 24, y: 2040, w: 16, h: 8 };

    const rect = adjustPanel({ ...panel, start, handle: 'move', dx: 0, dy: -2400 });

    expect(rect).toEqual({ ...start, y: 0 });
  });

  it('limits growth to available columns without moving the left edge', () => {
    const rect = adjustPanel({ ...panel, handle: 'e', dx: 400, dy: 12 });

    expect(rect).toEqual({ x: 40, y: 28, w: 152, h: 40 });
  });

  it('extends north and east independently up to the grid edges', () => {
    const rect = adjustPanel({ ...panel, handle: 'ne', dx: 32, dy: -120 });

    expect(rect).toEqual({ x: 40, y: 0, w: 128, h: 68 });
  });

  it('moves and resizes one fine step without snapping back to the original cell', () => {
    const moved = adjustPanel({ ...panel, handle: 'move', dx: 1, dy: -1 });
    const resized = adjustPanel({ ...panel, start: moved, handle: 'se', dx: -1, dy: 1 });

    expect(moved).toEqual({ x: 41, y: 27, w: 96, h: 40 });
    expect(resized).toEqual({ x: 41, y: 27, w: 95, h: 41 });
  });

  it('moves without changing size', () => {
    const rect = adjustPanel({ ...panel, handle: 'move', dx: -16, dy: 4 });

    expect(rect).toEqual({ x: 24, y: 32, w: 96, h: 40 });
  });
});
