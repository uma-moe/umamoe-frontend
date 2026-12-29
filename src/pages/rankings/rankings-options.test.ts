import { describe, expect, it } from 'vitest';
import { rankingQueryFromSearch } from './rankings-options';

const today = new Date(2026, 11, 29);

describe('rankingQueryFromSearch', () => {
  it('ranks the best umas of all trainers without an outfit', () => {
    const query = rankingQueryFromSearch('?tab=umas&sortBy=gain_7d&month=3', today);

    expect(query).toEqual({
      tab: 'umas',
      page: 0,
      pageSize: 100,
      query: undefined,
      sortBy: 'rating'
    });
  });

  it('reads the outfit, page and search of an uma board', () => {
    const query = rankingQueryFromSearch('?tab=umas&uma=100101&page=2&query=Sirius', today);

    expect(query).toMatchObject({ tab: 'umas', cardId: 100101, page: 2, query: 'Sirius' });
  });

  it('sorts an uma board by a stat', () => {
    expect(rankingQueryFromSearch('?tab=umas&sortBy=stamina', today).sortBy).toBe('stamina');
  });

  it('ignores an outfit that is not a card id', () => {
    expect(rankingQueryFromSearch('?tab=umas&uma=abc', today).cardId).toBeUndefined();
    expect(rankingQueryFromSearch('?tab=umas&uma=-1', today).cardId).toBeUndefined();
  });

  it('keeps the period filters of the fan rankings', () => {
    expect(rankingQueryFromSearch('?month=3&year=2026', today)).toMatchObject({
      tab: 'monthly',
      month: 3,
      year: 2026
    });
    expect(rankingQueryFromSearch('?tab=gains&sortBy=gain_7d', today).sortBy).toBe('gain_7d');
    expect(rankingQueryFromSearch('?tab=alltime', today).sortBy).toBe('avg_month');
  });
});
