import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { mockActiveCareer } from './fixtures/active-career';
import {
  mockAdvertising,
  mockAffinity,
  mockGameArt,
  mockOwnerProfile,
  mockParentRowProfile,
  mockResources
} from './fixtures/api';

const test = base.extend<{ extraVeterans: number; goal: 'Ace Run' | 'Parent Loop' }>({
  goal: ['Parent Loop', { option: true }],
  extraVeterans: [0, { option: true }]
});

async function expectPickerFits(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

async function expectDialogNearTop(dialog: Locator) {
  await expect(dialog).toBeVisible();
  const top = await dialog.evaluate((element) => element.getBoundingClientRect().top);
  expect(top).toBeGreaterThanOrEqual(0);
  expect(top).toBeLessThanOrEqual(32);
}

test.beforeEach(async ({ page, isMobile, extraVeterans, goal }) => {
  await page.setViewportSize({ width: isMobile ? 320 : 640, height: 840 });
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await mockAffinity(page);
  await mockOwnerProfile(page, []);
  const veterans = await mockParentRowProfile(page);
  const mcQueen = veterans.find((veteran) => veteran.card_id === 101301);
  const oguri = veterans.find((veteran) => veteran.card_id === 100601);
  if (!mcQueen?.factor_info_array || !oguri) throw new Error('Expected McQueen and Oguri Cap');

  Object.assign(mcQueen, { create_time: '2026-03-14T05:30:40Z' });
  Object.assign(oguri, { memo: 'Dirt races' });

  // Both rolled Groundwork. Only Oguri rolled Triumphant Pulse.
  mcQueen.factor_info_array.push({ factor_id: 2016003, level: 3 });
  oguri.factors = [103, 10060103, 2016002];

  for (let index = 0; index < extraVeterans; index++) {
    const id = veterans.length + 1;
    veterans.push({ ...mcQueen, id, member_id: id, trained_chara_id: 900 + id });
  }

  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
  await page.route('**/api/v4/career-plans/**', (route) => {
    const saved = { plan_id: 'parent-loop', visibility: 'private' };
    return route.fulfill({ json: route.request().method() === 'PUT' ? saved : [] });
  });
  await mockActiveCareer()(page);

  await page.goto('/companion/setup');
  await page.getByRole('radio', { name: goal }).click();
  await page.getByRole('radio', { name: 'Front Runner' }).click();
  await page.getByRole('button', { name: 'Continue to plan' }).click();
  await page.getByRole('button', { name: /Pick trainee/i }).click();
  const dialog = page.getByRole('dialog', { name: 'Select Character' });
  await expectDialogNearTop(dialog);
  await dialog.getByRole('searchbox', { name: 'Search characters' }).fill('Special Week');
  await dialog
    .getByRole('radio', { name: /Special Week/ })
    .first()
    .click();
  await page.getByRole('tab', { name: /Parents|Legacies/ }).click();

  const pool = page.getByRole('radiogroup', { name: 'Parent pool' });
  const owned = pool.getByRole('radio', {
    name: new RegExp(`My veterans \\(${veterans.length}\\)`, 'i')
  });
  await expect(owned).toBeChecked();
});

test.describe('long parent lists', () => {
  test.use({ extraVeterans: 2 });

  test('keeps parent and score columns aligned across the Companion dock sizes', async ({
    page
  }) => {
    const list = page.getByRole('list', { name: 'Ranked parents' });
    const rows = list.getByRole('listitem');
    await page.getByRole('button', { name: 'Show all 7 pairs' }).click();
    await expect(rows).toHaveCount(7);

    for (const width of [440, 480, 560, 640, 852, 1190]) {
      await page.setViewportSize({ width, height: 850 });
      await expectPickerFits(page);
      const positions = await rows.evaluateAll((items) =>
        items.map((row) => {
          const [p1, p2] = Array.from(row.querySelectorAll('.parent'), (parent) =>
            parent.getBoundingClientRect()
          );
          const metrics = Array.from(
            row.querySelectorAll('.metrics > span'),
            (metric) => metric.getBoundingClientRect().left
          );
          return {
            aligned: p1.top === p2.top && Math.abs(p1.width - p2.width) < 1,
            fits: row.scrollWidth <= row.clientWidth,
            columns: [p1.left, p2.left, ...metrics]
          };
        })
      );

      for (const row of positions) {
        expect(row.aligned, 'Side-by-side pair at ' + width + 'px').toBe(true);
        expect(row.fits, 'Content fits at ' + width + 'px').toBe(true);
        expect(row.columns).toEqual(positions[0].columns);
      }
    }
  });

  test('shows the leading pairs, expands inline and searches beyond the preview', async ({
    page
  }) => {
    const results = page.getByRole('list', { name: 'Ranked parents' });
    const rows = results.getByRole('listitem');
    const expand = page.getByRole('button', { name: 'Show all 7 pairs' });
    await expect(rows).toHaveCount(5);
    await expect(expand).toHaveAttribute('aria-expanded', 'false');

    await expand.click();
    await expect(rows).toHaveCount(7);
    await expectPickerFits(page);

    await page.getByRole('button', { name: 'Show top 5 pairs' }).click();
    await expect(rows).toHaveCount(5);
    const search = page.getByRole('searchbox', { name: 'Filter parent results' });
    await search.fill('Satono Diamond');
    await expect(rows).toHaveCount(4);
    await expect(expand).toBeHidden();
    await search.clear();
    await expect(rows).toHaveCount(5);
  });
});

test('keeps veteran notes and omits creation dates throughout the parent picker', async ({
  page
}) => {
  const pairName = 'Mejiro McQueen and Oguri Cap';
  const detailsButton = page.getByRole('button', { name: 'Details for ' + pairName });
  const row = page.getByRole('listitem').filter({ has: detailsButton });
  await expect(row).toContainText('Dirt races');
  await expect(row).not.toContainText('2026-03-14');

  await detailsButton.click();
  const details = page.getByRole('dialog', { name: 'Parent details' });
  await expect(details).toContainText('Dirt races');
  await expect(details).not.toContainText('2026-03-14');
  await details.getByRole('button', { name: 'Use pair' }).click();

  const slots = page.getByRole('group', { name: 'Choose parents' });
  await expect(slots).toContainText('Dirt races');
  await expect(slots).not.toContainText('2026-03-14');
  await expectPickerFits(page);
});

test('aligns pinned slots with both parents and places skill changes below the scores', async ({
  page
}) => {
  const pairName = 'Mejiro McQueen and Oguri Cap';
  await page.getByRole('button', { name: 'Use pair, ' + pairName }).click();
  const slots = page.getByRole('group', { name: 'Choose parents' }).locator('.slot');
  const pair = page.getByRole('listitem').filter({
    has: page.getByRole('button', { name: 'In use, ' + pairName })
  });
  await expect(pair).toBeVisible();

  for (const width of [440, 640, 936, 1200]) {
    await page.setViewportSize({ width, height: 900 });
    const pinnedColumns = await slots.evaluateAll((nodes) =>
      nodes.map((node) => node.getBoundingClientRect().left)
    );
    const resultColumns = await pair
      .locator('.parent')
      .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().left));
    expect(resultColumns).toEqual(pinnedColumns);

    const greens = page.locator('.slots .spark--green, [role="listitem"].pinned .spark--green');
    await expect(greens).toHaveCount(2);
    for (const green of await greens.all()) {
      const onSparkLine = await green.evaluate((node) => {
        const row = node.closest('.traits');
        if (!row) return false;
        const firstSpark = row.firstElementChild?.getBoundingClientRect();
        const unique = node.getBoundingClientRect();
        return firstSpark && unique.top < firstSpark.bottom && unique.bottom > firstSpark.top;
      });
      expect(onSparkLine).toBe(true);
    }

    const metricsBottom = await pair
      .locator('.metrics')
      .evaluate((node) => node.getBoundingClientRect().bottom);
    const actionsTop = await pair
      .locator('.actions')
      .evaluate((node) => node.getBoundingClientRect().top);
    expect(actionsTop).toBeGreaterThanOrEqual(metricsBottom);
    await expectPickerFits(page);
  }
});

test('shows skill depth across the lineage for Parent Loop searches', async ({ page }) => {
  const search = page.getByRole('searchbox', { name: 'Filter parent results' });
  const results = page.getByRole('list', { name: 'Ranked parents' }).getByRole('listitem');
  await search.fill('groundwork');

  await expect(results).toHaveCount(3);
  const best = results.first();
  await expect(best.locator('.search-hit')).toContainText('2 of 6 veterans');
  await expect(best.locator('.metrics')).toContainText(/On 2\+ veterans\s*1/);
  await expect(best).toContainText('The matched white spark is on 2 veterans.');
  await expect(best.getByLabel(/^2 occurrences of Groundwork/)).toHaveClass(/matched/);
  await expectPickerFits(page);

  await page.getByRole('button', { name: 'Choose P1' }).click();
  await search.fill('Groundwork');
  await expect(results).toHaveCount(2);
  await expect(results.first().locator('.search-hit')).toContainText('1 of 3 veterans');
  await expectPickerFits(page);
});

test.describe('Ace Run', () => {
  test.use({ goal: 'Ace Run' });

  test('shows per-run proc chance in skill search and parent details', async ({ page }) => {
    const search = page.getByRole('searchbox', { name: 'Filter parent results' });
    await search.fill('Groundwork');
    const row = page.getByRole('listitem').filter({
      has: page.getByRole('button', { name: 'Details for Mejiro McQueen and Oguri Cap' })
    });
    await expect(row.locator('.metrics')).toContainText('Avg proc');
    await expect(row.locator('.search-hit')).toContainText(/\d+\.\d% per run/);
    await expectPickerFits(page);
    await row.getByRole('button', { name: /^Details for/ }).click();
    const details = page.getByRole('dialog', { name: 'Parent details' });
    await expect(details.getByLabel(/^5 star Groundwork, .*%/)).toBeVisible();
    await expectPickerFits(page);
  });
});

test('previews skill sources on multiple pairs without changing the pinned parents', async ({
  page
}) => {
  const rows = page.getByRole('list', { name: 'Ranked parents' }).getByRole('listitem');
  const first = rows.first();
  const second = rows.nth(1);
  const preview = second.getByRole('button', { name: /^Preview / });

  await expect(first.getByRole('button', { name: /^Preview / })).toHaveAttribute(
    'aria-expanded',
    'true'
  );
  await expect(first).toContainText('New sources');
  await expect(first).toContainText('Groundwork');
  await expect(preview).toHaveAttribute('aria-expanded', 'false');
  await expect(second).toContainText('Groundwork');
  await expect(second).toContainText('Missing');
  await preview.click();

  await expect(preview).toHaveAttribute('aria-expanded', 'true');
  await expect(second).toContainText('Missing');
  await expect(first).toContainText('Groundwork');
  await expect(page.getByRole('button', { name: /^Remove P[12]$/ })).toHaveCount(0);
  await expectPickerFits(page);

  const more = second.getByRole('button', { name: /more$/ });
  await more.click();
  await expect(second.getByRole('button', { name: 'Show less' })).toBeVisible();
  await expectPickerFits(page);
});

test('shows matching sparks and compares P1 replacements against a chosen P2', async ({ page }) => {
  const pair = page.getByRole('listitem').filter({
    has: page.getByRole('button', { name: 'Use pair, Mejiro McQueen and Oguri Cap' })
  });
  await expect(pair).toContainText('Groundwork');
  await expect(pair).toContainText('Triumphant Pulse');

  await pair.getByRole('button', { name: 'Keep P2, Oguri Cap' }).click();
  await expect(page.getByRole('button', { name: 'Choose P2' })).toContainText('Oguri Cap');
  await expect(page.getByRole('button', { name: 'Choose P1' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.getByRole('button', { name: 'Use P1, Oguri Cap' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Details for Satono Diamond' }).click();
  const details = page.getByRole('dialog', { name: 'Parent details' });
  await expect(details.getByRole('region', { name: 'P2 lineage' })).toContainText('Oguri Cap');
  await details.getByRole('button', { name: 'Use P1' }).click();

  await expect(page.getByRole('button', { name: 'Choose P1' })).toContainText('Satono Diamond');
  await expect(page.getByRole('button', { name: 'Choose P2' })).toContainText('Oguri Cap');
  await expectPickerFits(page);
});

test('keeps the second parent from details and reopens pair comparison', async ({ page }) => {
  await page.getByRole('button', { name: 'Details for Mejiro McQueen and Oguri Cap' }).click();
  const details = page.getByRole('dialog', { name: 'Parent details' });
  await expectPickerFits(page);
  await details.getByRole('button', { name: 'Keep P2, find P1' }).click();

  const modes = page.getByRole('group', { name: 'Choose parents' });
  await expect(modes.getByRole('button', { name: 'Choose P1' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(modes.getByRole('button', { name: 'Choose P2' })).toContainText('Oguri Cap');
  await modes.getByRole('button', { name: 'Compare pairs' }).click();
  await expect(modes.getByRole('button', { name: 'Compare pairs' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.getByRole('button', { name: /^Use pair,/ }).first()).toBeVisible();
  await expectPickerFits(page);
});

test('inspects a standalone P2 and excludes that character when choosing P1', async ({ page }) => {
  await page.getByRole('button', { name: 'Choose P2' }).click();
  await page.getByRole('button', { name: 'Details for Mejiro McQueen' }).click();

  const details = page.getByRole('dialog', { name: 'Parent details' });
  await expect(details.getByRole('region', { name: 'P2 lineage' })).toBeVisible();
  await expect(details.getByRole('table')).toContainText('1 of 3');
  await details.getByRole('button', { name: 'Use P2' }).click();
  await page.getByRole('button', { name: 'Choose P1' }).click();

  await expect(page.getByRole('button', { name: 'Use P1, Mejiro McQueen' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Use P1, Oguri Cap' })).toBeVisible();
});

test('chooses parents in order and keeps P1 when replacing P2', async ({ page }) => {
  const p1 = page.getByRole('button', { name: 'Choose P1', exact: true });
  const p2 = page.getByRole('button', { name: 'Choose P2', exact: true });
  await p1.click();
  await page.getByRole('button', { name: 'Use P1, Mejiro McQueen' }).click();

  await expect(p1).toContainText('Mejiro McQueen');
  await expect(p2).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Use P2, Mejiro McQueen' })).toHaveCount(0);
  const search = page.getByRole('searchbox', { name: 'Filter parent results' });
  await search.fill('Oguri');
  await expect(page.getByRole('button', { name: 'Use P2, Satono Diamond' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Details for Oguri Cap' }).click();
  await expect(page.getByRole('dialog', { name: 'Parent details' })).toContainText(
    'Mejiro McQueen'
  );
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Use P2, Oguri Cap' }).click();
  await search.clear();
  await expect(p2).toContainText('Oguri Cap');
  await expectPickerFits(page);

  await page.getByRole('button', { name: 'Remove P2', exact: true }).click();
  await expect(p2).not.toContainText('Oguri Cap');
  await page.getByRole('button', { name: 'Use P2, Satono Diamond' }).click();
  await expect(p1).toContainText('Mejiro McQueen');
  await expect(p2).toContainText('Satono Diamond');

  await page.getByRole('button', { name: 'Compare pairs' }).click();
  await expect(page.getByRole('button', { name: /^Use pair,/ }).first()).toBeVisible();
});

test('switches saved spark targets beside the trainee without losing skill whites', async ({
  page
}) => {
  const field = page.getByRole('button', { name: /^(Edit )?Spark targets,/i });
  const editor = page.getByRole('dialog', { name: 'Spark targets' });
  const pair = page.getByRole('listitem').filter({
    has: page.getByRole('button', { name: 'Use pair, Mejiro McQueen and Oguri Cap' })
  });
  const unique = pair.locator('.spark--green').filter({ hasText: 'Triumphant Pulse' });
  await expect(field).toContainText(/\d+ white from skills/);
  await expect(unique).not.toHaveClass(/matched/);
  const initialSummary = await field.innerText();

  await field.click();
  await expectDialogNearTop(editor);
  await editor.getByRole('combobox', { name: 'Add green spark' }).fill('Oguri Cap');
  await editor.getByRole('option', { name: /Triumphant Pulse/ }).click();
  await editor.getByRole('button', { name: 'Speed', exact: true }).click();
  await editor.getByRole('button', { name: 'Save spark preset' }).click();
  await page.getByLabel('Preset name').fill('Mile inheritance');
  await page.getByRole('button', { name: 'Save to library' }).click();
  await editor.getByRole('button', { name: 'Done', exact: true }).click();

  await expect(field).toContainText('Mile inheritance');
  await expect(field).toContainText('1 green');
  await expect(field).toHaveAccessibleName(/Triumphant Pulse/);
  await expect(page.locator('.criteria')).not.toContainText('Triumphant Pulse');
  await expect(unique).toHaveClass(/matched/);
  await expect(pair.locator('.spark--blue.matched').filter({ hasText: 'Spd' })).toHaveCount(2);
  await expectPickerFits(page);

  await field.press('ArrowDown');
  const menu = page.getByRole('menu', { name: 'Spark targets' });
  const preset = menu.getByRole('menuitemradio', { name: /Mile inheritance/ });
  await expect(preset).toBeChecked();
  await menu.getByRole('menuitemradio', { name: /No manual targets/ }).click();

  await expect(unique).not.toHaveClass(/matched/);
  await expect(pair.locator('.spark--blue.matched')).toHaveCount(0);
  await expect(field).toHaveText(initialSummary, { useInnerText: true });
  await field.click();
  await preset.click();
  await expect(unique).toHaveClass(/matched/);
  await expect(editor).toBeHidden();

  await field.click();
  await menu.getByRole('menuitem', { name: 'Customize targets' }).click();
  await expectDialogNearTop(editor);
  await expect(editor.getByRole('group', { name: 'Selected green sparks' })).toContainText(
    'Triumphant Pulse'
  );
});

test('inspects a pair and carries both pins into Career Helper', async ({ page }) => {
  const pair = 'Mejiro McQueen and Oguri Cap';
  await page.getByRole('button', { name: 'Edit spark targets' }).click();
  const targets = page.getByRole('dialog', { name: 'Spark targets' });
  await targets.getByRole('combobox', { name: 'Add green spark' }).fill('Oguri Cap');
  await targets.getByRole('option', { name: /Triumphant Pulse/ }).click();
  await expect(targets.getByRole('group', { name: 'Selected green sparks' })).toContainText(
    'Triumphant Pulse'
  );
  await targets.getByRole('button', { name: 'Done' }).click();

  await page.getByRole('button', { name: 'Details for ' + pair }).click();
  const details = page.getByRole('dialog', { name: 'Parent details' });
  await expectDialogNearTop(details);
  await details.getByRole('heading', { name: /Affinity/ }).click();
  await expect(details.getByText('Between parents')).toBeVisible();
  await expect(details).toContainText('Satono Crown');
  await details.getByRole('radio', { name: 'By source' }).click();
  await expect(details.getByRole('radio', { name: 'By source' })).toBeChecked();
  const first = details.getByRole('region', { name: 'P1 lineage' });
  await first.getByRole('button', { name: 'Satono Crown' }).click();
  await expect(details.getByRole('heading', { name: 'Satono Crown' })).toBeVisible();
  await details.getByRole('button', { name: 'Show all' }).click();
  await expect(details.getByRole('heading', { name: 'Inheritance sparks' })).toBeVisible();
  await expectPickerFits(page);
  await page.keyboard.press('Escape');
  await expect(details).toBeHidden();

  await page.getByRole('button', { name: 'Use pair, ' + pair }).click();
  const green = page.getByRole('button', { name: 'Choose P2' }).locator('.spark--green.matched');
  await expect(green).toHaveText('Triumphant Pulse');
  await expect(green.locator('.star')).toHaveCount(0);
  await page.getByRole('button', { name: 'Save and use career' }).click();
  await expect(page.getByRole('heading', { name: 'Selected parents' })).toBeVisible();
  await page.reload();

  await expect(page.getByRole('heading', { name: 'Selected parents' })).toBeVisible({
    timeout: 15000
  });
  await expect(page.getByText('P1 / Mejiro McQueen', { exact: true })).toBeVisible();
  await expect(page.getByText('P2 / Oguri Cap', { exact: true })).toBeVisible();
  await expect(page.getByText(/Target whites 1\/\d+ \/ Direct uniques 1\/1/)).toBeVisible();
  await expect(page.getByText('Triumphant Pulse', { exact: true })).toBeVisible();
  await expect(page.locator('.spark--green.matched')).toContainText('Triumphant Pulse');
  await expectPickerFits(page);
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Choose P1' })).toContainText('Mejiro McQueen');
});

test('compares each veteran’s stars and keeps the selected sparks when switching layouts', async ({
  page
}) => {
  await page.getByRole('button', { name: 'Details for Mejiro McQueen and Oguri Cap' }).click();
  const details = page.getByRole('dialog', { name: 'Parent details' });
  const table = details.getByRole('table', { name: 'Veterans with each spark' });
  const row = table.getByRole('row').filter({ hasText: 'Groundwork' });

  const portraits = table.locator('thead .art');
  await expect(portraits).toHaveCount(6);
  for (const portrait of await portraits.all()) await expect(portrait).toBeVisible();
  await expect(row).not.toContainText('Mejiro McQueen');
  await expect(row).not.toContainText('Oguri Cap');
  await expect(row).toContainText('2 of 6');
  await expect(row.getByTitle('Mejiro McQueen', { exact: true })).toContainText('3★');
  await expect(row.getByTitle('Oguri Cap', { exact: true })).toContainText('2★');
  await expect(table).not.toContainText('Triumphant Pulse');
  await details.getByRole('radio', { name: 'All sparks' }).click();
  await expect(table).toContainText('Triumphant Pulse');
  await expect(row).toContainText('2 of 6');
  await expectPickerFits(page);

  await details.getByRole('radio', { name: 'Chips' }).click();
  await expect(details.getByLabel(/^2 occurrences of Groundwork/)).toBeVisible();
  await details.getByRole('radio', { name: '★ Stars' }).click();
  await expect(details.getByLabel(/^5 star Groundwork/)).toBeVisible();
  await details.getByRole('checkbox', { name: 'Include P2' }).uncheck();
  await expect(details.getByLabel(/^3 star Groundwork/)).toBeVisible();
  await details.getByRole('radio', { name: 'Table' }).click();
  await expect(row).toContainText('2 of 6');
});

test('targets a rolled unique in place and counts shared white sparks once', async ({ page }) => {
  await page.getByRole('button', { name: 'Details for Mejiro McQueen and Oguri Cap' }).click();
  const details = page.getByRole('dialog', { name: 'Parent details' });
  const oguri = details.getByRole('region', { name: 'P2 lineage' });

  await expect(oguri.getByRole('heading', { name: /Oguri Cap/ })).toBeVisible();
  await expect(details.getByLabel(/^5 star Groundwork/)).toBeVisible();
  await expect(details.getByText(/^Target whites\s*1\/[1-9]\d*$/)).toBeVisible();
  await expect(details).not.toContainText('Uniques');
  const fit = details.getByRole('button', { name: /Build fit/ });
  await fit.click();
  const breakdown = details.getByRole('region', { name: 'Build fit breakdown' });
  await expect(breakdown).not.toContainText('Target uniques on parents');
  await expect(breakdown).toContainText('White spark depth');

  await oguri.getByRole('button', { name: 'Target Triumphant Pulse', exact: true }).click();

  await expect(details).toBeVisible();
  await expect(
    oguri.getByRole('button', { name: 'Remove target Triumphant Pulse' })
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(breakdown).toContainText('Target uniques on parents');
  await expect(details.locator('.target-sparks')).toContainText(/P2.*Triumphant Pulse/);
  await expect(oguri.locator('.spark--green.matched')).toContainText('Triumphant Pulse');
  await expect(details.getByText(/^Target whites\s*1\/[1-9]\d*$/)).toBeVisible();
});

test('recovers from an empty search and keeps one parent from a pair', async ({ page }) => {
  const results = page.getByRole('list', { name: 'Ranked parents' });
  const search = page.getByRole('searchbox', { name: 'Filter parent results' });
  await expect(results.getByRole('listitem')).toHaveCount(3);

  await search.fill('Absent parent');
  await expect(page.getByText('No matching parents.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(search).toHaveValue('');
  await search.fill('Oguri');
  await expect(results.getByRole('listitem')).toHaveCount(2);

  await page.getByRole('button', { name: 'Details for Mejiro McQueen and Oguri Cap' }).click();
  await page.getByRole('button', { name: 'Keep P1, find P2' }).click();
  await expect(page.getByRole('button', { name: 'Choose P1' })).toContainText('Mejiro McQueen');
  await expect(page.getByRole('button', { name: 'Choose P2' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.getByRole('button', { name: 'Use P2, Satono Diamond' })).toBeVisible();
});
