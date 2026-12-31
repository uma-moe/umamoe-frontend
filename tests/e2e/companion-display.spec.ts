import { expect, test, type Locator, type Page } from '@playwright/test';
import { mockAdvertising, mockGameArt, mockResources } from './fixtures/api';
import {
  addBlock,
  editLayout,
  finishEditing,
  hideBlock,
  hudEditor,
  openEditorTab,
  selectBlock
} from './fixtures/hud-editor';

const sampleTurn = '/companion/career?sample=1';

async function gridBox(block: Locator) {
  await expect(block).toHaveAttribute('data-grid-x', /^\d+$/);
  return block.evaluate((element) => {
    const cell = (key: string) => {
      const value = element.getAttribute('data-grid-' + key);
      if (value === null || !/^\d+$/.test(value)) throw new Error('Invalid grid cell ' + key);

      return Number(value);
    };

    return { x: cell('x'), y: cell('y'), width: cell('w'), height: cell('h') };
  });
}

async function openPosition(page: Page) {
  const fields = hudEditor(page).getByRole('group', { name: 'Position', exact: true });
  if (!(await fields.isVisible())) {
    await hudEditor(page).locator('summary').filter({ hasText: 'Position' }).click();
  }

  return fields;
}

async function setPosition(page: Page, values: Record<string, number>) {
  const fields = await openPosition(page);

  for (const [name, value] of Object.entries(values)) {
    await fields.getByRole('spinbutton', { name }).fill(String(value));
  }
}

function neighboringBoxes(page: Page, edited: string) {
  return page.locator('[data-training-block]').evaluateAll((blocks, excluded) => {
    const positions: Record<string, Record<string, string | null>> = {};
    for (const block of blocks) {
      const name = block.getAttribute('data-training-block');
      if (name === null || name === excluded) continue;

      positions[name] = {
        x: block.getAttribute('data-grid-x'),
        y: block.getAttribute('data-grid-y'),
        width: block.getAttribute('data-grid-w'),
        height: block.getAttribute('data-grid-h')
      };
    }

    return positions;
  }, edited);
}

function topPanelAtCenter(panel: Locator) {
  return panel.evaluate((element) => {
    element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const { left, top, width, height } = element.getBoundingClientRect();
    const hit = document.elementFromPoint(left + width / 2, top + height / 2);
    return hit?.closest('[data-training-block]')?.getAttribute('data-training-block');
  });
}

function stageGeometry(stage: Locator) {
  return stage.evaluate(async (element) => {
    if (!(element instanceof HTMLElement)) throw new Error('Missing companion stage');

    // Let the stage resize observer update the fluid width and zoom before comparing them.
    await document.fonts.ready;
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);

    return { scale: Number(element.dataset.scale), width: element.offsetWidth };
  });
}

test.beforeEach(async ({ page }) => {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
});

test('Edit layout beside Tools hides panels until Done or Cancel', async ({ page }) => {
  await page.goto(sampleTurn);
  const actions = page.locator('.hero-actions');
  const edit = actions.getByRole('button', { name: 'Edit layout', exact: true });
  const timeline = page.getByRole('region', { name: 'Scenario timeline and turn log' });
  const planner = page.getByRole('region', { name: 'Skill hints and SP planner' });
  await expect(edit).toBeInViewport({ timeout: 15_000 });
  await expect(actions.getByRole('button', { name: /tools/i })).toBeVisible();

  await edit.click();
  await hideBlock(page, 'Timeline');
  await expect(timeline).toBeHidden();
  await expect(page.getByRole('button', { name: 'Add Timeline', exact: true })).toBeVisible();
  await hideBlock(page, 'Skill planner');
  await expect(planner).toBeHidden();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(timeline).toBeVisible();
  await expect(planner).toBeVisible();

  await edit.click();
  await hideBlock(page, 'Timeline');
  await finishEditing(page);
  await page.reload();
  await expect(planner).toBeVisible();
  await expect(timeline).toBeHidden();
});

for (const viewport of [
  { width: 960, height: 1008 },
  { width: 640, height: 1008 },
  { width: 1440, height: 900 }
]) {
  test(`Done, Cancel and Escape preserve the layout scale at ${viewport.width}x${viewport.height}`, async ({
    page
  }) => {
    await page.setViewportSize(viewport);
    await page.goto(sampleTurn);
    const stage = page.locator('[data-companion-stage]');
    const edit = page.getByRole('button', { name: 'Edit layout', exact: true });
    const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
    const moveFooter = page.getByRole('button', { name: 'Move Footer', exact: true });
    await expect(edit).toBeVisible({ timeout: 15_000 });
    const automatic = await stageGeometry(stage);

    const training = page.locator('[data-training-block="training"]');
    const panelSize = () =>
      training.evaluate((element) => {
        const { width, height } = element.getBoundingClientRect();
        return { width: Math.round(width), height: Math.round(height) };
      });
    const originalSize = await panelSize();

    for (const exit of ['Cancel', 'Cancel', 'Escape']) {
      await edit.click();
      await expect(cancel).toBeVisible();
      if (exit === 'Escape') await page.keyboard.press('Escape');
      else await cancel.click();

      await expect(edit).toBeVisible();
      await expect.poll(() => stageGeometry(stage)).toEqual(automatic);
    }

    await edit.click();
    const editing = await stageGeometry(stage);
    expect(editing).toEqual(automatic);
    for (let step = 0; step < 16; step++) await moveFooter.press('Shift+ArrowDown');
    expect(await stageGeometry(stage)).toEqual(editing);

    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(edit).toBeVisible();
    await expect.poll(() => stageGeometry(stage)).toEqual(editing);
    // Saving rounds the automatic height to whole grid rows.
    const savedSize = await panelSize();
    expect(Math.abs(savedSize.width - originalSize.width)).toBeLessThanOrEqual(8);
    expect(Math.abs(savedSize.height - originalSize.height)).toBeLessThanOrEqual(12);
    const viewportEl = page.locator('.companion-viewport');
    await expect
      .poll(() => viewportEl.evaluate((element) => element.scrollHeight - element.clientHeight))
      .toBeGreaterThan(0);

    await page.reload();
    await expect(edit).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => stageGeometry(stage)).toEqual(editing);
    expect(await panelSize()).toEqual(savedSize);

    await edit.click();
    await moveFooter.press('Shift+ArrowUp');
    await cancel.click();
    await expect.poll(() => stageGeometry(stage)).toEqual(editing);

    await edit.click();
    await moveFooter.press('Shift+ArrowDown');
    await cancel.click();
    await expect(edit).toBeVisible();
    await expect.poll(() => stageGeometry(stage)).toEqual(editing);

    await edit.click();
    await openEditorTab(page, 'Layouts');
    await page.getByRole('button', { name: 'Reset positions' }).click();
    await finishEditing(page);
    await expect(edit).toBeVisible();
    await expect(page.locator('[data-training-block][data-grid-x]')).toHaveCount(0);
    await expect.poll(() => stageGeometry(stage)).toEqual(automatic);
  });
}

test('restoring a panel from the sidebar preserves the scale', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 840 });
  await page.addInitScript(() => {
    localStorage.setItem(
      'uma:companion-training-display-v1',
      JSON.stringify({ panels: { timeline: false } })
    );
  });
  await page.goto(sampleTurn);
  const stage = page.locator('[data-companion-stage]');
  const edit = page.getByRole('button', { name: 'Edit layout', exact: true });
  await expect(edit).toBeVisible({ timeout: 15_000 });
  const initial = await stageGeometry(stage);
  await editLayout(page);
  await addBlock(page, 'Timeline');
  await finishEditing(page);

  await expect(page.locator('[data-training-block="timeline"]')).toBeVisible();
  await expect.poll(() => stageGeometry(stage)).toEqual(initial);
});

test('switching layouts during an edit preserves each scale after Done', async ({ page }) => {
  const wide = { width: 1440, height: 900 };
  await page.setViewportSize(wide);
  await page.goto(sampleTurn);
  const stage = page.locator('[data-companion-stage]');
  const edit = page.getByRole('button', { name: 'Edit layout', exact: true });
  await expect(edit).toBeVisible({ timeout: 15_000 });
  const initial = await stageGeometry(stage);
  await edit.click();
  await page.getByRole('button', { name: 'Move Footer', exact: true }).press('Shift+ArrowDown');
  await page.setViewportSize({ width: 640, height: 1008 });
  await expect(stage).toHaveAttribute('data-stage-layout', 'tall');
  const tall = await stageGeometry(stage);
  await page.getByRole('button', { name: 'Move Footer', exact: true }).press('Shift+ArrowDown');
  await page.getByRole('button', { name: 'Done', exact: true }).click();

  await expect(edit).toBeVisible();
  await expect.poll(() => stageGeometry(stage)).toEqual(tall);
  await page.setViewportSize(wide);
  await expect(stage).toHaveAttribute('data-stage-layout', 'wide');
  await expect.poll(() => stageGeometry(stage)).toEqual(initial);
});

test('the sidebar previews changes live and Cancel keeps the last applied choices', async ({
  page
}) => {
  await page.goto(sampleTurn);
  const training = page.locator('[data-training-block="training"]');
  const timeline = page.locator('[data-training-block="timeline"]');
  const score = training.locator('.matrix-ev-row');
  await expect(score).toBeVisible({ timeout: 15_000 });
  const editor = await editLayout(page);
  const showScore = editor.getByRole('checkbox', { name: 'EV score' });
  const covered = await editor.evaluate((element) => {
    const hud = document.querySelector('.companion-viewport')?.getBoundingClientRect();
    const sidebar = element.getBoundingClientRect();
    return !hud || (sidebar.right > hud.left + 1 && sidebar.top < hud.bottom - 1);
  });
  expect(covered).toBe(false);

  await hideBlock(page, 'Timeline');
  await selectBlock(page, 'Training offers');
  await showScore.uncheck();
  await expect(score).toBeHidden();
  await expect(timeline).toBeHidden();
  const saved = await page.evaluate(() =>
    localStorage.getItem('uma:companion-training-display-v1')
  );
  expect(saved).toBeNull();
  await finishEditing(page);

  await editLayout(page);
  await addBlock(page, 'Timeline');
  await expect(timeline).toBeVisible();
  await selectBlock(page, 'Training offers');
  await showScore.check();
  await expect(score).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(timeline).toBeHidden();
  await expect(score).toBeHidden();
  await page.reload();
  await expect(training.getByRole('table')).toBeVisible({ timeout: 15_000 });
  await expect(timeline).toBeHidden();
  await expect(score).toBeHidden();
});

test('Matrix and Cards share the EV score and energy change choices', async ({ page }) => {
  await page.goto(sampleTurn);
  const offers = page.getByRole('region', { name: 'Training offers' });
  const score = offers.getByRole('rowheader', { name: 'EV', exact: true });
  const energy = offers.getByRole('rowheader', { name: 'Energy', exact: true });
  await expect(score).toBeVisible({ timeout: 15_000 });
  await expect(energy).toBeVisible();

  const dialog = await editLayout(page);
  const showScore = dialog.getByRole('checkbox', { name: 'EV score' });
  const showEnergy = dialog.getByRole('checkbox', { name: 'Energy change' });
  await selectBlock(page, 'Training offers');
  await showScore.uncheck();
  await showEnergy.uncheck();
  await dialog.getByRole('checkbox', { name: 'View switches' }).check();
  await finishEditing(page);

  await expect(offers.getByRole('table')).toBeVisible();
  await expect(score).toBeHidden();
  await expect(energy).toBeHidden();

  await offers.getByRole('radio', { name: 'Cards' }).click();
  const cards = offers.getByRole('group', { name: 'Facility training offers' });
  await expect(cards.getByRole('button').first()).toBeVisible();
  await expect(cards.getByText('EV', { exact: true })).toHaveCount(0);
  await expect(cards.locator('.tile-energy')).toHaveCount(0);

  await editLayout(page);
  await selectBlock(page, 'Training offers');
  await showScore.check();
  await showEnergy.check();
  await finishEditing(page);
  await expect(cards.getByText('EV', { exact: true }).first()).toBeVisible();
  await expect(cards.locator('.tile-energy').first()).toBeVisible();

  await offers.getByRole('radio', { name: 'Matrix' }).click();
  await expect(score).toBeVisible();
  await expect(energy).toBeVisible();
});

test('Escape deselects a panel, keeps pending changes and leaves an unchanged editor', async ({
  page
}) => {
  await page.goto(sampleTurn);
  const edit = page.getByRole('button', { name: 'Edit layout', exact: true });
  const timeline = page.locator('[data-training-block="timeline"]');
  await edit.click();
  await selectBlock(page, 'Timeline');
  await expect(timeline).toHaveClass(/selected/);
  await page.keyboard.press('Escape');
  await expect(timeline).not.toHaveClass(/selected/);

  const initial = await gridBox(timeline);
  const moved = { ...initial, y: initial.y + 1 };
  await timeline.getByRole('button', { name: 'Move Timeline', exact: true }).press('ArrowDown');
  expect(await gridBox(timeline)).toEqual(moved);
  await page.keyboard.press('Escape');
  await expect(hudEditor(page)).toBeVisible();
  expect(await gridBox(timeline)).toEqual(moved);

  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(timeline).not.toHaveAttribute('data-grid-y');
  await edit.click();
  await page.keyboard.press('Escape');
  await expect(edit).toBeVisible();
});

test('Settings opens the editor to restore hidden training offers in a short window', async ({
  page
}) => {
  await page.setViewportSize({ width: 660, height: 620 });
  await page.goto(sampleTurn);
  const offers = page.getByRole('region', { name: 'Training offers' });
  const deck = page.getByRole('region', { name: /Support deck, bonds/ });
  await expect(offers).toBeVisible({ timeout: 15_000 });
  await editLayout(page);
  await hideBlock(page, 'Training offers');
  await hideBlock(page, 'Support deck');
  await finishEditing(page);
  await expect(offers).toBeHidden();
  await expect(deck).toBeHidden();

  await page.goto('/companion/settings');
  await page.getByRole('button', { name: 'Customize training' }).click();
  const editor = hudEditor(page);
  await expect(editor).toBeInViewport({ ratio: 0.99, timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Done', exact: true })).toBeInViewport();
  expect(await editor.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
  await addBlock(page, 'Training offers');
  await finishEditing(page);
  await expect(offers).toBeVisible();
  await expect(deck).toBeHidden();
});

test('a minimal display keeps the current turn and a way to restore every panel', async ({
  page
}) => {
  await page.goto(sampleTurn);
  const turn = page.locator('.hero-turn-tag');
  const progress = page.getByRole('progressbar', { name: 'Career progress' });
  const blocks = page.locator('[data-training-block]');
  await expect(progress).toHaveAttribute('aria-valuenow', '36', { timeout: 15_000 });
  await expect(turn).toHaveCount(0);

  const editor = await editLayout(page);
  const names = await blocks.evaluateAll((elements) =>
    elements.map((el) => el.querySelector('.panel-handle')?.getAttribute('aria-label') ?? '')
  );
  for (const label of names) {
    if (label !== 'Move Turn header') await hideBlock(page, label.replace('Move ', ''));
  }

  await selectBlock(page, 'Turn header');
  const readings = editor.getByRole('group', { name: 'Readings', exact: true });
  for (const option of await readings.getByRole('checkbox').all()) {
    if ((await option.getAttribute('id')) !== 'training-header-calendar') await option.uncheck();
  }

  await finishEditing(page);
  await expect(turn).toHaveText('T36/78');
  await expect(progress).toBeHidden();
  await expect(blocks).toHaveCount(1);
  await expect(blocks).toHaveAttribute('data-training-block', 'header');

  await editLayout(page);
  await openEditorTab(page, 'Layouts');
  await page.getByRole('button', { name: 'Apply Standard' }).click();
  await finishEditing(page);
  await expect(page.getByRole('region', { name: 'Training offers' })).toBeVisible();
  await expect(progress).toBeVisible();
  await expect(turn).toHaveCount(0);
});

test('dragging and resizing Training offers persists until the layout is reset', async ({
  page
}) => {
  await page.goto(sampleTurn);
  const training = page.locator('[data-training-block="training"]');
  const move = training.getByRole('button', { name: 'Move Training offers', exact: true });
  const resize = training.getByRole('button', { name: 'Resize Training offers', exact: true });
  await expect(training).toBeVisible({ timeout: 15_000 });
  await expect(training).not.toHaveAttribute('data-grid-x');
  await expect(move).toBeHidden();
  await expect(resize).toBeHidden();

  async function dragDown(handle: Locator) {
    await handle.scrollIntoViewIfNeeded();
    const start = await handle.evaluate((button) => {
      const { x, y, width, height } = button.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    });

    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x, start.y + 48, { steps: 8 });
    await page.mouse.up();
  }

  await page.getByRole('button', { name: 'Edit layout', exact: true }).click();
  const original = await gridBox(training);
  const neighbors = await neighboringBoxes(page, 'training');
  await dragDown(move);
  const moved = await gridBox(training);
  expect(moved.y).toBeGreaterThan(original.y);
  expect(moved).toEqual({ ...original, y: moved.y });
  expect(await neighboringBoxes(page, 'training')).toEqual(neighbors);

  await dragDown(resize);
  const resized = await gridBox(training);
  expect(resized.height).toBeGreaterThan(moved.height);
  expect(resized).toEqual({ ...moved, height: resized.height });
  expect(await neighboringBoxes(page, 'training')).toEqual(neighbors);

  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(move).toBeHidden();
  await expect(resize).toBeHidden();
  expect(await gridBox(training)).toEqual(resized);
  expect(await neighboringBoxes(page, 'training')).toEqual(neighbors);

  await page.reload();
  await expect(training).toBeVisible({ timeout: 15_000 });
  expect(await gridBox(training)).toEqual(resized);
  expect(await neighboringBoxes(page, 'training')).toEqual(neighbors);

  await editLayout(page);
  await openEditorTab(page, 'Layouts');
  await page.getByRole('button', { name: 'Apply Standard' }).click();
  await finishEditing(page);
  await expect(training).toBeVisible();
  await expect(page.locator('[data-training-block][data-grid-x]')).toHaveCount(0);
});

test('arrow keys resize and move Timeline one grid cell at a time', async ({ page }) => {
  await page.goto(sampleTurn);
  const timeline = page.locator('[data-training-block="timeline"]');
  await page.getByRole('button', { name: 'Edit layout', exact: true }).click();
  const move = timeline.getByRole('button', { name: 'Move Timeline', exact: true });
  const resize = timeline.getByRole('button', { name: 'Resize Timeline', exact: true });
  const original = await gridBox(timeline);
  const neighbors = await neighboringBoxes(page, 'timeline');
  const relativePosition = () =>
    timeline.evaluate((element) => {
      const header = document.querySelector('[data-training-block="header"]');
      if (!header) throw new Error('Missing turn header');

      const origin = header.getBoundingClientRect();
      const rect = element.getBoundingClientRect();
      return {
        x: (rect.left - origin.left) / origin.width,
        y: (rect.top - origin.top) / origin.height,
        width: rect.width / origin.width,
        height: rect.height / origin.height
      };
    });
  const before = await relativePosition();

  await resize.press('ArrowLeft');
  await resize.press('ArrowDown');
  const resized = { ...original, width: original.width - 1, height: original.height + 1 };
  expect(await gridBox(timeline)).toEqual(resized);
  expect(await neighboringBoxes(page, 'timeline')).toEqual(neighbors);

  await move.press('ArrowRight');
  await move.press('ArrowDown');
  const moved = { ...resized, x: resized.x + 1, y: resized.y + 1 };
  expect(await gridBox(timeline)).toEqual(moved);
  const after = await relativePosition();
  expect(after.x).toBeGreaterThan(before.x);
  expect(after.y).toBeGreaterThan(before.y);
  expect(after.width).toBeLessThan(before.width);
  expect(after.height).toBeGreaterThan(before.height);
  expect(await neighboringBoxes(page, 'timeline')).toEqual(neighbors);

  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('button', { name: 'Edit layout', exact: true }).click();
  await resize.press('ArrowDown');
  expect(await gridBox(timeline)).toEqual({ ...moved, height: moved.height + 1 });
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await gridBox(timeline)).toEqual(moved);
  expect(await neighboringBoxes(page, 'timeline')).toEqual(neighbors);
});

test('resizing Timeline from the left keeps its right edge and the tall layout independent', async ({
  page
}) => {
  const wide = { width: 1440, height: 900 };
  const tall = { width: 390, height: 844 };
  await page.setViewportSize(wide);
  await page.goto(sampleTurn);
  const stage = page.locator('[data-stage-layout]');
  const timeline = page.locator('[data-training-block="timeline"]');
  await expect(stage).toHaveAttribute('data-stage-layout', 'wide', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Edit layout', exact: true }).click();
  await expect(timeline).toHaveAttribute('data-grid-w', '192');

  const original = await gridBox(timeline);
  const leftEdge = timeline.locator('[data-resize="w"]');
  await leftEdge.scrollIntoViewIfNeeded();
  const start = await leftEdge.evaluate((handle) => {
    const { left, top, width, height } = handle.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
  });
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 70, start.y, { steps: 8 });
  await page.mouse.up();

  await expect(timeline).toHaveAttribute('data-grid-x', /^[1-9]\d*$/);
  const wideBox = await gridBox(timeline);
  expect(wideBox.width).toBeLessThan(original.width);
  expect(wideBox.x + wideBox.width).toBe(original.x + original.width);

  await page.setViewportSize(tall);
  await expect(stage).toHaveAttribute('data-stage-layout', 'tall');
  await expect(timeline).toHaveAttribute('data-grid-w', '96');
  await expect(timeline).toHaveAttribute('data-grid-x', '0');
  const tallBox = await gridBox(timeline);
  await timeline.getByRole('button', { name: 'Move Timeline', exact: true }).press('ArrowDown');
  await expect(timeline).toHaveAttribute('data-grid-y', String(tallBox.y + 1));

  await page.setViewportSize(wide);
  await expect(stage).toHaveAttribute('data-stage-layout', 'wide');
  await expect(timeline).toHaveAttribute('data-grid-w', String(wideBox.width));
  expect(await gridBox(timeline)).toEqual(wideBox);
  await page.getByRole('button', { name: 'Done', exact: true }).click();

  await page.setViewportSize(tall);
  await expect(stage).toHaveAttribute('data-stage-layout', 'tall');
  await expect(timeline).toHaveAttribute('data-grid-y', String(tallBox.y + 1));
  expect(await gridBox(timeline)).toEqual({ ...tallBox, y: tallBox.y + 1 });
});

test('dragging the support deck upward leaves neighboring panels in place', async ({ page }) => {
  await page.goto(sampleTurn);
  await page.getByRole('button', { name: 'Edit layout', exact: true }).click();
  const deck = page.locator('[data-training-block="deck"]');
  const handle = deck.getByRole('button', { name: 'Move Support deck', exact: true });
  const drop = page.locator('[data-grid-drop]');
  const original = await gridBox(deck);
  const neighbors = await neighboringBoxes(page, 'deck');
  await handle.hover();

  const otherPanels = page.locator('[data-training-block]:not([data-training-block="deck"])');
  const panelBounds = () =>
    otherPanels.evaluateAll((panels) =>
      panels.map((panel) => {
        const { x, y, width, height } = panel.getBoundingClientRect();
        return { name: panel.getAttribute('data-training-block'), x, y, width, height };
      })
    );
  const before = await panelBounds();
  expect(before.some((panel) => panel.name === 'training')).toBe(true);

  const top = () => deck.evaluate((panel) => panel.getBoundingClientRect().top);
  const originalTop = await top();
  const start = await handle.evaluate((button) => {
    const { left, top, width, height } = button.getBoundingClientRect();
    return { x: Math.round(left + width / 2), y: Math.round(top + height / 2) };
  });
  const rowHeight = await page.getByRole('group', { name: 'Career panels' }).evaluate((grid) => {
    if (!(grid instanceof HTMLElement)) throw new Error('Missing grid container');

    const scale = grid.getBoundingClientRect().width / grid.offsetWidth;
    return parseFloat(getComputedStyle(grid).gridAutoRows) * scale;
  });
  const distance = Math.round(24.5 * rowHeight);

  async function dragUp() {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x, start.y - distance, { steps: 8 });
    await expect(drop).toBeVisible();
    await expect
      .poll(async () => Math.abs(originalTop - (await top()) - distance))
      .toBeLessThan(1.25);
    expect(await panelBounds()).toEqual(before);
  }

  await dragUp();
  await page.keyboard.press('Escape');
  await expect(drop).toBeHidden();
  await page.mouse.up();
  await expect(handle).toBeVisible();
  expect(await gridBox(deck)).toEqual(original);
  expect(await top()).toBeCloseTo(originalTop, 0);

  await dragUp();
  await page.mouse.up();
  await expect(drop).toBeHidden();
  await expect.poll(async () => (await gridBox(deck)).y).toBeLessThan(original.y);
  expect(await neighboringBoxes(page, 'deck')).toEqual(neighbors);
});

test('a minimum-size Training offers panel expands temporarily and can be resized again', async ({
  page
}) => {
  await page.goto(sampleTurn);
  const edit = page.getByRole('button', { name: 'Edit layout', exact: true });
  const done = page.getByRole('button', { name: 'Done', exact: true });
  const training = page.locator('[data-training-block="training"]');
  const resize = training.getByRole('button', { name: 'Resize Training offers', exact: true });
  const expand = training.getByRole('button', { name: 'Expand Training offers', exact: true });
  const collapse = page.getByRole('button', { name: 'Collapse Training offers', exact: true });
  await edit.click();
  const original = await gridBox(training);

  for (let width = original.width; width > 16; width -= 8) await resize.press('Shift+ArrowLeft');
  for (let height = original.height; height > 8; height -= 4) await resize.press('Shift+ArrowUp');

  await expect(training).toHaveAttribute('data-grid-w', '16');
  await expect(training).toHaveAttribute('data-grid-h', '8');
  await done.click();
  await expect(expand).toBeVisible();
  const compact = { ...original, width: 16, height: 8 };
  expect(await gridBox(training)).toEqual(compact);
  const panelSize = (target: Locator) =>
    target.evaluate((panel) => {
      const { width, height } = panel.getBoundingClientRect();
      return { width, height };
    });
  const compactSize = await panelSize(training);

  await expand.click();
  await expect(collapse).toBeVisible();
  const offers = page.getByRole('region', { name: 'Training offers', exact: true });
  await expect(offers).toBeVisible();
  const expandedSize = await panelSize(offers);
  expect(expandedSize.width).toBeGreaterThan(compactSize.width);
  expect(expandedSize.height).toBeGreaterThan(compactSize.height);

  await collapse.click();
  await expect(expand).toBeVisible();
  await expect.poll(() => panelSize(training)).toEqual(compactSize);
  expect(await gridBox(training)).toEqual(compact);
  await page.reload();
  await expect(expand).toBeVisible({ timeout: 15_000 });
  expect(await gridBox(training)).toEqual(compact);

  await edit.click();
  await resize.press('Shift+ArrowRight');
  await resize.press('Shift+ArrowDown');
  await done.click();
  await expect(training).toHaveAttribute('data-grid-w', '24');
  await expect(training).toHaveAttribute('data-grid-h', '12');
});

test('Keeping full size keeps the training matrix reachable inside a small saved panel', async ({
  page
}) => {
  await page.goto(sampleTurn);
  const training = page.locator('[data-training-block="training"]');
  const resize = training.getByRole('button', { name: 'Resize Training offers', exact: true });
  await page.getByRole('button', { name: 'Edit layout', exact: true }).click();
  const original = await gridBox(training);

  for (let height = original.height; height > 8; height -= 4) await resize.press('Shift+ArrowUp');
  await selectBlock(page, 'Training offers');
  await page
    .getByRole('radiogroup', { name: 'Panel size mode' })
    .getByRole('radio', { name: 'Fixed' })
    .click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.reload();

  await expect(training).toHaveAttribute('data-grid-h', '8', { timeout: 15_000 });
  const partners = training.getByRole('rowheader', { name: 'Partners' });
  await partners.scrollIntoViewIfNeeded();
  await expect(partners).toBeInViewport();
});

test('a covered Skill planner can be brought forward and moved without shifting Training offers', async ({
  page
}) => {
  await page.goto(sampleTurn);
  await page.getByRole('button', { name: 'Edit layout', exact: true }).click();
  const training = page.locator('[data-training-block="training"]');
  const skills = page.locator('[data-training-block="skills"]');
  const source = await gridBox(training);
  const target = await gridBox(skills);
  const neighbors = await neighboringBoxes(page, 'training');

  await selectBlock(page, 'Training offers');
  await setPosition(page, { Left: target.x + 1, Top: target.y + 1 });

  const overlay = { ...source, x: target.x, y: target.y };
  expect(await gridBox(training)).toEqual(overlay);
  expect(await neighboringBoxes(page, 'training')).toEqual(neighbors);
  await expect.poll(() => topPanelAtCenter(skills)).toBe('training');

  await openEditorTab(page, 'Widgets');
  await hudEditor(page).getByText('On the HUD').click();
  await hudEditor(page).getByRole('button', { name: 'Skill planner', exact: true }).click();
  await expect.poll(() => topPanelAtCenter(skills)).toBe('skills');
  const moveSkills = skills.getByRole('button', { name: 'Move Skill planner', exact: true });
  await moveSkills.hover();
  await moveSkills.press('ArrowDown');
  const moved = { ...target, y: target.y + 1 };
  expect(await gridBox(skills)).toEqual(moved);
  expect(await gridBox(training)).toEqual(overlay);

  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.reload();
  await expect(skills).toHaveAttribute('data-grid-y', String(moved.y), { timeout: 15_000 });
  expect(await gridBox(skills)).toEqual(moved);
  expect(await gridBox(training)).toEqual(overlay);
  await expect.poll(() => topPanelAtCenter(skills)).toBe('skills');
});

test('the overlap menu can recover a fully covered turn header', async ({ page }) => {
  await page.goto(sampleTurn);
  await page.getByRole('button', { name: 'Edit layout', exact: true }).click();
  const header = page.locator('[data-training-block="header"]');
  const timeline = page.locator('[data-training-block="timeline"]');
  const target = await gridBox(header);
  await selectBlock(page, 'Timeline');
  await setPosition(page, { Top: target.y + 1, Height: target.height });

  expect(await gridBox(timeline)).toEqual(target);
  expect(await gridBox(header)).toEqual(target);
  await expect.poll(() => topPanelAtCenter(header)).toBe('timeline');
  const overlaps = page.getByRole('button', { name: 'Overlapping panels', exact: true });
  const headerItem = page.getByRole('menuitem', { name: 'Turn header', exact: true });

  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.reload();
  await expect(overlaps).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => topPanelAtCenter(header)).toBe('timeline');
  await overlaps.click();
  await headerItem.click();
  await expect.poll(() => topPanelAtCenter(header)).toBe('header');
  await editLayout(page);
  await selectBlock(page, 'Turn header');
  await expect.poll(() => topPanelAtCenter(header)).toBe('header');
  await openPosition(page);
  await page.getByRole('button', { name: 'To front' }).click();
  await finishEditing(page);
  await expect.poll(() => topPanelAtCenter(header)).toBe('header');
  await expect(overlaps).toBeHidden();
});

test('the turn hint sits between the stats and the bottom edge at every header size', async ({
  page
}) => {
  await page.goto(sampleTurn);
  const header = page.locator('[data-training-block="header"]');
  const hint = header.locator('.hero-advisory-bar');
  const resize = header.getByRole('button', { name: 'Resize Turn header', exact: true });

  async function expectFlushHint() {
    await expect(hint).toBeVisible({ timeout: 15_000 });
    await expect(async () => {
      const gaps = await header.evaluate((panel) => {
        const stats = panel.querySelector('.stats-strip')?.getBoundingClientRect();
        const hint = panel.querySelector('.hero-advisory-bar')?.getBoundingClientRect();
        if (!stats || !hint) throw new Error('Missing turn stats or hint');

        return {
          above: hint.top - stats.bottom,
          below: panel.getBoundingClientRect().bottom - hint.bottom
        };
      });

      expect(Math.abs(gaps.above), 'Gap between stats and hint').toBeLessThanOrEqual(2);
      expect(Math.abs(gaps.below), 'Gap below hint').toBeLessThanOrEqual(2);
    }).toPass({ timeout: 5_000 });
  }

  await expectFlushHint();
  await page.getByRole('button', { name: 'Edit layout', exact: true }).click();
  const original = await gridBox(header);
  await expectFlushHint();

  await resize.press('Shift+ArrowDown');
  const enlargedHeight = String(original.height + 4);
  await expect(header).toHaveAttribute('data-grid-h', enlargedHeight);
  await expectFlushHint();

  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(resize).toBeHidden();
  await expectFlushHint();
  await page.reload();
  await expect(header).toHaveAttribute('data-grid-h', enlargedHeight, { timeout: 15_000 });
  await expectFlushHint();
});

test('enlarging Training offers scales its content while edit controls keep their size', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(sampleTurn);
  await page.getByRole('button', { name: 'Edit layout', exact: true }).click();
  const training = page.locator('[data-training-block="training"]');
  const surface = training.locator('.panel-surface');
  const heading = training.getByRole('heading', { name: 'Training', exact: true });
  const tools = training.locator('.block-tag');
  const resize = training.getByRole('button', { name: 'Resize Training offers', exact: true });
  const contentZoom = () =>
    surface.evaluate((element) => parseFloat(getComputedStyle(element).zoom));

  const sizeInStage = (target: Locator) =>
    target.evaluate((element) => {
      const stage = element.closest<HTMLElement>('[data-companion-stage]');
      const scale = stage && Number(getComputedStyle(stage).zoom);
      if (!scale) throw new Error('Missing companion stage scale');

      const { width, height } = element.getBoundingClientRect();
      return { width: width / scale, height: height / scale };
    });

  await selectBlock(page, 'Training offers');
  await expect(heading).toBeVisible();
  const initialZoom = await contentZoom();
  const score = training.locator('.matrix-ev-row .ev-trigger').first();
  const originalScore = await sizeInStage(score);
  const originalHeading = await sizeInStage(heading);
  const originalTools = await sizeInStage(tools);
  const originalGrip = await sizeInStage(resize);

  async function expectLargerContent() {
    await expect(async () => {
      const zoom = await contentZoom();
      const scoreSize = await sizeInStage(score);
      const headingSize = await sizeInStage(heading);
      expect(zoom).toBeGreaterThan(1);
      expect(zoom).toBeGreaterThan(initialZoom);
      expect(scoreSize.height).toBeGreaterThan(originalScore.height);
      expect(Math.abs(headingSize.height - originalHeading.height)).toBeLessThanOrEqual(1);
      expect(Math.abs(headingSize.width - originalHeading.width)).toBeLessThanOrEqual(1);
    }).toPass({ timeout: 5_000 });
  }

  for (let step = 0; step < 12; step++) await resize.press('Shift+ArrowDown');
  for (let step = 0; step < 4; step++) await resize.press('Shift+ArrowRight');

  await expectLargerContent();
  const enlargedTools = await sizeInStage(tools);
  const enlargedGrip = await sizeInStage(resize);
  expect(Math.abs(enlargedTools.height - originalTools.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(enlargedGrip.width - originalGrip.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(enlargedGrip.height - originalGrip.height)).toBeLessThanOrEqual(1);

  const enlarged = await gridBox(training);
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(resize).toBeHidden();
  await expectLargerContent();

  await page.reload();
  await expect(heading).toBeVisible({ timeout: 15_000 });
  expect(await gridBox(training)).toEqual(enlarged);
  await expectLargerContent();
});

for (const { viewport, view, facility, factor } of [
  {
    viewport: { width: 1440, height: 900 },
    view: 'Matrix',
    facility: 'Power',
    factor: 'Useful bond'
  },
  {
    viewport: { width: 390, height: 844 },
    view: 'Cards',
    facility: 'Guts',
    factor: 'Failure risk'
  }
]) {
  test(`${view} explains ${facility} EV without selecting a training facility`, async ({
    page
  }) => {
    await page.setViewportSize(viewport);
    await page.goto(sampleTurn);
    const offers = page.getByRole('region', { name: 'Training offers' });
    await expect(offers).toBeVisible({ timeout: 15_000 });
    if (view === 'Cards') {
      await editLayout(page);
      await openEditorTab(page, 'Layouts');
      await page.getByRole('button', { name: 'Apply Cards' }).click();
      await finishEditing(page);
    }
    const selected = offers.getByRole('button', { pressed: true });
    await expect(selected).toHaveCount(0);

    await offers.getByRole('button', { name: `Explain ${facility} EV`, exact: true }).click();

    const dialog = page.getByRole('dialog', { name: 'Training EV' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Stats', { exact: true })).toBeVisible();
    await expect(dialog).toContainText(factor);
    await expect(dialog.getByText('EV score', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(selected).toHaveCount(0);
  });

  test(`the optional race shortcut opens Goals at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(sampleTurn);
    const details = page.getByRole('region', { name: 'Career details' });
    const pace = details.getByRole('tab', { name: 'Pace' });
    await expect(pace).toBeVisible({ timeout: 15_000 });
    await pace.click();
    await expect(pace).toHaveAttribute('aria-selected', 'true');

    const offers = page.getByRole('region', { name: 'Training offers' });
    const shortcut = offers.getByRole('button', { name: /Optional\s+G1/i });
    await expect(shortcut).toContainText(/Takarazuka/i);
    await expect(shortcut).toContainText(/\+30\.8k fans/i);
    await shortcut.click();

    await expect(details.getByRole('tab', { name: /^Goals/ })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(details.getByLabel('Optional races available this turn')).toContainText(
      /Takarazuka/i
    );
    await expect(page.getByRole('region', { name: /Pre-race win odds/ })).toBeHidden();
  });
}

test('dragging a split stat previews its position and saves only that move', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(sampleTurn);
  const headerStats = page.locator('[data-training-block="header"] .stat-cell');
  const edit = page.getByRole('button', { name: 'Edit layout', exact: true });
  const done = page.getByRole('button', { name: 'Done', exact: true });
  await expect(headerStats).toHaveCount(5, { timeout: 15_000 });

  await edit.click();
  await selectBlock(page, 'Turn header');
  await page.getByRole('button', { name: 'Split stats', exact: true }).click();
  await expect(headerStats).toHaveCount(0);
  for (const stat of ['speed', 'stamina', 'power', 'guts', 'wit']) {
    await expect(page.locator(`[data-training-block="${stat}"] .stat-cell`)).toHaveCount(1);
  }

  const speed = page.locator('[data-training-block="speed"]');
  const move = speed.getByRole('button', { name: 'Move Speed', exact: true });
  const original = await gridBox(speed);
  const neighbors = await neighboringBoxes(page, 'speed');
  const origin = page.locator('[data-grid-origin]');
  const drop = page.locator('[data-grid-drop]');
  const readout = page.locator('[data-grid-readout]');
  const position = ({ x, y }: { x: number; y: number }) =>
    new RegExp(`X\\s*${x + 1}\\s*Y\\s*${y + 1}`);

  await move.scrollIntoViewIfNeeded();
  const start = await move.evaluate((button) => {
    const { x, y, width, height } = button.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  });

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y + 24, { steps: 4 });
  await expect(origin).toBeVisible();
  await expect(drop).toBeVisible();
  await expect(readout).toBeVisible();
  await expect(readout).toContainText('Speed');
  const first = await gridBox(drop);
  await expect(readout).toContainText(position(first));

  await page.mouse.move(start.x, start.y + 56, { steps: 4 });
  await expect.poll(async () => (await gridBox(drop)).y).toBeGreaterThan(first.y);
  const target = await gridBox(drop);
  expect(target).toEqual({ ...original, y: target.y });
  await expect(readout).toContainText('Overlaps Timeline');
  await expect(page.locator('.alignment.vertical').first()).toBeVisible();
  await expect(readout).toContainText(position(target));
  await expect(readout).toContainText(new RegExp(`${target.width}\\s*×\\s*${target.height}`));
  expect(await neighboringBoxes(page, 'speed')).toEqual(neighbors);

  await page.mouse.up();
  await expect(drop).toBeHidden();
  await expect(origin).toBeHidden();
  await expect(readout).toBeHidden();
  expect(await gridBox(speed)).toEqual(target);
  expect(await neighboringBoxes(page, 'speed')).toEqual(neighbors);
  await done.click();
  await page.reload();
  await expect(speed).toBeVisible({ timeout: 15_000 });
  expect(await gridBox(speed)).toEqual(target);
  await expect(page.locator('.companion-viewport .stat-cell')).toHaveCount(5);

  await edit.click();
  await selectBlock(page, 'Turn header');
  await page.getByRole('button', { name: 'Group stats', exact: true }).click();
  await done.click();
  await expect(headerStats).toHaveCount(5);
  await expect(page.locator('.companion-viewport .stat-cell')).toHaveCount(5);
});

test('docked stat tiles support keyboard edits, individual visibility, Cancel and reset', async ({
  page
}) => {
  await page.setViewportSize({ width: 640, height: 850 });
  await page.goto(sampleTurn);
  const edit = page.getByRole('button', { name: 'Edit layout', exact: true });
  const power = page.locator('[data-training-block="power"]');
  const speed = page.locator('[data-training-block="speed"]');
  const move = power.getByRole('button', { name: 'Move Power', exact: true });
  const resize = power.getByRole('button', { name: 'Resize Power', exact: true });
  await expect(page.locator('[data-stage-layout]')).toHaveAttribute('data-stage-layout', 'tall', {
    timeout: 15_000
  });
  await edit.click();
  await selectBlock(page, 'Turn header');
  await page.getByRole('button', { name: 'Split stats', exact: true }).click();
  const initial = await gridBox(power);
  const neighbors = await neighboringBoxes(page, 'power');

  await move.press('ArrowDown');
  await resize.press('ArrowDown');
  const adjusted = { ...initial, y: initial.y + 1, height: initial.height + 1 };
  await expect(page.locator('[data-grid-readout]')).toContainText('Resize Power');
  expect(await gridBox(power)).toEqual(adjusted);
  expect(await neighboringBoxes(page, 'power')).toEqual(neighbors);

  await hideBlock(page, 'Speed');
  await expect(speed).toBeHidden();
  await expect(page.locator('.companion-viewport .stat-cell')).toHaveCount(4);
  await addBlock(page, 'Speed');
  await expect(speed.locator('.stat-cell')).toBeVisible();
  await finishEditing(page);
  await expect(speed.locator('.stat-cell')).toBeVisible();
  expect(await gridBox(power)).toEqual(adjusted);

  await edit.click();
  await move.press('ArrowDown');
  await expect(power).toHaveAttribute('data-grid-y', String(adjusted.y + 1));
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await gridBox(power)).toEqual(adjusted);

  await edit.click();
  await openEditorTab(page, 'Layouts');
  await page.getByRole('button', { name: 'Reset positions' }).click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.locator('[data-training-block="header"] .stat-cell')).toHaveCount(5);
  await expect(page.locator('[data-training-block][data-grid-x]')).toHaveCount(0);
});

test('a part dragged out of its panel stands alone and can be put back', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(sampleTurn);
  const header = page.locator('[data-training-block="header"]');
  const energy = page.locator('[data-training-block="energy"]');
  const docked = header.locator('[data-part="energy"]');
  await expect(docked).toBeVisible({ timeout: 15_000 });
  await editLayout(page);
  await selectBlock(page, 'Turn header');
  const neighbors = await neighboringBoxes(page, 'energy');

  const from = await docked.boundingBox();
  const to = await page.locator('[data-training-block="skills"]').boundingBox();
  if (!from || !to) throw new Error('Missing energy or skills');
  await page.mouse.move(from.x + 30, from.y + from.height / 2);
  await expect(page.getByText('Drag out Energy')).toBeVisible();
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
  await expect(page.locator('[data-grid-readout]')).toContainText('Energy');
  await page.mouse.up();

  await expect(energy.getByText('64')).toBeVisible();
  await expect(docked).toHaveCount(0);
  expect(await neighboringBoxes(page, 'energy')).toEqual(neighbors);
  await finishEditing(page);
  await page.reload();
  await expect(energy).toBeVisible({ timeout: 15_000 });
  await expect(docked).toHaveCount(0);

  await editLayout(page);
  await selectBlock(page, 'Energy');
  await page.getByRole('button', { name: 'Return Energy to Turn header' }).click();
  await expect(energy).toHaveCount(0);
  await expect(docked).toBeVisible();
});

test('starting to edit keeps every panel where the automatic layout had it', async ({ page }) => {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 660, height: 950 }
  ]) {
    await page.setViewportSize(viewport);
    await page.goto(sampleTurn);
    const frame = page.locator('.career-cockpit-frame').last();
    await expect(page.getByRole('button', { name: 'Edit layout', exact: true })).toBeVisible({
      timeout: 15_000
    });
    const positions = () =>
      frame.evaluate((element) => {
        const area = element.getBoundingClientRect();
        const scale = area.width / 1000;
        const panels = [...element.querySelectorAll('[data-training-block]')].map((panel) => {
          const rect = panel.getBoundingClientRect();
          return {
            name: panel.getAttribute('data-training-block'),
            x: Math.round((rect.x - area.x) / scale / 20),
            width: Math.round(rect.width / scale / 20),
            top: (rect.y - area.y) / scale
          };
        });

        return panels.sort((a, b) => String(a.name).localeCompare(String(b.name)));
      });
    const before = await positions();
    await editLayout(page);
    await expect(page.locator('.panel-grid.editing')).toBeVisible();
    const after = await positions();

    expect(after.map(({ top, ...rest }) => rest)).toEqual(before.map(({ top, ...rest }) => rest));
    // Panels get 2% spare height, which adds up toward the bottom.
    for (const [index, panel] of after.entries()) {
      const start = before[index]?.top ?? 0;
      expect(Math.abs(panel.top - start)).toBeLessThan(8 + start * 0.03);
    }
  }
});

test('every hidden panel can be recognized and restored from the sidebar', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(sampleTurn);
  await page.getByRole('button', { name: 'Preview Event' }).click();
  const editor = await editLayout(page);
  const names = ['Footer', 'Goals and pace', 'Events and race previews', 'Training offers'];
  for (const name of names) await hideBlock(page, name);

  await openEditorTab(page, 'Widgets');
  for (const name of names) {
    const card = editor.getByRole('button', { name: `Add ${name}`, exact: true });
    await card.scrollIntoViewIfNeeded();
    // The name takes up one line, so more text comes from the preview.
    await expect.poll(async () => (await card.innerText()).length).toBeGreaterThan(name.length + 8);
  }

  for (const name of names) {
    await addBlock(page, name);
    await expect(page.getByRole('button', { name: `Move ${name}`, exact: true })).toBeVisible();
  }
});

test('trainings side by side keep one height', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto(sampleTurn);
  await editLayout(page);
  for (const name of ['Training offers', 'Support deck']) await hideBlock(page, name);
  const names = ['Speed', 'Stamina', 'Power', 'Guts', 'Wit'];
  for (const name of names) await addBlock(page, `${name} training`);
  const blocks = names.map((name) => page.locator(`[data-training-block="offer${name}"]`));
  const boxes = () => Promise.all(blocks.map(gridBox));
  const row = await boxes();
  expect(new Set(row.map(({ y }) => y)).size).toBe(1);
  expect(new Set(row.map(({ height }) => height)).size).toBe(1);

  // Nothing in a card is cut off, whichever one has the most to show.
  for (const block of blocks) {
    const cut = await block
      .locator('.offer-col')
      .evaluate((card) => card.scrollHeight - card.clientHeight);
    expect(cut).toBeLessThanOrEqual(1);
  }

  await page.getByRole('button', { name: 'Resize Power training', exact: true }).press('ArrowDown');
  const taller = (row[0]?.height ?? 0) + 1;
  await expect
    .poll(async () => (await boxes()).map(({ height }) => height))
    .toEqual(names.map(() => taller));

  // A longer label makes every card taller, and a shorter one brings the row back.
  await selectBlock(page, 'Power training');
  await openPosition(page);
  await hudEditor(page).getByRole('button', { name: 'Fit height' }).click();
  const fitted = (await boxes())[0]?.height ?? 0;
  const fullName = hudEditor(page).getByRole('checkbox', { name: 'Full name' });
  await fullName.check();
  await expect.poll(async () => (await boxes())[0]?.height).toBeGreaterThan(fitted);
  expect(new Set((await boxes()).map(({ height }) => height)).size).toBe(1);
  await fullName.uncheck();
  await expect
    .poll(async () => (await boxes()).map(({ height }) => height))
    .toEqual(names.map(() => fitted));

  // Pulled out of the row and dropped a little off, the card snaps back into line.
  const wit = page.getByRole('button', { name: 'Move Wit training', exact: true });
  for (let step = 0; step < 5; step++) await wit.press('Shift+ArrowRight');
  await selectBlock(page, 'Wit training');
  await setPosition(page, { Height: fitted + 20 });
  expect((await boxes()).map(({ height }) => height)).toEqual([
    ...Array(4).fill(fitted),
    fitted + 20
  ]);
  const from = await wit.boundingBox();
  const guts = await blocks[3]?.boundingBox();
  if (!from || !guts) throw new Error('Missing training card');
  await page.mouse.move(from.x + 40, from.y + 60);
  await page.mouse.down();
  await page.mouse.move(guts.x + guts.width + 47, guts.y + 66, { steps: 8 });
  await page.mouse.up();
  await expect.poll(boxes).toEqual(row.map((box) => ({ ...box, height: fitted })));
});

test('any block can be styled and positioned by numbers', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(sampleTurn);
  const deck = page.locator('[data-training-block="deck"]');
  const editor = await editLayout(page);
  await selectBlock(page, 'Support deck');
  await editor.getByLabel('Background', { exact: true }).fill('#102030');
  await editor.getByRole('slider', { name: 'Corners' }).press('End');
  await editor.getByRole('slider', { name: 'Opacity' }).press('Home');
  await editor.getByLabel('Text', { exact: true }).fill('#ffee00');
  await expect(deck).toHaveCSS('border-radius', '32px');
  await setPosition(page, { Top: 3, Width: 80 });
  await finishEditing(page);
  await page.reload();

  await expect(deck).toHaveAttribute('data-grid-y', '2', { timeout: 15_000 });
  await expect(deck).toHaveAttribute('data-grid-w', '80');
  await expect(deck).toHaveCSS('color', 'rgb(255, 238, 0)');
  await expect(deck).toHaveCSS('border-radius', '32px');
});

for (const width of [560, 660, 760]) {
  test(`training and support cards show in full in a saved layout at ${width}px`, async ({
    page
  }) => {
    const displayKey = 'uma:companion-training-display-v1';
    await page.setViewportSize({ width, height: 900 });
    await page.goto(sampleTurn);
    await page.evaluate(
      (key) =>
        localStorage.setItem(key, JSON.stringify({ hud: { training: 'tiles', deck: 'strip' } })),
      displayKey
    );
    await page.reload();
    await editLayout(page);
    await page.getByRole('button', { name: 'Move Footer', exact: true }).press('ArrowDown');
    await finishEditing(page);

    // The layout was saved on a turn with shorter training offers.
    const savedRows = await page.evaluate((key) => {
      const display = JSON.parse(localStorage.getItem(key) ?? '{}');
      display.grids.tall.training.h -= 10;
      localStorage.setItem(key, JSON.stringify(display));
      return display.grids.tall.training.h;
    }, displayKey);
    await page.reload();

    const training = page.locator('[data-training-block="training"]');
    await expect
      .poll(async () => Number(await training.getAttribute('data-grid-h')))
      .toBeGreaterThan(savedRows);

    const offers = training.locator('.offer-col');
    await expect(offers).toHaveCount(5);
    const actions = await training.locator('.training-action-shards').boundingBox();
    for (const footer of await offers.locator('.tile-foot').all()) {
      const box = await footer.boundingBox();
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual((actions?.y ?? 0) + 1);
    }

    const deck = page.locator('[data-training-block="deck"]');
    const deckBox = await deck.boundingBox();
    const trainingBox = await training.boundingBox();
    expect(deckBox?.y).toBeGreaterThanOrEqual(
      (trainingBox?.y ?? 0) + (trainingBox?.height ?? 0) - 1
    );

    // Friend cards have five chain steps, and the sample deck has none.
    const chains = await deck.locator('.deck-list .deck-row').evaluateAll((cards) =>
      cards.map((card) => {
        const chain = card.querySelector('.chain-pips');
        while (chain?.lastElementChild && chain.childElementCount < 5) {
          chain.append(chain.lastElementChild.cloneNode(true));
        }

        const step = (chain?.lastElementChild ?? card).getBoundingClientRect();
        return { spill: step.right - card.getBoundingClientRect().right, width: step.width };
      })
    );
    expect(chains).toHaveLength(6);
    for (const { spill, width: stepWidth } of chains) {
      expect(spill).toBeLessThanOrEqual(0);
      expect(stepWidth).toBeGreaterThanOrEqual(6);
      expect(stepWidth).toBeLessThanOrEqual(12);
    }
  });
}
