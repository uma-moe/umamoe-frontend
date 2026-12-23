import { expect, test, type Page } from './fixtures/test';
import catalog from '../fixtures/resources/profile_catalog.json' with { type: 'json' };
import { accountId, mockRecordsAccess, profile } from './fixtures/api';

const api = '**/api/v4/companion/';
const meeting = {
  kind: 'cm',
  event: 1,
  account_id: accountId,
  name: 'Parity Trainer',
  cards: [101101],
  updated_at: '2026-12-10',
  league: 'graded',
  wins: 5,
  losses: 1,
  final: 1,
  rounds: 2
};
const league = {
  kind: 'loh',
  event: 3,
  account_id: accountId,
  name: 'Parity Trainer',
  cards: [101101],
  updated_at: '2026-12-11',
  score: 24400,
  ranking: 24,
  wins: 3,
  losses: 2,
  region: 'global',
  finalist: false
};

async function reports(page: Page) {
  await page.route(api + 'cm-scores', (route) =>
    route.fulfill({
      json: {
        schema_version: 1,
        events: [
          {
            event: 1,
            league: 'graded',
            sample_trainers: 107,
            cutoffs: Array.from({ length: 101 }, (_, i) => i * 8000)
          }
        ]
      }
    })
  );
  await page.route(api + 'competition-logs?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get('trainer') === 'missing') return route.fulfill({ json: [] });
    return route.fulfill({ json: params.get('kind') === 'cm' ? [meeting] : [league] });
  });
  await page.route(api + 'competition-logs/events?*', (r) => r.fulfill({ json: [3, 2, 1] }));
  await page.route('**/api/v4/user/profile/' + accountId, (r) => r.fulfill({ json: profile }));
  await page.route(api + 'cm/' + accountId, (r) =>
    r.fulfill({
      json: [
        { cm_id: 3, round_no: 1, wins: 4, losses: 1, league: 'graded' },
        { cm_id: 1, round_no: 1, wins: 4, losses: 1, league: 'graded' },
        { cm_id: 1, round_no: 3, wins: 1, losses: 0, final_rank: 1, league: 'graded' }
      ]
    })
  );
  await page.route(api + 'cm/' + accountId + '/chara-stats', (r) => r.fulfill({ json: [] }));
  await page.route(api + 'loh/' + accountId, (r) =>
    r.fulfill({
      json: {
        results: [{ heroes_id: 3, league_score: 24400, ranking: 24, wins: 3, losses: 2 }],
        chara_stats: []
      }
    })
  );
}

test.beforeEach(async ({ page }) => {
  await mockRecordsAccess(page);
  await reports(page);
  await page.route(api + 'training-logs?*', (route) =>
    route.fulfill({
      json: [
        {
          reference: 'latest',
          completed_at: '2026-12-17',
          card_id: 101101,
          scenario_id: 5,
          turn_count: 78,
          rank_score: 21000,
          region: 'global',
          name: 'Sora'
        }
      ]
    })
  );
  const band = {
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
        scenarios: [{ scenario_id: 5, sample_runs: 130, score_percentiles: band, turn_curves: [] }]
      }
    })
  );
});

test('open a specific shared competition report without linking a personal trainer', async ({
  page
}) => {
  await page.goto('/logs');
  const cm = page.getByRole('region', { name: 'Champions Meeting uploads' });
  await expect(cm).toContainText('83.3%');
  await expect(cm).toContainText('5W / 1L');
  await expect(cm).toContainText('Provisional');
  const score = await cm.getByText(/^P\d+$/).innerText();
  await cm.getByRole('link', { name: 'Open Parity Trainer / Taurus Cup' }).click();
  await expect(page).toHaveURL('/logs/cm/' + accountId + '/1');
  const history = page.getByRole('region', { name: 'Competition history' });
  await expect(history).toContainText('Taurus Cup');
  await expect(history).not.toContainText('Cancer Cup');
  await expect(history).toContainText('83.3% WR');
  await expect(history).toContainText(score);
  await expect(history).toContainText('Provisional');
  await page.getByRole('link', { name: 'Same event' }).click();
  await expect(page).toHaveURL('/logs/cm?event=1');
  await page.goto('/logs/cm/' + accountId + '/99');
  await expect(page.getByText('Report unavailable', { exact: true })).toBeVisible();
  await expect(page.getByText('Cancer Cup')).toHaveCount(0);

  await page.goto('/logs/loh');
  await expect(page.getByRole('region', { name: 'League of Heroes uploads' })).toContainText('60%');
  await page.getByRole('link', { name: 'Open Parity Trainer / League of Heroes #3' }).click();
  await expect(history).toContainText('24,400 pts');
  await expect(history).toContainText('60% WR');
  await expect(history).toContainText('#24');
});

test('filter community event reports, recover empty searches and preserve the filters in the URL', async ({
  page
}) => {
  await page.goto('/logs/cm');
  await page.getByRole('combobox', { name: 'Cup' }).click();
  await page.getByRole('option', { name: 'Taurus Cup' }).click();
  const search = page.getByRole('searchbox', { name: 'Trainer' });
  await search.fill('missing');
  await expect(page.getByText('No matching reports.', { exact: false })).toBeVisible();
  await expect(page).toHaveURL(/event=1&trainer=missing$/);
  await page.reload();
  await expect(search).toHaveValue('missing');
  await search.fill('Parity');
  await expect(page.getByRole('link', { name: 'Open Parity Trainer / Taurus Cup' })).toBeVisible();
  await expect(page).toHaveURL(/event=1&trainer=Parity$/);
});

test('cup WR opens the aggregate for just that upload and preserves the feed', async ({ page }) => {
  let loads = 0;
  const race = { cm_id: 1, round_no: 1, race_num: 1, team_wins: 300, runs: 1000, won: true };
  await page.route(api + 'cm/' + accountId + '/win-rates?cm_id=1', (route) => {
    loads += 1;
    return route.fulfill({
      json: [
        race,
        { ...race, race_num: 2, won: false },
        { ...race, round_no: 2, team_wins: 900 },
        { ...race, cm_id: 2, team_wins: 1000 }
      ]
    });
  });

  await page.goto('/logs/cm?event=1');
  const button = page.getByRole('button', { name: /Aggregated WR \/ Parity Trainer/ });
  await expect(button).toHaveAttribute('aria-haspopup', 'dialog');
  await expect(button).toHaveAccessibleName(/83\.3% .*5W \/ 1L/);
  await expect(button).toHaveCSS('border-top-width', '0px');
  expect(loads).toBe(0);

  await button.getByText('5W / 1L').click();

  const dialog = page.getByRole('dialog', { name: 'Aggregated WR' });
  await expect(dialog).toContainText('5W / 1L');
  await expect(dialog).toContainText('3 of 6 with simulations');
  await expect(dialog).toContainText('66.7%');
  await expect(dialog).toContainText('50%');
  await expect(dialog.getByRole('slider')).toHaveAttribute('aria-valuemax', '3');
  expect(loads).toBe(1);

  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();
  await expect(page).toHaveURL('/logs/cm?event=1');
});

test('the aggregate keeps actual results available when simulations are missing or offline', async ({
  page
}) => {
  let offline = true;
  await page.route(api + 'cm/' + accountId + '/win-rates?cm_id=1', (route) =>
    offline ? route.fulfill({ status: 503 }) : route.fulfill({ json: [] })
  );

  await page.goto('/logs/cm');
  await page.getByRole('button', { name: /Aggregated WR \/ Parity Trainer/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Aggregated WR' });
  await expect(dialog).toContainText('Calculated WR unavailable');
  await expect(dialog).toContainText('83.3% WR');

  offline = false;
  await dialog.getByRole('button', { name: 'Retry' }).click();
  await expect(dialog).toContainText('No matched races yet');
  await expect(dialog).toContainText('5W / 1L');
  await expect(dialog.getByRole('slider')).toHaveCount(0);
});

test('CM groups rounds by cup and keeps the selected server through an upload', async ({
  page
}) => {
  const cup = { id: 1, name: 'JP Taurus', venue: 'Tokyo', ground: 1, distance: 2400 };
  const now = Date.now();
  const competitions = [1, 2].map((phase) => ({
    id: 1,
    region: 'jp',
    kind: 'cm',
    phase,
    start: now - 60000,
    end: now + 60000
  }));
  await page.route('**/resources/**/profile_catalog.json*', (route) =>
    route.fulfill({ json: { ...catalog, meetingsJp: [cup], competitions } })
  );
  await page.route(api + 'competition-logs/events?*', (route) => {
    const region = new URL(route.request().url()).searchParams.get('region');
    return route.fulfill({ json: region === 'jp' ? [1] : [1, 2] });
  });
  await page.route(api + 'competition-logs?*', (route) => {
    const region = new URL(route.request().url()).searchParams.get('region');
    const name = region === 'jp' ? 'JP Trainer' : 'Global Trainer';
    return route.fulfill({ json: [{ ...meeting, name, region, round_no: 2 }] });
  });
  await page.route(api + 'cm/' + accountId, (route) =>
    route.fulfill({
      json: [
        { cm_id: 1, region: 'jp', round_no: 1, wins: 3, losses: 1 },
        { cm_id: 1, region: 'jp', round_no: 2, wins: 2, losses: 0 }
      ]
    })
  );

  await page.goto('/logs/cm?event=2');
  await expect(page.getByRole('link', { name: /Open Global Trainer/ })).toBeVisible();
  await page.getByRole('radio', { name: 'JP', exact: true }).click();
  await expect(page).toHaveURL('/logs/cm?region=jp');
  const enter = page.getByRole('link', { name: 'Open JP Trainer / JP Taurus' });
  await expect(enter).toHaveText('');
  await expect(page.getByText(/Round [12]/)).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Cup' }).click();
  await expect(page.getByRole('option')).toHaveCount(2);
  await page.getByRole('option', { name: 'JP Taurus' }).click();
  await enter.click();
  await expect(page).toHaveURL('/logs/cm/' + accountId + '/1?region=jp');
  await expect(page.locator('.report-summary')).toContainText('JP Taurus');
  await expect(page.locator('.report-summary')).toContainText('83.3% WR');
  await page.getByRole('link', { name: 'Same event' }).click();
  await expect(page).toHaveURL('/logs/cm?event=1&region=jp');
  await expect(page.getByRole('radio', { name: 'JP', exact: true })).toBeChecked();
  await page.getByRole('radio', { name: 'Global', exact: true }).click();
  await expect(page).toHaveURL('/logs/cm');
  await expect(page.getByRole('link', { name: /Open Global Trainer/ })).toBeVisible();
});

test('scenario filter opens matching training runs with their score and ordering', async ({
  page
}) => {
  await page.goto('/logs');
  const section = page.getByRole('region', { name: 'Community training runs' });
  await expect(section.getByRole('link', { name: 'Grass Wonder', exact: true })).toHaveAttribute(
    'href',
    '/run/latest'
  );
  const completion = 'time[datetime="2026-12-17"]:visible';
  await expect(section.locator(completion)).toContainText('17 Dec 2026');

  const option = section.getByRole('button', { name: 'Grandmasters' });
  if (await option.count()) {
    await expect(option).toContainText('130 in sample');
    await option.click();
  } else {
    await section.getByRole('combobox').click();
    await page.getByRole('option', { name: 'Grandmasters' }).click();
  }
  await section.getByRole('radio', { name: 'Highest rating' }).click();
  const request = page.waitForRequest(
    (req) =>
      req.url().includes('/training-logs?') &&
      req.url().includes('scenario=5') &&
      req.url().includes('best=true')
  );
  await section.getByRole('link', { name: 'Browse runs' }).click();
  await request;
  await expect(page.getByRole('radio', { name: 'Highest rating' })).toBeChecked();
  await expect(page.locator('.standing strong')).toHaveText('P90');
  await expect(page.locator(completion)).toContainText('17 Dec 2026');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()?.width
  );
});

test('a competition outage does not block the rest of the logs and retries just that feed', async ({
  page
}) => {
  let failed = true;
  await page.route(api + 'competition-logs?*', (route) => {
    if (failed && route.request().url().includes('kind=cm'))
      return route.fulfill({ status: 503, json: {} });
    return route.fallback();
  });
  await page.setViewportSize({ width: 320, height: 810 });
  await page.goto('/logs');
  await expect(page.getByRole('link', { name: 'Compare Grass Wonder' })).toBeVisible();
  await expect(page.getByText('24,400 pts')).toBeVisible();
  const cm = page.getByRole('region', { name: 'Champions Meeting uploads' });
  await expect(cm.getByText(/Could not load reports/)).toBeVisible();
  failed = false;
  await cm.getByRole('button', { name: 'Retry' }).click();
  await expect(cm).toContainText('83.3%');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('a full CM sweep earns P100 while one unbeaten entry stays provisional', async ({ page }) => {
  const sweep = { ...meeting, wins: 80, losses: 0, full_entry: true, final: null };
  const lobby = {
    ...meeting,
    account_id: '54321',
    wins: 5,
    losses: 0,
    full_entry: false,
    final: null
  };
  await page.route(api + 'competition-logs?*', (route) => route.fulfill({ json: [sweep, lobby] }));

  await page.goto('/logs/cm');

  const rows = page.getByRole('region', { name: 'Champions Meeting uploads' }).locator('.entry');
  await expect(rows.first()).toContainText('100%');
  await expect(rows.first()).toContainText('P100');
  await expect(rows.last()).toContainText('100%');
  await expect(rows.last()).toContainText('P71');
  await expect(rows.last()).toContainText('Provisional');
  await page.getByRole('button', { name: 'How CM scores work' }).click();
  await expect(page.getByRole('dialog', { name: 'How CM scores work' })).toContainText('40 wins');
  await page.keyboard.press('Escape');
  await page.route(api + 'cm/' + accountId, (route) =>
    route.fulfill({
      json: [1, 2].map((round_no) => ({
        cm_id: 1,
        round_no,
        league: 'graded',
        wins: 40,
        losses: 0
      }))
    })
  );
  await rows.first().getByRole('link').click();

  const history = page.getByRole('region', { name: 'Competition history' });
  await expect(history).toContainText('80W / 0L');
  await expect(history).toContainText('P100');
});

test('missing CM comparisons leave the record visible and allow a retry', async ({ page }) => {
  let offline = true;
  await page.route(api + 'cm-scores', (route) => {
    if (offline) return route.fulfill({ status: 503, json: {} });

    return route.fallback();
  });
  await page.goto('/logs/cm');
  const cm = page.getByRole('region', { name: 'Champions Meeting uploads' });
  await expect(cm).toContainText('83.3%');
  await expect(cm).toContainText('Offline');
  await page.getByRole('button', { name: 'How CM scores work' }).click();
  offline = false;
  await page.getByRole('button', { name: 'Retry scores' }).click();
  await expect(cm).toContainText('Provisional');
});

for (const kind of ['cm', 'loh'] as const) {
  test(
    'follow an active ' + kind + ' report from Logs to Profile and refresh it in place',
    async ({ page }) => {
      const cm = kind === 'cm';
      const phase = cm ? 'Round 1' : 'Main stage';
      const event = cm ? 1 : 3;
      const source = cm ? meeting : league;
      const now = Date.now();
      const competitions = [
        { kind, region: 'global', id: event, phase: 1, start: now - 60000, end: now + 3600000 }
      ];
      let wins = 0;
      await page.route('**/resources/**/profile_catalog.json*', (route) =>
        route.fulfill({ json: { ...catalog, competitions } })
      );
      await page.route(api + 'competition-logs?*', (route) =>
        route.fulfill({
          json: [{ ...source, wins, losses: 2, round_no: 1, stage: 1, final: null }]
        })
      );
      await page.route(api + 'cm/' + accountId + '/win-rates', (route) =>
        route.fulfill({ json: [] })
      );
      await page.route(api + 'cm/' + accountId + '/chara-stats', (route) =>
        route.fulfill({
          json: [{ trained_chara_id: 8, cm_id: 1, card_id: 101101, race_count: 2, win_count: wins }]
        })
      );
      await page.route(api + kind + '/' + accountId, (route) => {
        const result = { wins, losses: 2, region: 'global' };
        const rows = cm
          ? [
              { ...result, cm_id: 1, round_no: 1 },
              { cm_id: 4, round_no: 3, wins: 1, losses: 0 }
            ]
          : {
              results: [
                { ...result, heroes_id: 3, stage: 1, league_score: 0 },
                { heroes_id: 4, league_score: 22000 }
              ],
              chara_stats: [
                {
                  trained_chara_id: 8,
                  heroes_id: 3,
                  card_id: 101101,
                  rank_count_1: wins,
                  rank_count_2: 2
                }
              ]
            };
        return route.fulfill({ json: rows });
      });
      await page.goto('/logs/' + kind);
      if (cm) {
        await expect(page.getByText('Round 1', { exact: true })).toHaveCount(0);
        await page.getByRole('combobox', { name: 'Cup' }).click();
        await page.getByRole('option', { name: 'Taurus Cup' }).click();
      } else {
        await page.getByRole('button', { name: new RegExp('GLOBAL / ' + phase) }).click();
      }

      await expect(page).toHaveURL('/logs/' + kind + '?event=' + event);
      await page.getByRole('link', { name: /Open Parity Trainer/ }).click();

      const summary = page.locator('.report-summary');
      await expect(summary).toContainText('In progress / ' + phase);
      await expect(summary).toContainText('0% WR');
      const publicSummary = await summary.innerText();
      await page.getByRole('radio', { name: 'Runners', exact: true }).click();
      const runner = page.locator('.runner-line');
      await expect(runner).toHaveCount(1);
      const details = runner.getByRole('button', { name: /Details for/ });
      if (cm) {
        await expect(details).toHaveCount(0);
      } else {
        await expect(details).toBeVisible();
      }

      await page.getByRole('link', { name: 'Profile', exact: true }).click();
      await expect(page).toHaveURL('/profile/' + accountId + '/' + kind + '?event=' + event);
      await expect(summary).toContainText('In progress / ' + phase);
      await expect(summary).toHaveText(publicSummary, { useInnerText: true });
      wins = 2;
      await page.getByRole('button', { name: 'Refresh results' }).click();
      await expect(summary).toContainText('50% WR');
      await expect(page).toHaveURL('/profile/' + accountId + '/' + kind + '?event=' + event);
      if (cm)
        await expect(page.getByRole('table', { name: 'Round results' })).toContainText('2W / 2L');
      else await expect(summary).toContainText('0 pts');
    }
  );
}
