import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { demoSkillCatalog, demoSkills, makeDemoTeamTrials } from '../../demo-races';
import {
  buildSessionTeamContext,
  scopeToTeamFocus,
  umaBuildKey
} from '../../sessions/team/session-team-focus';
import { buildUmaRecords } from '../../sessions/umas/session-uma-records';
import {
  buildTeamTrialLeaderboard,
  DEFEAT_TYPE_NAMES,
  effectiveTeamTrialStats,
  filterAndSortTeamTrialUmas,
  SCORE_SLICES
} from './team-trial-leaderboard';
import {
  teamTrialOverviewChart,
  teamTrialTrendChart,
  teamTrialWaterfallChart
} from './team-trial-leaderboard-charts';
import { teamTrialPoints } from './team-trial-points';
import { teamTrialPointsChart } from './team-trial-points-chart';

describe('Team Trials tracker parity with demo and session diagnostics', () => {
  it('builds complete leaderboard, charts, points breakdown, and matching SessionUmaDetails records from demo captures', () => {
    const captures = makeDemoTeamTrials();
    const board = buildTeamTrialLeaderboard(captures, {
      skillCatalog: demoSkillCatalog,
      skillNames: demoSkills
    });

    expect(board).toBeDefined();
    expect(captures).toHaveLength(60);
    expect(board!.matchCount).toBe(12);
    expect(board!.raceCount).toBe(180);
    expect(board!.currentTeamSize).toBe(15);
    expect(board!.umas.some((u) => !u.inCurrentTeam)).toBe(true);
    expect(board!.umas.some((u) => u.switchesDistance)).toBe(true);
    expect(board!.dailyTrend.some((d) => !d.hasAssumed)).toBe(true);
    expect(board!.dailyTrend.some((d) => d.hasAssumed)).toBe(true);

    const teamRows = board!.umas
      .filter((u) => u.inCurrentTeam && Object.keys(u.scoreComponents).length > 0)
      .map((uma) => ({ uma, stats: effectiveTeamTrialStats(uma).stats }));

    const overview = teamTrialOverviewChart({
      team: teamRows,
      hidden: [],
      dark: true,
      compact: false
    });
    expect(overview.rows).toHaveLength(15);
    expect(overview.rows[0]!.stats.avgScore).toBeGreaterThanOrEqual(
      overview.rows.at(-1)!.stats.avgScore
    );

    const trend = teamTrialTrendChart({
      days: board!.dailyTrend,
      dark: false,
      compact: false
    });
    expect(trend.height).toBe(230);

    const pointsData = teamTrialPoints(captures);
    expect(pointsData).toBeDefined();
    expect(pointsData!.teamAverage).toBeGreaterThan(0);

    const pointsChart = teamTrialPointsChart({
      data: pointsData!,
      hidden: [],
      dark: true,
      compact: false
    });
    expect(pointsChart.height).toBeGreaterThan(100);

    const targetUma = board!.umas[0]!;
    const waterfall = teamTrialWaterfallChart({
      uma: targetUma,
      dark: true,
      compact: false
    });
    expect(waterfall.height).toBe(210);

    const teamContext = buildSessionTeamContext(captures);
    const scope = scopeToTeamFocus(teamContext, teamContext.defaultSelection);
    const records = buildUmaRecords(scope.playerRaces, {
      skillNames: demoSkills,
      skillCatalog: demoSkillCatalog
    });

    for (const uma of board!.umas) {
      const match =
        records.find((r) => r.key === umaBuildKey(uma.runner)) ??
        records.find((r) => r.charaKey === uma.key);
      expect(match).toBeDefined();
    }

    const maestroFiltered = filterAndSortTeamTrialUmas(board!.umas, {
      roster: 'all',
      distance: '',
      scenario: '',
      sort: 'avg_score',
      query: 'Swinging Maestro'
    });
    expect(maestroFiltered.length).toBeGreaterThan(0);
  });

  it('exposes all 15 defeat reason names (0..14) and 6 canonical score slices', () => {
    expect(Object.keys(DEFEAT_TYPE_NAMES).map(Number)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14
    ]);
    expect(SCORE_SLICES.map((s) => s.id)).toEqual([
      'position',
      'white_skills',
      'gold_skills',
      'unique_skills',
      'strong_start',
      'bonuses'
    ]);
  });

  it('contains zero code comments in all owned Team Trials UI files', () => {
    const ownedUiFiles = [
      'src/pages/competitive/team-trials/TeamTrialsPage.svelte',
      'src/pages/competitive/team-trials/tracker/TeamTrialsTracker.svelte',
      'src/pages/competitive/team-trials/tracker/TeamTrialsCategoryBreakdown.svelte',
      'src/pages/competitive/team-trials/tracker/TeamTrialsOverviewChart.svelte',
      'src/pages/competitive/team-trials/tracker/TeamTrialsTrendChart.svelte',
      'src/pages/competitive/team-trials/tracker/TeamTrialsRosterTable.svelte',
      'src/pages/competitive/team-trials/tracker/TeamTrialsUmaInspector.svelte',
      'src/pages/competitive/team-trials/tracker/team-trials-tracker.css'
    ];

    for (const relPath of ownedUiFiles) {
      const content = readFileSync(path.resolve(relPath), 'utf8');
      expect(content).not.toMatch(/\/\*|<!--|(^|\s)\/\//m);
    }
  });
});
