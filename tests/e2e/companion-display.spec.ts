import { expect, test, type Page } from '@playwright/test';
import { mockAdvertising, mockGameArt, mockResources } from './fixtures/api';

const sampleTurn = '/companion/career?sample=1';

async function openTrainingOptions(page: Page) {
  const name = 'Customize training';
  await page.getByRole('button', { name, exact: true }).click();

  const dialog = page.getByRole('dialog', { name });
  await expect(dialog).toBeVisible();

  return dialog;
}

test.beforeEach(async ({ page }) => {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
});

test('panel choices survive reload and resetting defaults requires Apply', async ({ page }) => {
  await page.goto(sampleTurn);
  const timeline = page.getByRole('region', { name: 'Scenario timeline and turn log' });
  const planner = page.getByRole('region', { name: 'Skill hints and SP planner' });
  await expect(timeline).toBeVisible({ timeout: 15_000 });
  await expect(planner).toBeVisible();

  const dialog = await openTrainingOptions(page);
  const showTimeline = dialog.getByRole('checkbox', { name: 'Timeline' });
  const showPlanner = dialog.getByRole('checkbox', { name: 'Skill planner' });
  const apply = dialog.getByRole('button', { name: 'Apply' });
  const reset = dialog.getByRole('button', { name: 'Reset defaults' });

  await showTimeline.uncheck();
  await showPlanner.uncheck();
  await apply.click();
  await expect(dialog).toBeHidden();
  await expect(timeline).toBeHidden();
  await expect(planner).toBeHidden();

  await page.reload();
  await expect(page.getByRole('region', { name: 'Training offers' })).toBeVisible();
  await expect(timeline).toBeHidden();
  await expect(planner).toBeHidden();

  await openTrainingOptions(page);
  await reset.click();
  await expect(showTimeline).toBeChecked();
  await expect(showPlanner).toBeChecked();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(timeline).toBeHidden();
  await expect(planner).toBeHidden();

  await openTrainingOptions(page);
  await expect(showTimeline).not.toBeChecked();
  await reset.click();
  await apply.click();
  await page.reload();
  await expect(timeline).toBeVisible();
  await expect(planner).toBeVisible();
});

test('Matrix and Cards share the EV score and energy change choices', async ({ page }) => {
  await page.goto(sampleTurn);
  const offers = page.getByRole('region', { name: 'Training offers' });
  const score = offers.getByRole('rowheader', { name: 'EV', exact: true });
  const energy = offers.getByRole('rowheader', { name: 'Energy', exact: true });
  await expect(score).toBeVisible({ timeout: 15_000 });
  await expect(energy).toBeVisible();

  const dialog = await openTrainingOptions(page);
  const showScore = dialog.getByRole('checkbox', { name: 'EV score' });
  const showEnergy = dialog.getByRole('checkbox', { name: 'Energy change' });
  const apply = dialog.getByRole('button', { name: 'Apply' });
  await showScore.uncheck();
  await showEnergy.uncheck();
  await apply.click();

  await expect(offers.getByRole('table')).toBeVisible();
  await expect(score).toBeHidden();
  await expect(energy).toBeHidden();

  await offers.getByRole('radio', { name: 'Cards' }).click();
  const cards = offers.getByRole('group', { name: 'Facility training offers' });
  await expect(cards.getByRole('button').first()).toBeVisible();
  await expect(cards.getByText('EV', { exact: true })).toHaveCount(0);
  await expect(cards.locator('.tile-energy')).toHaveCount(0);

  await openTrainingOptions(page);
  await showScore.check();
  await showEnergy.check();
  await apply.click();
  await expect(cards.getByText('EV', { exact: true }).first()).toBeVisible();
  await expect(cards.locator('.tile-energy').first()).toBeVisible();

  await offers.getByRole('radio', { name: 'Matrix' }).click();
  await expect(score).toBeVisible();
  await expect(energy).toBeVisible();
});

test('Settings can restore hidden training offers on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(sampleTurn);
  const offers = page.getByRole('region', { name: 'Training offers' });
  const deck = page.getByRole('region', { name: /Support deck, bonds/ });
  await expect(offers).toBeVisible({ timeout: 15_000 });
  await expect(deck).toBeVisible();

  const dialog = await openTrainingOptions(page);
  const showOffers = dialog.getByRole('checkbox', { name: 'Training offers' });
  const showDeck = dialog.getByRole('checkbox', { name: 'Support deck' });
  const apply = dialog.getByRole('button', { name: 'Apply' });
  await showOffers.uncheck();
  await showDeck.uncheck();
  await apply.click();
  await expect(dialog).toBeHidden();
  await expect(offers).toBeHidden();
  await expect(deck).toBeHidden();

  await page.goto('/companion/settings');
  await openTrainingOptions(page);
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
  const dialog = await openTrainingOptions(page);
  const apply = dialog.getByRole('button', { name: 'Apply' });
  const turn = page.locator('.hero-turn-tag');
  const currentTurn = await turn.innerText();

  for (const group of ['Career Helper', 'Turn header', 'Footer']) {
    const section = dialog.getByRole('group', { name: group, exact: true });
    for (const option of await section.getByRole('checkbox').all()) {
      await option.uncheck();
    }
  }

  await apply.click();
  await expect(dialog).toBeHidden();
  await expect(turn).toHaveText(currentTurn);
  await expect(page.locator('[data-training-block]')).toHaveCount(1);
  await expect(page.locator('[data-training-block]')).toHaveAttribute(
    'data-training-block',
    'header'
  );
  await expect(page.getByRole('button', { name: 'Preview Event' })).toBeHidden();

  await openTrainingOptions(page);
  await dialog.getByRole('button', { name: 'Reset defaults' }).click();
  await apply.click();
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

  const dialog = await openTrainingOptions(page);
  await dialog.getByRole('tab', { name: 'Layout' }).click();
  const order = dialog.getByRole('list', { name: 'Training panel order' });
  const handleCenter = (name: string) =>
    order.getByRole('button', { name, exact: true }).evaluate((button) => {
      const { x, y, width, height } = button.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    });

  const start = await handleCenter('Move Training offers');
  const end = await handleCenter('Move Skill planner');
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 12 });
  await page.mouse.up();
  await dialog.getByRole('button', { name: 'Apply' }).click();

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
  await openTrainingOptions(page);
  await dialog.getByRole('button', { name: 'Reset defaults' }).click();
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect.poll(panelOrder).toEqual(original);
});

test('ArrowDown moves the support deck after Scenario on wide and narrow layouts', async ({
  page
}) => {
  await page.goto(sampleTurn);
  const deck = page.locator('[data-training-block="deck"]');
  const scenario = page.locator('[data-training-block="scenario"]');
  await expect(deck).toBeVisible({ timeout: 15_000 });

  const dialog = await openTrainingOptions(page);
  await dialog.getByRole('tab', { name: 'Layout' }).click();
  const order = dialog.getByRole('list', { name: 'Training panel order' });
  const handle = order.getByRole('button', { name: 'Move Support deck', exact: true });
  await handle.press('ArrowDown');
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(dialog).toBeHidden();

  await expect(scenario).toBeVisible();
  await expect(deck).toBeVisible();
  await expect(scenario.or(deck).first()).toHaveAttribute('data-training-block', 'scenario');
});
