import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
const timelineLoad = vi.fn(async () => ({}));
const routerPreload = vi.fn(async () => {});

let cachedProof: string | undefined = 'verified-proof';
const prime = vi.fn();

vi.mock('@/pages/clubs/community-repository', () => ({
  communityRepository: { clubs, clubDetails, rankings }
}));

vi.mock('@/pages/activity/activity-repository', () => ({
  activityRepository: { hall, report }
}));

vi.mock('@/pages/timeline/timeline-repository', () => ({
  timelineRepository: { load: timelineLoad }
}));

vi.mock('@/services/http/browser-proof', () => ({
  browserProofPort: {
    getCached: () => cachedProof,
    prime
  }
}));

vi.mock('./router', () => ({
  router: { preload: routerPreload }
}));

describe('beforeLoad route API preloading', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cachedProof = 'verified-proof';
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

describe('hover route data preloading', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cachedProof = 'verified-proof';
  });

  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'connection');
  });

  it('preloads cached API data on hover once browser proof is available', async () => {
    const { preloadRouteOnHover } = await import('./route-preload');

    preloadRouteOnHover({ pathname: '/circles', search: {} });
    await vi.waitFor(() => expect(clubs).toHaveBeenCalledOnce());
    expect(prime).not.toHaveBeenCalled();
  });

  it('primes verification without spending warmup reads on hover when unverified', async () => {
    const { preloadRouteOnHover } = await import('./route-preload');
    cachedProof = undefined;

    preloadRouteOnHover({ pathname: '/rankings', search: {} });
    preloadRouteOnHover({ pathname: '/timeline', search: {} });
    await vi.waitFor(() => expect(timelineLoad).toHaveBeenCalledOnce());

    expect(prime).toHaveBeenCalled();
    expect(rankings).not.toHaveBeenCalled();
  });

  it('skips hover API preloading when Save-Data is enabled', async () => {
    const { preloadRouteOnHover } = await import('./route-preload');
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: true }
    });

    preloadRouteOnHover({ pathname: '/activity', search: {} });
    await Promise.resolve();
    await Promise.resolve();

    expect(hall).not.toHaveBeenCalled();
  });

  it('waits for pointer dwell before preloading detail links and cancels on leave', async () => {
    vi.useFakeTimers();
    const { hoverIntentPreload } = await import('./hover-preload');
    const link = document.createElement('a');
    link.href = '/circles/77';
    document.body.append(link);
    const action = hoverIntentPreload(link);

    try {
      link.dispatchEvent(new Event('pointerenter'));
      await vi.advanceTimersByTimeAsync(50);
      link.dispatchEvent(new Event('pointerleave'));
      await vi.advanceTimersByTimeAsync(100);
      expect(routerPreload).not.toHaveBeenCalled();

      link.dispatchEvent(new Event('pointerenter'));
      await vi.advanceTimersByTimeAsync(90);
      expect(routerPreload).toHaveBeenCalledOnce();
      expect(routerPreload).toHaveBeenCalledWith('/circles/77');
    } finally {
      action.destroy();
      link.remove();
    }
  });
});
