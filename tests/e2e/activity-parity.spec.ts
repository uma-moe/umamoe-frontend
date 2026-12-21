import { expect, test } from './fixtures/test';
import { activityReport, mockActivity } from './fixtures/api';
import { minuteReport } from './fixtures/activity-sampling';

test('Activity list retains Angular filters, facts, metrics, and query compatibility', async ({
  page
}) => {
  await mockActivity(page);
  await page.goto('/activity?sortBy=active_time&minScore=40&minDays=7');
  await expect(page.getByRole('heading', { name: 'Top 100 Club Activity Reports' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Sort by' })).toContainText('Active time');
  await expect(page.getByText('Mejiro Analyst')).toBeVisible();
  await expect(page.getByText('Fan gain').first()).toBeVisible();
  await expect(page.getByText('84')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    await page.evaluate(() => innerWidth)
  );
  await expect(page.locator('.pager nav button')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Previous page', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Next page', exact: true })).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  const selects = page.locator('.filters [role="combobox"]');
  const widths = await selects.evaluateAll((elements) =>
    elements.map((el) => el.getBoundingClientRect().width)
  );

  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1);
  for (const select of await selects.all())
    await expect(select.locator('.selected-copy svg')).toBeVisible();
});

test('Activity detail exposes every Angular report family and remains contained on mobile', async ({
  page
}) => {
  await mockActivity(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/activity/42');
  for (const heading of [
    'Score inputs',
    'Why this account received this score',
    'Weekly activity heatmap',
    'Career length buckets',
    'Daily fan gain',
    'Top sessions',
    'Short careers',
    'Probe metrics'
  ])
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
  await expect(page.getByRole('table', { name: /Snapshots for/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('Activity rows retain neutral metrics and the dense mobile evidence layout', async ({
  page
}) => {
  await mockActivity(page);
  await page.goto('/activity');
  const row = page.locator('.activity-row').first();
  await expect(row).toBeVisible();
  await expect(row.locator('.identity small')).toContainText('Rate anomaly');
  for (const width of [1536, 390]) {
    await page.setViewportSize({ width, height: 960 });
    const value = row.locator('dd').first(),
      label = row.locator('dt').first();

    expect((await value.boundingBox())!.y).toBeLessThan((await label.boundingBox())!.y);
    if (width === 390) {
      await expect(row.locator('.rank')).toBeHidden();
      expect((await row.locator('.open').boundingBox())!.width).toBeGreaterThanOrEqual(44);

      await expect(row.locator('.open a')).toHaveCSS('min-height', '44px');
      expect(await row.evaluate((node) => node.clientHeight)).toBeLessThan(150);
      await expect(row.locator('.identity small')).toContainText('Short high-fan careers');
    }

    if (width === 1536) {
      expect(await row.evaluate((node) => node.clientHeight)).toBeLessThan(76);
    }

    for (const theme of ['light', 'dark']) {
      if ((await page.locator('html').getAttribute('data-theme')) !== theme)
        await page.getByRole('button', { name: 'Toggle theme' }).click();
      for (const [index, token] of ['--accent-warning', '--accent-green-strong'].entries()) {
        const color = await page.evaluate((token) => {
          const probe = document.createElement('span');
          probe.style.color = `var(${token})`;
          document.body.append(probe);
          const color = getComputedStyle(probe).color;
          probe.remove();
          return color;
        }, token);

        await expect(
          page.locator('.activity-row').nth(index).locator('.row-score strong')
        ).toHaveCSS('color', color);
      }

      expect(await row.locator('dl').evaluate((el) => getComputedStyle(el).color)).toBe(
        await page.locator('html').evaluate((el) => {
          const probe = document.createElement('span');
          probe.style.color = 'var(--text-primary)';
          el.append(probe);
          const color = getComputedStyle(probe).color;
          probe.remove();
          return color;
        })
      );
    }
  }
});

test('Activity navigation reloads list and report state without a full browser reload', async ({
  page
}) => {
  await mockActivity(page);
  await page.goto('/activity?sortBy=active_time&minDays=7');
  await page.getByRole('link', { name: 'Mejiro Analyst', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Score inputs', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.locator('.activity-list')).toContainText('Mejiro Analyst');
  await expect(page.getByRole('combobox', { name: 'Sort by', exact: true })).toContainText(
    'Active time'
  );

  await expect(page.getByRole('combobox', { name: 'Minimum observed', exact: true })).toContainText(
    '7+ observed days'
  );
});

test('Account filters are opt-in, survive report navigation and clear together', async ({
  page
}) => {
  const requests: URLSearchParams[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname === '/api/v4/shame/hall') requests.push(url.searchParams);
  });

  await mockActivity(page);
  await page.goto('/activity?page=2&minDays=7');
  const banned = page.getByRole('checkbox', { name: 'Include banned or deleted accounts' });
  const inactive = page.getByRole('checkbox', { name: /Include accounts inactive/ });
  const trainer = page.getByRole('link', { name: 'Mejiro Analyst', exact: true });
  await expect(trainer).toBeVisible();
  expect(requests[0]?.has('include_banned')).toBe(false);
  expect(requests[0]?.has('include_abandoned')).toBe(false);

  await inactive.check();
  await expect(trainer).toBeVisible();
  expect(requests.at(-1)?.get('include_abandoned')).toBe('true');
  expect(requests.at(-1)?.has('include_banned')).toBe(false);
  expect(requests.at(-1)?.get('page')).toBe('0');

  await banned.check();
  await expect(trainer).toHaveAttribute('href', /includeBanned=true/);
  expect(requests.at(-1)?.get('include_banned')).toBe('true');
  expect(requests.at(-1)?.get('include_abandoned')).toBe('true');
  await trainer.click();
  await expect(page).toHaveURL(/activity\/42\?.*includeAbandoned=true/);

  await page.getByRole('link', { name: 'Back to activity reports' }).click();
  await expect(banned).toBeChecked();
  await expect(inactive).toBeChecked();

  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(banned).not.toBeChecked();
  await expect(inactive).not.toBeChecked();
  await expect(page).toHaveURL(/\/activity$/);
  await expect(trainer).toHaveAttribute('href', '/activity/42');
});

test('Both account statuses and zero scores stay visible on narrow screens', async ({ page }) => {
  const account = {
    ...activityReport.score,
    trainer_name: 'Trainer with a very long name',
    circle_name: 'Club with a very long name',
    viewer_id: 123456789,
    is_banned: true,
    is_abandoned: true,
    last_login_at: null,
    suspicion_score: 0,
    evidence: { verdict: 'below_threshold', reasons: [], caveats: [], summary: '' }
  };

  await page.route('**/api/v4/shame/hall*', (route) =>
    route.fulfill({ json: { entries: [account], total: 1, total_pages: 1, page: 0, limit: 50 } })
  );
  await page.route('**/api/v4/shame/viewer/123456789*', (route) =>
    route.fulfill({ json: { ...activityReport, score: account } })
  );

  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/activity?includeBanned=true&includeAbandoned=true&sortBy=short_high_fan');
  const status = page.locator('.account-status');
  await expect(status).toContainText('Banned/deleted');
  await expect(status).toContainText('Inactive 14d+');
  await expect(page.locator('.row-score strong')).toHaveText('0');
  await expect(page.locator('.activity-row dl')).toContainText('Short high-fan');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await page.getByRole('link', { name: account.trainer_name, exact: true }).click();
  await expect(page.getByRole('heading', { name: account.trainer_name })).toBeVisible();
  await expect(status).toContainText('Banned/deleted');
  await expect(status).toContainText('Inactive 14d+');
  await expect(page.locator('.observations dd').last()).toHaveText('-');
  await expect(page.locator('.observations time').last()).toHaveAttribute(
    'datetime',
    account.last_active_at
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('Report explanations, charts and snapshots remain usable on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await mockActivity(page);
  await page.goto('/activity/42');

  await expect(page.getByText('Repeated short windows.')).toBeVisible();
  await page.getByRole('button', { name: 'Rate', exact: true }).click();
  await expect(page.getByText('High output pace.')).toBeVisible();
  await page.getByRole('button', { name: 'Score limitations' }).click();
  await expect(page.getByText('Snapshots can include idle gaps and missed changes.')).toBeVisible();
  await page.keyboard.press('Escape');

  const heatmap = page.getByRole('table', { name: /by weekday and hour/ });
  const lastHour = heatmap.locator('tbody tr').first().locator('td').last();
  await heatmap.scrollIntoViewIfNeeded();
  await expect(lastHour).toBeInViewport({ ratio: 1 });

  await page.getByRole('button', { name: 'Expand Weekly activity heatmap' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');

  const expand = page.getByRole('button', { name: /Snapshot details for/ }).first();
  const timeline = page.getByRole('table', { name: /Snapshots for/ });
  await expect(expand).toHaveAttribute('aria-expanded', 'true');
  await expand.click();
  await expect(timeline).toBeHidden();
  await expand.click();
  await expect(timeline).toBeVisible();
});

test('Short careers keep their own selection across overlapping snapshot histories', async ({
  page
}) => {
  await mockActivity(page);
  await page.goto('/activity/42');

  const latest = page.getByRole('table', { name: 'Snapshots for Aug 20 12:20 UTC' });
  const earlier = page.getByRole('table', { name: 'Snapshots for Aug 20 12:15 UTC' });
  await expect(latest).toBeVisible();
  await expect(earlier).toBeHidden();
  await expect(latest.locator('time')).toHaveText([
    '12:05',
    '12:10',
    '12:15',
    /Selected snapshot\s*12:20/,
    '12:25',
    '12:30',
    '12:35'
  ]);
  const focus = latest.locator('[aria-current=true]');
  await expect(focus.locator('td')).toHaveText(['103,800,000', '+950,000', '5m', '1', '5m']);
  await expect(latest.locator('tbody tr').last().locator('td')).toHaveText([
    '103,800,000',
    '0',
    '5m',
    '0',
    '0s'
  ]);

  await page.getByRole('button', { name: /Snapshot details for Aug 20 12:15/ }).click();
  await expect(earlier.locator('time')).toHaveCount(6);
  await expect(earlier.locator('[aria-current=true] time')).toHaveAttribute(
    'datetime',
    '2026-08-20T12:15:00Z'
  );
  await expect(focus.locator('time')).toHaveAttribute('datetime', '2026-08-20T12:20:00Z');

  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page
      .locator('.records, .timeline')
      .evaluateAll((sections) =>
        sections
          .filter((section) => section.scrollWidth > section.clientWidth + 1)
          .map((section) => section.className)
      );
    expect(overflow).toEqual([]);
  }
});

test('A two-minute interval takes twice the space of a one-minute interval', async ({ page }) => {
  await page.route('**/api/v4/shame/viewer/42*', (route) => route.fulfill({ json: minuteReport }));
  await page.goto('/activity/42');
  const timeline = page.getByRole('table', { name: 'Snapshots for Aug 20 12:20 UTC' });
  await expect(timeline).toBeVisible();
  await expect(timeline.locator('tbody tr td:nth-child(4)')).toHaveText([
    '1m',
    '1m',
    '2m',
    '2m',
    '1m',
    '1m',
    '1m'
  ]);

  for (const width of [1440, 1024, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const distances = await timeline.locator('.track').evaluateAll((markers, horizontal) => {
      const positions = markers.map((marker) => {
        const rect = marker.getBoundingClientRect();
        return horizontal ? rect.x + rect.width / 2 : rect.y + rect.height / 2;
      });

      return positions.slice(1).map((position, index) => position - positions[index]);
    }, width >= 1024);

    const minute = distances[0];
    expect(minute).toBeGreaterThan(20);
    for (const [index, duration] of [1, 2, 2, 1, 1, 1].entries()) {
      expect(Math.abs(distances[index] - minute * duration)).toBeLessThan(1.5);
    }
  }
});

test('A short career without neighbors retains its previous snapshot across midnight', async ({
  page
}) => {
  const career = {
    ...activityReport.short_career_snapshots[0],
    prior_snapshots: [],
    next_snapshots: [],
    previous_snapshot_time: '2026-08-19T23:57:01Z',
    snapshot_time: '2026-08-20T00:02:00Z',
    snapshot_gap_seconds: 299,
    previous_career_gap_seconds: null,
    fans_per_minute: { source: '95000', parsedValue: 95000 }
  };
  await page.route('**/api/v4/shame/viewer/42*', (route) =>
    route.fulfill({ json: { ...activityReport, short_career_snapshots: [career] } })
  );
  await page.goto('/activity/42');

  const timeline = page.getByRole('table', { name: /Snapshots for Aug 20 00:02/ });
  const readings = timeline.locator('tbody tr');
  await expect(readings).toHaveCount(2);
  await expect(readings.first().locator('time')).toHaveText('Aug 19 23:57');
  await expect(readings.first().locator('td')).toHaveText(['102,850,000', '-', '-']);
  await expect(readings.last().locator('td')).toHaveText(['103,800,000', '+950,000', '4m 59s']);
  await expect(page.getByRole('button', { name: /Snapshot details for/ })).toContainText('95K');
});

test('Top sessions reveal the separate play windows of a day', async ({ page }) => {
  await mockActivity(page);
  await page.goto('/activity/42');
  const day = page.getByRole('button', { name: /Sessions for Aug 20 UTC/ });
  const sessions = page.locator('.records .session');

  await expect(day).toHaveAttribute('aria-expanded', 'false');
  await day.click();
  await expect(sessions).toHaveCount(3);
  await expect(sessions.nth(1)).toBeVisible();
  await expect(sessions.nth(1)).toContainText('12:00 – 15:00');
  await expect(sessions.nth(1).getByTitle('4,200,000')).toBeVisible();
  await day.click();
  await expect(sessions.first()).toBeHidden();
});
