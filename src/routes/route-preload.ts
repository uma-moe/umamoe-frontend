import { browserProofPort } from '@/services/http/browser-proof';

export type RouteSearchInput = string | Record<string, string | number | boolean> | undefined;

export interface RoutePreloadContext {
  pathname: string;
  search?: RouteSearchInput;
}

interface PreloadRoute {
  /** The id the path pattern captures, or an empty string. */
  param: string;
  /** The query string without `?`, parsed the way the page parses its own on mount. */
  query: string;
}

type PreloadLoader = (route: PreloadRoute) => Promise<unknown>;

interface PageDataPreload {
  path: RegExp;
  load?: PreloadLoader;
  /** Reads uma.moe's backend API. On hover it waits for verification instead of spending the warmup reads. */
  backendLoad?: PreloadLoader;
}

const profilePreload = {
  load: async () => {
    const [{ loadCharacters }, { loadFactors }] = await Promise.all([
      import('@/lib/game-data/characters'),
      import('@/lib/game-data/factors/factors')
    ]);
    return Promise.all([loadCharacters(), loadFactors()]);
  },
  backendLoad: async ({ param: accountId }: PreloadRoute) => {
    const { profileRepository } = await import('@/pages/profile/profile-repository');
    return profileRepository.load(accountId, false, true);
  }
} satisfies Omit<PageDataPreload, 'path'>;

async function preloadInheritanceData(): Promise<unknown> {
  const [characters, races, factors, { veteranAffinityRepository }] = await Promise.all([
    import('@/lib/game-data/characters'),
    import('@/lib/game-data/racing/races'),
    import('@/lib/game-data/factors/factors'),
    import('@/lib/veterans/affinity/affinity-repository')
  ]);
  return Promise.all([
    characters.loadCharacters(),
    races.loadG1SaddleGroups(),
    factors.loadFactors(),
    veteranAffinityRepository.load()
  ]);
}

/** The first data each page reads on mount, warmed through the same repository calls so the page finds it cached. */
const pageDataPreloads: PageDataPreload[] = [
  {
    path: /^\/(?:tools)?$/,
    backendLoad: async () => {
      const { loadSiteStatistics } = await import('@/services/site/site-statistics');
      return loadSiteStatistics();
    }
  },
  {
    path: /^\/timeline$/,
    load: async () => {
      const { timelineRepository } = await import('@/pages/timeline/timeline-repository');
      return timelineRepository.load();
    },
    backendLoad: async ({ query }) => {
      const { plannerResourceRepository } =
        await import('@/pages/carat-planner/planner-resource-repository');
      const plannerTab = new URLSearchParams(query).get('tab') === 'carat-planner';
      return plannerTab ? plannerResourceRepository.initial() : plannerResourceRepository.rewards();
    }
  },
  {
    path: /^\/tools\/statistics$/,
    load: async () => {
      const { statisticsRepository } = await import('@/pages/statistics/statistics-repository');
      const latestDataset = statisticsRepository
        .datasets()
        .then((datasets) => datasets[0] && statisticsRepository.global(datasets[0]));
      return Promise.all([statisticsRepository.catalog(), latestDataset]);
    }
  },
  {
    path: /^\/circles$/,
    backendLoad: async ({ query }) => {
      const [{ communityRepository }, { clubsQueryFromSearch }] = await Promise.all([
        import('@/pages/clubs/community-repository'),
        import('@/pages/clubs/club-query')
      ]);
      return communityRepository.clubs(clubsQueryFromSearch(query));
    }
  },
  {
    path: /^\/circles\/(\d+)$/,
    backendLoad: async ({ param: clubId, query }) => {
      const id = Number(clubId);
      if (!Number.isSafeInteger(id) || id <= 0) return;

      const [{ communityRepository }, { clubDefaultPeriod }, { clubInitialPeriod }] =
        await Promise.all([
          import('@/pages/clubs/community-repository'),
          import('@/pages/clubs/club-query'),
          import('@/lib/clubs/club-display')
        ]);
      const params = new URLSearchParams(query);
      const requested = {
        year: params.get('year') ?? undefined,
        month: params.get('month') ?? undefined
      };
      const period = clubInitialPeriod(requested, clubDefaultPeriod());
      return communityRepository.clubDetails(id, period.year, period.month);
    }
  },
  {
    path: /^\/rankings$/,
    backendLoad: async ({ query }) => {
      const [{ communityRepository }, { rankingQueryFromSearch }] = await Promise.all([
        import('@/pages/clubs/community-repository'),
        import('@/pages/rankings/rankings-options')
      ]);
      return communityRepository.rankings(rankingQueryFromSearch(query));
    }
  },
  {
    path: /^\/activity$/,
    backendLoad: async ({ query }) => {
      const [{ activityRepository }, { activityHallQueryFromSearch }] = await Promise.all([
        import('@/pages/activity/activity-repository'),
        import('@/pages/activity/activity-query')
      ]);
      return activityRepository.hall(activityHallQueryFromSearch(query));
    }
  },
  {
    path: /^\/activity\/(\d+)$/,
    backendLoad: async ({ param: viewer }) => {
      const viewerId = Number(viewer);
      if (!Number.isSafeInteger(viewerId) || viewerId <= 0) return;

      const { activityRepository } = await import('@/pages/activity/activity-repository');
      return activityRepository.report(viewerId);
    }
  },
  {
    path: /^\/competitive\/cm-data$/,
    load: async ({ query }) => {
      const { loadCmManifest, loadCmSummary } =
        await import('@/pages/competitive/champions-meeting/cm-data');
      const manifest = await loadCmManifest();
      const params = new URLSearchParams(query);
      const requestedId = params.get('snapshot');
      const snapshot =
        manifest.snapshots.find((candidate) => candidate.snapshotId === requestedId) ??
        manifest.snapshots[0];
      if (!snapshot) return;

      if (params.get('tab') === 'support-cards' && snapshot.supportCardUsage) {
        const [{ supportCardUsageRepository }, { loadSupportCards }] = await Promise.all([
          import('@/pages/competitive/champions-meeting/support-cards/support-card-usage-repository'),
          import('@/lib/game-data/support-cards/support-cards')
        ]);
        return Promise.all([
          loadCmSummary(snapshot.snapshotId),
          supportCardUsageRepository.load(snapshot.snapshotId),
          loadSupportCards()
        ]);
      }

      return loadCmSummary(snapshot.snapshotId);
    }
  },
  {
    path: /^\/competitive\/race-analysis$/,
    load: async () => {
      const [{ loadReplayCourses }, { loadSkills }] = await Promise.all([
        import('@/pages/competitive/race-analysis/replay/replay-course'),
        import('@/lib/game-data/skills/skills')
      ]);
      return Promise.all([loadReplayCourses(), loadSkills()]);
    }
  },
  {
    path: /^\/database$/,
    load: async () => {
      const [{ loadFactorArtwork }, { loadGameDataEntries }] = await Promise.all([
        import('@/lib/game-data/factors/factors'),
        import('@/lib/game-data/display-records')
      ]);
      return Promise.all([
        preloadInheritanceData(),
        loadFactorArtwork(),
        loadGameDataEntries('characters'),
        loadGameDataEntries('supports')
      ]);
    },
    backendLoad: async ({ query }) => {
      const [{ initialDatabaseSearch }, { inheritanceRepository }] = await Promise.all([
        import('@/pages/database/search/database-initial-search'),
        import('@/pages/database/inheritance-repository')
      ]);
      const request = initialDatabaseSearch(query, localStorage);
      return request && inheritanceRepository.preloadSearch(request);
    }
  },
  {
    path: /^\/tools\/lineage-planner$/,
    load: preloadInheritanceData
  },
  {
    path: /^\/tools\/gacha-simulator$/,
    load: async () => {
      const [{ timelineRepository }, { loadCharacters }, { loadSupportCards }] = await Promise.all([
        import('@/pages/timeline/timeline-repository'),
        import('@/lib/game-data/characters'),
        import('@/lib/game-data/support-cards/support-cards')
      ]);
      return Promise.all([timelineRepository.load(), loadCharacters(), loadSupportCards()]);
    },
    // The banners' rates are the planner's protected gacha files.
    backendLoad: async () => {
      const { loadGachaSimulatorData } =
        await import('@/pages/tools/gacha-simulator/gacha-simulator-repository');
      return loadGachaSimulatorData();
    }
  },
  {
    path: /^\/tools\/skill-explorer$/,
    load: async () => {
      const [
        explorer,
        selection,
        statlines,
        umas,
        skills,
        effects,
        courses,
        characters,
        supportCards,
        timeline
      ] = await Promise.all([
        import('@/pages/tools/skill-explorer/skill-explorer-data'),
        import('@/pages/tools/skill-explorer/course-selection-storage'),
        import('@/pages/tools/skill-explorer/statlines/statlines-data'),
        import('@/pages/tools/skill-explorer/umas/uma-skills'),
        import('@/lib/game-data/skills/skills'),
        import('@/lib/game-data/skills/skill-effects'),
        import('@/lib/game-data/racing/courses'),
        import('@/lib/game-data/characters'),
        import('@/lib/game-data/support-cards/support-cards'),
        import('@/pages/timeline/timeline-repository')
      ]);
      const openingSelection = explorer
        .loadExplorerIndex()
        .then((index) => explorer.loadScope(selection.restoredScope(index.courses)));
      return Promise.all([
        openingSelection,
        statlines.loadStatlines(),
        umas.loadUmaSkills(),
        skills.loadSkills(),
        effects.loadSkillEffects(),
        courses.loadCourses(),
        characters.loadCharacterNames(),
        characters.loadReleasedCharacters(),
        supportCards.loadSupportCards(),
        timeline.timelineRepository.load()
      ]);
    }
  },
  {
    path: /^\/research\/([^/]+)$/,
    load: async ({ param: noteId }) => {
      const { findNote, loadNoteText } = await import('@/pages/research-notes/research-catalog');
      const note = findNote(decodeURIComponent(noteId));
      if (!note) return;

      return loadNoteText(note);
    }
  },
  {
    path: /^\/veterans$/,
    load: async () => {
      const { loadCharacters } = await import('@/lib/game-data/characters');
      return loadCharacters();
    }
  },
  {
    path: /^\/profile\/(\d+)(?:\/cm)?$/,
    ...profilePreload
  },
  {
    path: /^\/veterans\/(\d+)$/,
    ...profilePreload
  },
  {
    path: /^\/simulator\/(?:race|hp|skills|teams)$/,
    load: async () => {
      const [{ loadCourses }, { loadReleasedCharacters }, { loadSkills }, { loadReplayCourses }] =
        await Promise.all([
          import('@/lib/game-data/racing/courses'),
          import('@/lib/game-data/characters'),
          import('@/lib/game-data/skills/skills'),
          import('@/pages/competitive/race-analysis/replay/replay-course')
        ]);
      return Promise.all([
        loadCourses(),
        loadReleasedCharacters(),
        loadSkills(),
        loadReplayCourses()
      ]);
    }
  }
];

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

const hoverPreloadPatienceMs = 10_000;

async function apiPreloadAllowedOnHover(): Promise<boolean> {
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    ?.saveData;
  if (saveData) return false;
  if (!browserProofPort) return true;

  if (browserProofPort.getCached()) {
    browserProofPort.prime();
    return true;
  }

  // Wait for verification rather than spend the unverified warmup reads, which a sweep across
  // links would exhaust before Turnstile resolves.
  try {
    await browserProofPort.refresh();
    return true;
  } catch {
    return false;
  }
}

async function preloadBackendOnHover(backendLoad: PreloadLoader, route: PreloadRoute) {
  const hoveredAt = Date.now();
  if (!(await apiPreloadAllowedOnHover())) return;

  // A visible challenge can take minutes. The visitor has moved on by then, so skip the burst of stale hovers.
  const hoverIsStale = Date.now() - hoveredAt > hoverPreloadPatienceMs;
  if (!hoverIsStale) await backendLoad(route);
}

function preloadPageData({ pathname, search }: RoutePreloadContext, onHover: boolean): void {
  const query = serializeRouteSearch(search);
  if (query === undefined) return;

  for (const preload of pageDataPreloads) {
    const match = preload.path.exec(pathname);
    if (!match) continue;

    const route = { param: match[1] ?? '', query };
    void preload.load?.(route).catch(() => {});
    if (preload.backendLoad && onHover) {
      void preloadBackendOnHover(preload.backendLoad, route).catch(() => {});
    } else if (preload.backendLoad) {
      void preload.backendLoad(route).catch(() => {});
    }

    return;
  }
}

/** Starts the page's first reads on committed navigation, so they overlap loading its code. */
export function preloadRouteData(context: RoutePreloadContext): void {
  preloadPageData(context, false);
}

/** Starts the page's first reads when a link to it is about to be opened. */
export function preloadRouteOnHover(context: RoutePreloadContext): void {
  preloadPageData(context, true);
}
