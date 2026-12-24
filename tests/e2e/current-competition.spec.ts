import { expect, test, type Page } from './fixtures/test';
import { accountId, mockOwnerProfile, mockRecordsAccess } from './fixtures/api';
import catalog from '../fixtures/resources/profile_catalog.json' with { type: 'json' };

const api = '**/api/v4/companion/';
const meeting = api + 'cm/' + accountId;
const league = api + 'loh/' + accountId;

async function schedule(page: Page, kind: 'cm' | 'loh', id: number, phase: number) {
  const hour = 3600000;
  const start = Date.now() - hour;
  const competitions = [0, 1, 2].map((number) => ({
    kind,
    region: 'global',
    id,
    phase: number,
    start: start + (number - phase) * hour * 2,
    end: start + (number - phase + 1) * hour * 2 - 1
  }));
  await page.route('**/resources/**/profile_catalog.json*', (route) =>
    route.fulfill({ json: { ...catalog, competitions } })
  );
}

test('My event only opens verified trainers and keeps non-owners out of personal results', async ({
  page
}) => {
  await mockRecordsAccess(page);
  await page.route('**/api/auth/accounts', (r) =>
    r.fulfill({ json: [{ verification_status: 'pending', account_id: accountId }] })
  );
  const reads: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('/companion/cm/') || req.url().includes('/companion/loh/'))
      reads.push(req.url());
  });

  for (const kind of ['cm', 'loh']) {
    await page.goto('/logs/' + kind + '/current?trainer=' + accountId);
    await expect(page.getByRole('link', { name: 'Link trainer' })).toHaveAttribute(
      'href',
      '/settings'
    );
  }
  expect(reads).toEqual([]);
});

test('an active cup can show a forecast before any race has a matched replay', async ({ page }) => {
  await mockOwnerProfile(page, []);
  await schedule(page, 'cm', 1, 1);
  await page.route(meeting, (route) =>
    route.fulfill({ json: [{ cm_id: 1, round_no: 1, wins: 3, losses: 2 }] })
  );
  await page.route(meeting + '/chara-stats', (route) => route.fulfill({ json: [] }));
  await page.route(meeting + '/win-rates', (route) => route.fulfill({ json: [] }));
  await page.route(api + 'cm-scores', (route) =>
    route.fulfill({ json: { schema_version: 1, events: [] } })
  );

  await page.goto('/profile/' + accountId + '/cm?event=1');
  const forecast = page.getByRole('region', { name: 'Race forecast' });
  await expect(forecast).toContainText('Next race WR');
  await expect(forecast).toContainText('50%');
  await expect(forecast).toContainText('3W / 2L so far');
  await forecast.getByRole('button', { name: 'About Next race WR' }).click();
  await expect(page.getByText(/It starts with one win per team/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Aggregated WR' })).toHaveCount(0);
  await expect(page.getByRole('slider', { name: 'Inspect win total' })).toHaveCount(0);
});

test('CM follows this cup and refreshes in the background without closing the runner list', async ({
  page
}) => {
  await page.clock.install({ time: new Date() });
  await mockOwnerProfile(page, []);
  await schedule(page, 'cm', 1, 1);
  let wins = 0;
  await page.route(api + 'competition-logs?*', (r) => r.fulfill({ json: [] }));
  await page.route(api + 'competition-logs/events?*', (r) => r.fulfill({ json: [] }));
  await page.route(api + 'cm-scores', (r) =>
    r.fulfill({ json: { schema_version: 1, events: [] } })
  );
  await page.route(meeting + '/win-rates', (r) =>
    r.fulfill({
      json: [
        { cm_id: 1, round_no: 1, race_num: 1, runs: 1000, team_wins: 200, won: false },
        { cm_id: 1, round_no: 1, race_num: 2, runs: 1000, team_wins: 500, won: false }
      ]
    })
  );
  await page.route(meeting + '/chara-stats', (r) =>
    r.fulfill({
      json: [
        { cm_id: 1, trained_chara_id: 8, card_id: 101101, race_count: wins + 2, win_count: wins }
      ]
    })
  );
  await page.route(meeting, (r) =>
    r.fulfill({
      json: [
        { cm_id: 6, round_no: 3, wins: 1, losses: 0, final_rank: 1 },
        { cm_id: 1, round_no: 1, wins, losses: 2 }
      ]
    })
  );
  await page.goto('/logs/cm');
  await page.getByRole('link', { name: 'My event / Champions Meeting' }).click();
  await expect(page).toHaveURL('/logs/cm/current');
  const summary = page.locator('.report-summary');
  await expect(summary).toContainText('Taurus Cup');
  await expect(summary).toContainText('0% WR');
  const progress = page.getByRole('region', { name: 'Event schedule' });
  await expect(progress.locator('[aria-current=step]')).toContainText('0W / 2L');
  await expect(progress.getByRole('link', { name: 'Event logs' })).toHaveAttribute(
    'href',
    '/logs/cm?event=1'
  );
  const forecast = page
    .getByRole('region', { name: 'Matched races' })
    .locator('.kpi')
    .filter({ hasText: 'Next race WR' });
  await expect(forecast).toContainText('20%');
  await expect(forecast).toContainText('0W / 2L so far');
  const total = page.getByRole('slider', { name: 'Inspect win total' });
  await total.press('End');
  await expect(total).toHaveAttribute('aria-valuenow', '2');
  await expect(total).toHaveAttribute('aria-valuetext', /exactly 10\.00%/);
  const updatedOdds = page.waitForResponse((r) => r.url().endsWith('/win-rates'));
  await page.clock.fastForward(61000);
  await updatedOdds;
  await expect(total).toHaveAttribute('aria-valuenow', '2');

  await page.getByRole('button', { name: 'Aggregated WR', exact: true }).click();
  const comparison = page.getByRole('region', { name: 'Win rate comparison' });
  await expect(comparison).toContainText('0W / 2L');
  wins = 1;
  await page.clock.fastForward(61000);
  await expect(comparison).toContainText('1W / 2L');
  await expect(comparison).toContainText('2 of 3 with simulations');
  const updated = comparison.locator('.kpi').filter({ hasText: 'Next race WR' });
  await expect(updated).toContainText('33.3%');
  await expect(updated).toContainText('1W / 2L so far');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Aggregated WR', exact: true })).toHaveAttribute(
    'aria-expanded',
    'false'
  );

  const runners = page.getByRole('radio', { name: 'Runners', exact: true });
  await runners.click();
  wins = 2;
  await page.clock.fastForward(61000);
  await expect(summary).toContainText('50% WR');
  await expect(runners).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('2 / 4 wins', { exact: true })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('CM #6');
});

test('LoH waits for the selected league, displays partial points and retains them on a failed refresh', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await schedule(page, 'loh', 4, 1);
  let played = false;
  await page.route(league, (r) =>
    r.fulfill({
      json: {
        results: played
          ? [
              {
                heroes_id: 4,
                stage: 1,
                region: 'global',
                league_score: 1705,
                perfect_league_score: 2000
              }
            ]
          : [{ heroes_id: 3, league_score: 8500 }],
        chara_stats: []
      }
    })
  );
  await page.goto('/logs/loh/current?trainer=999999');
  await expect(page.getByText('Waiting for League of Heroes #4 results.')).toBeVisible();
  await expect(page.getByText('8,500 pts')).toHaveCount(0);
  played = true;
  const refresh = page.getByRole('button', { name: 'Refresh results' });
  await refresh.click();
  const summary = page.locator('.report-summary');
  await expect(summary).toContainText('1,705 pts');
  await expect(summary).toContainText('League score');
  await expect(summary).not.toContainText('Team WR');
  await expect(summary).not.toContainText('0% WR');
  await page.route(league, (r) => r.fulfill({ status: 503, json: {} }));
  await refresh.click();
  await expect(page.getByText(/Refresh failed/)).toBeVisible();
  await expect(summary).toContainText('1,705 pts');

  await page.route(league, (r) => r.fulfill({ status: 403, json: {} }));
  await refresh.click();
  await expect(page.getByRole('heading', { name: 'Not sharing', exact: true })).toBeVisible();
  await expect(summary).toHaveCount(0);
});

test('an unscheduled league can be followed manually without claiming it is active', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await page.route('**/resources/**/profile_catalog.json*', (r) =>
    r.fulfill({ json: { ...catalog, competitions: [] } })
  );
  await page.route(league, (r) =>
    r.fulfill({ json: { results: [{ heroes_id: 3, stage: 1, league_score: 0 }], chara_stats: [] } })
  );
  await page.goto('/logs/loh/current');
  await expect(page.getByText('No active event on the calendar')).toBeVisible();
  await page.getByText('Choose event', { exact: true }).click();
  await page.getByRole('option', { name: 'League of Heroes #3' }).click();
  await expect(page.locator('.report-summary')).toContainText('0 pts');
  await expect(page.getByText('In progress', { exact: false })).toHaveCount(0);
});
