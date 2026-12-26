import { setPickupDetails } from './fixtures/planner-actions';
import { expect, test } from './fixtures/test';
import { mockPlannerGoals } from './fixtures/planner-goals';
import { detailGachas, detailTimeline } from './fixtures/timeline-details';

test('Large pickup lists stay bounded, searchable and selectable without hiding the header', async ({
  page
}, info) => {
  await mockPlannerGoals(page);
  const ids = [30028, 30001, 30002, ...Array.from({ length: 25 }, (_, i) => 31001 + i)];
  await page.route('**/resources/test/banner_timeline.json*', (route) =>
    route.fulfill({
      json: {
        events: detailTimeline.events.map((event) =>
          event.id === 'detail-support'
            ? {
                ...event,
                pickup_card_ids: ids,
                related_support_cards: [
                  'Kitasan Black',
                  'Special Week',
                  'Silence Suzuka',
                  ...ids.slice(3).map((_, i) => `Featured option ${i + 1}`)
                ]
              }
            : event
        )
      }
    })
  );

  await page.route('**/resources/test/planner_gacha_2026.json*', (route) =>
    route.fulfill({
      json: {
        gachas: [
          {
            ...detailGachas.gachas[1],
            pickups: ids.map((pickup_id) => ({ pickup_id, rate: 0.001 }))
          }
        ]
      }
    })
  );

  await page.goto('/timeline?tab=carat-planner');
  const target = page.locator('[data-target-id="support-goals"]');
  await setPickupDetails(target, true);
  await target.getByRole('button', { name: 'Choose rate-ups', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Choose rate-ups', exact: true });
  expect((await picker.boundingBox())!.height).toBeLessThanOrEqual(542);
  await expect(picker.getByRole('status')).toHaveText('2 selected, 28 available');
  await picker.locator('.pickup-options').evaluate((node) => (node.scrollTop = node.scrollHeight));
  await expect(picker.getByText('Featured on this banner', { exact: true })).toBeInViewport();
  await picker.getByRole('searchbox').fill('Featured option 25');
  await expect(picker.locator('.pickup-options button')).toHaveCount(1);
  await picker.getByRole('button', { name: 'Select Featured option 25', exact: true }).click();
  await expect(picker.getByRole('status')).toHaveText('3 selected, 28 available');
  await picker.getByRole('searchbox').fill('no such pickup');
  await expect(picker.getByText('No pickups match your search.')).toBeVisible();
  await page.keyboard.press('Escape');
  await target.getByRole('button', { name: 'Choose rate-ups', exact: true }).click();
  await expect(picker.getByRole('searchbox')).toHaveValue('');
  await picker.screenshot({ path: info.outputPath('large-pickup-picker.png') });
  await page.keyboard.press('Escape');
  await setPickupDetails(target, false);

  await expect(target.locator('.goal-preview')).toHaveCount(2);
  await expect(target.locator('.joint')).toContainText('All 3');
  await expect(target.locator('.pickup-summary')).toContainText('+1');
  await setPickupDetails(target, true);
  await expect(target.locator('.selected-goal')).toHaveCount(3);
});

test('Select banners cap rate-up picks and count only the picks in the pool', async ({
  page,
  isMobile
}) => {
  await mockPlannerGoals(page);
  const ids = [30028, 30001, ...Array.from({ length: 8 }, (_, i) => 31001 + i)];
  await page.route('**/resources/test/banner_timeline.json*', (route) =>
    route.fulfill({
      json: {
        events: detailTimeline.events.map((event) =>
          event.id === 'detail-support'
            ? {
                ...event,
                pickup_card_ids: ids,
                related_support_cards: [
                  'Kitasan Black',
                  'Special Week',
                  ...ids.slice(2).map((_, i) => `Candidate ${i + 1}`)
                ]
              }
            : event
        )
      }
    })
  );

  await page.route('**/resources/test/planner_gacha_2026.json*', (route) =>
    route.fulfill({
      json: {
        gachas: [
          {
            ...detailGachas.gachas[1],
            gacha_type: 12,
            select_count: 2,
            spark_pulls: 200,
            pickups: ids.map((pickup_id) => ({ pickup_id, rate: 0.0075 })),
            rarity_rates: [{ rarity: 3, rate: 0.03 }]
          }
        ]
      }
    })
  );

  await page.goto('/timeline?tab=carat-planner');
  const target = page.locator('[data-target-id="support-goals"]');
  await setPickupDetails(target, true);
  await target.getByRole('button', { name: 'Choose rate-ups', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Choose rate-ups', exact: true });
  await expect(picker.getByText('Pick 2 of these 10.', { exact: true })).toBeVisible();
  const candidate = picker.getByRole('button', { name: 'Select Candidate 1', exact: true });
  await expect(candidate).toBeDisabled();
  await picker.getByRole('button', { name: 'Remove Special Week', exact: true }).click();
  await expect(candidate).toBeEnabled();
  await picker.getByRole('button', { name: 'Close Choose rate-ups', exact: true }).click();

  const detailed = target.locator('.advanced-odds');
  if (isMobile) await detailed.locator('summary').click();
  // The open pick is still a rate-up; unpicked candidates are ordinary SSRs.
  await expect(target.locator('.pool-stack')).toHaveAttribute(
    'aria-label',
    'SSR pool: selected 0.75%, other featured 0.75%, off-banner 1.50%'
  );
});

test('The closed row shows both pickup chances before sharing the spark and updates with the pull budget', async ({
  page,
  isMobile
}) => {
  await mockPlannerGoals(page);
  if (isMobile) await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/timeline?tab=carat-planner');
  const target = page.locator('[data-target-id="support-goals"]');
  const kitasan = target.locator('.goal-preview[data-pickup-id="30028"]');
  const specialWeek = target.locator('.goal-preview[data-pickup-id="30001"]');

  await expect(target.locator('.goal-workspace')).toHaveCount(0);
  await expect(kitasan.getByText('Kitasan Black', { exact: true })).toBeVisible();
  await expect(specialWeek.getByText('Special Week', { exact: true })).toBeVisible();
  await expect(kitasan.locator('.draw-odds')).toBeVisible();
  await expect(specialWeek.locator('.draw-odds')).toBeVisible();
  await expect(kitasan.locator('.draw-odds')).toContainText('77.8%');
  await expect(specialWeek.locator('.draw-odds')).toContainText('44.3%');
  await expect(target.locator('.joint')).toContainText('Both with 1 spark');

  const pulls = target.getByRole('spinbutton', { name: 'Planned pulls', exact: true });
  await pulls.fill('100');
  await pulls.blur();

  await expect(kitasan.locator('.draw-odds')).toContainText('52.9%');
  await expect(specialWeek.locator('.draw-odds')).toContainText('17.3%');
  await expect(target.locator('.joint')).toContainText('100 pulls');
  await expect(target.locator('.joint')).not.toContainText('spark');
  await expect(target.locator('.goal-workspace')).toHaveCount(0);
  expect(await target.evaluate((row) => row.scrollWidth <= row.clientWidth)).toBe(true);
});

test('A second pickup fits the same closed banner height from phones to desktop', async ({
  page,
  isMobile
}) => {
  await mockPlannerGoals(page);
  await page.goto('/timeline?tab=carat-planner');
  const target = page.locator('[data-target-id="support-goals"]');
  const widths = isMobile
    ? [320, 359, 360, 375, 390, 430, 453, 454, 480, 520, 600, 640]
    : [768, 812, 840, 960, 1024, 1272, 1280, 1384, 1440, 1536, 1920];

  async function measureRows() {
    const heights = [];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await target.scrollIntoViewIfNeeded();
      const bounds = await target.evaluate((row) => {
        const { height, left, right, top, bottom } = row.getBoundingClientRect();
        const contents = row.querySelectorAll(
          '.goal-preview, .draw-odds, .joint, .target-controls, .target-actions > .ui-button, .banner-range, .funding, .crystal-control, .crystal-control input'
        );
        const fits = Array.from(contents).every((item) => {
          const box = item.getBoundingClientRect();
          return (
            box.width > 0 &&
            box.height > 0 &&
            box.left >= left &&
            box.right <= right &&
            box.top >= top &&
            box.bottom <= bottom
          );
        });

        const fields = Array.from(
          row.querySelectorAll('.target-controls input, .crystal-control input')
        );
        const inline = fields.every((field, index) => {
          const box = field.getBoundingClientRect();
          const previous = fields[index - 1]?.getBoundingClientRect();
          if (!previous) return true;

          return Math.abs(box.top - previous.top) <= 1 && box.left > previous.right;
        });

        const readable = fields.every((field) => field.scrollWidth <= field.clientWidth);
        const controls = Array.from(row.querySelectorAll('.stepper, .crystal-input'));
        const labels = Array.from(row.querySelectorAll('.pull-heading, .rarity'));

        return {
          height,
          fits: fits && row.scrollWidth <= row.clientWidth,
          inline,
          readable,
          controlBounds: controls.map((control) => {
            const { top, height } = control.getBoundingClientRect();
            return { top, height };
          }),
          labelBottoms: labels.map((label) => label.getBoundingClientRect().bottom)
        };
      });

      expect(bounds.fits, 'Content fits at ' + width).toBe(true);
      expect(bounds.inline, 'Both crystals sit beside Planned pulls at ' + width).toBe(true);
      expect(bounds.readable, 'Field values fit at ' + width).toBe(true);
      expect(bounds.controlBounds).toHaveLength(3);
      const [pulls, ...crystals] = bounds.controlBounds;
      expect(pulls.height).toBe(32);
      for (const control of crystals) {
        expect(control.height).toBe(pulls.height);
        expect(control.top).toBeCloseTo(pulls.top, 0);
      }

      if (width <= 1024) {
        for (const bottom of bounds.labelBottoms) {
          expect(pulls.top - bottom, 'Input label gap at ' + width).toBeCloseTo(3, 0);
        }
      }

      heights.push(bounds.height);
    }

    return heights;
  }

  await expect(target.locator('.goal-preview')).toHaveCount(2);
  await expect(target.locator('.banner-media img')).toBeVisible();
  await expect(target.locator('.joint')).toContainText('%');
  const twoPickups = await measureRows();

  await setPickupDetails(target, true);
  await target
    .getByRole('button', { name: 'Remove Kitasan Black from rate-up goals', exact: true })
    .click();
  await setPickupDetails(target, false);
  await expect(target.locator('.goal-preview')).toHaveCount(1);

  const onePickup = await measureRows();
  expect(twoPickups).toEqual(onePickup);
});

test('Compact crystal inputs keep two-digit plans and balances readable', async ({
  page,
  isMobile
}) => {
  await mockPlannerGoals(page);
  await page.route('**/resources/test/planner_rewards.json*', (route) =>
    route.fulfill({
      json: {
        rewards: [
          {
            id: 'gold',
            label: 'Gold crystals',
            currency: 'gold_full_crystal',
            amount: 99,
            available_at: '2026-09-10T12:00:00Z'
          }
        ]
      }
    })
  );

  await page.goto('/timeline?tab=carat-planner');
  const target = page.locator('[data-target-id="support-goals"]');
  const gold = target.getByLabel('Gold Uncap Crystals planned', { exact: true });
  await gold.fill('20');
  await gold.blur();
  await expect(gold).toHaveValue('20');
  await expect(target.locator('.crystal-control .available').last()).toHaveText('/ 99');

  for (const width of isMobile
    ? [320, 375, 390, 430, 453, 454, 480, 640]
    : [812, 1024, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await target.locator('.crystal-plan').evaluate((controls) => {
      const fields = Array.from(controls.querySelectorAll('input'));
      const inputs = Array.from(controls.querySelectorAll('.crystal-input'));
      return {
        width: Math.max(...inputs.map((input) => input.clientWidth)),
        readable: fields.every((input) => input.scrollWidth <= input.clientWidth)
      };
    });

    expect(layout.width).toBeLessThanOrEqual(isMobile ? 112 : 72);
    expect(layout.readable, 'Crystal inputs fit at ' + width).toBe(true);
  }
});

test('Inline Uncap Crystals update pickup odds and show the available balance before spending', async ({
  page,
  isMobile
}) => {
  await mockPlannerGoals(page);
  if (isMobile) await page.setViewportSize({ width: 320, height: 844 });

  await page.goto('/timeline?tab=carat-planner');
  const target = page.locator('[data-target-id="support-goals"]');
  const kitasanOdds = target.locator('.goal-preview[data-pickup-id="30028"] .draw-odds > strong');
  const specialWeekOdds = target.locator(
    '.goal-preview[data-pickup-id="30001"] .draw-odds > strong'
  );
  const rainbowPlanned = target.getByLabel('Rainbow Uncap Crystals planned', { exact: true });
  const goldPlanned = target.getByLabel('Gold Uncap Crystals planned', { exact: true });
  const balances = target.locator('.crystal-control .available');

  await expect(target.locator('.goal-workspace')).toBeHidden();
  await expect(balances).toHaveText(['/ 3', '/ 0']);
  await expect(rainbowPlanned).toHaveValue('2');
  await expect(goldPlanned).toHaveValue('0');
  await expect(kitasanOdds).toContainText('77.8%');
  await expect(specialWeekOdds).toContainText('44.3%');

  await rainbowPlanned.fill('1');
  await expect(rainbowPlanned).toHaveValue('1');
  await expect(kitasanOdds).toContainText('44.3%');

  await rainbowPlanned.fill('4');
  await goldPlanned.fill('2');
  await expect(balances).toHaveText(['/ 3', '/ 0']);
  await expect(rainbowPlanned).toHaveAccessibleDescription(/3 applied to extra copies/);
  await expect(goldPlanned).toHaveAccessibleDescription(/0 applied to extra copies/);
  await expect(kitasanOdds).toContainText('77.8%');
  await expect(specialWeekOdds).toContainText('77.8%');

  await setPickupDetails(target, true);
  await target.getByRole('button', { name: 'Target options', exact: true }).click();
  await expect(target.locator('.crystal-control')).toHaveCount(2);
  await expect(
    target.getByRole('dialog', { name: 'Target options' }).locator('.crystal-control')
  ).toHaveCount(0);
});

test('Planner rate-up goals preserve copies, crystal details and shared odds across picker changes and reload', async ({
  page,
  isMobile
}, testInfo) => {
  await mockPlannerGoals(page);
  await page.goto('/timeline?tab=carat-planner');
  const target = page.locator('[data-target-id="support-goals"]');
  await expect(target.locator('.goal-preview').first()).toContainText(
    '1 copy required + 2 Rainbow Uncap'
  );
  await setPickupDetails(target, true);
  const selected = target.locator('.selected-goal');
  await expect(selected).toHaveCount(2);
  await expect(selected.first().locator('.individual-chance')).toHaveText('77.8%');
  expect(
    await target.locator('.pickup-art img').evaluateAll((images) =>
      images.every((image) => {
        const box = image.getBoundingClientRect(),
          frame = image.parentElement!.getBoundingClientRect();

        return (
          box.width <= frame.width &&
          box.height <= frame.height &&
          getComputedStyle(image).objectFit === 'contain'
        );
      })
    )
  ).toBe(true);

  const first = selected.filter({ has: page.locator('[aria-label="3 desired copies"]') });
  await expect(first).toContainText('Kitasan Black');
  const kitasan = target.locator('.selected-goal[data-pickup-id="30028"]');
  const increase = kitasan.getByRole('button', {
    name: 'Increase desired copies of Kitasan Black',
    exact: true
  });

  await increase.click();
  await increase.click();
  await expect(kitasan.getByRole('status')).toHaveText('5');
  await expect(increase).toBeDisabled();
  if (isMobile)
    for (const button of await kitasan.getByRole('button').all())
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(32);
  await kitasan
    .getByRole('button', { name: 'Remove Kitasan Black from rate-up goals', exact: true })
    .click();

  await target.getByRole('button', { name: 'Choose rate-ups', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Choose rate-ups', exact: true });
  await expect(
    picker.getByRole('button', { name: 'Select Kitasan Black', exact: true })
  ).toHaveAttribute('aria-pressed', 'false');

  await picker.getByRole('button', { name: 'Select Kitasan Black', exact: true }).click();
  await expect(
    picker.getByRole('button', { name: 'Remove Kitasan Black', exact: true })
  ).toHaveAttribute('aria-pressed', 'true');

  await picker.screenshot({ path: testInfo.outputPath('rate-up-picker.png') });
  await page.keyboard.press('Escape');
  await expect(target.getByRole('button', { name: 'Choose rate-ups', exact: true })).toBeFocused();
  await expect(kitasan.getByRole('status')).toHaveText('5');
  const detailed = target.locator('.advanced-odds');
  if (isMobile) {
    await expect(detailed).not.toHaveAttribute('open');
    await detailed.locator('summary').click();
  }

  await expect(target.getByRole('region', { name: 'Full SSR pool odds' })).toBeVisible();
  const pool = target.locator('.pool-stack');
  expect(
    await pool
      .locator('span')
      .evaluateAll((items) =>
        items.reduce((sum, item) => sum + parseFloat((item as HTMLElement).style.width), 0)
      )
  ).toBeCloseTo(100);
  await expect(target.getByText('Avg selected copies', { exact: true })).toBeVisible();
  await expect(target.locator('.individual-chance').first()).toHaveAttribute(
    'aria-label',
    /chance of at least .*cop(?:y|ies) of Special Week/
  );
  await expect
    .poll(() =>
      selected
        .locator('img')
        .evaluateAll((images) => images.every((image) => image.complete && image.naturalWidth > 0))
    )
    .toBe(true);
  await target.screenshot({ path: testInfo.outputPath('planner-goals.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()!.width
  );
  await page.reload();
  await setPickupDetails(target, true);
  await expect(kitasan.getByRole('status')).toHaveText('5');
  await target.getByRole('button', { name: 'Choose rate-ups', exact: true }).click();
  await picker.getByRole('button', { name: 'Remove Kitasan Black', exact: true }).click();
  await picker.getByRole('button', { name: 'Remove Special Week', exact: true }).click();
  await picker.getByRole('button', { name: 'Close Choose rate-ups', exact: true }).click();
  await expect(selected).toHaveCount(0);
  await expect(target.locator('.goal-chance')).toHaveText('Choose pickups');
  await expect(target.locator('.goal-preview')).toHaveCount(0);
  await expect(detailed).toHaveCount(0);
  await page.reload();
  await setPickupDetails(target, true);
  await expect(selected).toHaveCount(0);
});

test('Planner unavailable rates stay editable and detailed odds fit a narrow mobile viewport', async ({
  page
}, testInfo) => {
  await mockPlannerGoals(page, true);
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/timeline?tab=carat-planner');
  const target = page.locator('[data-target-id="support-goals"]');
  const chance = target.locator('.goal-chance');
  await expect(chance).toContainText('Rates unavailable');
  const layout = await target.evaluate((row) => {
    const odds = row.querySelector('.goal-chance');
    const inputs = row.querySelector('.target-controls');
    if (!odds || !inputs) throw new Error('Missing odds or pull controls');

    return {
      gap: inputs.getBoundingClientRect().top - odds.getBoundingClientRect().bottom,
      fits: odds.scrollWidth <= odds.clientWidth
    };
  });

  expect(layout.gap).toBeGreaterThanOrEqual(0);
  expect(layout.fits).toBe(true);
  await setPickupDetails(target, true);
  await target.locator('.advanced-odds>summary').click();
  await expect(
    target.getByText('Published pickup rates are unavailable for the selected goals.')
  ).toBeVisible();
  await target.getByRole('button', { name: 'Choose rate-ups', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Choose rate-ups', exact: true });
  await expect(
    picker.getByRole('button', { name: 'Remove Special Week', exact: true })
  ).toBeVisible();

  const box = (await picker.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  await picker.getByRole('button', { name: 'Close Choose rate-ups', exact: true }).click();
  await target.screenshot({ path: testInfo.outputPath('unavailable-goals-320.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await target
    .locator('.selected-goal[data-pickup-id="30001"]')
    .getByRole('button', { name: 'Remove Special Week from rate-up goals', exact: true })
    .click();

  await expect(target.locator('.goal-chance')).not.toContainText('unavailable');
});
