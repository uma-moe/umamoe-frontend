import { expect, it } from 'vitest';
import { adSurfaceForRoute, fuseIdForPlacement } from './ad-slots';

it('uses configured publisher IDs for inline placements, aliases and intentionally disabled rails', () => {
  expect(adSurfaceForRoute('clubs')).toBe('leaderboard');
  expect(adSurfaceForRoute('veterans')).toBe('database');
  for (const routeId of [
    'cm-data',
    'race-analysis',
    'skill-explorer',
    'gacha-simulator',
    'master-data',
    'research',
    'racecourse-viewer',
    'race-simulator'
  ])
    expect(adSurfaceForRoute(routeId)).toBe('tools');
  expect(adSurfaceForRoute('login')).toBeNull();
  expect(adSurfaceForRoute('privacy')).toBeNull();
  expect(fuseIdForPlacement('home_content_top')).toBe('home_header');
  expect(fuseIdForPlacement('database_interscroller_1')).toBe('database_incontent_1');
  expect(fuseIdForPlacement('database_interscroller_6')).toBe('database_incontent_7');
  expect(fuseIdForPlacement('timeline_interscroller_1')).toBe('leaderboard_incontent_1');
  expect(fuseIdForPlacement('statistics_content_top')).toBe('stadiumstat_header');
  expect(fuseIdForPlacement('statistics_interscroller_1')).toBe('stadiumstat_incontent_1');
  expect(fuseIdForPlacement('statistics_sticky_vrec_right')).toBe('stadiumstat_sticky_vrec_rhs');
  expect(fuseIdForPlacement('statistics_sticky_vrec_left')).toBe('');
  expect(fuseIdForPlacement('unknown_slot')).toBe('');
});
