import { describe, expect, it } from 'vitest';
import {
  bestRunSearch,
  readBoardFilters,
  readStandings,
  scoreDifference,
  trainingLink
} from './record-boards';

describe('trainer record boards', () => {
  const fullRun = {
    position: 1,
    total: 25,
    score: 20500,
    card_id: 100101,
    scenario_id: 5,
    account_id: '123456789012',
    name: 'Sora',
    share_id: 'first-run',
    full_log: true
  };

  it('only offers comparison for a full report with a valid share link', () => {
    const [full, summary, invalid] = readStandings([
      fullRun,
      { ...fullRun, full_log: false },
      { ...fullRun, share_id: '../report' }
    ]);

    expect(full).toMatchObject({ share: 'first-run', fullLog: true });
    expect(summary).toMatchObject({ share: 'first-run', fullLog: false });
    expect(invalid).toMatchObject({ share: null, fullLog: false });
  });

  it('keeps a public profile link when the stored name is an account ID', () => {
    const [standing] = readStandings([{ ...fullRun, name: fullRun.account_id }]);

    expect(standing?.name).toBe('Unknown');
    expect(standing?.account).toBe(fullRun.account_id);
  });

  it('discards the trainer and report link when a ranking is anonymous', () => {
    const [anonymous] = readStandings([{ ...fullRun, account_id: null }]);

    expect(anonymous).toMatchObject({
      account: null,
      name: null,
      share: null,
      fullLog: false,
      score: 20500
    });
  });

  it('keeps the active scenario and trainee when opening the log browser', () => {
    const filters = readBoardFilters('?region=jp&scenario=5&card=100101&page=2');
    const link = trainingLink(filters, 'runs');

    expect(filters.page).toBe(2);
    expect(link).toBe('/training?card=100101&scenario=5&region=jp');
  });

  it('keeps the selected trainee when moving from rankings to analytics', () => {
    const filters = readBoardFilters('?scenario=5&card=101101');
    const link = trainingLink(filters, 'statistics');

    expect(link).toBe('/training?view=statistics&mode=manual&card=101101&scenario=5&region=global');
  });

  it('keeps independent runs in the correct analytics cohort', () => {
    const filters = readBoardFilters('?mode=independent&scenario=4');
    const link = trainingLink(filters, 'statistics');

    expect(link).toBe('/training?view=statistics&mode=independent&scenario=4&region=global');
  });

  it('falls back to the default board filters for malformed links', () => {
    const filters = readBoardFilters('?page=999999999&card=-1&scenario=1.5&category=invalid');

    expect(filters).toEqual(readBoardFilters(''));
  });

  it('preserves the ranked scope and page in a shared training link', () => {
    const filters = readBoardFilters('?mode=independent&region=jp&scenario=5&card=101101&page=2');
    const search = bestRunSearch(filters, filters.page);

    expect(search).toContain('view=best');
    expect(readBoardFilters(search)).toEqual(filters);
    expect(bestRunSearch(readBoardFilters(''), 1)).toBe('view=best');
  });

  it('shows completed trainees only for public profiles', () => {
    const winner = { ...fullRun, score: 2, completionist_trainee_ids: [1001, 1068] };
    const [claimed, hidden] = readStandings([winner, { ...winner, account_id: null }]);

    expect(claimed?.completed).toEqual([1001, 1068]);
    expect(hidden?.completed).toEqual([]);
  });

  it.each([[0], [1001, 1001], ['1068']])('rejects invalid completionist records (%s)', (...ids) => {
    expect(() => readStandings([{ ...fullRun, completionist_trainee_ids: ids }])).toThrow();
  });

  it('shows signed score differences and preserves ties', () => {
    expect(scoreDifference(22000, 20500)).toBe('+1,500');
    expect(scoreDifference(20500, 20500)).toBe('0');
    expect(scoreDifference(20490, 20500)).toBe('-10');
  });
});
