import { expect, test, type Locator, type Page } from '@playwright/test';
import { mockAdvertising, mockGameArt, mockResources } from './fixtures/api';
import {
  addBlock,
  editLayout,
  hideBlock,
  hudEditor,
  openEditorTab,
  selectBlock
} from './fixtures/hud-editor';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function openPanel(page: Page, panel: string) {
  await editLayout(page);

  return selectBlock(page, panel);
}

test.beforeEach(async ({ page }) => {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
  await page.goto('/companion/career?sample=1');
  await expect(button(page, 'Edit layout')).toBeVisible({ timeout: 15_000 });
});

test('HUD switches preview across panels and persist without changing the saved grid', async ({
  page
}) => {
  const hud = page.locator('.companion-viewport');
  const deck = hud.locator('.deck-list');
  const markers = hud.locator('.deck-hint-dot');
  const ranks = hud.locator('.stat-cell-right');
  const dialog = await openPanel(page, 'Support deck');
  const toggle = (name: string) => dialog.getByRole('checkbox', { name, exact: true });
  const mode = (name: string) => dialog.getByRole('radio', { name, exact: true });
  await toggle('Hint markers').uncheck();
  await expect(markers).toHaveCount(0);
  await expect(hud.locator('.partner-hint-pill').first()).toBeVisible();
  await selectBlock(page, 'Turn header');
  await toggle('Ranks').uncheck();
  await expect(ranks).toHaveCount(0);
  await button(page, 'Cancel').click();
  await expect(markers.first()).toBeVisible();
  await expect(ranks).toHaveCount(5);

  await openPanel(page, 'Turn header');
  await mode('Numbers').click();
  await selectBlock(page, 'Training offers');
  await mode('Initials').click();
  await toggle('Rainbow markers').uncheck();
  await selectBlock(page, 'Support deck');
  await mode('Grid').click();
  await toggle('Rainbow markers').uncheck();
  await toggle('Card art').uncheck();
  await toggle('Bond bars').uncheck();
  await selectBlock(page, 'Skill planner');
  await mode('Columns').click();
  await toggle('Spark chances').uncheck();
  await toggle('Learned skills').uncheck();
  await button(page, 'Done').click();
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

  await openPanel(page, 'Support deck');
  await button(page, 'Reset Support deck').click();
  await expect(page.locator('.stat-track')).toHaveCount(0);
  for (const name of ['Turn header', 'Training offers', 'Skill planner']) {
    await selectBlock(page, name);
    await button(page, `Reset ${name}`).click();
  }
  await button(page, 'Done').click();
  await expect(deck).toHaveCSS('display', 'flex');
  await expect(page.locator('.stat-track')).toHaveCount(5);
  await expect(page.locator('.rainbow-count').first()).toHaveText('Rainbow 2');
  await expect(page.locator('.deck-fac-chip.is-rainbow').first()).toBeVisible();
  await expect(
    page.locator('.rainbow-count svg, .matrix-partner svg, .deck-fac-chip svg, .bond-meter svg')
  ).toHaveCount(0);

  const offers = await openPanel(page, 'Training offers');
  await offers.getByRole('radio', { name: 'Cards', exact: true }).click();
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
  const dialog = await openPanel(page, 'Timeline');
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

  await openPanel(page, 'Timeline');
  await toggle('Summer camps').uncheck();
  await toggle('Scenario events').uncheck();
  await toggle('Next goal').uncheck();
  await toggle('Turns left').uncheck();
  await button(page, 'Done').click();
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
  const cards = page.locator('[data-training-block="deck"] .deck-row-btn');
  const first = cards.first().locator('.deck-bond-num');
  const second = cards.nth(1).locator('.row-bond-inline .deck-bond-num');
  const originalSize = await second.evaluate((value) => getComputedStyle(value).fontSize);
  const dialog = await openPanel(page, 'Support deck');
  async function pickFirstCard() {
    const card = await cards.first().boundingBox();
    if (!card) throw new Error('Missing support card');

    await page.mouse.click(card.x + card.width / 2, card.y + card.height / 2);
    await expect(dialog.getByRole('heading', { name: 'Kitasan Black' })).toBeVisible();
  }

  await pickFirstCard();
  await dialog.getByRole('radio', { name: 'First' }).click();
  await dialog.getByRole('slider', { name: 'Number size' }).press('End');
  await button(page, 'Done').click();
  await page.reload();

  await expect(first).toHaveCSS('font-size', '56px', { timeout: 15_000 });
  await expect(second).toHaveCSS('font-size', originalSize);
  const value = await first.boundingBox();
  const art = await cards.first().locator('.deck-art-wrap').boundingBox();
  if (!value || !art) throw new Error('Missing support card bounds');
  expect(value.x + value.width).toBeLessThanOrEqual(art.x);

  await openPanel(page, 'Support deck');
  await dialog.getByRole('radio', { name: 'Last' }).click();
  await button(page, 'Done').click();
  await expect(first).toHaveCSS('font-size', '56px');
  await expect(cards.nth(1).locator('.deck-bond-num:last-child')).toBeVisible();
  await openPanel(page, 'Support deck');
  await pickFirstCard();
  await button(page, 'Use deck defaults').click();
  await button(page, 'Done').click();
  await expect(cards.first().locator('.deck-bond-num:last-child')).toHaveCSS(
    'font-size',
    originalSize
  );
});

test('matrix rows and scores can move within their panel', async ({ page }) => {
  const dialog = await openPanel(page, 'Training offers');
  await dialog.getByRole('slider', { name: 'EV size' }).press('End');
  await dialog.getByRole('button', { name: 'Move Total' }).press('ArrowUp');
  await selectBlock(page, 'Turn header');
  await dialog
    .getByRole('group', { name: 'Rating', exact: true })
    .getByRole('radio', { name: 'Below' })
    .click();
  await button(page, 'Done').click();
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

test('dragging a shorter reading over a taller one keeps the preview and drop in sync', async ({
  page
}) => {
  await page.setViewportSize({ width: 1300, height: 1000 });
  const editor = await openPanel(page, 'Training offers');
  const list = editor.getByRole('list', { name: 'Matrix row order' });
  await list.scrollIntoViewIfNeeded();
  const total = await button(page, 'Move Total').boundingBox();
  const evBars = await list.getByRole('checkbox', { name: 'EV score' }).boundingBox();
  if (!total || !evBars) throw new Error('Missing reading controls');

  const x = total.x + total.width / 2;
  await page.mouse.move(x, total.y + total.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, evBars.y + evBars.height / 2, { steps: 6 });
  const preview = await list.evaluate(async (element) => {
    const positions = [];
    for (let frame = 0; frame < 5; frame++) {
      await new Promise(requestAnimationFrame);
      positions.push(element.firstElementChild?.classList.contains('moving'));
    }

    return positions;
  });
  await page.mouse.up();

  expect(preview.every(Boolean)).toBe(true);
  await expect(list.getByRole('listitem').first()).toContainText('Total gain');
  await button(page, 'Move Total').press('ArrowDown');
  await expect(list.getByRole('listitem').first()).toContainText('EV score');
});

test('partner counts open from the stat column and the count without changing selection', async ({
  page,
  isMobile
}) => {
  const dialog = await openPanel(page, 'Training offers');
  await dialog.getByRole('radio', { name: 'Count' }).click();
  await button(page, 'Done').click();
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

test('deck layout and names adapt at the panel width and keep hidden supports identifiable', async ({
  page
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await button(page, 'Edit layout').click();
  await selectBlock(page, 'Support deck');

  const editor = hudEditor(page);
  const deck = page.locator('[data-training-block="deck"] .deck-list');
  const cards = deck.locator('.deck-row-btn');
  const names = deck.locator('.deck-card-name');
  const nameChoice = editor.getByRole('radiogroup', { name: 'Names', exact: true });
  await editor.getByRole('radio', { name: 'Grid', exact: true }).click();
  await editor.getByRole('radio', { name: '6', exact: true }).click();
  await expect(deck.locator('.deck-card-name[data-culled]').first()).toBeHidden();
  await expect.poll(() => deck.locator('.deck-card-name[data-culled]').count()).toBeGreaterThan(0);

  await nameChoice.getByRole('radio', { name: 'Full' }).click();
  await expect(names).toHaveCount(6);
  await expect(names.first()).toHaveCSS('white-space', 'normal');
  await nameChoice.getByRole('radio', { name: 'Hidden' }).click();
  await expect(names).toHaveCount(0);

  await editor.getByRole('radio', { name: 'Strip' }).click();
  await expect(deck).toHaveCSS('grid-auto-flow', 'column');
  await editor.getByRole('checkbox', { name: 'Card art' }).uncheck();
  await expect(cards.first().locator('.deck-slot')).toContainText('1');
  await button(page, 'Done').click();
  await page.reload();
  await expect(cards.first()).toHaveAccessibleName(/Kitasan Black/);
  await expect(cards.first()).toHaveAttribute('title', /Kitasan Black/);
  await expect(names).toHaveCount(0);
});

test('the panel selector previews alternate views and Cancel restores the original training view', async ({
  page
}) => {
  const settings = await openPanel(page, 'Support deck');
  await selectBlock(page, 'Training offers');
  await settings.getByRole('radio', { name: 'Cards', exact: true }).click();
  const offers = page.getByRole('region', { name: 'Training offers' });
  await expect(offers.getByRole('group', { name: 'Facility training offers' })).toBeVisible();
  await expect(settings.getByRole('slider', { name: 'EV size' })).toHaveCount(0);
  await button(page, 'Cancel').click();
  await expect(offers.getByRole('table')).toBeVisible();
});

test('preview shows the timeline without handles and keeps edits in the same draft', async ({
  page
}) => {
  const settings = await openPanel(page, 'Timeline');
  const progress = page.getByRole('progressbar', { name: 'Career progress' });
  const move = button(page, 'Move Timeline');
  await settings.getByRole('checkbox', { name: 'Turns left' }).uncheck();
  await button(page, 'Preview').click();

  await expect(move).toHaveCount(0);
  await expect(settings).toBeHidden();
  await expect(progress).toBeInViewport();
  await expect(page.locator('.companion-viewport .turns-left')).toHaveCount(0);
  await button(page, 'Keep editing').click();
  await expect(move).toBeVisible();
  await expect(settings.getByRole('checkbox', { name: 'Turns left' })).not.toBeChecked();

  await button(page, 'Cancel').click();
  await expect(page.getByText('42 turns left')).toBeVisible();
});

test('projected gains leave training in place at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const header = page.locator('.cockpit-hero');
  const stamina = page.locator('.matrix-col-btn').nth(1);
  await page.evaluate(() => document.fonts.ready);
  await stamina.scrollIntoViewIfNeeded();
  const before = await header.evaluate((el) => el.offsetHeight);
  await stamina.focus();
  await expect(header.locator('.stat-preview').first()).toBeVisible();
  expect(await header.evaluate((el) => el.offsetHeight)).toBe(before);
});

test('split stat numbers have independent sizes and return to the header when grouped', async ({
  page
}) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await button(page, 'Edit layout').click();
  await selectBlock(page, 'Turn header');
  await button(page, 'Split stats').click();
  await selectBlock(page, 'Speed');
  const settings = hudEditor(page);
  await settings.getByRole('slider', { name: 'Number size' }).press('End');
  await settings.getByRole('radio', { name: 'Above' }).click();

  const speed = page.locator('[data-training-block="speed"]');
  await expect(speed.locator('.stat-val.separate')).toHaveCount(1);
  await expect(page.locator('[data-training-block="wit"] .stat-val.separate')).toHaveCount(0);
  await button(page, 'Done').click();
  await page.reload();
  await expect(speed.locator('.stat-val.separate')).toHaveCount(1);

  await openPanel(page, 'Turn header');
  await button(page, 'Group stats').click();
  await expect(speed).toHaveCount(0);
  await expect(page.locator('[data-training-block="header"] .stat-val.separate')).toHaveCount(0);
});

async function expectAlignedControls(controls: Locator) {
  const edges = await controls.evaluateAll((elements) =>
    elements.map((element) => {
      const { top, bottom } = element.getBoundingClientRect();
      return { top: Math.round(top), bottom: Math.round(bottom) };
    })
  );

  expect(edges.length).toBeGreaterThan(1);
  expect(edges[0].bottom).toBeGreaterThan(edges[0].top);
  for (const edge of edges.slice(1)) expect(edge).toEqual(edges[0]);
}

test('the editor keeps its controls level and in reach at every size', async ({ page }) => {
  await page.setViewportSize({ width: 1799, height: 1209 });
  const editor = await openPanel(page, 'Training offers');
  await page.evaluate(() => document.fonts.ready);
  const matrix = editor.getByRole('list', { name: 'Matrix row order' });
  const energy = matrix
    .getByRole('listitem')
    .filter({ has: page.getByRole('slider', { name: 'Energy size' }) });
  await expectAlignedControls(energy.locator('.handle, .checkbox'));

  for (const width of [1799, 660, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(editor).toBeInViewport({ ratio: 0.99 });
    await expectAlignedControls(editor.locator('.save button'));
    await expect(button(page, 'Done')).toBeInViewport();
    const content = editor.locator('.content');
    expect(await content.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  }

  await openEditorTab(page, 'Layouts');
  await expectAlignedControls(editor.locator('form input, form button'));
});

test('large split values keep their label and bar inside the tile', async ({ page }) => {
  await page.setViewportSize({ width: 1799, height: 1209 });
  await button(page, 'Edit layout').click();
  await selectBlock(page, 'Turn header');
  await button(page, 'Split stats').click();
  await selectBlock(page, 'Speed');
  const editor = hudEditor(page);
  const tile = page.locator('[data-training-block="speed"]');
  await editor.getByRole('slider', { name: 'Text size' }).press('Home');
  await editor.getByRole('slider', { name: 'Number size' }).press('End');
  await editor.getByRole('radio', { name: 'Right' }).click();

  for (const position of ['Above', 'Inline', 'Below']) {
    await editor.getByRole('radio', { name: position }).click();
    const fits = await tile.evaluate((el) => {
      const area = el.getBoundingClientRect();
      return Array.from(el.querySelectorAll('.stat-val,.stat-track,.tile-meta .stat-name')).every(
        (node) => {
          const rect = node.getBoundingClientRect();
          return (
            rect.height > 0 &&
            rect.left >= area.left &&
            rect.right <= area.right &&
            rect.top >= area.top &&
            rect.bottom <= area.bottom
          );
        }
      );
    });
    expect(fits).toBe(true);
  }

  await editor.getByRole('checkbox', { name: 'Progress bar' }).uncheck();
  await editor.getByRole('checkbox', { name: 'Full name' }).uncheck();
  await button(page, 'Done').click();
  await page.reload();
  await expect(tile.locator('.stat-val')).toHaveText('782');
  await expect(tile.locator('.stat-track,.tile-meta .stat-name')).toHaveCount(0);
  await expect(page.locator('[data-training-block="wit"] .stat-track')).toBeVisible();
});

test('stats and trainings can show an icon, a short name, a full name or all of them', async ({
  page
}) => {
  await page.setViewportSize({ width: 1799, height: 1209 });
  const editor = await openPanel(page, 'Training offers');
  const column = page.locator('[data-training-block="training"] [data-part="offerSpeed"]');
  const icon = editor.getByRole('checkbox', { name: 'Icon', exact: true });
  const short = editor.getByRole('checkbox', { name: 'Short name' });
  const full = editor.getByRole('checkbox', { name: 'Full name' });
  await expect(column.locator('.offer-name')).toHaveText('SPD');
  await full.check();
  await expect(column.locator('.matrix-col-head')).toContainText(/SPD.*Speed/);
  await short.uncheck();
  await expect(column.locator('.offer-name')).toHaveText('Speed');
  await full.uncheck();
  await expect(column.locator('.offer-name')).toHaveCount(0);
  await expect(column.locator('.matrix-col-head img')).toBeVisible();
  await expect(icon).toBeDisabled();
  // The icons in the stat split are a separate choice.
  await expect(page.locator('.matrix-stat-chip img').first()).toBeVisible();

  await addBlock(page, 'Speed training');
  const card = page.locator('[data-training-block="offerSpeed"]');
  await expect(card.locator('.tile-primary img')).toBeVisible();
  await expect(card.locator('.offer-name')).toHaveCount(0);

  await addBlock(page, 'Stamina');
  await selectBlock(page, 'Stamina');
  await short.check();
  await full.uncheck();
  const stamina = page.locator('[data-training-block="stamina"]');
  await expect(stamina.locator('.tile-meta .stat-name')).toHaveText('STA');
  await addBlock(page, 'Wit');
  await selectBlock(page, 'Stamina');
  await editor.getByRole('button', { name: 'Use for all stats' }).click();
  await expect(page.locator('[data-training-block="wit"] .tile-meta .stat-name')).toHaveText('WIT');

  await selectBlock(page, 'Turn header');
  await full.check();
  const grouped = page.locator('[data-training-block="header"] [data-stat="speed"] .stat-name');
  await expect(grouped).toHaveText(/SPD\s*Speed/);
  await button(page, 'Done').click();
  await page.reload();
  await expect(grouped).toHaveText(/SPD\s*Speed/, { timeout: 15_000 });
  await expect(stamina.locator('.tile-meta .stat-name')).toHaveText('STA');
});

test('skill list spacing, groups and schedule columns can be changed independently', async ({
  page
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const editor = await openPanel(page, 'Skill planner');
  const hint = page.locator('.hint-skill-row').first();
  const original = await hint.evaluate((el) => el.offsetHeight);
  const spacing = editor.getByRole('slider', { name: 'Row spacing' });
  await spacing.press('End');
  expect(await hint.evaluate((el) => el.offsetHeight)).toBeGreaterThan(original);
  await spacing.press('Home');
  expect(await hint.evaluate((el) => el.offsetHeight)).toBeLessThan(original);
  await editor.getByRole('slider', { name: 'Group spacing' }).press('End');
  await selectBlock(page, 'Goals and pace');

  const grades = page.locator('.race-apts');
  await expect(grades.first()).toContainText('Dst');
  await expect(grades.first()).toContainText('Srf');
  await editor.getByRole('checkbox', { name: 'Aptitudes' }).uncheck();
  await expect(grades).toHaveCount(0);
  await button(page, 'Done').click();
  await page.reload();
  await expect(hint).toBeVisible();
  await expect(grades).toHaveCount(0);
  expect(await hint.evaluate((el) => el.offsetHeight)).toBeLessThan(original);
});

test('switching layouts keeps the changes of both and Cancel discards a deletion', async ({
  page
}) => {
  const timeline = page.locator('[data-training-block="timeline"]');
  const editor = hudEditor(page);
  await editLayout(page);
  await openEditorTab(page, 'Layouts');
  await button(page, 'Duplicate layout').click();
  const name = editor.getByRole('textbox', { name: 'Layout name' });
  await expect(name).toHaveValue('My layout 2');
  await name.fill('Compact');
  await name.press('Enter');
  await hideBlock(page, 'Timeline');
  await button(page, 'Done').click();
  await page.reload();
  await expect(button(page, 'Edit layout')).toBeVisible();
  await expect(timeline).toBeHidden();

  await button(page, 'Switch layout').click();
  await page.getByRole('menuitemradio', { name: 'My layout' }).click();
  await expect(timeline).toBeVisible();
  await editLayout(page);
  await openEditorTab(page, 'Layouts');
  await button(page, 'Delete Compact').click();
  await button(page, 'Cancel').click();
  await editLayout(page);
  await openEditorTab(page, 'Layouts');
  await button(page, 'Switch to Compact').click();
  await expect(timeline).toBeHidden();
});

test('undo and redo step through templates and settings', async ({ page }) => {
  const deck = page.locator('[data-training-block="deck"]');
  await editLayout(page);
  await openEditorTab(page, 'Layouts');
  await expect(button(page, 'Undo')).toBeDisabled();
  await button(page, 'Apply Focus').click();
  await expect(deck).toHaveCount(0);
  await button(page, 'Undo').click();
  await expect(deck).toBeVisible();
  await page.keyboard.press('Control+Shift+Z');
  await expect(deck).toHaveCount(0);
  await page.keyboard.press('Control+Z');
  await expect(deck).toBeVisible();
});

test('a copied layout code adds the layout with its look on another device', async ({ page }) => {
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text: string) => sessionStorage.setItem('copied', text) }
    });
  });
  const editor = hudEditor(page);
  const frame = page.locator('.career-cockpit-frame');
  await editLayout(page);
  await openEditorTab(page, 'Look');
  await editor.getByLabel('Speed', { exact: true }).fill('#ff00aa');
  await editor.getByRole('radiogroup', { name: 'Highlights' }).getByText('None').click();
  await openEditorTab(page, 'Layouts');
  await button(page, 'Copy code').click();
  await expect(editor.getByRole('status').last()).toContainText('copied');
  const code = await page.evaluate(() => sessionStorage.getItem('copied'));
  await button(page, 'Cancel').click();
  await expect(frame).toHaveAttribute('data-highlight', 'best');

  await editLayout(page);
  await openEditorTab(page, 'Layouts');
  await editor.getByRole('textbox', { name: 'Layout code' }).fill(code ?? '');
  await button(page, 'Add layout').click();
  await expect(frame).toHaveAttribute('data-highlight', 'none');
  await expect(frame).toHaveCSS('--stat-speed', '#ff00aa');
  await expect(button(page, 'Switch to My layout')).toBeVisible();
  await editor.getByRole('textbox', { name: 'Layout code' }).fill('nonsense');
  await button(page, 'Add layout').click();
  await expect(editor.getByText('This is not a layout code', { exact: false })).toBeVisible();
});

test('enlarged header and matrix numbers stay in their columns on small screens', async ({
  page
}) => {
  await page.evaluate(() => {
    localStorage.setItem(
      'uma:companion-training-display-v1',
      JSON.stringify({
        cards: { header: { size: 135 }, training: { size: 135 } },
        numbers: {
          stat: { size: 250, position: 'end' },
          rating: { size: 250, position: 'start' },
          matrix: { evScore: 250, energy: 250, totalGain: 250 }
        },
        hud: { partners: 'initials' }
      })
    );
  });
  await page.reload();
  await expect(page.locator('.stat-val.separate')).toHaveCount(5);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 390, 660, 1037, 1920]) {
    await page.setViewportSize({ width, height: 1008 });
    const columns = page.locator('.stat-cell,.rating-head-row,.matrix-table td');
    await expect
      .poll(() =>
        columns.evaluateAll((elements) =>
          elements
            .filter((el) => el.scrollWidth > el.clientWidth + 2)
            .map((el) => el.textContent?.trim())
        )
      )
      .toEqual([]);

    const centers = await page
      .locator('.partners-cell')
      .first()
      .locator('.tile-partner-init')
      .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().bottom));
    expect(centers).toHaveLength(2);
    expect(centers[0]).toBeCloseTo(centers[1], 0);
  }
});

test('wrapped skill and scenario headers stay above their content at large text sizes', async ({
  page
}) => {
  await page.setViewportSize({ width: 660, height: 620 });
  await page.evaluate(() =>
    localStorage.setItem('uma:companion-text-v1', JSON.stringify({ size: 20, weight: 'bold' }))
  );
  await page.reload();
  await button(page, 'Edit layout').click();
  await selectBlock(page, 'Support deck');
  await button(page, 'Preview').click();

  for (const selector of ['.sp-head', '.scenario-head', '.utility-head']) {
    const header = page.locator(selector).first();
    await expect(header).toBeVisible();
    await expect
      .poll(() =>
        header.evaluate((el) => {
          const bottom = el.getBoundingClientRect().bottom;
          return [...el.querySelectorAll('button')].every(
            (button) => button.getBoundingClientRect().bottom <= bottom + 1
          );
        })
      )
      .toBe(true);
  }
});

test('live and edit mode keep panel headings and their controls level', async ({ page }) => {
  await page.setViewportSize({ width: 1798, height: 1208 });
  await page.evaluate(() => document.fonts.ready);

  for (const mode of ['live', 'edit']) {
    if (mode === 'edit') await button(page, 'Edit layout').click();

    for (const selector of [
      '.training-head, .sp-head',
      '.sp-head .loop-picker-trigger, .sp-head .segments',
      '.deck-head, .scenario-head, .utility-head',
      '.scenario-head .segments, .utility-head .tabs'
    ]) {
      const row = page.locator(selector);

      await expect
        .poll(
          () =>
            row.evaluateAll((elements) => {
              const bounds = elements.map((element) => element.getBoundingClientRect());
              const tops = bounds.map((rect) => rect.top);
              const bottoms = bounds.map((rect) => rect.bottom);

              return (
                bounds.length > 1 &&
                bounds.every((rect) => rect.height > 0) &&
                Math.max(...tops) - Math.min(...tops) < 1 &&
                Math.max(...bottoms) - Math.min(...bottoms) < 1
              );
            }),
          { message: mode + ' header alignment for ' + selector }
        )
        .toBe(true);
    }
  }
});

test('the race schedule shows one grade and aligned, labeled rewards', async ({ page }) => {
  await page.setViewportSize({ width: 1798, height: 1208 });
  const races = page.locator('.race-rows.today li');
  await expect(races).toHaveCount(3);
  const first = races.first();

  await expect(first).toContainText('+31k fans');
  await expect(first).toContainText('spark available');
  expect((await first.innerText()).match(/G1/g)).toHaveLength(1);
  for (const selector of ['.race-name', '.race-apts', '.reward-sp', '.reward-txt > :last-child']) {
    const edges = await races
      .locator(selector)
      .evaluateAll((cells) => cells.map((cell) => cell.getBoundingClientRect().right));
    expect(edges).toHaveLength(3);
    expect(Math.max(...edges) - Math.min(...edges)).toBeLessThan(1);
  }
});

test('the skill list picker searches and switches lists with management out of the way', async ({
  page
}) => {
  await page.setViewportSize({ width: 1300, height: 1000 });
  const trigger = page.locator('.sp-head .trigger');
  await trigger.click();
  const picker = page.getByRole('dialog', { name: 'Switch active looping skill list' });
  const search = picker.getByRole('searchbox');
  await expect(picker.getByRole('button', { name: 'Import' })).toBeHidden();
  await search.fill('no such list');
  await expect(picker.getByText('No matching lists')).toBeVisible();
  await search.fill('Front');
  await picker.getByRole('button', { name: /^Front,/ }).click();
  await expect(picker).toBeHidden();
  await expect(trigger).toContainText('Front');
  await trigger.click();
  await expect(search).toHaveValue('');
  await expect(picker.getByRole('button', { name: /^Front,/ })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(picker.locator('summary')).toHaveCount(0);
  await search.fill('UMAMOE1.invalid');
  await picker.getByRole('button', { name: 'Import' }).click();
  await expect(picker.getByRole('alert')).toContainText('Invalid list code');
});

test('races stay on one line beside the game and in the three-panel layout', async ({ page }) => {
  for (const width of [1167, 660, 390, 320]) {
    await page.setViewportSize({ width, height: 1209 });
    await page
      .locator('.utility-panel')
      .getByRole('tab', { name: /^Goals/ })
      .click();
    const rows = page.locator('.schedule-block li');
    await expect(rows.first()).toBeVisible();
    await expect
      .poll(
        () =>
          rows.evaluateAll((items) =>
            items.every((row) => {
              const name = row.querySelector('.race-name')?.getBoundingClientRect();
              if (!name || name.width < 24 || row.scrollWidth > row.clientWidth + 1) return false;

              const middle = name.y + name.height / 2;
              return [...row.querySelectorAll('.race-right span, .race-apts, .grade-pill')].every(
                (cell) => {
                  const box = cell.getBoundingClientRect();
                  return !box.width || Math.abs(box.y + box.height / 2 - middle) < 2;
                }
              );
            })
          ),
        String(width)
      )
      .toBe(true);
    if (width === 1167) {
      const first = page.locator('.today .race-name').first();
      await expect
        .poll(() => first.evaluate((el) => el.scrollWidth - el.clientWidth))
        .toBeLessThanOrEqual(1);
      await expect(page.locator('.today .reward-fans').first()).toHaveText('+31k fans');
    }
  }
});

test('skill icons, card portraits and learned skills resize independently and persist', async ({
  page
}) => {
  await page.setViewportSize({ width: 1167, height: 1209 });
  const editor = await openPanel(page, 'Skill planner');
  const dimensions = async () =>
    Promise.all(
      [
        '.hint-skill-row .skill-chip img',
        '.hint-group-head .hint-card-thumb',
        '.sp-learned-grid .skill-chip img'
      ].map((selector) =>
        page
          .locator(selector)
          .first()
          .evaluate((el) => el.clientHeight)
      )
    );
  await expect.poll(dimensions).toEqual([20, 22, 24]);
  await editor.getByRole('slider', { name: 'Skill icons' }).press('End');
  await expect.poll(dimensions).toEqual([36, 22, 24]);
  await editor.getByRole('slider', { name: 'Card portraits' }).press('Home');
  await editor.getByRole('slider', { name: 'Learned icons' }).press('ArrowRight');
  await expect.poll(dimensions).toEqual([36, 14, 25]);
  await button(page, 'Done').click();
  await page.reload();
  await expect.poll(dimensions).toEqual([36, 14, 25]);
});

test('a pasted list can be imported and deleting it requires confirmation', async ({ page }) => {
  const trigger = page.locator('.sp-head .trigger');
  await trigger.click();
  const picker = page.getByRole('dialog', { name: 'Switch active looping skill list' });
  const code =
    'UMAMOE1.' +
    Buffer.from(
      JSON.stringify({ n: 'Test list', s: [201262, 210052], i: [210101], a: [] })
    ).toString('base64url');

  await picker.getByRole('searchbox').fill(code);
  await picker.getByRole('button', { name: 'Import' }).click();
  await expect(trigger).toContainText('Test list');
  await trigger.click();
  await expect(picker.getByRole('status')).toContainText('2 Core');
  await picker.getByRole('button', { name: 'Delete Test list' }).click();
  await picker.getByRole('button', { name: 'Cancel' }).click();
  await expect(trigger).toContainText('Test list');
  await picker.getByRole('button', { name: 'Delete Test list' }).click();
  await picker.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(trigger).toContainText('Pace');
  await expect(picker.getByText('Test list')).toHaveCount(0);
});
