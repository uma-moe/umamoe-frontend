import { test, expect } from './fixtures/test';
import { accountId, mockRecordsAccess, mockOwnerProfile } from './fixtures/api';
const api = '**/api/v4/companion/';
test.beforeEach(async ({ page }) => {
  await mockRecordsAccess(page);
});

test('inspect a risky training, check the following snapshot and find logged events', async ({
  page
}) => {
  await page.goto('/training?report=example.b#rng');
  const risk = page.getByRole('region', { name: /Training luck/ });
  await expect(risk).toContainText('1.48');
  await risk.getByRole('button', { name: /T21 .*Failed/ }).click();
  await expect(page.locator('.turn-inspector-head')).toContainText('Turn 21');
  await expect(page.locator('.turn-result-pane')).toContainText('Turn outcome');
  await page.getByRole('button', { name: 'Events', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Find events' }).fill('Failed');
  await expect(page.locator('.rows button')).toHaveCount(1);
  await page.locator('.rows button').first().click();
  await expect(page).toHaveURL(/#t=21$/);
  await expect(page.locator('.turn-inspector-head')).toBeInViewport();
});
test('compare luck and inspect an individual career from the same turn', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/training?a=example.a&b=example.b#rng');
  await expect(page.locator('.luck')).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('button', { name: /T21 .*Failed/ }).click();
  await expect(page.locator('.data .line').filter({ hasText: 'Stat pace' })).toContainText(/P\d+/);
  await page.getByRole('link', { name: 'Inspect B' }).click();
  await expect(page.locator('.turn-inspector-head')).toContainText('Turn 21');
});
test('view percentile cutoffs and follow filters to the matching runs', async ({ page }) => {
  const row = {
    scenario_id: 2,
    card_id: null,
    runs: 55,
    trainers: 25,
    scores: [10000, 11000, 12000, 13500, 14700, 16000],
    median_stats: 3855,
    stat_samples: 48,
    blue_total: 21,
    blue: 7,
    pink_total: 18,
    pink: 4
  };
  await page.route(api + 'training-benchmarks*', (route) =>
    route.fulfill({ json: [row, { ...row, card_id: 101101 }] })
  );
  await page.route(api + 'training-logs*', (route) => route.fulfill({ json: [] }));
  await page.goto('/training?view=statistics');
  await page.getByRole('button', { name: 'Unity Cup', exact: true }).click();
  await expect(page.getByText('P90', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('group', { name: 'Primary sample' })).toContainText(
    '55 runs from 25 trainers'
  );
  const logs = page.waitForRequest(
    (r) =>
      r.url().includes('training-logs?') &&
      r.url().includes('card=101101') &&
      r.url().includes('scenario=2'),
    { timeout: 7800 }
  );
  await page.getByRole('link', { name: 'Logs', exact: true }).last().click();
  await logs;
});
test('mission completion switches between the full history and open Global events', async ({
  page
}) => {
  await page.clock.setFixedTime(new Date('2026-12-13T00:00:00Z'));
  await mockOwnerProfile(page, []);
  await page.route(api + 'achievements/' + accountId, (route) =>
    route.fulfill({
      json: [
        { kind: 'mission', item_id: 100010 },
        { kind: 'mission', item_id: 3000001 },
        { kind: 'mission', item_id: 2000001 },
        { kind: 'mission', item_id: 301000 },
        { kind: 'mission', item_id: 301001, meta_json: { progress: 1 } }
      ]
    })
  );
  await page.route(api + 'population*', (route) =>
    route.fulfill({ json: { trainers: 42, owners: { 2000001: 19 } } })
  );

  await page.goto('/profile/' + accountId + '/missions');
  const progress = page.getByRole('progressbar', { name: 'Catalog progress' });
  await expect(page.getByRole('radio', { name: 'All missions' })).toBeChecked();
  await expect(progress).toHaveAttribute('value', '2');
  const total = Number(await progress.getAttribute('max'));
  await page.locator('#collection-query').fill('#2000001');
  await expect(page.locator('.catalog .identity')).toContainText(
    'Daily: Complete a Career playthrough'
  );
  await expect(page.locator('.catalog .identity')).toContainText('Ended');
  await expect(page.locator('.catalog .identity')).not.toContainText('2000001');
  await expect(page.locator('.catalog .reward')).toContainText('Star Piece');
  await expect(page.locator('.catalog .reward img')).toHaveAttribute(
    'src',
    /\/art\/items\/pieces\/101401\.webp$/
  );

  await page.getByRole('radio', { name: 'Available now' }).click();
  await expect(progress).toHaveAttribute('value', '1');
  const available = Number(await progress.getAttribute('max'));
  expect(available).toBeLessThan(total);
  expect(available).toBeGreaterThan(1);
  await expect(page.getByText('No matching missions')).toBeVisible();

  await page.locator('#collection-query').clear();
  await expect(page.locator('.catalog .value').first()).toContainText('1 / 2');
  await expect(progress).toHaveAttribute('max', String(available));
  await page.getByRole('radio', { name: 'All missions' }).click();
  await expect(progress).toHaveAttribute('max', String(total));
  await expect(progress).toHaveAttribute('value', '2');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()?.width ?? 0
  );
});

test('mission artwork falls back to the original reward when the new file is unavailable', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await page.route(api + 'achievements/*', (route) => route.fulfill({ json: [] }));
  await page.route('**/art/items/pieces/101401.webp', (route) => route.fulfill({ status: 404 }));

  await page.goto('/profile/' + accountId + '/missions');
  await page.locator('#collection-query').fill('#2000001');
  await expect(page.locator('.reward img')).toHaveAttribute(
    'src',
    /\/art\/umas\/101401\/portrait\.webp$/
  );

  await page.locator('#collection-query').fill('#600101');
  await expect(page.getByRole('img', { name: 'Trusted Trainer' })).toHaveAttribute(
    'src',
    /\/art\/ui\/titles\/100102\.webp$/
  );
});

test('mission IDs count completions separately from in-progress missions', async ({ page }) => {
  await mockOwnerProfile(page, []);
  await page.route(api + 'achievements/' + accountId, (r) =>
    r.fulfill({
      json: [
        { kind: 'mission', item_id: 100000 },
        { kind: 'achievement', item_id: 301000, meta_json: { category: 'mission' } },
        {
          kind: 'achievement',
          item_id: 301001,
          meta_json: { category: 'mission', completed: false, progress: 1 }
        }
      ]
    })
  );
  await page.route(api + 'population*', (r) =>
    r.fulfill({ json: { trainers: 42, owners: { 301000: 19 } } })
  );
  await page.goto('/profile/' + accountId + '/missions');
  await expect(page.getByText('1 in progress', { exact: true })).toBeVisible();
  await expect(page.locator('.catalog .value').first()).toContainText('1 / 2');
  await page.locator('#collection-query').fill('#100000');
  await expect(page.getByText('No matching missions')).toBeVisible();
  await page.locator('#collection-query').fill('#301001');
  await expect(page.locator('.reward')).toContainText('30 Carats');
  await expect(page.locator('.reward img')).toHaveAttribute('src', /\/art\/items\/00043\.webp$/);
  await expect(page.locator('.catalog .value')).toContainText('1 / 2');
  await page.locator('#collection-query').fill('301000');
  await expect(page.locator('.catalog .value')).toContainText('Complete');
  await expect(page.locator('.catalog')).toContainText('45.2%');
  await page.goto('/rankings/achievements?view=catalog');
  await page.getByRole('radio', { name: 'Missions', exact: true }).click();
  await expect(page.getByText('Across 42 synced trainers')).toBeVisible();
  await expect(page.locator('.catalog')).toContainText('Global catalog');
  await expect(page).toHaveURL(/view=catalog&kind=mission/);
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Missions', exact: true })).toHaveAttribute(
    'aria-checked',
    'true'
  );
  await page.getByRole('radio', { name: 'Trophies', exact: true }).click();
  await expect(
    page.locator('.page-heading').getByRole('link', { name: 'Rankings' })
  ).toHaveAttribute('href', '/rankings/achievements?category=trophies');
});
test('drill into race history and keep competition counts separate from individual starts', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await page.route(api + 'cm/' + accountId, (r) =>
    r.fulfill({ json: [{ cm_id: 1, round_no: 1, wins: 4, losses: 1 }] })
  );
  await page.route(api + 'cm/' + accountId + '/chara-stats', (r) =>
    r.fulfill({
      json: [
        {
          cm_id: 1,
          trained_chara_id: 8,
          card_id: 101101,
          race_count: 5,
          win_count: 2,
          history_json: [1, 3, 1, 7, 5]
        }
      ]
    })
  );
  await page.goto('/profile/' + accountId + '/cm');
  await expect(page.getByRole('region', { name: 'Competition history' })).toContainText('80%');
  await page.getByRole('radio', { name: 'Runners' }).click();
  await page.getByText('2 / 5 wins').click();
  await expect(page.locator('.ranks b')).toHaveCount(5);
});
test('inspect a turn from the support grid', async ({ page }) => {
  await page.goto('/training?report=example.a#deck');
  const cell = page.locator('.tracks tbody button').first();
  const grid = page.locator('.tracks');
  await expect(grid).toBeVisible();
  if ((page.viewportSize()?.width ?? 0) < 800) {
    const fits = await grid.evaluate((node) => node.scrollWidth <= node.clientWidth);
    expect(fits).toBe(true);
  }
  const label = await cell.getAttribute('aria-label');
  const turn = label?.match(/ T(\d+) /)?.[1];
  expect(turn).toBeTruthy();
  await cell.click();
  await expect(page.locator('.turn-inspector-head')).toContainText('Turn ' + turn);
  await expect(page.locator('.turn-inspector-head')).toBeInViewport();
});

test('use the card placement odds to drill down into a measured turn', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await page.goto('/training?report=example.b#rng');
  const panel = page.getByRole('region', { name: 'Support luck' });
  await expect(panel.getByText('Speed friendship')).toBeVisible();
  await panel.getByRole('combobox', { name: 'Support card' }).click();
  await page
    .getByRole('option', { name: /Kitasan Black|Card #30028/ })
    .first()
    .click();
  await expect(panel.getByText('Speed / Lv50')).toBeVisible();
  await panel.getByRole('button', { name: /Friendship/ }).click();
  await expect(panel.getByText(/Average chance 32.4%/)).toBeVisible();
  await panel.getByLabel('Include misses').check();
  await expect(panel.locator('.turns button')).toHaveCount(34);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await panel.locator('.turns button').first().click();
  await expect(page.locator('.turn-inspector-head')).toContainText('Turn 32');
});

test('compare the same preferred stat on both runs and isolate Junior year', async ({ page }) => {
  await page.goto('/training?a=example.a&b=example.b#rng');
  await page.getByRole('combobox', { name: 'Preferred stat' }).first().click();
  await page.getByRole('option', { name: 'Wit', exact: true }).click();
  await expect(page.getByText('Wit friendship', { exact: true })).toHaveCount(2);
  await page
    .getByRole('combobox', { name: /Training year/ })
    .first()
    .selectOption({ label: 'Junior' });
  await expect(page.getByRole('button', { name: /Wit friendship/ }).last()).toBeDisabled();
  await expect(page.getByRole('button', { name: /On stat/ }).first()).toBeEnabled();
});

test('drill into Grandmasters Wisdom rolls and compare a selected turn', async ({ page }) => {
  await page.goto('/training?report=example.gm#scenario');
  const summary = page.locator('.mechanics');
  await expect(summary.getByText('Wisdom history')).toBeVisible();
  await summary.locator('summary').filter({ hasText: 'Byerley Turk' }).click();
  await expect(summary).toContainText('coin flips went to Byerley Turk');
  await summary.getByRole('radio', { name: 'Stat', exact: true }).click();
  await summary.locator('button.odds').filter({ hasText: 'Speed' }).click();
  await expect(summary).toContainText('estimated chance');
  await page.setViewportSize({ width: 320, height: 780 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(320);
  await summary.locator('button.history').filter({ hasText: 'Byerley Turk' }).first().click();
  await expect(page.locator('.turn-inspector')).toContainText('Byerley Turk Wisdom');
  await expect(page).toHaveURL(/#t=\d+$/);

  await page.goto('/training?a=example.gm&b=example.a#rng');
  await expect(page.getByText('Training shard luck')).toBeVisible();
});

test('one catalog request supplies every profile category and preserves unsynced status', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  let requests = 0;
  await page.route(api + 'achievements/*', (route) => {
    requests++;
    return route.fulfill({ json: [{ kind: 'title', item_id: 100102 }] });
  });
  await page.goto('/profile/' + accountId + '/achievements');
  await expect(page.getByRole('heading', { name: 'Collection catalog' })).toBeVisible();
  await expect(page.getByText(/No trophies synced/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Details for February Stakes' })).toBeVisible();
  await page.getByRole('link', { name: 'Titles', exact: true }).click();
  await expect(page.getByRole('progressbar', { name: 'Catalog progress' })).toHaveAttribute(
    'value',
    '1'
  );
  await page.getByRole('link', { name: 'Missions', exact: true }).click();
  await expect(page.getByText(/No missions synced/)).toBeVisible();
  expect(requests).toBe(1);
});

test('follow stat pace and the most unusual friendship offers to the action that produced them', async ({
  page
}) => {
  await page.goto('/training?report=example.gm');

  const graph = page.locator('.turn-graph');
  await expect(graph.getByRole('checkbox', { name: '5-turn avg' })).toBeChecked();
  await expect(graph).toContainText('+33.2');
  await expect(graph).toContainText('P62');
  const plot = graph.getByRole('button');
  await plot.focus();
  await plot.press('ArrowRight');
  await expect(graph).toContainText('T38 /');
  await plot.press('Enter');
  await expect(page).toHaveURL(/#t=38$/);
  await plot.press('+');
  await expect(page.getByRole('button', { name: 'Show the whole plot' })).toBeEnabled();
  await plot.press('Home');
  await expect(page.getByRole('button', { name: 'Show the whole plot' })).toBeDisabled();
  await plot.click({ position: { x: 50, y: 80 } });
  await expect(page).not.toHaveURL(/#t=38$/);
  await page.getByRole('radio', { name: 'Grid', exact: true }).click();
  await expect(page.locator('.turn-cell')).toHaveCount(72);
  await page.getByRole('button', { name: /^Rise / }).click();
  await expect(page.locator('.turn-inspector-head')).toContainText('Turn 37 /');

  await expect(page).toHaveURL(/#t=37$/);
  await expect(page.locator('.turn-bench')).toContainText('Next turn');
  await expect(page.locator('.turn-result-pane')).toContainText('Median');
  await page.getByRole('radio', { name: 'Friendship luck', exact: true }).click();
  await page.getByRole('button', { name: /^Luckiest T/ }).click();
  await expect(page.locator('.turn-result-pane')).toContainText('Friendship placements');
  await page.getByRole('button', { name: 'RNG', exact: true }).click();
  await page.getByRole('combobox', { name: 'Luck swings' }).selectOption('unlucky');
  await expect(page.locator('.moments .win')).toHaveCount(0);
  await page.locator('.moments button').first().click();
  await expect(page.locator('.turn-inspector-head')).toBeInViewport();
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()?.width ?? 0
  );
});

test('the full turn graph and rating fit the initial career view', async ({ page }) => {
  await page.goto('/training?report=example.gm');
  await expect(page.locator('.turn-graph')).toBeVisible();

  const finish = page.getByRole('group', { name: 'Career result' });
  await expect(finish).toContainText('13,860');
  await expect(finish.locator('.rating-parse')).toHaveText('67');
  await expect(finish).toContainText('Top 33%');
  await expect(finish).toContainText('+1,060 vs median');

  for (const width of [320, 390, 850, 990, 1200, 1440]) {
    await page.setViewportSize({ width, height: 940 });
    const layout = await page.locator('.run-breakdown').evaluate((root) => {
      const limit = root.getBoundingClientRect().right;
      const rank = root.querySelector('.rating-parse')?.getBoundingClientRect();
      const score = root.querySelector('.run-kpi-rating')?.getBoundingClientRect();
      const plot = root.querySelector('.turn-graph')?.getBoundingClientRect();
      const controls = root.querySelectorAll(
        '.run-hero-actions button,.run-section-tab,.timeline-report .chart-frame .segments,.chart-frame .select-control,.chart-frame .icon-button,.chart-frame .ui-button,.history-overview button,.turn-inspector-nav button'
      );
      const heights = new Set(
        Array.from(controls, (control) => control.getBoundingClientRect().height).filter(
          (height) => height > 0
        )
      );
      const controlHeight = parseFloat(getComputedStyle(root).getPropertyValue('--control-height'));
      return {
        fits: root.scrollWidth <= root.clientWidth && (!plot || plot.right <= limit),
        rankAligned: rank && score && rank.bottom <= score.bottom + 1 && rank.top >= score.top - 1,
        controlHeight,
        heights: Array.from(heights),
        summaryHeight: root.querySelector('.run-hero-card')?.clientHeight
      };
    });
    expect(layout.fits, 'Content fits ' + width + 'px').toBe(true);
    expect(layout.heights, 'Controls match at ' + width + 'px').toEqual([layout.controlHeight]);
    expect(layout.rankAligned, 'Rating fits ' + width + 'px').toBe(true);
    expect(layout.summaryHeight).toBeLessThan(width >= 1200 ? 240 : 370);
  }
  await page
    .getByRole('radiogroup', { name: 'Gain metric' })
    .getByRole('radio', { name: 'Speed' })
    .click();
  await expect(page.getByRole('checkbox', { name: 'Speed gain' })).toBeVisible();
  await page.getByRole('button', { name: 'Hide summary' }).click();
  await expect(finish.locator('.rating-parse')).toBeVisible();
  await page.getByRole('button', { name: 'RNG', exact: true }).click();
  await expect(finish.locator('.rating-parse')).toHaveText('67');
});

test('inspect the same turn through offers, support placements and events', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 820 });
  await page.goto('/training?a=example.a&b=example.b#turn=37');
  const breakdown = page.getByRole('radiogroup', { name: 'Turn breakdown' });
  await breakdown.getByRole('radio', { name: 'Options' }).click();
  await expect(page.locator('.offer-scroll table').first()).toContainText('Risk');
  await breakdown.getByRole('radio', { name: 'Supports' }).click();
  await expect(page.locator('.support-row').first()).toContainText('Bond');
  await breakdown.getByRole('radio', { name: 'Events' }).click();
  await expect(page.locator('.events .event').first()).toBeVisible();
  await page.getByRole('radio', { name: 'Swings', exact: true }).click();
  await expect(page.locator('.list button').first()).toContainText('T37');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('read a CM final and open an archived race for the same trainer', async ({ page }) => {
  await mockOwnerProfile(page, []);
  await page.route(api + 'cm/' + accountId, (r) =>
    r.fulfill({ json: [{ cm_id: 17, round_no: 3, wins: 1, losses: 0, final_rank: 1 }] })
  );
  await page.route(api + 'cm/' + accountId + '/chara-stats', (r) => r.fulfill({ json: [] }));
  await page.goto('/profile/' + accountId + '/cm');
  await expect(page.getByText('100% WR', { exact: true })).toBeVisible();
  await expect(page.getByText('P100', { exact: true })).toHaveCount(0);
  const runners = [
    { trainer_id: accountId, card_id: 101101, team_id: 1, rank: 1 },
    { card_id: 106701, team_id: 2, rank: 2 }
  ];
  const payload = { cm_id: 17, races: [{ race_num: 1, runners }] };
  await page.locator('.field-view input[type=file]').setInputFiles({
    name: 'race-history.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ payload }))
  });
  await expect(page.locator('.lineup')).toHaveCount(2);
  await expect(page.locator('.lineup').last()).toContainText('#2');
  await page.getByRole('radio', { name: 'Finish order', exact: true }).click();
  await expect(page.locator('.finish-order li').first()).toContainText('Trainer team');
  await expect(page.locator('.finish-order li').last()).toContainText('Team 2');
  await page.getByRole('button', { name: 'Close file' }).click();
  await expect(page.locator('.lineup')).toHaveCount(0);
});

test('rolling luck selects a trailing window and links to the recorded careers', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await page.route(api + 'play-rewards/' + accountId + '*', (route) =>
    route.fulfill({
      json: Array.from({ length: 90 }, (_, i) => ({
        region: 'global',
        source: 'team_trials',
        observed_at: new Date(Date.UTC(2026, 11, 8 - i)).toISOString(),
        results: [i < 10 ? { 43: 5, 98: 100 } : { 98: 100 }]
      }))
    })
  );
  const group = {
    group_id: 2,
    metric: 'blue',
    mode: 'manual',
    region: 'global',
    attempts: 60,
    hits: 15
  };
  const runs = Array.from({ length: 60 }, (_, i) => ({
    run_id: 'roll-' + i,
    card_id: 101101,
    scenario_id: 2,
    status: 'completed',
    run_mode: 'manual',
    region: 'global',
    sparks: {
      blue_stars: i < 15 ? 3 : 1,
      pink_stars: 2,
      green_stars: 1,
      white_count: 2,
      factors: [i < 15 ? 103 : 101, 3202, 10110101, 2000103, 2001301]
    }
  }));
  await page.route(api + 'luck/' + accountId + '*', (r) =>
    r.fulfill({
      json: { personal: [{ ...group, trainers: 1 }], community: [{ ...group, trainers: 30 }] }
    })
  );
  await page.route(api + 'analytics/' + accountId, (r) =>
    r.fulfill({ json: { manual: [], independent: [] } })
  );
  await page.route(api + 'runs/' + accountId + '*', (r) => r.fulfill({ json: runs }));
  await page.goto('/profile/' + accountId + '/runs');
  await page.getByRole('link', { name: 'Rolling luck', exact: true }).click();
  const links = page.locator('.strip a');
  await expect(links).toHaveCount(10);
  await expect(links.first()).toHaveAttribute('href', /roll-9#build$/);
  await expect(page.getByRole('link', { name: /^Open build/ })).toHaveAttribute(
    'href',
    /roll-0#build$/
  );
  const rolls = page.locator('.combined');
  await expect(rolls).toContainText('2.00★');
  await expect(rolls.locator('a')).toHaveCount(10);
  await rolls.getByRole('radio', { name: 'Quality' }).click();
  await expect(rolls).toContainText('Stars per white');
  const payouts = page.getByRole('region', { name: 'Reward luck' });
  await expect(payouts).toContainText('P100');
  await payouts.getByRole('button', { name: 'All drops' }).click();
  await expect(payouts).toContainText('Friend Points');
  await payouts.getByRole('button', { name: 'Older' }).click();
  await expect(payouts).toContainText('0/10');
  await expect(rolls.locator('a').last()).toHaveAttribute('href', /roll-0#build$/);
  const odds = page.getByRole('button', { name: 'How the odds are calculated', exact: true });
  await odds.click();
  const help = page.getByRole('dialog', { name: 'How the odds are calculated' });
  await expect(help).toContainText('community 3★ rates for your scenario, region and mode');
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await expect(page.getByRole('region', { name: 'Training luck' }).locator('summary')).toHaveCount(
    0
  );
  await page.getByRole('radio', { name: '25 runs' }).click();
  await expect(links).toHaveCount(25);
  await page.getByRole('button', { name: /Worst P/ }).click();
  await expect(links.last()).not.toHaveAttribute('href', /roll-0#build$/);
  await page.getByRole('button', { name: 'Latest', exact: true }).click();
  await expect(links.last()).toHaveAttribute('href', /roll-0#build$/);
  await page.getByRole('radio', { name: '50 runs' }).click();
  await expect(links).toHaveCount(50);
  await expect(rolls.locator('a')).toHaveCount(50);
  await expect(links.last()).toHaveAttribute('href', /roll-0#build$/);
});

test('the entire turn log follows page scroll and keeps each column aligned', async ({ page }) => {
  await page.goto('/training?report=example.gm#audit');
  const table = page.locator('.turn-ledger');
  await expect(table.locator('tbody tr')).toHaveCount(72);
  const headers = await table.locator('thead th').count();
  await expect(table.locator('tbody tr').first().locator('td')).toHaveCount(headers);
  await expect(page.locator('.card .turn-ledger')).toBeVisible();
  await expect(table.getByRole('button', { name: /^Inspect turn 1,/ })).toHaveCSS(
    'border-top-width',
    '0px'
  );
  const wrapper = page.locator('.audit-table-scroll');
  expect(await wrapper.evaluate((el) => el.clientHeight >= el.scrollHeight)).toBe(true);
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await wrapper.evaluate((el) => el.clientWidth >= el.scrollWidth)).toBe(true);
});

test('rolling training measures owner logs once per window and keeps missing boards out', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  const runs = Array.from({ length: 25 }, (_, index) => ({
    run_id: 'sample-' + index,
    card_id: 101101,
    scenario_id: 1,
    status: 'completed',
    run_mode: 'manual',
    region: 'global',
    has_turn_log: index !== 3
  }));
  const requested: string[] = [];
  await page.route(api + 'runs/' + accountId + '*', (route) => route.fulfill({ json: runs }));
  await page.route(api + 'luck/' + accountId + '*', (route) =>
    route.fulfill({ json: { personal: [], community: [] } })
  );
  await page.route(api + 'analytics/' + accountId, (route) =>
    route.fulfill({ json: { manual: [], independent: [] } })
  );
  await page.route(api + 'training-history/' + accountId + '*', (route) => {
    const ids = new URL(route.request().url()).searchParams.get('ids')?.split(',') ?? [];
    expect(ids.length).toBeLessThanOrEqual(5);
    requested.push(...ids);
    const facilities = Array.from({ length: 5 }, (_, facility) => ({
      facility,
      partners: facility === 2 ? [{ chara_id: 2001 }] : []
    }));
    const log = { turns: [{ turn: 1, action: 'speed', facilities }] };
    return route.fulfill({ json: Object.fromEntries(ids.map((id) => [id, log])) });
  });
  await page.goto('/profile/' + accountId + '/runs');
  await page.getByRole('link', { name: 'Rolling luck', exact: true }).click();
  const history = page.getByRole('region', { name: 'Rolling training outcomes' });
  await expect(history).toContainText('9 of 10 logs measured');
  await expect(history).toContainText('Happy Meek');
  await page.getByRole('radio', { name: '25 runs' }).click();
  await expect(history).toContainText('24 of 25 logs measured');
  await expect(history.locator('.bars a')).toHaveCount(24);
  await expect(history.locator('.bars a').first()).toHaveAttribute('href', /sample-24#scenario$/);
  expect(requested).toHaveLength(24);
  expect(requested).not.toContain('sample-3');
});

test('rolling race rewards keep the selected run when more history is loaded', async ({ page }) => {
  await mockOwnerProfile(page, []);
  const runs = Array.from({ length: 25 }, (_, index) => ({
    run_id: 'payout-' + index,
    card_id: 101101,
    scenario_id: 1,
    status: 'completed',
    run_mode: 'manual',
    completed_at: new Date(Date.UTC(2026, 11, 25 - index)).toISOString(),
    region: 'global',
    has_turn_log: true
  }));
  await page.route(api + 'runs/' + accountId + '*', (route) => route.fulfill({ json: runs }));
  await page.route(api + 'luck/' + accountId + '*', (route) =>
    route.fulfill({ json: { personal: [], community: [] } })
  );
  await page.route(api + 'play-rewards/' + accountId + '*', (route) => route.fulfill({ json: [] }));
  await page.route(api + 'training-history/' + accountId + '*', (route) => {
    const ids = new URL(route.request().url()).searchParams.get('ids')?.split(',') ?? [];
    const log = {
      turns: [
        {
          turn: 3,
          race_reward_info: { program_id: 1068, race_reward: [{ item_id: 110, item_num: 20 }] }
        }
      ]
    };
    return route.fulfill({ json: Object.fromEntries(ids.map((id) => [id, log])) });
  });

  await page.goto('/profile/' + accountId + '/runs?view=luck');
  const rewards = page.getByRole('region', { name: 'Reward luck' });
  const bars = rewards.locator('.columns button');
  const open = rewards.getByRole('link', { name: /Open training run/ });
  await expect(bars).toHaveCount(10);
  await bars.nth(1).click();
  await expect(open).toHaveAttribute('href', /payout-8#build$/);

  await page.getByRole('radio', { name: '25 runs' }).click();
  await expect(bars).toHaveCount(25);
  await expect(open).toHaveAttribute('href', /payout-8#build$/);
  await expect(bars.nth(16)).toHaveAttribute('aria-pressed', 'true');

  await bars.first().click();
  await page.getByRole('radio', { name: '10 runs' }).click();
  await expect(open).toHaveAttribute('href', /payout-0#build$/);
});

test('rolling failure luck inspects non-overlapping stretches and links to the source turns', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  const runs = Array.from({ length: 10 }, (_, i) => ({
    run_id: 'risks-' + i,
    card_id: 101101,
    scenario_id: 1,
    status: 'completed',
    run_mode: 'manual',
    region: 'global',
    has_turn_log: true
  }));
  await page.route(api + 'runs/' + accountId + '*', (route) => route.fulfill({ json: runs }));
  await page.route(api + 'luck/' + accountId + '*', (route) =>
    route.fulfill({ json: { personal: [], community: [] } })
  );
  await page.route(api + 'analytics/' + accountId, (route) =>
    route.fulfill({ json: { manual: [], independent: [] } })
  );
  await page.route(api + 'training-history/' + accountId + '*', (route) => {
    const ids = new URL(route.request().url()).searchParams.get('ids')?.split(',') ?? [];
    const logs = ids.map((id) => {
      const turns = Array.from({ length: 5 }, (_, turn) => ({
        turn: turn + 1,
        action: 'speed',
        training_failed: id === 'risks-9' || id === 'risks-8',
        facilities: [{ facility: 0, fail_rate: 20, gains: [15, 0, 0, 0, 0] }]
      }));
      return [id, { turns }];
    });
    return route.fulfill({ json: Object.fromEntries(logs) });
  });

  await page.goto('/profile/' + accountId + '/runs');
  await page.getByRole('link', { name: 'Rolling luck', exact: true }).click();
  const history = page.getByRole('region', { name: 'Rolling training outcomes' });
  await expect(history).toContainText('10 of 10 logs measured');
  const overall = history.getByRole('region', { name: 'Overall training luck' });
  await expect(overall).toContainText('Average of your luck percentiles across 10 runs');
  await expect(overall.locator('.score-line')).toContainText('66.9 / 100');
  await expect(overall).toContainText('Above average');
  await expect(overall).toContainText('50 is typical');
  await expect(overall).toContainText('8 of 10 runs above 50');

  const calculation = overall.getByRole('button', { name: 'Overall training luck calculation' });
  await calculation.click();
  const explanation = overall.getByRole('dialog', { name: 'Overall training luck calculation' });
  await expect(explanation).toBeVisible();
  await expect(explanation).toContainText('scores 40/100');
  await page.keyboard.press('Escape');

  const runLinks = overall.getByRole('link', { name: /Training luck/ });
  await expect(runLinks).toHaveCount(10);
  const fullScale = overall.getByRole('radio', { name: 'Full scale, 0 to 100' });
  await fullScale.click();
  await expect(overall.locator('.tick')).toHaveText(['0', '25', '50', '75', '100']);
  await overall.getByRole('radio', { name: 'Fit scores' }).click();
  await expect(fullScale).toHaveAttribute('aria-checked', 'false');
  await runLinks.first().focus();
  const details = overall.getByRole('group', { name: 'Run score breakdown' });
  const openRun = details.getByRole('link', { name: /Open run for Grass Wonder/ });
  await expect(details).toContainText('Run 1 of 10');
  await expect(details).toContainText('Failures');
  await expect(details).toContainText('5 vs 1.0 expected');
  await expect(details).not.toContainText('Friendship');
  await expect(openRun).toHaveAttribute('href', /risks-9#rng$/);
  await expect(runLinks.first()).toHaveAttribute('href', /risks-9#rng$/);
  await runLinks.first().press('ArrowRight');
  await expect(openRun).toHaveAttribute('href', /risks-8#rng$/);
  await details.getByRole('button', { name: 'Next scored run' }).click();
  await expect(details).toContainText('0 vs 1.0 expected');
  await expect(openRun).toHaveAttribute('href', /risks-7#rng$/);
  await details.getByRole('button', { name: 'Previous scored run' }).click();
  await expect(openRun).toHaveAttribute('href', /risks-8#rng$/);
  await expect(overall.getByRole('link', { name: /Best/ })).toHaveAttribute('href', /#rng$/);
  const measure = history.getByRole('button', { name: /^Failures/ });
  await expect(measure).toHaveAttribute('aria-pressed', 'true');
  const median = measure.locator('.median b');
  await expect(median).toBeVisible();
  await expect(median).toHaveText('P84');
  await expect(median).toHaveCSS('color', /rgb\(190, 120, 255\)|rgb\(126, 34, 206\)/);
  await measure.click();
  const chart = history.locator('.chart');
  await expect(chart).toBeInViewport();
  const selection = history.getByRole('slider', { name: 'Failures stretch' });
  await expect(selection).toHaveAttribute('aria-valuenow', '2');
  await expect(history).toContainText('10/20');
  await expect(history.locator('.analysis > .card')).toHaveCount(2);
  const milestones = history.getByRole('button', { name: 'Milestones in this window' });
  await milestones.click();
  await expect(milestones).toHaveAttribute('aria-expanded', 'true');
  await history.getByRole('button', { name: /z ≤ -2 / }).click();
  await expect(milestones).toHaveAttribute('aria-expanded', 'false');
  await expect(selection).toHaveAttribute('aria-valuenow', '1');
  await selection.press('End');
  await expect(selection).toHaveAttribute('aria-valuenow', '2');
  await expect(history.getByRole('button', { name: /Best P99/ })).toBeVisible();
  await expect(selection).toHaveAttribute('aria-valuetext', /Rolls 21 to 40, P99,/);
  await history.getByRole('button', { name: /Worst P0 / }).click();
  await expect(selection).toHaveAttribute('aria-valuetext', /Rolls 1 to 20, P0,/);
  await expect(selection).toHaveAttribute('aria-valuenow', '1');
  await expect(chart.getByRole('link').first()).toHaveAttribute('href', /risks-9#t=1$/);
  await expect(chart.getByRole('link').last()).toHaveAttribute('href', /risks-6#t=5$/);

  await selection.press('ArrowRight');
  await expect(selection).toHaveAttribute('aria-valuenow', '2');
  await selection.click({ position: { x: 4, y: 12 } });
  await expect(selection).toHaveAttribute('aria-valuenow', '1');

  await history.getByRole('radio', { name: 'Per run' }).click();
  await expect(chart.locator('.bars a')).toHaveCount(10);
  await expect(chart.getByRole('link', { name: /Best P84/ })).toBeVisible();
  await expect(chart.locator('p b')).toHaveCSS(
    'color',
    await median.evaluate((el) => getComputedStyle(el).color)
  );
});

test('inspect the build and its possible rewards at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 820 });
  await page.goto('/training?report=example.gm#build');
  const build = page.locator('.career-build');
  await expect(build).toContainText('21★ total');
  await expect(build).toContainText('2.00★');
  await expect(build.getByRole('region', { name: 'Run lineage' })).toBeVisible();
  const rewardsToggle = build.getByRole('button', { name: 'Rewards and drop rates' });
  await expect(rewardsToggle).toHaveAttribute('aria-expanded', 'false');
  await rewardsToggle.click();

  const rewards = page.getByRole('region', { name: 'Career rewards' });
  const drops = page.getByRole('region', { name: 'Recorded drops' });
  await expect(drops).toContainText('9 recorded results');
  await drops.getByRole('button', { name: 'Drops by race' }).click();
  await expect(drops).toContainText('Junior Make Debut');
  await expect(drops).toContainText('5.0% chance');
  await expect(rewards).toContainText('140 to 14,000');
  await rewards.getByText('Scenario record rewards', { exact: true }).click();
  await expect(rewards.getByText('Ancestral Cleat-Prints')).toBeVisible();
  await rewards.getByRole('radio', { name: 'Races' }).click();
  await expect(rewards).toContainText('Monies');
  const search = rewards.getByRole('combobox', { name: 'Race rewards' });
  await search.fill('Arima');
  await rewards.getByRole('option', { name: 'Arima Kinen' }).first().click();
  await expect(rewards).toContainText('Bonus 1 to 5');
  await rewards.getByRole('radio', { name: 'Team Trials' }).click();
  await expect(rewards).toContainText('Repeat promotion');
  await expect(rewards).toContainText('7,500');
  await rewards.getByRole('radio', { name: 'Other' }).click();
  await expect(rewards).toContainText('Team rating milestones');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await build.getByRole('button', { name: 'Skill hints', exact: true }).click();
  await build
    .getByRole('region', { name: 'Skill hints' })
    .getByRole('button', { name: /^T11\b/ })
    .click();
  await expect(page.locator('.turn-inspector-head')).toContainText('Turn 11');
});
