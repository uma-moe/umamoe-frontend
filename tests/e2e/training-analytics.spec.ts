import { test, expect } from './fixtures/test';
import { accountId, mockOwnerProfile, mockRecordsAccess } from './fixtures/api';

const api = '**/api/v4/companion/';
const scenario = {
  scenario_id: 5,
  card_id: null,
  runs: 812,
  trainers: 101,
  scores: [11000, 13650, 17600, 19500, 21700, 23900],
  median_stats: 4800,
  stat_samples: 644,
  speed: [900, 1050, 1140, 1260, 1400, 1500],
  stamina: [340, 500, 700, 780, 850, 900],
  power: [660, 930, 1080, 1200, 1300, 1400],
  guts: [310, 440, 550, 600, 730, 810],
  wit: [630, 790, 880, 950, 1100, 1200],
  total_stats: [3180, 4000, 4800, 5100, 5250, 5370],
  effective_sp_samples: 152,
  effective_sp: [980, 1230, 1640, 1940, 2100, 2480],
  blue: 10,
  blue_total: 101,
  pink: 13,
  pink_total: 196
};
const outfit = {
  ...scenario,
  card_id: 101101,
  runs: 64,
  trainers: 23,
  scores: [9500, 12500, 16300, 18800, 20800, 22600],
  median_stats: 4600,
  stat_samples: 60,
  total_stats: [3000, 3500, 4600, 5180, 5300, 5460],
  speed: [920, 1000, 1200, 1300, 1450, 1500],
  effective_sp_samples: 18,
  effective_sp: [800, 1200, 1500, 1800, 2150, 2650],
  blue: 2,
  blue_total: 60,
  pink: 0,
  pink_total: 0
};
const cohorts = [scenario, outfit, { ...scenario, scenario_id: 2, runs: 925 }];

test.beforeEach(async ({ page }) => {
  await mockRecordsAccess(page);
  await page.route(api + 'training-benchmarks*', (route) => route.fulfill({ json: cohorts }));
});

const ownerRun = {
  account_id: accountId,
  run_id: 'latest-112',
  status: 'completed',
  scenario_id: 5,
  card_id: 101101,
  run_mode: 'manual',
  region: 'global',
  rank_score: 19000,
  completed_at: '2026-12-11',
  final_stats: [1230, 850, 1100, 650, 940]
};

test('the most recent rated run opens its own outfit and scenario, without sharing owner identifiers', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await page.route(api + 'runs/' + accountId + '*', (route) => route.fulfill({ json: [ownerRun] }));
  await page.goto('/training?view=statistics');

  const report = page.getByRole('region', { name: 'Community comparison' });
  await expect(report.getByRole('group', { name: 'Primary sample' })).toContainText(
    '64 runs from 23 trainers'
  );
  await expect(report.getByRole('group', { name: 'Comparison sample' })).toContainText(
    '812 runs from 101 trainers'
  );
  await expect(report).toContainText('P75 to P90');
  await expect(report).toContainText('P50 to P75');
  await expect(report).toContainText('+2,700');
  await expect(report).toContainText('1,800 points');
  await expect(report).toContainText('+170');
  await expect(report.getByRole('link', { name: 'Open run' })).toHaveAttribute(
    'href',
    /latest-112/
  );
  await expect(page).toHaveURL('/training?view=statistics');

  const results = page.getByRole('table', { name: 'Trainee benchmarks' });
  const details = results.getByRole('button', { name: /Show details/ });
  if (await details.isVisible()) await details.click();
  await expect(
    results.getByText('12,500 to 18,800', { exact: true }).filter({ visible: true })
  ).toBeVisible();
  await expect(page.getByRole('radio', { name: /sparks/i })).toHaveCount(0);
  await expect(results).not.toContainText('3★');
});

test('final stats and effective SP compare this outfit with its scenario using their own samples', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  let requests = 0;
  await page.route(api + 'runs/' + accountId + '*', (route) => route.fulfill({ json: [ownerRun] }));
  await page.route(api + 'runs/' + accountId + '/' + ownerRun.run_id + '*', (route) => {
    requests++;
    expect(new URL(route.request().url()).searchParams.has('include_log')).toBe(false);
    return route.fulfill({
      json: { ...ownerRun, summary_metrics: { final_skill_ids: [200012, 200132] } }
    });
  });
  await page.goto('/training?view=statistics');

  const report = page.getByRole('region', { name: 'Community comparison' });
  await expect(report.getByRole('link', { name: 'Open run' })).toBeVisible();
  expect(requests).toBe(0);
  await page.getByRole('radio', { name: 'Stats & SP' }).click();

  const primary = report.getByRole('group', { name: 'Primary sample' });
  const secondary = report.getByRole('group', { name: 'Comparison sample' });
  await expect(primary).toContainText('60 runs');
  await expect(primary).toContainText('4,600');
  await expect(secondary).toContainText('644 runs');
  await expect(secondary).toContainText('4,800');
  await expect(report.getByRole('button', { name: 'Total stats' })).toContainText('+170');
  await expect(report.getByRole('button', { name: 'Wit' })).toContainText('+60');
  await expect(report.getByRole('button', { name: 'Total stats' })).toContainText('4,770');
  await expect(report.getByRole('button', { name: 'Total stats' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );

  for (const [name, value] of [
    ['Speed', '1,230'],
    ['Stamina', '850'],
    ['Power', '1,100'],
    ['Guts', '650'],
    ['Wit', '940']
  ] as const) {
    const button = report.getByRole('button', { name, exact: true });
    await expect(button).toContainText(value);
    await button.click();
    await expect(
      report.getByRole('table', { name: 'Community ' + name + ' cutoffs' })
    ).toBeVisible();
  }

  await report.getByRole('button', { name: 'Speed' }).click();
  await expect(report.getByRole('row', { name: /P50/ })).toContainText('+30');
  await report.getByRole('button', { name: 'Effective SP' }).click();
  await expect(primary).toContainText('18 runs');
  await expect(primary).toContainText('1,500');
  await expect(secondary).toContainText('152 runs');
  await expect(secondary).toContainText('1,640');
  await expect(report.getByRole('button', { name: 'Effective SP' })).toContainText('-1,320');
  await expect(report.getByRole('row', { name: /P50/ })).toContainText('-1,320');
  const results = page.getByRole('table', { name: 'Trainee benchmarks' });
  await expect(results.getByText('1,500', { exact: true }).filter({ visible: true })).toBeVisible();
  await page.getByRole('radio', { name: 'Scenarios', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Scenario benchmarks' })).toContainText('1,640');
  expect(requests).toBe(1);
});

test('without a run each stat shows the first median and the signed gap to the second group', async ({
  page
}) => {
  await page.goto('/training?view=statistics&scenario=5&card=101101');
  await page.getByRole('radio', { name: 'Stats & SP' }).click();

  const report = page.getByRole('region', { name: 'Community comparison' });
  const speed = report.getByRole('button', { name: 'Speed', exact: true });
  const total = report.getByRole('button', { name: 'Total stats' });
  await expect(speed).toContainText('1,200');
  await expect(speed).toContainText('+60');
  await expect(speed).toHaveAccessibleDescription(/median 1,200.*median 1,140.*Difference \+60/);
  await expect(total).toContainText('4,600');
  await expect(total).toContainText('-200');

  await speed.press('Enter');
  await expect(speed).toHaveAttribute('aria-pressed', 'true');
  await expect(report.getByRole('group', { name: 'Comparison sample' })).toContainText('1,140');
});

test('missing effective SP is separate from zero and does not hide other stat distributions', async ({
  page
}) => {
  const noSkills = { ...outfit, effective_sp: null, effective_sp_samples: 0 };
  await page.route(api + 'training-benchmarks*', (route) =>
    route.fulfill({ json: [scenario, noSkills] })
  );
  await page.goto('/training?view=statistics&scenario=5&card=101101');
  await page.getByRole('radio', { name: 'Stats & SP' }).click();
  const report = page.getByRole('region', { name: 'Community comparison' });
  await report.getByRole('button', { name: 'Effective SP' }).click();
  await expect(report).toContainText('No Effective SP distribution');
  await expect(report.getByRole('table')).toHaveCount(0);
  await expect(page.getByRole('table', { name: 'Scenario benchmarks' })).toContainText('1,640');
  await report.getByRole('button', { name: 'Power' }).click();
  await expect(report.getByRole('table', { name: /Power cutoffs/ })).toBeVisible();
});

test('a capped stat shared by several cutoffs identifies the tie', async ({ page }) => {
  const tied = { ...outfit, speed: [900, 1050, 1230, 1230, 1230, 1230] };
  await mockOwnerProfile(page, []);
  await page.route(api + 'runs/' + accountId + '*', (route) => route.fulfill({ json: [ownerRun] }));
  await page.route(api + 'runs/' + accountId + '/' + ownerRun.run_id + '*', (route) =>
    route.fulfill({ json: { ...ownerRun, summary_metrics: {} } })
  );
  await page.route(api + 'training-benchmarks*', (route) =>
    route.fulfill({ json: [scenario, tied] })
  );

  await page.goto('/training?view=statistics');
  await page.getByRole('radio', { name: 'Stats & SP' }).click();
  await page.getByRole('button', { name: 'Speed', exact: true }).click();
  await expect(page.getByText('Matches P50 through P99')).toBeVisible();
});

test('a report passes the final build in tab history while keeping its share ID and skills out of the analytics URL', async ({
  page
}) => {
  const shared = {
    ...ownerRun,
    visibility: 'public',
    share_id: 'racebuild',
    share_scope: 'full_replay',
    parents: [],
    deck: [],
    sparks: {},
    turn_count: 1,
    has_turn_log: true,
    summary_metrics: { final_skill_ids: [200012] },
    turn_log: { turns: [{ turn: 1, stats: [90, 80, 70, 60, 50], action: 'speed' }] }
  };
  await page.route(api + 'shares/runs/racebuild*', (route) => route.fulfill({ json: shared }));
  await page.goto('/training/runs/racebuild');
  await page.getByRole('link', { name: 'Global analytics' }).click();

  await expect(page).toHaveURL(
    '/training?view=statistics&region=global&mode=manual&scenario=5&card=101101&rating=19000'
  );
  await page.getByRole('radio', { name: 'Stats & SP' }).click();

  const report = page.getByRole('region', { name: 'Community comparison' });
  await expect(report.getByRole('button', { name: 'Total stats' })).toContainText('4,770');
  await report.getByRole('button', { name: 'Effective SP' }).click();
  await expect(report.getByRole('row', { name: /P50/ })).toContainText('-1,410');
});

test('a report link preserves its mode and exact outfit even if a different recent run exists', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await page.route(api + 'runs/' + accountId + '*', (route) =>
    route.fulfill({
      json: [
        {
          account_id: accountId,
          run_id: 'other',
          status: 'completed',
          scenario_id: 2,
          card_id: 100101,
          run_mode: 'manual',
          region: 'global',
          rank_score: 16876,
          completed_at: '2026-12-11'
        }
      ]
    })
  );
  await page.goto(
    '/training?view=statistics&region=jp&mode=independent&scenario=5&card=101101&rating=22000'
  );

  const report = page.getByRole('region', { name: 'Community comparison' });
  await expect(report.getByRole('group', { name: 'Primary sample' })).toContainText(
    '64 runs from 23 trainers'
  );
  await expect(report).toContainText('600 points');
  await expect(report.getByRole('link', { name: 'Top runs' })).toHaveCount(0);
  await expect(report.getByRole('link', { name: 'Best per trainer' })).toHaveAttribute(
    'href',
    /^\/training\?view=best&scenario=5&region=jp&mode=independent&card=101101$/
  );
});

test('an unpublished outfit shows only the broader scenario, an editable rating and a labelled fallback', async ({
  page
}) => {
  await page.goto('/training?view=statistics&scenario=5&card=101102&rating=26500');
  const report = page.getByRole('region', { name: 'Community comparison' });
  await expect(report).toContainText('no published sample');
  await expect(report).toContainText('P99+');
  await expect(report.getByRole('group', { name: 'Comparison sample' })).toHaveCount(0);
  await report.getByRole('button', { name: /Run rating/ }).click();
  await report.getByLabel('Check a rating').fill('14000');
  await report.getByRole('button', { name: 'Check rating' }).click();
  await expect(report).toContainText('P25 to P50');
  await expect(report).toContainText('3,600 points');
});

test('an analytics outage has an independent retry and the phone view stays inside the page', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  let unavailable = true;
  await page.route(api + 'training-benchmarks*', (route) =>
    unavailable ? route.fulfill({ status: 503 }) : route.fallback()
  );
  await page.goto('/training?view=statistics');
  const retry = page.getByRole('button', { name: 'Retry', exact: true });
  await expect(retry).toBeVisible();

  unavailable = false;
  await retry.click();
  await expect(page.getByRole('heading', { name: 'Community results' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('the turn chart loads a private career only on demand and keeps the community visible during a retry', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  const summary = { ...ownerRun, has_turn_log: true, turn_count: 3 };
  const turns = [1, 2, 3].map((turn) => ({
    turn,
    action: 'speed',
    stats: [80 + turn * 10, 100, 100, 100, 100]
  }));
  const stats = { p10: 420, p25: 450, p50: 500, p75: 550, p90: 580, p95: 590, p99: 598 };
  const curves = turns.map(({ turn }) => ({
    turn,
    sample_count: 100,
    stat_sum: stats,
    stats_p50: [100, 100, 100, 100, 100],
    sp_p50: 50,
    orange_bonds_p50: 2
  }));
  const benchmark = {
    scenario_id: 5,
    sample_runs: 100,
    score_percentiles: stats,
    turn_curves: curves
  };
  let offline = true;
  let requests = 0;
  await page.route('**/assets/training/benchmarks.json.gz', (route) =>
    route.fulfill({ json: { schema_version: 1, scenarios: [benchmark] } })
  );
  await page.route(api + 'runs/' + accountId + '*', (route) => route.fulfill({ json: [summary] }));
  await page.route(api + 'runs/' + accountId + '/' + summary.run_id + '*', (route) => {
    requests++;
    return offline
      ? route.fulfill({ status: 404 })
      : route.fulfill({
          json: {
            ...summary,
            parents: [],
            deck: [],
            sparks: {},
            summary_metrics: {},
            turn_log: { turns }
          }
        });
  });
  await page.goto('/training?view=statistics');
  await expect(page.getByRole('link', { name: 'Open run', exact: true })).toBeVisible();
  expect(requests).toBe(0);

  await page.getByRole('radio', { name: 'Turn progression' }).click();
  const plot = page.getByRole('slider', { name: 'Stats by career turn' });
  await expect(plot).toBeVisible();
  const retry = page.getByRole('button', { name: 'Retry turns' });
  await expect(retry).toBeVisible();
  offline = false;
  await retry.click();

  await expect(plot).toHaveAttribute('aria-valuetext', /This run/i);
  await plot.press('Home');
  await expect(page.getByRole('table', { name: 'Benchmarks at turn 1' })).toContainText('490');
  await plot.press('End');
  await expect(page.getByRole('table', { name: 'Benchmarks at turn 3' })).toContainText('510');
  await expect(page).toHaveURL('/training?view=statistics');
});

test('turn changes use the run alone and link to the original decision even if the median rises faster', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  const turns = [1, 24, 25, 26, 28, 49, 73].map((turn, index) => ({
    turn,
    action: turn === 25 ? 'power' : 'speed',
    stats: [90 + index * 10, 100, 100, 100, 100],
    captured_at: new Date(turn * 10000).toISOString(),
    facilities: turn === 25 ? [{ facility: 2, gains: [6, 0, 0, 0, 0] }] : [],
    events:
      turn === 25
        ? [
            {
              captured_at: new Date(turn * 10000 + 1000).toISOString(),
              data: { chara_info: { speed: 116 }, unchecked_event_array: [{ story_id: 8 }] }
            }
          ]
        : []
  }));
  const summary = { ...ownerRun, has_turn_log: true, turn_count: turns.length };
  const stats = { p10: 420, p25: 450, p50: 495, p75: 550, p90: 580, p95: 590, p99: 598 };
  const curves = [1, 24, 25, 26, 27, 28, 49, 73].map((turn) => ({
    turn,
    sample_count: 100,
    stat_sum: turn === 26 ? { ...stats, p50: 540 } : stats,
    stats_p50: [100, 100, 100, 100, 100],
    sp_p50: 50,
    orange_bonds_p50: 2
  }));
  const phase = {
    phase: 'Classic',
    train_pct: 75,
    rest_pct: 20,
    race_pct: 5,
    recreation_pct: 0,
    infirmary_pct: 0,
    rainbow_rate_pct: 14,
    avg_stat_gain_per_turn: 40
  };
  const scenarios = [5, 4].map((scenario_id) => ({
    scenario_id,
    sample_runs: 100,
    score_percentiles: stats,
    phase_benchmarks: [phase],
    turn_curves: curves
  }));
  await page.route('**/assets/training/benchmarks.json.gz', (route) =>
    route.fulfill({ json: { schema_version: 1, scenarios } })
  );
  await page.route(api + 'runs/' + accountId + '*', (route) => route.fulfill({ json: [summary] }));
  await page.route(api + 'runs/' + accountId + '/' + summary.run_id + '*', (route) =>
    route.fulfill({
      json: {
        ...summary,
        parents: [],
        deck: [],
        sparks: {},
        summary_metrics: {},
        turn_log: { turns }
      }
    })
  );

  await page.goto('/training?view=statistics');
  await expect(page.getByRole('link', { name: 'Open run', exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'Turn progression' }).click();
  await page.getByRole('radio', { name: 'Classic', exact: true }).click();
  const plot = page.getByRole('slider', { name: 'Stats by career turn' });
  await expect(plot).toHaveAttribute('aria-valuemin', '25');
  await expect(plot).toHaveAttribute('aria-valuemax', '28');
  const outcome = page.getByRole('group', { name: 'Turn outcome' });
  await expect(plot).toHaveAttribute('aria-valuenow', '25');
  await expect(plot).toHaveAttribute('aria-valuetext', /net change by turn 26 \+10/);
  await expect(outcome).toContainText('Power training');
  await expect(outcome).toContainText(/T25\s*510\s*T26\s*520\s*\(\+10\)/);

  const sources = page.getByRole('table', { name: 'Gains by source' });
  await expect(sources.getByRole('row', { name: /Training/ })).toContainText('+6');
  await expect(sources.getByRole('row', { name: /Events/ })).toContainText('+4');
  await page.getByRole('button', { name: 'Speed', exact: true }).click();
  await expect(sources.getByRole('columnheader', { name: 'Speed' })).toBeVisible();
  await page.getByRole('button', { name: 'Total stats', exact: true }).click();

  const link = '/profile/' + accountId + '/run/' + summary.run_id + '#t=25';
  const report = outcome.getByRole('link', { name: 'View turn 25 in report' });
  await expect(report).toHaveAttribute('href', link);
  const metrics = page.getByRole('table', { name: 'Benchmarks at turn 25' });
  const chartBounds = await plot.boundingBox();
  const benchmarkBounds = await metrics.boundingBox();
  expect(benchmarkBounds?.y).toBeGreaterThan((chartBounds?.y ?? 0) + (chartBounds?.height ?? 0));
  if (chartBounds && chartBounds.width >= 980) {
    await expect(metrics.getByRole('columnheader', { name: 'Total stats' })).toBeVisible();
    await expect(metrics.getByRole('row', { name: /vs P50/ })).toContainText('+15');
  } else {
    await expect(metrics.getByRole('columnheader', { name: 'vs P50' })).toBeVisible();
    await expect(metrics.getByRole('row', { name: /Total stats/ })).toContainText('+15');
  }

  const career = page.getByRole('table', { name: 'Whole run Stats by source' });
  await expect(career.getByRole('row', { name: /Training/ })).toContainText('30%');
  await expect(career.getByRole('row', { name: /Events/ })).toContainText('20%');
  await expect(career.getByRole('row', { name: /Total gained/ })).toContainText('20');
  await plot.press('ArrowRight');
  await expect(outcome).toContainText('Next turn unavailable');
  await expect(sources).toHaveCount(0);
  await expect(career.getByRole('row', { name: /Total gained/ })).toContainText('20');
  await expect(outcome.getByRole('link')).toHaveAttribute('href', /#t=26$/);
  await plot.press('ArrowRight');
  await expect(outcome).toContainText('Turn 27 was not recorded');
  await expect(outcome.getByRole('link', { name: 'Open run' })).toHaveAttribute(
    'href',
    /\/run\/[^#]+$/
  );
  await plot.press('ArrowRight');
  await expect(plot).toHaveAttribute('aria-valuenow', '28');
  const choices = page.getByRole('table', { name: 'Choices by year' });
  await expect(choices).toContainText('75%');
  await page.getByRole('radio', { name: 'This run', exact: true }).click();
  await expect(choices).toContainText('100%');

  await page.getByRole('combobox', { name: 'Scenario', exact: true }).click();
  await page.getByRole('option', { name: 'Trackblazer' }).click();
  await expect(outcome).toHaveCount(0);
  await expect(career).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Open run', exact: true })).toBeVisible();
  await expect(plot).not.toHaveAttribute('aria-valuetext', /This run/);
  await expect(choices).toContainText('75%');
  await expect(page.getByRole('radio', { name: 'This run', exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.getByRole('combobox', { name: 'Scenario', exact: true }).click();
  await page.getByRole('option', { name: 'Grandmasters' }).click();
  await page.getByRole('radio', { name: 'Classic', exact: true }).click();
  const width = await plot.evaluate((element) => element.clientWidth);
  await plot.hover({ position: { x: width - 18, y: 80 } });
  await page.mouse.move(0, 0);
  await expect(outcome.getByRole('link')).toHaveAttribute('href', /#t=28$/);
  await plot.click({ position: { x: 65, y: 80 } });
  await page.mouse.move(0, 0);
  await report.click();
  await expect(page).toHaveURL(link);
  await expect(page.getByRole('combobox', { name: 'Jump to turn' })).toContainText('Turn 25 /');
  await expect(career.getByRole('row', { name: /Total gained/ })).toContainText('20');
  await expect(sources.getByRole('row', { name: /Training/ })).toContainText('+6');
  await expect(sources.getByRole('row', { name: /Events/ })).toContainText('+4');
});
