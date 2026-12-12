import { expect, test } from './fixtures/test';
import { mockDatabase, record } from './fixtures/api';

test.use({ locale: 'en-US' });

test('database pagination shows nearby pages, result ranges and direct page navigation', async ({
  page,
  isMobile
}) => {
  await mockDatabase(page);
  await page.route('**/search/query?*', (route) => {
    const current = Number(new URL(route.request().url()).searchParams.get('page'));
    const item = record();
    item.trainer_name = `Page ${current + 1} Trainer`;
    return route.fulfill({
      json: { items: [item], total: 10000, page: current, limit: 12, total_pages: 834 }
    });
  });

  await page.goto('/database?page=2');
  const pagination = page.getByRole('navigation', { name: 'Pagination', exact: true });
  await expect(pagination).toContainText('13–24 of 10,000 results');
  if (!isMobile) {
    await expect(pagination.getByRole('button', { name: 'Page 3', exact: true })).toBeVisible();
    await expect(pagination.getByRole('button', { name: 'Page 5', exact: true })).toBeVisible();
  }

  const jump = pagination.getByRole('spinbutton', { name: 'Go to page' });
  const jumpToggle = pagination.getByRole('button', { name: 'Jump to page', exact: true });
  await expect(jump).toBeHidden();
  await jumpToggle.click();
  await expect(jump).toBeFocused();
  await jump.fill('417');
  await jump.press('Enter');
  await expect(page.locator('.inheritance-card')).toContainText('Page 417 Trainer');
  await expect(pagination).toContainText('4,993–5,004 of 10,000 results');
  await pagination.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(page).toHaveURL(/page=418/);
  await pagination.getByRole('button', { name: 'Previous page', exact: true }).click();
  await expect(page).toHaveURL(/page=417/);
  await jumpToggle.click();
  await jump.fill('834');
  await pagination.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(pagination).toContainText('9,997–10,000 of 10,000 results');
  await expect(pagination.getByRole('button', { name: 'Next page', exact: true })).toBeDisabled();
  await jumpToggle.click();
  await jump.fill('835');
  await jump.press('Enter');
  expect(
    await jump.evaluate((element) => (element as HTMLInputElement).validity.rangeOverflow)
  ).toBe(true);
  await expect(page).toHaveURL(/page=834/);
  await jump.press('Escape');
  await expect(jump).toBeHidden();
  await expect(jumpToggle).toBeFocused();
  await pagination.screenshot({ path: test.info().outputPath('database-pagination.png') });
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(pagination.getByText('Page 834')).toBeVisible();
  await pagination.screenshot({ path: test.info().outputPath('database-pagination-320.png') });
  await jumpToggle.click();
  await expect(jump).toBeVisible();
  expect(await pagination.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
    true
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await jump.fill('2');
  await jump.press('Enter');
  await expect(page).toHaveURL(/page=2/);
  await expect(jump).toBeHidden();
});

test('database pagination keeps small result sets in one centered control', async ({ page }) => {
  await mockDatabase(page);
  await page.route('**/search/query?*', (route) => {
    const current = Number(new URL(route.request().url()).searchParams.get('page'));
    return route.fulfill({
      json: { items: [record()], total: 25, page: current, limit: 12, total_pages: 3 }
    });
  });

  await page.goto('/database?page=1');
  const pagination = page.getByRole('navigation', { name: 'Pagination', exact: true });
  await expect(pagination).toContainText('1–12 of 25 results');
  await expect(pagination.getByRole('button', { name: 'Jump to page', exact: true })).toHaveCount(
    0
  );

  await expect(pagination.getByRole('spinbutton')).toHaveCount(0);
  await pagination.getByRole('button', { name: 'Page 2', exact: true }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(pagination).toContainText('13–24 of 25 results');
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const bounds = await pagination.boundingBox();
    const current = await pagination
      .getByRole('button', { name: 'Page 2', exact: true })
      .boundingBox();

    expect(
      Math.abs(current!.x + current!.width / 2 - (bounds!.x + bounds!.width / 2))
    ).toBeLessThan(20);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
    await pagination.screenshot({
      path: test.info().outputPath(`database-pagination-small-${width}.png`)
    });
  }
});

test('database follows publisher viewport breakpoints with a scrollbar and registers only visible placements', async ({
  page,
  isMobile
}) => {
  await page.setViewportSize({ width: 1714, height: 900 });
  await mockDatabase(page);
  await page.route('**/search/query?*', (route) =>
    route.fulfill({
      json: {
        items: Array.from({ length: 12 }, (_, index) => {
          const item = record(String(123456789012 + index));
          item.inheritance.inheritance_id = index + 1;
          return item;
        }),
        total: 12,
        page: 0,
        limit: 12,
        total_pages: 1
      }
    })
  );

  await page.route('https://cdn.fuseplatform.net/**/fuse.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
    window.adRegistrations = [];
    window.adDestroyed = [];
    window.adPages = [];
    window.fusetag = { registerZone(id) {
      const element = document.getElementById(id);
      const computed = getComputedStyle(element);
      window.adRegistrations.push({
        id,
        fuse: element.dataset.fuse,
        width: element.getBoundingClientRect().width,
        preFillHeight: computed.height,
        maxWidth: computed.maxWidth,
        maxHeight: computed.maxHeight
      });
      const rail = element.dataset.fuse.includes('sticky_vrec');
      const leftRail = element.dataset.fuse.includes('_lhs');
      if (leftRail && innerWidth < 2215) return;
      if (rail && innerWidth < 1715) return;
      element.innerHTML = rail ? '<div style="height:600px;width:160px">Rail advertisement</div>' : '<div style="height:250px;width:300px">Test advertisement</div>';
    }, pageInit() { window.adPages.push(location.pathname); }, destroyZone(id) { window.adDestroyed.push(id); } };
  `
    })
  );

  await page.goto('/database');
  await page.addStyleTag({
    content: 'html{overflow-y:scroll;scrollbar-gutter:stable}::-webkit-scrollbar{width:15px}'
  });

  if (!isMobile)
    expect((await page.locator('[data-app-shell]').boundingBox())!.width).toBeLessThan(1714);
  const inline = page.locator('[data-ad-kind="inline"]');
  const top = page.locator('[data-ad-kind="leaderboard"]');
  const right = page.locator('[data-ad-position="right-rail"]');
  await expect(inline).toHaveCount(1);
  await expect(top).toBeVisible();
  await expect(inline.first()).toBeVisible();
  await expect(right).toBeHidden();
  await expect(page.locator('[data-ad-target="database_content_top"]')).toHaveAttribute(
    'data-fuse',
    'database_header'
  );
  // First inline slot registers eagerly so Prebid completes before scrolling and its target starts at 0px for miniscroller.
  await expect(page.locator('[data-ad-target="database_interscroller_1"]')).toHaveAttribute(
    'data-fuse',
    'database_incontent_1'
  );
  expect((await top.boundingBox())!.height).toBeGreaterThanOrEqual(90);
  expect((await top.boundingBox())!.height).toBeLessThanOrEqual(250);
  expect((await inline.boundingBox())!.height).toBeGreaterThanOrEqual(250);
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as unknown as {
            adRegistrations: Array<{ id: string; preFillHeight: string; maxHeight: string }>;
          }
        ).adRegistrations?.map((item) => ({
          id: item.id,
          preFillHeight: item.preFillHeight,
          maxHeight: item.maxHeight
        }))
      )
    )
    .toEqual([
      { id: 'ad-database_content_top', preFillHeight: '0px', maxHeight: '250px' },
      { id: 'ad-database_interscroller_1', preFillHeight: '0px', maxHeight: 'none' }
    ]);
  const middle = page.locator('.inheritance-list [data-ad-kind="inline"]');
  expect(
    await middle.evaluate((element) =>
      Number(element.closest('[data-virtual-index]')?.getAttribute('data-virtual-index'))
    )
  ).toBe(5);
  for (const width of [
    1714, 1715, 1799, 1800, 1815, 1920, 2214, 2215, 2560, 1920, 1536, 1301, 390, 1715
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(inline.first()).toBeVisible();
    await expect(top).toBeVisible();
    const topHeight = (await top.boundingBox())!.height;
    if (width < 768) {
      expect(topHeight).toBeGreaterThanOrEqual(50);
      expect(topHeight).toBeLessThanOrEqual(100);
    } else {
      expect(topHeight).toBeGreaterThanOrEqual(90);
      expect(topHeight).toBeLessThanOrEqual(250);
    }

    if (width >= 1715) {
      await expect(right).toBeVisible();
      await expect(right.getByText('Rail advertisement')).toBeVisible();
      const expectedRailMaxWidth = width >= 2215 ? '300px' : '160px';
      expect(
        await right
          .locator('[data-ad-target]')
          .evaluate((element) => [
            getComputedStyle(element).maxWidth,
            getComputedStyle(element).maxHeight
          ])
      ).toEqual([expectedRailMaxWidth, '600px']);
      await expect
        .poll(() =>
          page.evaluate(() =>
            (window as unknown as { adRegistrations: Array<{ id: string }> }).adRegistrations.some(
              (item) => item.id === 'ad-database_sticky_vrec_right'
            )
          )
        )
        .toBe(true);
    } else {
      await expect(right).toBeHidden();
    }

    if (width >= 2215) {
      const left = page.locator('[data-ad-position="left-rail"]');
      await expect(left.getByText('Rail advertisement')).toBeVisible();
      expect(
        await left
          .locator('[data-ad-target]')
          .evaluate((element) => [
            getComputedStyle(element).maxWidth,
            getComputedStyle(element).maxHeight
          ])
      ).toEqual(['300px', '600px']);
    } else await expect(page.locator('[data-ad-position="left-rail"]')).toBeHidden();

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
  }

  const registrations = await page.evaluate(
    () => (window as unknown as { adRegistrations: Array<{ width: number }> }).adRegistrations
  );

  expect(registrations.every((item) => item.width > 0)).toBe(true);
  expect(await page.evaluate(() => (window as unknown as { adPages: string[] }).adPages)).toEqual([
    '/database'
  ]);
  expect(
    await page.evaluate(() => (window as unknown as { adDestroyed: string[] }).adDestroyed)
  ).toEqual(
    expect.arrayContaining(['ad-database_sticky_vrec_right', 'ad-database_sticky_vrec_left'])
  );
});

test('global ad placeholder flag renders visible placeholders across all viewport sizes without loading Fuse', async ({
  page
}) => {
  let fuseRequests = 0;
  await mockDatabase(page);
  await page.route('https://cdn.fuseplatform.net/**/fuse.js', (route) => {
    fuseRequests++;
    return route.abort();
  });

  await page.goto('/database?ad_placeholders=1');
  const footer = page.locator('.uma-footer-ad--placeholder');
  const top = page.locator('[data-ad-placement="database_content_top"]');
  const rightRail = page.locator('[data-ad-position="right-rail"]');
  const leftRail = page.locator('[data-ad-position="left-rail"]');

  for (const width of [390, 1024, 1536, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(footer).toBeVisible();
    await expect(footer).toHaveAttribute(
      'data-ad-placement',
      width >= 1098 ? 'scrolling_sticky_footer' : 'sticky_footer'
    );
    await expect(top).toBeVisible();
    if (width >= 1715) await expect(rightRail).toBeVisible();
    else await expect(rightRail).toBeHidden();

    if (width >= 2215) await expect(leftRail).toBeVisible();
    else await expect(leftRail).toBeHidden();
  }

  expect(fuseRequests).toBe(0);
});

test('Fuse starts in the document head once and respects advertising opt-outs before startup', async ({
  page
}) => {
  let requests = 0;
  await page.route('https://cdn.fuseplatform.net/**/fuse.js', (route) => {
    requests++;
    return route.fulfill({
      contentType: 'application/javascript',
      body: 'window.fusetag = { que: [], registerZone() {}, destroyZone() {}, pageInit() {} };'
    });
  });

  await page.goto('/tools');
  await expect(page.locator('head #publift-fuse-js')).toHaveCount(1);
  await expect.poll(() => requests).toBe(1);
  await page.evaluate(() =>
    localStorage.setItem('cookie-consent', JSON.stringify({ advertising: false }))
  );

  await page.reload();
  await expect(page.locator('[data-app-shell]')).toBeVisible();
  await expect(page.locator('#publift-fuse-js')).toHaveCount(0);
  expect(requests).toBe(1);
});

test('blocked advertising collapses ad rails and expands content to full width on desktop while keeping placeholder mode usable', async ({
  page,
  isMobile
}) => {
  test.skip(isMobile, 'Desktop rail collapse check');
  await mockDatabase(page);
  await page.route('**/search/query?*', (route) =>
    route.fulfill({
      json: {
        items: Array.from({ length: 12 }, (_, index) => {
          const item = record(String(123456789012 + index));
          item.inheritance.inheritance_id = index + 1;
          return item;
        }),
        total: 12,
        page: 0,
        limit: 12,
        total_pages: 1
      }
    })
  );

  // Default 1080p shows the right sticky rail alongside the top leaderboard; blocking fuse.js collapses all ads back to full width.
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/database');
  await expect(page.locator('[data-ad-position="right-rail"]')).toBeVisible();
  await expect(page.locator('[data-ad-kind="leaderboard"]')).toBeVisible();
  const contentWithAds = (await page.locator('[data-page-content]').boundingBox())!.width;

  // Simulate an adblocker aborting fuse.js.
  await page.unroute('https://cdn.fuseplatform.net/**/fuse.js');
  await page.route('https://cdn.fuseplatform.net/**/fuse.js', (route) =>
    route.abort('blockedbyclient')
  );

  await page.goto('/database');
  await expect(page.locator('html')).toHaveClass(/\bads-collapsed\b/);
  await expect(page.locator('[data-ad-position="right-rail"]')).toBeHidden();
  await expect(page.locator('[data-ad-position="left-rail"]')).toBeHidden();
  await expect(page.locator('[data-ad-kind="leaderboard"]')).toBeHidden();
  await expect(page.locator('[data-ad-kind="inline"]')).toBeHidden();

  const contentCollapsed = (await page.locator('[data-page-content]').boundingBox())!.width;
  expect(contentCollapsed).toBeGreaterThan(contentWithAds + 150);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // Check 2560p ultrawide and 1536p laptop viewports stay collapsed with no overflow.
  for (const width of [2560, 1536]) {
    await page.setViewportSize({ width, height: 1080 });
    await expect(page.locator('[data-ad-position="right-rail"]')).toBeHidden();
    await expect(page.locator('[data-ad-position="left-rail"]')).toBeHidden();
    await expect(page.locator('[data-ad-kind="leaderboard"]')).toBeHidden();
    await expect(page.locator('[data-ad-kind="inline"]')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
  }

  // Enabling placeholder preview mode overrides collapse even while fuse.js is blocked.
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.evaluate(() => window.setAdPlaceholders?.(true));
  await expect(page.locator('html')).not.toHaveClass(/\bads-collapsed\b/);
  await expect(page.locator('[data-ad-position="right-rail"]')).toBeVisible();
});

test('sticky siderails stay pinned while scrolling and register ahead of above-viewport slots when scrolled down', async ({
  page,
  isMobile
}) => {
  test.skip(isMobile, 'Desktop sticky rail scroll check');
  await mockDatabase(page);
  await page.route('**/search/query?*', (route) =>
    route.fulfill({
      json: {
        items: Array.from({ length: 24 }, (_, index) => {
          const item = record(String(123456789012 + index));
          item.inheritance.inheritance_id = index + 1;
          return item;
        }),
        total: 24,
        page: 0,
        limit: 24,
        total_pages: 1
      }
    })
  );

  // Stub Fuse so we observe the exact order and timing of slot registrations while scrolled down.
  await page.route('https://cdn.fuseplatform.net/**/fuse.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
        window.scrolledAdCalls = [];
        window.fusetag = Object.assign(window.fusetag || {}, {
          pageInit() {},
          registerAll() {
            for (const element of document.querySelectorAll('[data-fuse]')) {
              if (element.dataset.testRegistered) continue;
              element.dataset.testRegistered = '1';
              window.scrolledAdCalls.push(element.id);
            }
          },
          registerZone(id) {
            const element = document.getElementById(id);
            if (!element || element.dataset.testRegistered) return;
            element.dataset.testRegistered = '1';
            window.scrolledAdCalls.push(id);
          },
          destroyZone(id) {
            const element = document.getElementById(id);
            if (element) delete element.dataset.testRegistered;
          }
        });
        for (const fn of (window.fusetag.que || []).splice(0)) fn();
      `
    })
  );

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/database');
  const rightRail = page.locator('[data-ad-position="right-rail"]');
  await expect(rightRail).toBeVisible();
  await expect(page.locator('.inheritance-list [data-virtual-index]').first()).toBeVisible();

  const atTop = (await rightRail.boundingBox())!;
  expect(atTop.y).toBeGreaterThanOrEqual(60);
  expect(atTop.y + atTop.height).toBeLessThanOrEqual(1080);

  // Scroll down past the header and top cards; sticky right rail must stay pinned in the viewport.
  await page.evaluate(() => window.scrollTo({ top: 1800, behavior: 'instant' }));
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(1000);
  const scrolled = (await rightRail.boundingBox())!;
  expect(scrolled.y).toBeCloseTo(atTop.y, 1);
  expect(scrolled.y + scrolled.height).toBeLessThanOrEqual(1080);

  // Resize from mobile (< 1715px) back to desktop while scrolled down: rail registers immediately,
  // while the top leaderboard scrolled off-screen above the viewport waits until scrolled back near.
  await page.evaluate(() => {
    (window as unknown as { scrolledAdCalls: string[] }).scrolledAdCalls = [];
  });
  await page.setViewportSize({ width: 1500, height: 1080 });
  await expect(rightRail).toBeHidden();
  await page.evaluate(() => window.scrollTo({ top: 2000, behavior: 'instant' }));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(rightRail).toBeVisible();

  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { scrolledAdCalls: string[] }).scrolledAdCalls.includes(
          'ad-database_sticky_vrec_right'
        )
      )
    )
    .toBe(true);
  const railBoxAfterResize = (await rightRail.boundingBox())!;
  expect(railBoxAfterResize.y).toBeGreaterThanOrEqual(60);
  expect(railBoxAfterResize.y + railBoxAfterResize.height).toBeLessThanOrEqual(1080);
});

test('wider siderails and leaderboard ads cause zero content reflow across load and refresh size swaps', async ({
  page,
  isMobile
}) => {
  test.skip(isMobile, 'Desktop rail and leaderboard reflow check');
  await mockDatabase(page);
  await page.route('**/search/query?*', (route) =>
    route.fulfill({
      json: {
        items: Array.from({ length: 12 }, (_, index) => {
          const item = record(String(123456789012 + index));
          item.inheritance.inheritance_id = index + 1;
          return item;
        }),
        total: 12,
        page: 0,
        limit: 12,
        total_pages: 1
      }
    })
  );

  await page.route('https://cdn.fuseplatform.net/**/fuse.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
        window.fusetag = Object.assign(window.fusetag || {}, {
          pageInit() {},
          registerAll() {},
          registerZone() {},
          destroyZone() {}
        });
        for (const fn of (window.fusetag.que || []).splice(0)) fn();
      `
    })
  );

  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 2560, height: 1440 }
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/database');
    const content = page.locator('[data-page-content]');
    const firstCard = page.locator('.inheritance-card').first();
    await expect(firstCard).toBeVisible();
    await expect(page.locator('[data-ad-position="right-rail"]')).toBeVisible();

    const measure = async () => ({
      content: (await content.boundingBox())!,
      card: (await firstCard.boundingBox())!
    });

    const baseline = await measure();

    // Simulate initial fill with max-size creatives (970x250 header + 300x600 / 160x600 rails).
    await page.evaluate((wide) => {
      const top = document.getElementById('ad-database_content_top');
      if (top) top.innerHTML = '<div style="width:970px;height:250px">Billboard</div>';
      const right = document.getElementById('ad-database_sticky_vrec_right');
      if (right)
        right.innerHTML = `<div style="width:${wide ? 300 : 160}px;height:600px">Right</div>`;
      const left = document.getElementById('ad-database_sticky_vrec_left');
      if (left && wide) left.innerHTML = '<div style="width:300px;height:600px">Left</div>';
    }, viewport.width >= 2215);

    const afterFill = await measure();
    expect(afterFill.content.x).toBeCloseTo(baseline.content.x, 1);
    expect(afterFill.content.width).toBeCloseTo(baseline.content.width, 1);
    expect(afterFill.card.y).toBeCloseTo(baseline.card.y, 1);

    // Simulate a GPT refresh clearing creatives, then swapping to smaller formats (728x90 + 160x600).
    await page.evaluate(() => {
      for (const id of [
        'ad-database_content_top',
        'ad-database_sticky_vrec_right',
        'ad-database_sticky_vrec_left'
      ]) {
        const el = document.getElementById(id);
        if (el) el.innerHTML = '';
      }
    });

    const duringReload = await measure();
    expect(duringReload.content.x).toBeCloseTo(baseline.content.x, 1);
    expect(duringReload.content.width).toBeCloseTo(baseline.content.width, 1);
    expect(duringReload.card.y).toBeCloseTo(baseline.card.y, 1);

    await page.evaluate(() => {
      const top = document.getElementById('ad-database_content_top');
      if (top) top.innerHTML = '<div style="width:728px;height:90px">Banner</div>';
      const right = document.getElementById('ad-database_sticky_vrec_right');
      if (right) right.innerHTML = '<div style="width:160px;height:600px">Right</div>';
      const left = document.getElementById('ad-database_sticky_vrec_left');
      if (left) left.innerHTML = '<div style="width:160px;height:600px">Left</div>';
    });

    const afterSwap = await measure();
    expect(afterSwap.content.x).toBeCloseTo(baseline.content.x, 1);
    expect(afterSwap.content.width).toBeCloseTo(baseline.content.width, 1);
    expect(afterSwap.card.y).toBeCloseTo(baseline.card.y, 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
  }
});
