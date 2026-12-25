import { expect, test, type Page } from '@playwright/test';
import { mockAdvertising, mockGameArt, mockResources } from './fixtures/api';

test.beforeEach(async ({ page }) => {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
});

async function openCompanionTools(page: Page, side: 'left' | 'right', height = 900) {
  await page.addInitScript((rail) => sessionStorage.setItem('uma:companion-rail', rail), side);
  await page.setViewportSize({ width: 660, height });
  await page.goto('/tools');
  await expect(page.locator('[data-companion-shell-header]')).toBeVisible();
  return page.getByRole('navigation', { name: 'Main navigation', exact: true });
}

for (const side of ['left', 'right'] as const) {
  test(`submenu links work with the Companion rail on the ${side}`, async ({ page }) => {
    const nav = await openCompanionTools(page, side);

    for (const section of ['Simulator', 'Tools', 'Timeline']) {
      await nav.getByRole('button', { name: `Open ${section} subsections` }).click();
      const submenu = nav.locator('.navigation-subsections');
      await expect(submenu).toHaveCount(1);
      await expect(submenu).toBeInViewport({ ratio: 1 });
      // A trial click fails when anything clips or covers the link.
      await submenu.getByRole('link').last().click({ trial: true });
    }

    await nav.getByRole('link', { name: 'Carat Planner', exact: true }).click();
    await expect(page).toHaveURL(/carat-planner/);
    await expect(nav.locator('.navigation-subsections')).toHaveCount(0);
  });

  test(`icon names show on hover with the Companion rail on the ${side}`, async ({
    page,
    isMobile
  }) => {
    test.skip(isMobile, 'Touch devices have no hover.');
    const nav = await openCompanionTools(page, side);

    await nav.getByRole('link', { name: 'Database', exact: true }).hover();

    const tip = nav.locator('.navigation-tip');
    await expect(tip).toHaveText(/Database/);
    await expect(tip).toBeInViewport({ ratio: 1 });
    const tipBox = (await tip.boundingBox())!;
    const railBox = (await page.locator('[data-shell-rail]').boundingBox())!;
    if (side === 'right') expect(tipBox.x + tipBox.width).toBeLessThanOrEqual(railBox.x);
    else expect(tipBox.x).toBeGreaterThanOrEqual(railBox.x + railBox.width);
  });
}

test('the Companion rail scrolls in short windows and keeps an open submenu on screen', async ({
  page
}) => {
  const nav = await openCompanionTools(page, 'right', 320);
  const scroller = page.locator('.rail-scroll');
  await nav.getByRole('button', { name: 'Open Timeline subsections' }).click();
  const submenu = nav.locator('.navigation-subsections');

  for (const edge of ['top', 'bottom'] as const) {
    const scrollTop = await scroller.evaluate((node, target) => {
      node.scrollTop = target === 'top' ? 0 : node.scrollHeight;
      return node.scrollTop;
    }, edge);

    if (edge === 'bottom') expect(scrollTop).toBeGreaterThan(0);
    await expect(submenu).toBeInViewport({ ratio: 1 });
  }
});
