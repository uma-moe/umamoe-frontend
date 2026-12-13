import { expect, test, type Locator, type Page } from '@playwright/test';
import { mockAdvertising, mockGameArt, mockResources } from './fixtures/api';

test('selects one trainee outfit, restores the selection and clears it', async ({
  page,
  isMobile
}) => {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.setViewportSize({ width: isMobile ? 320 : 640, height: 740 });
  await page.goto('/companion/setup');
  await page.getByRole('button', { name: 'Continue to plan' }).click();

  const pick = page.getByRole('button', { name: /Pick trainee/i });
  await pick.click();

  const dialog = page.getByRole('dialog', { name: 'Select Character' });
  const search = dialog.getByRole('searchbox', { name: 'Search characters' });
  await expect(search).toBeVisible();
  if (!isMobile) await expect(search).toBeFocused();

  const top = await dialog.evaluate((element) => element.getBoundingClientRect().top);
  expect(top).toBeGreaterThanOrEqual(0);
  expect(top).toBeLessThan(80);

  const outfits = dialog.getByRole('radio', { name: 'Special Week' });
  await search.fill('Special Week');
  await expect(outfits.nth(1)).toBeVisible();
  await search.press('Enter');
  await expect(dialog).toBeVisible();

  await search.fill('100101');
  await expect(outfits).toHaveCount(1);
  const subtitle = await outfits.locator('small').innerText();

  await search.fill('no matching outfit');
  await expect(dialog.getByRole('radio')).toHaveCount(0);
  await search.fill(subtitle);
  await expect(outfits).toBeVisible();

  await search.fill('100101');
  await search.press('Enter');
  const chosen = page.getByRole('button', { name: /Trainee.*Special Week/i });
  await expect(chosen).toContainText(subtitle);
  const selector = page.locator('#cw-trainee-picker');
  const selectorWidth = await selector.evaluate((element) => element.getBoundingClientRect().width);
  const scenarios = page.getByRole('radiogroup', { name: 'Career scenario' });
  const scenarioWidth = await scenarios.evaluate(
    (element) => element.getBoundingClientRect().width
  );
  expect(selectorWidth).toBeCloseTo(scenarioWidth, 0);

  await chosen.press('Enter');
  await expect(dialog.getByRole('radio', { checked: true })).toContainText(subtitle);
  await page.keyboard.press('Escape');
  await expect(chosen).toBeFocused();

  await page.getByRole('button', { name: 'Clear trainee' }).click();
  await expect(pick).toBeFocused();
});

async function planOguriCareer(page: Page) {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.goto('/companion/setup');
  await page.getByRole('button', { name: 'Continue to plan' }).click();
  await page.getByRole('button', { name: /Pick trainee/i }).click();
  const dialog = page.getByRole('dialog', { name: 'Select Character' });
  await dialog.getByRole('searchbox', { name: 'Search characters' }).fill('100601');
  await dialog.getByRole('radio', { name: /Oguri Cap/ }).click();
}

async function expectCompactSchedule(schedule: Locator, width: number) {
  const rows = schedule.getByRole('listitem');
  await expect
    .poll(
      () =>
        rows.evaluateAll((items) =>
          items.every(
            (row) => row.scrollWidth <= row.clientWidth && row.getBoundingClientRect().height <= 40
          )
        ),
      { message: 'Compact, single-line race rows at ' + width + 'px' }
    )
    .toBe(true);
  await expect(rows.last()).toBeInViewport();
}

test('shows trainee milestones and required races on both the plan and schedule', async ({
  page
}) => {
  await planOguriCareer(page);

  const goals = page.getByRole('list', { name: 'Career goals by date' });
  const summary = page.getByRole('button', { name: 'Career goals, 6 races, 2 milestones' });
  await expect(summary).toContainText('Reach 3,000 fans');
  await summary.click();
  await expect(goals.getByRole('listitem')).toHaveCount(8);
  await expect(goals).toContainText('Top 3 in 2 G1 races');
  await expect(goals.getByRole('listitem').last()).toContainText('Arima Kinen');

  await page.getByRole('radio', { name: 'Trackblazer' }).click();
  await expect(goals.getByRole('listitem')).toHaveCount(4);
  await expect(goals).toContainText('Meet the Result Points target');
  await page.getByRole('radio', { name: 'URA Finale' }).click();
  await expect(goals).toContainText('Arima Kinen');

  await page.getByRole('tab', { name: /Schedule|Races/ }).click();
  const schedule = page.getByRole('group', { name: 'Career schedule by date' });
  await expect(schedule).toContainText('Reach 3,000 fans');
  await expect(schedule).toContainText('Top 3 in 2 G1 races');
  await expect(schedule.getByRole('listitem').last()).toContainText('Arima Kinen');
  await expect(schedule.getByRole('listitem')).toHaveCount(8);

  for (const width of [480, 560, 640]) {
    await page.setViewportSize({ width, height: 820 });
    await expectCompactSchedule(schedule, width);
  }

  await page.getByRole('button', { name: 'Add race in Senior Year' }).click();
  await expect(page.getByRole('radio', { name: 'Senior', exact: true })).toBeChecked();
  await page.getByLabel('Search and add race').fill('Arima Kinen');
  const results = page.getByRole('group', { name: 'Matching races' });
  await expect(results.getByRole('button', { name: /Arima Kinen/ })).toBeDisabled();
});

test('opens a saved schedule directly from Career Helper in a docked window', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 850 });
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
  await planOguriCareer(page);
  await page.getByRole('radio', { name: 'URA Finale' }).click();
  await page.getByRole('tab', { name: /Schedule|Races/ }).click();
  await page.getByRole('button', { name: 'Add race in Junior Year' }).click();
  const results = page.getByRole('group', { name: 'Matching races' });
  await results.getByRole('button', { name: /Hakodate Junior Stakes/ }).click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('button', { name: 'Save and use career' }).click();
  const shortcut = page.getByRole('button', { name: 'Edit Schedule', exact: true });
  await expect(shortcut).toBeVisible();

  // A fresh launch must work before the Run plan tab has mounted.
  await page.goto('/companion/career');
  await shortcut.click();
  const schedule = page.getByRole('group', { name: 'Career schedule by date' });
  await expect(schedule.getByRole('listitem')).toHaveCount(9);
  await expect(schedule).toContainText('Hakodate Junior Stakes');
  await expect(schedule).toContainText('Top 3 in 2 G1 races');

  for (const viewport of [
    { width: 640, height: 850 },
    { width: 1190, height: 1156 }
  ]) {
    await page.setViewportSize(viewport);
    await expect(page.getByRole('button', { name: 'Browse races' })).toBeVisible();
    await expect(results).toBeHidden();
    await expectCompactSchedule(schedule, viewport.width);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(results).toBeVisible();
  await expectCompactSchedule(schedule, 1440);
});

test('browses more race dates and edits a narrow schedule by year and month', async ({
  page,
  isMobile
}) => {
  await page.setViewportSize({ width: isMobile ? 320 : 640, height: 812 });
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.goto('/companion/setup');
  await page.getByRole('button', { name: 'Continue to plan' }).click();
  await page.getByRole('tab', { name: /Schedule|Races/ }).click();

  const browse = page.getByRole('button', { name: 'Browse races' });
  const results = page.getByRole('group', { name: 'Matching races' });
  const races = results.locator('button[aria-pressed]');
  await browse.click();
  await expect(races).toHaveCount(12);
  await page.getByRole('button', { name: 'Show 12 more races' }).click();
  await expect(races).toHaveCount(24);
  const done = page.getByRole('button', { name: 'Done', exact: true });
  await done.click();

  await page.getByLabel('Search and add race').fill('Arima Kinen');
  await expect(results).toBeVisible();
  await page.getByRole('combobox', { name: 'Filter races by month' }).click();
  await page.getByRole('option', { name: 'Dec', exact: true }).click();
  await page.getByRole('radio', { name: 'Classic', exact: true }).click();
  await page.getByRole('radio', { name: 'G1', exact: true }).click();
  await expect(races).toHaveCount(1);
  const classic = results.getByRole('button', { name: /Arima Kinen.*Classic/ });
  await classic.click();
  await expect(classic).toHaveAttribute('aria-pressed', 'true');
  await done.click();

  const schedule = page.getByRole('group', { name: 'Career schedule by date' });
  await expect(schedule.getByRole('listitem')).toHaveCount(1);
  await expect(schedule.getByRole('listitem')).toContainText('Late Dec');
  await expect(schedule.getByRole('listitem')).toContainText('Arima Kinen');
  const overflows = await schedule.evaluate((element) => element.scrollWidth > element.clientWidth);
  expect(overflows).toBe(false);
  await schedule.getByRole('button', { name: 'Remove Arima Kinen from Classic Year' }).click();
  await expect(schedule.getByRole('listitem')).toHaveCount(0);
});

test('keeps scheduled races visible while filtering, swapping and removing other dates', async ({
  page,
  isMobile
}) => {
  await page.setViewportSize({ width: isMobile ? 320 : 640, height: 812 });
  await planOguriCareer(page);
  await page.getByRole('radio', { name: 'URA Finale' }).click();
  await page.getByRole('tab', { name: /Schedule|Races/ }).click();

  const results = page.getByRole('group', { name: 'Matching races' });
  const plan = page.getByRole('list', { name: 'Career schedule by date' });
  const kokura = plan.getByRole('listitem').filter({ hasText: 'Kokura Junior Stakes' });
  const sapporo = plan.getByRole('listitem').filter({ hasText: 'Sapporo Junior Stakes' });

  await page.getByRole('button', { name: 'Add race in Junior Year' }).click();
  await results.getByRole('button', { name: /Kokura Junior Stakes/ }).click();
  await expect(kokura).toBeInViewport();
  await expect(kokura).toContainText('Early Sep');
  await expect(plan.getByRole('listitem')).toHaveCount(9);

  await results.getByRole('button', { name: /Sapporo Junior Stakes.*Replace Kokura/ }).click();
  await expect(kokura).toHaveCount(0);
  await expect(sapporo).toBeInViewport();
  await sapporo.getByRole('button', { name: 'Undo' }).click();
  await expect(kokura).toBeInViewport();
  await expect(sapporo).toHaveCount(0);
  await page.getByRole('button', { name: 'Done', exact: true }).click();

  await page.getByRole('button', { name: 'Add race in Senior Year' }).click();
  await page.getByLabel('Search and add race').fill('Arima Kinen');
  await expect(results.getByRole('button', { name: /Arima Kinen/ })).toBeDisabled();
  await expect(kokura).toBeInViewport();
  await page.getByRole('button', { name: 'Show career goals' }).click();
  await expect(plan.getByRole('listitem')).toHaveCount(1);
  await kokura.getByRole('button', { name: /Remove Kokura Junior Stakes/ }).click();
  await expect(plan).toHaveCount(0);
  await expect(page.getByLabel('Search and add race')).toHaveValue('Arima Kinen');
  await expect(results.getByRole('button', { name: /Arima Kinen/ })).toBeDisabled();
});

test('reveals later additions in the pinned schedule without leaving expanded results', async ({
  page,
  isMobile
}) => {
  await page.setViewportSize({ width: isMobile ? 320 : 560, height: 790 });
  await planOguriCareer(page);
  await page.getByRole('radio', { name: 'URA Finale' }).click();
  await page.getByRole('tab', { name: /Schedule|Races/ }).click();
  await page.getByRole('button', { name: 'Browse races' }).click();

  const results = page.getByRole('group', { name: 'Matching races' });
  const more = page.getByRole('button', { name: 'Show 12 more races' });
  await more.click();
  await more.click();
  const choice = results.getByRole('button', { name: /Spring Stakes.*Classic/ });
  await choice.click();

  const plan = page.getByRole('list', { name: 'Career schedule by date' });
  const added = plan.getByRole('listitem').filter({ hasText: 'Spring Stakes' });
  await expect(added).toBeInViewport({ ratio: 0.95 });
  await expect(choice).toBeInViewport();
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
  const fits = await plan.evaluate((element) => element.scrollWidth <= element.clientWidth);
  expect(fits).toBe(true);

  await page.setViewportSize({ width: 1440, height: 480 });
  const fullPlan = page.getByRole('group', { name: 'Career schedule by date' });
  await more.scrollIntoViewIfNeeded();
  await expect(fullPlan).toBeInViewport();
  const finalGoal = fullPlan.getByRole('listitem').last();
  await finalGoal.scrollIntoViewIfNeeded();
  await expect(finalGoal).toBeInViewport();
  await expect(finalGoal).toContainText('Arima Kinen');
  await expect(more).toBeInViewport();
});
