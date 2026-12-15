import { expect, test } from './fixtures/test';
import { accountId, mockRecordsAccess, mockOwnerProfile } from './fixtures/api';

const trainer = '/profile/' + accountId;
const api = '**/api/v4/companion/';
const run = {
  account_id: accountId,
  run_id: 'demo',
  run_mode: 'manual',
  status: 'completed',
  card_id: 101101,
  scenario_id: 2,
  turn_count: 72,
  has_turn_log: true,
  visibility: 'private',
  region: 'global',
  rank_score: 15460,
  final_stats: { speed: 1200, stamina: 780, power: 1130, guts: 600, wit: 1002 },
  deck: [],
  parents: [],
  sparks: { blue_stars: 3, blue_stat: 'Speed' },
  summary_metrics: { fans: 212345, races_run: 12 },
  turn_log: {
    turns: Array.from({ length: 72 }, (_, idx) => ({
      turn: idx + 1,
      stats: [15, 7, 10, 6, 9].map((v) => v * idx + 90),
      energy: 45 + (idx % 4) * 10,
      skill_points: 10 * idx,
      chosen_facility: idx % 5
    }))
  }
};
const sample = {
  mode: 'manual',
  region: 'global',
  metric: 'blue',
  group_id: 2,
  hits: 3,
  attempts: 10,
  trainers: 1
};

test.beforeEach(async ({ page }) => {
  await mockRecordsAccess(page);
});

test('a trainer can compare award progress and missing titles against the synced population', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await page.route(api + 'achievements/*', (route) =>
    route.fulfill({ json: [{ kind: 'title', item_id: 100102 }] })
  );
  await page.route(api + 'population*', (route) =>
    route.fulfill({ json: { trainers: 1000, owners: { 100102: 850, 100101: 950 } } })
  );
  await page.goto(trainer + '/titles');
  const trusted = page.getByRole('button', { name: 'Details for Trusted Trainer' });
  await expect(trusted).toBeVisible();
  await expect(trusted.getByRole('img', { name: 'Trusted Trainer' })).toBeVisible();
  await expect(page.getByText('85%', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: /Missing/ }).click();
  await expect(trusted).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Details for Rookie Trainer' })).toBeVisible();
  await expect(page.getByText('95%', { exact: true })).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '1');
});

test('runs open as a full page, retain the turn in the link and return to history', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await page.setViewportSize({ width: 320, height: 820 });
  await page.route(api + 'luck/**', (route) =>
    route.fulfill({
      json: {
        personal: [sample],
        community: [{ ...sample, trainers: 80, hits: 10, attempts: 100 }]
      }
    })
  );
  await page.route(api + 'analytics/*', (route) =>
    route.fulfill({ json: { manual: [], independent: [] } })
  );
  await page.route(api + 'runs/**', (route) =>
    route.fulfill({ json: route.request().url().includes('include_log=true') ? run : [run] })
  );
  await page.goto(trainer + '/runs');
  await expect(page.getByText('2 above')).toBeVisible();
  await page.getByRole('link', { name: 'Details', exact: true }).click();
  await page.getByRole('radio', { name: 'Grid', exact: true }).click();
  await expect(page.locator('.turn-cell')).toHaveCount(72);
  await page.locator('.turn-cell').nth(14).click();
  await expect(page).toHaveURL(/\/run\/demo#t=15$/);
  await expect(page.locator('.turn-inspector-head')).toBeInViewport();
  await page.reload();
  await expect(page.locator('.turn-graph .decision')).toContainText('T15 /');
  await expect(page.locator('.turn-inspector-head')).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('button', { name: 'Turn log', exact: false }).first().click();
  await expect(page.locator('.audit-table-scroll tbody tr')).toHaveCount(72);
  await page.getByRole('link', { name: 'Training runs', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Details', exact: true })).toBeVisible();
});

test('a private run never requests data for an unverified visitor', async ({ page }) => {
  let requests = 0;
  await page.route(api + 'runs/**', (r) => {
    requests++;
    return r.fulfill({ json: run });
  });
  await page.goto(trainer + '/run/demo');
  await expect(page.getByText('Private training run', { exact: true })).toBeVisible();
  expect(requests).toBe(0);
});

test('ranking links respect anonymous entries and shared summaries cannot show turn data', async ({
  page
}) => {
  const entry = {
    position: 1,
    total: 2,
    score: 15460,
    account_id: accountId,
    name: 'Sora',
    card_id: 101101,
    scenario_id: 2,
    share_id: 'shared',
    full_log: false
  };
  await page.route(api + 'rankings*', (route) =>
    route.fulfill({
      json: [entry, { ...entry, position: 2, name: 'Hidden name', account_id: null }]
    })
  );
  await page.route(api + 'shares/runs/shared*', (route) =>
    route.fulfill({
      json: {
        ...run,
        visibility: 'public',
        share_id: 'shared',
        share_scope: 'summary_only',
        redact_trainer: true
      }
    })
  );
  await page.goto('/rankings/runs');
  await expect(page.getByText('Anonymous', { exact: true })).toBeVisible();
  await expect(page.getByText('Hidden name', { exact: true })).toHaveCount(0);
  const links = page.getByRole('link', { name: 'Summary', exact: true });
  await expect(links).toHaveCount(1);
  await links.click();
  await expect(page.getByText('The trainer shared the summary only.')).toBeVisible();
  await expect(page.locator('.turn-cell')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Publish run' })).toHaveCount(0);
});

test('pull luck is computed across all pages and filtered by selected banner', async ({ page }) => {
  await mockOwnerProfile(page, []);
  const pull = { ...sample, mode: '', region: '', metric: 'support', group_id: 97 };
  await page.route(api + 'luck/**', (r) =>
    r.fulfill({
      json: {
        personal: [pull, { ...pull, group_id: 98 }],
        community: [{ ...pull, trainers: 10, attempts: 100, hits: 10 }]
      }
    })
  );
  await page.route(api + 'gacha/**', (r) =>
    r.fulfill({ json: { summary: { total_pulls: 20 }, pulls: [] } })
  );
  await page.goto(trainer + '/scouts');
  await expect(page.getByText('6 of 20 pulls')).toBeVisible();
  const comparison = page.getByRole('region', { name: 'Pull luck' });
  await expect(comparison.getByText('2 above expected')).toBeVisible();
  await comparison.getByRole('button', { name: 'How SSR rate is calculated', exact: true }).click();
  await expect(comparison.getByText('3 / 1.0 observed / expected')).toBeVisible();
  await expect(comparison.getByText('10 matched pulls of 20')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('combobox', { name: 'Pull banner' }).click();
  await page.getByRole('option', { name: /Banner #98/ }).click();
  await expect(page.getByText('3 of 10 pulls')).toBeVisible();
  await expect(page.getByText('Waiting for 10 trainers in a matching group')).toBeVisible();
});

test('switching award rankings updates scores and links to the selected record', async ({
  page
}) => {
  const trainerRecord = {
    position: 1,
    total: 1,
    account_id: accountId,
    name: 'Sora',
    titles: 10,
    trophies: 12
  };
  await page.route(api + 'rankings*', (route) => {
    const board = new URL(route.request().url()).searchParams.get('board');
    const score = board === 'titles' ? 10 : 22;
    return route.fulfill({ json: [{ ...trainerRecord, score }] });
  });

  await page.goto('/rankings/achievements');
  const trainerLink = page.getByRole('link', { name: 'Sora', exact: true });
  await expect(trainerLink).toHaveAttribute('href', trainer + '/achievements');
  await expect(page.getByRole('cell', { name: '22', exact: true })).toBeVisible();

  const titlesRequest = page.waitForRequest(
    (request) => new URL(request.url()).searchParams.get('board') === 'titles'
  );
  await page.getByRole('radio', { name: 'Titles', exact: true }).click();
  await titlesRequest;
  await expect(trainerLink).toHaveAttribute('href', trainer + '/titles');
  await expect(page.getByRole('cell', { name: '10', exact: true })).toHaveClass(/primary/);
});

test('a verified owner can publish a full log and then take it private', async ({ page }) => {
  await mockOwnerProfile(page, []);
  const updates: unknown[] = [];
  let published = false;
  await page.route(api + 'prefs/*', (route) =>
    route.fulfill({ json: { allow_anon_aggregates: true } })
  );
  await page.route(api + 'runs/**', (route) => {
    if (route.request().method() === 'PATCH') {
      updates.push(route.request().postDataJSON());
      published = updates.length === 1;
    }

    return route.fulfill({
      json: {
        ...run,
        visibility: published ? 'public' : 'private',
        share_id: published ? 'public-link' : null
      }
    });
  });
  await page.goto(trainer + '/run/demo');
  await page.getByRole('button', { name: 'Publish run' }).click();
  const fullLog = page.getByRole('checkbox', { name: /Include full turn history/ });
  await expect(fullLog).not.toBeChecked();
  await fullLog.check();
  await page.getByRole('button', { name: 'Publish publicly' }).click();
  await page.getByRole('button', { name: 'Make run private' }).click();
  await page.getByRole('button', { name: 'Make private' }).click();
  await expect(page.getByRole('button', { name: 'Publish run' })).toBeVisible();
  expect(updates).toEqual([
    { visibility: 'public', share_scope: 'full_replay', redact_trainer: false },
    { visibility: 'private', share_scope: 'summary_only', redact_trainer: true }
  ]);
});

test('the website links from the homepage to both public boards and trainer profiles', async ({
  page
}) => {
  const entry = {
    position: 1,
    total: 1,
    score: 15460,
    account_id: accountId,
    name: 'Sora',
    card_id: 101101,
    scenario_id: 2,
    titles: 2,
    trophies: 3
  };
  await page.route(api + 'rankings*', (route) => route.fulfill({ json: [entry] }));
  await page.route('**/api/v4/rankings/**', (route) => route.fulfill({ json: [] }));
  await page.goto('/');
  await page.locator('.home a[href="/rankings"]').first().click();
  const tabs = page
    .locator('[aria-label="Rankings"]')
    .filter({ has: page.locator('a[href="/rankings/runs"]') })
    .last();
  await tabs.getByRole('link', { name: 'Run rankings' }).click();
  await expect(page.getByRole('table', { name: 'Run rankings' })).toBeVisible();
  await tabs.getByRole('link', { name: 'Achievements' }).click();
  const board = page.getByRole('table', { name: 'Achievement rankings' });
  await expect(board).toBeVisible();
  await board.getByRole('link', { name: 'Sora' }).click();
  await expect(page).toHaveURL(new RegExp(trainer + '/achievements$'));
});
