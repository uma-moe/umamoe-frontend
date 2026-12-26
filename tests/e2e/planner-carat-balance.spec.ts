import { expandBannerActions } from './fixtures/planner-actions';
import { test, expect, type Page } from './fixtures/test';
import type { CaratPlan } from '../../src/lib/carat-planner/carat-planner';
import {
  mockPlannerControls,
  plannerControlsPlan,
  plannerControlsTimeline
} from './fixtures/planner-controls';
import { mockTimeline } from './fixtures/api';
import {
  compactPlannerCollectionForCloud,
  expandPlannerCollectionFromCloud
} from '../../src/lib/carat-planner/persistence/planner-cloud-codec';
import { CONDITIONAL_REWARD_DEFAULT_SELECTIONS } from '../../src/lib/carat-planner/rewards/planner-reward-assumptions';

async function openLocalPlan(page: Page, plan: CaratPlan): Promise<void> {
  await page.addInitScript(
    (plan) =>
      localStorage.setItem(
        'carat-planner-plans-v1',
        JSON.stringify({ version: 1, activePlanId: plan.id, plans: [plan] })
      ),
    plan
  );

  await page.goto('/timeline?tab=carat-planner');
}

// Production publishes the continuing pack before an expired shop variant.
const dailyPackRules = [
  {
    id: 'daily-jewel-pack-16',
    label: 'Daily Jewel Pack (continuous)',
    currency: 'free_jewels',
    amount: 50,
    cadence: 'daily',
    start_date: '2017-01-01T12:00:00+00:00',
    end_date: '2030-01-10T00:00:00+00:00'
  },
  {
    id: 'daily-jewel-pack-49',
    label: 'Daily Jewel Pack (continuous)',
    currency: 'free_jewels',
    amount: 50,
    cadence: 'daily',
    start_date: '2022-10-06T00:30:00+00:00',
    end_date: '2022-10-06T00:30:00+00:00'
  }
];

for (const mode of ['restored', 'reselected', 'reselected while loading'])
  test(`${mode} daily pack selection credits daily free Carats and paid renewals through the last pull`, async ({
    page
  }) => {
    await mockTimeline(page);
    await page.route('**/resources/test/banner_timeline.json*', (route) =>
      route.fulfill({
        json: { events: plannerControlsTimeline.events.filter((event) => event.id === 'first') }
      })
    );

    await page.route('**/resources/test/planner_rewards.json*', (route) =>
      route.fulfill({ json: { rewards: [] } })
    );

    await page.route('**/resources/test/planner_income.json*', (route) =>
      route.fulfill({ json: { rules: dailyPackRules } })
    );

    const plan = plannerControlsPlan();
    plan.projectionStartDate = '2026-10-01';
    plan.balances = {
      ...plan.balances,
      freeJewels: 0,
      paidJewels: 0,
      umaTickets: 0,
      supportTickets: 0
    };

    plan.enabledIncomeRuleIds = ['daily-jewel-pack-16'];
    plan.scenarioSelections = {};

    plan.targets = [
      {
        ...plan.targets.find((target) => target.id === 'first')!,
        plannedPulls: 0,
        pullTiming: 'custom',
        customPullDate: '2026-12-19'
      }
    ];

    await page.addInitScript((plan) => {
      if (!localStorage.getItem('carat-planner-plans-v1'))
        localStorage.setItem(
          'carat-planner-plans-v1',
          JSON.stringify({ version: 1, activePlanId: plan.id, plans: [plan] })
        );
      localStorage.setItem('auth_token', 'test-token');
      localStorage.setItem(
        'carat-planner-cloud-meta-v1',
        JSON.stringify({ userId: 'pack-restore', revision: 7, updatedAt: null })
      );
    }, plan);

    await page.route('**/api/auth/me', (route) =>
      route.fulfill({
        json: {
          id: 'pack-restore',
          display_name: 'Planner Tester',
          created_at: '2026-01-01T00:00:00Z'
        }
      })
    );

    await page.route('**/api/auth/accounts', (route) => route.fulfill({ json: [] }));
    let remote = compactPlannerCollectionForCloud({
      version: 1,
      activePlanId: plan.id,
      plans: [plan]
    });

    let revision = 7;
    let finishRestore!: () => void;
    const restore = new Promise<void>((resolve) => (finishRestore = resolve));
    await page.route('**/api/carat-planner/state', async (route) => {
      if (mode === 'reselected while loading' && route.request().method() === 'GET') await restore;
      if (route.request().method() === 'PUT') {
        remote = route.request().postDataJSON().collection;
        revision++;
      }

      return route.fulfill({ json: { revision, collection: remote, updated_at: plan.updatedAt } });
    });

    await page.goto('/timeline?tab=carat-planner');
    await expect(
      page.getByRole('status', {
        name:
          mode === 'reselected while loading' ? 'Loading account plans' : 'Saved to your account',
        exact: true
      })
    ).toBeVisible();

    const balance = page.locator('.target .carat-balance');
    await page.getByRole('button', { name: /Plan assumptions/ }).click();
    await page.getByRole('tab', { name: 'Income', exact: true }).click();
    const toggle = page.getByRole('button', { name: /Daily Carat Pack/ });
    if (mode !== 'restored') {
      if ((await toggle.getAttribute('aria-pressed')) === 'true') await toggle.click();
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
      await expect(balance).toHaveAttribute('title', /4,000 free, 1,500 paid/);
    }

    finishRestore();
    await expect(
      page.getByRole('status', { name: 'Saved to your account', exact: true })
    ).toBeVisible();

    await expect(balance).toHaveAttribute('title', /4,000 free, 1,500 paid/);
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await toggle.click();
    await expect(balance).toHaveAttribute('title', /0 free, 0 paid/);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(balance).toHaveAttribute('title', /4,000 free, 1,500 paid/);
    await expect
      .poll(() => expandPlannerCollectionFromCloud(remote)?.plans[0]!.enabledIncomeRuleIds)
      .toEqual(['daily-jewel-pack']);
    await expect(
      page.getByRole('status', { name: 'Saved to your account', exact: true })
    ).toBeVisible();

    await page.reload();
    await expect(balance).toHaveAttribute('title', /4,000 free, 1,500 paid/);
    await page.getByRole('button', { name: /Plan assumptions/ }).click();
    await page.getByRole('tab', { name: 'Income', exact: true }).click();
    await toggle.click();
    await expect(balance).toHaveAttribute('title', /0 free, 0 paid/);
  });

test('daily pack changes funded banner balances and Carats left while paid Carats are reserved', async ({
  page
}) => {
  await mockTimeline(page);
  await page.route('**/resources/test/banner_timeline.json*', (route) =>
    route.fulfill({
      json: {
        events: [
          {
            ...plannerControlsTimeline.events.find((event) => event.id === 'first')!,
            global_release_date: '2026-11-26T00:00:00Z',
            estimated_end_date: '2026-12-19T00:00:00Z',
            gacha_id: 7001
          }
        ]
      }
    })
  );

  await page.route('**/resources/test/planner_core.json*', (route) =>
    route.fulfill({
      json: {
        jewel_cost_per_pull: 150,
        default_spark_pulls: 200,
        gacha_shard_by_event: { first: '2026' }
      }
    })
  );

  await page.route('**/resources/test/planner_rewards.json*', (route) =>
    route.fulfill({ json: { rewards: [] } })
  );

  await page.route('**/resources/test/planner_income.json*', (route) =>
    route.fulfill({ json: { rules: dailyPackRules } })
  );

  await page.route('**/resources/test/planner_gacha_2026.json*', (route) =>
    route.fulfill({
      json: {
        gachas: [
          {
            event_id: 'first',
            gacha_id: 7001,
            banner_kind: 'character',
            start_date: '2026-11-26',
            end_date: '2026-12-19',
            jewel_cost_per_pull: 150,
            spark_pulls: 200,
            free_pulls: 120,
            pickups: [{ pickup_id: 1001, label: 'Mejiro Ramonu', rate: 0.01, exchangeable: true }]
          }
        ]
      }
    })
  );

  const plan = plannerControlsPlan();
  plan.projectionStartDate = '2026-10-01';
  plan.balances = { ...plan.balances, freeJewels: 23_400, paidJewels: 0, umaTickets: 7 };

  plan.enabledIncomeRuleIds = [];
  plan.scenarioSelections = Object.fromEntries(
    [...Object.keys(CONDITIONAL_REWARD_DEFAULT_SELECTIONS), 'speculative_income'].map((id) => [
      id,
      'none'
    ])
  );
  plan.targets = [
    { ...plan.targets.find((target) => target.id === 'first')!, plannedPulls: 200, pickupId: 1001 }
  ];

  await openLocalPlan(page, plan);
  const balance = page.locator('.target .carat-balance');
  const caratsLeft = page
    .getByText('Free Carats left', { exact: true })
    .locator('..')
    .locator('strong');
  await expect(balance).toHaveAttribute(
    'title',
    /23,400 free, 0 paid.*10,950 spent, 12,450 remaining/
  );
  await expect(caratsLeft).toHaveText('12,450');
  await page.getByRole('button', { name: /Plan assumptions/ }).click();
  await page.getByRole('tab', { name: 'Income', exact: true }).click();
  const toggle = page.getByRole('button', { name: /Daily Carat Pack/ });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(balance).toHaveAttribute(
    'title',
    /27,400 free, 1,500 paid.*10,950 spent, 17,950 remaining/
  );
  await expect(caratsLeft).toHaveText('16,450');
  const paidLeft = page.getByText('1,500 paid left', { exact: true });
  await expect(paidLeft).toBeVisible();

  await expandBannerActions(page.locator('.target'));
  await balance.click();
  const breakdown = page.getByRole('dialog', { name: /Carat breakdown for/ });
  await expect(breakdown.getByRole('row', { name: 'Free 27,400 10,950 16,450' })).toBeVisible();
  await expect(breakdown.getByRole('row', { name: 'Paid 1,500 0 1,500' })).toBeVisible();
  await expect(breakdown.getByRole('row', { name: 'Total 28,900 10,950 17,950' })).toBeVisible();
  await expect(breakdown).toContainText('Paid Carats are reserved.');
  await expect(breakdown).toContainText('+4,000 Free Carats');
  await expect(breakdown).toContainText('+1,500 Paid Carats');
  await breakdown.getByRole('button', { name: /Close Carat breakdown/ }).click();
  await expect(breakdown).not.toBeVisible();

  await toggle.click();
  await expect(paidLeft).not.toBeVisible();
  await expect(balance).toHaveAttribute('title', /23,400 free, 0 paid.*12,450 remaining/);
  await expect(caratsLeft).toHaveText('12,450');
});

test('Carats at pull shows actual spending after tickets and respects the paid Carat setting', async ({
  page
}) => {
  await mockPlannerControls(page);
  for (const resource of ['planner_income', 'planner_rewards'])
    await page.route(`**/resources/test/${resource}.json*`, (route) =>
      route.fulfill({ json: { rules: [], rewards: [] } })
    );
  const plan = plannerControlsPlan();
  plan.targets = plan.targets.filter((target) => target.id === 'first');
  plan.targets[0]!.plannedPulls = 15;
  plan.balances = { ...plan.balances, freeJewels: 1500, paidJewels: 300, umaTickets: 5 };

  await openLocalPlan(page, plan);
  const row = page.locator('[data-target-id="first"]');
  const balance = row.locator('.carat-balance');
  await expect(balance).toHaveText('1,800 → 300');
  await expect(balance).toHaveAttribute('title', /1,500 spent.*Paid Carats are reserved/);
  await row.getByRole('spinbutton', { name: 'Planned pulls', exact: true }).fill('5');
  await expect(balance).toHaveText('1,800 → 1,800');
  await row.getByRole('spinbutton', { name: 'Planned pulls', exact: true }).fill('20');
  await expandBannerActions(row);
  await row.getByRole('button', { name: 'Target options', exact: true }).click();
  await row.getByRole('checkbox', { name: 'Allow paid Carats', exact: true }).check();
  await expect(balance).toHaveText('1,800 → 0');
  await expect(balance).toHaveAttribute('title', /1,800 spent/);
});

test('scheduled Carats stay clear of the scrollbar through the last income source', async ({
  page,
  isMobile
}, info) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 844 });

  await mockPlannerControls(page);
  const plan = plannerControlsPlan();
  plan.targets = plan.targets.filter((target) => target.id === 'first');
  plan.customIncome = Array.from({ length: 24 }, (_, index) => ({
    id: `gift-${index}`,
    label: `Campaign login bonus ${index + 1}`,
    currency: 'free_jewels',
    amount: 12_345,
    cadence: 'once',
    startDate: '2026-09-05'
  }));

  await openLocalPlan(page, plan);
  const row = page.locator('[data-target-id="first"]');
  await row.getByRole('button', { name: /Carat breakdown for/ }).click();

  const breakdown = page.getByRole('dialog', { name: /Carat breakdown for/ });
  const schedule = breakdown.locator('dl');
  const amounts = schedule.getByText('+12,345 Free Carats', { exact: true });
  await expect(amounts).toHaveCount(plan.customIncome.length);
  await schedule.evaluate((list) => list.scrollTo({ top: list.scrollHeight, behavior: 'instant' }));
  await expect(amounts.last()).toBeInViewport({ ratio: 1 });

  const layout = await schedule.evaluate((list) => {
    const contentRight = list.getBoundingClientRect().left + list.clientWidth;
    const amounts = Array.from(list.querySelectorAll('dd'));
    const clearances = amounts.map((amount) => contentRight - amount.getBoundingClientRect().right);

    return {
      scrollTop: list.scrollTop,
      horizontalOverflow: list.scrollWidth - list.clientWidth,
      minimumClearance: Math.min(...clearances)
    };
  });

  expect(layout.scrollTop).toBeGreaterThan(0);
  expect(layout.horizontalOverflow).toBe(0);
  expect(layout.minimumClearance).toBeGreaterThanOrEqual(14);
  await breakdown.screenshot({ path: info.outputPath('carat-breakdown.png'), scale: 'css' });
});
