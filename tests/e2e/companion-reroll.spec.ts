import { expect, test } from '@playwright/test';
import { mockAdvertising, mockGameArt, mockResources } from './fixtures/api';

test.beforeEach(async ({ page }) => {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.goto('/companion?sample=sparks');
});

test('keeps the General spark view within a phone width', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 820 });
  await page.getByRole('radio', { name: 'Roll 0', exact: true }).click();
  await page.getByLabel('Switch spark skill list', { exact: true }).first().click();
  await page.getByRole('button', { name: /General \/ CM/ }).click();

  const card = page.getByRole('region', { name: 'Post-career spark reroll analysis' });
  await expect(card.getByRole('radio', { name: 'Rolled', exact: true })).toBeVisible();
  const overflows = await card.evaluate((element) => element.scrollWidth > element.clientWidth + 1);
  expect(overflows).toBe(false);
  await card.getByRole('radio', { name: 'Missed', exact: true }).click();
  await expect(card.getByRole('row', { name: /Nimble Navigator/ })).toBeVisible();
});

test('compares kept and new skill stars and separates the next roll from lineage', async ({
  page
}) => {
  const verdict = page.locator('.verdict-strip');
  await expect(verdict).toContainText('2/4 Core');
  await expect(verdict).toContainText('3/7 Good');
  await expect(verdict).toContainText('for a better Core + Good roll');
  const initialChance = await verdict.locator('.verdict-pct').innerText();
  expect(initialChance).not.toBe('0%');

  const table = page.getByRole('table', { name: 'Spark stars and roll chances' });
  const row = table.getByRole('row', { name: /Nimble Navigator/ });
  await expect(row).toBeVisible();
  await expect(row.locator('td')).toHaveText(['2★', '2★', '29%', '4/6', '2★', '1★']);

  await page.getByRole('button', { name: 'Show 5 unavailable' }).click();
  await expect(table.getByText('Not learned')).toHaveCount(5);
  await page.getByRole('button', { name: 'Hide 5 unavailable' }).click();
  await expect(table.getByText('Not learned')).toHaveCount(0);

  await row.getByRole('button', { name: 'Move Nimble Navigator to Good' }).click();
  await expect(row.getByRole('button', { name: 'Move Nimble Navigator to Core' })).toBeVisible();
  await expect(verdict).toContainText('1/3 Core');
  await expect(verdict).toContainText('4/8 Good');
  await expect(verdict.locator('.verdict-pct')).toHaveText(initialChance);
  await expect(page.getByRole('radio', { name: 'Core + Good' })).toBeChecked();

  await page.getByRole('radio', { name: 'Roll 0', exact: true }).click();
  await expect(table.getByRole('columnheader', { name: 'New', exact: true })).toHaveCount(0);
  await expect(table.getByRole('columnheader', { name: 'Now', exact: true })).toBeVisible();
  await expect(row.locator('td')).toHaveText(['-', '29%', '4/6', '2★', '1★']);
});

test('needs only the Core sparks for a better roll once the missing spark is Core', async ({
  page
}) => {
  const chance = page.locator('.verdict-strip .verdict-pct');
  await expect(chance).toHaveText('0.03%');

  await page.getByRole('button', { name: "Move Playtime's Over! to Core" }).click();

  await expect(chance).toHaveText('1.7%');
});

test('keeps the reroll comparison at readable scale when the list and history expand', async ({
  page
}) => {
  const table = page.getByRole('table', { name: 'Spark stars and roll chances' });
  await page.getByRole('radio', { name: 'All (3)', exact: true }).click();
  await page.getByRole('radio', { name: 'Other', exact: true }).click();
  await expect(table.getByText('Corner Adept ○')).toBeVisible();

  for (const width of [320, 390, 540, 640, 860]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.locator('[data-companion-stage]')).toHaveAttribute('data-scale', '1');
    const fits = await table.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return (
        bounds.left >= 0 &&
        bounds.right <= window.innerWidth &&
        element.scrollWidth <= element.clientWidth + 1
      );
    });
    expect(fits, `Spark table at ${width}px`).toBe(true);
    await expect(table.getByRole('columnheader', { name: /Next/ })).toBeVisible();
  }
});
