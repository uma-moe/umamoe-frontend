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
const plannerRewards = vi.fn(async () => ({}));
const plannerInitial = vi.fn(async () => ({}));

const loadCmManifest = vi.fn(async () => ({
  snapshots: [{ snapshotId: 'cm21' }, { snapshotId: 'cm20' }]
}));
const loadCmSummary = vi.fn(async () => ({}));
const profileLoad = vi.fn(async () => ({}));
const loadCharacters = vi.fn(async () => new Map());
const loadNoteText = vi.fn(async () => '');
const sparkNote = { id: 'spark odds', filename: 'spark-odds.md' };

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

vi.mock('@/pages/carat-planner/planner-resource-repository', () => ({
  plannerResourceRepository: { rewards: plannerRewards, initial: plannerInitial }
}));

vi.mock('@/pages/competitive/champions-meeting/cm-data', () => ({
  loadCmManifest,
  loadCmSummary
}));

vi.mock('@/pages/profile/profile-repository', () => ({
  profileRepository: { load: profileLoad }
}));

vi.mock('@/lib/game-data/characters', () => ({ loadCharacters }));
vi.mock('@/lib/game-data/factors/factors', () => ({ loadFactors: vi.fn(async () => {}) }));

vi.mock('@/pages/research-notes/research-catalog', () => ({
  findNote: (id: string) => (id === sparkNote.id ? sparkNote : undefined),
  loadNoteText
}));

vi.mock('@/services/http/browser-proof', () => ({
  browserProofPort: {
    getCached: () => cachedProof,
    prime
  }
}));

describe('beforeLoad route API preloading', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cachedProof = 'verified-proof';
  });

  it('preloads clubs using the exact default query shape', async () => {
    const { preloadRouteData } = await import('./route-preload');

    preloadRouteData({ pathname: '/circles', search: {} });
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
    const { preloadRouteData } = await import('./route-preload');

    preloadRouteData({ pathname: '/circles/42', search: { year: 2026, month: 8 } });
    await vi.waitFor(() => expect(clubDetails).toHaveBeenCalledOnce());

    expect(clubDetails).toHaveBeenCalledWith(42, 2026, 8);
  });

  it('preloads rankings with tab and sort query parameters', async () => {
    const { preloadRouteData } = await import('./route-preload');

    preloadRouteData({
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
    const { preloadRouteData } = await import('./route-preload');

    preloadRouteData({ pathname: '/activity', search: {} });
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
    const { preloadRouteData } = await import('./route-preload');

    preloadRouteData({ pathname: '/activity/987654321', search: {} });
    await vi.waitFor(() => expect(report).toHaveBeenCalledOnce());

    expect(report).toHaveBeenCalledWith(987654321);
  });

  it('skips preloading when sv-router coerced a search query into a number', async () => {
    const { preloadRouteData } = await import('./route-preload');

    preloadRouteData({ pathname: '/circles', search: { query: 123 } });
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
});

describe('page data preloads beyond the lists', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cachedProof = 'verified-proof';
  });

  it('preloads the CM Data summary of the snapshot in the link', async () => {
    const { preloadRouteData } = await import('./route-preload');

    preloadRouteData({ pathname: '/competitive/cm-data', search: 'tab=skills&snapshot=cm20' });

    await vi.waitFor(() => expect(loadCmSummary).toHaveBeenCalledWith('cm20'));
  });

  it('falls back to the newest CM snapshot like the page does', async () => {
    const { preloadRouteData } = await import('./route-preload');

    preloadRouteData({ pathname: '/competitive/cm-data', search: 'snapshot=retired' });

    await vi.waitFor(() => expect(loadCmSummary).toHaveBeenCalledWith('cm21'));
  });

  it('preloads a research note named by its encoded id', async () => {
    const { preloadRouteData } = await import('./route-preload');

    preloadRouteData({ pathname: '/research/spark%20odds' });

    await vi.waitFor(() => expect(loadNoteText).toHaveBeenCalledWith(sparkNote));
  });

  it('preloads a trainer profile with its club the way the profile page reads it', async () => {
    const { preloadRouteData } = await import('./route-preload');

    preloadRouteData({ pathname: '/profile/123456/cm' });

    await vi.waitFor(() => expect(profileLoad).toHaveBeenCalledWith('123456', false, true));
  });

  it('preloads the event rewards the timeline shows beside its tabs', async () => {
    const { preloadRouteData } = await import('./route-preload');

    preloadRouteData({ pathname: '/timeline' });

    await vi.waitFor(() => expect(plannerRewards).toHaveBeenCalledOnce());
    expect(timelineLoad).toHaveBeenCalledOnce();
    expect(plannerInitial).not.toHaveBeenCalled();
  });

  it('preloads every planner resource for the Carat Planner tab', async () => {
    const { preloadRouteData } = await import('./route-preload');

    preloadRouteData({ pathname: '/timeline', search: 'tab=carat-planner' });

    await vi.waitFor(() => expect(plannerInitial).toHaveBeenCalledOnce());
  });

  it("warms a profile's game data on hover but holds its backend read until the browser is verified", async () => {
    const { preloadRouteOnHover } = await import('./route-preload');
    cachedProof = undefined;

    preloadRouteOnHover({ pathname: '/veterans/123456' });

    await vi.waitFor(() => expect(loadCharacters).toHaveBeenCalledOnce());
    expect(profileLoad).not.toHaveBeenCalled();
    expect(prime).toHaveBeenCalled();
  });
});
