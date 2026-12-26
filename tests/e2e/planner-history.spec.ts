import { expandBannerActions } from './fixtures/planner-actions';
import { mockPlannerGoals, plannerGoalsPlan } from './fixtures/planner-goals';
import { expect, test, type Page } from './fixtures/test';

async function openHistory(page: Page) {
  await mockPlannerGoals(page);
  const plan = plannerGoalsPlan();
  const [support] = plan.targets;
  if (!support) throw new Error('Expected the support banner fixture');

  plan.projectionStartDate = '2026-10-01';
  support.actualPulls = 109;
  support.actualCopies = { 30028: 1, 30001: 2 };
  plan.targets.push({
    id: 'uma-history',
    eventId: 'detail-banner',
    title: 'Mejiro McQueen Pickup',
    bannerKind: 'character',
    gachaId: 9001,
    bannerStart: support.bannerStart,
    bannerEnd: support.bannerEnd,
    pullTiming: 'end',
    plannedPulls: 200,
    desiredCopies: 1,
    pickupId: 101301,
    useTickets: true,
    allowPaidJewels: false
  });

  await page.addInitScript((plan) => {
    localStorage.setItem(
      'carat-planner-plans-v1',
      JSON.stringify({ version: 1, activePlanId: plan.id, plans: [plan] })
    );
  }, plan);

  await page.goto('/timeline?tab=carat-planner');
  const history = page.locator('.completed-section');
  await expect(history).toHaveAttribute('open');
  await expect(history.locator('.target')).toHaveCount(2);

  return {
    history,
    completed: history.locator('[data-target-id="support-goals"]'),
    past: history.locator('[data-target-id="uma-history"]')
  };
}

test('Pre-start banners show saved pulls and crystal-adjusted results without a projection', async ({
  page
}) => {
  const { history, completed, past } = await openHistory(page);

  await expect(history.locator('.completed-summary')).toContainText('1 completed, 1 past');
  await expect(history.locator('.past-note')).toHaveCount(0);
  await expect(completed.locator('.history-status')).toContainText('All goals met');
  await expect(completed.locator('.history-goals')).toContainText('Kitasan Black');
  await expect(completed.locator('.history-goals')).toContainText('Special Week');
  await expect(completed.locator('.history-pulls')).toContainText('109 / 200');
  await expect(completed.locator('.history-pulls')).toContainText('91 pulls saved');

  await expect(past.locator('.history-status')).toContainText('Before plan start');
  await expect(past.locator('.history-goals')).toContainText('Mejiro McQueen');
  await expect(past.locator('.history-pulls')).toContainText('200 planned');
  await expect(past.locator('.history-pulls')).toContainText('Not recorded');
});

test('History shows small pickup icons without rounding or clipping their corners', async ({
  page
}) => {
  const { completed, past } = await openHistory(page);
  const support = completed.locator('.history-pickup .pickup-art').first();
  const uma = past.locator('.history-pickup .pickup-art');

  await expect(support.locator('img')).toHaveAttribute(
    'src',
    /\/support-cards\/30028\/half\.webp$/
  );
  await expect(uma.locator('img')).toHaveAttribute('src', /\/umas\/101301\/icon\.webp$/);

  for (const artwork of [support, uma]) {
    const image = artwork.locator('img');
    await expect(image).toHaveCSS('object-fit', 'contain');
    await expect(image).toHaveCSS('border-radius', '0px');
    await expect(artwork).toHaveCSS('overflow', 'visible');
    await expect(artwork).toHaveCSS('border-radius', '0px');
  }
});

test('Marking a banner done with zero pulls keeps the recorded zero', async ({ page }) => {
  const { past } = await openHistory(page);
  await expandBannerActions(past);
  await past.getByRole('button', { name: /^Actual results for / }).click();
  const editor = past.getByRole('dialog', { name: 'Actual results' });

  await editor.getByRole('spinbutton', { name: 'Actual pulls done' }).fill('0');
  await editor.getByRole('checkbox', { name: 'Done pulling on this banner' }).check();
  await page.keyboard.press('Escape');

  await expect(editor).toBeHidden();
  await expect(past.locator('.history-status')).toContainText('Completed');
  await expect(past.locator('.history-pulls')).toContainText('0 / 200');
  await expect(past.locator('.history-pulls')).toContainText('200 pulls saved');
  await expect(past.locator('.history-pulls')).not.toContainText('Not recorded');
});

test('Pull history fits narrow screens and keeps planned pulls editable on demand', async ({
  page,
  isMobile
}) => {
  const { history, completed, past } = await openHistory(page);
  const toggle = past.getByRole('button', { name: /^Banner actions for / });
  const planned = past.getByRole('spinbutton', { name: 'Planned pulls', exact: true });
  const widths = isMobile ? [390, 320] : [1728, 1280, 768, 320];

  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(planned).toBeHidden();
    await expect(past.getByRole('button', { name: /^Remove Mejiro/ })).toBeVisible();
    await expect(completed.locator('.history-pulls')).toBeVisible();
    await expect(past.locator('.history-status')).toBeVisible();

    const fits = await history
      .locator('.target')
      .evaluateAll((rows) =>
        rows.every(
          (row) =>
            row.scrollWidth <= row.clientWidth && row.getBoundingClientRect().right <= innerWidth
        )
      );
    expect(fits, 'History rows fit at ' + width).toBe(true);
  }

  await expandBannerActions(past);
  await expect(planned).toHaveValue('200');
  await planned.fill('150');
  await planned.blur();
  await toggle.click();

  await expect(planned).toBeHidden();
  await expect(past.locator('.history-pulls')).toContainText('150 planned');
  await expect(completed.locator('.history-pulls')).toContainText('109 / 200');
});
