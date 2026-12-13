import { expect, test, type Locator, type Page } from '@playwright/test';
import { mockAdvertising, mockGameArt, mockResources } from './fixtures/api';

const sampleTurn = '/companion/career?sample=1';

async function openVisibility(page: Page) {
  await page.getByRole('button', { name: 'Edit layout', exact: true }).click();
  await page.getByRole('button', { name: 'Visibility', exact: true }).click();

  const dialog = page.getByRole('dialog', { name: 'Customize training' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('tab', { name: 'Layout' })).toHaveCount(0);

  return dialog;
}

async function saveVisibility(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Customize training' });
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
}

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

async function expectSeparatePanels(page: Page) {
  const panels = await page.locator('[data-training-block]').evaluateAll((blocks) =>
    blocks.map((block) => {
      const { left, top, right, bottom } = block.getBoundingClientRect();
      return { name: block.getAttribute('data-training-block'), left, top, right, bottom };
    })
  );

  expect(panels.length).toBeGreaterThan(1);
  for (const [index, panel] of panels.entries()) {
    for (const other of panels.slice(index + 1)) {
      const width = Math.min(panel.right, other.right) - Math.max(panel.left, other.left);
      const height = Math.min(panel.bottom, other.bottom) - Math.max(panel.top, other.top);
      expect(Math.min(width, height), panel.name + ' overlaps ' + other.name).toBeLessThanOrEqual(
        1
      );
    }
  }
}

test.beforeEach(async ({ page }) => {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
});

test('Edit layout beside Tools previews hidden panels until Done or Cancel', async ({ page }) => {
  await page.goto(sampleTurn);
  const actions = page.locator('.hero-actions');
  const edit = actions.getByRole('button', { name: 'Edit layout', exact: true });
  const timeline = page.getByRole('region', { name: 'Scenario timeline and turn log' });
  const planner = page.getByRole('region', { name: 'Skill hints and SP planner' });
  const hideTimeline = page.getByRole('button', { name: 'Hide Timeline', exact: true });
  await expect(edit).toBeInViewport({ timeout: 15_000 });
  await expect(actions.getByRole('button', { name: /tools/i })).toBeVisible();
  await expect(hideTimeline).toBeHidden();

  await edit.click();
  await hideTimeline.click();
  await expect(timeline).toBeHidden();
  await page.getByRole('button', { name: 'Visibility', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Customize training' });
  await expect(dialog.getByRole('checkbox', { name: 'Timeline' })).not.toBeChecked();
  await dialog.getByRole('checkbox', { name: 'Skill planner' }).uncheck();
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(dialog).toBeHidden();
  await expect(planner).toBeHidden();

  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(timeline).toBeVisible();
  await expect(planner).toBeVisible();
  await expect(hideTimeline).toBeHidden();

  await edit.click();
  await hideTimeline.click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.reload();
  await expect(planner).toBeVisible();
  await expect(timeline).toBeHidden();
});

test('Matrix and Cards share the EV score and energy change choices', async ({ page }) => {
  await page.goto(sampleTurn);
  const offers = page.getByRole('region', { name: 'Training offers' });
  const score = offers.getByRole('rowheader', { name: 'EV', exact: true });
  const energy = offers.getByRole('rowheader', { name: 'Energy', exact: true });
  await expect(score).toBeVisible({ timeout: 15_000 });
  await expect(energy).toBeVisible();

  const dialog = await openVisibility(page);
  const showScore = dialog.getByRole('checkbox', { name: 'EV score' });
  const showEnergy = dialog.getByRole('checkbox', { name: 'Energy change' });
  await showScore.uncheck();
  await showEnergy.uncheck();
  await saveVisibility(page);

  await expect(offers.getByRole('table')).toBeVisible();
  await expect(score).toBeHidden();
  await expect(energy).toBeHidden();

  await offers.getByRole('radio', { name: 'Cards' }).click();
  const cards = offers.getByRole('group', { name: 'Facility training offers' });
  await expect(cards.getByRole('button').first()).toBeVisible();
  await expect(cards.getByText('EV', { exact: true })).toHaveCount(0);
  await expect(cards.locator('.tile-energy')).toHaveCount(0);

  await openVisibility(page);
  await showScore.check();
  await showEnergy.check();
  await saveVisibility(page);
  await expect(cards.getByText('EV', { exact: true }).first()).toBeVisible();
  await expect(cards.locator('.tile-energy').first()).toBeVisible();

  await offers.getByRole('radio', { name: 'Matrix' }).click();
  await expect(score).toBeVisible();
  await expect(energy).toBeVisible();
});

test('Escape closes Visibility before it discards a pending keyboard move', async ({ page }) => {
  await page.goto(sampleTurn);
  const edit = page.getByRole('button', { name: 'Edit layout', exact: true });
  const timeline = page.locator('[data-training-block="timeline"]');
  await edit.click();
  const initial = await gridBox(timeline);
  const moved = { ...initial, y: initial.y + 1 };
  await timeline.getByRole('button', { name: 'Move Timeline', exact: true }).press('ArrowDown');
  expect(await gridBox(timeline)).toEqual(moved);

  const visibility = page.getByRole('button', { name: 'Visibility', exact: true });
  await visibility.click();
  const dialog = page.getByRole('dialog', { name: 'Customize training' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(visibility).toBeVisible();
  expect(await gridBox(timeline)).toEqual(moved);

  await page.keyboard.press('Escape');
  await expect(edit).toBeVisible();
  await expect(timeline).toBeVisible();
  await expect(timeline).not.toHaveAttribute('data-grid-y');
});

test('Settings can restore hidden training offers on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(sampleTurn);
  const offers = page.getByRole('region', { name: 'Training offers' });
  const deck = page.getByRole('region', { name: /Support deck, bonds/ });
  await expect(offers).toBeVisible({ timeout: 15_000 });
  await expect(deck).toBeVisible();

  await page.getByRole('button', { name: 'Edit layout', exact: true }).click();
  await page.getByRole('button', { name: 'Hide Training offers', exact: true }).click();
  await page.getByRole('button', { name: 'Hide Support deck', exact: true }).click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(offers).toBeHidden();
  await expect(deck).toBeHidden();

  await page.goto('/companion/settings');
  await page.getByRole('button', { name: 'Customize training' }).click();
  const dialog = page.getByRole('dialog', { name: 'Customize training' });
  const showOffers = dialog.getByRole('checkbox', { name: 'Training offers' });
  const showDeck = dialog.getByRole('checkbox', { name: 'Support deck' });
  const apply = dialog.getByRole('button', { name: 'Apply' });
  await expect(dialog.getByRole('tab', { name: 'Layout' })).toBeVisible();
  await expect(dialog).toBeInViewport({ ratio: 0.99 });
  const overflow = await dialog
    .locator('.dialog-panel > .content')
    .evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await expect(apply).toBeInViewport();

  await expect(showOffers).not.toBeChecked();
  await expect(showDeck).not.toBeChecked();
  await showOffers.check();
  await apply.click();
  await page.goto(sampleTurn);
  await expect(offers).toBeVisible();
  await expect(deck).toBeHidden();
});

test('a minimal display keeps the current turn and a way to restore every panel', async ({
  page
}) => {
  await page.goto(sampleTurn);
  const turn = page.locator('.hero-turn-tag');
  const currentTurn = await turn.innerText();
  const dialog = await openVisibility(page);

  for (const group of ['Career Helper', 'Turn header', 'Footer']) {
    const section = dialog.getByRole('group', { name: group, exact: true });
    for (const option of await section.getByRole('checkbox').all()) {
      await option.uncheck();
    }
  }

  await saveVisibility(page);
  await expect(turn).toHaveText(currentTurn);
  await expect(page.locator('[data-training-block]')).toHaveCount(1);
  await expect(page.locator('[data-training-block]')).toHaveAttribute(
    'data-training-block',
    'header'
  );
  await expect(page.getByRole('button', { name: 'Preview Event' })).toBeHidden();

  await openVisibility(page);
  await dialog.getByRole('button', { name: 'Reset defaults' }).click();
  await saveVisibility(page);
  await expect(page.getByRole('region', { name: 'Training offers' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Preview Event' })).toBeVisible();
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
  await dragDown(move);
  const moved = await gridBox(training);
  expect(moved.y).toBeGreaterThan(original.y);
  expect(moved).toEqual({ ...original, y: moved.y });

  await dragDown(resize);
  const resized = await gridBox(training);
  expect(resized.height).toBeGreaterThan(moved.height);
  expect(resized).toEqual({ ...moved, height: resized.height });
  await expectSeparatePanels(page);

  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(move).toBeHidden();
  await expect(resize).toBeHidden();
  expect(await gridBox(training)).toEqual(resized);

  await page.reload();
  await expect(training).toBeVisible({ timeout: 15_000 });
  expect(await gridBox(training)).toEqual(resized);
  await expectSeparatePanels(page);

  const dialog = await openVisibility(page);
  await dialog.getByRole('button', { name: 'Reset defaults' }).click();
  await saveVisibility(page);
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

  await move.press('ArrowRight');
  await move.press('ArrowDown');
  const moved = { ...resized, x: resized.x + 1, y: resized.y + 1 };
  expect(await gridBox(timeline)).toEqual(moved);
  const after = await relativePosition();
  expect(after.x).toBeGreaterThan(before.x);
  expect(after.y).toBeGreaterThan(before.y);
  expect(after.width).toBeLessThan(before.width);
  expect(after.height).toBeGreaterThan(before.height);
  await expectSeparatePanels(page);

  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('button', { name: 'Edit layout', exact: true }).click();
  await resize.press('ArrowDown');
  expect(await gridBox(timeline)).toEqual({ ...moved, height: moved.height + 1 });
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await gridBox(timeline)).toEqual(moved);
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

test('dragging the support deck upward floats over other panels until release', async ({
  page
}) => {
  await page.goto(sampleTurn);
  await page.getByRole('button', { name: 'Edit layout', exact: true }).click();
  const deck = page.locator('[data-training-block="deck"]');
  const handle = deck.getByRole('button', { name: 'Move Support deck', exact: true });
  const drop = page.locator('[data-grid-drop]');
  const original = await gridBox(deck);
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
  await expectSeparatePanels(page);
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
