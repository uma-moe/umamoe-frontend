import type { IconName } from '@/components/icon-types';
import type { NavigationItem, NavigationSubItem } from '@/components/navigation/navigation-types';
import type { PageWidth } from '@/layouts/breakpoints';
import featureManifest from '../../contracts/features.json';
import { awardsPath, currentRanking, rankingLinks } from './ranking-links';
import { toolLinks } from './tool-links';

export type RouteGroup = 'main' | 'community' | 'competitive' | 'research' | 'tools' | 'system';

export const navigationBadges: Readonly<Record<string, 'New' | 'Updated' | 'Beta' | undefined>> = {
  '/competitive/cm-data': 'Updated',
  '/competitive/team-trials': 'New',
  '/competitive/race-analysis': 'Updated',
  '/simulator': 'New',
  '/simulator/race': 'Updated',
  '/simulator/hp': 'Updated',
  '/simulator/teams': 'New',
  '/tools/skill-explorer': 'Beta',
  '/tools': 'New',
  '/tools/setups': 'New',
  '/tools/gacha-simulator': 'New',
  '/tools/racecourse-viewer': 'New',
  '/timeline': 'Updated',
  '/timeline?tab=carat-planner': 'Updated'
};

export interface AppRouteDefinition {
  id: string;
  path: string;
  title: string;
  description: string;
  icon: IconName;
  group: RouteGroup;
  width: PageWidth;
  navigation: 'primary' | 'secondary' | 'hidden';
  source: 'moe' | 'hakuraku' | 'merged';
  adSurface: string | null;
}

export const appRoutes: readonly AppRouteDefinition[] = featureManifest.features.map((feature) => ({
  id: feature.id,
  path: feature.path,
  title: feature.title,
  description: feature.description,
  icon: feature.icon as IconName,
  group: feature.group as RouteGroup,
  width: feature.width as PageWidth,
  navigation: feature.navigation as AppRouteDefinition['navigation'],
  source: feature.source as AppRouteDefinition['source'],
  adSurface: feature.adSurface
}));

function pathMatches(routePath: string, pathname: string): boolean {
  if (routePath === '/') return pathname === '/';
  return pathname === routePath || pathname.startsWith(`${routePath}/`);
}

export function routeDefinitionForPath(pathname: string): AppRouteDefinition | undefined {
  if (pathname.startsWith('/run/')) return appRoutes.find((route) => route.id === 'training');

  return [...appRoutes]
    .sort((left, right) => right.path.length - left.path.length)
    .find((definition) => pathMatches(definition.path, pathname));
}

function directItem(definition: AppRouteDefinition, pathname: string): NavigationItem {
  return {
    id: definition.id,
    label: definition.title,
    href: definition.path,
    icon: definition.icon,
    badge: navigationBadges[definition.path],
    current: pathMatches(definition.path, pathname)
  };
}

function routesByIds(ids: readonly string[]): AppRouteDefinition[] {
  return ids.flatMap((id) => {
    const route = appRoutes.find((candidate) => candidate.id === id);
    return route ? [route] : [];
  });
}

const mainRouteIds = [
  'database',
  'veterans',
  'cm-data',
  'team-trials',
  'race-analysis',
  'logs',
  'simulator',
  'tools',
  'timeline',
  'clubs',
  'rankings',
  'activity',
  'research'
] as const;

const simulatorPageIds = [
  'race-simulator',
  'hp-calculator',
  'build-optimizer',
  'team-compare',
  'skill-explorer'
] as const;

function sectionPages(
  sectionId: string,
  {
    pathname,
    search,
    planner
  }: { pathname: string; search: URLSearchParams; planner: NavigationSubItem }
): NavigationSubItem[] {
  if (sectionId === 'simulator') {
    return routesByIds(simulatorPageIds).map((page) => directItem(page, pathname));
  }

  if (sectionId === 'rankings') {
    const current = currentRanking(pathname, search);

    return rankingLinks.map((link) => ({ ...link, current: link.id === current }));
  }

  if (sectionId === 'tools') {
    return toolLinks.map((tool) => {
      if (tool.id === 'carat-planner') return planner;

      return {
        id: tool.id,
        label: tool.title,
        href: tool.href,
        badge: navigationBadges[tool.href],
        current: pathMatches(tool.href, pathname)
      };
    });
  }

  return [];
}

export function navigationForPath(
  pathname: string,
  search = '',
  recordsAccess = false
): { main: NavigationItem[]; mobileMore: NavigationItem[] } {
  const params = new URLSearchParams(search);
  const plannerActive = pathname === '/timeline' && params.get('tab') === 'carat-planner';

  const plannerHref = '/timeline?tab=carat-planner';
  const planner: NavigationSubItem = {
    id: 'carat-planner',
    label: 'Carat Planner',
    href: plannerHref,
    current: plannerActive,
    badge: navigationBadges[plannerHref]
  };

  const training =
    pathname.startsWith('/run/') ||
    pathMatches('/training', pathname) ||
    pathname === '/rankings/runs';
  const context = { pathname, search: params, planner };
  const main = routesByIds(mainRouteIds)
    .filter((route) => recordsAccess || route.id !== 'logs')
    .map((route) => {
      const item = directItem(route, pathname);
      if (route.id === 'logs' && training) item.current = true;

      const awardsAvailable = recordsAccess && route.id === 'rankings';
      if (awardsAvailable) item.href = awardsPath;

      const children =
        !recordsAccess && route.id === 'rankings' ? [] : sectionPages(route.id, context);

      if (children.length > 0) {
        item.current = pathname === route.path || children.some((child) => child.current);
      }

      if (route.id === 'timeline')
        children.push(
          {
            id: 'events',
            label: 'Events',
            href: '/timeline?tab=timeline',
            current: item.current && !plannerActive
          },
          planner
        );

      return {
        ...item,
        children,
        groupOnly: route.id === 'simulator' || awardsAvailable,
        expanded: item.current && children.length > 0
      };
    });

  const mobilePrimaryIds = new Set<string>(mobilePrimaryRouteIds);
  const mobileMore = main.filter((item) => !mobilePrimaryIds.has(item.id));
  return { main, mobileMore };
}

export const mobilePrimaryRouteIds = ['database', 'clubs', 'rankings', 'activity'] as const;
