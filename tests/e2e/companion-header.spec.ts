import { expect, test, type Page } from '@playwright/test';
import { mockAdvertising, mockGameArt, mockOwnerProfile, mockResources } from './fixtures/api';
import { openCompanionMenu, openFromCompanionMenu } from './fixtures/companion-menu';

test.beforeEach(async ({ page }) => {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
});

async function checkHeader(page: Page, { races = false } = {}) {
  const bar = page.locator('.companion-chrome-bar');
  await expect(bar).toHaveCount(1);
  await expect(bar).toBeInViewport({ ratio: 1 });
  await expect(bar.getByRole('button', { name: 'Toggle theme' })).toBeInViewport();

  const tabs = bar.getByLabel('Companion sections').locator('.tab');
  await expect(tabs).toHaveCount(races ? 6 : 5);
  await expect(tabs.filter({ hasText: 'Races' })).toHaveCount(races ? 1 : 0);
  for (const tab of await tabs.all()) await expect(tab).toBeInViewport({ ratio: 1 });

  expect(await bar.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
}

for (const { width, height } of [
  { width: 460, height: 800 },
  { width: 660, height: 620 },
  { width: 1300, height: 1000 }
]) {
  test(`a career turn uses the whole window and keeps the sections in a menu at ${width}x${height}`, async ({
    page
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/companion/career?sample=1');
    const menuButton = page.getByRole('button', { name: /^Companion menu/ });
    await expect(menuButton).toBeInViewport({ ratio: 1, timeout: 15_000 });
    await expect(page.locator('.companion-chrome-bar')).toHaveCount(0);

    const log = page.getByRole('button', { name: 'Turn log' });
    await log.scrollIntoViewIfNeeded();
    await expect(log).toBeInViewport({ ratio: 1 });
    await log.click({ trial: true });

    const menu = await openCompanionMenu(page);
    await expect(menu).toBeInViewport({ ratio: 1 });
    await expect(menu.getByRole('menuitemradio', { name: 'Career Helper' })).toBeChecked();
    for (const name of ['Sign In', 'Appearance']) {
      await expect(menu.getByRole('menuitem', { name })).toBeVisible();
    }

    await menu.getByRole('menuitemradio', { name: 'Runs' }).click();
    await expect(page).toHaveURL(/\/companion\/runs/);
    await checkHeader(page);

    const sections = page.getByRole('tablist', { name: 'Companion sections' });
    await sections.getByRole('tab', { name: 'Career' }).click();
    await expect(menuButton).toBeVisible();
    await expect(page.locator('.companion-chrome-bar')).toHaveCount(0);
  });
}

test('the Companion menu stays available when the turn header is only a summary', async ({
  page
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'uma:companion-training-display-v1',
      JSON.stringify({ cards: { header: { detail: 'summary' } } })
    )
  );
  await page.goto('/companion/career?sample=1');

  await openFromCompanionMenu(page, 'Setup');

  await expect(page).toHaveURL(/\/companion\/setup/);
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
    await checkHeader(page, { races: true });
  }
});
