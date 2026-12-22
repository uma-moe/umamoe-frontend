import { expect, test, type Locator } from './fixtures/test';
import { mockRecordsAccess } from './fixtures/api';

const scenario = {
  scenario_id: 5,
  sample_runs: 120,
  score_percentiles: {
    p10: 11000,
    p25: 12500,
    p50: 15000,
    p75: 17500,
    p90: 19000,
    p95: 19500,
    p99: 19900
  },
  rating_cutoffs: Array.from({ length: 101 }, (_, rank) => 10000 + rank * 100),
  turn_curves: []
};
const benchmarks = {
  schema_version: 1,
  scenarios: [scenario, { ...scenario, scenario_id: 4, sample_runs: 7 }]
};

test.beforeEach(async ({ page }) => {
  await mockRecordsAccess(page);
  await page.route('**/api/v4/companion/rankings*', (route) => {
    const run = {
      position: 1,
      total: 4,
      account_id: '123456789012',
      name: 'Sora',
      score: 19000,
      card_id: 101101,
      scenario_id: 5,
      share_id: 'first',
      full_log: true
    };
    return route.fulfill({
      json: [
        run,
        {
          ...run,
          position: 2,
          score: 18200,
          account_id: '123456789013',
          name: 'Hana',
          share_id: 'second'
        },
        { ...run, position: 3, score: 17600, scenario_id: 4, full_log: false, share_id: 'summary' },
        { ...run, position: 4, score: 10000, account_id: null }
      ]
    });
  });
});

async function headingAppearance(heading: Locator) {
  return heading.evaluate((element) => {
    const style = getComputedStyle(element);

    return {
      background: style.backgroundColor,
      color: style.color,
      font: style.fontFamily,
      size: style.fontSize,
      weight: style.fontWeight,
      spacing: style.letterSpacing,
      casing: style.textTransform
    };
  });
}

test('standings and run headings match the default table', async ({ page }) => {
  await page.goto('/ui-lab#table');
  const standard = page.locator('#table th').first();
  await expect(standard).toBeVisible();
  const expected = await headingAppearance(standard);

  await page.goto('/rankings/achievements');
  const standings = page.getByRole('table', { name: 'Achievement rankings' });
  await expect(standings).toBeVisible();
  expect(await headingAppearance(standings.getByRole('row').first())).toEqual(expected);

  await page.goto('/training?view=best');
  const runs = page.locator('.results .header');
  await expect(runs).toBeAttached();
  expect(await headingAppearance(runs)).toEqual(expected);
});

test('open a published run directly or select two full reports to compare', async ({ page }) => {
  await page.route('**/assets/training/benchmarks.json.gz', (route) =>
    route.fulfill({ json: benchmarks })
  );
  await page.goto('/training?view=best');

  const board = page.locator('.results');
  const reports = board.getByRole('link', { name: 'Open run for Grass Wonder', exact: true });
  await expect(reports).toHaveCount(2);
  await expect(reports.first()).toBeVisible();
  await expect(reports.first()).toHaveAttribute('href', '/training/runs/first');
  await expect(board.getByRole('link', { name: 'Summary', exact: true })).toHaveAttribute(
    'href',
    '/training/runs/summary'
  );
  const anonymousLinks = board
    .locator('.line:not(.header)')
    .filter({ hasText: 'Anonymous' })
    .getByRole('link');
  await expect(anonymousLinks).toHaveCount(1);
  await expect(anonymousLinks).toHaveAttribute(
    'href',
    '/training?view=statistics&mode=manual&card=101101&scenario=5&region=global&rating=10000'
  );

  await board
    .getByRole('button', { name: /as run A/ })
    .first()
    .click();

  const compare = board.getByRole('link', { name: /Compare run A/ });
  await expect(compare).toHaveCount(1);
  await expect(compare).toHaveAttribute(
    'href',
    '/training?a=public.first&b=public.second&region=global&order=best'
  );
  await expect(reports.last()).toHaveAttribute('href', '/training/runs/second');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()?.width ?? 0
  );
});

test('carry the ranking filters into comparisons and show the selected rating in analytics', async ({
  page
}) => {
  await page.goto('/rankings/runs?region=jp&scenario=5&card=101101');
  await expect(page).toHaveURL(/\/training\?view=best&region=jp&card=101101&scenario=5$/);
  const board = page.locator('.results');
  const first = board.locator('.line:not(.header)').filter({ hasText: 'Sora' }).first();
  const scope = 'card=101101&scenario=5&region=jp';
  await expect(first.getByRole('link', { name: /^Analytics for / })).toHaveAttribute(
    'href',
    '/training?view=statistics&mode=manual&' + scope + '&rating=19000'
  );

  await first.getByRole('button', { name: /as run A/ }).click();
  await expect(page.getByRole('link', { name: 'Find run B' })).toHaveAttribute(
    'href',
    '/training?a=public.first&' + scope + '&order=best'
  );
  await expect(board.getByRole('link', { name: /Compare run A/ })).toHaveAttribute(
    'href',
    '/training?a=public.first&b=public.second&' + scope + '&order=best'
  );
  await expect(board.locator('.line:not(.header)').nth(1).locator('.rating')).toHaveAttribute(
    'title',
    '-800 vs run A'
  );

  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(page).toHaveURL(/\/training\?view=best&region=all$/);
  await expect(page.getByRole('link', { name: 'Find run B' })).toHaveCount(0);
  const toggle = page.getByRole('button', { name: 'Best per trainer' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(page).toHaveURL(/\/training$/);
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
});

test('Best per trainer requests ranked results with the current filters and restores log order', async ({
  page
}) => {
  await page.route('**/api/v4/companion/training-logs*', (route) => route.fulfill({ json: [] }));
  await page.goto('/training?card=101101&support=30028&scenario=5&region=jp&order=best');
  const trainer = page.locator('#log-trainer');
  const filtered = page.waitForRequest(
    (req) =>
      req.url().includes('training-logs?') &&
      new URL(req.url()).searchParams.get('trainer') === 'Sora'
  );
  await trainer.fill('Sora');
  await filtered;

  const toggle = page.getByRole('button', { name: 'Best per trainer' });
  const request = page.waitForRequest('**/api/v4/companion/rankings*');
  await toggle.click();

  const scope = new URL((await request).url()).searchParams;
  expect(Object.fromEntries(scope)).toMatchObject({
    board: 'runs',
    scenario: '5',
    card: '101101',
    region: 'jp',
    support: '30028',
    trainer: 'Sora',
    offset: '0'
  });
  await expect(page.locator('.results .line:not(.header)')).toHaveCount(4);
  await expect(trainer).toBeVisible();
  await expect(trainer).toHaveValue('Sora');
  await expect(page.locator('#log-support')).toHaveValue(/Kitasan Black/);
  await expect(page.locator('#log-card')).toHaveValue(/Grass Wonder/);
  await expect(page.locator('#log-scenario')).toContainText('Grandmasters');
  await expect(page.getByRole('radio', { name: 'JP', exact: true })).toBeChecked();
  expect(new URL(page.url()).searchParams.has('trainer')).toBe(false);

  await toggle.click();
  await expect(page).toHaveURL(
    /\/training\?card=101101&support=30028&scenario=5&region=jp&order=best$/
  );
  await expect(trainer).toHaveValue('Sora');
  await expect(page.getByRole('radio', { name: 'Highest rating' })).toBeChecked();
});

test('Best per trainer preserves the training log layout and hides anonymous build details', async ({
  page,
  isMobile
}) => {
  const width = isMobile ? 390 : 1600;
  await page.setViewportSize({ width, height: 900 });

  const build = {
    card_id: 101101,
    talent_level: 5,
    scenario_id: 5,
    region: 'global',
    turn_count: 72,
    completed_at: '2026-12-01',
    final_stats: { speed: 1200, stamina: 780, power: 1100, guts: 555, wit: 999 },
    final_skill_ids: [200012, 200132, 200362, 200352],
    deck: [
      { support_card_id: 30028, limit_break_count: 4 },
      { support_card_id: 30010, limit_break_count: 0 },
      { support_card_id: 30034, limit_break_count: 2 },
      { support_card_id: 30011, limit_break_count: 3 },
      { support_card_id: 30031, limit_break_count: 1 },
      30001
    ]
  };
  const upload = {
    ...build,
    name: 'Sora',
    reference: 'first',
    rank_score: 19000,
    has_turn_log: true
  };
  const ranked = {
    ...build,
    account_id: '123456789012',
    name: 'Sora',
    position: 1,
    total: 2,
    score: 19000,
    share_id: 'first',
    full_log: true
  };
  const anonymous = {
    ...ranked,
    account_id: null,
    name: 'Unclaimed',
    position: 2,
    score: 18000,
    share_id: 'hidden'
  };

  await page.route('**/assets/training/benchmarks.json.gz', (route) =>
    route.fulfill({ json: benchmarks })
  );
  await page.route('**/api/v4/companion/training-logs*', (route) =>
    route.fulfill({ json: [upload] })
  );
  await page.route('**/api/v4/companion/rankings*', (route) =>
    route.fulfill({ json: [ranked, anonymous] })
  );
  await page.goto('/training?scenario=5&region=global');

  const rows = page.locator('.results .line:not(.header)');
  const first = rows.first();
  const dimensions = () =>
    first.evaluate((line) => {
      const row = line.getBoundingClientRect();
      const columns = Array.from(
        line.querySelectorAll('.identity, .course, .rating, .standing, .stats, .deck, .actions'),
        (cell) => {
          const box = cell.getBoundingClientRect();
          return { x: box.x, width: box.width, height: box.height };
        }
      );

      return { top: row.top, width: row.width, height: row.height, columns };
    });

  await expect(first.locator('.percentile')).toHaveText('P90');
  await expect(first.locator('.sp strong')).toContainText('520');
  await page.evaluate(() => document.fonts.ready);
  const portrait = first.locator('.identity .art--square img');
  const logo = first.locator('.course img');
  await expect(portrait).toHaveAttribute('src', /\/umas\/101101\/icon-gold\.webp$/);
  await expect(logo).toBeVisible();
  await expect(logo).toHaveAccessibleName('Grandmasters');
  await expect(logo).toHaveCSS('object-fit', 'contain');
  await expect(first.locator('.actions .ui-button svg')).toHaveCount(2);
  const deck = first.locator('.deck');
  const cards = deck.locator('.art');
  await expect(cards).toHaveCount(6);
  const portraitHeight = await portrait.evaluate((image) => image.clientHeight);
  const cardHeights = await cards.evaluateAll((items) => items.map((item) => item.clientHeight));
  expect(cardHeights).toEqual(Array(6).fill(portraitHeight));
  await expect(deck.getByRole('img', { name: 'Limit break 0 of 4' }).locator('svg')).toHaveCount(4);
  await expect(deck.getByRole('img', { name: 'Limit break not recorded' })).toBeVisible();
  const original = await dimensions();

  await page.getByRole('button', { name: 'Best per trainer' }).click();
  await expect(rows).toHaveCount(2);
  await expect(first.locator('.percentile')).toHaveText('P90');
  await expect(first.locator('.stat strong')).toHaveText(['1,200', '780', '1,100', '555', '999']);
  await expect(first.locator('.sp strong')).toContainText('520');
  await expect(deck.locator('[title="Kitasan Black"]')).toBeVisible();
  await expect(
    deck.getByRole('img', { name: 'Limit break 4 of 4' }).locator('svg.filled')
  ).toHaveCount(4);
  await expect(
    deck.getByRole('img', { name: 'Limit break 2 of 4' }).locator('svg.filled')
  ).toHaveCount(2);
  await expect(first.locator('time:visible')).toContainText('1 Dec 2026');
  if (!isMobile) await expect(first.locator('.course')).toContainText('GLOBAL / 72 turns');
  await expect(portrait).toHaveAttribute('src', /\/umas\/101101\/icon-gold\.webp$/);
  await expect(logo).toBeVisible();
  await expect(first.locator('.actions .ui-button svg')).toHaveCount(2);
  expect(await dimensions()).toEqual(original);
  await expect(page.getByRole('radio', { name: 'Global', exact: true })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Newest' })).toBeChecked();

  const hidden = rows.last();
  await expect(hidden).not.toContainText('Unclaimed');
  await expect(hidden.locator('.identity img')).toHaveAttribute(
    'src',
    /\/umas\/101101\/icon\.webp$/
  );
  await expect(
    hidden.locator('a[href*="hidden"], a[href*="/profile/"], time, .deck [title]')
  ).toHaveCount(0);
  await expect(hidden.locator('.stat strong')).toHaveText(['-', '-', '-', '-', '-']);
  await expect(hidden.locator('.sp strong')).not.toContainText('520');
  await expect(hidden).not.toContainText('72 turns');

  if (!isMobile) {
    const byRating = page.getByRole('button', { name: /^Sort by Rating/ });
    await byRating.click();
    await expect(first.locator('.rating')).toHaveText('19,000');
    await byRating.click();
    await expect(first.locator('.rating')).toHaveText('18,000');
    await expect(first.locator('.position')).toHaveText('#2');
  }

  await page.getByRole('button', { name: 'Best per trainer' }).click();
  await expect(page.getByRole('radio', { name: 'Global', exact: true })).toBeChecked();
  await expect(rows).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
});

test('Best per trainer can switch off without any filters', async ({ page }) => {
  await page.route('**/api/v4/companion/training-logs*', (route) => route.fulfill({ json: [] }));
  await page.goto('/training?view=best');
  const toggle = page.getByRole('button', { name: 'Best per trainer' });
  await toggle.click();

  await expect(page).toHaveURL(/\/training$/);
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('radio', { name: 'Newest' })).toBeChecked();
});

test('Completionists link to each public trainer’s earned titles only', async ({
  page,
  isMobile
}) => {
  await page.route('**/api/v4/companion/rankings*', (route) =>
    route.fulfill({
      json: [
        {
          position: 1,
          total: 3,
          account_id: '123456789012',
          name: 'Sora',
          score: 2,
          completionist_trainee_ids: [1001, 1068],
          titles: 50,
          trophies: 151
        },
        {
          position: 1,
          total: 3,
          account_id: '123456789013',
          name: 'Hana',
          score: 2,
          completionist_trainee_ids: [1002, 1003]
        },
        {
          position: 3,
          total: 3,
          score: 1,
          account_id: null,
          name: 'Hidden',
          completionist_trainee_ids: [1001]
        }
      ]
    })
  );

  const request = page.waitForRequest('**/api/v4/companion/rankings*');
  await page.goto('/rankings/achievements?category=completionists');
  expect(new URL((await request).url()).searchParams.get('board')).toBe('completionists');
  const hidden = page.getByRole('row').filter({ hasText: 'Anonymous' });
  await expect(hidden).toBeVisible();
  await expect(hidden.locator('a,button')).toHaveCount(0);

  await expect(page.getByRole('columnheader', { name: 'Completionist titles' })).toBeVisible();
  const trainer = page.getByRole('link', { name: 'Sora', exact: true });
  await expect(trainer).toHaveAttribute('href', '/profile/123456789012');
  if (!isMobile) {
    const row = page.getByRole('row').filter({ has: trainer });
    await expect(row.locator('img')).toHaveCount(2);
    await expect(row.locator('img').last()).toHaveAttribute('src', /\/umas\/106801\/icon\.webp$/);
  }

  await expect(page.getByRole('link', { name: 'View titles earned by Sora' })).toHaveAttribute(
    'href',
    '/profile/123456789012/titles?q=Completionist&status=complete'
  );
  await expect(page.getByRole('link', { name: 'View titles earned by Hana' })).toHaveAttribute(
    'href',
    '/profile/123456789013/titles?q=Completionist&status=complete'
  );
});

test('public reports remain available while the trainee catalog recovers', async ({ page }) => {
  let unavailable = true;
  await page.route('**/resources/**/character.json*', (route) =>
    unavailable ? route.fulfill({ status: 503 }) : route.fallback()
  );

  await page.goto('/training?view=best');
  const retry = page.getByRole('button', { name: 'Retry trainees' });
  const board = page.locator('.results');
  await expect(retry).toBeVisible();
  await expect(board.getByRole('link', { name: /^Open run for / }).first()).toBeVisible();
  await expect(
    board.getByRole('link', { name: /Analytics for Trainee #101101/ }).first()
  ).toHaveAttribute('href', /rating=19000$/);

  unavailable = false;
  await retry.click();
  await expect(page.getByRole('combobox', { name: 'Trainee' })).toBeEnabled();
  await expect(
    board.getByRole('link', { name: /Analytics for Grass Wonder/ }).first()
  ).toBeVisible();
});

test('keep the trainer, rating and both report actions visible at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 750 });
  await page.goto('/training?view=best');

  const board = page.locator('.results');
  const first = board.locator('.line:not(.header)').filter({ hasText: 'Sora' }).first();
  const trainer = first.getByRole('link', { name: 'Sora', exact: true });
  await expect(trainer).toBeVisible();
  expect(await trainer.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
    true
  );
  await expect(first.getByText('19,000', { exact: true })).toBeVisible();
  await expect(first.getByRole('link', { name: /^Open run for / })).toBeInViewport({
    ratio: 1
  });
  await expect(first.getByRole('button', { name: /as run A/ })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('retry missing benchmarks and show scenario percentiles beside ratings in both modes', async ({
  page
}) => {
  let requests = 0;
  await page.route('**/assets/training/benchmarks.json.gz', (route) => {
    requests++;
    return requests === 1 ? route.fulfill({ status: 503 }) : route.fulfill({ json: benchmarks });
  });
  await page.goto('/training?view=best');

  const board = page.locator('.results');
  const scores = board.locator('.line:not(.header) .standing :is(.percentile, .unranked)');
  await expect(scores.first()).toBeVisible();
  await expect(board.getByText('19,000', { exact: true })).toBeVisible();
  await expect(scores).toHaveText(['-', '-', '-', '-']);
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(scores).toHaveText(['P90', 'P82', '-', 'P0']);

  const independent = page.waitForRequest(
    (request) => new URL(request.url()).searchParams.get('independent') === 'true'
  );
  await page.locator('#log-mode').click();
  await page.getByRole('option', { name: 'Independent', exact: true }).click();
  await independent;
  await expect(board.getByText('P90', { exact: true })).toBeVisible();
  expect(requests).toBe(2);
});

test('ranking scores explain the scenario median and difference from the keyboard', async ({
  page
}) => {
  await page.route('**/assets/training/benchmarks.json.gz', (route) =>
    route.fulfill({ json: benchmarks })
  );
  await page.goto('/training?view=best');

  const name = 'Log score for rank 1, P90';
  const trigger = page.getByRole('button', { name });
  await trigger.focus();
  await trigger.press('Enter');

  const detail = page.getByRole('dialog', { name });
  await expect(detail.getByText('15,000', { exact: true })).toBeVisible();
  await expect(detail.getByText('+4,000', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(detail).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('ranking comparison stays within reach down a long page', async ({ page }) => {
  const trainers = Array.from({ length: 40 }, (_, index) => ({
    account_id: String(123456780000 + index),
    name: 'Trainer ' + index,
    position: index + 1,
    total: 40,
    score: 19000 - index * 20,
    card_id: 101101,
    scenario_id: 5,
    full_log: true,
    share_id: 'share-' + index
  }));
  await page.route('**/api/v4/companion/rankings*', (route) => route.fulfill({ json: trainers }));
  await page.goto('/training?view=best');

  const board = page.locator('.results');
  await board
    .getByRole('button', { name: /as run A/ })
    .first()
    .click();
  await board
    .getByRole('link', { name: /Compare run A/ })
    .last()
    .scrollIntoViewIfNeeded();

  const find = page.getByRole('link', { name: 'Find run B' });
  await expect(find).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Clear run A' }).click();
  await expect(find).toHaveCount(0);
});

test('award rankings keep tied trainers level and distinguish missing counts from zero', async ({
  page
}) => {
  const winner = { position: 1, total: 4, titles: 60, trophies: 40, score: 100 };
  const rows = [
    winner,
    { ...winner, titles: 40, trophies: 60 },
    { position: 3, total: 4, titles: 0, trophies: 8, score: 8 },
    { position: 4, total: 4, titles: null, trophies: null, score: 0 }
  ];
  await page.route('**/api/v4/companion/rankings*', (route) => route.fulfill({ json: rows }));
  await page.goto('/rankings/achievements');

  const board = page.getByRole('table', { name: 'Achievement rankings' });
  await expect(board.getByLabel('1st place')).toHaveCount(2);
  await expect(board.locator('[role="cell"].award-progress')).toHaveText([
    '100 of 100 on this page',
    '100 of 100 on this page',
    '8 of 100 on this page',
    '-'
  ]);
  await expect(
    board.getByRole('row').nth(3).getByRole('cell', { name: '0', exact: true })
  ).toBeVisible();
});

test('ranking logos keep wide and tall artwork proportional beside the report actions', async ({
  page
}) => {
  await page.route('**/scenarios/*/logo.webp*', (route) => {
    const packed = route.request().url().includes('/scenarios/4/');
    const dimensions = packed ? 'width="496" height="364"' : 'width="380" height="452"';

    return route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" ' + dimensions + '></svg>'
    });
  });
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/training?view=best');

  const board = page.locator('.results');
  const images = board.locator('.line:not(.header) .course img');
  await expect(images).toHaveCount(4);
  await expect(images.first()).toBeVisible();

  for (const width of [1600, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const sizes = await images.evaluateAll(async (logos) =>
      Promise.all(
        logos.map(async (logo) => {
          if (!(logo instanceof HTMLImageElement)) throw new Error('Expected scenario image');
          await logo.decode();
          const portrait = logo.closest('.line')?.querySelector('.identity img');

          return {
            width: logo.width,
            height: logo.height,
            ratio: logo.src.includes('/scenarios/4/')
              ? 423 / 269
              : logo.naturalWidth / logo.naturalHeight,
            available: logo.closest('.course')?.clientWidth ?? 0,
            portraitHeight: portrait?.clientHeight
          };
        })
      )
    );
    for (const size of sizes) {
      expect(size.height).toBeGreaterThan(0);
      const expectedWidth = Math.min(size.available, (size.portraitHeight ?? 0) * size.ratio);
      expect(Math.abs(size.width - expectedWidth)).toBeLessThan(1.5);
      expect(Math.abs(size.width - size.height * size.ratio)).toBeLessThan(1.5);
    }

    const first = board.locator('.line:not(.header)').first();
    const analytics = first.getByRole('link', { name: /^Analytics for / });
    await expect(analytics).toHaveAttribute('href', /scenario=5.*rating=19000/);
    await analytics.click({ trial: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test('fan rankings share column labels and align them with the values', async ({ page }) => {
  const trainers = ['Haru', 'Aoi'].map((trainer_name, i) => ({
    viewer_id: i + 1,
    rank: i + 1,
    trainer_name,
    monthly_gain: 10000 - i,
    total_fans: 100000 - i
  }));
  await page.route('**/api/v4/rankings/*?*', (route) =>
    route.fulfill({
      json: { rankings: trainers, total: trainers.length, total_pages: 1 }
    })
  );
  await page.goto('/rankings');

  const label = page.locator('.columns').getByText('Monthly gain');
  const gain = page.locator('.leader-row').last().locator('.positive dd');
  await expect(label).toBeVisible();
  await expect(gain).toBeVisible();
  const headerRight = await label.evaluate((element) => element.getBoundingClientRect().right);
  const valueRight = await gain.evaluate((element) => element.getBoundingClientRect().right);
  expect(valueRight).toBeCloseTo(headerRight, 0);
});
