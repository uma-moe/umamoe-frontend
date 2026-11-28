import { beforeEach, describe, expect, it, vi } from 'vitest';

const clubs = vi.fn(async () => ({ items: [], total: 0, page: 0, pageSize: 100, totalPages: 1 }));
const clubDetails = vi.fn(async () => ({ circle: {}, members: [] }));
const rankings = vi.fn(async () => ({
  items: [],
  total: 0,
  page: 0,
  pageSize: 100,
  totalPages: 1
}));
const hall = vi.fn(async () => ({ entries: [], total: 0, page: 0, limit: 50, total_pages: 0 }));
const report = vi.fn(async () => ({}));

vi.mock('@/pages/clubs/community-repository', () => ({
  communityRepository: { clubs, clubDetails, rankings }
}));

vi.mock('@/pages/activity/activity-repository', () => ({
  activityRepository: { hall, report }
}));

describe('beforeLoad route API preloading', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('preloads clubs using the exact default query shape', async () => {
    const { preloadRouteApiData } = await import('./route-preload');

    preloadRouteApiData({ pathname: '/circles', search: {} });
    await vi.waitFor(() => expect(clubs).toHaveBeenCalledOnce());

    expect(clubs).toHaveBeenCalledWith({
      page: 0,
      pageSize: 100,
      query: undefined,
      name: undefined,
      sortBy: 'rank',
      sortOrder: 'asc'
    });
  });

  it('preloads club details with parsed period overrides', async () => {
    const { preloadRouteApiData } = await import('./route-preload');

    preloadRouteApiData({ pathname: '/circles/42', search: { year: 2026, month: 8 } });
    await vi.waitFor(() => expect(clubDetails).toHaveBeenCalledOnce());

    expect(clubDetails).toHaveBeenCalledWith(42, 2026, 8);
  });

  it('preloads rankings with tab and sort query parameters', async () => {
    const { preloadRouteApiData } = await import('./route-preload');

    preloadRouteApiData({
      pathname: '/rankings',
      search: { tab: 'alltime', sortBy: 'total_fans', page: 1 }
    });
    await vi.waitFor(() => expect(rankings).toHaveBeenCalledOnce());

    expect(rankings).toHaveBeenCalledWith(
      expect.objectContaining({
        tab: 'alltime',
        page: 1,
        pageSize: 100,
        sortBy: 'total_fans'
      })
    );
  });

  it('preloads activity hall with default filters', async () => {
    const { preloadRouteApiData } = await import('./route-preload');

    preloadRouteApiData({ pathname: '/activity', search: {} });
    await vi.waitFor(() => expect(hall).toHaveBeenCalledOnce());

    expect(hall).toHaveBeenCalledWith({
      page: 0,
      limit: 50,
      query: undefined,
      sortBy: 'score',
      minScore: 0,
      minDays: 1
    });
  });

  it('preloads individual viewer activity reports', async () => {
    const { preloadRouteApiData } = await import('./route-preload');

    preloadRouteApiData({ pathname: '/activity/987654321', search: {} });
    await vi.waitFor(() => expect(report).toHaveBeenCalledOnce());

    expect(report).toHaveBeenCalledWith(987654321);
  });

  it('skips preloading when sv-router coerced a search query into a number', async () => {
    const { preloadRouteApiData } = await import('./route-preload');

    preloadRouteApiData({ pathname: '/circles', search: { query: 123 } });
    await Promise.resolve();
    await Promise.resolve();

    expect(clubs).not.toHaveBeenCalled();
  });
});
