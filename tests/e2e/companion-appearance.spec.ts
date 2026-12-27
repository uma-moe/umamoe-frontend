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

for (const viewport of [
  { width: 1037, height: 1008 },
  { width: 1920, height: 1080 },
  { width: 640, height: 1008 }
]) {
  test(`steady career scale keeps readings stable when an event opens at ${viewport.width}px`, async ({
    page
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/companion/career?sample=1');
    const stage = page.locator('[data-companion-stage]');
    const energy = page.getByRole('rowheader', { name: 'Energy', exact: true });
    await expect(energy).toBeVisible({ timeout: 15000 });
    const initialWidth = await textWidth(energy);
    const scale = Number(await stage.getAttribute('data-scale'));

    expect(scale).toBeGreaterThanOrEqual(1);
    await page.getByRole('button', { name: 'Preview Event' }).click();
    await expect(page.locator('[data-training-block="spotlight"]')).toBeVisible();
    expect(await textWidth(energy)).toBeCloseTo(initialWidth, 0);
    expect(Number(await stage.getAttribute('data-scale'))).toBe(scale);

    await page.getByRole('button', { name: 'Preview Pre-Race' }).click();
    await expect(page.locator('[data-training-block="spotlight"] .prerace-card')).toBeVisible();
    expect(await textWidth(energy)).toBeCloseTo(initialWidth, 0);
    expect(Number(await stage.getAttribute('data-scale'))).toBe(scale);

    await page.setViewportSize({ width: viewport.width, height: 840 });
    const viewportEl = page.locator('.companion-viewport');
    await expect
      .poll(() => viewportEl.evaluate((box) => box.scrollHeight - box.clientHeight))
      .toBeGreaterThan(0);
    expect(Number(await stage.getAttribute('data-scale'))).toBeGreaterThanOrEqual(1);
  });
}

test('a card can change size and detail without changing other cards or forcing a grid', async ({
  page
}) => {
  await page.goto('/companion/career?sample=1');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const training = page.locator('[data-training-block="training"]');
  const label = training.getByRole('rowheader', { name: 'Energy' });
  const dialog = page.getByRole('dialog', { name: 'Customize training' });
  const slider = dialog.getByRole('slider', { name: 'Text size' });
  const edit = button('Edit layout');
  const customize = button('Customize Training offers');
  await expect(label).toBeVisible({ timeout: 15000 });
  const before = await textWidth(label);

  await edit.click();
  await customize.click();
  await slider.press('End');
  await dialog.getByRole('radio', { name: 'Summary' }).click();
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(button('Expand Training offers')).toBeVisible();
  await button('Cancel').click();
  await expect(label).toBeVisible();
  expect(await textWidth(label)).toBeCloseTo(before, 0);

  await edit.click();
  await customize.click();
  await slider.press('End');
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await button('Customize Timeline').click();
  await dialog.getByRole('radio', { name: 'Summary' }).click();
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await button('Done').click();
  await page.reload();

  await expect(label).toBeVisible({ timeout: 15000 });
  await expect.poll(() => textWidth(label)).toBeGreaterThan(before * 1.15);
  await expect(training).not.toHaveAttribute('data-grid-x', /\d+/);
  await expect(page.locator('[data-training-block="deck"]')).toHaveCSS('font-size-adjust', 'none');
  await button('Expand Timeline').click();
  await expect(page.getByRole('region', { name: 'Scenario timeline and turn log' })).toBeVisible();
  await button('Collapse Timeline').click();

  await edit.click();
  await customize.click();
  await dialog.getByRole('button', { name: 'Reset card' }).click();
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await button('Done').click();
  await expect.poll(() => textWidth(label)).toBeCloseTo(before, 0);
  await expect(button('Expand Timeline')).toBeVisible();
});

test('matrix partner portraits share a row with room for their bond values at 135% text size', async ({
  page
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'uma:companion-training-display-v1',
      JSON.stringify({ cards: { training: { size: 135 } } })
    );
  });
  await page.goto('/companion/career?sample=1');
  const partners = page.locator('.matrix-partners');
  await expect(partners).toHaveCount(4, { timeout: 15000 });

  for (const width of [1037, 640, 1920, 390]) {
    await page.setViewportSize({ width, height: 1008 });
    const rows = await partners.evaluateAll(async (groups) => {
      await document.fonts.ready;
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      return groups.map((group) => {
        const bounds = group.getBoundingClientRect();
        const portraits = Array.from(group.querySelectorAll('.partner-art-frame'), (item) =>
          item.getBoundingClientRect()
        );
        const bonds = Array.from(group.querySelectorAll('.partner-bond-val'), (item) =>
          item.getBoundingClientRect()
        );
        return {
          count: portraits.length,
          aligned: portraits.every((item) => Math.abs(item.top - portraits[0].top) < 1),
          contained: [...portraits, ...bonds].every(
            (item) => item.left >= bounds.left - 1 && item.right <= bounds.right + 1
          )
        };
      });
    });

    const columnWidths = await page
      .locator('.matrix-col-btn')
      .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().width));
    expect(columnWidths).toHaveLength(5);
    expect(Math.max(...columnWidths) - Math.min(...columnWidths)).toBeLessThanOrEqual(1);
    expect(rows.some((row) => row.count > 1)).toBe(true);
    expect(
      rows.every((row) => row.aligned && row.contained),
      `Partners at ${width}px`
    ).toBe(true);
  }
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

test('unavailable stat icons fall back to readable training gains', async ({ page }) => {
  await page.route('**/ui/stats/**', (route) => route.abort());
  await page.goto('/companion/career?sample=1');

  const gains = page.locator('.matrix-stat-chip');
  await expect(gains.first()).toHaveText(/SPD\s*44/, { timeout: 15000 });
  await expect(gains.locator('img')).toHaveCount(0);
  await expect(
    page.locator('.matrix-col-head img, .deck-type-icon, .deck-fac-chip img')
  ).toHaveCount(0);
  await expect(page.locator('.deck-fac-chip').first()).toContainText('SPD');
});

test('20px text keeps all five training offers reachable beside the game and on phones', async ({
  page
}) => {
  await page.addInitScript(() =>
    localStorage.setItem('uma:companion-text-v1', JSON.stringify({ size: 20 }))
  );
  await page.goto('/companion/career?sample=1');
  const stage = page.locator('[data-companion-stage]');
  const matrix = page.locator('.matrix-scroll');
  const last = matrix.locator('.matrix-col-btn').last();
  await expect(last).toBeVisible({ timeout: 15000 });
  await expect(stage).toHaveCSS('font-size', '20px');
  const viewport = page.locator('.companion-viewport');

  for (const width of [960, 660, 390]) {
    await page.setViewportSize({ width, height: 950 });
    await expect(stage).toHaveAttribute('data-stage-layout', 'tall');
    await expect
      .poll(() => viewport.evaluate((node) => node.scrollWidth - node.clientWidth))
      .toBeLessThanOrEqual(1);
    if (width !== 390) {
      await expect
        .poll(() => matrix.evaluate((node) => node.scrollWidth - node.clientWidth))
        .toBeLessThanOrEqual(1);
    }
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 0.99 });
    await expect(
      matrix.getByRole('columnheader', { name: 'Metric', exact: true })
    ).toBeInViewport();
  }

  await page.getByRole('button', { name: 'Edit layout', exact: true }).click();
  const controls = page.locator('.training-controls');
  await expect(controls).toBeVisible();
  const gap = await controls.evaluate((element) => {
    const matrix = document.querySelector('.matrix-scroll');
    if (!matrix) throw new Error('Missing training matrix');

    return matrix.getBoundingClientRect().top - element.getBoundingClientRect().bottom;
  });
  expect(gap).toBeGreaterThanOrEqual(0);
});
