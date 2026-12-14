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

test.beforeEach(async ({ page }) => {
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
});

test.beforeEach(async ({ page }) => {
  await mockRecordsAccess(page);
});

test('a verified owner can open a full run and return to Companion history', async ({ page }) => {
  await mockOwnerProfile(page, []);
  await page.route(api + 'replays/*', (route) => route.fulfill({ json: [] }));
  await page.route(api + 'tt/**', (route) => route.fulfill({ status: 404, json: {} }));
  await page.route(api + 'analytics/*', (route) =>
    route.fulfill({ json: { manual: [], independent: [] } })
  );
  await page.route(api + 'runs/**', (route) =>
    route.fulfill({ json: route.request().url().includes('include_log=true') ? run : [run] })
  );

  await page.goto('/companion/runs');
  await page.getByRole('link', { name: 'Full run' }).click();

  await page.getByRole('radio', { name: 'Grid', exact: true }).click();
  await expect(page.locator('.turn-cell')).toHaveCount(72);
  await page.locator('.turn-cell').nth(14).click();
  await expect(page).toHaveURL(/\/run\/demo\?from=companion#t=15$/);

  await page.getByRole('link', { name: 'Training runs', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Full run' })).toBeVisible();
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

test('a shared summary never displays the private turn history or owner controls', async ({
  page
}) => {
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

  await page.goto('/training/runs/shared');

  await expect(page.getByText('The trainer shared the summary only.')).toBeVisible();
  await expect(page.locator('.turn-cell')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Publish run' })).toHaveCount(0);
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

test('Sync opens visibility settings and saves training totals to the verified account', async ({
  page
}) => {
  const writes: unknown[] = [];
  await mockOwnerProfile(page, writes);
  await page.route(api + 'prefs/*', (route) => route.fulfill({ json: {} }));
  await page.route(api + 'automation/attestation/*', (route) =>
    route.fulfill({ json: { attested: false } })
  );

  await page.goto('/companion/sync');
  await page.getByRole('link', { name: 'Manage visibility' }).click();
  const dialog = page.getByRole('dialog', { name: 'Manage visibility' });
  await dialog.getByRole('checkbox', { name: 'Training totals' }).uncheck();

  await expect
    .poll(() => writes)
    .toEqual([{ profile_hidden: false, hidden_sections: ['companion_summary'] }]);
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toHaveCount(0);
});
