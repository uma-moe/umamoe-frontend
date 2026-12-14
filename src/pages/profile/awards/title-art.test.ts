import { expect, it } from 'vitest';
import { titleArt, titleStar } from './title-art';
const names = new Map([[1001, 'Special Week']]);
it('uses related game artwork and falls back without inventing a title asset URL', () => {
  const entry = { id: 1, name: 'Special Week Fan Club', group: 'Rank 1', detail: '' };
  expect(titleArt(entry, names)).toContain('/characters/1001/icon.webp');
  expect(titleArt({ ...entry, name: 'Trusted', detail: 'Reach Team Rank D' }, names)).toContain(
    '/ui/ranks/'
  );
  expect(titleArt({ ...entry, name: 'Rookie Trainer' }, names)).toBe(titleStar);
});
