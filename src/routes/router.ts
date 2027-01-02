import { createRouter } from 'sv-router';
import { writable } from 'svelte/store';
import type { Component } from 'svelte';
import DeferredPage from './DeferredPage.svelte';
import { pagesAlreadyWarmed, rememberPagesWarmed } from './page-warmup';
import type { RouteSearchInput } from './route-preload';
import { pendingPageRequests, whenPageRequestsIdle } from '@/services/http/page-request';

type PageLoader = () => Promise<{ default: Component }>;
declare module 'sv-router' {
  interface RouteMeta {
    loadPage?: PageLoader;
    records?: boolean;
  }
}

if (typeof location !== 'undefined' && location.pathname !== '/signin') {
  const params = new URLSearchParams(location.search);
  const token = params.get('token');
  if (token && !(location.pathname.startsWith('/companion') && params.has('endpoint')))
    history.replaceState(history.state, '', `/signin?${new URLSearchParams({ token })}`);
}

export const pendingRoute = writable<string | null>(null);

// sv-router scans component source for lazy imports, so keep this loader outside DeferredPage.
export function loadRecordsAccessPage() {
  return import('./RecordsAccessPage.svelte');
}

const loadResearchPage: PageLoader = () => import('@/pages/research-notes/ResearchPage.svelte');
const loadClubDetailsPage: PageLoader = () => import('@/pages/clubs/ClubDetailsPage.svelte');
const loadActivityPage: PageLoader = () => import('@/pages/activity/ActivityPage.svelte');
const loadBoardPage: PageLoader = () => import('@/pages/rankings/records/RecordsPage.svelte');
const loadRunPage: PageLoader = () => import('@/pages/training/RunPage.svelte');
const loadSharedReplayPage: PageLoader = () =>
  import('@/pages/profile/collection/replays/SharedReplayPage.svelte');
const loadSharedCareerRacePage: PageLoader = () =>
  import('@/pages/profile/collection/replays/career-races/SharedCareerRacePage.svelte');
const loadRecordsPage: PageLoader = () => import('@/pages/profile/ProfileRecordsPage.svelte');
const loadSettingsPage: PageLoader = () => import('@/pages/settings/SettingsPage.svelte');
const loadLegacyRedirectPage: PageLoader = () => import('./LegacyRedirectPage.svelte');
// Keep old run links behind the records gate, which checks loader identity.
const loadRunRankingRedirect: PageLoader = () => import('./LegacyRedirectPage.svelte');

const loadLogsPage: PageLoader = () => import('@/pages/logs/LogsPage.svelte');
const loadTrainingPage: PageLoader = () => import('@/pages/training/logs/TrainingLogsPage.svelte');
const recordsPages = new Set<PageLoader>([
  loadLogsPage,
  loadTrainingPage,
  loadBoardPage,
  loadRunRankingRedirect,
  loadRunPage,
  loadSharedReplayPage,
  loadSharedCareerRacePage,
  loadRecordsPage
]);

const pageModules = {
  '/': () => import('@/pages/home/HomePage.svelte'),
  '/competitive/race-analysis': () =>
    import('@/pages/competitive/race-analysis/RaceAnalysisPage.svelte'),
  '/competitive/team-trials': () => import('@/pages/competitive/team-trials/TeamTrialsPage.svelte'),
  '/competitive/cm-data': () => import('@/pages/competitive/CmDataPage.svelte'),
  '/tools/master-data': () => import('@/pages/tools/MasterDataPage.svelte'),
  '/tools/gacha-simulator': () => import('@/pages/tools/GachaSimulatorPage.svelte'),
  '/tools/skill-explorer': () => import('@/pages/tools/SkillExplorerPage.svelte'),
  '/tools/support-cards': loadLegacyRedirectPage,
  '/tools/racecourse-viewer': () => import('@/pages/racecourse/RacecourseViewerPage.svelte'),
  '/research': loadResearchPage,
  '/research/:noteId': loadResearchPage,
  '/database': () => import('@/pages/database/DatabasePage.svelte'),
  '/circles': () => import('@/pages/clubs/ClubsPage.svelte'),
  '/circles/:id/:exportFormat': loadClubDetailsPage,
  '/circles/:id': loadClubDetailsPage,
  '/rankings/runs': loadRunRankingRedirect,
  '/rankings/achievements': loadBoardPage,
  '/rankings': () => import('@/pages/rankings/RankingsPage.svelte'),
  '/activity/:viewerId': loadActivityPage,
  '/activity': loadActivityPage,
  '/timeline': () => import('@/pages/timeline/TimelinePage.svelte'),
  '/tools/statistics': () => import('@/pages/statistics/StatisticsPage.svelte'),
  '/tools/lineage-planner': () => import('@/pages/lineage-planner/LineagePlannerPage.svelte'),
  '/tools/setups': () => import('@/pages/tools/SetupsPage.svelte'),
  '/tools': () => import('@/pages/tools/ToolsPage.svelte'),
  '/privacy-policy': () => import('@/pages/privacy/PrivacyPage.svelte'),
  '/login': () => import('@/pages/auth/LoginPage.svelte'),
  '/signin': () => import('@/pages/auth/AuthCallbackPage.svelte'),
  '/veterans': () => import('@/pages/veterans/VeteransBrowserPage.svelte'),
  '/veterans/:accountId': () => import('@/pages/veterans/ProfileVeteransPage.svelte'),
  '/profile/:accountId/veterans': loadLegacyRedirectPage,
  '/profile/:accountId/cm': loadRecordsPage,
  '/profile/:accountId/loh': loadRecordsPage,
  '/profile/:accountId/events': loadRecordsPage,
  '/profile/:accountId/achievements': loadRecordsPage,
  '/profile/:accountId/missions': loadRecordsPage,
  '/profile/:accountId/titles': loadRecordsPage,
  '/profile/:accountId/collection': loadRecordsPage,
  '/profile/:accountId/supports': loadRecordsPage,
  '/profile/:accountId/scouts': loadRecordsPage,
  '/run/:shareId': loadRunPage,
  '/training/runs/:shareId': loadRunPage,
  '/replays/:shareId': loadSharedReplayPage,
  '/shares/career-races/:setId/:replayId': loadSharedCareerRacePage,
  '/logs': loadLogsPage,
  '/logs/cm/current': loadLogsPage,
  '/logs/loh/current': loadLogsPage,
  '/logs/cm/:accountId/:eventId': loadLogsPage,
  '/logs/loh/:accountId/:eventId': loadLogsPage,
  '/logs/cm': loadLogsPage,
  '/logs/loh': loadLogsPage,
  '/training': loadTrainingPage,
  '/profile/:accountId/run/:runId': loadRunPage,
  '/profile/:accountId/runs': loadRecordsPage,
  '/profile/:accountId/replays': loadRecordsPage,
  '/profile/:accountId': () => import('@/pages/profile/ProfilePage.svelte'),
  '/settings': loadSettingsPage,
  '/auth/connect': loadSettingsPage,
  '/wip': () => import('@/pages/errors/WipPage.svelte'),
  '/team-trials': loadLegacyRedirectPage,
  '/competitive': loadLegacyRedirectPage,
  '/inheritance': loadLegacyRedirectPage,
  '/support-cards': loadLegacyRedirectPage,
  '/shame/:viewerId': loadLegacyRedirectPage,
  '/shame': loadLegacyRedirectPage
} as const;

const PAGE_CODE_BUILD = import.meta.url;

let warmingPages = false;
function warmPageModules(): void {
  if (warmingPages) return;
  warmingPages = true;
  if (import.meta.env.DEV) return;
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData)
    return;
  if (pagesAlreadyWarmed(PAGE_CODE_BUILD)) return;

  let everyPageLoaded = true;
  const pages: Array<() => Promise<unknown>> = [
    ...new Set(Object.values(pageModules).filter((loader) => !recordsPages.has(loader))),
    () => import('@/pages/timeline/TimelineContent.svelte'),
    () => import('@/components/charts/EChartsSurface.svelte')
  ];

  pages.unshift(pageModules['/tools/lineage-planner'], () => import('./route-preload'));
  function next(): void {
    const run = () => {
      if (!document.head) return;
      if (document.hidden) {
        document.addEventListener('visibilitychange', next, { once: true });
        return;
      }

      if (pendingPageRequests) {
        void whenPageRequestsIdle().then(next);
        return;
      }

      const load = pages.shift();
      if (load)
        void Promise.resolve()
          .then(async () => {
            await load();
          })
          .catch(() => {
            everyPageLoaded = false;
          })
          .finally(next);
    };

    if (!pages.length) {
      if (everyPageLoaded) rememberPagesWarmed(PAGE_CODE_BUILD);
      return;
    }

    if ('requestIdleCallback' in window) window.requestIdleCallback(run);
    else setTimeout(run, 100);
  }

  requestAnimationFrame(() => requestAnimationFrame(next));
}

const deferredRoute = (loadPage: PageLoader) =>
  ({ meta: { loadPage, records: recordsPages.has(loadPage) }, '/': DeferredPage }) as const;

const pageRoutes = Object.fromEntries(
  Object.entries(pageModules).map(([path, loadPage]) => [path, deferredRoute(loadPage)])
) as {
  [Path in keyof typeof pageModules]: {
    meta: { loadPage: PageLoader; records: boolean };
    '/': typeof DeferredPage;
  };
};

const productRoutes = {
  hooks: {
    beforeLoad: (context: { pathname: string; search?: RouteSearchInput }) => {
      pendingRoute.set(context.pathname);
      void import('./route-preload')
        .then(({ preloadRouteData }) => preloadRouteData(context))
        .catch(() => {});
    },
    afterLoad: () => {
      pendingRoute.set(null);
      warmPageModules();
      void import('./link-preload')
        .then(({ installLinkPreload }) => installLinkPreload())
        .catch(() => {});
      void import('@/services/resources/resource-cache')
        .then(({ resourceCache }) => resourceCache.revalidate())
        .catch(() => {});
    },
    onError: () => {
      pendingRoute.set(null);
    },
    onPreload: (context: { meta: { loadPage?: PageLoader; records?: boolean } }) => {
      if (context.meta.records) return;

      void context.meta.loadPage?.().catch(() => {});
    }
  },
  ...pageRoutes,
  '*': loadLegacyRedirectPage
} as const;

const uiLabRoute = deferredRoute(() => import('@/pages/ui/UiLabPage.svelte'));
const companionRoute = deferredRoute(() => import('@/pages/companion/CompanionPage.svelte'));

export const router = createRouter({
  ...productRoutes,
  '/ui': uiLabRoute,
  '/ui-lab': uiLabRoute,
  '/simulator': {
    layout: () => import('@/pages/simulator/shell/SimulatorLayout.svelte'),
    '/race': () => import('@/pages/simulator/RaceSimPage.svelte'),
    '/hp': () => import('@/pages/simulator/SimulatorPage.svelte'),
    '/skills': () => import('@/pages/simulator/BuildPage.svelte'),
    '/teams': () => import('@/pages/simulator/TeamComparePage.svelte')
  },
  '/simulator/debug': deferredRoute(() => import('@/pages/simulator/SimulatorDebugPage.svelte')),
  '/companion': companionRoute,
  '/companion/alpha':
    __APP_ENVIRONMENT__ === 'production'
      ? companionRoute
      : deferredRoute(() => import('@/pages/companion/alpha/CompanionAlphaPage.svelte')),
  '/companion/races': {
    ...companionRoute,
    meta: { ...companionRoute.meta, records: true }
  },
  '/companion/:tab': companionRoute,
  '/career-plans/:shareId': deferredRoute(
    () => import('@/pages/companion/career/SharedCareerPlanPage.svelte')
  ),
  '/race-schedules/:shareId': deferredRoute(
    () => import('@/pages/companion/career/SharedRaceSchedulePage.svelte')
  )
});
