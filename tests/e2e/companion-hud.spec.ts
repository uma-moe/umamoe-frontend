import { expect, test, type Page } from '@playwright/test';
import { mockAdvertising, mockGameArt, mockResources } from './fixtures/api';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function openHud(page: Page) {
  await button(page, 'HUD').click();
  const dialog = page.getByRole('dialog', { name: 'Customize training' });
  await expect(dialog.getByRole('tab', { name: 'HUD' })).toHaveAttribute('aria-selected', 'true');
  return dialog;
}

async function openNumbers(page: Page) {
  const dialog = await openHud(page);
  await dialog.getByRole('tab', { name: 'Numbers' }).click();
  return dialog;
}

test.beforeEach(async ({ page }) => {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
  await page.goto('/companion/career?sample=1');
  await expect(button(page, 'HUD')).toBeVisible({ timeout: 15_000 });
});

test('HUD switches preview across panels and persist without changing the saved grid', async ({
  page
}) => {
  const deck = page.locator('.deck-list');
  const markers = page.locator('.deck-hint-dot, .partner-hint-pill');
  const ranks = page.locator('.stat-cell-right');
  const dialog = await openHud(page);
  const toggle = (name: string) => dialog.getByRole('checkbox', { name, exact: true });
  await toggle('Hint markers').uncheck();
  await toggle('Ranks').uncheck();
  await expect(markers).toHaveCount(0);
  await expect(ranks).toHaveCount(0);
  await button(page, 'Cancel').click();
  await expect(markers.first()).toBeVisible();
  await expect(ranks).toHaveCount(5);

  await openHud(page);
  for (const name of ['Numbers', 'Initials', 'Grid', 'Columns']) {
    await dialog.getByRole('radio', { name, exact: true }).click();
  }
  for (const name of [
    'Rainbow markers',
    'Card art',
    'Bond bars',
    'Spark chances',
    'Learned skills'
  ]) {
    await toggle(name).uncheck();
  }
  await button(page, 'Apply').click();
  await page.reload();

  await expect(deck).toHaveCSS('display', 'grid', { timeout: 15_000 });
  await expect(page.locator('.stat-track, .rainbow-count, .deck-fac-chip.is-rainbow')).toHaveCount(
    0
  );
  await expect(page.locator('.matrix-partner.initials').first()).toBeVisible();
  await expect(
    page.locator('.deck-art-wrap, .deck-meter-flex, .sp-learned-panel, .hint-spark-pct')
  ).toHaveCount(0);
  await expect(page.locator('.hint-skill-list').first()).toHaveCSS('display', 'grid');
  await expect(page.locator('[data-training-block][data-grid-x]')).toHaveCount(0);
  await expect(deck.locator('.deck-hint-dot').first()).toBeVisible();

  await openHud(page);
  await button(page, 'Reset HUD').click();
  await button(page, 'Apply').click();
  await expect(deck).toHaveCSS('display', 'flex');
  await expect(page.locator('.stat-track')).toHaveCount(5);
  await expect(page.locator('.rainbow-count').first()).toHaveText('Rainbow 2');
  await expect(page.locator('.deck-fac-chip.is-rainbow').first()).toBeVisible();
  await expect(
    page.locator('.rainbow-count svg, .matrix-partner svg, .deck-fac-chip svg, .bond-meter svg')
  ).toHaveCount(0);

  await page.getByRole('radio', { name: 'Cards', exact: true }).click();
  await expect(page.locator('.tile-badges .rainbow-count').first()).toHaveText('Rainbow 2');
  await expect(page.locator('.rainbow-count svg, .tile-partner svg')).toHaveCount(0);
});

test('career progress shows the turn and race ticks with milestones and log on demand', async ({
  page
}) => {
  const timeline = page.getByRole('region', { name: 'Scenario timeline and turn log' });
  const progress = timeline.getByRole('progressbar', { name: 'Career progress' });
  await expect(progress).toHaveAttribute('aria-valuenow', '36');
  await expect(progress).toHaveAttribute('aria-valuemax', '78');
  await expect(progress).toHaveAttribute('aria-valuetext', 'Turn 36 of 78');
  await expect(progress).toHaveText('Turn 36/78');

  const milestones = button(page, 'Career milestones');
  const track = milestones.locator('.progress-track');
  const nextRace = track.getByTitle(/Turn 46, Mile Championship/);
  const countdown = track.getByTitle('Next race in 10 turns');
  await expect(nextRace).toBeVisible();
  await expect(countdown).toBeVisible();
  await expect(timeline.getByText('42 turns left')).toBeVisible();
  await expect(timeline.locator('.goal-name')).toHaveText('Mile Championship');
  await expect(timeline.locator('.goal-time')).toHaveText('In 10 turns');
  await expect(timeline.locator('.timeline-years [aria-current] .year-name')).toHaveText('Classic');
  await expect(track.getByTitle(/Summer Camp/)).toHaveCount(2);
  const camp = await track.getByTitle(/Classic Summer Camp/).boundingBox();

  const bar = await track.boundingBox();
  const elapsed = await track.locator('.elapsed').boundingBox();
  const interval = await countdown.boundingBox();
  const marker = await nextRace.boundingBox();
  if (!bar || !elapsed || !interval || !marker || !camp) throw new Error('Missing career progress');

  expect(elapsed.width / bar.width).toBeCloseTo(36 / 78, 2);
  expect(camp.width / bar.width).toBeCloseTo(4 / 78, 2);
  expect(camp.x).toBeCloseTo(elapsed.x + elapsed.width, 0);
  expect(interval.x).toBeCloseTo(elapsed.x + elapsed.width, 0);
  expect(interval.x + interval.width).toBeCloseTo(marker.x + marker.width / 2, 0);
  expect(marker.height).toBeGreaterThan(bar.height);

  await milestones.click();
  const dates = page.getByRole('dialog', { name: 'Career milestones' });
  await expect(dates).toContainText('Classic Summer Camp');
  await expect(dates.getByRole('listitem').filter({ hasText: 'Mile Championship' })).toContainText(
    'Next race'
  );
  await page.keyboard.press('Escape');
  await expect(dates).toBeHidden();

  await button(page, 'Turn log').click();
  const log = page.getByRole('dialog', { name: 'Turn log' });
  await expect(log).toBeInViewport();
  await button(page, 'Close Turn log').click();
  await expect(log).toBeHidden();
});

test('timeline details preview independently and keep the calendar available', async ({ page }) => {
  const timeline = page.locator('.timeline-band');
  const camps = timeline.locator('.event-span');
  const years = timeline.locator('.timeline-years');
  const boundaries = timeline.locator('.year-boundary');
  const dialog = await openHud(page);
  const toggle = (name: string) => dialog.getByRole('checkbox', { name, exact: true });

  const settings = dialog.getByRole('group', { name: 'Timeline', exact: true });
  await expect(settings).toBeVisible();
  await expect(settings.getByRole('radio')).toHaveCount(0);
  await toggle('Year labels').uncheck();
  await expect(boundaries).toHaveCount(0);
  await expect(years).toHaveCount(0);
  await expect(camps).toHaveCount(2);
  await button(page, 'Cancel').click();
  await expect(years).toHaveCount(1);
  await expect(boundaries).toHaveCount(3);

  await openHud(page);
  await toggle('Summer camps').uncheck();
  await toggle('Scenario events').uncheck();
  await toggle('Next goal').uncheck();
  await toggle('Turns left').uncheck();
  await button(page, 'Apply').click();
  await page.reload();

  await expect(boundaries).toHaveCount(3, { timeout: 15_000 });
  await expect(camps).toHaveCount(0);
  await expect(
    timeline.locator('.timeline-goal, .turns-left, .event-marker .scenario')
  ).toHaveCount(0);
  await expect(timeline.getByTitle('Turn 48, Arima Kinen')).toBeVisible();
  await button(page, 'Career milestones').click();
  const calendar = page.getByRole('dialog', { name: 'Career milestones' });
  await expect(calendar).toContainText('Classic Summer Camp');
  await expect(calendar).toContainText('WBC');
});

test('a single support bond can move ahead of its artwork at 400% without moving other values', async ({
  page
}) => {
  const cards = page.locator('.deck-row-btn');
  const first = cards.first().locator('.deck-bond-num');
  const second = cards.nth(1).locator('.row-bond-inline .deck-bond-num');
  const originalSize = await second.evaluate((value) => getComputedStyle(value).fontSize);
  const dialog = await openNumbers(page);
  await dialog.getByRole('combobox', { name: 'Apply to' }).click();
  await dialog.getByRole('option', { name: 'Deck slot 1' }).click();
  await dialog.getByRole('radio', { name: 'First' }).click();
  await dialog.getByRole('slider', { name: 'Number size' }).press('End');
  await button(page, 'Apply').click();
  await page.reload();

  await expect(first).toHaveCSS('font-size', '56px', { timeout: 15_000 });
  await expect(second).toHaveCSS('font-size', originalSize);
  const value = await first.boundingBox();
  const art = await cards.first().locator('.deck-art-wrap').boundingBox();
  if (!value || !art) throw new Error('Missing support card bounds');
  expect(value.x + value.width).toBeLessThanOrEqual(art.x);

  await openNumbers(page);
  await dialog.getByRole('radio', { name: 'Last' }).click();
  await button(page, 'Apply').click();
  await expect(first).toHaveCSS('font-size', '56px');
  await expect(cards.nth(1).locator('.deck-bond-num:last-child')).toBeVisible();
  await openNumbers(page);
  await dialog.getByRole('combobox', { name: 'Apply to' }).click();
  await dialog.getByRole('option', { name: 'Deck slot 1' }).click();
  await button(page, 'Use deck defaults').click();
  await button(page, 'Apply').click();
  await expect(cards.first().locator('.deck-bond-num:last-child')).toHaveCSS(
    'font-size',
    originalSize
  );
});

test('matrix rows and scores can move within their panel', async ({ page }) => {
  const dialog = await openNumbers(page);
  const reading = dialog.getByRole('combobox', { name: 'Reading' });
  await reading.click();
  await dialog.getByRole('option', { name: 'Training matrix' }).click();
  await dialog.getByRole('slider', { name: 'EV size' }).press('End');
  await dialog.getByRole('button', { name: 'Move Total up' }).click();
  await reading.click();
  await dialog.getByRole('option', { name: 'Rating score' }).click();
  await dialog.getByRole('radio', { name: 'Below' }).click();
  await button(page, 'Apply').click();
  await page.reload();

  const rows = page.locator('.matrix-table tbody th');
  await expect(rows.first()).toHaveText('Total', { timeout: 15_000 });
  await expect(rows.nth(1)).toHaveText('EV');
  await expect(page.locator('.rating-head-row')).toHaveCSS('flex-direction', 'column-reverse');
  const size = await page
    .locator('.matrix-table .ev-val')
    .first()
    .evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  expect(size).toBeGreaterThan(24);
});

test('partner counts open from the stat column and the count without changing selection', async ({
  page,
  isMobile
}) => {
  const dialog = await openHud(page);
  await dialog.getByRole('radio', { name: 'Count' }).click();
  await button(page, 'Apply').click();
  const wit = page.locator('.matrix-col-btn').last();
  const trigger = page
    .locator('.partners-cell')
    .last()
    .getByRole('button', { name: /Wit partners/ });
  const roster = page.getByRole('dialog', { name: /Wit partners/ });
  await wit.click();
  await expect(wit).toHaveAttribute('aria-pressed', 'true');
  if (!isMobile) {
    await page.mouse.move(0, 0);
    await expect(roster).toBeHidden();
    await wit.hover();
    await expect(roster.locator('.matrix-partner')).toHaveCount(2);
    await expect(roster).toBeVisible();
    await page.locator('.matrix-col-btn').nth(3).hover();
    await expect(roster).toBeHidden();
    await page.locator('.matrix-table tbody tr').nth(1).locator('td').last().hover();
    await expect(roster).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(roster).toBeHidden();
  }

  await trigger.click();
  await expect(roster).toBeVisible();
  await roster.getByRole('button', { name: /Close/ }).click();
  await expect(roster).toBeHidden();
  await expect(wit).toHaveAttribute('aria-pressed', 'true');
});
