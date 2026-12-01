import { afterEach, describe, expect, it } from 'vitest';
import { DATABASE_FILTER_MODE_KEY } from '../database-preferences';
import { DATABASE_PAGE_SIZE, initialDatabaseSearch } from './database-initial-search';

afterEach(() => localStorage.clear());

describe('initialDatabaseSearch', () => {
  it('builds the first page with the automatic sort when nothing is stored', () => {
    const request = initialDatabaseSearch('', localStorage);

    expect(request).toMatchObject({ page: 0, limit: DATABASE_PAGE_SIZE, mode: 'basic' });
    expect(request?.filters.sortBy).toBe('affinity_score');
  });

  it('starts at the page a shared link asks for', () => {
    const request = initialDatabaseSearch('page=3', localStorage);

    expect(request?.page).toBe(2);
  });

  it('applies a linked Trainer ID', () => {
    const request = initialDatabaseSearch('trainer_id=%20123456789%20', localStorage);

    expect(request?.filters.trainerId).toBe('123456789');
  });

  it('leaves UQL searches to the page, which compiles the query first', () => {
    localStorage.setItem(DATABASE_FILTER_MODE_KEY, 'uql');

    expect(initialDatabaseSearch('', localStorage)).toBeUndefined();
  });
});
