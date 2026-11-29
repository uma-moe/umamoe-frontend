import { browserProofPort } from '@/services/http/browser-proof';

export type RouteSearchInput = string | Record<string, string | number | boolean> | undefined;

export interface RoutePreloadContext {
  pathname: string;
  search?: RouteSearchInput;
}

function serializeRouteSearch(search: RouteSearchInput): string | undefined {
  if (!search) return '';
  if (typeof search === 'string') return search;

  // sv-router coerces digit strings to numbers, which can strip leading zeros in text queries.
  if (typeof search.query === 'number' || typeof search.name === 'number') return undefined;

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    if (value !== undefined) params.set(key, String(value));
  }

  return params.toString();
}

function searchRecord(search: RouteSearchInput): { year?: string; month?: string } {
  if (!search) return {};
  if (typeof search === 'string') {
    const params = new URLSearchParams(search);
    return {
      year: params.get('year') ?? undefined,
      month: params.get('month') ?? undefined
    };
  }

  return {
    year: search.year !== undefined ? String(search.year) : undefined,
    month: search.month !== undefined ? String(search.month) : undefined
  };
}

/** Static catalog and dataset preloads safe to run on both hover and navigation. */
export function preloadStaticPageData({ pathname }: RoutePreloadContext): void {
  if (pathname === '/timeline') {
    void import('@/pages/timeline/timeline-repository')
      .then(({ timelineRepository }) => timelineRepository.load())
      .catch(() => {});
  }

  if (pathname === '/tools/statistics') {
    void import('@/pages/statistics/statistics-repository')
      .then(async ({ statisticsRepository }) => {
        await Promise.all([
          statisticsRepository.catalog(),
          statisticsRepository
            .datasets()
            .then((datasets) => datasets[0] && statisticsRepository.global(datasets[0]))
        ]);
      })
      .catch(() => {});
  }
}

/** Cached backend API preloads started on committed navigation so they overlap module loading. */
export function preloadRouteApiData({ pathname, search }: RoutePreloadContext): void {
  const queryString = serializeRouteSearch(search);
  if (queryString === undefined) return;

  if (pathname === '/circles') {
    void Promise.all([
      import('@/pages/clubs/community-repository'),
      import('@/pages/clubs/club-query')
    ])
      .then(([{ communityRepository }, { clubsQueryFromSearch }]) =>
        communityRepository.clubs(clubsQueryFromSearch(queryString))
      )
      .catch(() => {});
    return;
  }

  const clubMatch = pathname.match(/^\/circles\/(\d+)$/);
  if (clubMatch) {
    const id = Number(clubMatch[1]);
    if (Number.isSafeInteger(id) && id > 0) {
      void Promise.all([
        import('@/pages/clubs/community-repository'),
        import('@/pages/clubs/club-query'),
        import('@/lib/clubs/club-display')
      ])
        .then(([{ communityRepository }, { clubDefaultPeriod }, { clubInitialPeriod }]) => {
          const period = clubInitialPeriod(searchRecord(search), clubDefaultPeriod());
          return communityRepository.clubDetails(id, period.year, period.month);
        })
        .catch(() => {});
    }

    return;
  }

  if (pathname === '/rankings') {
    void Promise.all([
      import('@/pages/clubs/community-repository'),
      import('@/pages/rankings/rankings-options')
    ])
      .then(([{ communityRepository }, { rankingQueryFromSearch }]) =>
        communityRepository.rankings(rankingQueryFromSearch(queryString))
      )
      .catch(() => {});
    return;
  }

  if (pathname === '/activity') {
    void Promise.all([
      import('@/pages/activity/activity-repository'),
      import('@/pages/activity/activity-query')
    ])
      .then(([{ activityRepository }, { activityHallQueryFromSearch }]) =>
        activityRepository.hall(activityHallQueryFromSearch(queryString))
      )
      .catch(() => {});
    return;
  }

  const activityMatch = pathname.match(/^\/activity\/(\d+)$/);
  if (activityMatch) {
    const viewerId = Number(activityMatch[1]);
    if (Number.isSafeInteger(viewerId) && viewerId > 0) {
      void import('@/pages/activity/activity-repository')
        .then(({ activityRepository }) => activityRepository.report(viewerId))
        .catch(() => {});
    }
  }
}

function canPreloadApiOnHover(): boolean {
  if (
    typeof navigator !== 'undefined' &&
    (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
  ) {
    return false;
  }

  // Keep speculative hover preloads off the unverified warmup burst so sweeping links cannot
  // exhaust initial warmup reads before Turnstile resolves.
  if (browserProofPort && !browserProofPort.getCached()) {
    browserProofPort.prime();
    return false;
  }

  return true;
}

export function preloadRouteData(context: RoutePreloadContext): void {
  preloadStaticPageData(context);
  preloadRouteApiData(context);
}

export function preloadRouteOnHover(context: RoutePreloadContext): void {
  preloadStaticPageData(context);
  if (canPreloadApiOnHover()) preloadRouteApiData(context);
}
