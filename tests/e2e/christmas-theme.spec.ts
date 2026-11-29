import { expect, test } from '@playwright/test';
import { homeStats, mockAdvertising, mockDatabase, mockResources } from './fixtures/api';

test.beforeEach(async ({ context }) => {
  await mockAdvertising(context);
  await mockResources(context);
  await context.addInitScript(() => {
    if (!/^https?:$/.test(location.protocol)) return;
    localStorage.setItem('page-introduction-audience-v1', 'existing');
    localStorage.setItem('lastSeenUpdateVersion', '21');
    localStorage.setItem(
      'uma-browser-proof-v1',
      JSON.stringify({ token: 'fixture-proof', expiresAt: Date.now() + 86_400_000 })
    );
  });
});

test('Christmas theme defaults on, toggles cleanly, and plays nicely across desktop and mobile', async ({
  page,
  isMobile
}) => {
  await page.route('**/api/stats?days=30', (route) => route.fulfill({ json: homeStats }));
  await mockDatabase(page);

  await page.goto('/');

  await expect(page.locator('html')).toHaveAttribute('data-christmas', 'on');
  await expect(page.locator('.christmas-backdrop')).toBeVisible();
  await expect(page.locator('.christmas-lights')).toBeVisible();
  await expect(page.locator('.christmas-snow')).toBeVisible();

  const toggle = page.getByRole('button', { name: 'Disable Christmas theme', exact: true });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');

  // Interactive Santa-hat hero logo cycles a playful cheer message.
  const heroLogo = page.getByRole('button', {
    name: 'uma.moe festive logo, click for snow sparkles',
    exact: true
  });
  await expect(heroLogo).toBeVisible();
  await heroLogo.click();
  await expect(page.locator('.holiday-cheer')).toBeVisible();

  // Interactive Snow-Uma buddy responds in the rail (desktop) or footer (mobile).
  const buddy = page
    .getByRole('button', { name: 'Tap Snow-Uma for a holiday cheer', exact: true })
    .locator('visible=true')
    .first();
  await buddy.scrollIntoViewIfNeeded();
  await buddy.click();

  // Interactive fairy light bulbs can be popped without shifting layout.
  await page.locator('.christmas-lights .bulb').first().click();

  // Check dark and light modes plus narrow mobile widths for zero horizontal overflow.
  const widths = isMobile ? [320, 390] : [768, 1440, 1920];
  for (const mode of ['dark', 'light'] as const) {
    if ((await page.locator('html').getAttribute('data-theme')) !== mode) {
      await page.getByRole('button', { name: 'Toggle theme', exact: true }).click();
    }

    await expect(page.locator('html')).toHaveAttribute('data-theme', mode);

    for (const width of widths) {
      await page.setViewportSize({ width, height: 844 });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
    }

    await page.screenshot({
      path: test.info().outputPath(`christmas-home-${mode}.png`)
    });
  }

  // Navigating to a data-heavy page keeps the snowy forest visible everywhere.
  await page.goto('/database');
  await expect(page.locator('.inheritance-database')).toBeVisible();
  await expect(page.locator('.christmas-backdrop')).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('christmas-database-light.png')
  });

  await page.getByRole('button', { name: 'Toggle theme', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.screenshot({
    path: test.info().outputPath('christmas-database-dark.png')
  });

  // What's new dialog shows the winter December update entry and interactive flurry button.
  await page.getByRole('button', { name: 'What’s new', exact: true }).click();
  const updateDialog = page.getByRole('dialog', { name: 'What’s new', exact: true });
  await expect(
    updateDialog.getByRole('heading', {
      name: 'December update',
      exact: true
    })
  ).toBeVisible();
  await expect(updateDialog.locator('.winter-banner')).toBeVisible();
  await updateDialog.getByRole('button', { name: 'Let it snow', exact: true }).click();
  await expect(updateDialog.getByRole('button', { name: 'More snow!', exact: true })).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('christmas-whats-new-dark.png')
  });
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Toggle theme', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: 'What’s new', exact: true }).click();
  await expect(updateDialog.locator('.winter-banner')).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('christmas-whats-new-light.png')
  });
  await page.keyboard.press('Escape');

  // Toggling Christmas off removes the attribute, decorations, and persists across reload.
  await toggle.click();
  await expect(page.locator('html')).not.toHaveAttribute('data-christmas', 'on');
  await expect(page.locator('.christmas-backdrop')).toHaveCount(0);
  await expect(page.locator('.christmas-lights')).toHaveCount(0);
  await expect(page.locator('.christmas-snow')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('christmas-theme'))).toBe('false');

  await page.reload();
  await expect(page.locator('html')).not.toHaveAttribute('data-christmas', 'on');
  await expect(
    page.getByRole('button', { name: 'Enable Christmas theme', exact: true })
  ).toHaveAttribute('aria-pressed', 'false');
});
