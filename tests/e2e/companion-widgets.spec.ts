import { expect, test, type Page } from '@playwright/test';
import { mockAdvertising, mockGameArt, mockResources } from './fixtures/api';
import { hideBlock, hudEditor, openEditorTab, selectBlock } from './fixtures/hud-editor';

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}

async function editWidgets(page: Page) {
  await openEditorTab(page, 'Widgets');

  await button(page, 'Edit Energy gauge').click();
  const dialog = page.getByRole('dialog', { name: 'Custom widgets' });
  await expect(dialog).toBeVisible();

  return dialog;
}

test.beforeEach(async ({ page }) => {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
  await page.goto('/companion/career?sample=1');
  await button(page, 'Edit layout').click({ timeout: 15000 });
});

test('a typed widget follows HUD updates, keeps its own CSS and saves its position', async ({
  page
}) => {
  const dialog = await editWidgets(page);
  const preview = dialog.frameLocator('iframe').locator('body');
  await expect(preview).toContainText('64 / 100');

  await dialog.getByLabel('Widget name').fill('Training focus');
  await dialog.getByRole('tab', { name: 'Live data' }).click();
  await expect(dialog.getByRole('textbox', { name: 'Live data' })).toHaveValue(/"speed": 782/);
  await dialog.getByRole('tab', { name: 'TypeScript' }).click();
  await dialog.getByRole('textbox', { name: 'TypeScript' }).fill(`
    function render(data: WidgetData): string {
      const index: number = data.previewFacility ?? -1
      return '<b>Speed ' + data.stats.speed + ', focus ' + index + '</b>'
    }
  `);
  await expect(preview).toContainText('Speed 782');

  await dialog.getByRole('tab', { name: 'CSS' }).click();
  await dialog.getByRole('textbox', { name: 'CSS' }).fill('b { color: rgb(1, 200, 3) }');
  await expect(dialog.frameLocator('iframe').locator('b')).toHaveCSS('color', 'rgb(1, 200, 3)');
  await button(page, 'Add widget').click();

  const tile = page.locator('[data-training-block="widget1"]');
  const currentY = Number(await tile.getAttribute('data-grid-y'));
  const currentWidth = Number(await tile.getAttribute('data-grid-w'));
  await button(page, 'Move Training focus').press('ArrowDown');
  await button(page, 'Resize Training focus').press('ArrowRight');
  await button(page, 'Done').click();
  await page.reload();

  await expect(tile).toHaveAttribute('data-grid-y', String(currentY + 1));
  await expect(tile).toHaveAttribute('data-grid-w', String(currentWidth + 1));
  const result = tile.frameLocator('iframe').locator('b');
  await expect(result).toHaveCSS('color', 'rgb(1, 200, 3)');
  const facilities = page.locator('.matrix-col-btn');
  await facilities.nth(2).focus();
  await expect(result).toHaveText('Speed 782, focus 2');
  await facilities.first().focus();
  await expect(result).toHaveText('Speed 782, focus 0');
});

test('hiding, editing and deleting widgets respect layout cancellation', async ({ page }) => {
  const tile = page.locator('[data-training-block="widget1"]');
  await editWidgets(page);
  await button(page, 'Add widget').click();
  await button(page, 'Done').click();

  await button(page, 'Edit layout').click();
  await hideBlock(page, 'Energy gauge');
  await expect(tile).toBeHidden();
  await openEditorTab(page, 'Widgets');
  await button(page, 'Add Energy gauge').click();
  await expect(tile).toBeVisible();

  await selectBlock(page, 'Energy gauge');
  await button(page, 'Edit code').click();
  const editor = page.getByRole('dialog', { name: 'Custom widgets' });
  await editor.getByLabel('Widget name').fill('Energy left');
  await button(page, 'Apply changes').click();
  await expect(button(page, 'Move Energy left')).toBeVisible();
  await selectBlock(page, 'Energy left');
  await button(page, 'Edit code').click();
  await button(page, 'Delete widget').click();
  await button(page, 'Remove').click();
  await expect(tile).toBeHidden();
  await button(page, 'Cancel').click();

  await expect(tile.locator('iframe')).toHaveAttribute('title', 'Energy gauge');
  await button(page, 'Edit layout').click();
  await openEditorTab(page, 'Widgets');
  await button(page, 'New widget').click();
  await button(page, 'Add widget').click();
  await expect(page.locator('[data-training-block="widget2"]')).toBeVisible();
  await button(page, 'Cancel').click();
  await expect(page.locator('[data-training-block="widget2"]')).toBeHidden();
});

for (const dismissal of ['Apply changes', 'Cancel', 'Close']) {
  test(`the code editor stays closed after ${dismissal}`, async ({ page }) => {
    await editWidgets(page);
    await button(page, 'Add widget').click();
    await selectBlock(page, 'Energy gauge');
    await button(page, 'Edit code').click();

    const editor = page.getByRole('dialog', { name: 'Custom widgets' });
    await expect(editor).toBeVisible();
    await editor.getByRole('button', { name: dismissal }).click();
    await expect(editor).toBeHidden();

    await selectBlock(page, 'Energy gauge');
    await hudEditor(page).getByRole('button', { name: 'Back to widgets' }).click();
    await expect(hudEditor(page).getByRole('heading', { name: 'Custom widgets' })).toBeVisible();
    await expect(editor).toBeHidden();

    await openEditorTab(page, 'Look');
    await openEditorTab(page, 'Widgets');
    await expect(hudEditor(page).getByRole('heading', { name: 'Custom widgets' })).toBeVisible();
    await expect(editor).toBeHidden();

    await selectBlock(page, 'Energy gauge');
    await button(page, 'Edit code').click();
    await expect(editor).toBeVisible();
  });
}

test('widgets cannot see session storage, access browser APIs or load remote resources', async ({
  page
}) => {
  const requests: string[] = [];
  await page.route('https://widget.invalid/**', (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.evaluate(() => sessionStorage.setItem('test-secret', 'private-sentinel'));

  const dialog = await editWidgets(page);
  const source = dialog.getByRole('textbox', { name: 'TypeScript' });
  await source.fill(`
    function render(data: WidgetData) {
      const keys = ["sessionStorage","localStorage","window","document","parent","fetch","WebSocket","postMessage",
        "XMLHttpRequest","navigator","EventSource","Worker","importScripts","location","indexedDB","caches","WebTransport","open"]
      const available = keys.filter(name => name in globalThis)
      return JSON.stringify([available, JSON.stringify(data).includes("private-sentinel")])
    }
  `);
  const preview = dialog.frameLocator('iframe').locator('body');
  await expect(preview).toHaveText('[[],false]');
  await expect(dialog.locator('iframe')).toHaveAttribute('sandbox', '');
  expect(
    await dialog
      .locator('iframe')
      .evaluate((frame) => frame instanceof HTMLIFrameElement && frame.contentDocument === null)
  ).toBe(true);

  await dialog.getByRole('tab', { name: 'CSS' }).click();
  await dialog
    .getByRole('textbox', { name: 'CSS' })
    .fill('body { background: url(https://widget.invalid/image); color: rgb(255, 0, 0) }');
  await expect(preview).toHaveCSS('color', 'rgb(255, 0, 0)');
  await expect(dialog.locator('iframe')).not.toHaveAttribute('srcdoc', /widget\.invalid/);
  await dialog.getByRole('tab', { name: 'TypeScript' }).click();
  await source.fill(`function render() { return '<img src="https://widget.invalid/image">' }`);
  await expect(dialog.getByText(/<img> is unavailable/)).toBeVisible();
  await expect(button(page, 'Add widget')).toBeDisabled();
  expect(requests).toEqual([]);

  await source.fill('function render() { while (true) {} }');
  await expect(dialog.getByText(/took too long/)).toBeVisible();
  await source.fill('function render() { return "Recovered" }');
  await expect(preview).toHaveText('Recovered');
  expect(await page.evaluate(() => sessionStorage.getItem('test-secret'))).toBe('private-sentinel');
});

test('saved widgets only render local styles after a reload', async ({ page }) => {
  const requests: string[] = [];
  await page.route('**/widget-resource/**', (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  const dialog = await editWidgets(page);
  await dialog.getByRole('textbox', { name: 'TypeScript' }).fill(`
    function render() {
      return '<b style="color: green; background-image: url(/widget-resource/icon)">Local</b>'
    }`);
  await dialog.getByRole('tab', { name: 'CSS' }).click();
  await dialog.getByRole('textbox', { name: 'CSS' }).fill(`
    @import "https://widget.invalid/widget-resource/css";
    @font-face { font-family: remote; src: url(/widget-resource/font) }
    b { font-family: remote; background: url(https://widget.invalid/widget-resource/image) }
  `);
  await expect(dialog.frameLocator('iframe').locator('b')).toHaveText('Local');
  await button(page, 'Add widget').click();
  await button(page, 'Done').click();
  await page.reload();

  const tile = page.locator('[data-training-block="widget1"]');
  await expect(tile.frameLocator('iframe').locator('b')).toHaveCSS('color', 'rgb(0, 128, 0)');
  await expect(tile.locator('iframe')).toHaveAttribute('sandbox', '');
  await expect(tile.locator('iframe')).not.toHaveAttribute('srcdoc', /widget-resource/);
  expect(requests).toEqual([]);
});

test('a saved widget can be placed again by dragging from the library', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 960 });
  await openEditorTab(page, 'Widgets');
  await button(page, 'Add Skill budget').press('Enter');
  const tile = page.locator('[data-training-block="widget1"]');
  await expect(tile.frameLocator('iframe').locator('body')).toContainText('540 SP');

  await hideBlock(page, 'Skill budget');
  await button(page, 'Done').click();
  await page.reload();
  await expect(tile).toHaveCount(0);

  await button(page, 'Edit layout').click();
  await openEditorTab(page, 'Widgets');
  const saved = button(page, 'Add Skill budget');
  await saved.hover();
  await page.mouse.down();
  await page.mouse.move(760, 450, { steps: 10 });
  const drop = page.locator('[data-grid-drop]');
  await expect(drop).toBeVisible();
  const destination = await drop.boundingBox();
  await page.mouse.up();
  await expect(drop).toHaveCount(0);
  await expect(tile).toHaveCount(1);

  const actual = await tile.boundingBox();
  if (!actual || !destination) throw new Error('Missing widget bounds');
  expect(actual.x).toBeCloseTo(destination.x);
  expect(actual.y).toBeCloseTo(destination.y);
  await button(page, 'Done').click();
  await page.reload();
  await expect(tile.frameLocator('iframe').locator('body')).toContainText('540 SP');
});

test('each example renders live data and creates a separate editable copy', async ({ page }) => {
  const examples = [
    ['Energy gauge', '64 / 100'],
    ['Turns left', '42 left'],
    ['Training focus', 'SP'],
    ['Support bonds', '95'],
    ['Skill budget', '540 SP']
  ] as const;

  for (const [name, text] of examples) {
    await openEditorTab(page, 'Widgets');
    await button(page, 'Add ' + name).click();
    const frame = page.frameLocator('iframe[title="' + name + '"]');
    await expect(frame.locator('body')).toContainText(text);
  }

  await openEditorTab(page, 'Widgets');
  await button(page, 'Edit Energy gauge 2').click();
  await page.getByLabel('Widget name').fill('Gauge copy');
  await button(page, 'Add widget').click();
  await expect(page.locator('.widget-viewport iframe')).toHaveCount(6);
  await button(page, 'Cancel').click();
  await expect(page.locator('.widget-viewport iframe')).toHaveCount(0);
});
