import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { expect, test, type Page } from './fixtures/test';
import { mockOwnerProfile } from './fixtures/api';

const DEFEAT_TYPE_NAMES: Readonly<Record<number, string>> = {
  0: 'Null',
  1: 'Win',
  2: 'Lose',
  3: 'RunningStyleMany',
  4: 'Temptation',
  5: 'GutsOrder',
  6: 'Stamina',
  7: 'LastSpurtFalse',
  8: 'LastSpurtTargetSpeedDec',
  9: 'PassiveSkillNum',
  10: 'BlockFrontTime',
  11: 'Speed',
  12: 'ProperDistance',
  13: 'ProperGround',
  14: 'Motivation'
};

const archive = join(homedir(), 'Documents', 'uma-moe');
const REAL_TT_PATH = join(archive, 'team-trials', 'TT-20261209_104334_531.json');
const REAL_VETERANS_PATH = join(archive, 'veterans', 'veterans.json');
const realTtBuffer = readFileSync(REAL_TT_PATH);
const realVeteransEnvelope = JSON.parse(readFileSync(REAL_VETERANS_PATH, 'utf8')) as {
  payload?: { veterans?: unknown[] };
};
const realVeterans = realVeteransEnvelope.payload?.veterans ?? [];
const replayCourses = JSON.parse(
  gunzipSync(readFileSync('tests/e2e/fixtures/replay-courses.json.gz')).toString()
) as Record<string, unknown>;

async function stubReplayCourses(page: Page) {
  for (const [name, json] of Object.entries(replayCourses)) {
    await page.route(`**/resources/**/${name}.json*`, (route) => route.fulfill({ json }));
  }
}

async function blockCompanionDiscovery(page: Page) {
  await page.route('http://127.0.0.1:4242*/**', (route) =>
    route.fulfill({ status: 503, json: { error: 'Companion unavailable' } })
  );
}

async function mockCompanionWithRealMatch(page: Page, includeVeterans = false) {
  await page.route('http://127.0.0.1:4242*/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.port !== '42420') {
      await route.fulfill({ status: 503, json: { error: 'Companion unavailable' } });
      return;
    }
    if (includeVeterans && url.pathname === '/api/veterans') {
      await route.fulfill({
        status: 200,
        json: { veterans: realVeterans }
      });
      return;
    }
    if (url.pathname === '/api/team-trials') {
      await route.fulfill({
        json: {
          matches: [
            {
              fileName: 'TT-20261209_104334_531.json',
              sizeBytes: realTtBuffer.length,
              modifiedAtMs: 1765277014531
            }
          ]
        }
      });
      return;
    }
    if (url.pathname === '/api/team-trials/TT-20261209_104334_531.json') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: realTtBuffer
      });
      return;
    }
    await route.fulfill({ status: 404, json: { error: 'Not found' } });
  });
}

async function loadDemoOnTeamTrials(page: Page) {
  const button = page.getByRole('button', { name: 'Load demo', exact: true }).first();
  await expect(button).toBeVisible({ timeout: 15_000 });
  await button.click();
}

test.describe('Team Trials R1 Race Analysis cleanup and funneling', () => {
  test('removes TT controls and Points tab from Race Analysis while keeping CM analysis working', async ({
    page
  }) => {
    await stubReplayCourses(page);
    await blockCompanionDiscovery(page);

    await page.goto('/competitive/race-analysis');
    await expect(page.getByRole('heading', { name: 'Race Analysis', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Sync from Companion/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Load from Companion/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Try Team Trials demo/i })).toHaveCount(0);

    await page.getByRole('button', { name: 'Try 24 demo races', exact: true }).click();
    const tabs = page.getByRole('tablist', { name: 'Session analysis views', exact: true });
    await expect(tabs).toBeVisible();
    await expect(tabs.getByRole('tab', { name: 'Your Umas', exact: true })).toBeVisible();
    await expect(tabs.getByRole('tab', { name: 'Field', exact: true })).toBeVisible();
    await expect(tabs.getByRole('tab', { name: 'Skills', exact: true })).toBeVisible();
    await expect(tabs.getByRole('tab', { name: 'Points', exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Add race files', exact: true }).click();
    const uploadDialog = page.getByRole('dialog', { name: 'Add race files', exact: true });
    await expect(uploadDialog).toBeVisible();
    await expect(uploadDialog.getByRole('button', { name: /Try Team Trials demo/i })).toHaveCount(
      0
    );
  });

  test('funnels uploaded TT capture from Race Analysis to /competitive/team-trials and loads the match', async ({
    page
  }) => {
    await stubReplayCourses(page);
    await blockCompanionDiscovery(page);

    await page.goto('/competitive/race-analysis');
    await page.locator('#race-upload').setInputFiles({
      name: 'TT-20261209_104334_531.json',
      mimeType: 'application/json',
      buffer: realTtBuffer
    });

    await expect(page.getByText('Team Trials replay detected', { exact: true })).toBeVisible();
    const openLink = page.getByRole('link', { name: 'Open Team Trials', exact: true });
    await expect(openLink).toHaveAttribute('href', '/competitive/team-trials');

    await openLink.click();
    await expect(page).toHaveURL(/\/competitive\/team-trials$/);
    await expect(page.getByText('1 match (5 races) from uploaded files')).toBeVisible();

    const kpis = page.getByRole('region', { name: 'Team Trials summary', exact: true });
    await expect(kpis).toContainText('1 / 5');
    await expect(kpis).toContainText('15 Umas tracked');
    await expect(kpis).toContainText('60%');
    await expect(kpis).toContainText('3 of 5 rounds');
  });

  test('exposes /competitive/team-trials navigation, /team-trials redirect, and companion links', async ({
    page
  }, info) => {
    await blockCompanionDiscovery(page);
    await mockOwnerProfile(page, []);
    await page.route('**/api/v4/companion/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.includes('/tt/cutoffs')) {
        return route.fulfill({
          json: {
            region: 'global',
            term_id: null,
            estimated_total_players: null,
            classes: [],
            history: []
          }
        });
      }
      if (path.includes('/tt/volume')) {
        return route.fulfill({ json: { region: 'global', terms: [] } });
      }
      if (path.includes('/analytics')) {
        return route.fulfill({ json: { account_id: '123456789012', manual: [], independent: [] } });
      }
      return route.fulfill({ json: { runs: [], replays: [], sessions: [] } });
    });
    await page.addInitScript(() => localStorage.setItem('auth_token', 'tt-companion-token'));

    await page.goto('/team-trials');
    await expect(page).toHaveURL(/\/competitive\/team-trials$/);
    await expect(page.getByRole('heading', { name: 'Team Trials', exact: true })).toBeVisible({
      timeout: 15_000
    });

    if (info.project.name.startsWith('mobile-')) {
      const moreButton = page.getByRole('button', { name: /Open navigation/i }).first();
      if (await moreButton.isVisible()) {
        await moreButton.click();
      }
      await expect(
        page
          .getByRole('navigation', { name: 'Mobile navigation', exact: true })
          .locator('a[href="/competitive/team-trials"]')
      ).toBeVisible();
    } else {
      await expect(
        page
          .getByRole('navigation', { name: 'Main navigation', exact: true })
          .locator('a[href="/competitive/team-trials"]')
      ).toBeVisible();
    }

    await page.goto('/companion/settings');
    await page.getByRole('button', { name: 'More uma.moe tools', exact: true }).click();
    await expect(
      page
        .getByRole('region', { name: 'uma.moe integrations', exact: true })
        .locator('a[href="/competitive/team-trials"]')
    ).toBeVisible({ timeout: 15_000 });

    await page.goto('/companion/runs');
    await expect(
      page.getByRole('link', { name: 'Open Team Trials Tracker & Optimizer', exact: true })
    ).toHaveAttribute('href', '/competitive/team-trials', { timeout: 15_000 });
  });
});

test.describe('Team Trials R2 Tachyon parity and responsive design', () => {
  test('renders full Tachyon tracking analytics, filters, Uma inspector, and embedded replay from demo dataset', async ({
    page
  }, info) => {
    test.skip(
      info.project.name !== 'chromium',
      'Full desktop chart and DataTable interaction check runs on desktop chromium'
    );
    await stubReplayCourses(page);
    await blockCompanionDiscovery(page);

    await page.goto('/competitive/team-trials');
    await loadDemoOnTeamTrials(page);

    await expect(page.getByText('Demo dataset, 12 matches (60 races)')).toBeVisible();

    const kpis = page.getByRole('region', { name: 'Team Trials summary', exact: true });
    await expect(kpis).toContainText('Matches & Races');
    await expect(kpis).toContainText('Team Win Rate');
    await expect(kpis).toContainText('Individual Top-1 / Top-3');
    await expect(kpis).toContainText('Latest Match & Current Team Avg');

    const overviewPanel = page.locator('.tt-overview-panel');
    await expect(
      overviewPanel.getByRole('heading', { name: 'Current team score', exact: true })
    ).toBeVisible();
    await expect(overviewPanel.locator('.chart-host svg').first()).toBeVisible();

    const sliceGroup = overviewPanel.getByRole('group', {
      name: 'Shown score slices',
      exact: true
    });
    for (const label of ['Position', 'White', 'Gold', 'Unique', 'Strong Start', 'Bonuses']) {
      await expect(sliceGroup.getByRole('checkbox', { name: label, exact: true })).toBeChecked();
    }
    await sliceGroup.getByRole('checkbox', { name: 'Position', exact: true }).uncheck();
    await expect(
      sliceGroup.getByRole('checkbox', { name: 'Position', exact: true })
    ).not.toBeChecked();
    await sliceGroup.getByRole('checkbox', { name: 'Position', exact: true }).check();

    const breakdownGroup = overviewPanel.getByRole('radiogroup', {
      name: 'Breakdown mode',
      exact: true
    });
    await breakdownGroup.getByRole('radio', { name: /Base vs bonuses/i }).click();
    await expect(
      overviewPanel.getByRole('heading', { name: 'Point breakdown by bonus', exact: true })
    ).toBeVisible();
    await expect(
      overviewPanel.getByRole('group', { name: 'Shown point sources', exact: true })
    ).toContainText('Opponent rating bonus');
    await breakdownGroup.getByRole('radio', { name: /Skill rarities/i }).click();

    const trendPanel = page.locator('.tt-trend-panel');
    await expect(
      trendPanel.getByRole('heading', { name: 'Daily score trend', exact: true })
    ).toBeVisible();
    await expect(trendPanel.getByText('Capture timestamp', { exact: true })).toBeVisible();
    await expect(trendPanel.getByText('Assumed from file time', { exact: true })).toBeVisible();
    await expect(trendPanel.locator('.chart-host svg').first()).toBeVisible();

    const rosterSection = page.getByRole('region', { name: 'Roster performance', exact: true });
    await expect(rosterSection).toContainText('18 Umas');

    const searchBox = rosterSection.getByRole('searchbox', { name: 'Search', exact: true });
    await searchBox.fill('Swinging Maestro');
    await expect(rosterSection).not.toContainText('No Umas match these filters');
    await searchBox.fill('Special Week');
    await expect(rosterSection).toContainText('1 of 18 Umas');

    await rosterSection.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(rosterSection).toContainText('18 Umas');

    await rosterSection
      .getByRole('radiogroup', { name: 'Roster filter', exact: true })
      .getByRole('radio', { name: /Bench/i })
      .click();
    await expect(rosterSection).toContainText('3 of 18 Umas');
    await rosterSection
      .getByRole('radiogroup', { name: 'Roster filter', exact: true })
      .getByRole('radio', { name: /All Umas/i })
      .click();

    await rosterSection.getByRole('combobox', { name: 'Sort', exact: true }).click();
    await page.getByRole('option', { name: 'Consistency (CV%)', exact: true }).click();
    await rosterSection
      .getByRole('radiogroup', { name: 'Roster view mode', exact: true })
      .getByRole('radio', { name: /Detailed Grid/i })
      .click();
    await expect(rosterSection.locator('.tt-grid-card')).toHaveCount(18);
    await rosterSection
      .getByRole('radiogroup', { name: 'Roster view mode', exact: true })
      .getByRole('radio', { name: /^Table$/i })
      .click();

    await rosterSection
      .locator('.tt-uma-trigger')
      .filter({ hasText: 'Special Week' })
      .first()
      .click();

    const inspector = rosterSection.locator('.tt-inspector').first();
    await expect(inspector).toBeVisible();

    const statStrip = inspector
      .getByRole('definition')
      .or(inspector.locator('dl[aria-label="Score statistics"]'));
    const statsDl = inspector.locator('dl[aria-label="Score statistics"]');
    for (const label of [
      'Avg',
      'Median',
      'Stdev',
      'CV%',
      'P25-P75',
      'Range',
      'Avg finish',
      'Best finish'
    ]) {
      await expect(statsDl).toContainText(label);
    }

    await expect(inspector.getByText('Per-distance breakdown', { exact: true })).toBeVisible();
    const skillChips = inspector.locator('.tt-skill-chips');
    await expect(skillChips).toContainText('Right-Handed ○');
    await expect(skillChips).toContainText('Passive');

    await expect(inspector.getByText(/Strong starts/)).toBeVisible();
    const defeatTrigger = inspector.getByRole('button', {
      name: 'All 15 defeat reason codes',
      exact: true
    });
    await defeatTrigger.click();
    const defeatPopover = page.getByRole('dialog', {
      name: 'All 15 defeat reason codes',
      exact: true
    });
    await expect(defeatPopover).toBeVisible();
    for (const [code, name] of Object.entries(DEFEAT_TYPE_NAMES)) {
      await expect(defeatPopover).toContainText(`${code}: ${name}`);
    }
    await page.keyboard.press('Escape');

    await expect(inspector.getByText('Score waterfall', { exact: true })).toBeVisible();
    await expect(inspector.locator('.chart-host svg').first()).toBeVisible();
    await expect(inspector.getByText('Match history', { exact: true })).toBeVisible();
    await expect(inspector.locator('.tt-uma-details-embed')).toBeVisible();
    expect(await statStrip.count()).toBeGreaterThan(0);

    await inspector
      .getByRole('button', { name: /^Watch race \d+ replay$/ })
      .first()
      .click();
    const replayDialog = page.getByRole('dialog', { name: /^Round \d+ vs/ });
    await expect(replayDialog).toBeVisible();
    await expect(
      replayDialog.getByRole('slider', { name: 'Replay time', exact: true })
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(replayDialog).toHaveCount(0);
  });

  test('auto-discovers Companion archive and loads real TT match TT-20261209_104334_531.json', async ({
    page
  }) => {
    await stubReplayCourses(page);
    await mockCompanionWithRealMatch(page);

    await page.goto('/competitive/team-trials');
    await expect(page.getByText('1 match (5 races) from Companion')).toBeVisible({
      timeout: 15_000
    });

    const kpis = page.getByRole('region', { name: 'Team Trials summary', exact: true });
    await expect(kpis).toContainText('1 / 5');
    await expect(kpis).toContainText('15 Umas tracked');
    await expect(kpis).toContainText('60%');

    const rosterSection = page.getByRole('region', { name: 'Roster performance', exact: true });
    await expect(rosterSection).toContainText('15 Umas');

    const compactRow = rosterSection.locator('.tt-compact-row').first();
    if (await compactRow.isVisible()) {
      await compactRow.click();
    } else {
      await rosterSection.locator('.tt-uma-trigger').first().click();
    }

    const inspector = rosterSection.locator('.tt-inspector').first();
    await expect(inspector).toBeVisible();
    await inspector
      .getByRole('button', { name: /^Watch race \d+ replay$/ })
      .first()
      .click();
    await expect(page.getByRole('dialog', { name: /^Round \d+ vs/ })).toBeVisible();
  });

  test('stays horizontally overflow-free across desktop and mobile viewports in dark and light themes', async ({
    page
  }) => {
    await stubReplayCourses(page);
    await blockCompanionDiscovery(page);
    await page.addInitScript(() => {
      localStorage.setItem('uma-color-mode', 'dark');
    });

    await page.goto('/competitive/team-trials');
    await loadDemoOnTeamTrials(page);
    await expect(page.getByText('Demo dataset, 12 matches (60 races)')).toBeVisible();

    const viewports = [
      { width: 1440, height: 900 },
      { width: 375, height: 812 },
      { width: 320, height: 740 }
    ] as const;

    for (const themeName of ['dark', 'light'] as const) {
      await expect(page.locator('html')).toHaveAttribute('data-theme', themeName);

      for (const vp of viewports) {
        await page.setViewportSize(vp);
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
          .toBeLessThanOrEqual(vp.width);

        const workspaceBar = page.getByRole('radiogroup', {
          name: 'Team Trials workspace',
          exact: true
        });
        await expect(workspaceBar).toBeVisible();
        const barBox = await workspaceBar.boundingBox();
        expect(barBox).not.toBeNull();
        expect(barBox!.x + barBox!.width).toBeLessThanOrEqual(vp.width);

        if (vp.width < 720) {
          const compactRows = page.locator('.tt-compact-row');
          await expect(compactRows.first()).toBeVisible();
          const rowBox = await compactRows.first().boundingBox();
          expect(rowBox!.height).toBeGreaterThanOrEqual(44);
        } else {
          await expect(page.locator('.tt-roster-table table')).toBeVisible();
        }
      }

      if (themeName === 'dark') {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.getByRole('button', { name: 'Toggle theme' }).click();
      }
    }
  });
});

test.describe('Team Trials R3 Optimizer and Slot Swap Advisor', () => {
  test('infers shuffled 15-slot lineup, supports manual edits, evaluates sequential mocked Stage 1/2, and stays responsive', async ({
    page
  }, info) => {
    await stubReplayCourses(page);
    await mockCompanionWithRealMatch(page, true);

    let inFlight = 0;
    let maxInFlight = 0;
    let stage1Calls = 0;
    let stage2Calls = 0;

    await page.route('**/api/sim/tt-evaluate', async (route) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      try {
        const body = route.request().postDataJSON() as {
          candidates: unknown[];
          categories: Array<{
            category: string;
            candidate_indices: number[];
            baseline_indices?: number[];
          }>;
          team_matchups?: Array<{ category: string; runner_indices: [number, number, number] }>;
          simulations_per_candidate?: number;
        };

        if (body.team_matchups && body.team_matchups.length > 0) {
          stage2Calls += 1;
          await route.fulfill({
            json: {
              schema_version: 1,
              engine_build: 'e2e-mock-tt-sim',
              simulations_per_candidate: body.simulations_per_candidate ?? 150,
              seed: 101,
              categories: [],
              team_matchup_results: body.team_matchups.map((matchup, idx) => ({
                category: matchup.category,
                total_mean_score: idx % 2 === 0 ? 54200 : 58900,
                team_win_rate: idx % 2 === 0 ? 0.54 : 0.68,
                per_runner_mean_scores: [19800, 19500, 19600]
              }))
            }
          });
          return;
        }

        stage1Calls += 1;
        await route.fulfill({
          json: {
            schema_version: 1,
            engine_build: 'e2e-mock-tt-sim',
            simulations_per_candidate: body.simulations_per_candidate ?? 150,
            seed: 42,
            categories: body.categories.map((cat) => {
              const baselineSet = new Set(cat.baseline_indices ?? []);
              const indices = [
                ...new Set([...(cat.baseline_indices ?? []), ...cat.candidate_indices])
              ];
              return {
                category: cat.category,
                course_ids: [10602],
                metrics: indices.map((candidateIndex) => {
                  const isBaseline = baselineSet.has(candidateIndex);
                  const meanScore = isBaseline
                    ? 18000 + (candidateIndex % 7) * 30
                    : 19400 + (candidateIndex % 19) * 45;
                  return {
                    candidate_index: candidateIndex,
                    mean_score: meanScore,
                    p25_score: meanScore - 800,
                    p75_score: meanScore + 800,
                    stdev_score: 950,
                    win_rate: isBaseline ? 0.22 : 0.36,
                    top3_rate: isBaseline ? 0.55 : 0.72,
                    full_spurt_rate: isBaseline ? 0.7 : 0.9,
                    stamina_collapse_rate: isBaseline ? 0.08 : 0.01,
                    expected_skill_procs: isBaseline ? 6.2 : 7.8,
                    score_breakdown: {
                      placing: 8500,
                      margin: 1200,
                      white_skills: 2400,
                      gold_skills: 3200,
                      unique_skills: 1800,
                      strong_start: 900,
                      bonuses: 1400
                    }
                  };
                })
              };
            })
          }
        });
      } finally {
        inFlight -= 1;
      }
    });

    await page.addInitScript(() => {
      localStorage.setItem('uma-color-mode', 'dark');
    });

    await page.goto('/competitive/team-trials');
    await expect(page.getByText('1 match (5 races) from Companion')).toBeVisible({
      timeout: 15_000
    });

    await page
      .getByRole('radiogroup', { name: 'Team Trials workspace', exact: true })
      .getByRole('radio', { name: /Lineup Optimizer/i })
      .click();

    await expect(
      page.getByRole('heading', { name: 'Lineup Optimizer', exact: true })
    ).toBeVisible();
    await expect(page.getByText(/70 veterans \(70 Companion/)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Inferred from latest replay (2026-12-09)')).toBeVisible();
    await expect(page.getByLabel('Support bonus %', { exact: true })).toHaveValue('202');

    const summary = page.getByRole('region', { name: 'Optimizer summary', exact: true });
    await expect(summary).toContainText('15/15 slots filled');

    const sprintAce = page.locator('[data-tt-slot="sprint-0"]');
    const sprintSlot2 = page.locator('[data-tt-slot="sprint-1"]');
    const longAce = page.locator('[data-tt-slot="long-0"]');
    await expect(sprintAce).toContainText('103801');
    await expect(sprintSlot2).toContainText('104101');
    await expect(longAce).toContainText('Mejiro McQueen');

    if (info.project.name === 'chromium') {
      await sprintSlot2.getByRole('button', { name: 'Replace', exact: true }).click();
      const pickerDialog = page.getByRole('dialog', {
        name: 'Select Uma for Sprint Slot 2',
        exact: true
      });
      await expect(pickerDialog).toBeVisible();
      await expect(
        pickerDialog.getByRole('list', { name: 'Veteran candidates', exact: true })
      ).toContainText(/In use in /);
      await page.keyboard.press('Escape');
      await expect(pickerDialog).toHaveCount(0);

      await sprintSlot2.getByRole('button', { name: 'Lock Sprint slot 2', exact: true }).click();
      await expect(sprintSlot2).toContainText('Locked');
      await sprintSlot2.getByRole('button', { name: 'Unlock Sprint slot 2', exact: true }).click();

      const originalAceName = (await sprintAce.locator('.tt-slot-name').textContent()) ?? '';
      const originalSlot2Name = (await sprintSlot2.locator('.tt-slot-name').textContent()) ?? '';
      await sprintSlot2.getByRole('button', { name: 'Set Ace', exact: true }).click();
      await expect(sprintAce.locator('.tt-slot-name')).toHaveText(originalSlot2Name);
      await expect(sprintSlot2.locator('.tt-slot-name')).toHaveText(originalAceName);

      await sprintAce.getByRole('button', { name: 'Advisor', exact: true }).click();
      const styleDialog = page.getByRole('dialog', {
        name: 'Sprint Ace Swap Advisor',
        exact: true
      });
      await expect(styleDialog).toBeVisible();
      await styleDialog
        .getByRole('combobox', { name: 'Running style override', exact: true })
        .click();
      await page.getByRole('option', { name: /^5: Runaway \(Oonige\)/ }).click();
      await page.keyboard.press('Escape');
      await expect(sprintAce).toContainText('(override)');

      await sprintAce.getByRole('button', { name: 'Clear Sprint slot 1', exact: true }).click();
      await expect(sprintAce).toContainText('Empty slot');
      await expect(summary).toContainText('14/15 slots filled');

      await page.getByRole('button', { name: 'Reset Lineup', exact: true }).click();
      await expect(summary).toContainText('15/15 slots filled');
      await expect(sprintAce).toContainText('103801');
    }

    await page.getByRole('button', { name: 'Evaluate Roster', exact: true }).click();
    await expect(summary).toContainText('Free upgrades of +50 pts or more', { timeout: 15_000 });
    expect(stage1Calls).toBeGreaterThanOrEqual(5);
    expect(maxInFlight).toBe(1);

    const comparison = page.getByRole('region', {
      name: 'Current vs optimal comparison',
      exact: true
    });
    await expect(comparison).toBeVisible();
    await expect(comparison).toContainText('Current vs Optimal Lineup');
    await expect(sprintSlot2).toContainText('pts available');

    await sprintSlot2.getByRole('button', { name: 'Swap', exact: true }).click();
    const swapDialog = page.getByRole('dialog', {
      name: 'Sprint Slot 2 Swap Advisor',
      exact: true
    });
    await expect(swapDialog).toBeVisible();
    const freeSection = swapDialog.getByRole('region', {
      name: 'Free roster upgrades',
      exact: true
    });
    await expect(freeSection).toBeVisible();
    await expect(freeSection).toContainText(/\+\d[\d,]* pts/);

    const crossSuggestions = swapDialog.getByRole('button', {
      name: /Cross-slot swap suggestions/
    });
    if (await crossSuggestions.isVisible()) {
      await crossSuggestions.click();
      await expect(swapDialog).toContainText(/net pts|Locked/);
    }

    await freeSection.getByRole('button', { name: 'Apply Swap', exact: true }).first().click();
    await page.keyboard.press('Escape');
    await expect(swapDialog).toHaveCount(0);

    if (info.project.name === 'chromium') {
      await page.getByRole('button', { name: 'Verify Team Matchups', exact: true }).click();
      await expect(comparison).toContainText('Team Win%', { timeout: 15_000 });
      expect(stage2Calls).toBe(1);
      expect(maxInFlight).toBe(1);

      const applyOptimal = comparison.getByRole('button', {
        name: 'Apply Full Recommendation',
        exact: true
      });
      if (await applyOptimal.isVisible()) {
        await applyOptimal.click();
        await expect(summary).toContainText('15/15 slots filled');
        await expect(summary).toContainText('Already optimal for current locks');
      }
    }

    const viewports = [
      { width: 1440, height: 900 },
      { width: 375, height: 812 },
      { width: 320, height: 740 }
    ] as const;

    for (const themeName of ['dark', 'light'] as const) {
      await expect(page.locator('html')).toHaveAttribute('data-theme', themeName);
      for (const vp of viewports) {
        await page.setViewportSize(vp);
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
          .toBeLessThanOrEqual(vp.width);
      }
      if (themeName === 'dark') {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.getByRole('button', { name: 'Toggle theme' }).click();
      }
    }
  });

  test('evaluates real TT-20261209_104334_531.json and 70 real veterans against live umamoe-sim-tt-optimizer', async ({
    page
  }, info) => {
    test.skip(
      process.env.LIVE_TT_SIM_E2E !== '1' || info.project.name !== 'chromium',
      'Live simulator integration runs when LIVE_TT_SIM_E2E=1 on desktop chromium'
    );
    test.setTimeout(120_000);
    await stubReplayCourses(page);
    await mockCompanionWithRealMatch(page, true);

    await page.goto('/competitive/team-trials');
    await expect(page.getByText('1 match (5 races) from Companion')).toBeVisible({
      timeout: 15_000
    });

    await page
      .getByRole('radiogroup', { name: 'Team Trials workspace', exact: true })
      .getByRole('radio', { name: /Lineup Optimizer/i })
      .click();

    await expect(page.getByText(/70 veterans \(70 Companion/)).toBeVisible({ timeout: 15_000 });
    await page.getByRole('combobox', { name: 'Simulations', exact: true }).click();
    await page.getByRole('option', { name: '100 runs', exact: true }).click();

    const stage1Promise = page.waitForResponse(
      (res) => res.url().includes('/api/sim/tt-evaluate') && res.request().method() === 'POST',
      { timeout: 90_000 }
    );
    await page.getByRole('button', { name: 'Evaluate Roster', exact: true }).click();
    const stage1Res = await stage1Promise;
    expect(stage1Res.status()).toBe(200);
    const stage1Json = (await stage1Res.json()) as {
      categories: Array<{ category: string; metrics: Array<{ mean_score: number }> }>;
      engine_build: string;
    };
    expect(stage1Json.categories.length).toBeGreaterThan(0);
    expect(stage1Json.categories[0]!.metrics.length).toBeGreaterThan(0);

    const summary = page.getByRole('region', { name: 'Optimizer summary', exact: true });
    await expect(summary).toContainText('Free upgrades of +50 pts or more', { timeout: 15_000 });
    await expect(page.getByText(`Simulator ${stage1Json.engine_build}`)).toBeVisible();

    const stage2Promise = page.waitForResponse(
      (res) => res.url().includes('/api/sim/tt-evaluate') && res.request().method() === 'POST',
      { timeout: 90_000 }
    );
    await page.getByRole('button', { name: 'Verify Team Matchups', exact: true }).click();
    const stage2Res = await stage2Promise;
    expect(stage2Res.status()).toBe(200);
    const stage2Json = (await stage2Res.json()) as {
      team_matchup_results?: Array<{ category: string; total_mean_score: number }>;
    };
    expect(stage2Json.team_matchup_results?.length).toBeGreaterThan(0);

    const comparison = page.getByRole('region', {
      name: 'Current vs optimal comparison',
      exact: true
    });
    await expect(comparison).toContainText('Team Win%', { timeout: 15_000 });
  });
});
