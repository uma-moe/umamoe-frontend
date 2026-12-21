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
  snapshots: [
    { snapshotId: 'cm21', supportCardUsage: { schemaVersion: 1 } },
    { snapshotId: 'cm20' }
  ]
}));
const loadCmSummary = vi.fn(async () => ({}));
const loadSupportCardUsage = vi.fn(async () => ({}));
const loadSupportCards = vi.fn(async () => []);
const profileLoad = vi.fn(async () => ({}));
const loadCharacters = vi.fn(async () => new Map());
const loadNoteText = vi.fn(async () => '');
const sparkNote = { id: 'spark odds', filename: 'spark-odds.md' };
const routerPreload = vi.fn(async () => {});

let cachedProof: string | undefined = 'verified-proof';
const prime = vi.fn();
const refresh = vi.fn(async () => 'fresh-proof');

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

vi.mock(
  '@/pages/competitive/champions-meeting/support-cards/support-card-usage-repository',
  () => ({
    supportCardUsageRepository: { load: loadSupportCardUsage }
  })
);

vi.mock('@/lib/game-data/support-cards/support-cards', () => ({ loadSupportCards }));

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
    prime,
    refresh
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
      minDays: 1,
      includeBanned: false,
      includeAbandoned: false
    });
  });

  it('preloads activity with the account statuses selected in a shared link', async () => {
    const { preloadRouteData } = await import('./route-preload');

    preloadRouteData({
      pathname: '/activity',
      search: { includeBanned: true, includeAbandoned: true }
    });

    await vi.waitFor(() => expect(hall).toHaveBeenCalledOnce());
    expect(hall).toHaveBeenCalledWith(
      expect.objectContaining({ includeBanned: true, includeAbandoned: true })
    );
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
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'connection');
  });

  it('preloads API data on hover with the cached proof and lets it renew', async () => {
    const { preloadRouteOnHover } = await import('./route-preload');

    preloadRouteOnHover({ pathname: '/circles', search: {} });

    await vi.waitFor(() => expect(clubs).toHaveBeenCalledOnce());
    expect(prime).toHaveBeenCalledOnce();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('waits for verification on hover instead of spending warmup reads', async () => {
    const { preloadRouteOnHover } = await import('./route-preload');
    cachedProof = undefined;
    let verify!: (proof: string) => void;
    refresh.mockImplementationOnce(() => new Promise((resolve) => (verify = resolve)));

    preloadRouteOnHover({ pathname: '/rankings', search: {} });
    preloadRouteOnHover({ pathname: '/timeline', search: {} });
    await vi.waitFor(() => expect(timelineLoad).toHaveBeenCalledOnce());
    expect(rankings).not.toHaveBeenCalled();

    verify('fresh-proof');

    await vi.waitFor(() => expect(rankings).toHaveBeenCalledOnce());
  });

  it('drops a hover whose verification took longer than the visitor would wait', async () => {
    const { preloadRouteOnHover } = await import('./route-preload');
    cachedProof = undefined;
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    let verify!: (proof: string) => void;
    refresh.mockImplementationOnce(() => new Promise((resolve) => (verify = resolve)));

    preloadRouteOnHover({ pathname: '/circles', search: {} });
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    now.mockReturnValue(1_000_000 + 60_000);
    verify('fresh-proof');

    await Promise.resolve();
    await Promise.resolve();
    expect(clubs).not.toHaveBeenCalled();
    now.mockRestore();
  });

  it('skips the hover API preload when verification fails', async () => {
    const { preloadRouteOnHover } = await import('./route-preload');
    cachedProof = undefined;
    refresh.mockRejectedValueOnce(new Error('Turnstile challenge failed.'));

    preloadRouteOnHover({ pathname: '/activity', search: {} });

    await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    await Promise.resolve();
    expect(hall).not.toHaveBeenCalled();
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

  it('preloads support card usage and catalog for the CM Data support-cards tab', async () => {
    const { preloadRouteData } = await import('./route-preload');

    preloadRouteData({ pathname: '/competitive/cm-data', search: 'tab=support-cards' });

    await vi.waitFor(() => {
      expect(loadSupportCardUsage).toHaveBeenCalledWith('cm21');
      expect(loadSupportCards).toHaveBeenCalledOnce();
    });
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

  it("warms a profile's game data on hover and reads it from the backend once verified", async () => {
    const { preloadRouteOnHover } = await import('./route-preload');
    cachedProof = undefined;
    let verify!: (proof: string) => void;
    refresh.mockImplementationOnce(() => new Promise((resolve) => (verify = resolve)));

    preloadRouteOnHover({ pathname: '/veterans/123456' });
    await vi.waitFor(() => expect(loadCharacters).toHaveBeenCalledOnce());
    expect(profileLoad).not.toHaveBeenCalled();

    verify('fresh-proof');

    await vi.waitFor(() => expect(profileLoad).toHaveBeenCalledWith('123456', false, true));
  });
});
