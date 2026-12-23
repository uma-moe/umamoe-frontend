import { expect, test, type Page } from '@playwright/test';
import { mockAdvertising, mockGameArt, mockResources } from './fixtures/api';

test.beforeEach(async ({ page }) => {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
});

async function checkHeader(page: Page) {
  const bar = page.locator('.companion-chrome-bar');
  await expect(bar).toHaveCount(1);
  await expect(bar).toBeInViewport({ ratio: 1 });
  await expect(bar.getByRole('button', { name: 'Toggle theme' })).toBeInViewport();

  const tabs = bar.getByLabel('Companion sections').locator('.tab');
  await expect(tabs).toHaveCount(5);
  await expect(tabs.filter({ hasText: 'Races' })).toHaveCount(0);
  for (const tab of await tabs.all()) await expect(tab).toBeInViewport({ ratio: 1 });

  expect(await bar.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
}

test('Companion navigation stays full size above the scrolling layout editor', async ({ page }) => {
  const width = page.viewportSize()?.width ?? 1280;
  await page.setViewportSize({ width, height: 360 });
  await page.goto('/companion/career?sample=1');

  const edit = page.getByRole('button', { name: 'Edit layout', exact: true });
  await expect(edit).toBeVisible({ timeout: 15_000 });
  await checkHeader(page);
  const bar = page.locator('.companion-chrome-bar');
  const before = await bar.boundingBox();
  await edit.click();

  const viewport = page.locator('.companion-viewport');
  await viewport.evaluate((node) => node.scrollTo(0, node.scrollHeight));
  await expect.poll(() => viewport.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  await checkHeader(page);
  expect(await bar.boundingBox()).toEqual(before);
  await expect(bar.getByRole('button', { name: 'Appearance' })).toBeInViewport();

  const toolbar = page.locator('.layout-toolbar');
  const gap = await toolbar.evaluate((node) => {
    const header = document.querySelector('.companion-chrome-bar');
    if (!header) throw new Error('Missing Companion navigation');

    return node.getBoundingClientRect().top - header.getBoundingClientRect().bottom;
  });
  expect(gap).toBeGreaterThanOrEqual(-1);
  await toolbar.getByRole('button', { name: 'Cancel' }).click();
});

test('all sections remain reachable while reading long pages at the narrowest width', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto('/companion/settings');
  const tabs = page.getByRole('tablist', { name: 'Companion sections' });
  const viewport = page.locator('.companion-viewport');
  await expect(tabs).toBeVisible({ timeout: 15_000 });
  await viewport.evaluate((node) => node.scrollTo(0, node.scrollHeight));
  await expect.poll(() => viewport.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  await checkHeader(page);

  for (const label of ['Runs', 'Sync', 'Setup', 'Career', 'Settings']) {
    const tab = tabs.getByRole('tab', { name: label });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await checkHeader(page);
    await expect.poll(() => viewport.evaluate((node) => node.scrollTop)).toBe(0);
  }
});

test('only a Companion session adds pinned navigation to ordinary routes', async ({ page }) => {
  await page.goto('/tools');
  await expect(page.locator('[data-shell-utility]')).toBeVisible();
  await expect(page.locator('.companion-chrome-bar')).toHaveCount(0);

  await page.goto('/tools?companion=1');
  const host = page.locator('[data-companion-shell-header]');
  await expect(host).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await checkHeader(page);
  const content = page.locator('.route-view');
  await expect
    .poll(async () => {
      const height = await host.evaluate((node) => node.offsetHeight);
      const inset = await content.evaluate((node) =>
        getComputedStyle(node).getPropertyValue('--utility-height')
      );
      return height === Number.parseFloat(inset);
    })
    .toBe(true);

  await host.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page).toHaveURL(/\/companion\/settings$/);
  await expect(host).toHaveCount(0);
  await checkHeader(page);
});
