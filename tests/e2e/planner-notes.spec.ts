import { readFile } from 'node:fs/promises';
import { expect, test } from './fixtures/test';
import { expandBannerActions } from './fixtures/planner-actions';
import { mockPlannerControls } from './fixtures/planner-controls';

test('Banner notes save while typing and survive closing, reload, JSON export/import, and clearing', async ({
  page,
  isMobile
}, info) => {
  await mockPlannerControls(page);
  await page.goto('/timeline?tab=carat-planner');
  const row = page.locator('[data-target-id="first"]');
  const summary = row.getByRole('button', { name: 'Edit notes for First banner', exact: true });
  const input = row.getByRole('textbox', { name: 'Notes for First banner', exact: true });
  const save = row.getByRole('button', { name: 'Save notes for First banner', exact: true });
  const preview = row.locator('.note-preview');
  const notes = 'LB3, +1 "selector"\nUsable LB2; 日本語 🎠 ';
  if (isMobile) {
    await expect(row).toBeVisible();
    await expect(summary).toBeHidden();
  }

  await expandBannerActions(row);
  await expect(summary).toHaveText('Notes');
  await expect(preview).toHaveCount(0);
  const rowHeight = (await row.boundingBox())!.height;
  await summary.click();
  await expect(input).toBeFocused();
  expect((await row.boundingBox())!.height).toBeCloseTo(rowHeight, 0);
  await input.fill(notes);
  await input.pressSequentially('future');
  await expect(input).toHaveValue(notes + 'future');
  await save.click();
  await expect(input).not.toBeVisible();
  await expect(save).not.toBeVisible();
  await expect(summary).toBeFocused();
  await expect(preview).toBeVisible();
  await expect(preview).toHaveText(notes + 'future');
  await summary.press('Enter');
  await expect(input).toHaveValue(notes + 'future');
  await input.press('Escape');
  await expect(input).not.toBeVisible();
  await page.reload();
  await expandBannerActions(row);
  await expect(summary).toHaveAttribute('title', notes + 'future');
  await expect(preview).toHaveText(notes + 'future');
  const viewport = page.viewportSize()!;
  for (const width of isMobile ? [390, 320] : [1536, 1301]) {
    await page.setViewportSize({ width, height: viewport.height });
    await expect(preview).toHaveCSS('text-overflow', 'ellipsis');
    expect(await row.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    await row.screenshot({ path: info.outputPath(`note-preview-${width}.png`), scale: 'css' });
  }

  await page.setViewportSize(viewport);
  await expandBannerActions(row);
  await summary.click();
  await expect(input).toHaveValue(notes + 'future');
  await expect(input).toHaveAttribute('maxlength', '2000');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()!.width
  );

  const editor = row.getByRole('dialog', { name: 'Banner notes', exact: true });
  const box = (await editor.boundingBox())!;
  expect(box.y + box.height / 2).toBeCloseTo(viewport.height / 2, 0);
  await input.press('Escape');
  await page.getByRole('button', { name: 'More plan actions', exact: true }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Export plan', exact: true }).click();
  const download = await downloading;
  const json = await readFile((await download.path())!, 'utf8');
  expect(JSON.parse(json).version).toBe(1);
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from(json) });

  await expect(page.getByRole('textbox', { name: 'Plan name', exact: true })).toHaveValue(
    'Controls plan 2'
  );

  if (!(await input.isVisible())) {
    await expandBannerActions(row);
    await summary.click();
  }

  await expect(input).toHaveValue(notes + 'future');
  await input.fill('');
  await expect(preview).toHaveCount(0);
  await page.reload();
  await expandBannerActions(row);
  await expect(summary).toHaveText('Notes');
  await summary.click();
  await expect(input).toHaveValue('');
  await save.click();
  await expect(input).not.toBeVisible();
  await expect(summary).toHaveAttribute('title', 'Add notes');
});
