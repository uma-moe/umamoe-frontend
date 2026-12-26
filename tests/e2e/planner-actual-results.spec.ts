import { expect, test, type Locator } from './fixtures/test';
import { expandBannerActions, setPickupDetails } from './fixtures/planner-actions';
import { mockPlannerGoals } from './fixtures/planner-goals';

async function bounds(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Expected a visible planner element for ' + locator);

  return box;
}

test('actual results preserve the plan and carry savings forward through edits and reloads', async ({
  page,
  isMobile
}, info) => {
  await mockPlannerGoals(page);
  await page.addInitScript(() => {
    const collection = JSON.parse(localStorage.getItem('carat-planner-plans-v1')!);
    const plan = collection.plans[0];
    if (plan.targets.some((target: { id: string }) => target.id === 'next-banner')) return;
    plan.targets.push({
      ...plan.targets[0],
      id: 'next-banner',
      eventId: 'detail-banner',
      title: 'Mejiro McQueen Pickup',
      bannerKind: 'character',
      gachaId: 9001,
      gachaIds: undefined,
      pickupId: 101301,
      pickupGoals: [{ pickupId: 101301, desiredCopies: 1 }],
      pullTiming: 'custom',
      customPullDate: '2026-10-01'
    });

    localStorage.setItem('carat-planner-plans-v1', JSON.stringify(collection));
  });

  await page.goto('/timeline?tab=carat-planner');
  const row = page.locator('[data-target-id="support-goals"]');
  const next = page.locator('[data-target-id="next-banner"]');
  const edit = row.getByRole('button', {
    name: 'Actual results for Kitasan Black Support',
    exact: true
  });

  const nextEdit = next.getByRole('button', {
    name: 'Actual results for Mejiro McQueen Pickup',
    exact: true
  });
  const editor = row.getByRole('dialog', { name: 'Actual results', exact: true });
  const toggle = row.getByRole('button', {
    name: 'Banner actions for Kitasan Black Support',
    exact: true
  });
  const remove = row.getByRole('button', { name: 'Remove Kitasan Black Support', exact: true });
  await expect(remove).toBeVisible();
  if (isMobile) {
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(edit).toBeHidden();
    await expect(row.getByRole('button', { name: 'Target options', exact: true })).toBeHidden();
  }

  await expandBannerActions(row);
  await expandBannerActions(next);
  await expect(nextEdit).toBeVisible();
  if (isMobile) {
    await expect(row.locator('.pickup-summary button')).toBeHidden();
    await expect(row.locator('.goal-workspace')).toBeVisible();
  }

  await expect(row.locator('.target-controls .banner-actions')).toHaveCount(0);
  await expect(
    row
      .locator('.banner-actions')
      .getByRole('button', { name: 'Actual results for Kitasan Black Support', exact: true })
  ).toBeVisible();

  await expect(row.locator('.goal-chance')).toContainText('%');
  await expect(next.locator('.funding')).toContainText('200 funded');
  const supportAction = await bounds(edit);
  const characterAction = await bounds(nextEdit);

  expect(supportAction.width).toBe(characterAction.width);
  await expect(edit).toHaveText('Results');
  const resultsButton = edit;
  const neutralBackground = await row
    .locator('.notes-trigger')
    .evaluate((node) => getComputedStyle(node).backgroundColor);

  await expect(resultsButton).not.toHaveClass(/recorded/);
  await expect(resultsButton).toHaveCSS('background-color', neutralBackground);
  const before = Number(
    (await next.locator('.carat-balance b').textContent())!.replaceAll(',', '')
  );

  const after = Number(
    (await next.locator('.carat-balance em').textContent())!.replace(/[^0-9]/g, '')
  );

  const rowHeight = (await row.boundingBox())!.height;
  await edit.click();
  await expect(editor).toBeVisible();
  expect((await row.boundingBox())!.height).toBeCloseTo(rowHeight, 0);
  const centered = (await editor.boundingBox())!;
  expect(centered.y + centered.height / 2).toBeCloseTo(page.viewportSize()!.height / 2, 0);
  const pulls = row.getByRole('spinbutton', { name: 'Actual pulls done', exact: true });
  const copies = row.getByRole('spinbutton', {
    name: 'Actual copies of Kitasan Black',
    exact: true
  });

  const otherCopies = row.getByRole('spinbutton', {
    name: 'Actual copies of Special Week',
    exact: true
  });

  await expect(pulls).toHaveValue('');
  await expect(pulls).toBeFocused();
  await pulls.fill('50');
  // Partial pulls without Done keep remaining planned pulls budgeted and keep odds visible.
  await expect(row.locator('.funding')).toContainText('50 / 200 done');
  await expect(row.locator('.funding')).toContainText('150 pulls left');
  await expect(row.locator('.goal-chance > strong')).toContainText('%');
  await expect(next.locator('.carat-balance b')).toHaveText(before.toLocaleString('en-US'));
  await expect(resultsButton).toHaveClass(/recorded/);
  await expect(resultsButton).not.toHaveCSS('background-color', neutralBackground);
  await expect(resultsButton.locator('svg')).toBeVisible();
  await expect(resultsButton.locator('path')).toHaveAttribute('d', 'm4 12 5 5L20 6');
  await copies.fill('4');
  await expect(row.locator('.goal-chance > strong')).toHaveText('1/2 recorded');
  await expect(row.locator('.goal-previews')).not.toContainText('%');
  await otherCopies.fill('2');
  await expect(row.locator('.goal-chance > strong')).toHaveText('All goals met');
  await expect(row.getByRole('checkbox', { name: 'Done pulling on this banner' })).toBeChecked();
  await expect(row.getByRole('checkbox', { name: 'Done pulling on this banner' })).toBeDisabled();
  await copies.fill('1');
  await expect(row.locator('.goal-chance > strong')).toHaveText('All goals met'); // Two planned Uncap Crystals cover the remaining copies.
  await copies.fill('0');
  await expect(row.locator('.goal-chance > strong')).toHaveText('1/2 goals met');
  await expect(
    row.getByRole('checkbox', { name: 'Done pulling on this banner' })
  ).not.toBeChecked();
  await copies.fill('4');
  await expect(row.locator('.funding')).toContainText('50 actual / 200 planned');
  await expect(row.locator('.result-delta')).toHaveText('150 pulls saved');
  await expect(row.getByRole('spinbutton', { name: 'Planned pulls', exact: true })).toHaveValue(
    '200'
  );

  await expect(next.locator('.carat-balance b')).toHaveText(
    (before + 22_500).toLocaleString('en-US')
  );
  await expect(next.locator('.carat-balance em')).toHaveText(
    `→ ${(after + 22_500).toLocaleString('en-US')}`
  );
  await expect(editor).toContainText('3 planned copies');
  await copies.press('Escape');
  await expect(editor).not.toBeVisible();
  // Once closed, a completed banner moves into the collapsed Completed and past section.
  const completedDrawer = page.locator('.completed-section');
  await expect(completedDrawer).toBeVisible();
  await expect(completedDrawer).not.toHaveAttribute('open');
  await completedDrawer.locator('.completed-summary').click();
  await expect(completedDrawer).toHaveAttribute('open');
  await expect(row.locator('.goal-previews')).toContainText('3 planned, 4 actual');
  await setPickupDetails(row, true);
  await expect(row.locator('.selected-goal[data-pickup-id="30028"] .individual-chance')).toHaveText(
    'Met'
  );
  const comparison = row.locator('.advanced-odds');
  await expect(comparison).not.toHaveAttribute('open');
  await expect(comparison.locator('summary').first()).toContainText('Odds comparison');
  await comparison.locator('summary').first().click();
  await expect(comparison.locator('.all-goals')).toContainText('Chance of all goals');
  await expect(comparison.locator('.all-goals > strong')).toContainText('%');
  await row.screenshot({ path: info.outputPath('recorded-goals-expanded.png'), scale: 'css' });
  await setPickupDetails(row, false);
  await expect(row.locator('.goal-workspace')).toBeHidden();
  if (isMobile) {
    await expect(edit).toBeHidden();
  }

  await page
    .locator('.targets')
    .screenshot({ path: info.outputPath('actual-results.png'), scale: 'css' });

  await page.reload();
  await expect(completedDrawer).not.toHaveAttribute('open');
  await completedDrawer.locator('.completed-summary').click();
  await expect(row.locator('.funding')).toContainText('50 actual / 200 planned');
  await expect(row.locator('.goal-chance > strong')).toHaveText('All goals met');
  await expandBannerActions(row);
  await edit.click();
  await expect(pulls).toHaveValue('50');
  await expect(copies).toHaveValue('4');
  await row.scrollIntoViewIfNeeded();
  if (isMobile) {
    const panel = (await editor.boundingBox())!;
    expect(panel.x).toBe(8);
    expect(panel.width).toBe(page.viewportSize()!.width - 16);
    expect(panel.y + panel.height / 2).toBeCloseTo(page.viewportSize()!.height / 2, 0);
    await page.screenshot({ path: info.outputPath('results-centered.png'), scale: 'css' });
    const viewport = page.viewportSize()!;
    await page.setViewportSize({ width: viewport.width, height: 430 });
    await expect(pulls).toBeInViewport();
    await expect(copies).toBeInViewport();
    const resized = (await editor.boundingBox())!;
    expect(resized.y).toBeGreaterThanOrEqual(8);
    expect(resized.y + resized.height / 2).toBeCloseTo(215, 0);
    await page.setViewportSize(viewport);
  }

  await editor.screenshot({ path: info.outputPath('results-editor.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await pulls.fill('0');
  await expect(next.locator('.carat-balance b')).toHaveText(
    (before + 30_000).toLocaleString('en-US')
  );
  await pulls.fill('250');
  await expect(row.locator('.result-delta')).toHaveText('50 pulls over plan');
  await pulls.fill('');
  await expect(next.locator('.carat-balance b')).toHaveText(before.toLocaleString('en-US'));
  await expect(row.locator('.goal-chance > strong')).toHaveText('All goals met');
  await otherCopies.fill('');
  await copies.fill('0');
  await expect(row.locator('.goal-chance > strong')).toHaveText('1/2 recorded');
  await expect(resultsButton).toHaveClass(/recorded/);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('carat-planner-plans-v1')!).plans[0].targets[0]
            .actualCopies['30028']
      )
    )
    .toBe(0);
  await copies.fill('');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('carat-planner-plans-v1')!).plans[0].targets[0]
            .actualCopies ?? null
      )
    )
    .toBeNull();
  await editor.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await expect(editor).not.toBeVisible();
  await expandBannerActions(row);
  await expect(edit).toHaveText('Results');
  await expect(row.locator('.goal-previews')).not.toContainText('4 actual');
  await expect(row.locator('.goal-chance')).toContainText('%');
  await expect(resultsButton).not.toHaveClass(/recorded/);
  await expect(resultsButton).toHaveCSS('background-color', neutralBackground);
  for (const width of isMobile
    ? [430, 390, 360, 320]
    : [1536, 1301, 1200, 1024, 900, 860, 800, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await expandBannerActions(row);
    await expandBannerActions(next);
    const supportButton = await bounds(edit);
    const characterButton = await bounds(nextEdit);
    const deleteButton = await bounds(remove);
    const rowBox = await bounds(row);
    const phone = rowBox.width < 630;
    const compact = phone || (rowBox.width >= 1140 && rowBox.width < 1340);
    const rightInset = rowBox.x + rowBox.width - deleteButton.x - deleteButton.width;
    const padding = phone ? 8 : 10;
    const border = await row.evaluate((element) => element.clientLeft);
    expect(rightInset).toBeCloseTo(padding + border, 0);
    await expect(row.locator('.notes-trigger svg')).toBeVisible();
    if (compact) {
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      const expandButton = await bounds(toggle);
      expect(expandButton.x + expandButton.width).toBeLessThanOrEqual(deleteButton.x);
      expect(expandButton.y).toBeCloseTo(deleteButton.y, 0);
      expect(supportButton.width).toBeGreaterThan(32);
    } else {
      await expect(toggle).toBeHidden();
      expect(supportButton.width).toBe(32);
    }

    expect(supportButton.height).toBe(32);
    const planned = row.getByRole('spinbutton', { name: 'Planned pulls', exact: true });
    const nextPlanned = next.getByRole('spinbutton', { name: 'Planned pulls', exact: true });
    const plannedBox = await bounds(planned);
    expect(plannedBox.x).toBeCloseTo((await bounds(nextPlanned)).x, 0);

    if (compact) {
      const minus = await bounds(row.getByRole('button', { name: 'Remove 10 pulls' }));
      const plus = await bounds(row.getByRole('button', { name: 'Add 10 pulls' }));

      expect(plannedBox.width).toBeGreaterThanOrEqual(48);
      expect(plannedBox.height).toBe(32);
      expect(minus.x + minus.width).toBeCloseTo(plannedBox.x, 0);
      expect(plus.x).toBeCloseTo(plannedBox.x + plannedBox.width, 0);
      for (const button of [minus, plus]) {
        expect(button.width).toBe(32);
        expect(button.height).toBe(plannedBox.height);
        expect(button.y).toBeCloseTo(plannedBox.y, 0);
      }
    }

    expect(supportButton.x).toBeCloseTo(characterButton.x, 0);
    for (const banner of [row, next]) {
      const identity = await bounds(banner.locator('.target-title'));
      const notes = await bounds(banner.locator('.notes-trigger'));
      const results = await bounds(banner.locator('.results-trigger'));
      const settings = await bounds(
        banner.getByRole('button', { name: 'Target options', exact: true })
      );
      expect(identity.width).toBeGreaterThan(100);
      expect(notes.x + notes.width).toBeLessThanOrEqual(results.x);
      expect(results.x + results.width).toBeLessThanOrEqual(rowBox.x + rowBox.width);
      if (compact) {
        const pickups = await bounds(banner.locator('.pickup-cell'));
        expect(notes.y).toBeGreaterThanOrEqual(pickups.y + pickups.height);
        expect(notes.y).toBeCloseTo(results.y, 0);
        expect(results.x + results.width).toBeLessThanOrEqual(settings.x);
        expect(results.y + results.height / 2).toBeCloseTo(settings.y + settings.height / 2, 0);
      } else {
        expect(notes.x).toBeGreaterThanOrEqual(identity.x + identity.width);
        expect(settings.x + settings.width).toBeLessThanOrEqual(deleteButton.x);
      }
    }

    expect(await row.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    expect(await next.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    await page
      .locator('.target-list')
      .first()
      .screenshot({ path: info.outputPath(`banner-actions-${width}.png`), scale: 'css' });
  }
});

test('Active banner hides into Completed drawer when all goals are met and stops deducting pulls regardless of pull timing', async ({
  page
}) => {
  await mockPlannerGoals(page);
  await page.addInitScript(() => {
    const collection = JSON.parse(localStorage.getItem('carat-planner-plans-v1')!);
    const plan = collection.plans[0];
    if (plan.targets.some((target: { id: string }) => target.id === 'next-banner')) return;
    plan.projectionStartDate = '2026-09-15';
    plan.balances.freeJewels = 30_000;
    plan.targets.push({
      ...plan.targets[0],
      id: 'next-banner',
      eventId: 'detail-banner',
      title: 'Mejiro McQueen Pickup',
      bannerKind: 'character',
      gachaId: 9001,
      gachaIds: undefined,
      pickupId: 101301,
      pickupGoals: [{ pickupId: 101301, desiredCopies: 1 }],
      pullTiming: 'custom',
      customPullDate: '2026-10-01'
    });

    localStorage.setItem('carat-planner-plans-v1', JSON.stringify(collection));
  });

  await page.goto('/timeline?tab=carat-planner');
  const activeRow = page.locator('[data-target-id="support-goals"]');
  const nextRow = page.locator('[data-target-id="next-banner"]');

  const before = Number(
    (await nextRow.locator('.carat-balance b').textContent())!.replaceAll(',', '')
  );
  const restored = (before + 30_000).toLocaleString('en-US');

  await expandBannerActions(activeRow);
  await activeRow
    .getByRole('button', { name: 'Actual results for Kitasan Black Support', exact: true })
    .click();
  await activeRow
    .getByRole('spinbutton', { name: 'Actual copies of Kitasan Black', exact: true })
    .fill('3');
  await activeRow
    .getByRole('spinbutton', { name: 'Actual copies of Special Week', exact: true })
    .fill('2');

  // Active banner stops spending immediately and restores 30,000 for next banner.
  await expect(nextRow.locator('.carat-balance b')).toHaveText(restored);
  await page.keyboard.press('Escape');

  // Completed active banner moves out of the active list into the collapsed drawer.
  const drawer = page.locator('.completed-section');
  await expect(drawer).toBeVisible();
  await expect(drawer).not.toHaveAttribute('open');
  await expect(
    page.locator('.target-list').locator('[data-target-id="support-goals"]')
  ).toHaveCount(0);
  await expect(nextRow.locator('.carat-balance b')).toHaveText(restored);

  // Switching the active banner between Banner start and Banner end keeps next-banner balance identical.
  await drawer.locator('.completed-summary').click();
  await expect(drawer).toHaveAttribute('open');
  await expandBannerActions(activeRow);
  await activeRow.getByRole('button', { name: 'Target options', exact: true }).click();
  const pullTiming = activeRow.getByRole('combobox', { name: 'Pull on', exact: true });
  await pullTiming.click();
  await activeRow.getByRole('option', { name: 'Banner start', exact: true }).click();
  await expect(nextRow.locator('.carat-balance b')).toHaveText(restored);
  await pullTiming.click();
  await activeRow.getByRole('option', { name: 'Banner end', exact: true }).click();
  await expect(nextRow.locator('.carat-balance b')).toHaveText(restored);
  await expect(
    page.locator('.target-list').locator('[data-target-id="support-goals"]')
  ).toHaveCount(0);
});
