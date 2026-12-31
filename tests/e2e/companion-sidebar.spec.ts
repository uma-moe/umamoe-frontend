import { expect, test, type Page } from '@playwright/test';
import { mockAdvertising, mockGameArt, mockResources } from './fixtures/api';
import { openCompanionMenu } from './fixtures/companion-menu';

test.beforeEach(async ({ page }) => {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
});

async function openCareerTurn(page: Page, width = 660, height = 620) {
  await page.setViewportSize({ width, height });
  await page.goto('/companion/career?sample=1');
  await expect(page.getByRole('button', { name: /^Companion menu/ })).toBeVisible({
    timeout: 15_000
  });
}

function sidebar(page: Page) {
  return page.locator('[data-shell-rail]');
}

async function toggleSidebar(page: Page) {
  const menu = await openCompanionMenu(page);
  await menu.getByRole('menuitemcheckbox', { name: 'Hide sidebar' }).click();
  await page.keyboard.press('Escape');
}

for (const width of [380, 660, 1300]) {
  test(`hiding the sidebar gives its space to Career Helper at ${width}px`, async ({ page }) => {
    await openCareerTurn(page, width);
    await expect(sidebar(page)).toBeVisible();

    await toggleSidebar(page);

    await expect(sidebar(page)).toBeHidden();
    const windowWidth = await page
      .locator('.companion-window')
      .evaluate((node) => node.offsetWidth);
    expect(windowWidth).toBe(width);
    await expect
      .poll(async () => {
        const stage = await page.locator('[data-companion-stage]').boundingBox();
        return width - (stage?.x ?? 0) - (stage?.width ?? 0);
      })
      .toBeLessThanOrEqual(16);
  });
}

test('the choice is saved and can be undone', async ({ page }) => {
  await openCareerTurn(page);
  await toggleSidebar(page);
  await page.reload();
  await expect(page.getByRole('button', { name: /^Companion menu/ })).toBeVisible({
    timeout: 15_000
  });
  await expect(sidebar(page)).toBeHidden();

  await toggleSidebar(page);
  await expect(sidebar(page)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: /^Companion menu/ })).toBeVisible({
    timeout: 15_000
  });
  await expect(sidebar(page)).toBeVisible();
});

test('the menu replaces the sidebar links, and other tabs keep the sidebar', async ({ page }) => {
  await openCareerTurn(page);
  await toggleSidebar(page);

  let menu = await openCompanionMenu(page);
  await expect(menu.getByRole('menuitem', { name: 'uma.moe home' })).toHaveAttribute('href', '/');
  await menu.getByRole('menuitem', { name: 'Send feedback' }).click();
  const dialog = page.getByRole('dialog', { name: 'Send feedback' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  menu = await openCompanionMenu(page);
  await menu.getByRole('menuitemradio', { name: 'Setup' }).click();
  await expect(sidebar(page)).toBeVisible();
});

test('the menu stays reachable while the turn header is scrolled away', async ({ page }) => {
  await openCareerTurn(page);
  await toggleSidebar(page);
  const viewport = page.locator('.companion-viewport');
  const floating = page.locator('.floating-menu').getByRole('button');
  await expect(floating).toHaveCount(0);

  await viewport.evaluate((node) => node.scrollTo(0, node.scrollHeight));
  await expect(floating).toBeInViewport({ ratio: 1 });
  await viewport.evaluate((node) => node.scrollTo(0, node.scrollHeight));
  const button = await floating.boundingBox();
  const stage = await page.locator('[data-companion-stage]').boundingBox();
  expect(button?.y).toBeGreaterThanOrEqual((stage?.y ?? 0) + (stage?.height ?? 0) - 1);

  await floating.click();
  const menu = page.getByRole('menu', { name: 'Companion', exact: true });
  await expect(menu).toBeInViewport({ ratio: 1 });
  await menu.getByRole('menuitemcheckbox', { name: 'Hide sidebar' }).click();
  await expect(sidebar(page)).toBeVisible();
  await page.keyboard.press('Escape');

  await viewport.evaluate((node) => node.scrollTo(0, 0));
  await expect(floating).toHaveCount(0);
});
