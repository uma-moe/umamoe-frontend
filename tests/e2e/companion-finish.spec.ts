import { expect, test, type Page } from '@playwright/test';
import { mockAdvertising, mockGameArt, mockResources } from './fixtures/api';

const windows = [
  { width: 660, height: 950 },
  { width: 660, height: 620 },
  { width: 390, height: 844 },
  { width: 1300, height: 1000 }
];

test.beforeEach(async ({ page }) => {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
});

async function openFinish(page: Page) {
  await page.goto('/companion/career?sample=finish');
  await expect(page.locator('.buy-table tbody tr').first()).toBeVisible({ timeout: 15_000 });
}

for (const size of [14, 20]) {
  test(`finish lists reflow without zooming out at ${size}px text`, async ({ page }) => {
    await page.addInitScript((size) => {
      localStorage.setItem('uma:companion-text-v1', JSON.stringify({ size }));
    }, size);
    await openFinish(page);
    const stage = page.locator('[data-companion-stage]');
    const list = page.locator('.buy-table');

    for (const mode of ['Looping', 'Ace / TT']) {
      await page.getByRole('radio', { name: mode, exact: true }).click();
      await expect(list.locator('tbody tr').first()).toBeVisible();

      for (const viewport of windows) {
        await page.setViewportSize(viewport);
        const label = `${mode} at ${viewport.width} x ${viewport.height}`;
        await expect
          .poll(async () => Number(await stage.getAttribute('data-scale')), { message: label })
          .toBeGreaterThanOrEqual(1);
        await expect
          .poll(
            () =>
              page
                .locator('.finish-body-grid > .finish-pane')
                .evaluateAll(
                  (panes) =>
                    new Set(panes.map((pane) => Math.round(pane.getBoundingClientRect().left))).size
                ),
            { message: label }
          )
          .toBe(viewport.width === 1300 ? 2 : 1);

        const metrics = await list.evaluate((table) => {
          const row = table.querySelector('tbody tr');
          const name = row?.querySelector('.skill-name');
          const heading = table.querySelector('th');
          const parent = table.parentElement;
          if (!row || !name || !heading || !parent) throw new Error('Missing finish skill');

          return {
            overflow: table.scrollWidth - parent.clientWidth,
            row: row.getBoundingClientRect().height,
            name: parseFloat(getComputedStyle(name).fontSize),
            heading: parseFloat(getComputedStyle(heading).fontSize)
          };
        });

        expect(metrics.overflow, label).toBeLessThanOrEqual(1);
        expect(metrics.row, label).toBeGreaterThanOrEqual(28);
        expect(metrics.name, label).toBeCloseTo(size, 2);
        expect(Math.round(metrics.heading * 100) / 100, label).toBeGreaterThanOrEqual(12);
      }
    }
  });
}

test('checking a price and editing lineage on a phone leaves the buy decision alone', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openFinish(page);
  const first = page.locator('.buy-table tbody tr').first();
  const pick = first.locator('.sk-tag.is-key, .sk-tag.is-avoid');
  await expect(pick).toHaveCount(0);
  await first.getByRole('button', { name: /^Cost for/ }).click();
  const details = page.getByRole('dialog', { name: /^Cost for/ });
  await expect(details).toContainText('Base price');
  const lineage = details.getByRole('button', { name: /^Lineage/ });
  const initial = await lineage.innerText();
  await lineage.click();
  await expect(lineage).not.toHaveText(initial);
  await expect(pick).toHaveCount(0);

  await details.getByRole('button', { name: /^Close/ }).click();
  await first.locator('.col-skill').click();
  await expect(pick).toHaveText('Locked');
});

test('a short finish window scrolls all the way to the last skill', async ({ page }) => {
  await page.setViewportSize({ width: 660, height: 620 });
  await openFinish(page);
  const last = page.locator('.buy-table tbody tr').last();
  await expect(last).not.toBeInViewport();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(page.locator('[data-companion-stage]')).toHaveAttribute('data-scale', '1');
});

test('the header estimates the rank after the buys planned in each mode', async ({ page }) => {
  await openFinish(page);
  const estimate = page.getByTitle('Estimated rank after the planned buys').locator('strong');
  const pointsToNext = page.getByTestId('points-to-next-rank');
  const initialScore = await estimate.innerText();
  const initialPoints = await pointsToNext.innerText();

  const planned = page.locator('.buy-table tbody tr.is-picked .col-skill').first();
  await planned.click();
  await page.locator('.buy-table tbody tr', { hasText: 'Locked' }).locator('.col-skill').click();
  await expect(page.locator('.buy-table .sk-tag', { hasText: 'Dropped' })).toHaveCount(1);
  await expect(estimate).not.toHaveText(initialScore);
  await expect(pointsToNext).not.toHaveText(initialPoints);

  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(estimate).toHaveText(initialScore);

  await page.getByRole('radio', { name: 'Ace / TT', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Recommended Build' })).toBeVisible();
  await expect(estimate).toBeVisible();
  await expect(estimate).not.toHaveText(initialScore);
});
