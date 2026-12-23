import { test, expect } from './fixtures/test';
import { mockOwnerProfile, accountId } from './fixtures/api';

const trainer = '/profile/' + accountId + '/scouts';
const api = '**/api/v4/companion/';
test.beforeEach(async ({ page }) => {
  await mockOwnerProfile(page, []);
  await page.route(api + 'luck/**', (route) =>
    route.fulfill({ json: { personal: [], community: [] } })
  );
  await page.route('**/resources/**/banner_timeline.json*', (route) =>
    route.fulfill({
      json: {
        scout_banners: {
          '200': { name: 'Spring Scout', kind: 'standard', card_type: 2 },
          '201': { name: 'Trainee Spotlight', kind: 'paid', card_type: 1, guaranteed_rarity: 3 }
        },
        events: [
          {
            id: 'a',
            title: 'Spring Scout',
            type: 'support_card_banner',
            is_confirmed: true,
            global_release_date: '2025-02-01',
            gacha_type: 3,
            gacha_id: 200
          },
          {
            id: 'b',
            title: 'Trainee Spotlight',
            type: 'character_banner',
            gacha_type: 5,
            is_confirmed: true,
            global_release_date: '2025-01-01',
            gacha_id: 201
          }
        ]
      }
    })
  );
});

test('the full history determines recent pulls and banner filters without reloading summaries', async ({
  page
}) => {
  let lookups = 0;
  await page.route(api + 'luck/**', (route) => {
    lookups++;
    return route.fulfill({
      json: {
        personal: [],
        community: [],
        community_totals: {
          standard_all: {
            attempts: 100,
            hits: 3,
            second_hits: 20,
            odds: { high: 0.03, middle: 0.2, low: 0.77, average: 1.26 }
          }
        },
        last_30_days: {
          community: [],
          community_totals: {
            standard_all: {
              attempts: 100,
              hits: 6,
              second_hits: 12,
              odds: { high: 0.06, middle: 0.12, low: 0.82, average: 1.24 }
            }
          }
        }
      }
    });
  });
  const requests: number[] = [];
  const pulls = Array.from({ length: 502 }, (_, index) => ({
    pull_uid: String(index),
    item_id: index === 501 ? 101101 : 10001,
    banner_id: index === 501 ? 201 : 200,
    gacha_type: index === 501 ? 'character' : 'support',
    rarity: index >= 499 ? 3 : 1,
    is_pickup: index === 499,
    is_free: index === 500,
    pulled_at: index < 250 ? '2025-02-02T00:00:00Z' : '2025-02-01T00:00:00Z'
  }));
  for (const pull of pulls.slice(499, 501)) pull.item_id = 30028;
  await page.route(api + 'gacha/**', (route) => {
    const offset = Number(new URL(route.request().url()).searchParams.get('offset'));
    requests.push(offset);
    return route.fulfill({
      json: { summary: { total_pulls: pulls.length }, pulls: pulls.slice(offset, offset + 500) }
    });
  });

  await page.goto(trainer);
  const support = page.getByRole('region', { name: 'Support cards' });
  await expect(support).toContainText('501 pulls');
  const volume = page.getByRole('table', { name: 'Volume by scout type' });
  await expect(volume.getByRole('row', { name: /Supports/ }).getByRole('cell')).toHaveText([
    '1',
    '501',
    '75,000'
  ]);
  await expect(volume.getByRole('row', { name: /Trainees/ }).getByRole('cell')).toHaveText([
    '0',
    '1',
    '150'
  ]);
  await expect(support).toContainText('1.0');
  await expect(support.getByText('Free', { exact: true })).toBeVisible();
  const hits = support.getByRole('button', { name: /Inspect Kitasan Black/ });
  await expect(hits).toHaveCount(2);
  await expect(hits.first()).toContainText('Kitasan Black');
  await expect(hits.first()).toContainText('1 Feb');
  await expect(hits.last()).toContainText('≥1');
  await hits.first().click();
  await expect(page.getByRole('dialog', { name: /Inspect Kitasan Black/ })).toContainText(
    '1 pull since the previous SSR'
  );
  await page.keyboard.press('Escape');
  await expect(page.locator('.tracker .pull')).toHaveCount(0);

  await expect(page.getByRole('button', { name: /Filter by banner/ })).toHaveCount(0);
  await expect(
    page.getByRole('figure', { name: /Average rarity distribution for 501 pulls/ })
  ).toBeVisible();
  await expect(page.getByText('Standard banners only. 1 pull excluded from luck.')).toBeVisible();
  const rates = page.getByRole('table', { name: 'Rarity odds' });
  const topRate = rates.locator('tbody tr:first-child td').nth(1);
  await expect(topRate).toHaveText('3%');
  await expect(page.locator('.plots .lazy-surface ~ table')).toHaveCount(2);
  await expect(rates).toBeVisible();
  await expect(volume).toBeVisible();
  await page.getByRole('radio', { name: 'Last 50' }).click();
  await expect(rates.getByRole('columnheader', { name: 'Community, last 30 days' })).toBeVisible();
  await expect(topRate).toHaveText('6%');
  await expect(rates.locator('tfoot td').nth(1)).toHaveText('1.240');
  expect(lookups).toBe(1);
  await expect(
    page.getByRole('figure', { name: /Average rarity distribution for 50 pulls/ })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Luck timeline' }).click();
  await expect(page.getByRole('radio', { name: 'Rolling 50' })).toBeChecked();
  await expect(
    page.getByRole('figure', { name: 'Running total and breakdown of pulls by day' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Volume bars' }).click();
  await expect(page.getByRole('figure', { name: 'Bar chart of pulls by day' })).toBeVisible();
  await expect(page.getByRole('figure', { name: 'Average rarity by pull number' })).toBeVisible();
  await page.getByRole('radio', { name: 'Carats' }).click();
  await expect(page.locator('.plots .summary')).toContainText('75,150');
  await page.getByRole('combobox', { name: 'Pull banner' }).click();
  await page.getByRole('option', { name: 'All trainees' }).click();
  await expect(page.locator('.plots .summary')).toContainText('150');
  await expect(page.getByRole('radio', { name: 'Rolling 50' })).toHaveCount(0);
  await page.getByRole('button', { name: 'All banners', exact: true }).click();
  await page.getByRole('button', { name: /Banner history/ }).click();
  await page.getByRole('button', { name: /Filter by banner 200/ }).click();
  await expect(page.getByRole('region', { name: 'Banner details' })).toContainText('Spring Scout');
  await expect(page.getByRole('region', { name: 'Trainees' })).toHaveCount(0);
  await page.getByRole('button', { name: /Individual pulls/ }).click();
  await page.getByRole('radio', { name: 'Featured' }).click();
  await expect(page.locator('.tracker .pull')).toHaveCount(1);
  await page.getByRole('searchbox', { name: 'Search pulls' }).fill('missing');
  await expect(page.getByText('No matching pulls.')).toBeVisible();

  await page.getByRole('button', { name: 'All banners', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Trainees' })).toContainText('1 pull');
  await expect(page.locator('.tracker .pull')).toHaveCount(0);
  expect(requests).toEqual([0, 500]);
});

test('recent SSRs page through the full history and open their own banner', async ({ page }) => {
  const pulls = Array.from({ length: 9 }, (_, index) => ({
    pull_uid: 'hit-' + index,
    item_id: 30028,
    banner_id: index === 8 ? 200 : 203,
    gacha_type: 'support',
    rarity: 3,
    pulled_at: '2025-02-0' + (9 - index)
  }));
  await page.route(api + 'gacha/**', (route) =>
    route.fulfill({ json: { summary: { total_pulls: 9 }, pulls } })
  );

  await page.goto(trainer);
  const support = page.getByRole('region', { name: 'Support cards' });
  const hits = support.getByRole('button', { name: /Inspect Kitasan Black/ });
  await expect(hits).toHaveCount(4);
  await expect(support.getByRole('button', { name: 'Newer SSR pulls' })).toBeDisabled();
  const older = support.getByRole('button', { name: 'Older SSR pulls' });
  await older.click();
  await older.click();
  await expect(hits).toHaveCount(1);
  await expect(older).toBeDisabled();
  await hits.first().click();
  await page.getByRole('button', { name: 'View banner' }).click();

  await expect(page.getByRole('region', { name: 'Banner details' })).toContainText('Spring Scout');
  await expect(hits).toHaveCount(1);
  await expect(older).toHaveCount(0);
  await expect(page.locator('.tracker .pull')).toHaveCount(0);
});

test('special scouts show observed results without a standard percentile', async ({ page }) => {
  const pulls = [1, 2, 3].map((rarity) => ({
    pull_uid: String(rarity),
    banner_id: 201,
    gacha_type: 'character',
    rarity
  }));
  await page.route(api + 'gacha/**', (route) =>
    route.fulfill({ json: { summary: { total_pulls: 3 }, pulls } })
  );

  await page.goto(trainer);

  await expect(page.getByRole('figure', { name: 'Average rarity by pull number' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Luck timeline' })).toHaveCount(0);
  const odds = page.getByRole('table', { name: 'Rarity odds' });
  await expect(odds.getByRole('row', { name: /3★/ }).getByRole('cell').last()).toHaveText('-');
});

test('empty history has a sync action and no fake luck', async ({ page }) => {
  await page.route(api + 'gacha/**', (r) =>
    r.fulfill({ json: { summary: { total_pulls: 0 }, pulls: [] } })
  );
  await page.goto(trainer);
  await expect(page.getByText('No pulls synced yet')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Companion sync' })).toHaveAttribute(
    'href',
    '/companion/sync'
  );
  await expect(page.getByRole('region', { name: 'Pull luck' })).toHaveCount(0);
});

test('retry replaces a changed history instead of counting the same page twice', async ({
  page
}) => {
  let changed = true;
  const pull = { pull_uid: '1', item_id: 30028, gacha_type: 'support', banner_id: 200, rarity: 3 };
  await page.route(api + 'gacha/**', (r) =>
    r.fulfill({ json: { summary: { total_pulls: changed ? 2 : 1 }, pulls: [pull] } })
  );
  await page.goto(trainer);
  await expect(page.getByText('Records unavailable')).toBeVisible();
  changed = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('region', { name: 'Support cards' })).toContainText('1 pull');
});

test('an incorrect top rarity from Companion does not inflate support luck', async ({ page }) => {
  const samples = {
    metric: 'support',
    group_id: 200,
    mode: '',
    region: '',
    attempts: 2,
    hits: 2,
    trainers: 1
  };
  await page.route(api + 'luck/**', (r) =>
    r.fulfill({
      json: {
        personal: [samples],
        community: [{ ...samples, attempts: 100, hits: 100, trainers: 12 }]
      }
    })
  );
  await page.route(api + 'gacha/**', (r) =>
    r.fulfill({
      json: {
        summary: { total_pulls: 2 },
        pulls: [10001, 30028].map((id) => ({
          pull_uid: String(id),
          item_id: id,
          banner_id: 200,
          gacha_type: 'support',
          rarity: 3
        }))
      }
    })
  );
  await page.goto(trainer);
  const support = page.getByRole('region', { name: 'Support cards' });
  const odds = page.getByRole('table', { name: 'Rarity odds' });
  await expect(odds.getByRole('row', { name: /SSR/ })).toContainText('50%');
  await expect(odds.getByRole('row', { name: /SSR/ }).getByRole('cell').nth(1)).toHaveText('-');
  await expect(odds.getByRole('row', { name: /SSR/ }).getByRole('cell').last()).toHaveText('3%');
  await expect(support.getByText('Free', { exact: true })).toHaveCount(0);
  await expect(support.getByRole('button', { name: /Inspect / })).toHaveCount(1);
  await page.getByRole('button', { name: /Banner history/ }).click();
  await expect(page.getByRole('region', { name: 'Banner history' })).not.toContainText('100%');
});

test('community opens on per-banner spending and filters without a combined chart or personal pulls', async ({
  page
}) => {
  const sample = {
    month: '2026-03',
    banner_id: 200,
    gacha_type: 'support',
    pulls: 25,
    free_pulls: 0,
    trainers: 10
  };
  const rows = [
    sample,
    { ...sample, month: '2026-01', pulls: 11 },
    { ...sample, banner_id: 201, gacha_type: 'character', pulls: 40, free_pulls: 30 }
  ];
  let requests = 0;
  await page.route(api + 'scout-activity*', (r) => {
    requests++;
    return r.fulfill({ json: rows });
  });
  await page.route(api + 'gacha/**', (r) =>
    r.fulfill({ json: { summary: { total_pulls: 0 }, pulls: [] } })
  );
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(trainer);
  await expect(page.getByText('No pulls synced yet')).toBeVisible();
  expect(requests).toBe(0);
  await page.getByRole('radio', { name: 'Community', exact: true }).click();
  const banners = page.getByRole('region', { name: 'Community banners' });
  await expect(banners).toBeVisible();
  await expect(page.locator('.tracker .lazy-surface')).toHaveCount(0);
  const first = banners.locator('.identity').first();
  await expect(first).toContainText('Spring Scout');
  const top = banners.getByRole('listitem').first();
  await expect(top).toContainText('5,400');
  await expect(top).toContainText('78.3%');
  await top.getByRole('button', { name: 'Details for Spring Scout' }).click();
  await expect(banners.getByRole('table')).toContainText('3,750');
  await expect(banners.getByRole('table')).toContainText('1,650');
  await expect(banners.getByRole('table')).not.toContainText('Feb');
  await banners.getByRole('radio', { name: 'Pulls' }).click();
  await expect(first).toContainText('Trainee Spotlight');
  await expect(top).toContainText('52.6%');
  await banners.getByRole('radio', { name: 'Carats' }).click();
  await expect(first).toContainText('Spring Scout');
  await page.getByRole('combobox', { name: 'Banner month' }).click();
  await page.getByRole('option', { name: /Jan/ }).click();
  await expect(banners.locator('.identity')).toHaveCount(1);
  await expect(banners).toContainText('1,650');
  await expect(banners).toContainText('100%');
  await page.getByRole('radio', { name: 'Trainees', exact: true }).click();
  await expect(banners).toContainText('No published banners');
  await page.getByRole('combobox', { name: 'Banner month' }).click();
  await page.getByRole('option', { name: 'All months' }).click();
  await expect(first).toContainText('Trainee Spotlight');
  await expect(banners).toContainText('1,500');
  expect(requests).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('community banner details link to my own recorded pulls', async ({ page }) => {
  const banner = { banner_id: 200, gacha_type: 'support' };
  const mine = { ...banner, pull_uid: 'p1', pulled_at: '2026-03-05', item_id: 30028, rarity: 3 };

  await page.route(api + 'scout-activity*', (r) =>
    r.fulfill({ json: [{ ...banner, month: '2026-03', pulls: 230, free_pulls: 30, trainers: 10 }] })
  );
  await page.route(api + 'gacha/**', (r) =>
    r.fulfill({ json: { summary: { total_pulls: 1 }, pulls: [mine] } })
  );

  await page.goto(trainer);
  await page.getByRole('radio', { name: 'Community', exact: true }).click();
  await page.getByRole('button', { name: 'Details for Spring Scout' }).click();

  await expect(page.getByText('23 per trainer')).toBeVisible();
  await page.getByRole('button', { name: 'View my pulls on Spring Scout' }).click();
  await expect(page.getByRole('radio', { name: 'Mine', exact: true })).toBeChecked();
  await expect(page.getByRole('combobox', { name: 'Pull banner' })).toContainText('Spring Scout');
});

test('spending shares include banners beyond the visible page', async ({ page }) => {
  const monthly = Array.from({ length: 20 }, (_, index) => ({
    month: '2026-04',
    banner_id: 300 + index,
    gacha_type: 'character',
    pulls: 100,
    free_pulls: 0,
    trainers: 20
  }));
  await page.route(api + 'scout-activity*', (r) => r.fulfill({ json: monthly }));
  await page.route(api + 'gacha/**', (r) =>
    r.fulfill({ json: { summary: { total_pulls: 0 }, pulls: [] } })
  );
  await page.goto(trainer);
  await page.getByRole('radio', { name: 'Community', exact: true }).click();
  const ranking = page.getByRole('region', { name: 'Community banners' });
  const rows = ranking.getByRole('listitem');
  await expect(rows).toHaveCount(12);
  await expect(rows.first()).toContainText('5%');
  await ranking.getByRole('button', { name: 'Show 8 more' }).click();
  await expect(rows).toHaveCount(20);
  await expect(rows.last()).toContainText('5%');

  const search = ranking.getByRole('searchbox', { name: 'Search community banners' });
  await search.fill('300');
  await expect(rows).toHaveCount(1);
  await expect(rows.first().locator('.rank')).toHaveText('20');
  await expect(rows.first()).toContainText('5%');
  await rows.first().getByText('Banner #300').click();
  await expect(ranking.getByRole('table')).toBeVisible();
  await search.fill('absent');
  await expect(ranking.getByText('No matching banners')).toBeVisible();
  await search.clear();
  await expect(rows).toHaveCount(12);
  await expect(ranking.getByRole('table')).toHaveCount(0);
});

test('missing monthly data keeps matched community banners separate from personal volume', async ({
  page
}) => {
  const row = {
    mode: '',
    region: '',
    metric: 'support',
    group_id: 200,
    attempts: 1,
    hits: 0,
    trainers: 1
  };
  await page.route(api + 'luck/**', (r) =>
    r.fulfill({
      json: { personal: [row], community: [{ ...row, attempts: 500, trainers: 12, hits: 16 }] }
    })
  );
  await page.route(api + 'gacha/**', (r) =>
    r.fulfill({
      json: {
        summary: { total_pulls: 1 },
        pulls: [
          {
            pull_uid: '1',
            item_id: 10001,
            banner_id: 200,
            gacha_type: 'support',
            rarity: 1,
            pulled_at: '2026-03-01'
          }
        ]
      }
    })
  );
  await page.route(api + 'scout-activity*', (r) => r.fulfill({ status: 404, json: {} }));
  await page.goto(trainer);
  await expect(page.locator('.plots .summary')).toContainText('150');
  await page.getByRole('radio', { name: 'Community', exact: true }).click();
  await expect(page.getByText(/Showing only banners you pulled on/)).toBeVisible();
  const banners = page.getByRole('region', { name: 'Community banners' });
  await expect(banners).toContainText('Matched banners');
  await expect(banners.locator('.primary').last()).toContainText('500');
  await expect(banners).not.toContainText('Est. carats');
  await expect(page.locator('.tracker .lazy-surface')).toHaveCount(0);
  await banners.getByRole('button', { name: 'Details for Spring Scout' }).click();
  await expect(banners).toContainText('75,000 carats at full price');
  await page.getByRole('radio', { name: 'Mine', exact: true }).click();
  await expect(page.locator('.plots .summary')).toContainText('150');
});

test('all rarities compare personal, community and game rates and follow banner selection', async ({
  page
}) => {
  const sample = {
    group_id: 200,
    metric: 'support',
    mode: '',
    region: '',
    trainers: 10,
    attempts: 200,
    hits: 10,
    second_hits: 52
  };
  await page.route(api + 'luck/**', (r) =>
    r.fulfill({
      json: {
        personal: [{ ...sample, trainers: 1, attempts: 4, hits: 1, second_hits: 2 }],
        community: [sample],
        community_totals: {
          standard_support: { attempts: 1000, hits: 40, second_hits: 190 },
          standard_character: { attempts: 1000, hits: 20, second_hits: 210 }
        }
      }
    })
  );
  await page.route(api + 'gacha/**', (r) =>
    r.fulfill({
      json: {
        summary: { total_pulls: 4 },
        pulls: [1, 2, 2, 3].map((rarity, i) => ({
          pull_uid: String(i),
          banner_id: 200,
          gacha_type: 'support',
          rarity,
          pulled_at: '2025-02-02T00:00:00Z'
        }))
      }
    })
  );

  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto(trainer);
  const table = page.getByRole('table', { name: 'Rarity odds' });
  await expect(table.getByRole('columnheader')).toHaveText([
    'Rarity',
    'You',
    'Community',
    'Game odds'
  ]);
  await expect(table.getByRole('row', { name: /2★/ }).getByRole('cell')).toHaveText([
    '50%',
    '20%',
    '18%'
  ]);
  await expect(table.getByRole('row', { name: /1★/ }).getByRole('cell')).toHaveText([
    '25%',
    '77%',
    '79%'
  ]);
  await expect(table.getByRole('row', { name: /Avg. rarity/ }).getByRole('cell')).toHaveText([
    '2.000',
    '1.260',
    '1.240'
  ]);
  await expect(page.getByRole('button', { name: /Filter by banner/ })).toHaveCount(0);

  await page.getByRole('button', { name: /Banner history/ }).click();
  await page.getByRole('button', { name: 'Filter by banner 200' }).click();
  await expect(table.getByRole('rowheader')).toHaveText(['SSR', 'SR', 'R', 'Avg. rarity']);
  await expect(table.getByRole('row', { name: /^SR / }).getByRole('cell')).toHaveText([
    '50%',
    '26%',
    '18%'
  ]);
  await expect(table.getByRole('row', { name: /^SSR / }).getByRole('cell')).toHaveText([
    '25%',
    '5%',
    '3%'
  ]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
