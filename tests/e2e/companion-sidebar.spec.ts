import { expect, test, type Page } from '@playwright/test';
import { mockAdvertising, mockGameArt, mockOwnerProfile, mockResources } from './fixtures/api';
import { companionSidebar, openSidebarInCareer, sidebarHandle } from './fixtures/companion-sidebar';

test.beforeEach(async ({ page }) => {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
});

async function openCareerTurn(page: Page, { width = 660, height = 900 } = {}) {
  await page.setViewportSize({ width, height });
  await page.goto('/companion/career?sample=1');
  await expect(sidebarHandle(page)).toBeVisible({ timeout: 15_000 });
}

async function freeWidth(page: Page) {
  return page
    .locator('.companion-window')
    .evaluate((node) => node.querySelector('.companion-viewport')!.clientWidth);
}

for (const { width, height } of [
  { width: 460, height: 800 },
  { width: 660, height: 620 },
  { width: 1300, height: 1000 }
]) {
  test(`a career uses the whole window at ${width}x${height}`, async ({ page }) => {
    await openCareerTurn(page, { width, height });

    await expect(companionSidebar(page)).toBeHidden();
    await expect(page.locator('[data-shell-rail]')).toBeHidden();
    await expect(page.locator('.companion-chrome-bar')).toHaveCount(0);
    expect(await freeWidth(page)).toBeGreaterThanOrEqual(width - 16);

    const log = page.getByRole('button', { name: 'Turn log' });
    await log.scrollIntoViewIfNeeded();
    await log.click({ trial: true });

    const scrollsSideways = await page.evaluate(() => {
      const body = document.querySelector('.companion-body')!;
      body.scrollLeft = 50;
      window.scrollTo(50, 0);
      return body.scrollLeft > 0 || window.scrollX > 0;
    });
    expect(scrollsSideways).toBe(false);

    const widthBefore = await freeWidth(page);
    const sidebar = await openSidebarInCareer(page);
    await expect(sidebar).toBeVisible();
    expect(await freeWidth(page)).toBe(widthBefore);
    await expect(sidebar.getByRole('tab', { name: 'Career' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });
}

test('the sidebar stays for a moment when a career starts, then leaves a handle', async ({
  page
}) => {
  await page.goto('/companion/setup');
  const sidebar = companionSidebar(page);
  await expect(sidebar).toBeVisible({ timeout: 15_000 });
  await expect(sidebarHandle(page)).toHaveCount(0);

  await page.goto('/companion/career?sample=1');
  await expect(sidebar).toBeVisible({ timeout: 15_000 });
  await expect(sidebar).toBeHidden();
  await expect(sidebarHandle(page)).toBeVisible();
});

test('the edge of the window opens the sidebar, unless the mouse only passes by', async ({
  page,
  isMobile
}) => {
  test.skip(isMobile, 'Touch devices use the handle.');
  await openCareerTurn(page);
  const sidebar = companionSidebar(page);

  await page.mouse.move(658, 200);
  await page.mouse.move(300, 200);
  await page.waitForTimeout(400);
  await expect(sidebar).toBeHidden();

  await page.mouse.move(658, 200);
  await expect(sidebar).toBeVisible();
  await page.mouse.move(620, 220);
  await page.waitForTimeout(500);
  await expect(sidebar).toBeVisible();

  await page.mouse.move(300, 200);
  await expect(sidebar).toBeHidden();
});

test('the keyboard opens the sidebar, moves between tabs and closes it', async ({ page }) => {
  await openCareerTurn(page);
  const sidebar = companionSidebar(page);
  await sidebarHandle(page).press('Enter');
  await expect(sidebar.getByRole('tab', { name: 'Career' })).toBeFocused();

  await page.keyboard.press('ArrowDown');
  await expect(sidebar.getByRole('tab', { name: 'Setup' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(sidebar).toBeHidden();
  await expect(sidebarHandle(page)).toBeFocused();
});

test('other tabs keep the sidebar open with every section and control', async ({ page }) => {
  await openCareerTurn(page);
  const sidebar = await openSidebarInCareer(page);
  await sidebar.getByRole('tab', { name: 'Runs' }).click();
  await expect(page).toHaveURL(/\/companion\/runs/);
  await expect(sidebar).toBeVisible();
  await expect(sidebarHandle(page)).toHaveCount(0);

  await expect(sidebar.getByRole('tab')).toHaveText([
    'Career',
    'Setup',
    'Settings',
    'Runs',
    'Sync'
  ]);
  await expect(sidebar.getByRole('link', { name: 'uma.moe site' })).toHaveAttribute('href', '/');
  await sidebar.getByRole('button', { name: 'Send feedback' }).click();
  await expect(page.getByRole('dialog', { name: 'Send feedback' })).toBeVisible();
});

test('every section stays reachable at the smallest window size', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto('/companion/settings');
  const sidebar = companionSidebar(page);
  const viewport = page.locator('.companion-viewport');
  await expect(sidebar).toBeVisible({ timeout: 15_000 });

  for (const name of ['Runs', 'Sync', 'Setup', 'Settings']) {
    const tab = sidebar.getByRole('tab', { name });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await expect(tab).toBeInViewport({ ratio: 1 });
    await expect.poll(() => viewport.evaluate((node) => node.scrollTop)).toBe(0);
  }

  const site = sidebar.getByRole('link', { name: 'uma.moe site' });
  await site.scrollIntoViewIfNeeded();
  await expect(site).toBeInViewport({ ratio: 1 });
});

test('a signed-in player sees the Races tab and the trainer account', async ({ page }) => {
  await mockOwnerProfile(page, []);
  await page.goto('/companion/sync');
  const sidebar = companionSidebar(page);

  await expect(sidebar.getByRole('tab', { name: 'Races' })).toBeVisible({ timeout: 15_000 });
  await sidebar.getByRole('button', { name: /^Trainer account/ }).click();
  const accounts = page.getByRole('menu', { name: 'Trainer account' });
  await expect(accounts).toBeInViewport({ ratio: 1 });
  await expect(accounts.getByRole('menuitemradio').first()).toBeChecked();
});
