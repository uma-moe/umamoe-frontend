import { expect, test, type Locator } from '@playwright/test';
import { mockAdvertising, mockGameArt, mockResources } from './fixtures/api';

async function textWidth(label: Locator) {
  return label.evaluate(async (element) => {
    await document.fonts.ready;
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getBoundingClientRect().width;
  });
}

test.beforeEach(async ({ page }) => {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
});

test('Appearance resizes HUD text, remembers weight and leaves the header accessible', async ({
  page
}) => {
  await page.goto('/companion/career?sample=1');
  const bar = page.locator('.companion-chrome-bar');
  const appearance = bar.getByRole('button', { name: 'Appearance' });
  const label = page.getByRole('rowheader', { name: 'Energy', exact: true });
  await expect(label).toBeVisible({ timeout: 15000 });
  const initialWidth = await textWidth(label);
  const initialBar = await bar.boundingBox();
  const dialog = page.getByRole('dialog', { name: 'Appearance' });
  const size = dialog.getByRole('spinbutton', { name: 'Text size' });
  const bold = dialog.getByRole('radio', { name: 'Bold' });
  const done = dialog.getByRole('button', { name: 'Done' });

  await appearance.click();
  await expect(dialog.getByRole('slider', { name: 'Window opacity' })).toBeDisabled();
  await size.fill('99');
  await size.blur();
  await expect(size).toHaveValue('20');
  await bold.click();
  await done.click();

  await expect.poll(() => textWidth(label)).toBeGreaterThan(initialWidth * 1.1);
  await expect(page.locator('[data-companion-stage]')).toHaveCSS('font-weight', '700');
  expect(await bar.boundingBox()).toEqual(initialBar);
  await page.reload();
  await expect(label).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => textWidth(label)).toBeGreaterThan(initialWidth * 1.1);

  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('main').getByRole('button', { name: 'Appearance', exact: true }).click();
  await expect(bold).toBeChecked();
  await expect(size).toHaveValue('20');
  await dialog.getByRole('button', { name: 'Reset defaults' }).click();
  await expect(size).toHaveValue('14');
  await expect(dialog.getByRole('radio', { name: 'Default' })).toBeChecked();
  await done.click();

  await page.getByRole('tab', { name: 'Career' }).click();
  await expect.poll(() => textWidth(label)).toBe(initialWidth);
  await expect(page.locator('[data-companion-stage]')).not.toHaveCSS('font-weight', '700');
});
