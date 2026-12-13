import { describe, expect, it } from 'vitest';
import { adjustPanel } from './training-grid-handles';

describe('Grid resize handles', () => {
  const panel = {
    block: 'timeline',
    layout: 'wide',
    start: { x: 5, y: 7, w: 12, h: 10 }
  } as const;

  it('anchors the bottom right corner when the top left hits minimum size', () => {
    const rect = adjustPanel({ ...panel, handle: 'nw', dx: 50, dy: 50 });

    expect(rect).toEqual({ x: 10, y: 14, w: 7, h: 3 });
  });

  it('limits growth to available columns without moving the left edge', () => {
    const rect = adjustPanel({ ...panel, handle: 'e', dx: 50, dy: 3 });

    expect(rect).toEqual({ x: 5, y: 7, w: 19, h: 10 });
  });

  it('extends north and east independently up to the grid edges', () => {
    const rect = adjustPanel({ ...panel, handle: 'ne', dx: 4, dy: -30 });

    expect(rect).toEqual({ x: 5, y: 0, w: 16, h: 17 });
  });

  it('moves without changing size', () => {
    const rect = adjustPanel({ ...panel, handle: 'move', dx: -2, dy: 1 });

    expect(rect).toEqual({ x: 3, y: 8, w: 12, h: 10 });
  });
});
