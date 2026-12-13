import { expect, test, type Page } from '@playwright/test';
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
  const first = page.locator('[data-training-block]').first();
  await edit.click();
  await page.getByRole('button', { name: 'Move Timeline', exact: true }).press('ArrowUp');
  await expect(first).toHaveAttribute('data-training-block', 'timeline');

  const visibility = page.getByRole('button', { name: 'Visibility', exact: true });
  await visibility.click();
  const dialog = page.getByRole('dialog', { name: 'Customize training' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(visibility).toBeVisible();
  await expect(first).toHaveAttribute('data-training-block', 'timeline');

  await page.keyboard.press('Escape');
  await expect(edit).toBeVisible();
  await expect(first).toHaveAttribute('data-training-block', 'header');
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

test('dragging Training offers after Skill planner saves the desktop layout until reset', async ({
  page,
  isMobile
}) => {
  test.skip(isMobile, 'Mouse dragging between desktop columns');
  await page.goto(sampleTurn);
  const panels = page.locator('[data-training-block="training"], [data-training-block="skills"]');
  const panelOrder = () =>
    panels.evaluateAll((blocks) =>
      blocks.map((block) => block.getAttribute('data-training-block'))
    );
  const original = ['training', 'skills'];
  const reordered = ['skills', 'training'];
  await expect.poll(panelOrder, { timeout: 15_000 }).toEqual(original);

  await page.getByRole('button', { name: 'Edit layout', exact: true }).click();
  const handleCenter = (name: string) =>
    panels.getByRole('button', { name, exact: true }).evaluate((button) => {
      const { x, y, width, height } = button.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    });

  const start = await handleCenter('Move Training offers');
  const end = await handleCenter('Move Skill planner');
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 12 });
  await page.mouse.up();
  await expect.poll(panelOrder).toEqual(reordered);
  await page.getByRole('button', { name: 'Done', exact: true }).click();

  await expect.poll(panelOrder).toEqual(reordered);
  const [planner, training] = await panels.evaluateAll((blocks) =>
    blocks.map((block) => {
      const { left, top } = block.getBoundingClientRect();
      return { left, top };
    })
  );
  expect(planner.left).toBeLessThan(training.left);
  expect(Math.abs(planner.top - training.top)).toBeLessThanOrEqual(1);

  await page.reload();
  await expect.poll(panelOrder, { timeout: 15_000 }).toEqual(reordered);
  const dialog = await openVisibility(page);
  await dialog.getByRole('button', { name: 'Reset defaults' }).click();
  await saveVisibility(page);
  await expect.poll(panelOrder).toEqual(original);
});

test('ArrowDown moves the support deck after Scenario on wide and narrow layouts', async ({
  page
}) => {
  await page.goto(sampleTurn);
  const deck = page.locator('[data-training-block="deck"]');
  const scenario = page.locator('[data-training-block="scenario"]');
  await expect(deck).toBeVisible({ timeout: 15_000 });

  const handle = deck.getByRole('button', { name: 'Move Support deck', exact: true });
  await expect(handle).toBeHidden();
  await page.getByRole('button', { name: 'Edit layout', exact: true }).click();
  await expect(scenario).toBeVisible();
  await expect(scenario.or(deck).first()).toHaveAttribute('data-training-block', 'deck');
  await handle.press('ArrowDown');
  await expect(scenario.or(deck).first()).toHaveAttribute('data-training-block', 'scenario');
  await page.getByRole('button', { name: 'Done', exact: true }).click();

  await expect(handle).toBeHidden();
  await expect(scenario).toBeVisible();
  await expect(deck).toBeVisible();
  await expect(scenario.or(deck).first()).toHaveAttribute('data-training-block', 'scenario');
});
