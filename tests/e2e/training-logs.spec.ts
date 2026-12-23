import { expect, test } from './fixtures/test';
import { accountId, mockRecordsAccess, mockOwnerProfile } from './fixtures/api';
import type { Page } from '@playwright/test';

const api = '**/api/v4/companion/';
const records = ['first', 'second'].map((reference, i) => ({
  reference,
  card_id: 101101,
  scenario_id: 2,
  turn_count: 4,
  rank_score: 13900 + i * 150,
  completed_at: '2026-12-01',
  region: 'global',
  name: 'Sora'
}));

function career(id: string) {
  return {
    ...records.find((item) => item.reference === id),
    account_id: accountId,
    run_id: id,
    share_id: id,
    visibility: 'public',
    share_scope: 'full_replay',
    run_mode: 'manual',
    status: 'completed',
    has_turn_log: true,
    final_stats: { speed: 1230, stamina: 600, power: 820, guts: 400, wit: 700 },
    parents: [],
    deck: [],
    sparks: {},
    summary_metrics: {},
    turn_log: {
      turns: [1, 2, 3, 4].map((turn) => ({
        turn,
        stats: [120 + turn * (id === 'first' ? 10 : 20), 90, 90, 90, 90],
        action: turn === 2 && id === 'first' ? 'wit' : 'speed'
      }))
    }
  };
}

async function mockPublicLogs(page: Page) {
  await page.route(api + 'training-logs*', (route) => route.fulfill({ json: records }));
  for (const row of records) {
    await page.route(api + 'shares/runs/' + row.reference + '*', (route) =>
      route.fulfill({ json: career(row.reference) })
    );
  }
}

test.beforeEach(async ({ page }) => {
  await mockRecordsAccess(page);
});

test('choose two careers and jump from a different decision into the individual report', async ({
  page
}) => {
  await mockPublicLogs(page);
  await page.goto('/training');
  await page
    .getByRole('link', { name: /Select .* as run A/ })
    .first()
    .click();
  await expect(page).toHaveURL(/training\?a=public.first$/);
  const match = page.waitForRequest(
    (req) =>
      req.url().includes('training-logs?') &&
      req.url().includes('card=101101') &&
      req.url().includes('scenario=2')
  );
  await page.getByRole('button', { name: 'Same trainee and scenario' }).click();
  await match;
  await page.getByRole('link', { name: /Select .* as run B/ }).click();
  await expect(page.getByRole('heading', { name: /Turn 2/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /First different choice/ })).toContainText(
    'Wit / Speed'
  );
  const selected = await page.getByRole('region', { name: 'Turn comparison' }).boundingBox();
  const decisions = await page.getByRole('region', { name: 'Turn decisions' }).boundingBox();
  expect(decisions?.y).toBeGreaterThan((selected?.y ?? 0) + (selected?.height ?? 0));
  await page.getByRole('radio', { name: 'Different 1' }).click();
  await expect(page.locator('.list button')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Inspect A' })).toHaveAttribute(
    'href',
    '/run/first#t=2'
  );
  await page.getByRole('link', { name: 'Swap A / B' }).click();
  await expect(page.getByRole('button', { name: /First different choice/ })).toContainText(
    'Speed / Wit'
  );
  await page.getByRole('link', { name: 'Change run A' }).click();
  await expect(page.getByRole('link', { name: /Select .* as run A/ })).toHaveCount(1);
});

test('an incomplete comparison leaves SP unavailable and keeps recorded stat gains', async ({
  page
}) => {
  await mockPublicLogs(page);
  await page.goto('/training?a=public.first&b=public.second#gains');

  const summary = page.getByRole('region', { name: 'Whole run gains' });
  await expect(summary.getByRole('table', { name: 'Whole run Stats by source' })).toBeVisible();
  await expect(summary.getByText('No consecutive SP readings.')).toBeVisible();
  await expect(summary.getByRole('table', { name: 'Whole run SP by source' })).toHaveCount(0);
});

test('the example links to a turn, charts gains, and compares final builds on a phone', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 820 });
  await mockPublicLogs(page);
  await page.goto('/training');
  await page.getByRole('link', { name: 'View example' }).click();
  await expect(page.getByRole('heading', { name: /Turn 9/ })).toBeVisible();
  const legend = page.getByRole('list', { name: 'Turn actions' });
  await expect(legend.getByRole('listitem')).toHaveText(['Rest', 'Race']);
  await page
    .getByRole('group', { name: 'Nearby decisions' })
    .getByRole('button', { name: /Turn 10,/ })
    .click();
  await expect(page.getByRole('heading', { name: /Turn 10/ })).toBeVisible();
  await page.getByRole('radio', { name: 'Gains' }).click();
  await page.getByRole('button', { name: /Biggest stat swing/ }).click();
  const scrubber = page.getByRole('slider', { name: 'Inspect turn' });
  await expect(scrubber).toHaveValue('37');
  await expect(scrubber).toHaveAttribute('aria-valuetext', /Turn 37, A .+, B .+/);
  await expect(page.getByRole('region', { name: 'Progress by turn' })).toContainText('A +79');
  await scrubber.press('ArrowRight');
  await expect(page.getByRole('heading', { name: /Turn 38/ })).toBeVisible();
  await page.getByRole('button', { name: 'Previous turn' }).click();
  await expect(scrubber).toHaveValue('37');
  await page.getByRole('radio', { name: '5-turn avg' }).click();
  const comparison = page.getByRole('region', { name: 'Progress by turn' });
  await expect(comparison.locator('.plot > svg > path')).toHaveCount(2);
  await expect(comparison).toContainText('5 turns through T37');
  await expect(comparison).toContainText('A +33.2');
  await page.getByRole('radio', { name: 'Totals' }).click();
  await expect(page.locator('.plot path')).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('radio', { name: 'Contributions' }).click();
  const stats = page.getByRole('table', { name: 'Whole run Stats by source' });
  const sp = page.getByRole('table', { name: 'Whole run SP by source' });
  await expect(
    stats
      .getByRole('row', { name: /Training/ })
      .getByRole('cell')
      .last()
  ).toHaveText('+69');
  await expect(
    sp
      .getByRole('row', { name: /Training/ })
      .getByRole('cell')
      .last()
  ).toHaveText('+10');
  const inheritance = stats.getByRole('row', { name: /Inheritance/ }).getByRole('cell');
  await expect(inheritance.nth(1)).toContainText('48');
  await expect(inheritance.last()).toHaveText('-');
  await expect(
    sp
      .getByRole('row', { name: /Events/ })
      .getByRole('cell')
      .last()
  ).toHaveText('+6');
  await page.getByRole('button', { name: 'Show balances' }).click();
  await expect(stats.getByRole('row', { name: /At finish/ }).getByRole('cell')).toHaveText([
    '2,576',
    '2,484',
    '+92'
  ]);
  await expect(sp.getByRole('row', { name: /At finish/ }).getByRole('cell')).toHaveText([
    '900',
    '884',
    '+16'
  ]);
  await page.getByRole('radio', { name: 'With card' }).click();
  await expect(page.locator('.pair .name img').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('radio', { name: 'By year' }).click();
  await expect(page.getByText('Classic', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('radio', { name: 'Final builds' }).click();
  await expect(page.getByRole('heading', { name: 'Final stats' })).toBeVisible();
  await expect(page.getByText('Corner Recovery ○', { exact: true }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.goto('/training?a=example.a&b=example.b#turn=42');
  await expect(page.getByRole('heading', { name: /Turn 42/ })).toBeVisible();
});

test('desktop compares the same stats in aligned A and B rows with a gain difference', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/training?a=example.a&b=example.b#turn=42');

  const matrix = page.locator('.inspector .matrix');
  await expect(matrix.getByRole('link', { name: 'Inspect A' })).toHaveAttribute('href', /#t=42$/);
  await expect(matrix.getByRole('link', { name: 'Inspect B' })).toHaveAttribute('href', /#t=42$/);
  const stats = matrix.locator('.line.total');
  await expect(stats.locator('b')).toHaveText(['+38', '+36']);
  await expect(stats.locator('strong')).toHaveText('+2');

  const actions = matrix.locator('.choice');
  const first = await actions.first().boundingBox();
  const second = await actions.last().boundingBox();
  if (!first || !second) throw new Error('Both turns must be visible');

  expect(first.x).toBe(second.x);
  expect(first.y).toBeLessThan(second.y);
});

test('opening a pair from Runs keeps the unfinished status in comparison', async ({ page }) => {
  await mockOwnerProfile(page, []);
  const runs = [
    { ...career('first'), status: 'abandoned', visibility: 'private' },
    { ...career('second'), visibility: 'private' }
  ];
  await page.route(api + 'runs/' + accountId + '?*', (route) => route.fulfill({ json: runs }));
  for (const run of runs) {
    await page.route(api + 'runs/' + accountId + '/' + run.run_id + '*', (route) =>
      route.fulfill({ json: run })
    );
  }

  await page.goto('/profile/' + accountId + '/runs');
  await page.getByRole('button', { name: 'Compare Grass Wonder' }).first().click();
  await page.getByRole('link', { name: /Use as B to compare/ }).click();

  await expect(page.getByRole('link', { name: 'Change run A' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Change run B' })).toBeVisible();
  await expect(page.getByText('Abandoned', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Log score for Grass Wonder/ })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Copy comparison' })).toHaveCount(0);
});

test('My logs exposes saved sharing settings, public rows link to the named trainer’s runs', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await mockPublicLogs(page);
  await page.route(api + 'training-logs*', (route) =>
    route.fulfill({
      json: [
        { ...records[0], account_id: accountId },
        { ...records[1], name: null }
      ]
    })
  );
  await page.route(api + 'training-logs/' + accountId + '*', (route) =>
    route.fulfill({ json: [{ ...career('first'), visibility: 'unlisted', redact_trainer: true }] })
  );

  await page.goto('/training');
  await expect(page.getByRole('link', { name: 'Sora', exact: true })).toHaveAttribute(
    'href',
    '/profile/' + accountId + '/runs'
  );
  await expect(page.getByRole('link', { name: 'Anonymous', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Share .*run/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Visibility for .*run/i })).toHaveCount(0);
  await page.getByRole('radio', { name: 'My logs' }).click();
  const visibility = page.getByRole('button', { name: /^Visibility for .*run, /i });
  const copy = page.getByRole('button', { name: /^Copy link for .*run/i });
  await expect(visibility).toHaveAccessibleName(/Unlisted$/);
  await expect(copy).toBeVisible();
  await visibility.click();
  await expect(page.getByRole('menuitemradio', { checked: true })).toHaveAccessibleName('Unlisted');
  await page.getByRole('menuitem', { name: 'Sharing options' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('checkbox', { name: /Include full turn history/ })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: /Show trainer profile/ })).not.toBeChecked();
  await page.keyboard.press('Escape');

  await page.route(api + 'runs/' + accountId + '/first/share', (route) =>
    route.fulfill({ status: 409, json: {} })
  );
  await visibility.click();
  await page.getByRole('menuitemradio', { name: 'Private', exact: true }).click();
  await expect(page.getByText(/Could not confirm visibility/)).toBeVisible();
  await expect(visibility).toHaveAccessibleName(/Unlisted$/);

  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async () => {
          throw new Error('Denied');
        }
      }
    });
    document.execCommand = () => false;
  });
  await copy.click();
  await expect(dialog.getByRole('textbox', { name: 'Run link' })).toHaveValue(
    new URL('/run/first', page.url()).href
  );
});

test('private logs require verified access and cannot be shared through the comparison', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await mockPublicLogs(page);
  await page.route(api + 'training-logs/' + accountId + '*', (route) =>
    route.fulfill({ json: records })
  );
  await page.route(api + 'runs/' + accountId + '/first*', (route) =>
    route.fulfill({ json: { ...career('first'), visibility: 'private' } })
  );
  await page.goto('/training');
  await page.getByRole('radio', { name: 'My logs' }).click();
  await page
    .getByRole('link', { name: /Select .* as run A/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: 'My logs' })).toBeVisible();
  await page.getByRole('radio', { name: 'Public', exact: true }).click();
  await page
    .getByRole('link', { name: /Select .* as run B/ })
    .last()
    .click();
  await expect(page.getByRole('heading', { name: /Turn 2/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy comparison' })).toHaveCount(0);
});

test('unverified visitors never request a private log and summary-only shares exclude turns', async ({
  page
}) => {
  let privateRequests = 0;
  await page.route(api + 'runs/**', (route) => {
    privateRequests++;
    return route.fulfill({ json: career('first') });
  });
  await page.goto('/training?a=mine.' + accountId + '.first');
  await expect(page.getByText('Log unavailable')).toBeVisible();
  expect(privateRequests).toBe(0);
  await mockPublicLogs(page);
  await page.route(api + 'shares/runs/first*', (route) =>
    route.fulfill({ json: { ...career('first'), share_scope: 'summary_only' } })
  );
  await page.goto('/training?a=public.first&b=public.second');
  await expect(page.getByText(/no turn history/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Final stats' })).toBeVisible();
  await expect(page.getByRole('slider')).toHaveCount(0);
});

test('recover from unavailable benchmarks and show only exact measured turn ranks', async ({
  page
}) => {
  await mockPublicLogs(page);
  let available = false;
  const band = { p10: 420, p25: 450, p50: 500, p75: 550, p90: 580, p95: 590, p99: 598 };
  const turn_curves = [1, 2, 4].map((turn) => ({
    turn,
    sample_count: 100,
    stat_sum: band,
    stat_cutoffs: Array.from({ length: 101 }, (_, p) => 400 + 2 * p),
    stats_p50: [100, 100, 100, 100, 100],
    sp_p50: 50,
    orange_bonds_p50: 2
  }));
  const dataset = {
    schema_version: 1,
    scenarios: [{ scenario_id: 2, sample_runs: 100, score_percentiles: band, turn_curves }]
  };
  await page.route('**/assets/training/benchmarks.json.gz', (route) =>
    available ? route.fulfill({ json: dataset }) : route.fulfill({ status: 404 })
  );
  await page.goto('/run/first#t=2');
  await expect(page.getByText('Stat pace unavailable.')).toBeVisible();
  await expect(page.locator('.finish')).toContainText('Comparison unavailable');
  await expect(page.locator('.finish .rating-parse')).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'Stat pace' })).toHaveCount(0);

  available = true;
  await page.locator('.history-key').getByRole('button', { name: 'Retry' }).click();

  await expect(page.locator('.turn-bench')).toContainText('Stat pace P50');
  await expect(page.locator('.turn-graph')).toContainText('P50');
  await page.getByRole('radio', { name: 'Grid', exact: true }).click();
  await expect(page.locator('.turn-measure')).toHaveText(['P45', 'P50', '-', 'P60']);
  await expect(page.locator('.turn-bench')).not.toContainText('Next turn');
});

test('open a run directly, keep its effective SP and use the prepared log score when static files are missing', async ({
  page
}) => {
  await mockPublicLogs(page);
  await page.route(api + 'training-logs?*', (route) =>
    route.fulfill({ json: [{ ...records[0], final_skill_ids: [200012, 200132, 200362, 200352] }] })
  );
  await page.route(api + 'shares/runs/first*', (route) =>
    route.fulfill({
      json: {
        ...career('first'),
        summary_metrics: { final_skill_ids: [200012, 200132, 200362, 200352] }
      }
    })
  );
  await page.route('**/assets/training/benchmarks.json.gz', (route) =>
    route.fulfill({ status: 404 })
  );
  await page.route(api + 'log-scores', (route) =>
    route.fulfill({
      json: {
        schema_version: 1,
        scenarios: [
          {
            scenario_id: 2,
            sample_runs: 142,
            score_percentiles: {
              p10: 8000,
              p25: 9000,
              p50: 12000,
              p75: 13100,
              p90: 13900,
              p95: 14400,
              p99: 15000
            },
            turn_curves: []
          }
        ]
      }
    })
  );

  await page.goto('/logs');
  const section = page.getByRole('region', { name: 'Community training runs' });
  await expect(section.getByRole('button', { name: /Log score for .*P90/ })).toBeVisible();
  await expect(section.locator('.sp strong')).toContainText('520');
  await section.getByRole('link', { name: /Open run for Grass Wonder/ }).click();

  await expect(page).toHaveURL('/run/first');
  await expect(page.locator('.rating-parse')).toHaveText('90');
  await expect(page.locator('.effective-sp strong')).toHaveText('520');
  await expect(page.getByRole('radio', { name: 'Stat pace' })).toHaveCount(0);
});

test('recorded inheritance and hint gains open the right turn, with both event odds and missing data explained', async ({
  page
}) => {
  const chars = [1011, 1001, 1002, 1003, 1004, 1005, 1067, 1068];
  await page.route('**/resources/**/affinity.json*', (route) =>
    route.fulfill({
      json: {
        chars,
        aff2: Array(chars.length ** 2).fill(25),
        aff3: Array(chars.length ** 3).fill(10)
      }
    })
  );
  await page.goto('/training?report=example.gm#rng');

  const sparks = page.getByRole('region', { name: 'Inheritance sparks' });
  const overview = page.getByRole('region', { name: 'Run luck', exact: true });
  const scenario = page.getByRole('region', { name: 'Grandmasters luck' });
  await expect(overview).toContainText('Classic sparks');
  await expect(overview.locator('dl > div').filter({ hasText: 'Classic sparks' })).toContainText(
    'P98'
  );
  await expect(overview).toContainText('Senior whites');
  await expect(overview).toContainText('On-stat hints');
  await expect(scenario).toContainText('Red Wisdom');
  await expect(scenario).toContainText('Double Wit shards');
  await expect(overview.locator('.track')).toHaveCount(12);
  await expect(scenario.locator('.track')).toHaveCount(13);
  await expect(
    page.getByRole('region', { name: 'Training luck' }).locator('.series')
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()?.width
  );

  await expect(sparks).toContainText('9 activated');
  await expect(sparks).toContainText('6.7 expected');
  await expect(sparks).toContainText('Shared G1 bonuses excluded');
  await expect(page.getByRole('region', { name: 'Skill hints' })).toContainText('5 hint levels');
  await sparks.getByRole('button', { name: 'Inspect inheritance at turn 55' }).click();
  await expect(page.getByRole('combobox', { name: 'Jump to turn' })).toContainText('Turn 55');

  await page.goto('/training?report=example.a#rng');
  await expect(sparks).toContainText('No inheritance activations recorded');
  await expect(scenario).toHaveCount(0);
  await expect(overview).not.toContainText('Classic sparks');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()?.width
  );
});

test('run luck tracks fit at every layout change and open Wisdom details', async ({ page }) => {
  await page.goto('/training?report=example.gm#rng');
  const overview = page.getByRole('region', { name: 'Run luck', exact: true });
  await expect(overview).toContainText('Any friendship');
  for (const width of [320, 768, 1024, 1200, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const tracks = await overview
      .locator('.track')
      .evaluateAll((bars) => bars.map((bar) => bar.getBoundingClientRect().width));
    expect(tracks.length).toBeGreaterThan(0);
    expect(Math.min(...tracks)).toBeGreaterThan(40);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }

  await page.getByRole('combobox', { name: 'Preferred stat' }).click();
  await page.getByRole('option', { name: 'Wit', exact: true }).click();
  await expect(overview).toContainText('Wit friendship');
  await page.getByRole('button', { name: 'View shard and Wisdom luck' }).click();
  await expect(page.getByText('Wisdom history')).toBeVisible();
});

test('final builds compare actual hints and each inheritance event', async ({ page }) => {
  await page.goto('/training?a=example.gm&b=example.a');
  await page.getByRole('radio', { name: 'Final builds' }).click();

  await expect(page.getByText('Hints received', { exact: true })).toBeVisible();
  await expect(page.getByText('Hint levels', { exact: true })).toBeVisible();
  for (const year of ['Classic', 'Senior']) {
    const row = page.locator('.measure').filter({ hasText: year + ' sparks' });
    await expect(row.locator('strong')).toHaveText([/^[0-9]+$/, '-', '-']);
  }
});

test('log scores stay visible in a comparison and use a single scenario request', async ({
  page
}) => {
  await mockPublicLogs(page);
  let queries = 0;
  await page.route('**/assets/training/benchmarks.json.gz', (route) => {
    queries++;
    return route.fulfill({
      json: {
        schema_version: 1,
        scenarios: [
          {
            scenario_id: 2,
            sample_runs: 200,
            turn_curves: [],
            score_percentiles: {
              p10: 8500,
              p25: 10000,
              p50: 12200,
              p75: 13500,
              p90: 13900,
              p95: 14050,
              p99: 14200
            }
          }
        ]
      }
    });
  });
  await page.goto('/training?a=public.first&b=public.second');
  await expect(page.locator('.pair .standing strong')).toHaveText(['P90', 'P95']);
  await expect(page.getByRole('link', { name: /Open run for .*\(A\)/ })).toHaveAttribute(
    'href',
    '/run/first'
  );
  await expect(page.getByRole('link', { name: /Open run for .*\(B\)/ })).toHaveAttribute(
    'href',
    '/run/second'
  );
  expect(queries).toBe(1);
});

test('event search groups a turn and keeps its filters after inspecting it', async ({ page }) => {
  await page.goto('/training?report=example.gm#events');
  const search = page.getByRole('searchbox', { name: 'Find events' });
  await search.fill('inheritance');
  const turns = page.getByRole('button', { name: /Inspect turn \d+,/ });
  await expect(turns).toHaveCount(2);
  await expect(turns.first()).toContainText('Inheritance');
  await turns.first().click();
  await expect(page).toHaveURL(/#t=31/);
  await page.getByRole('button', { name: 'Events', exact: true }).click();
  await expect(search).toHaveValue('inheritance');
});

test('changing comparison runs keeps the chosen public filters', async ({ page }) => {
  await mockPublicLogs(page);
  await page.goto('/training?region=global&scenario=2&order=best');
  await page
    .getByRole('link', { name: /Select .* as run A/ })
    .first()
    .click();
  await page.getByRole('link', { name: /Select .* as run B/ }).click();
  await page.getByRole('link', { name: 'Change run A' }).click();

  await expect(page).toHaveURL(/b=public.second&scenario=2&region=global&order=best/);
  await expect(page.getByRole('heading', { name: 'Choose run A' })).toBeVisible();
});

test('inspect the peak training on a support or trace inherited sparks', async ({ page }) => {
  await page.goto('/training?report=example.gm#deck');
  const peak = page.getByRole('button', { name: /peak stats .* on turn/ }).first();
  const turn = (await peak.getAttribute('aria-label'))?.match(/turn (\d+)/)?.[1];
  expect(turn).toBeTruthy();
  await peak.click();
  await expect(page.locator('.turn-inspector-head')).toContainText('Turn ' + turn);

  await page.goto('/training?report=example.gm#build');
  const family = page.getByRole('region', { name: 'Run lineage' });
  await expect(family).toContainText('Grandparent 4');
  await expect(family).toContainText('Turf');
  await expect(family.getByRole('button', { name: /White sparks for Parent 1/ })).toBeVisible();

  await page.goto('/training?report=example.gm#t=33');
  await expect(page.locator('.turn-inspector-head')).toContainText('Turn 33');
  await page.goBack();
  await expect(family).toBeVisible();
});
