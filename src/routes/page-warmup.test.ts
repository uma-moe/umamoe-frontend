import { describe, expect, it } from 'vitest';
import { pagesAlreadyWarmed, rememberPagesWarmed } from './page-warmup';

const BUILD = '/app/index-abc123.js';
const DAY_MS = 24 * 60 * 60 * 1000;
const WARMED_AT = 1_800_000_000_000;

function memoryStorage() {
  const items = new Map<string, string>();

  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value)
  };
}

const failingStorage = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  }
};

describe('page code warm-up', () => {
  it('has not warmed a browser that never loaded the pages', () => {
    expect(pagesAlreadyWarmed(BUILD, WARMED_AT, memoryStorage())).toBe(false);
  });

  it('does not warm the same build again on later page loads', () => {
    const storage = memoryStorage();

    rememberPagesWarmed(BUILD, WARMED_AT, storage);

    expect(pagesAlreadyWarmed(BUILD, WARMED_AT + DAY_MS, storage)).toBe(true);
  });

  it('warms again when a new build has replaced the page code', () => {
    const storage = memoryStorage();

    rememberPagesWarmed(BUILD, WARMED_AT, storage);

    expect(pagesAlreadyWarmed('/app/index-def456.js', WARMED_AT + DAY_MS, storage)).toBe(false);
  });

  it('warms again after a week, when the browser may have dropped the cached code', () => {
    const storage = memoryStorage();

    rememberPagesWarmed(BUILD, WARMED_AT, storage);

    expect(pagesAlreadyWarmed(BUILD, WARMED_AT + 8 * DAY_MS, storage)).toBe(false);
  });

  it('ignores a stored value it cannot read', () => {
    const storage = memoryStorage();
    storage.setItem('uma.page-code-warmed', '{"build":42}');

    expect(pagesAlreadyWarmed(BUILD, WARMED_AT, storage)).toBe(false);
  });

  it('keeps working when the browser blocks storage', () => {
    expect(() => rememberPagesWarmed(BUILD, WARMED_AT, failingStorage)).not.toThrow();
    expect(pagesAlreadyWarmed(BUILD, WARMED_AT, failingStorage)).toBe(false);
  });
});
