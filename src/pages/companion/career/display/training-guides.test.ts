import { describe, expect, it } from 'vitest';
import { placementGuides } from './training-guides';

describe('training panel placement guides', () => {
  it('lists shared lines once in order and excludes touching panels and the moving panel', () => {
    const target = { x: 20, y: 12, w: 40, h: 20 };
    const grid = {
      training: target,
      skills: { x: 60, y: 32, w: 20, h: 14 },
      header: { x: 0, y: 0, w: 20, h: 12 },
      deck: { x: 20, y: 2, w: 40, h: 10 }
    };

    const guides = placementGuides({ grid, block: 'training', target });

    expect(guides).toEqual({ vertical: [20, 40, 60], horizontal: [12, 32], overlaps: [] });
  });

  it('preserves half-cell centers and reports overlaps in panel order', () => {
    const target = { x: 10, y: 14, w: 41, h: 25 };
    const grid = {
      deck: { x: 3, y: 6, w: 55, h: 41 },
      skills: { x: 15, y: 18, w: 31, h: 17 }
    };

    const guides = placementGuides({ grid, block: 'training', target });

    expect(guides).toEqual({ vertical: [30.5], horizontal: [26.5], overlaps: ['skills', 'deck'] });
  });

  it('ignores near misses and centers that coincide with an edge', () => {
    const target = { x: 20, y: 12, w: 40, h: 20 };
    const grid = {
      header: { x: 10, y: 6, w: 20, h: 12 },
      skills: { x: 21, y: 13, w: 40, h: 20 },
      deck: { x: 40, y: 22, w: 38, h: 18 }
    };

    const guides = placementGuides({ grid, block: 'training', target });

    expect(guides).toEqual({
      vertical: [],
      horizontal: [],
      overlaps: ['header', 'skills', 'deck']
    });
  });
});
