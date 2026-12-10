import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR =
  process.env.COMPANION_SETUP_SCREENSHOT_DIR ??
  'C:/Users/lars/.gemini/antigravity/scratch/teamwork_tmp/02858308-72d7-48a8-9f0d-301ea7de8d4f/screenshots';

mkdirSync(SCREENSHOT_DIR, { recursive: true });

function screenshotPath(name: string): string {
  return path.join(SCREENSHOT_DIR, name);
}

async function assertNoHorizontalOverflow(page: Page, contextLabel: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow in ${contextLabel}: scrollWidth=${metrics.scrollWidth} innerWidth=${metrics.innerWidth}`
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

async function assertSingleRowTopbar(page: Page): Promise<void> {
  const layout = await page.evaluate(() => {
    const topbar = document.querySelector('.setup-topbar') as HTMLElement | null;
    const context = document.querySelector('.setup-topbar__context');
    const tabs = document.querySelector('.setup-topbar__tabs');
    if (!topbar || !context || !tabs) return null;
    const contextRect = context.getBoundingClientRect();
    const tabsRect = tabs.getBoundingClientRect();
    return {
      topbarHeight: topbar.offsetHeight,
      contextTop: contextRect.top,
      contextBottom: contextRect.bottom,
      contextRight: contextRect.right,
      tabsTop: tabsRect.top,
      tabsBottom: tabsRect.bottom,
      tabsLeft: tabsRect.left
    };
  });
  expect(layout).not.toBeNull();
  expect(layout!.topbarHeight).toBeLessThan(64);
  expect(Math.min(layout!.contextBottom, layout!.tabsBottom)).toBeGreaterThan(
    Math.max(layout!.contextTop, layout!.tabsTop)
  );
  expect(layout!.tabsLeft).toBeGreaterThanOrEqual(layout!.contextRight - 2);
}

async function signInLocalDev(page: Page): Promise<void> {
  await page.goto('/login');
  const firstDevAccount = page.locator('.dev-login__row').first();
  await expect(firstDevAccount).toBeVisible({ timeout: 15_000 });
  await firstDevAccount.click();
  await expect(page).toHaveURL(/\/companion\/setup/, { timeout: 15_000 });
}

async function ensureTraineeSelected(page: Page): Promise<void> {
  const pickButton = page.getByRole('button', { name: 'Pick trainee' }).first();
  const changeButton = page.getByRole('button', { name: 'Change trainee' });
  if (await changeButton.isVisible()) return;
  await expect(pickButton).toBeVisible({ timeout: 15_000 });
  await pickButton.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  const option = dialog.locator('button.option, button[data-id], .character-grid button').first();
  await expect(option).toBeVisible({ timeout: 15_000 });
  await option.click();
  await expect(changeButton).toBeVisible({ timeout: 10_000 });
}

test.describe('Career Setup redesign and Companion R2 routes', () => {
  test('verifies local dev login, 5 Setup tabs, draft persistence, themes, Settings, and compat routes', async ({
    page
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => {
      pageErrors.push(error.message);
    });

    await page.setViewportSize({ width: 1536, height: 960 });
    await signInLocalDev(page);

    const companionTabs = page.getByRole('tablist', { name: 'Companion sections' });
    await expect(companionTabs).toBeVisible({ timeout: 15_000 });
    await expect(companionTabs.getByRole('tab', { name: 'Setup', exact: true })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(companionTabs.getByRole('tab', { name: 'Settings', exact: true })).toBeVisible();
    await expect(companionTabs.getByRole('tab', { name: 'Planner', exact: true })).toHaveCount(0);

    const setupTabs = page.getByRole('tablist', { name: 'Setup sections' });
    await expect(setupTabs).toBeVisible({ timeout: 15_000 });
    for (const tabLabel of ['Overview', 'Deck & Stats', 'Skills', 'Parents', 'Schedules']) {
      await expect(setupTabs.getByRole('tab', { name: tabLabel, exact: true })).toBeVisible();
    }
    await expect(page.locator('#setup-scenario')).toBeVisible();
    await expect(page.locator('#setup-style')).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Game server' })).toBeVisible();

    await ensureTraineeSelected(page);

    await expect(page.getByRole('heading', { name: 'Support Deck', exact: true })).toBeVisible({
      timeout: 15_000
    });
    await assertSingleRowTopbar(page);
    await assertNoHorizontalOverflow(page, 'desktop overview dark');
    await page.screenshot({ path: screenshotPath('setup-overview-dark.png'), fullPage: true });

    await setupTabs.getByRole('tab', { name: 'Deck & Stats', exact: true }).click();
    const speedInput = page.locator('#setup-stat-min_speed');
    await expect(speedInput).toBeVisible({ timeout: 10_000 });
    await speedInput.fill('1350');
    const planNameInput = page.locator('#setup-plan-name');
    await planNameInput.fill('E2E Draft Plan');
    await expect(page.getByText('Unsaved changes')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'desktop deck dark');
    await page.screenshot({ path: screenshotPath('setup-deck-dark.png'), fullPage: true });

    await setupTabs.getByRole('tab', { name: 'Skills', exact: true }).click();
    const skillInput = page.locator('#setup-skill-search');
    await expect(skillInput).toBeEnabled({ timeout: 15_000 });
    await skillInput.click();
    await skillInput.fill('Corner');
    const firstSkillOption = page.locator('#setup-skill-search-options [role="option"]').first();
    await expect(firstSkillOption).toBeVisible({ timeout: 10_000 });
    const chosenSkillName = ((await firstSkillOption.textContent()) ?? '').trim();
    await firstSkillOption.click();
    expect(chosenSkillName.length).toBeGreaterThan(0);
    await expect(page.getByText('Unsaved skill changes')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'desktop skills dark');
    await page.screenshot({ path: screenshotPath('setup-skills-dark.png'), fullPage: true });

    await setupTabs.getByRole('tab', { name: 'Parents', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Target Parent Sparks' })).toBeVisible({
      timeout: 10_000
    });
    await expect(page.getByRole('heading', { name: 'Best Veteran Pairs' })).toBeVisible();
    await page
      .locator('.setup-parents__section')
      .first()
      .getByRole('button', { name: 'Speed' })
      .click();
    await expect(page.getByText('Unsaved parent changes')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'desktop parents dark');
    await page.screenshot({ path: screenshotPath('setup-parents-dark.png'), fullPage: true });

    await setupTabs.getByRole('tab', { name: 'Schedules', exact: true }).click();
    await expect(page.locator('#setup-schedule-select')).toBeVisible({ timeout: 10_000 });
    const newScheduleButton = page.getByRole('button', { name: 'New schedule', exact: true });
    if (await newScheduleButton.isVisible()) {
      await newScheduleButton.click();
    }
    await expect(page.locator('#setup-schedule-name')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Junior Year')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Classic Year')).toBeVisible();
    await expect(page.getByText('Senior Year')).toBeVisible();
    await expect(page.getByText('Import Race History JSON', { exact: true })).toBeVisible();
    await assertNoHorizontalOverflow(page, 'desktop schedules dark');
    await page.screenshot({ path: screenshotPath('setup-schedules-dark.png'), fullPage: true });

    await setupTabs.getByRole('tab', { name: 'Overview', exact: true }).click();
    await expect(page.getByText('E2E Draft Plan')).toBeVisible();
    await expect(page.locator('.setup-overview__stat-strip').getByText('1350')).toBeVisible();
    await expect(
      page.locator('.setup-overview__skill-groups').getByText(chosenSkillName)
    ).toBeVisible();
    await expect(page.getByText(/Unsaved changes in /)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Price in simulator' })).toBeVisible();

    await page.getByRole('button', { name: 'Toggle theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await assertNoHorizontalOverflow(page, 'desktop overview light');
    await page.screenshot({ path: screenshotPath('setup-overview-light.png'), fullPage: true });
    await page.getByRole('button', { name: 'Toggle theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await companionTabs.getByRole('tab', { name: 'Settings', exact: true }).click();
    await expect(page).toHaveURL(/\/companion\/settings/);
    await expect(page.getByRole('heading', { name: 'Companion Settings' })).toBeVisible({
      timeout: 10_000
    });
    await assertNoHorizontalOverflow(page, 'desktop settings dark');
    await page.screenshot({ path: screenshotPath('settings-dark.png'), fullPage: true });

    await page.goto('/companion/planner');
    await expect(
      page.getByRole('tablist', { name: 'Companion sections' }).getByRole('tab', {
        name: 'Setup',
        exact: true
      })
    ).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tablist', { name: 'Setup sections' })).toBeVisible();

    await page.goto('/companion?setup=1');
    await expect(
      page.getByRole('tablist', { name: 'Companion sections' }).getByRole('tab', {
        name: 'Settings',
        exact: true
      })
    ).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', { name: 'Companion Settings' })).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/companion/setup');
    await expect(page.getByRole('tablist', { name: 'Setup sections' })).toBeVisible({
      timeout: 15_000
    });
    await expect(page.getByRole('heading', { name: 'Support Deck', exact: true })).toBeVisible({
      timeout: 15_000
    });
    await assertNoHorizontalOverflow(page, 'mobile overview dark');
    await page.screenshot({ path: screenshotPath('setup-overview-mobile.png'), fullPage: true });

    expect(pageErrors).toEqual([]);
  });
});
