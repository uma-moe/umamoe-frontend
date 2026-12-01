import { createRouter } from 'sv-router';
import { writable } from 'svelte/store';
import type { Component } from 'svelte';
import DeferredPage from './DeferredPage.svelte';
import TimelinePage from '@/pages/timeline/TimelinePage.svelte';
import LegacyRedirectPage from './LegacyRedirectPage.svelte';
import { pagesAlreadyWarmed, rememberPagesWarmed } from './page-warmup';
import type { RouteSearchInput } from './route-preload';
import { pendingPageRequests, whenPageRequestsIdle } from '@/services/http/page-request';

type PageLoader = () => Promise<{ default: Component }>;
declare module 'sv-router' {
  interface RouteMeta {
    loadPage?: PageLoader;
  }
}

// Angular accepts backend OAuth redirects on any page, including /?token=….
// Route those through the same callback before the router reads the initial URL.
if (typeof location !== 'undefined' && location.pathname !== '/signin') {
  const token = new URLSearchParams(location.search).get('token');
  if (token) history.replaceState(history.state, '', `/signin?${new URLSearchParams({ token })}`);
}

export const pendingRoute = writable<string | null>(null);

// Public URLs stay stable; each page owns its lazy-loaded implementation.
const pageModules = {
  '/': () => import('@/pages/home/HomePage.svelte'),
  '/competitive/race-analysis': () =>
    import('@/pages/competitive/race-analysis/RaceAnalysisPage.svelte'),
  '/competitive/cm-data': () => import('@/pages/competitive/CmDataPage.svelte'),
  '/tools/master-data': () => import('@/pages/tools/MasterDataPage.svelte'),
  '/tools/gacha-simulator': () => import('@/pages/tools/GachaSimulatorPage.svelte'),
  '/tools/skill-explorer': () => import('@/pages/tools/SkillExplorerPage.svelte'),
  '/tools/racecourse-viewer': () => import('@/pages/racecourse/RacecourseViewerPage.svelte'),
  '/research': () => import('@/pages/research-notes/ResearchPage.svelte'),
  '/research/:noteId': () => import('@/pages/research-notes/ResearchPage.svelte'),
  '/database': () => import('@/pages/database/DatabasePage.svelte'),
  '/circles': () => import('@/pages/clubs/ClubsPage.svelte'),
  '/circles/:id/:exportFormat': () => import('@/pages/clubs/ClubDetailsPage.svelte'),
  '/circles/:id': () => import('@/pages/clubs/ClubDetailsPage.svelte'),
  '/rankings': () => import('@/pages/rankings/RankingsPage.svelte'),
  '/activity/:viewerId': () => import('@/pages/activity/ActivityPage.svelte'),
  '/activity': () => import('@/pages/activity/ActivityPage.svelte'),
  '/tools/statistics': () => import('@/pages/statistics/StatisticsPage.svelte'),
  '/tools/lineage-planner': () => import('@/pages/lineage-planner/LineagePlannerPage.svelte'),
  '/tools': () => import('@/pages/tools/ToolsPage.svelte'),
  '/privacy-policy': () => import('@/pages/privacy/PrivacyPage.svelte'),
  '/login': () => import('@/pages/auth/LoginPage.svelte'),
  '/signin': () => import('@/pages/auth/AuthCallbackPage.svelte'),
  '/veterans': () => import('@/pages/veterans/VeteransBrowserPage.svelte'),
  '/veterans/:accountId': () => import('@/pages/veterans/ProfileVeteransPage.svelte'),
  '/profile/:accountId/veterans': () => import('./LegacyRedirectPage.svelte'),
  '/profile/:accountId/cm': () => import('@/pages/profile/cm-logs/CmLogsPage.svelte'),
  '/profile/:accountId/achievements': () => import('@/pages/profile/ProfilePlaceholderPage.svelte'),
  '/profile/:accountId/titles': () => import('@/pages/profile/ProfilePlaceholderPage.svelte'),
  '/profile/:accountId': () => import('@/pages/profile/ProfilePage.svelte'),
  '/settings': () => import('@/pages/settings/SettingsPage.svelte'),
  // The backend returns finished login connects here with ?success= or ?error=.
  '/auth/connect': () => import('@/pages/settings/SettingsPage.svelte'),
  '/wip': () => import('@/pages/errors/WipPage.svelte'),
  '/competitive': () => import('./LegacyRedirectPage.svelte'),
  '/inheritance': () => import('./LegacyRedirectPage.svelte'),
  '/support-cards': () => import('./LegacyRedirectPage.svelte'),
  '/shame/:viewerId': () => import('./LegacyRedirectPage.svelte'),
  '/shame': () => import('./LegacyRedirectPage.svelte')
} as const;

/** This chunk names every page chunk by its hash, so its own address changes whenever any page's code does. */
const PAGE_CODE_BUILD = import.meta.url;

let warmingPages = false;
function warmPageModules(): void {
  if (warmingPages) return;
  warmingPages = true;
  // The dev server sends every module on its own and uncached, so warming all pages there is thousands of requests.
  if (import.meta.env.DEV) return;
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData)
    return;
  // Once per build is enough: afterwards the HTTP cache has every page, and opening one reads it from there.
  if (pagesAlreadyWarmed(PAGE_CODE_BUILD)) return;

  let everyPageLoaded = true;
  // Import code only, not page data. Native modules and hashed HTTP assets are
  // reused on navigation; one import per idle turn keeps startup/input first.
  const pages: Array<() => Promise<unknown>> = [
    ...Object.values(pageModules),
    () => import('@/pages/timeline/TimelineContent.svelte'),
    // Most data pages draw charts, whose renderer otherwise loads only once one scrolls near.
    () => import('@/components/charts/EChartsSurface.svelte')
  ];

  // The planner shares its pickers with Database and Veterans; route-preload warms beforeLoad helpers.
  pages.unshift(pageModules['/tools/lineage-planner'], () => import('./route-preload'));
  function next(): void {
    const run = () => {
      if (!document.head) return;
      if (document.hidden) {
        document.addEventListener('visibilitychange', next, { once: true });
        return;
      }

      // An idle CPU can still have critical data or page code in flight.
      if (pendingPageRequests) {
        void whenPageRequestsIdle().then(next);
        return;
      }

      const load = pages.shift();
      // Vite's CSS preloader can throw before returning the import promise.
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
      // A page that failed to load is still missing, so the next page load tries the whole set again.
      if (everyPageLoaded) rememberPagesWarmed(PAGE_CODE_BUILD);
      return;
    }

    if ('requestIdleCallback' in window) window.requestIdleCallback(run);
    else setTimeout(run, 100);
  }

  requestAnimationFrame(() => requestAnimationFrame(next));
}

// The router commits the URL and frame without fetching page code. It resolves inside
// DeferredPage, so an uncached chunk cannot hold the old route on screen.
const pageRoutes = Object.fromEntries(
  Object.entries(pageModules).map(([path, loadPage]) => [
    path,
    {
      meta: { loadPage },
      '/': DeferredPage
    }
  ])
) as {
  [Path in keyof typeof pageModules]: { meta: { loadPage: PageLoader }; '/': typeof DeferredPage };
};

// sv-router detects lazy routes by searching the function body for import().
// Timeline is eager; its nested content imports must not be mistaken for a loader.
const TimelineRoute: typeof TimelinePage = (anchor, props) => TimelinePage(anchor, props);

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
    // Page data is preloaded by link-preload, which sees the link's query string (sv-router drops it here).
    onPreload: (context: { meta: { loadPage?: PageLoader } }) => {
      void context.meta.loadPage?.().catch(() => {});
    }
  },
  ...pageRoutes,
  '/timeline': TimelineRoute,
  '*': LegacyRedirectPage
} as const;

// The gallery is available by direct URL only and stays out of the initial
// bundle; the simulator debug view sits beside the product page the same way.
// None of these are in the feature manifest, so none appear in navigation.
export const router = createRouter({
  ...productRoutes,
  '/ui': { meta: { loadPage: () => import('@/pages/ui/UiLabPage.svelte') }, '/': DeferredPage },
  '/ui-lab': { meta: { loadPage: () => import('@/pages/ui/UiLabPage.svelte') }, '/': DeferredPage },
  // The simulator tabs share one layout, so the heading and tabs stay while the tab below changes. Each tab's code
  // loads before the switch; the layout warms all three, so switching shows the next tab at once.
  '/simulator': {
    layout: () => import('@/pages/simulator/shell/SimulatorLayout.svelte'),
    '/race': () => import('@/pages/simulator/RaceSimPage.svelte'),
    '/hp': () => import('@/pages/simulator/SimulatorPage.svelte'),
    '/skills': () => import('@/pages/simulator/BuildPage.svelte'),
    '/teams': () => import('@/pages/simulator/TeamComparePage.svelte')
  },
  '/simulator/debug': {
    meta: { loadPage: () => import('@/pages/simulator/SimulatorDebugPage.svelte') },
    '/': DeferredPage
  },
  '/companion': {
    meta: { loadPage: () => import('@/pages/companion/CompanionPage.svelte') },
    '/': DeferredPage
  },
  '/companion/setup': {
    meta: { loadPage: () => import('@/pages/companion/CompanionPage.svelte') },
    '/': DeferredPage
  },
  '/companion/sync': {
    meta: { loadPage: () => import('@/pages/companion/CompanionPage.svelte') },
    '/': DeferredPage
  },
  '/companion/runs': {
    meta: { loadPage: () => import('@/pages/companion/CompanionPage.svelte') },
    '/': DeferredPage
  }
});
