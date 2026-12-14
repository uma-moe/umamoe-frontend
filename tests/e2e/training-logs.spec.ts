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
  await page.getByRole('radio', { name: 'Different 1' }).click();
  await expect(page.locator('.list button')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Inspect A' })).toHaveAttribute(
    'href',
    '/training/runs/first#t=2'
  );
  await page.getByRole('link', { name: 'Swap A / B' }).click();
  await expect(page.getByRole('button', { name: /First different choice/ })).toContainText(
    'Speed / Wit'
  );
  await page.getByRole('link', { name: 'Change run A' }).click();
  await expect(page.getByRole('link', { name: /Select .* as run A/ })).toHaveCount(1);
});

test('the example links to a turn, charts gains, and compares final builds on a phone', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 820 });
  await mockPublicLogs(page);
  await page.goto('/training');
  await page.getByRole('link', { name: 'View example' }).click();
  await expect(page.getByRole('heading', { name: /Turn 9/ })).toBeVisible();
  await page
    .getByRole('group', { name: 'Nearby decisions' })
    .getByRole('button', { name: /Turn 10,/ })
    .click();
  await expect(page.getByRole('heading', { name: /Turn 10/ })).toBeVisible();
  await page.getByRole('radio', { name: 'Gains' }).click();
  await page.getByRole('button', { name: /Biggest stat swing/ }).click();
  const scrubber = page.getByRole('slider', { name: 'Inspect turn' });
  await expect(scrubber).toHaveValue('37');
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
  await page.goto('/training/runs/first#t=2');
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
