import { expect, test, replaceQuery, setSliderValue } from './fixtures/test';
import {
  mockVeteranProfile,
  mockCharacterCatalog,
  profile,
  veteran,
  gameArt
} from './fixtures/api';
import factorLoadingState from '../fixtures/resources/factors.json' with { type: 'json' };

test('cards show compact affinity above combined sparks and retain inline stats and skills', async ({
  page
}, testInfo) => {
  await mockVeteranProfile(page);
  await page.route('**/resources/**/affinity.json*', (route) =>
    route.fulfill({
      json: {
        chars: [1011, 1067, 1088],
        aff2: [0, 10, 15, 10, 0, 20, 15, 20, 0],
        aff3: Array(27).fill(0)
      }
    })
  );

  await page.goto('/veterans/123456789012');
  const card = page.locator('.veteran-card').first();
  await expect(
    card.getByRole('button', { name: 'View Grass Wonder details', exact: true })
  ).toBeVisible();

  await expect(page.getByRole('tablist', { name: 'Veteran workbench' })).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'Filter veterans' })).toHaveCount(
    testInfo.project.name === 'chromium' ? 1 : 0
  );

  await expect(card.locator('.card-aptitudes')).toBeVisible();
  await expect(card.locator('.affinity-sources')).toBeVisible();
  await expect(card.locator('.learned-skills')).toBeVisible();
  await expect(card.locator('.spark-group[data-tone="white"]')).toBeVisible();
  await expect(card.locator('details')).toHaveCount(0);
  const cardSize = (await card.boundingBox())!;
  expect(cardSize.height).toBeLessThan(640); // Includes the source selector and touch-sized expansion controls.
  await expect(card.getByLabel('Main affinity: 25', { exact: true })).toBeVisible();
  await expect(card.getByLabel('P1 affinity: 10', { exact: true })).toBeVisible();
  await expect(card.getByLabel('P2 affinity: 15', { exact: true })).toBeVisible();
  const points = card.locator('footer .skill-points');
  await expect(points).toHaveText('200 SP');
  await expect(points).toHaveAttribute('title', /base cost of learned skills/);
  await expect(card.locator('.stat-total')).toHaveText('5,020 Total Stats');
  await expect(page.getByRole('navigation', { name: 'Browse by distance' })).toHaveCount(0);
  const name = (await card.locator('.skill-name').first().boundingBox())!;
  const level = (await card.locator('.skill-level').first().boundingBox())!;
  expect(Math.abs(name.y + name.height - level.y - level.height)).toBeLessThan(3);
  await expect(card.locator('.card-annotations')).toHaveCount(0);
  const affinity = (await card.locator('.card-affinity').boundingBox())!;
  expect(affinity.height).toBeLessThan(110); // Includes the enlarged parent portraits.
  await expect(card.locator('.affinity-parents')).toContainText('Satono Diamond');
  await expect(card.locator('.affinity-parents')).toContainText('Satono Crown');
  expect(affinity.y + affinity.height).toBeLessThanOrEqual(
    (await card.locator('.sparks').boundingBox())!.y
  );
  const matchedSpark = card.getByRole('button', {
    name: 'Filter by Speed: 6 stars (family total)',
    exact: true
  });

  const chip = matchedSpark.locator('.spark');
  const initial = await chip.evaluate((element) => {
    const style = getComputedStyle(element);
    return { border: style.borderColor, fill: style.backgroundColor };
  });

  await matchedSpark.click();
  await expect(page.locator('.active-filter-chips')).toContainText(
    'Speed total 6★+ (Own + P1 + P2)'
  );
  await expect(matchedSpark).toHaveCSS('outline-style', 'none');
  await expect(chip).toHaveCSS('border-color', initial.border);
  await expect(chip).toHaveCSS('box-shadow', 'none');
  await expect(chip).not.toHaveCSS('background-color', initial.fill);
  await expect(card.locator('.spark.matched')).toHaveCount(1);
  await card.screenshot({ path: testInfo.outputPath('matched-spark.png') });
  await page
    .getByRole('button', { name: 'Remove Speed total 6★+ (Own + P1 + P2)', exact: true })
    .click();

  await expect(card.locator('.spark.matched')).toHaveCount(0);
  await expect(card.locator('.card-aptitudes')).toBeVisible();
  await expect(card.locator('.affinity-sources')).toBeVisible();
  await card
    .getByRole('button', { name: /^Filter by learned skill/ })
    .first()
    .click();

  await expect(page.locator('.veteran-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(card.locator('.learned-skills')).toBeVisible();
  await page.getByRole('button', { name: 'Display options', exact: true }).click();
  await page.getByRole('combobox', { name: 'Stats', exact: true }).click();
  await page.getByRole('option', { name: 'Base stats', exact: true }).click();
  await expect(card.locator('[data-stat="speed"] dd')).toHaveText('1,205');
  await expect(card.locator('.stat-total')).toHaveText('5,015 Total Stats');
  await page.getByRole('combobox', { name: 'Mood', exact: true }).click();
  await page.getByRole('option', { name: 'Great (+4%)', exact: true }).click();
  await expect(card.locator('[data-stat="speed"] dd')).toHaveText('1,253.2');
  await expect(card.locator('.stat-total')).toHaveText('5,215.6 Total Stats');
  await page.screenshot({ path: testInfo.outputPath('veteran-card.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width
  );
});

test('a 7★ Speed search counts only Own, P1 and P2 and shows grandparent matches separately', async ({
  page,
  isMobile
}) => {
  const [firstParent, secondParent, grandparent] = veteran.succession_chara_array;
  const fourStarFamily = {
    ...veteran,
    factors: [102],
    succession_chara_array: [
      { ...firstParent, factor_id_array: [102] },
      { ...secondParent, factor_id_array: [203] },
      { ...grandparent, factor_id_array: [103] }
    ]
  };
  const sevenStarFamily = {
    ...veteran,
    id: 2,
    trained_chara_id: 992,
    factors: [102],
    succession_chara_array: [
      { ...firstParent, factor_id_array: [102] },
      { ...secondParent, factor_id_array: [103] },
      { ...grandparent, factor_id_array: [203] }
    ]
  };

  await page.route('**/api/v4/user/profile/123456789012', (route) =>
    route.fulfill({ json: { ...profile, veterans: [fourStarFamily, sevenStarFamily] } })
  );
  await page.goto('/veterans/123456789012');
  const cards = page.locator('.veteran-card');
  await expect(cards).toHaveCount(2);

  if (isMobile) await page.getByRole('button', { name: 'Filters', exact: true }).click();

  await page.getByRole('button', { name: 'Blue stats', exact: true }).click();
  await page.getByRole('button', { name: 'Add Speed spark', exact: true }).click();
  await setSliderValue(page.getByRole('slider', { name: 'Stars minimum' }), 7);

  await expect(cards).toHaveCount(1);
  await expect(cards.locator('.spark.matched .level')).toHaveText('7');
  await expect(page.locator('.active-filter-chips')).toContainText(
    'Speed total 7★+ (Own + P1 + P2)'
  );
  await page.screenshot({ path: test.info().outputPath('combined-speed.png') });

  await page.getByRole('combobox', { name: 'Where to match' }).click();
  await expect(page.getByRole('option', { name: /generations?/i })).toHaveCount(0);
  await page.getByRole('option', { name: 'Grandparents', exact: true }).click();
  await expect(cards).toHaveCount(0);
  await setSliderValue(page.getByRole('slider', { name: 'Stars minimum' }), 3);

  if (isMobile) await page.getByRole('button', { name: 'Show 1 veteran' }).click();

  await expect(cards).toHaveCount(1);
  const familySpeed = cards.getByRole('button', {
    name: 'Filter by Speed: 4 stars (family total)'
  });
  await expect(familySpeed).toBeVisible();
  await expect(familySpeed.locator('.matched')).toHaveCount(0);
  const grandparents = page.getByRole('group', { name: 'Grandparents', exact: true });
  await expect(grandparents.locator('.spark.matched .level')).toHaveText('3');
  await cards.screenshot({ path: test.info().outputPath('grandparent-match.png') });

  await page.getByRole('button', { name: 'Display options' }).click();
  await page.getByRole('combobox', { name: 'View', exact: true }).click();
  await page.getByRole('option', { name: 'Table', exact: true }).click();

  const table = page.getByRole('region', { name: 'Veteran comparison' });
  await expect(table.getByRole('group', { name: 'Grandparents' })).toBeVisible();
  await expect(grandparents.locator('.spark.matched .level')).toHaveText('3');
});

test('spark filters support exact stars, scope and family totals without opening unrelated filters', async ({
  page
}, testInfo) => {
  await mockVeteranProfile(page);
  await page.goto('/veterans/123456789012');
  await expect(page.locator('.veteran-card')).toHaveCount(1);
  if (page.viewportSize()!.width < 1024)
    await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('button', { name: 'Blue stats', exact: true }).click();
  await expect(page.locator('.filters')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add Speed spark', exact: true }).click();
  await expect(page.locator('.spark-browser')).toHaveCount(0);
  const scopeControl = page.getByRole('combobox', { name: 'Where to match', exact: true });
  const minimum = page.getByRole('slider', { name: 'Stars minimum', exact: true });
  const maximum = page.getByRole('slider', { name: 'Stars maximum', exact: true });
  await expect(scopeControl).toContainText('Own + P1 + P2');
  for (const [label, cap] of [
    ['Own', 3],
    ['P1 + P2', 6],
    ['Grandparents', 12],
    ['P1', 3],
    ['P2', 3],
    ['Own + P1 + P2', 9]
  ] as const) {
    await scopeControl.click();
    await page.getByRole('option', { name: label, exact: true }).click();
    await expect(minimum).toHaveAttribute('min', '1');
    await expect(maximum).toHaveAttribute('max', String(cap));
  }

  await minimum.press('End');
  await scopeControl.click();
  await page.getByRole('option', { name: 'Own', exact: true }).click();
  await expect(minimum).toHaveValue('3');
  await expect(maximum).toHaveValue('3');
  await scopeControl.click();
  await page.getByRole('option', { name: 'Own + P1 + P2', exact: true }).click();
  await page.getByRole('button', { name: 'Spark options for rule 1', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Sum stars across family', exact: true }).uncheck();
  await page.keyboard.press('Escape');
  await expect(scopeControl).toContainText('Any slot');
  await expect(maximum).toHaveAttribute('max', '3');
  await page.getByRole('slider', { name: 'Stars minimum', exact: true }).press('Home');
  await page.getByRole('slider', { name: 'Stars minimum', exact: true }).press('ArrowRight');
  await page.getByRole('slider', { name: 'Stars maximum', exact: true }).press('Home');
  await expect(page.getByRole('slider', { name: 'Stars minimum', exact: true })).toHaveValue('2');
  await expect(page.getByRole('slider', { name: 'Stars maximum', exact: true })).toHaveValue('2');
  await expect(page.locator('.veteran-card')).toHaveCount(0);

  const scope = page.getByRole('combobox', { name: 'Where to match', exact: true });
  await expect(scope).toBeVisible();
  await expect(page.locator('.rule-heading').getByRole('button')).toHaveCount(2);
  await scope.click();
  const scopeMenu = page.getByRole('listbox', { name: 'Where to match', exact: true });
  await expect(scopeMenu).toBeVisible();
  await expect
    .poll(async () => {
      const menu = (await scopeMenu.boundingBox())!,
        control = (await scope.boundingBox())!,
        viewport = page.viewportSize()!;

      return (
        (menu.y + menu.height <= control.y + 1 || menu.y >= control.y + control.height - 1) &&
        menu.x >= 0 &&
        menu.x + menu.width <= viewport.width + 1 &&
        menu.y >= 0 &&
        menu.y + menu.height <= viewport.height + 1
      );
    })
    .toBe(true);

  await page.screenshot({ path: testInfo.outputPath('spark-scope-select.png') });
  await page.getByRole('option', { name: 'Own', exact: true }).click();
  await expect(page.getByText('No veterans match your filters.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Spark options for rule 1', exact: true }).click();
  const options = page.getByRole('dialog', { name: 'Spark options for rule 1', exact: true });
  await options.getByRole('checkbox', { name: 'Sum stars across family', exact: true }).check();
  await page.screenshot({ path: testInfo.outputPath('spark-options.png') });
  await page.keyboard.press('Escape');
  await expect(options).not.toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Spark options for rule 1', exact: true })
  ).toBeFocused();

  await scope.click();
  await page.getByRole('option', { name: 'Own + P1 + P2', exact: true }).click();
  await expect(scope).toContainText('Own + P1 + P2');
  await scope.press('ArrowDown');
  await scope.press('Escape');
  await expect(scope).toHaveAttribute('aria-expanded', 'false');
  await expect(scope).toBeFocused();
  if (page.viewportSize()!.width < 1024)
    await expect(page.getByRole('dialog', { name: 'Filter veterans', exact: true })).toBeVisible();
  await page.getByRole('slider', { name: 'Stars minimum', exact: true }).press('Home');
  for (let i = 1; i < 6; i++)
    await page.getByRole('slider', { name: 'Stars minimum', exact: true }).press('ArrowRight');
  await expect(page.locator('.veteran-card')).toHaveCount(1);
  await page.getByRole('slider', { name: 'Stars minimum', exact: true }).press('Home');
  for (let i = 1; i < 7; i++)
    await page.getByRole('slider', { name: 'Stars minimum', exact: true }).press('ArrowRight');
  await expect(page.locator('.veteran-card')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('spark-filters.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width
  );
  await page.getByRole('button', { name: 'Aptitude', exact: true }).click();
  const browser = (await page.locator('.spark-browser').boundingBox())!;
  expect(browser.y + browser.height).toBeLessThanOrEqual(
    (await page.locator('.requirements').boundingBox())!.y
  );
  await page.screenshot({ path: testInfo.outputPath('add-spark-above.png') });
  await page.getByRole('button', { name: 'Add Dirt spark', exact: true }).click();
  await expect(page.locator('.veteran-card')).toHaveCount(0);
  const operator = page.getByRole('radiogroup', { name: 'Rule 2 operator', exact: true });
  await operator.getByRole('radio', { name: 'OR', exact: true }).click();
  await expect(page.locator('.veteran-card')).toHaveCount(1);
  await expect(page.locator('.veteran-card .spark.matched .name')).toHaveText('Dirt');
  await operator.getByRole('radio', { name: 'AND', exact: true }).click();
  await expect(page.locator('.veteran-card')).toHaveCount(0);
  await operator.getByRole('radio', { name: 'OR', exact: true }).click();
  await expect(page.locator('.veteran-card')).toHaveCount(1);
  const secondRule = page.locator('.requirement').nth(1);
  await secondRule.getByRole('combobox', { name: 'Where to match', exact: true }).click();
  await page.getByRole('option', { name: 'Own', exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath('two-spark-rules.png') });
  await expect(operator.getByRole('radio', { name: 'OR', exact: true })).toBeChecked();
  await secondRule.getByRole('slider', { name: 'Stars maximum', exact: true }).press('End');
  await secondRule.getByRole('slider', { name: 'Stars maximum', exact: true }).press('ArrowLeft');
  await expect(page.locator('.veteran-card')).toHaveCount(0);
  await secondRule.getByRole('slider', { name: 'Stars maximum', exact: true }).press('End');
  await expect(page.locator('.veteran-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Remove rule 1', exact: true }).click();
  if (page.viewportSize()!.width < 1024)
    await page.getByRole('button', { name: 'Show 1 veteran', exact: true }).click();
  await expect(page.locator('.veteran-card')).toHaveCount(1);
});

test('spark browsing keeps optional settings in one menu and retains range editing', async ({
  page
}, testInfo) => {
  await mockVeteranProfile(page);
  const unique = Number(factorLoadingState.find((factor) => factor.text === 'Shooting Star')!.id);
  await page.route('**/api/v4/user/profile/123456789012', (route) =>
    route.fulfill({
      json: {
        trainer: { account_id: '123456789012', name: 'Spark trainer' },
        veterans: [{ ...veteran, factors: [103, 1203, unique * 10 + 3] }]
      }
    })
  );

  await page.goto('/veterans/123456789012');
  if (page.viewportSize()!.width < 1024)
    await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('button', { name: 'Unique', exact: true }).click();
  const matcher = page.locator('.spark-matcher');
  const uniqueSearch = matcher.getByRole('searchbox', {
    name: 'Search unique sparks',
    exact: true
  });

  await uniqueSearch.fill('special WEEK');
  const shooting = matcher.getByRole('button', { name: 'Add Shooting Star spark', exact: true });
  await expect(shooting).toContainText('Shooting Star');
  await expect(shooting.locator('img')).toHaveAttribute('src', gameArt('skills/icons/20013.webp'));
  await uniqueSearch.fill('not a real unique');
  await expect(
    matcher.getByText('No characters or unique skills match.', { exact: true })
  ).toBeVisible();

  await uniqueSearch.fill('shooting star');
  await expect(shooting).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('unique-choices.png') });
  await shooting.click();
  await expect(page.locator('.veteran-card')).toHaveCount(1);
  await expect(matcher.getByRole('slider', { name: 'Stars minimum', exact: true })).toBeFocused();
  await expect(matcher.locator('.spark-browser')).toHaveCount(0);
  expect((await matcher.locator('.requirement').boundingBox())!.height).toBeLessThan(
    page.viewportSize()!.width < 1024 ? 135 : 95
  );
  await matcher.getByRole('combobox', { name: 'Where to match', exact: true }).click();
  await page.getByRole('option', { name: 'Own', exact: true }).click();
  await matcher.getByRole('slider', { name: 'Stars minimum', exact: true }).press('End');
  await matcher.getByRole('button', { name: 'Spark options for rule 1', exact: true }).click();
  await matcher.getByRole('combobox', { name: 'Spark', exact: true }).click();
  await page.getByRole('option', { name: 'Certain Victory', exact: true }).click();
  await expect(matcher.getByRole('slider', { name: 'Stars maximum', exact: true })).toHaveValue(
    '3'
  );

  await expect(page.locator('.veteran-card')).toHaveCount(0);
  await expect(matcher.getByRole('slider', { name: 'Stars minimum', exact: true })).toHaveValue(
    '3'
  );

  await matcher.getByRole('button', { name: 'Duplicate rule 1', exact: true }).click();
  await expect(matcher.locator('.requirement')).toHaveCount(2);
  await matcher.getByRole('button', { name: 'Remove rule 1', exact: true }).click();
  await expect(matcher.getByRole('slider', { name: 'Stars minimum', exact: true })).toHaveValue(
    '3'
  );

  await page.getByRole('button', { name: 'Clear Sparks', exact: true }).click();
  await page.getByRole('button', { name: 'Skill / race', exact: true }).click();
  await matcher.getByRole('button', { name: 'Skills', exact: true }).click();
  await matcher.getByRole('combobox', { name: 'Spark type', exact: true }).click();
  await page.getByRole('option', { name: 'Recovery', exact: true }).click();
  await expect(matcher.locator('.factor-result').first()).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('skill-choices.png') });
  const whiteSearch = matcher.getByRole('searchbox', {
    name: 'Search skills and races',
    exact: true
  });

  await whiteSearch.fill('February');
  await expect(matcher.locator('.factor-result')).toHaveCount(0);
  await matcher.getByRole('button', { name: 'Races', exact: true }).click();
  await expect(whiteSearch).toHaveValue('February');
  await expect(matcher.locator('.factor-result')).toHaveCount(1);
  await whiteSearch.fill('not a real race');
  await expect(matcher.locator('.factor-result')).toHaveCount(0);
  await whiteSearch.fill('');
  await expect(matcher.locator('.factor-result').first()).toBeVisible();
  await whiteSearch.fill('february');
  await page.screenshot({ path: testInfo.outputPath('race-search.png') });
  await matcher.getByRole('button', { name: 'February S.', exact: true }).click();
  await expect(matcher.getByRole('slider', { name: 'Stars minimum', exact: true })).toBeFocused();
  await matcher.getByRole('button', { name: 'Spark options for rule 1', exact: true }).click();
  await matcher.getByRole('combobox', { name: 'Spark', exact: true }).click();
  await page.getByRole('option', { name: 'Arima Kinen', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(matcher.locator('.rule-name')).toContainText('Arima Kinen');
  expect(await matcher.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: testInfo.outputPath('selected-spark-row.png') });
});

test('sidebar controls expand fifty sparks inline, switch sources and keep skills mutually exclusive', async ({
  page
}, testInfo) => {
  const white = factorLoadingState
    .filter((factor) => ![0, 1, 5].includes(factor.type))
    .slice(0, 50);

  const unique = factorLoadingState.find((factor) => factor.type === 5)!;
  const sparkIds = [
    103,
    1203,
    Number(unique.id) * 10 + 3,
    ...white.map((factor) => Number(factor.id) * 10 + 2)
  ];

  await page.route('**/api/v4/user/profile/123456789012', (route) =>
    route.fulfill({
      json: {
        trainer: { account_id: '123456789012', name: 'Spark trainer' },
        veterans: [
          {
            ...veteran,
            distance_type: null,
            factors: sparkIds,
            succession_chara_array: veteran.succession_chara_array.map((parent) => ({
              ...parent,
              factor_id_array: [10, 20].includes(parent.position_id)
                ? sparkIds
                : parent.factor_id_array
            }))
          }
        ]
      }
    })
  );

  await page.goto('/veterans/123456789012');
  const card = page.locator('.veteran-card').first();
  await expect(card.locator('.white-count')).toContainText('50 white');
  await expect(card.locator('.race-style')).toHaveText('Pace');
  const sources = page.getByRole('radiogroup', { name: 'Spark source' });
  const expanded = page.getByRole('radiogroup', { name: 'Expanded card section' });
  const openDisplay = async () => {
    if (page.viewportSize()!.width < 1024)
      await page.getByRole('button', { name: 'Filters', exact: true }).click();
  };

  const closeDisplay = async () => {
    if (page.viewportSize()!.width < 1024)
      await page
        .getByRole('dialog', { name: 'Filter veterans' })
        .getByRole('button', { name: /^Show \d+ veterans?$/ })
        .click();
  };

  const chooseDisplay = async (group: 'source' | 'expanded', name: string) => {
    await openDisplay();
    const control = (group === 'source' ? sources : expanded).getByRole('radio', {
      name,
      exact: true
    });

    await control.click();
    await expect(control).toBeChecked();
    await closeDisplay();
  };

  await expect(card.getByRole('radiogroup')).toHaveCount(0);
  await openDisplay();
  await expect(sources.getByRole('radio', { name: 'Combined', exact: true })).toBeChecked();
  await expect(expanded.getByRole('radio', { name: 'Skills', exact: true })).toBeChecked();
  await closeDisplay();
  const initial = (await card.boundingBox())!;
  expect(initial.height).toBeLessThan(650);
  await chooseDisplay('expanded', 'Sparks');
  await expect(card.locator('.spark-group[data-tone="white"] .spark-filter')).toHaveCount(50);
  await expect(card.locator('.skill-list')).not.toBeVisible();
  expect((await card.boundingBox())!.height).toBeGreaterThan(initial.height);
  expect(
    await card
      .locator('.spark-groups')
      .evaluate((element) => element.scrollHeight <= element.clientHeight + 1)
  ).toBe(true);
  await expect(card.getByRole('searchbox')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  for (const source of ['Own', 'P1', 'P2']) {
    await chooseDisplay('source', source);
    await expect(
      card.getByRole('button', {
        name: `Filter by ${white[49].text}: 2 stars (${source})`,
        exact: true
      })
    ).toBeVisible();
  }

  await openDisplay();
  await sources.getByRole('radio', { name: 'P1', exact: true }).click();
  await sources.getByRole('radio', { name: 'P1', exact: true }).press('Home');
  await expect(sources.getByRole('radio', { name: 'Combined', exact: true })).toBeChecked();
  await closeDisplay();
  await card.screenshot({ path: testInfo.outputPath('fifty-parent-sparks.png') });
  const target = white[49];
  await card
    .getByRole('button', {
      name: 'Filter by ' + target.text + ': 6 stars (family total)',
      exact: true
    })
    .click();

  await expect(page.locator('.active-filter-chips')).toContainText(
    target.text + ' total 6★+ (Own + P1 + P2)'
  );
  await expect(card.locator('.sparks .matched').first()).toBeVisible();
  await expect(card.locator('.card-aptitudes')).toBeVisible();
  await expect(card.locator('.learned-skills')).toBeVisible();
  await chooseDisplay('expanded', 'Skills');
  await expect(card.locator('.skill-list')).toBeVisible();
  // A selected white spark remains visible in the compact preview.
  await expect(card.locator('.spark-group[data-tone="white"] .spark-filter')).toHaveCount(1);
  await chooseDisplay('expanded', 'Neither');
  await expect(card.locator('.skill-list')).not.toBeVisible();
  await chooseDisplay('expanded', 'Sparks');
  await chooseDisplay('source', 'P1');
  await card
    .getByRole('button', { name: 'Filter by ' + target.text + ': 2 stars (P1)', exact: true })
    .click();

  await expect(page.locator('.active-filter-chips')).toContainText('P1');
  await expect(card.locator('.skill-list')).not.toBeVisible();
  await card.getByRole('button', { name: 'View Grass Wonder details', exact: true }).click();
  const detail = page.getByRole('dialog', { name: 'Grass Wonder', exact: true });
  await expect(detail.locator('.spark-list .spark-token')).toHaveCount(53);
  await expect(detail.getByRole('searchbox')).toHaveCount(0);
  for (const region of ['.spark-list', '.skill-list', '.race-list']) {
    expect(
      await detail.locator(region).evaluate((el) => el.scrollHeight <= el.clientHeight + 1)
    ).toBe(true);
  }

  await expect(
    detail.locator('.spark-list .spark-token').filter({ hasText: target.text })
  ).toHaveAttribute('aria-label', target.text + ': 6 stars total. Main 2, P1 2, P2 2.');

  await detail.getByRole('radio', { name: 'Satono Diamond Parent 1', exact: true }).check();
  await expect(
    detail.locator('.spark-list .spark-token').filter({ hasText: target.text })
  ).toHaveAttribute('aria-label', target.text + ': 2 stars.');

  await detail.locator('.race-section').scrollIntoViewIfNeeded();
  expect(await detail.locator('.dialog-panel > .content').evaluate((el) => el.scrollTop > 0)).toBe(
    true
  );
  await detail.screenshot({ path: testInfo.outputPath('details-single-scroll.png') });
  await detail.getByRole('button', { name: 'Close dialog', exact: true }).focus();
  await page.keyboard.press('Escape');
  await expect(detail).not.toBeVisible();
  await expect(
    card.getByRole('button', { name: 'View Grass Wonder details', exact: true })
  ).toBeFocused();

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width
  );
});

test('filter categories stay exclusive and UQL filters live alongside visual filters', async ({
  page
}, testInfo) => {
  await mockVeteranProfile(page);
  await page.goto('/veterans/123456789012');
  await expect(page.locator('.filters,.inline-spark-filters')).toHaveCount(0);
  if (page.viewportSize()!.width < 1024)
    await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('button', { name: 'Blue stats', exact: true }).click();
  await page.getByRole('button', { name: 'Include / Exclude Umas', exact: true }).click();
  await expect(page.locator('.inline-spark-filters')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Add included characters to This veteran', exact: true })
  ).toBeVisible();

  await page.getByRole('button', { name: 'Include / Exclude Umas', exact: true }).click();
  await page.getByRole('button', { name: 'Include / Exclude Umas', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Add included characters to This veteran', exact: true })
  ).toBeVisible();

  await page.getByRole('button', { name: 'Stats & SP', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Add included characters to This veteran', exact: true })
  ).toHaveCount(0);

  await setSliderValue(page.getByRole('slider', { name: 'SP total minimum', exact: true }), 250);
  await expect(page.locator('.veteran-card')).toHaveCount(0);
  await setSliderValue(page.getByRole('slider', { name: 'SP total minimum', exact: true }), 200);
  await expect(page.locator('.veteran-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Advanced', exact: true }).click();
  const editor = page.locator('.cm-content');
  await expect(editor).toBeVisible();
  const queryPanel = page.getByRole('region', { name: 'Collection query editor', exact: true });
  expect((await editor.boundingBox())!.width).toBeGreaterThan(
    page.viewportSize()!.width >= 1024 ? 600 : 280
  );
  await expect(queryPanel.locator('.cm-editor')).toHaveCSS('font-size', '13px');
  expect((await queryPanel.locator('.cm-scroller').boundingBox())!.height).toBeGreaterThanOrEqual(
    180
  );
  await expect(page.getByRole('button', { name: 'Apply query', exact: true })).toHaveCount(0);
  await expect(queryPanel.locator('.uql-doc-article')).toHaveCount(0);
  await replaceQuery(editor, 'Main Speed = 3 and GP1 Speed = 3');
  await expect(page.locator('.veteran-card')).toHaveCount(1);
  await expect(page.locator('.active-filter-chips')).toContainText('SP total ≥ 200');
  await expect(page.locator('.active-filter-chips')).toContainText('UQL query');
  const matches = page.locator('.veteran-card .query-matches');
  await expect(matches).toContainText('Main Speed');
  await expect(matches).toContainText('P1 Speed');
  await replaceQuery(editor, 'Speed > 4');
  await expect(matches.locator('.spark')).toHaveCount(1);
  await expect(matches).toContainText('6');
  await expect(page.locator('.veteran-card .sparks .spark.matched')).toHaveCount(1);
  await replaceQuery(editor, 'Stamina = 0');
  await expect(matches).toContainText('Stamina');
  await expect(matches).not.toContainText('Speed');
  await expect(page.locator('.veteran-card .sparks .spark.matched')).toHaveCount(0);
  await queryPanel.screenshot({ path: testInfo.outputPath('wide-uql-editor.png') });
  await page.screenshot({ path: testInfo.outputPath('uql-matches.png'), fullPage: true });
  await replaceQuery(editor, 'Stamina > 4');
  await expect(page.locator('.veteran-card')).toHaveCount(0);
  await replaceQuery(editor, 'Speed >');
  await expect(
    page.getByText('Showing results for your last valid query.', { exact: true })
  ).toBeVisible();

  await expect(page.locator('.veteran-card')).toHaveCount(0);
  await page.keyboard.insertText(' 4');
  await expect(page.locator('.veteran-card')).toHaveCount(1);
  await replaceQuery(editor, 'GP2 Speed >= 1');
  await expect(page.locator('.veteran-card')).toHaveCount(0);
  await replaceQuery(editor, 'unknown_field = 1');
  await expect(editor).toHaveAttribute('aria-invalid', 'true');
  await expect(
    page.getByText('Showing results for your last valid query.', { exact: true })
  ).toBeVisible();

  await expect(page.locator('.veteran-card')).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove UQL query', exact: true }).click();
  await expect(page.locator('.veteran-card')).toHaveCount(1);
  await expect(matches).toHaveCount(0);
  await expect(page.locator('.veteran-card .sparks .spark.matched')).toHaveCount(0);
  await replaceQuery(editor, 'Speed > 4');
  await expect(matches).toContainText('Speed');
  await editor.evaluate((node) => node.setAttribute('data-kept-editor', 'true'));
  await page.getByRole('button', { name: 'Hide editor', exact: true }).click();
  await expect(editor).not.toBeVisible();
  if (page.viewportSize()!.width < 1024)
    await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('button', { name: 'Advanced', exact: true }).click();
  await expect(editor).toHaveText('where Speed > 4');
  await expect(editor).toBeFocused();
  await expect(editor).toHaveAttribute('data-kept-editor', 'true');
  await replaceQuery(editor, '');
  await expect(page.locator('.veteran-card')).toHaveCount(1);
  await expect(matches).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Remove UQL query', exact: true })).toHaveCount(0);
  await replaceQuery(editor, '   ');
  await expect(queryPanel.locator('.uql-status')).toHaveText('UQL');
  await expect(page.getByRole('button', { name: 'Remove UQL query', exact: true })).toHaveCount(0);
  await expect(
    page.getByText('Results update as you type, alongside your other filters.', { exact: true })
  ).toBeVisible();

  await page.screenshot({ path: testInfo.outputPath('collection-uql.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width
  );
});

test('UQL accepts typing while name catalogs load and applies it when ready', async ({ page }) => {
  await mockVeteranProfile(page);
  let releaseNames!: () => void;
  const namesReady = new Promise<void>((resolve) => (releaseNames = resolve));
  await page.route('**/resources/**/support-cards-db.json*', async (route) => {
    await namesReady;
    await route.fallback();
  });

  try {
    await page.goto('/veterans/123456789012');
    if (page.viewportSize()!.width < 1024)
      await page.getByRole('button', { name: 'Filters', exact: true }).click();
    await page.getByRole('button', { name: 'Advanced', exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'UQL query', exact: true });
    await expect(editor).toBeVisible();
    await expect(editor).toBeFocused();
    await expect(page.getByText('Loading query names…', { exact: true })).toBeVisible();
    await replaceQuery(editor, 'Speed > 4');
    await expect(editor).toContainText('Speed');
    await expect(
      page.getByText('Loading names before applying your query…', { exact: true })
    ).toBeVisible();

    await expect(page.locator('.veteran-card .query-matches')).toHaveCount(0);
    releaseNames();
    await expect(page.locator('.veteran-card .query-matches')).toContainText('Speed');
    await expect(editor).toBeFocused();
    await page.getByRole('button', { name: 'Clear UQL', exact: true }).click();
    await expect(page.locator('.veteran-card .query-matches')).toHaveCount(0);
    await expect(editor).toBeFocused();
  } finally {
    releaseNames();
  }
});

test('target Uma updates affinity, sorting, filters and planner transfer and can be cleared', async ({
  page
}, testInfo) => {
  await mockVeteranProfile(page);
  await mockCharacterCatalog(page);
  await page.route('**/resources/**/affinity.json*', (route) =>
    route.fulfill({
      json: {
        chars: [1011, 1067, 1088],
        aff2: [0, 10, 15, 10, 0, 20, 15, 20, 0],
        aff3: Array(27).fill(2)
      }
    })
  );

  await page.route('**/api/v4/user/profile/123456789012', (route) =>
    route.fulfill({
      json: {
        ...profile,
        veterans: [
          veteran,
          { ...veteran, id: 2, trained_chara_id: 2, card_id: 106701, speed: 1100 }
        ]
      }
    })
  );

  await page.goto('/veterans/123456789012');
  await expect(
    page.locator('.veteran-card').first().getByLabel('Main affinity: 25', { exact: true })
  ).toBeVisible();

  await expect(page.locator('.collection-header .affinity-target')).toHaveCount(0);
  if (page.viewportSize()!.width < 1024)
    await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('button', { name: 'Pick target character', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Select Character', exact: true });
  await picker
    .getByRole('searchbox', { name: 'Search characters', exact: true })
    .fill('Satono Crown');

  await picker.getByRole('radio', { name: 'Satono Crown', exact: true }).click();
  await expect(picker).not.toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Change target character', exact: true })
  ).toHaveText('Change');

  await page.getByRole('button', { name: 'Change target character', exact: true }).focus();
  await page.getByRole('button', { name: 'Change target character', exact: true }).press('Enter');
  await expect(picker).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('button', { name: 'Change target character', exact: true })
  ).toBeFocused();

  await page
    .locator('.affinity-target')
    .screenshot({ path: testInfo.outputPath('target-filter.png') });

  if (page.viewportSize()!.width < 1024)
    await page.getByRole('button', { name: 'Show 2 veterans', exact: true }).click();
  const grass = page
    .locator('.veteran-card')
    .filter({ has: page.getByRole('button', { name: 'View Grass Wonder details', exact: true }) });

  await expect(grass.getByLabel('Target affinity: 19', { exact: true })).toBeVisible();
  await expect(grass.locator('.card-affinity')).toContainText('For Satono Crown');
  if (page.viewportSize()!.width < 1024) {
    await page.getByRole('button', { name: 'Sort veterans', exact: true }).click();
    await page.getByRole('button', { name: 'Affinity', exact: true }).click();
    await page.getByRole('button', { name: 'Show 2 veterans', exact: true }).click();
  } else {
    await page.getByRole('combobox', { name: 'Sort', exact: true }).click();
    await page.getByRole('option', { name: 'Affinity', exact: true }).click();
  }

  await expect(page.locator('.veteran-card').first()).toHaveAttribute(
    'aria-label',
    'Satono Diamond veteran'
  );
  await page.screenshot({ path: testInfo.outputPath('target-affinity.png'), fullPage: true });
  await grass.getByRole('button', { name: 'View Grass Wonder details', exact: true }).click();
  const detail = page.getByRole('dialog', { name: 'Grass Wonder', exact: true });
  await expect(detail.getByLabel('Target affinity: 19', { exact: true })).toBeVisible();
  await expect(detail.locator('.affinity-overview')).toContainText('For Satono Crown');
  await page.evaluate(() => {
    window.open = () => null;
  });

  await detail.getByRole('button', { name: 'Open Planner', exact: true }).click();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('planner_transfer')!).targetCharaId)
  ).toBe(108801);
  await detail.getByRole('button', { name: 'Close dialog', exact: true }).click();
  if (page.viewportSize()!.width < 1024)
    await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('button', { name: 'Inheritance totals', exact: true }).click();
  await setSliderValue(page.getByRole('slider', { name: 'Minimum affinity', exact: true }), 20);
  await expect(page.locator('.veteran-card')).toHaveCount(1);
  await expect(page.locator('.veteran-card')).toHaveAttribute(
    'aria-label',
    'Satono Diamond veteran'
  );
  await page.getByRole('button', { name: 'Clear Inheritance totals', exact: true }).click();
  await expect(page.locator('.veteran-card')).toHaveCount(2);
  await page.reload();
  if (page.viewportSize()!.width < 1024)
    await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Change target Satono Crown', exact: true })
  ).toBeVisible();

  await expect(grass.getByLabel('Target affinity: 19', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Clear target character', exact: true }).click();
  await expect(grass.getByLabel('Main affinity: 25', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('veteran-affinity-target'))).toBeNull();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width
  );
});
