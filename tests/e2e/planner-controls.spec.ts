import { expandBannerActions } from './fixtures/planner-actions';
import { expect, test } from './fixtures/test';
import { mockTimeline, mockGameArt } from './fixtures/api';
import { mockPlannerControls, plannerControlsPlan } from './fixtures/planner-controls';

test('Planner Balance keeps Angular resource groups, editable values and compact mobile controls', async ({
  page
}) => {
  await mockPlannerControls(page);
  await page.goto('/timeline?tab=carat-planner');
  await page.getByRole('button', { name: /Plan assumptions/ }).click();
  const panel = page.locator('.balance-panel');
  await expect(panel.locator('legend')).toHaveText([
    'Carats',
    'Tickets',
    'Uncap Crystals',
    'Crystal shards'
  ]);
  await expect
    .poll(() =>
      panel
        .locator('img')
        .evaluateAll(
          (images) => images.length === 4 && images.every((image) => image.naturalWidth > 0)
        )
    )
    .toBe(true);
  const fields = [
    ['Carats', 'Free', '4500'],
    ['Carats', 'Paid', '300'],
    ['Tickets', 'Uma', '4'],
    ['Tickets', 'Support', '5'],
    ['Uncap Crystals', 'Rainbow', '2'],
    ['Uncap Crystals', 'Gold', '3'],
    ['Crystal shards', 'Rainbow', '9'],
    ['Crystal shards', 'Gold', '10']
  ];

  for (const [group, label, value] of fields)
    await panel
      .getByRole('group', { name: group!, exact: true })
      .getByRole('spinbutton', { name: label!, exact: true })
      .fill(value!);
  const date = panel.getByLabel('Start date', { exact: true });
  await date.fill('2026-09-11');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('carat-planner-plans-v1')!).plans[0].projectionStartDate
      )
    )
    .toBe('2026-09-11');
  await date.fill('');
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('carat-planner-plans-v1')!).plans[0].projectionStartDate
    )
  ).toBe('2026-09-11');
  await page.reload();
  await page.getByRole('button', { name: /Plan assumptions/ }).click();
  await expect(date).toHaveValue('2026-09-11');
  for (const [group, label, value] of fields)
    await expect(
      panel
        .getByRole('group', { name: group!, exact: true })
        .getByRole('spinbutton', { name: label!, exact: true })
    ).toHaveValue(value!);
  for (const width of [page.viewportSize()!.width, 1280, 1024, 768, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const controls = await panel.locator('input').evaluateAll((inputs) =>
      inputs.map((input) => ({
        width: input.getBoundingClientRect().width,
        height: input.getBoundingClientRect().height
      }))
    );

    expect(controls).toHaveLength(9);
    if (width < 768)
      expect(controls.every((input) => input.width >= 32 && input.height >= 32)).toBe(true);
    const textSpace = await panel.locator('input[type="number"]').evaluateAll((inputs) =>
      inputs.map((input) => {
        const style = getComputedStyle(input);
        return input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      })
    );

    expect(
      Math.min(...textSpace),
      'Balances remain readable between the icon and number stepper'
    ).toBeGreaterThanOrEqual(40);
  }
});

test('Planner bulk settings preserve disabled targets, reorder pulls and restore mixed per-banner values', async ({
  page,
  isMobile
}, testInfo) => {
  await mockPlannerControls(page);
  await page.goto('/timeline?tab=carat-planner');
  const rows = page.locator('.target');
  await page
    .locator('.target-list')
    .evaluate((element) => element.scrollIntoView({ block: 'end' }));

  await expect(rows).toHaveCount(5);
  await expect
    .poll(() =>
      rows.evaluateAll((items) => items.map((item) => item.getAttribute('data-target-id')))
    )
    .toEqual(['first', 'custom', 'later', 'past-new', 'past-old']);
  await expect(
    page.getByRole('separator', { name: '0.5-Year Anniversary on 2026-09-05' })
  ).toHaveCount(1);

  await expect(page.getByRole('separator', { name: '1st Anniversary on 2026-09-20' })).toHaveCount(
    1
  );

  await expect(page.getByText('Before plan start', { exact: true })).toHaveCount(2);
  const settings = page.getByRole('button', { name: 'Banner settings', exact: true });
  await expect(settings).toHaveAttribute('aria-expanded', 'false');
  await settings.click();
  const bulk = page.getByRole('group', { name: 'Apply settings to every planned banner' });
  const timing = bulk.getByRole('combobox', { name: 'Pull on', exact: true });
  const paid = bulk.getByRole('combobox', { name: 'Paid Carats', exact: true });
  await expect(timing).toHaveText('Individual');
  await expect(paid).toHaveText('Mixed');
  if (isMobile)
    for (const control of [timing, paid])
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(32);
  await page.locator('.targets').screenshot({ path: testInfo.outputPath('planner-pull-plan.png') });
  await timing.click();
  await bulk.getByRole('option', { name: 'Banner start', exact: true }).click();
  await expect
    .poll(() =>
      rows.evaluateAll((items) => items.map((item) => item.getAttribute('data-target-id')))
    )
    .toEqual(['custom', 'first', 'later', 'past-new', 'past-old']);
  await paid.click();
  await bulk.getByRole('option', { name: 'Allowed', exact: true }).click();
  const saved = await page.evaluate(
    () => JSON.parse(localStorage.getItem('carat-planner-plans-v1')!).plans[0]
  );

  const { bannerStart, bannerEnd, ...hiddenSettings } = plannerControlsPlan().targets.find(
    (item) => item.id === 'hidden'
  )!;

  expect(saved.targets.find((item: { id: string }) => item.id === 'hidden')).toMatchObject(
    hiddenSettings
  );
  for (const item of saved.targets) {
    expect(item.bannerStart).toBeUndefined();
    expect(item.bannerEnd).toBeUndefined();
  }

  for (const item of saved.targets.filter((item: { id: string }) => item.id !== 'hidden')) {
    expect(item).toMatchObject({ pullTiming: 'start', allowPaidJewels: true });
    expect(item.customPullDate).toBeUndefined();
  }

  const custom = page.locator('[data-target-id="custom"]');
  await expandBannerActions(custom);
  await custom.getByRole('button', { name: 'Target options', exact: true }).click();
  await custom.getByRole('checkbox', { name: 'Allow paid Carats' }).uncheck();
  await custom.getByRole('button', { name: 'Close Target options', exact: true }).click();
  await expect(paid).toHaveText('Mixed');
  await timing.click();
  await bulk.getByRole('option', { name: 'Banner end', exact: true }).click();
  await page.reload();
  await settings.click();
  await expect(timing).toHaveText('Banner end');
  await expect(paid).toHaveText('Mixed');
  await page
    .locator('.target-list')
    .evaluate((element) => element.scrollIntoView({ block: 'end' }));

  await expect(rows).toHaveCount(5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()!.width
  );
  await page.setViewportSize({ width: 320, height: 844 });
  await expect(bulk).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await bulk.screenshot({ path: testInfo.outputPath('planner-bulk-320.png') });
});

test('Planner target controls support desktop and mobile pull steppers, options and Uncap Crystal limits', async ({
  page,
  isMobile
}, testInfo) => {
  await mockTimeline(page);
  const initial = plannerControlsPlan();
  initial.targets = [
    {
      ...initial.targets[0]!,
      id: 'support',
      eventId: 'support-1',
      title: 'Kitasan Black Support Pickup',
      bannerKind: 'support',
      bannerStart: '2026-09-01',
      bannerEnd: '2026-09-10'
    }
  ];

  initial.balances.supportTickets = 7;
  initial.balances.rainbowFullCrystals = 1;
  initial.balances.rainbowCrystals = 25;
  await page.addInitScript((plan) => {
    if (!localStorage.getItem('carat-planner-plans-v1'))
      localStorage.setItem(
        'carat-planner-plans-v1',
        JSON.stringify({ version: 1, activePlanId: plan.id, plans: [plan] })
      );
  }, initial);

  await page.goto('/timeline?tab=carat-planner');
  const row = page.locator('[data-target-id="support"]');
  const pulls = row.getByRole('spinbutton', { name: 'Planned pulls', exact: true });
  await expect(pulls).toHaveValue('10');
  await expect(row.locator('.at-pull')).toHaveAttribute(
    'aria-label',
    /7 support tickets available on Sep 10, 2026, 7 used and 0 remaining/
  );
  await expect(row.locator('.crystal-control .available')).toHaveText(['/ 2', '/ 0']);
  await expect(row.getByLabel('Rainbow Uncap Crystals planned', { exact: true })).toBeVisible();
  await expect(row.getByLabel('Gold Uncap Crystals planned', { exact: true })).toBeVisible();
  await expect(row.locator('.carat-balance')).toBeVisible();
  await row.getByRole('button', { name: /Carat breakdown for/ }).click();
  await expect(row.getByTitle('Rainbow Uncap Crystals available on Sep 10, 2026')).toHaveText('2');
  await page.keyboard.press('Escape');
  const range = row.locator('.pull-date-trigger .banner-range');
  await expect(range).toBeVisible();
  await expect(range).toHaveText('Sep 1 – 10, 2026');
  await expect(row.locator('.pull-date-trigger')).toContainText('At end (Sep 10)');
  await expect
    .poll(() =>
      row
        .locator('img')
        .evaluateAll((images) =>
          images.every(
            (image) =>
              (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0
          )
        )
    )
    .toBe(true);

  const addTen = row.getByRole('button', { name: 'Add 10 pulls' });
  const removeTen = row.getByRole('button', { name: 'Remove 10 pulls' });
  const addHundred = row.getByRole('button', { name: 'Add 100 pulls' });
  const removeHundred = row.getByRole('button', { name: 'Remove 100 pulls' });

  if (isMobile) {
    await expect(addHundred).toBeHidden();
    await expect(removeHundred).toBeHidden();
    await expect(row.locator('.stepper .number-controls')).toBeHidden();
  } else {
    await addHundred.click();
    await expect(pulls).toHaveValue('110');
    await removeHundred.click();
    await expect(pulls).toHaveValue('10');
  }

  await pulls.fill('5');
  await addTen.click();
  await expect(pulls).toHaveValue('15');
  await removeTen.click();
  await expect(pulls).toHaveValue('5');
  await removeTen.click();
  await expect(pulls).toHaveValue('0');
  await expect(removeTen).toBeDisabled();
  if (!isMobile) await expect(removeHundred).toBeDisabled();

  await pulls.fill('6000');
  await pulls.blur();
  await expect(pulls).toHaveValue('5000');
  await expect(addTen).toBeDisabled();

  await pulls.fill('330');
  await pulls.blur();
  for (const color of ['Rainbow', 'Gold']) {
    const label = color + ' Uncap Crystals planned';
    const input = row.getByRole('spinbutton', { name: label });
    const increase = row.getByRole('button', { name: 'Increase ' + label });
    const decrease = row.getByRole('button', { name: 'Decrease ' + label });

    await expect(input).toHaveValue('0');
    if (!isMobile) {
      await expect(decrease).toBeDisabled();
      await increase.click();
      await expect(input).toHaveValue('1');
      await decrease.click();
      await expect(input).toHaveValue('0');
    }

    await input.fill('-1');
    await expect(input).toHaveValue('0');
    await input.fill('25');
    await expect(input).toHaveValue('20');
    if (!isMobile) await expect(increase).toBeDisabled();
  }

  await expandBannerActions(row);
  await row.getByRole('button', { name: 'Target options', exact: true }).click();
  const options = row.getByRole('dialog', { name: 'Target options', exact: true });
  const timing = options.getByRole('combobox', { name: 'Pull on', exact: true });
  await timing.click();
  await options.getByRole('option', { name: 'Custom date', exact: true }).click();
  await options.getByLabel('Pull date', { exact: true }).fill('2026-09-09');
  await options.getByLabel('Pull date', { exact: true }).blur();
  await options.getByRole('checkbox', { name: 'Allow paid Carats' }).check();
  await options.getByRole('spinbutton', { name: 'Ticket limit' }).fill('3');
  await options.getByRole('spinbutton', { name: 'Ticket limit' }).blur();
  await options.screenshot({ path: testInfo.outputPath('planner-target-options.png') });
  await page.keyboard.press('Escape');
  await expect(options).toBeHidden();
  await expect(row.locator('.pull-date-trigger')).toContainText('Pull on Sep 9');
  await expect(range).toHaveText('Sep 1 – 10, 2026');
  await row
    .getByRole('button', { name: 'Pull date for Kitasan Black Support Pickup', exact: true })
    .click();
  const pullDateDialog = row.getByRole('dialog', {
    name: 'Pull date for Kitasan Black Support Pickup',
    exact: true
  });
  await expect(pullDateDialog).toBeVisible();
  await pullDateDialog.getByRole('radio', { name: 'Banner start', exact: true }).click();
  await expect(row.locator('.pull-date-trigger')).toContainText('At start (Sep 1)');
  await pullDateDialog.getByRole('radio', { name: 'Custom date', exact: true }).click();
  await pullDateDialog.getByLabel('Pull date', { exact: true }).fill('2026-09-09');
  await page.keyboard.press('Escape');
  await expect(pullDateDialog).toBeHidden();
  await page.reload();
  await expect(pulls).toHaveValue('330');
  await expandBannerActions(row);
  await row.getByRole('button', { name: 'Target options', exact: true }).click();
  await expect(timing).toHaveText('Custom date');
  await expect(options.getByLabel('Pull date', { exact: true })).toHaveValue('2026-09-09');
  await expect(options.getByRole('checkbox', { name: 'Allow paid Carats' })).toBeChecked();
  await expect(options.getByRole('spinbutton', { name: 'Ticket limit' })).toHaveValue('3');
  for (const color of ['Rainbow', 'Gold'])
    await expect(row.getByLabel(`${color} Uncap Crystals planned`, { exact: true })).toHaveValue(
      '20'
    );
  await options.getByRole('button', { name: 'Close Target options' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()!.width
  );
  await page.setViewportSize({ width: 320, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await row.screenshot({ path: testInfo.outputPath('planner-support-320.png') });
});

test('Planner action combobox supports Added rows, keyboard selection, clear, escape and more than 40 banners', async ({
  page
}, testInfo) => {
  await mockTimeline(page);
  const events = Array.from({ length: 65 }, (_, index) => {
    const date = new Date(Date.UTC(2026, 8, index + 1)).toISOString();
    return {
      id: `banner-${index}`,
      title: `Banner ${String(index).padStart(2, '0')}`,
      type: 'character_banner',
      global_release_date: date,
      jp_release_date: date,
      estimated_end_date: date,
      planner_data_available: true
    };
  });

  await page.route('**/resources/test/banner_timeline.json*', (route) =>
    route.fulfill({ json: { events } })
  );

  const initial = plannerControlsPlan();
  initial.targets = [
    { ...initial.targets[0]!, id: 'already-added', eventId: 'banner-0', title: 'Banner 00' }
  ];

  initial.disabledEventIds = [];
  await page.addInitScript(
    (plan) =>
      localStorage.setItem(
        'carat-planner-plans-v1',
        JSON.stringify({ version: 1, activePlanId: plan.id, plans: [plan] })
      ),
    initial
  );

  await page.goto('/timeline?tab=carat-planner');
  const input = page.getByRole('combobox', { name: 'Search character, support, or paid banners' });
  await input.click();
  const options = page.getByRole('option');
  await expect(options.first()).toBeAttached();
  expect(await options.count()).toBeLessThan(40);
  await expect(options.first()).toBeDisabled();
  await expect(options.first()).toContainText('Added');
  await expect(input).toHaveAttribute('aria-activedescendant', 'planner-banner-option-1');
  await input.press('ArrowDown');
  await expect(input).toHaveAttribute('aria-activedescendant', 'planner-banner-option-2');
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await expect(input).toHaveAttribute('aria-expanded', 'false');
  expect(
    await page.evaluate(() =>
      JSON.parse(localStorage.getItem('carat-planner-plans-v1')!).plans[0].targets.map(
        (item: { eventId: string }) => item.eventId
      )
    )
  ).toContain('banner-2');
  await input.click();
  await expect(input).toHaveAttribute('aria-expanded', 'true');
  await input.fill('no matching banners');
  await expect(page.getByText('No banners match this search and type.')).toBeVisible();
  await input.press('Escape');
  await expect(input).toHaveValue('no matching banners');
  await expect(input).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('button', { name: 'Clear banner search' }).click();
  await expect(input).toHaveValue('');
  await expect(options.first()).toBeAttached();
  expect(await options.count()).toBeLessThan(40);
  const panel = page.getByRole('listbox', {
    name: 'Search character, support, or paid banners suggestions'
  });

  await panel.evaluate((element) => (element.scrollTop = element.scrollHeight));
  expect(await options.count()).toBeLessThan(40);
  await expect(page.getByRole('option', { name: 'Banner 64', exact: false })).toBeAttached();
  expect(await panel.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await input.fill('Banner');
  await expect(options.first()).toBeAttached();
  expect(await options.count()).toBeLessThan(40);
  for (let index = 0; index < 40; index++) await input.press('ArrowDown');
  await expect(input).toHaveAttribute('aria-activedescendant', 'planner-banner-option-42');
  expect(await options.count()).toBeLessThan(40);
  const active = page.locator('#planner-banner-option-42');
  await expect(active).toBeVisible();
  await expect
    .poll(() =>
      active.evaluate((option) => {
        const list = option.closest('[role="listbox"]');
        if (!list) throw new Error('Banner list is missing');

        const item = option.getBoundingClientRect();
        const viewport = list.getBoundingClientRect();
        return Math.max(viewport.top - item.top, item.bottom - viewport.bottom);
      })
    )
    .toBeLessThanOrEqual(1);
  await panel.screenshot({ path: testInfo.outputPath('planner-banner-search.png') });
  await input.press('Enter');
  expect(
    await page.evaluate(() =>
      JSON.parse(localStorage.getItem('carat-planner-plans-v1')!).plans[0].targets.map(
        (item: { eventId: string }) => item.eventId
      )
    )
  ).toContain('banner-42');
});

test('Planner supports Anniversary, Scenario, and Both era views with summaries and filtering', async ({
  page,
  isMobile
}, testInfo) => {
  await mockTimeline(page);
  await page.route('**/resources/test/banner_timeline.json*', (route) =>
    route.fulfill({
      json: {
        anniversaries: [
          {
            index: 1.5,
            label: '1.5-Year Anniversary',
            global_date: '2026-09-01T00:00:00Z',
            jp_date: '2022-08-24T00:00:00Z',
            is_confirmed: true
          },
          {
            index: 2,
            label: '2nd Anniversary',
            global_date: '2027-02-24T00:00:00Z',
            jp_date: '2023-02-24T00:00:00Z',
            is_confirmed: false
          }
        ],
        events: [
          {
            id: 'sc-gl',
            type: 'scenario_release',
            title: 'Grand Concert',
            global_release_date: '2026-08-25T00:00:00Z',
            jp_release_date: '2022-08-24T00:00:00Z',
            is_confirmed: true
          },
          {
            id: 'sc-gm',
            type: 'scenario_release',
            title: 'Grandmasters',
            global_release_date: '2027-02-24T00:00:00Z',
            jp_release_date: '2023-02-24T00:00:00Z',
            is_confirmed: false
          },
          {
            id: 'sc-larc',
            type: 'scenario_release',
            title: "Project L'Arc",
            global_release_date: '2027-06-01T00:00:00Z',
            jp_release_date: '2023-08-24T00:00:00Z',
            is_confirmed: false
          },
          {
            id: 'b1',
            type: 'character_banner',
            title: 'Banner One',
            global_release_date: '2026-09-10T00:00:00Z',
            jp_release_date: '2022-09-10T00:00:00Z',
            estimated_end_date: '2026-09-20T00:00:00Z',
            planner_data_available: true
          },
          {
            id: 'b2',
            type: 'support_card_banner',
            title: 'Banner Two',
            global_release_date: '2027-03-01T00:00:00Z',
            jp_release_date: '2023-03-01T00:00:00Z',
            estimated_end_date: '2027-03-10T00:00:00Z',
            planner_data_available: true
          },
          {
            id: 'b3',
            type: 'character_banner',
            title: 'Banner Three',
            global_release_date: '2027-06-10T00:00:00Z',
            jp_release_date: '2023-06-10T00:00:00Z',
            estimated_end_date: '2027-06-20T00:00:00Z',
            planner_data_available: true
          }
        ]
      }
    })
  );

  for (const resource of ['planner_income', 'planner_rewards'])
    await page.route(`**/resources/test/${resource}.json*`, (route) =>
      route.fulfill({ json: { rules: [], rewards: [] } })
    );

  const plan = plannerControlsPlan();
  plan.projectionStartDate = '2026-09-01';
  plan.balances.freeJewels = 60_000;
  plan.disabledEventIds = [];
  plan.targets = [
    {
      ...plan.targets[0]!,
      id: 't1',
      eventId: 'b1',
      title: 'Banner One',
      bannerStart: '2026-09-10',
      bannerEnd: '2026-09-20',
      plannedPulls: 200
    },
    {
      ...plan.targets[0]!,
      id: 't2',
      eventId: 'b2',
      title: 'Banner Two',
      bannerKind: 'support',
      bannerStart: '2027-03-01',
      bannerEnd: '2027-03-10',
      plannedPulls: 200
    },
    {
      ...plan.targets[0]!,
      id: 't3',
      eventId: 'b3',
      title: 'Banner Three',
      bannerStart: '2027-06-10',
      bannerEnd: '2027-06-20',
      plannedPulls: 200
    }
  ];

  await page.addInitScript((value) => {
    if (!localStorage.getItem('carat-planner-plans-v1'))
      localStorage.setItem(
        'carat-planner-plans-v1',
        JSON.stringify({ version: 1, activePlanId: value.id, plans: [value] })
      );
  }, plan);

  await page.goto('/timeline?tab=carat-planner');
  const settings = page.getByRole('button', { name: 'Banner settings', exact: true });
  const rightGap = () =>
    settings.evaluate((button) => {
      const toolbar = button.closest('header');
      if (!toolbar) throw new Error('Missing pull plan header');

      return toolbar.getBoundingClientRect().right - button.getBoundingClientRect().right;
    });

  await expect(settings).toBeVisible();
  expect(await rightGap()).toBeCloseTo(0);
  await settings.click();
  expect(await rightGap()).toBeCloseTo(0);

  const eraToolbar = page.getByRole('group', { name: 'Plan milestones and era filter' });
  await expect(eraToolbar).toBeVisible();
  if (!isMobile) {
    const toolbar = page.locator('.targets > header');
    await expect(toolbar).toHaveCSS('height', '32px');
  }

  await expect(
    page.getByRole('separator', { name: /1\.5-Year Anniversary \/ Grand Concert/ })
  ).toHaveCount(1);
  await expect(
    page.getByRole('separator', { name: /2nd Anniversary \/ Grandmasters/ })
  ).toHaveCount(1);
  await expect(
    page.getByRole('separator', { name: /2nd Anniversary \/ Project L'Arc/ })
  ).toHaveCount(1);

  await eraToolbar.getByRole('radio', { name: 'Scenarios', exact: true }).click();
  await expect(page.getByRole('separator', { name: /^Grand Concert on/ })).toHaveCount(1);
  await expect(page.getByRole('separator', { name: /^Grandmasters on/ })).toHaveCount(1);
  await expect(page.getByRole('separator', { name: /^Project L'Arc on/ })).toHaveCount(1);

  await eraToolbar.getByRole('radio', { name: 'Anniversaries', exact: true }).click();
  await expect(page.getByRole('separator', { name: /^1\.5-Year Anniversary on/ })).toHaveCount(1);
  await expect(page.getByRole('separator', { name: /^2nd Anniversary on/ })).toHaveCount(1);

  const eraFilter = eraToolbar.getByRole('combobox', { name: 'Era', exact: true });
  await eraFilter.click();
  await eraToolbar.getByRole('option', { name: /2nd Anniversary/ }).click();
  await expect(page.locator('.target')).toHaveCount(2);
  await page
    .locator('.targets')
    .screenshot({ path: testInfo.outputPath('planner-era-filtered.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()!.width
  );
});

test('Carat forecast chart plots sawtooth drops, shortfall status, Pulls mode, placement and collapse state', async ({
  page,
  isMobile
}, testInfo) => {
  await mockTimeline(page);
  await mockGameArt(page);
  await page.route('**/resources/test/banner_timeline.json*', (route) =>
    route.fulfill({
      json: {
        anniversaries: [
          {
            index: 2,
            label: '2nd Anniversary',
            global_date: '2026-11-01T00:00:00Z',
            jp_date: '2023-02-24T00:00:00Z',
            is_confirmed: false
          }
        ],
        events: [
          {
            id: 'b1',
            type: 'character_banner',
            title: 'Banner Alpha',
            image_path: 'assets/images/character/banner/2021_30006.webp',
            global_release_date: '2026-09-15T00:00:00Z',
            jp_release_date: '2026-09-15T00:00:00Z',
            estimated_end_date: '2026-09-25T00:00:00Z',
            planner_data_available: true
          },
          {
            id: 'b2',
            type: 'support_card_banner',
            title: 'Banner Beta',
            image_path: 'assets/images/support/banner/2021_30011.webp',
            global_release_date: '2026-10-15T00:00:00Z',
            jp_release_date: '2026-10-15T00:00:00Z',
            estimated_end_date: '2026-10-25T00:00:00Z',
            planner_data_available: true
          },
          {
            id: 'b3',
            type: 'character_banner',
            title: 'Banner Gamma',
            global_release_date: '2026-11-15T00:00:00Z',
            jp_release_date: '2026-11-15T00:00:00Z',
            estimated_end_date: '2026-11-25T00:00:00Z',
            planner_data_available: true
          }
        ]
      }
    })
  );

  const plan = plannerControlsPlan();
  plan.projectionStartDate = '2026-09-01';
  plan.balances.freeJewels = 36_000;
  plan.balances.umaTickets = 15;
  plan.balances.supportTickets = 5;
  plan.enabledIncomeRuleIds = ['daily-login'];
  plan.disabledEventIds = [];
  plan.targets = [
    {
      ...plan.targets[0]!,
      id: 't1',
      eventId: 'b1',
      title: 'Banner Alpha',
      bannerStart: '2026-09-15',
      bannerEnd: '2026-09-25',
      plannedPulls: 200
    },
    {
      ...plan.targets[0]!,
      id: 't2',
      eventId: 'b2',
      title: 'Banner Beta',
      bannerKind: 'support',
      bannerStart: '2026-10-15',
      bannerEnd: '2026-10-25',
      plannedPulls: 200
    },
    {
      ...plan.targets[0]!,
      id: 't3',
      eventId: 'b3',
      title: 'Banner Gamma',
      bannerStart: '2026-11-15',
      bannerEnd: '2026-11-25',
      plannedPulls: 100
    }
  ];

  await page.addInitScript((value) => {
    if (!localStorage.getItem('carat-planner-plans-v1'))
      localStorage.setItem(
        'carat-planner-plans-v1',
        JSON.stringify({ version: 1, activePlanId: value.id, plans: [value] })
      );
  }, plan);

  await page.goto('/timeline?tab=carat-planner');
  const firstBanner = page.locator('[data-target-id="t1"]');
  const artwork = firstBanner.locator('.banner-media img');
  await expect(artwork).toBeVisible();
  await expect(artwork).toHaveAttribute('src', /character\/banner\/2021_30006\.webp$/);
  await expect(page.locator('[data-target-id="t2"] .banner-media img')).toBeVisible();
  await expect(page.locator('[data-target-id="t3"] .banner-media')).toBeHidden();

  await expect(artwork).toHaveAttribute('alt', 'Banner Alpha');
  await expect(firstBanner.locator('.date')).toBeHidden();
  const fallback = page.locator('[data-target-id="t3"] .banner-identity');
  await expect(fallback).toBeVisible();
  await expect(fallback).toContainText('Banner Gamma');

  const pullDate = firstBanner.getByRole('button', {
    name: 'Pull date for Banner Alpha',
    exact: true
  });
  await pullDate.click();
  await expect(firstBanner.locator('.pull-date-popover')).toContainText('Sep 15 – 25, 2026');
  await page.keyboard.press('Escape');
  await page.mouse.move(0, 0);

  const forecast = page.getByRole('region', { name: 'Carat forecast', exact: true });
  await expect(forecast).toBeVisible();
  await expect(forecast.locator('.forecast-collapsed-bar')).toBeVisible();
  await expect(forecast.locator('.forecast-shortfall')).toContainText('Banner Beta');
  await forecast.locator('.forecast-collapsed-bar').click();
  await expect(forecast.locator('svg').first()).toBeVisible();
  await expect(forecast.locator('.forecast-shortfall')).toContainText('Banner Beta');
  await expect(forecast.locator('.chart-host svg')).toBeVisible();
  await forecast.screenshot({ path: testInfo.outputPath('planner-forecast-carats.png') });

  // Switch to Pulls mode and verify legend updates to Uma / Support pulls.
  await forecast.getByRole('radio', { name: 'Pulls', exact: true }).click();
  await expect(forecast.getByRole('checkbox', { name: /Uma/ })).toBeChecked();
  await expect(forecast.getByRole('checkbox', { name: /Support/ })).toBeChecked();
  await forecast.screenshot({ path: testInfo.outputPath('planner-forecast-pulls.png') });

  // Move below pull plan and verify order persists across reload.
  await forecast
    .getByRole('button', { name: 'Move Carat forecast below pull plan', exact: true })
    .click();
  const orderAfterMove = await page.evaluate(() => {
    const chart = document.querySelector('section.forecast');
    const targets = document.querySelector('section.targets');
    return Boolean(
      chart && targets && targets.compareDocumentPosition(chart) & Node.DOCUMENT_POSITION_FOLLOWING
    );
  });
  expect(orderAfterMove).toBe(true);

  await page.reload();
  await expect(forecast).toBeVisible();
  await expect(forecast.getByRole('radio', { name: 'Pulls', exact: true })).toBeChecked();
  await expect(
    forecast.getByRole('button', { name: 'Move Carat forecast above pull plan', exact: true })
  ).toBeVisible();

  // Collapse and expand cleanly.
  await forecast.getByRole('button', { name: 'Collapse Carat forecast', exact: true }).click();
  await expect(forecast.locator('.forecast-collapsed-bar')).toBeVisible();
  const shortfall = forecast.locator('.forecast-shortfall');
  await expect(shortfall).toContainText('First shortfall');
  await expect(shortfall.locator('strong')).toHaveText('15,450 Carats');
  await expect(page.getByRole('group', { name: 'Projection summary' })).toContainText(
    '27,150 Carats short in total'
  );
  if (isMobile) {
    await page.setViewportSize({ width: 320, height: 844 });
    await expect(shortfall.locator('strong')).toBeInViewport({ ratio: 1 });
  }

  await forecast.locator('.forecast-collapsed-bar').click();
  await expect(forecast.locator('.chart-host svg')).toBeVisible();

  if (isMobile) {
    await page.setViewportSize({ width: 320, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await forecast.screenshot({ path: testInfo.outputPath('planner-forecast-320.png') });
  } else {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
      page.viewportSize()!.width
    );
  }
});
