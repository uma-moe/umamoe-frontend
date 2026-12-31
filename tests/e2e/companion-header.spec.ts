import { expect, test, type Page } from '@playwright/test';
import { mockAdvertising, mockGameArt, mockOwnerProfile, mockResources } from './fixtures/api';
import { companionSidebar } from './fixtures/companion-sidebar';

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
  for (const tab of await tabs.all()) await expect(tab).toBeInViewport({ ratio: 1 });

  expect(await bar.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
}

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
  await expect(companionSidebar(page)).toBeVisible();
});

test('signed-in Sync keeps descriptions readable and stacks narrow columns', async ({ page }) => {
  await mockOwnerProfile(page, []);
  await page.route('**/api/v4/companion/prefs/*', (route) =>
    route.fulfill({ json: { sync_profile_live: true } })
  );
  await page.route('**/api/v4/companion/automation/attestation/*', (route) =>
    route.fulfill({ json: { active: false } })
  );
  await page.goto('/companion/sync');

  const checks = page.locator('.sync-checks');
  await expect(checks.getByText('Live trainer profile sync')).toBeVisible({ timeout: 15000 });

  for (const width of [390, 660, 1300]) {
    await page.setViewportSize({ width, height: 900 });
    const columns = width > 700 ? 2 : 1;
    await expect
      .poll(() =>
        checks.evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(' ').length)
      )
      .toBe(columns);
    await expect(checks.locator('strong').first()).toHaveCSS('font-size', '14px');
    await expect(checks.locator('small').first()).toHaveCSS('font-size', '12px');
    const viewport = page.locator('.companion-viewport');
    expect(
      await viewport.evaluate((node) => node.scrollWidth - node.clientWidth)
    ).toBeLessThanOrEqual(1);
  }
});
