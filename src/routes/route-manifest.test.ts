import { describe, expect, it } from 'vitest';
import featureManifest from '../../contracts/features.json';
import { appRoutes, navigationForPath, routeDefinitionForPath } from './route-manifest';

describe('Application route manifest', () => {
  it('uses the versioned feature contract as its single source', () => {
    expect(appRoutes).toHaveLength(featureManifest.features.length);
    expect(appRoutes.map((route) => route.id)).toEqual(
      featureManifest.features.map((feature) => feature.id)
    );
  });

  it('exposes the standalone Veterans destination alongside existing product navigation', () => {
    const navigation = navigationForPath('/database', '', true);
    expect(navigation.main.map((item) => item.id)).toEqual([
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
    ]);
    expect(navigation.mobileMore.map((item) => item.id)).toEqual([
      'veterans',
      'cm-data',
      'team-trials',
      'race-analysis',
      'logs',
      'simulator',
      'tools',
      'timeline',
      'research'
    ]);
    expect(navigation.main.find((item) => item.id === 'database')?.current).toBe(true);
    expect(navigation.main.some((item) => item.id === 'statistics')).toBe(false);
    expect(navigation.main.some((item) => item.id === 'lineage-planner')).toBe(false);
    expect(
      appRoutes.filter((route) => route.source === 'hakuraku').map((route) => route.id)
    ).toEqual(['race-analysis', 'cm-data', 'master-data', 'research']);
  });

  it('keeps records out of navigation until the server confirms access', () => {
    const { main, mobileMore } = navigationForPath('/rankings');
    expect(main.some((item) => item.id === 'logs')).toBe(false);
    expect(mobileMore.some((item) => item.id === 'logs')).toBe(false);
    const rankings = main.find((item) => item.id === 'rankings');
    expect(rankings?.children).toEqual([]);
    expect(rankings?.href).toBe('/rankings');
  });

  it('keeps the Logs destination active across events, training reports and comparisons', () => {
    for (const path of [
      '/logs',
      '/logs/cm',
      '/logs/loh',
      '/training',
      '/run/first',
      '/training/runs/first',
      '/rankings/runs'
    ]) {
      const current = navigationForPath(path, '', true).main.filter((item) => item.current);
      expect(current.map((item) => item.href)).toEqual(['/logs']);
    }
  });

  it('leads with achievement rankings and keeps fan rankings available', () => {
    const rankings = navigationForPath('/rankings', '', true).main.find(
      (item) => item.id === 'rankings'
    );

    expect(rankings?.expanded).toBe(true);
    expect(rankings?.href).toBe('/rankings/achievements');
    expect(rankings?.groupOnly).toBe(true);
    expect(rankings?.children?.map((link) => link.href)).toEqual([
      '/rankings/achievements',
      '/rankings/achievements?category=titles',
      '/rankings/achievements?category=trophies',
      '/rankings/achievements?category=completionists',
      '/rankings'
    ]);
    expect(rankings?.children?.filter((link) => link.current).map((link) => link.id)).toEqual([
      'fans'
    ]);
  });

  it.each([
    ['', 'awards'],
    ['?category=titles&page=2', 'titles'],
    ['?page=2&category=trophies', 'trophies'],
    ['?category=completionists', 'completionists'],
    ['?category=unknown', 'awards']
  ])('marks the active achievement board for %s', (search, expected) => {
    const navigation = navigationForPath('/rankings/achievements', search, true);
    const rankings = navigation.main.find((item) => item.id === 'rankings');
    const active = rankings?.children?.filter((link) => link.current);

    expect(active?.map((item) => item.id)).toEqual([expected]);
  });

  it('assigns only the two approved page widths', () => {
    expect(new Set(appRoutes.map((route) => route.width))).toEqual(new Set(['normal', 'wide']));
    expect(routeDefinitionForPath('/tools')?.width).toBe('normal');
    expect(routeDefinitionForPath('/database')?.width).toBe('wide');
  });

  it('groups tools and highlights the selected Timeline tab, including history URLs', () => {
    const tools = navigationForPath('/tools/lineage-planner').main.find(
      (item) => item.id === 'tools'
    )!;

    expect(tools.children?.map((child) => child.href)).toEqual([
      '/tools/lineage-planner',
      '/tools/setups',
      '/timeline?tab=carat-planner',
      '/tools/gacha-simulator',
      '/tools/statistics',
      '/tools/master-data',
      '/tools/racecourse-viewer'
    ]);
    expect(tools.children?.map((child) => child.badge)).toEqual([
      undefined,
      'New',
      'Updated',
      'New',
      undefined,
      undefined,
      'New'
    ]);
    expect(tools.expanded).toBe(true);
    expect(tools.children?.filter((child) => child.current).map((child) => child.id)).toEqual([
      'lineage-planner'
    ]);
    for (const search of ['', '?tab=timeline', '?tab=carat-planner&banner=example']) {
      const timeline = navigationForPath('/timeline', search).main.find(
        (item) => item.id === 'timeline'
      )!;

      expect(timeline.children?.filter((child) => child.current).map((child) => child.id)).toEqual([
        search.includes('carat-planner') ? 'carat-planner' : 'events'
      ]);
    }
  });

  it('lists CM Data, Team Trials, and Race Analysis as their own entries and keeps Research separate', () => {
    const navigation = navigationForPath('/competitive/cm-data').main;
    const cmData = navigation.find((item) => item.id === 'cm-data')!;
    const teamTrials = navigation.find((item) => item.id === 'team-trials')!;
    const raceAnalysis = navigation.find((item) => item.id === 'race-analysis')!;

    expect(cmData.current).toBe(true);
    expect(teamTrials.current).toBe(false);
    expect(raceAnalysis.current).toBe(false);
    expect(cmData.children).toEqual([]);
    expect(teamTrials.children).toEqual([]);
    expect(raceAnalysis.children).toEqual([]);
    expect([cmData.badge, teamTrials.badge, raceAnalysis.badge]).toEqual([
      'Updated',
      'New',
      'Updated'
    ]);
    expect(navigation.some((item) => item.id === 'competitive')).toBe(false);
    expect(routeDefinitionForPath('/competitive')).toBeUndefined();
    expect(routeDefinitionForPath('/competitive/team-trials')?.id).toBe('team-trials');
    expect(routeDefinitionForPath('/research/spot-struggle')?.id).toBe('research');
  });

  it('tags what the December release changed and retires the tags of the release before', () => {
    const navigation = navigationForPath('/timeline', '?tab=carat-planner').main;
    const timeline = navigation.find((item) => item.id === 'timeline');
    const tagOf = (id: string) => navigation.find((item) => item.id === id)?.badge;

    expect(timeline?.badge).toBe('Updated');
    expect(timeline?.children?.map((item) => [item.id, item.badge])).toEqual([
      ['events', undefined],
      ['carat-planner', 'Updated']
    ]);
    expect(tagOf('database')).toBeUndefined();
    expect(tagOf('research')).toBeUndefined();
  });

  it.each([
    ['/simulator/race', 'race-simulator'],
    ['/simulator/hp', 'hp-calculator'],
    ['/simulator/skills', 'build-optimizer'],
    ['/simulator/teams', 'team-compare'],
    ['/tools/skill-explorer', 'skill-explorer']
  ])('keeps %s selected under Simulator', (path, id) => {
    const navigation = navigationForPath(path).main;
    const simulator = navigation.find((item) => item.id === 'simulator');
    const tools = navigation.find((item) => item.id === 'tools');

    expect(simulator?.current).toBe(true);
    expect(simulator?.expanded).toBe(true);
    expect(simulator?.children?.filter((child) => child.current).map((child) => child.id)).toEqual([
      id
    ]);
    expect(tools?.current).toBe(false);
    expect(tools?.expanded).toBe(false);
    expect(routeDefinitionForPath(path)?.id).toBe(id);
  });

  it('groups the simulator pages without a page for the section itself', () => {
    const simulator = navigationForPath('/database').main.find((item) => item.id === 'simulator')!;

    expect(simulator.groupOnly).toBe(true);
    expect(simulator.badge).toBe('New');
    expect(simulator.expanded).toBe(false);
    expect(simulator.children?.map((child) => child.href)).toEqual([
      '/simulator/race',
      '/simulator/hp',
      '/simulator/skills',
      '/simulator/teams',
      '/tools/skill-explorer'
    ]);
    expect(simulator.children?.map((child) => child.badge)).toEqual([
      'Updated',
      'Updated',
      undefined,
      'New',
      'Beta'
    ]);
  });

  it('excludes the support card tierlist from all product routes and navigation', () => {
    const navigation = navigationForPath('/');

    expect(appRoutes.some((route) => route.path === '/tierlist')).toBe(false);
    expect(navigation.main.some((item) => item.id === 'tierlist')).toBe(false);
    expect(navigation.mobileMore.some((item) => item.id === 'tierlist')).toBe(false);
  });
});
