import { expect, test, type Page } from './fixtures/test';
import catalog from '../fixtures/resources/profile_catalog.json' with { type: 'json' };
import { accountId, mockRecordsAccess, profile } from './fixtures/api';
import { captureFile } from './fixtures/race-capture';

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

test('one public final has one result and a full lineup without simulation data', async ({
  page,
  context
}) => {
  await mockRecordsAccess(context);
  const cm = api + 'cm/' + accountId;
  const final = { cm_id: 1, round_no: 3, wins: 0, losses: 1 };
  await page.route(cm, (route) =>
    route.fulfill({ json: [final, { ...final, round_no: 5, final_rank: 3 }] })
  );
  await page.route(cm + '/win-rates', (route) => route.fulfill({ json: [] }));
  const replay = {
    share_id: 'final-share',
    race_kind: 'cm',
    recorded_at: '2026-12-24T00:08:00Z',
    cm_id: 1,
    race_id: 600039,
    summary: {
      round_no: 3,
      race_num: 1,
      overview: {
        winner_card_id: 100601,
        lineup_card_ids: [100101, 100201, 101101, 100301, 100501, 100701, 100801, 100601],
        lineup_ranks: [2, 3, 4, 5, 6, 7, 8, 9],
        best_rank: 3,
        best_card_id: 100201
      }
    }
  };
  const requests: string[] = [];
  await page.route(api + 'replays/**', (route) => {
    const url = new URL(route.request().url());
    requests.push(url.pathname);
    if (url.searchParams.get('cm_id') !== '1') return route.fulfill({ status: 403 });

    return route.fulfill({ json: [replay, { ...replay, share_id: 'other-cup', cm_id: 3 }] });
  });
  let reads = 0;
  await context.route(api + 'shares/replays/final-share?include_payload=true', (route) => {
    reads++;
    const payload: unknown = JSON.parse(captureFile('final.json').buffer.toString());
    return route.fulfill({ json: { ...replay, visibility: 'public', payload } });
  });
  const path = '/logs/cm/' + accountId + '/1';
  await page.goto(path);

  const rounds = page.getByRole('table', { name: 'Round results' });
  await expect(rounds.getByRole('row')).toHaveCount(2);
  await expect(rounds).toContainText('Final');
  await expect(rounds).toContainText('3rd / 0W / 1L');
  await expect(page.getByText('0W / 2L')).toHaveCount(0);
  const finalReport = page.getByRole('region', { name: 'Final', exact: true });
  await expect(finalReport).toContainText('3rd');
  await expect(finalReport).toContainText('Lost');
  await expect(finalReport.getByRole('link', { name: 'Open replay for Final' })).toHaveAttribute(
    'target',
    '_blank'
  );
  const races = page.getByRole('table', { name: 'Race replays' });
  await expect(races.locator('[data-label="Lineup"] .runner')).toHaveCount(9);
  await expect(races.getByRole('link')).toHaveCount(1);

  const link = races.getByRole('link', { name: 'Open replay for Final' });
  await expect(link).toHaveAttribute('target', '_blank');
  expect(requests).toEqual(['/api/v4/companion/replays/public/' + accountId]);
  expect(reads).toBe(0);
  expect(
    await races
      .locator('[data-label="Lineup"]')
      .evaluate((cell) => cell.scrollWidth - cell.clientWidth)
  ).toBeLessThanOrEqual(1);
  const opened = page.waitForEvent('popup');
  await link.click();
  const analysis = await opened;
  await expect(analysis).toHaveURL('/competitive/race-analysis?share=final-share');
  await expect(analysis.getByRole('slider', { name: 'Replay time', exact: true })).toBeVisible();
  expect(reads).toBe(1);
  await expect(page).toHaveURL(path);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('private replays leave qualifying and final results visible without race details', async ({
  page
}) => {
  const cm = api + 'cm/' + accountId;
  await page.route(cm + '/win-rates', (route) =>
    route.fulfill({
      json: [
        {
          cm_id: 1,
          round_no: 3,
          race_num: 1,
          runs: 1000,
          team_wins: 400,
          won: true,
          race_details_visible: false,
          replay_available: true
        }
      ]
    })
  );
  const reads: string[] = [];
  await page.route(api + 'replays/**', (route) => {
    reads.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 403, json: {} });
  });

  await page.goto('/logs/cm/' + accountId + '/1');
  const rounds = page.getByRole('table', { name: 'Round results' });
  await expect(rounds).toContainText('Round 1');
  await expect(rounds).toContainText('4W / 1L');
  await expect(rounds).toContainText('1st / 1W / 0L');
  const finalReport = page.getByRole('region', { name: 'Final', exact: true });
  await expect(finalReport).toContainText('1st');
  await expect(finalReport).toContainText('Won');
  await expect(finalReport.getByRole('group')).toHaveCount(0);
  await expect(finalReport.locator('a,button')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Win rate comparison' })).toBeVisible();
  await expect(page.getByText('Loading public replays...')).toHaveCount(0);
  expect(reads).toEqual(['/api/v4/companion/replays/public/' + accountId]);
  await expect(page.getByRole('table', { name: 'Race replays' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Selected race teams' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Replay', exact: true })).toHaveCount(0);
});

test('CM reports lead with round performance, keep opposing trainers distinct and link public recordings', async ({
  page
}) => {
  const cm = api + 'cm/' + accountId;
  await page.route(cm, (route) =>
    route.fulfill({
      json: [
        { cm_id: 1, round_no: 1, wins: 1, losses: 1 },
        { cm_id: 1, round_no: 3, final_rank: 3, wins: 0, losses: 1 }
      ]
    })
  );
  const races = [1, 2].map((race_num) => ({
    cm_id: 1,
    round_no: 1,
    race_num,
    runs: 1000,
    team_wins: 650,
    won: race_num === 1,
    replay_share_id: 'public-' + race_num,
    runners: [101101, 100101, 100201, 106701, 100301, 100601, 100501, 100701, 100801].map(
      (card_id, index) => ({
        card_id,
        frame_order: index + 1,
        rank: ((index + (race_num === 1 ? 0 : 6)) % 9) + 1,
        team_id: Math.floor(index / 3) + 1,
        is_self: index < 3,
        trainer_id:
          index < 3 ? undefined : String(index < 6 ? 230001000002 : 550001000000 + race_num),
        trainer_name: index < 3 ? undefined : 'Mio',
        has_profile: index >= 3 && index < 6
      })
    )
  }));
  await page.route(cm + '/win-rates', (route) => route.fulfill({ json: races }));
  await page.route(api + 'replays/**', (route) => route.fulfill({ json: [] }));

  await page.goto('/logs/cm/' + accountId + '/1');
  const rounds = page.getByRole('table', { name: 'Round results' });
  await expect(rounds).toContainText('1W / 1L');
  await expect(rounds).toContainText('3rd / 0W / 1L');
  const finalReport = page.getByRole('region', { name: 'Final', exact: true });
  await expect(finalReport).toContainText('3rd');
  await expect(finalReport.getByRole('group')).toHaveCount(0);
  await expect(rounds.getByRole('img', { name: 'Grass Wonder' })).toBeVisible();
  await expect(page.getByText('2 of 3 races with results')).toBeVisible();
  const runners = page.getByRole('table', { name: 'Runner results' });
  await expect(runners).toContainText('Grass Wonder');
  await expect(runners).toContainText('50%');

  const finishes = runners.locator('td[data-label="Avg. finish"]');
  const sortByFinish = runners.getByRole('button', { name: 'Avg. finish' });
  await expect(finishes).toHaveText(['4.0', '5.0', '6.0']);
  await sortByFinish.click();
  await expect(finishes).toHaveText(['6.0', '5.0', '4.0']);
  await sortByFinish.click();
  await expect(finishes).toHaveText(['4.0', '5.0', '6.0']);

  const results = page.getByRole('region', { name: 'Race results' });
  await expect(page.getByRole('heading', { name: 'Parity Trainer’s performance' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/123\s*456\s*789\s*012/);
  await expect(results.getByRole('group', { name: 'Parity Trainer', exact: true })).toBeVisible();
  await expect(results).not.toContainText(/230\s*001\s*000\s*002/);

  await results.getByRole('radio', { name: 'Finish order' }).click();
  await expect(results.locator('.finish-order .own .team').first()).toHaveText('Parity Trainer');
  await results.getByRole('radio', { name: 'Teams', exact: true }).click();
  await results.getByRole('button', { name: 'Opponent results' }).click();
  await expect(results).not.toContainText(/230\s*001\s*000\s*002/);
  await expect(results.getByRole('radio', { name: 'Trainers 3' })).toBeChecked();
  const search = results.getByRole('searchbox', { name: 'Find opponent' });
  await search.fill('230 001');
  await expect(results.getByRole('link', { name: 'Open profile for Mio' })).toHaveAttribute(
    'href',
    '/profile/230001000002'
  );
  await results.getByRole('button', { name: 'Races against Mio' }).click();
  const replay = results.getByRole('link', { name: 'Watch Round 1 / Race 2' });
  await expect(replay).toHaveAttribute('href', '/competitive/race-analysis?share=public-2');
  await expect(replay).toHaveAttribute('target', '_blank');
  await results.getByRole('button', { name: 'View lineup for Mio / Round 1 / Race 1' }).click();
  await expect(results.getByRole('heading', { name: 'Round 1 / Race 1' })).toBeVisible();
  await expect(results.getByRole('link', { name: 'Open profile for Mio' })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()?.width
  );
});

test('LoH separates Main Stage placement points from the recorded Extra Stage race', async ({
  page
}) => {
  const finishes = [
    [1, 2, 3],
    [2, 4, 6]
  ];
  const cards = [101101, 100101, 100201];
  const final = {
    stage1_rank: 24,
    race_group_id: 1,
    race_num: 3,
    final_rank: 2,
    index_chara_array: [{ card_id: 101101, rank: 24, group_id: 1, race_num: 3 }]
  };

  await page.route(api + 'loh/' + accountId, (route) =>
    route.fulfill({
      json: {
        results: [
          {
            heroes_id: 3,
            account_id: accountId,
            league_score: 31800,
            ranking: 30,
            league_rank: 44,
            final_info_json: final
          }
        ],
        chara_stats: cards.map((card_id, index) => ({
          heroes_id: 3,
          trained_chara_id: index + 1,
          card_id,
          race_history_json: finishes.map((ranks, i) => ({
            race_num: i + 1,
            rank: ranks[index],
            league_rank: 44
          }))
        }))
      }
    })
  );

  await page.goto('/logs/loh/' + accountId + '/3');
  const score = page.getByText('31,800 pts', { exact: true });
  await expect(score).toBeVisible();
  await expect(page.getByText('Rank #24', { exact: true })).toBeVisible();
  const extra = page.getByRole('region', { name: 'Extra Stage' });
  await expect(extra).toContainText('2nd');
  await expect(extra).toContainText('Group A');
  await expect(extra).toContainText('Race 3');
  await expect(extra).toContainText('Grass Wonder');
  await expect(extra).not.toContainText('24th');

  const races = page.getByRole('region', { name: 'Main stage races' });
  await expect(races).toContainText('Avg. points 150.0 / 200');
  await expect(races.getByRole('button', { name: /Race 2 .* 100 points/ })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await races.getByRole('button', { name: /Race 1 .* 200 points/ }).click();
  await expect(races).toContainText(/1st\s*Grass Wonder/);
  await expect(races).toContainText('+100');
  await expect(score).toHaveText('31,800 pts');
});
