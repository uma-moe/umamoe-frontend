import {
  mockPlannerControls,
  plannerControlsPlan,
  plannerControlsTimeline
} from './fixtures/planner-controls';
import { expect, test, type Locator, type Page } from './fixtures/test';

test('Banner type filters upcoming and past rows while keeping hidden spending in the projection', async ({
  page
}) => {
  await mockPlannerControls(page);
  const events = plannerControlsTimeline.events.map((event) =>
    event.id === 'custom' || event.id === 'past-new'
      ? { ...event, type: 'support_card_banner' }
      : event
  );

  await page.route('**/resources/test/banner_timeline.json*', (route) =>
    route.fulfill({ json: { events } })
  );

  await page.goto('/timeline?tab=carat-planner');
  const filter = page.getByRole('radiogroup', { name: 'Banner type', exact: true });
  const combined = filter.getByRole('radio', { name: 'Combined', exact: true });
  const uma = page.locator('[data-target-id="first"]');
  const support = page.locator('[data-target-id="custom"]');
  const pastUma = page.locator('[data-target-id="past-old"]');
  const pastSupport = page.locator('[data-target-id="past-new"]');
  const umaPulls = uma.getByRole('spinbutton', { name: 'Planned pulls', exact: true });
  const supportFunding = support.locator('.funding strong');

  await expect(combined).toBeChecked();
  await page.locator('.completed-summary').click();
  await expect(pastUma).toBeVisible();
  await expect(pastSupport).toBeVisible();

  await umaPulls.fill('95');
  await umaPulls.blur();
  await expect(supportFunding).toHaveText('5 / 10 funded');

  await filter.getByRole('radio', { name: 'Support', exact: true }).click();
  await expect(uma).toBeHidden();
  await expect(pastUma).toBeHidden();
  await expect(pastSupport).toBeVisible();
  await expect(supportFunding).toHaveText('5 / 10 funded');

  await filter.getByRole('radio', { name: 'Uma', exact: true }).click();
  await expect(umaPulls).toHaveValue('95');
  await expect(pastUma).toBeVisible();
  await expect(support).toBeHidden();
  await expect(pastSupport).toBeHidden();

  await combined.click();
  await expect(combined).toBeChecked();
  await expect(umaPulls).toHaveValue('95');
  await expect(pastUma).toBeVisible();
  await expect(pastSupport).toBeVisible();
  await expect(supportFunding).toHaveText('5 / 10 funded');
});

test('A paid support banner follows its card type in the pull plan', async ({ page }) => {
  await mockPlannerControls(page);
  const events = plannerControlsTimeline.events.map((event) =>
    event.id === 'first' ? { ...event, type: 'paid_banner', gacha_id: 50002, gacha_type: 5 } : event
  );

  await page.route('**/resources/test/banner_timeline.json*', (route) =>
    route.fulfill({ json: { events } })
  );
  await page.route('**/resources/test/planner_core.json*', (route) =>
    route.fulfill({ json: { gacha_shard_by_event: { first: '2026' } } })
  );
  await page.route('**/resources/test/planner_gacha_2026.json*', (route) =>
    route.fulfill({
      json: {
        gachas: [
          {
            event_id: 'first',
            gacha_id: 50002,
            gacha_type: 5,
            banner_kind: 'support',
            start_date: '2026-09-07',
            end_date: '2026-09-10',
            jewel_cost_per_pull: 150,
            paid_draw: { limit: 1, guaranteed_rarity: 3, guaranteed_count: 1 }
          }
        ]
      }
    })
  );

  await page.goto('/timeline?tab=carat-planner');
  const filter = page.getByRole('radiogroup', { name: 'Banner type', exact: true });
  const paidBanner = page.locator('[data-target-id="first"]');
  await expect(paidBanner.locator('.funding')).toContainText('10 planned pulls');
  await expect(paidBanner.locator('.ticket-count')).toHaveCount(0);

  await filter.getByRole('radio', { name: 'Support', exact: true }).click();
  await expect(paidBanner).toBeVisible();

  await filter.getByRole('radio', { name: 'Uma', exact: true }).click();
  await expect(paidBanner).toBeHidden();
});

async function openMixedPlan(page: Page, freeJewels: number) {
  await mockPlannerControls(page);
  const plan = plannerControlsPlan();
  plan.balances.freeJewels = freeJewels;
  plan.balances.umaTickets = 15;
  plan.balances.supportTickets = 8;
  const events = plannerControlsTimeline.events.map((event) =>
    event.id === 'custom' ? { ...event, type: 'support_card_banner' } : event
  );

  await page.route('**/resources/test/banner_timeline.json*', (route) =>
    route.fulfill({ json: { events } })
  );

  await page.addInitScript((plan) => {
    localStorage.setItem(
      'carat-planner-plans-v1',
      JSON.stringify({ version: 1, activePlanId: plan.id, plans: [plan] })
    );
  }, plan);

  await page.goto('/timeline?tab=carat-planner');
}

test('Tickets use the balance for each banner type at pull time', async ({ page }) => {
  await openMixedPlan(page, 15_000);
  const first = page.locator('[data-target-id="first"]');
  const support = page.locator('[data-target-id="custom"]');
  const later = page.locator('[data-target-id="later"]');
  await expect(first.locator('.ticket-count')).toHaveText('10 / 15');
  await expect(support.locator('.ticket-count')).toHaveText('8 / 8');
  await expect(later.locator('.ticket-count')).toHaveText('5 / 5');
  await expect(first.locator('.crystal-control')).toHaveCount(0);
  await expect(support.locator('.crystal-control')).toHaveCount(2);

  const firstTickets = await first.locator('.ticket-balance').boundingBox();
  const supportTickets = await support.locator('.ticket-balance').boundingBox();
  if (!firstTickets || !supportTickets) throw new Error('Missing ticket balances');

  expect(firstTickets.x).toBeCloseTo(supportTickets.x, 0);
  await first.getByRole('spinbutton', { name: 'Planned pulls' }).fill('3');
  await expect(later.locator('.ticket-count')).toHaveText('10 / 12');
  await expect(support.locator('.ticket-count')).toHaveText('8 / 8');
});

async function expectTabletControls(banner: Locator, kind: 'Uma' | 'Support', width: number) {
  const { stepper, controls, crystals, settings, remove } = await banner.evaluate((row) => {
    function control(selector: string) {
      const element = row.querySelector(selector);
      if (!element) throw new Error('Missing ' + selector);

      const { top, height } = element.getBoundingClientRect();
      return { selector, top, height };
    }

    const crystals = Array.from(row.querySelectorAll('.crystal-input'), (input, index) => {
      const { top, height } = input.getBoundingClientRect();
      return { selector: 'Crystal ' + (index + 1), top, height };
    });

    return {
      stepper: control('.stepper'),
      controls: [
        control('.pull-date-trigger'),
        control('.stepper input'),
        control('.notes-trigger'),
        control('.results-trigger')
      ],
      crystals,
      settings: control('.options-trigger'),
      remove: control('.target-actions > .ui-button')
    };
  });

  const description = kind + ' at ' + width;
  expect(crystals, description).toHaveLength(kind === 'Support' ? 2 : 0);
  expect(stepper.height, description).toBe(32);

  for (const control of [...controls, ...crystals]) {
    const message = control.selector + ' on ' + description;
    expect(control.top, message).toBeCloseTo(stepper.top, 0);
    expect(control.height, message).toBe(stepper.height);
  }

  expect(settings.top, description).toBeCloseTo(remove.top, 0);
  expect(settings.height, description).toBe(stepper.height);
  expect(remove.height, description).toBe(stepper.height);
}

test('Tablet and laptop keep Carats above tickets and line up both banner types', async ({
  page,
  isMobile
}) => {
  await openMixedPlan(page, 1_234_567);
  const uma = page.locator('[data-target-id="first"]');
  const support = page.locator('[data-target-id="custom"]');
  const tabletWidths = [768, 820, 1024, 1200];
  const widths = isMobile ? [654, 700, ...tabletWidths] : [...tabletWidths, 1280, 1384, 1536, 1728];

  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await expect(uma.locator('.spark-progress')).toBeVisible();
    await expect(support.locator('.crystal-plan')).toBeVisible();

    if (width <= 1200) {
      const first = await uma.boundingBox();
      const second = await support.boundingBox();
      if (!first || !second) throw new Error('Missing banners');

      expect(second.y - first.y - first.height, 'Row gap at ' + width).toBeGreaterThanOrEqual(8);
      await expectTabletControls(uma, 'Uma', width);
      await expectTabletControls(support, 'Support', width);
    }

    const balances = [];
    for (const banner of [uma, support]) {
      const layout = await banner.evaluate((row) => {
        function bounds(selector: string) {
          const element = row.querySelector(selector);
          if (!element) throw new Error('Missing ' + selector);

          return element.getBoundingClientRect();
        }

        const carats = bounds('.carat-balance');
        const tickets = bounds('.ticket-count');
        const balance = bounds('.pull-balance');
        const pulls = bounds('.target-controls');
        const extra = bounds('.spark-progress, .crystal-plan');
        return {
          left: carats.left,
          ticketLeft: tickets.left,
          ticketGap: tickets.top - carats.bottom,
          rightSpace: balance.right - carats.right,
          extraGap: extra.left - pulls.right
        };
      });

      expect(layout.left).toBeCloseTo(layout.ticketLeft, 0);
      expect(layout.ticketGap).toBeGreaterThanOrEqual(0);
      expect(layout.ticketGap).toBeLessThan(6);
      expect(layout.rightSpace, 'Carats fit at ' + width).toBeGreaterThanOrEqual(-1);
      expect(layout.extraGap).toBeGreaterThanOrEqual(4);
      expect(layout.extraGap).toBeLessThanOrEqual(30);
      balances.push(layout.left);
    }

    expect(balances[0]).toBeCloseTo(balances[1], 0);
  }
});

test('Uma spark progress counts funded pulls and uses the banner exchange threshold', async ({
  page
}) => {
  await mockPlannerControls(page);
  await page.route('**/resources/test/planner_core.json*', (route) =>
    route.fulfill({ json: { gacha_shard_by_event: { first: '2026' } } })
  );
  await page.route('**/resources/test/planner_gacha_2026.json*', (route) =>
    route.fulfill({
      json: {
        gachas: [
          {
            event_id: 'first',
            gacha_id: 8001,
            gacha_type: 3,
            banner_kind: 'character',
            start_date: '2026-09-07',
            end_date: '2026-09-10',
            jewel_cost_per_pull: 150,
            spark_pulls: 50
          }
        ]
      }
    })
  );

  await page.goto('/timeline?tab=carat-planner');
  const first = page.locator('[data-target-id="first"]');
  const pulls = first.getByRole('spinbutton', { name: 'Planned pulls' });
  const spark = first.locator('.spark-progress');
  await expect(spark).toHaveText('40 pulls to spark');

  await pulls.fill('49');
  await expect(spark).toHaveText('1 pull to spark');

  await pulls.fill('50');
  await expect(spark).toHaveText('1 spark funded');

  await pulls.fill('200');
  await expect(first.locator('.funding strong')).toHaveText('100 / 200 funded');
  await expect(spark).toHaveText('2 sparks funded');
});
