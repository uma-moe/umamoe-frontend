import type { Page } from '@playwright/test';
import { test, expect } from './fixtures/test';
import { accountId, mockOwnerProfile, mockRecordsAccess, profile } from './fixtures/api';

const otherAccount = '345678901234';
const trainer = '/profile/' + accountId;
const profileApi = '**/api/v4/user/profile/' + accountId;
const publicPath = '/api/v4/companion/training-logs/public/' + accountId;
const publicRuns = '**' + publicPath + '*';
const run = {
  account_id: accountId,
  reference: 'shared-one',
  name: profile.trainer.name,
  card_id: 100101,
  scenario_id: 5,
  run_mode: 'manual',
  region: 'global',
  turn_count: 72,
  rank_score: 14000,
  has_turn_log: true
};

async function switchTrainer(page: Page) {
  await page.evaluate((id) => {
    history.pushState(null, '', '/profile/' + id + '/runs');
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, otherAccount);
}

test.beforeEach(async ({ page }) => {
  await mockRecordsAccess(page);
  await page.route(profileApi, (route) => route.fulfill({ json: profile }));
  const score_percentiles = {
    p10: 8000,
    p25: 12000,
    p50: 16000,
    p75: 19000,
    p90: 21000,
    p95: 22000,
    p99: 24000
  };
  await page.route('**/assets/training/benchmarks.json.gz', (route) =>
    route.fulfill({
      json: {
        schema_version: 1,
        scenarios: [{ scenario_id: 5, sample_runs: 130, score_percentiles, turn_curves: [] }]
      }
    })
  );
});

test('visitors can browse shared runs and compare full logs across pages', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    const { pathname, search } = new URL(request.url());
    if (pathname.startsWith('/api/v4/companion/') && pathname.includes(accountId)) {
      requests.push(pathname + search);
    }
  });

  const runs = Array.from({ length: 26 }, (_, index) => ({
    ...run,
    reference: 'share-' + index,
    has_turn_log: index !== 1,
    completed_at: new Date(Date.UTC(2026, 9, 28 - index)).toISOString()
  }));
  await page.route(publicRuns, (route) => {
    const offset = Number(new URL(route.request().url()).searchParams.get('offset'));
    return route.fulfill({ json: runs.slice(offset) });
  });

  await page.goto(trainer);
  await expect(page.getByRole('link', { name: 'Collection', exact: true })).toHaveAttribute(
    'href',
    trainer + '/collection'
  );
  await page.getByRole('button', { name: 'Jump to', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Runs', exact: true }).click();
  await expect(page).toHaveURL(trainer + '/runs');
  await expect(page.getByRole('heading', { name: 'Public runs' })).toBeVisible();
  const categories = page.getByRole('navigation', { name: 'Record categories' });
  for (const name of ['Trainees', 'Support cards', 'Pulls', 'Runs', 'Rolling luck', 'Replays']) {
    await expect(categories.getByRole('link', { name, exact: true })).toBeVisible();
  }

  const rows = page.locator('.results .line:not(.header)');
  await expect(rows).toHaveCount(25);
  await expect(rows.first().getByRole('link', { name: /^Open run for / })).toHaveAttribute(
    'href',
    '/run/share-0'
  );
  const summary = rows.filter({ hasText: 'Summary only' });
  await expect(summary.locator('a[href="/run/share-1"]').first()).toBeVisible();
  await expect(summary.getByRole('button', { name: /^Compare / })).toHaveCount(0);
  await rows
    .first()
    .getByRole('button', { name: /^Compare / })
    .click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.getByRole('link', { name: /^Use as B to compare / })).toHaveAttribute(
    'href',
    '/training?a=public.share-0&b=public.share-25'
  );
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  expect(requests).toEqual([publicPath + '?offset=0', publicPath + '?offset=25']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    await page.evaluate(() => window.innerWidth)
  );
});

test('public runs stay empty without shared records and respect hidden sections', async ({
  page
}) => {
  await page.route(publicRuns, (route) => route.fulfill({ json: [] }));
  await page.goto(trainer + '/runs');
  await expect(page.getByText('No public runs', { exact: true })).toBeVisible();

  await page.route(publicRuns, (route) => route.fulfill({ status: 403, json: {} }));
  await page.getByRole('button', { name: 'Refresh public runs' }).click();
  await expect(page.getByRole('heading', { name: 'Not sharing', exact: true })).toBeVisible();
});

test('hidden rolling luck and hidden profiles never load training records', async ({ page }) => {
  let runRequests = 0;
  await page.route(publicRuns, (route) => {
    runRequests++;
    return route.fulfill({ json: [run] });
  });
  await page.route(profileApi + '/visibility', (route) =>
    route.fulfill({ json: { profile_hidden: false, hidden_sections: ['rolling_luck'] } })
  );
  await page.goto(trainer + '/runs?view=luck');
  await expect(page.getByRole('heading', { name: 'Not sharing', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Rolling luck', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Runs', exact: true })).toBeVisible();

  await page.route(profileApi, (route) => route.fulfill({ status: 403, json: {} }));
  await page.goto(trainer + '/runs');
  await expect(page.getByText('This profile is hidden')).toBeVisible();
  expect(runRequests).toBe(0);
});

test("a named public report links back to the same trainer's shared runs", async ({ page }) => {
  await page.route(publicRuns, (route) => route.fulfill({ json: [run] }));
  await page.route('**/api/v4/companion/shares/runs/shared-one*', (route) =>
    route.fulfill({
      json: {
        ...run,
        run_id: 'sample',
        share_id: run.reference,
        visibility: 'public',
        share_scope: 'full_replay',
        redact_trainer: false,
        status: 'completed',
        final_stats: { speed: 1230, stamina: 600, power: 820, guts: 400, wit: 700 },
        parents: [],
        deck: [],
        sparks: {},
        summary_metrics: {},
        turn_log: { turns: [{ turn: 1, stats: [110, 90, 90, 90, 90], action: 'speed' }] }
      }
    })
  );

  await page.goto(trainer + '/runs');
  await page.getByRole('link', { name: /^Open run for / }).click();
  await expect(page).toHaveURL('/run/shared-one');
  const back = page.getByRole('link', { name: 'Trainer runs', exact: true });
  await expect(back).toHaveAttribute('href', trainer + '/runs');
  await back.click();
  await expect(page.getByRole('heading', { name: 'Public runs' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Open run for / })).toHaveAttribute(
    'href',
    '/run/shared-one'
  );
});

test('verified owners can reach run sharing from profile visibility', async ({ page }) => {
  await mockOwnerProfile(page, []);
  await page.route('**/api/v4/companion/runs/' + accountId + '*', (route) =>
    route.fulfill({ json: [] })
  );

  await page.goto(trainer + '?visibility=1');
  const dialog = page.getByRole('dialog', { name: 'Manage visibility' });
  await dialog.getByRole('link', { name: 'Manage run sharing' }).click();
  await expect(page).toHaveURL(trainer + '/runs');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('No runs synced yet')).toBeVisible();
});

test("a rejected trainer identity cannot show another trainer's runs", async ({ page }) => {
  await page.route(publicRuns, (route) =>
    route.fulfill({ json: [{ ...run, account_id: '345678901234' }] })
  );
  await page.goto(trainer + '/runs');
  await expect(page.getByText('Records unavailable')).toBeVisible();
  await expect(page.getByRole('link', { name: /^Open run for / })).toHaveCount(0);
});

test('changing trainers starts with the first page and no previous comparison', async ({
  page
}) => {
  const otherTrainer = { ...profile.trainer, account_id: otherAccount, name: 'Sora' };
  const pageOne = Array.from({ length: 26 }, (_, index) => ({
    ...run,
    reference: 'share-' + index
  }));
  await page.route(publicRuns, (route) => {
    const offset = Number(new URL(route.request().url()).searchParams.get('offset'));
    return route.fulfill({ json: pageOne.slice(offset) });
  });
  await page.route('**/api/v4/user/profile/' + otherAccount, (route) =>
    route.fulfill({ json: { ...profile, trainer: otherTrainer } })
  );
  await page.route(
    '**/api/v4/companion/training-logs/public/' + otherAccount + '?offset=0',
    (route) =>
      route.fulfill({ json: [{ ...run, account_id: otherAccount, name: otherTrainer.name }] })
  );

  await page.goto(trainer + '/runs');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: /^Compare / }).click();
  await expect(page.getByRole('button', { name: 'Cancel comparison' })).toBeVisible();

  await switchTrainer(page);

  await expect(page.getByRole('link', { name: /^Open run for / })).toHaveAttribute(
    'href',
    '/run/shared-one'
  );
  await expect(page.getByRole('button', { name: 'Cancel comparison' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Previous', exact: true })).toHaveCount(0);
});

test('leaving an owned profile never requests records for a hidden trainer', async ({ page }) => {
  await mockOwnerProfile(page, []);
  await page.route('**/api/v4/companion/runs/' + accountId + '*', (route) =>
    route.fulfill({ json: [] })
  );
  await page.route('**/api/v4/user/profile/' + otherAccount, (route) =>
    route.fulfill({ status: 403, json: {} })
  );
  const requests: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/v4/companion/') && path.includes(otherAccount)) requests.push(path);
  });

  await page.goto(trainer + '/runs');
  await expect(page.getByText('No runs synced yet')).toBeVisible();
  await switchTrainer(page);
  await expect(page.getByText('This profile is hidden')).toBeVisible();
  expect(requests).toEqual([]);
});
