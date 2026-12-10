import { expect, test, type Page } from '@playwright/test';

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

async function signInLocalDev(page: Page): Promise<void> {
  await page.goto('/login');
  const firstDevAccount = page.locator('.dev-login__row').first();
  await expect(firstDevAccount).toBeVisible({ timeout: 15_000 });
  await firstDevAccount.click();
  await expect(page).toHaveURL(/\/companion\/setup/, { timeout: 15_000 });
}

test.describe('Companion modular Setup binder and routes', () => {
  test('creates standalone setups, composes partial Uma setup, arms Career Helper, and checks viewports and routes', async ({
    page
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => {
      pageErrors.push(error.message);
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await signInLocalDev(page);
    await page.evaluate(() => {
      window.localStorage.removeItem('uma:companion-setup-library-v2');
      window.localStorage.removeItem('uma:companion-active-setup-v1');
    });
    await page.reload();

    const companionTabs = page.getByRole('tablist', { name: 'Companion sections' });
    await expect(companionTabs).toBeVisible({ timeout: 15_000 });
    await expect(companionTabs.getByRole('tab', { name: 'Setup', exact: true })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(companionTabs.getByRole('tab', { name: 'Settings', exact: true })).toBeVisible();
    await expect(companionTabs.getByRole('tab', { name: 'Planner', exact: true })).toHaveCount(0);

    const setupTabs = page.getByRole('tablist', { name: 'Setup libraries' });
    await expect(setupTabs).toBeVisible({ timeout: 15_000 });
    for (const tabLabel of ['Umas', 'Decks', 'Skills', 'Parents', 'Schedules']) {
      await expect(setupTabs.getByRole('tab', { name: new RegExp(`^${tabLabel}`) })).toBeVisible();
    }
    await expect(page.getByRole('radiogroup', { name: 'Game server' })).toBeVisible();

    await setupTabs.getByRole('tab', { name: /^Decks/ }).click();
    await page.locator('.setup-binder__catalog-desktop').getByRole('button', { name: 'New' }).click();
    const deckName = page.getByLabel('Deck name');
    await expect(deckName).toBeVisible({ timeout: 10_000 });
    await deckName.fill('Mile 3S 2W');
    const firstSetBtn = page.getByRole('button', { name: /Set #1/ }).first();
    await expect(firstSetBtn).toBeVisible({ timeout: 15_000 });
    await firstSetBtn.click();
    await assertNoHorizontalOverflow(page, 'desktop decks dark');

    await setupTabs.getByRole('tab', { name: /^Skills/ }).click();
    await page.locator('.setup-binder__catalog-desktop').getByRole('button', { name: 'New' }).click();
    const skillsName = page.getByLabel('Skill list name');
    await expect(skillsName).toBeVisible({ timeout: 10_000 });
    await skillsName.fill('Mile Pace CM');
    await page
      .getByRole('group', { name: 'Filter skills by distance' })
      .getByRole('button', { name: 'Mile' })
      .click();
    await page
      .getByRole('group', { name: 'Filter skills by running style' })
      .getByRole('button', { name: 'Pace' })
      .click();
    const firstCoreBtn = page.getByRole('button', { name: 'Core', exact: true }).first();
    await expect(firstCoreBtn).toBeVisible({ timeout: 15_000 });
    await firstCoreBtn.click();
    await assertNoHorizontalOverflow(page, 'desktop skills dark');

    await setupTabs.getByRole('tab', { name: /^Parents/ }).click();
    await page.locator('.setup-binder__catalog-desktop').getByRole('button', { name: 'New' }).click();
    const parentsName = page.getByLabel('Parents setup name');
    await expect(parentsName).toBeVisible({ timeout: 10_000 });
    await parentsName.fill('Turf Mile Parents');
    await page.getByRole('button', { name: 'Speed', exact: true }).click();
    await assertNoHorizontalOverflow(page, 'desktop parents dark');

    await setupTabs.getByRole('tab', { name: /^Schedules/ }).click();
    await page.locator('.setup-binder__catalog-desktop').getByRole('button', { name: 'New' }).click();
    const scheduleName = page.getByLabel('Schedule name');
    await expect(scheduleName).toBeVisible({ timeout: 10_000 });
    await scheduleName.fill('Spring G1s');
    await expect(page.getByText('Junior Year')).toBeVisible({ timeout: 15_000 });
    await assertNoHorizontalOverflow(page, 'desktop schedules dark');

    await setupTabs.getByRole('tab', { name: /^Umas/ }).click();
    await page.locator('.setup-binder__catalog-desktop').getByRole('button', { name: 'New' }).click();
    const umaName = page.getByLabel('Setup name');
    await expect(umaName).toBeVisible({ timeout: 10_000 });
    await umaName.fill('Oguri Partial Mile');

    await page.getByLabel('Link deck').click();
    await page.getByRole('option', { name: /Mile 3S 2W/ }).click();
    await expect(page.getByText('Linked').first()).toBeVisible();

    await page.getByLabel('Link skill list').click();
    await page.getByRole('option', { name: /Mile Pace CM/ }).click();

    await page.getByRole('button', { name: 'Use in Career' }).click();
    await expect(
      page.getByRole('button', { name: 'Active in Career', exact: true })
    ).toBeVisible();
    await assertNoHorizontalOverflow(page, 'desktop umas dark');

    await page.getByRole('button', { name: 'Toggle theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await assertNoHorizontalOverflow(page, 'desktop umas light');
    await page.getByRole('button', { name: 'Toggle theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.setViewportSize({ width: 640, height: 900 });
    await expect(page.getByLabel('Setup name')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'dock 640px umas dark');

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByLabel('Setup name')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'mobile 390px umas dark');

    await page.setViewportSize({ width: 1440, height: 900 });
    await companionTabs.getByRole('tab', { name: 'Settings', exact: true }).click();
    await expect(page).toHaveURL(/\/companion\/settings/);
    await expect(page.getByRole('heading', { name: 'Companion Settings' })).toBeVisible({
      timeout: 10_000
    });

    await page.goto('/companion/planner');
    await expect(
      page.getByRole('tablist', { name: 'Companion sections' }).getByRole('tab', {
        name: 'Setup',
        exact: true
      })
    ).toHaveAttribute('aria-selected', 'true');

    await page.goto('/companion?setup=1');
    await expect(
      page.getByRole('tablist', { name: 'Companion sections' }).getByRole('tab', {
        name: 'Settings',
        exact: true
      })
    ).toHaveAttribute('aria-selected', 'true');

    expect(pageErrors).toEqual([]);
  });
});
