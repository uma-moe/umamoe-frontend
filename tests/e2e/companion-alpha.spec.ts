import { expect, test } from '@playwright/test';
import { mockAdvertising, mockGameArt, mockResources } from './fixtures/api';
import { openSidebarInCareer } from './fixtures/companion-sidebar';

test.beforeEach(async ({ page }) => {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
});

test('testers can preview a turn from the alpha guide without pairing', async ({ page }) => {
  const pairRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith('http://127.0.0.1:42420/')) pairRequests.push(request.url());
  });

  await page.goto('/companion/alpha');
  await expect(page.getByRole('heading', { name: 'Companion', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send feedback' })).toBeInViewport();
  await expect(page.getByText('Windows 10 or 11', { exact: false })).toBeVisible();
  expect(pairRequests).toEqual([]);

  await page.getByRole('link', { name: 'Try demo' }).click();
  await expect(page.getByText('Demo Mode', { exact: true })).toBeVisible({ timeout: 15000 });
  const sidebar = await openSidebarInCareer(page);
  await expect(sidebar.getByRole('button', { name: 'Send feedback' })).toBeInViewport();
});

test('the public guide directs invited testers to their private Windows package', async ({
  page
}) => {
  await page.goto('/companion/alpha');
  await expect(page.getByRole('heading', { name: 'Play with live data' })).toBeVisible();
  await expect(page.getByText(/ZIP from your invitation/)).toBeVisible();
  await expect(page.locator('a[href*=".zip"], a[href*=".exe"]')).toHaveCount(0);
});

test('testers can return to the install guide from disconnected settings', async ({ page }) => {
  await page.goto('/companion/settings');
  await page.getByRole('link', { name: 'Alpha guide' }).click();
  await expect(page).toHaveURL(/\/companion\/alpha$/);

  const guide = page.getByRole('main');
  await expect(guide.getByRole('link', { name: 'Setup', exact: true })).toHaveAttribute(
    'href',
    '/companion/setup'
  );
  await expect(guide.getByRole('link', { name: 'Companion Settings' })).toHaveAttribute(
    'href',
    '/companion/settings'
  );
  await expect(guide).toContainText('Uninstall');
  await expect(guide.getByRole('link', { name: 'get help on Discord' })).toHaveAttribute(
    'href',
    'https://discord.uma.moe/'
  );
});

test('the guide compares sample offers and links directly to the demo stages', async ({ page }) => {
  await page.goto('/companion/alpha');
  const preview = page.getByRole('region', { name: 'Sample training' });
  await expect(preview.getByText('+44', { exact: true })).toBeVisible();
  await preview.getByRole('radio', { name: 'Wit' }).click();
  await expect(preview.getByText('+29', { exact: true })).toBeVisible();
  await expect(preview.getByText('+44', { exact: true })).toHaveCount(0);
  await expect(preview.getByRole('link', { name: 'Skill buying' })).toHaveAttribute(
    'href',
    '/companion/career?sample=finish'
  );
  await expect(preview.getByRole('link', { name: 'Spark reroll' })).toHaveAttribute(
    'href',
    '/companion/career?sample=sparks'
  );

  for (const width of [1167, 660, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect
      .poll(() => page.locator('.alpha-guide').evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThanOrEqual(1);
  }
});
