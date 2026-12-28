import { expect, test, type Locator, type Page } from '@playwright/test';
import { mockAdvertising, mockGameArt, mockOwnerProfile, mockResources } from './fixtures/api';
import { mockActiveCareer } from './fixtures/active-career';

async function assertNoHorizontalOverflow(page: Page, contextLabel: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow in ${contextLabel}: scrollWidth=${metrics.scrollWidth} innerWidth=${metrics.innerWidth}`
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

function controlBounds(control: Locator) {
  return control.evaluate((element) => {
    const { top, right, width } = element.getBoundingClientRect();
    return { top, right, width };
  });
}

async function assertStatRow(page: Page): Promise<void> {
  const scenarios = page.getByRole('radiogroup', { name: 'Career scenario' });
  const { right } = await controlBounds(scenarios);
  const presetHeight = await page
    .getByRole('radiogroup', { name: 'Stat presets' })
    .evaluate((group) => group.getBoundingClientRect().height);
  const fields = await page.locator('input[id^="cw-stat-"]').evaluateAll((inputs) =>
    inputs.map((input) => {
      const { top, left, right, width, height } = input.getBoundingClientRect();
      return { top, left, right, width, height };
    })
  );

  expect(fields).toHaveLength(5);
  for (const field of fields) {
    expect(field.top).toBeCloseTo(fields[0].top, 0);
    expect(field.width).toBeCloseTo(fields[0].width, 0);
    expect(field.height).toBeCloseTo(presetHeight, 0);
    expect(field.width).toBeLessThanOrEqual(140);
    expect(field.height).toBeLessThanOrEqual(30);
  }

  expect(fields[4].right).toBeCloseTo(right, 0);
  const gaps = fields.slice(1).map((field, index) => field.left - fields[index].right);
  for (const gap of gaps) {
    expect(gap).toBeCloseTo(gaps[0], 0);
    expect(gap).toBeGreaterThanOrEqual(4);
    expect(gap).toBeLessThanOrEqual(8);
  }
}

async function assertFullWidthTrainee(page: Page) {
  const selector = await controlBounds(page.locator('#cw-trainee-picker'));
  const scenarios = await controlBounds(page.getByRole('radiogroup', { name: 'Career scenario' }));

  expect(selector.width).toBeCloseTo(scenarios.width, 0);
  expect(selector.right).toBeCloseTo(scenarios.right, 0);
}

test.beforeEach(async ({ page }) => {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
});

test('switches compact stat presets and keeps manual edits in place', async ({ page }) => {
  await page.goto('/companion/setup');
  await page.getByRole('button', { name: 'Continue to plan' }).click();
  const presets = page.getByRole('radiogroup', { name: 'Stat presets' });
  const sprint = presets.getByRole('radio', { name: 'Sprint' });
  await sprint.click();

  const speed = page.getByLabel('Min Speed', { exact: true });
  await expect(speed).toHaveValue('1200');
  await expect(sprint).toBeChecked();
  for (const width of [320, 480, 640, 858]) {
    await page.setViewportSize({ width, height: 840 });
    await assertStatRow(page);
    await assertNoHorizontalOverflow(page, 'stat targets at ' + width);
  }

  await page.getByRole('radio', { name: 'Grandmasters', exact: true }).click();
  await expect(speed).toHaveValue('1500');
  await expect(sprint).toBeChecked();
  await expect(speed).toHaveAccessibleDescription(/Cap 1500/);
  await page.getByRole('radio', { name: 'Grand Concert', exact: true }).click();
  await expect(speed).toHaveValue('1600');
  await speed.fill('1350');
  await page.getByRole('radio', { name: 'Trackblazer', exact: true }).click();
  await expect(speed).toHaveValue('1350');
  await expect(speed).toHaveAccessibleDescription(/Cap 1200/);
  await expect(page.getByText(/raise the highlighted caps/)).toBeVisible();
  await expect(sprint).not.toBeChecked();

  const fields = page.locator('input[id^="cw-stat-"]');
  for (const field of await fields.all()) {
    await field.fill('');
  }
  await expect(fields.last()).toBeFocused();
  await fields.last().fill('950');
  await expect(fields.last()).toHaveValue('950');

  await page.getByRole('button', { name: 'Clear stat targets' }).click();
  await expect(fields).toHaveCount(0);
});

test('adds skills directly to a chosen tier and shows each group once', async ({ page }) => {
  await page.goto('/companion/setup');
  await page.getByRole('button', { name: 'Continue to plan' }).click();
  await page.getByRole('tab', { name: /Skills/ }).click();

  const add = page.getByRole('combobox', { name: 'Quick add skill' });
  const bucket = page.getByRole('combobox', { name: 'Add skill to' });
  await bucket.click();
  await page.getByRole('option', { name: 'Add to Good' }).click();
  await add.fill('Groundwork');
  await page.getByRole('option', { name: 'Groundwork', exact: true }).click();
  await expect(add).toHaveValue('');

  const picks = page.getByRole('button', { name: 'Selected skills by priority' });
  await expect(picks).toContainText('Good 1');
  await picks.click();
  await expect(picks).not.toContainText('Good');
  const good = page.getByRole('region', { name: 'Good', exact: true });
  const label = await controlBounds(good.getByText('Good', { exact: true }));
  const points = await controlBounds(good.locator('.skill-points'));
  expect(points.top).toBeGreaterThan(label.top);

  await good.getByRole('button', { name: 'Remove Groundwork' }).click();
  await expect(picks).toBeHidden();
  await assertNoHorizontalOverflow(page, 'quick add and remove');
});

test('keeps multiline run notes separate for each saved career', async ({ page, isMobile }) => {
  await page.setViewportSize({ width: isMobile ? 320 : 1040, height: 840 });
  await page.goto('/companion/setup');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const toggle = button('Run notes');
  const note = page.getByRole('textbox', { name: 'Run note', exact: true });
  const text = 'Train speed first.\nLook for Groundwork hints.';

  await button('Continue to plan').click();
  await page.getByLabel('Setup name').fill('Speed plan');
  await expect(note).toBeHidden();
  await toggle.click();
  await note.fill(text);
  await assertNoHorizontalOverflow(page, 'open run notes');
  await toggle.click();
  await expect(note).toBeHidden();

  await page.getByRole('tab', { name: /^Skills/ }).click();
  await toggle.click();
  await expect(note).toHaveValue(text);
  await button('Save').click();

  await button('Continue to plan').click();
  await expect(note).toBeHidden();
  await toggle.click();
  await expect(note).toHaveValue('');
  await page.getByLabel('Setup name').fill('Stamina plan');
  await note.fill('Train stamina.');
  await button('Save').click();
  await expect(button('Details for Stamina plan')).toBeVisible();
  await page.reload();

  await button('Details for Speed plan').click();
  await button('Edit career').click();
  await expect(note).toBeHidden();
  await toggle.click();
  await expect(note).toHaveValue(text);
});

test('applies a loop list from Career Helper and keeps it when switching plans', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/companion/career');

  const tabs = page.getByRole('tablist', { name: 'Companion sections' });
  await tabs.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('tab', { name: 'Discord', exact: true }).click();
  const preview = page.getByLabel('Discord Rich Presence preview');
  await preview.scrollIntoViewIfNeeded();
  await expect(preview).toBeInViewport();
  await assertNoHorizontalOverflow(page, 'phone settings with preview open');
  await tabs.getByRole('tab', { name: /Career/ }).click();

  await page.getByRole('radio', { name: 'Parent Loop' }).click();
  await page.getByRole('radio', { name: 'Pace Chaser' }).click();
  await expect(page.getByText('Pace loop', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'Grandmasters' }).click();
  await page.getByRole('button', { name: 'Use setup' }).click();
  await expect(page.getByText('Parent loop / Grandmasters')).toBeVisible();
  await page.reload();

  await page.getByRole('button', { name: 'Edit Skills' }).click();
  await expect(page.locator('#cw-skill-preset-select')).toContainText('Pace loop');
  const picks = page.getByRole('button', { name: 'Selected skills by priority' });
  await expect(picks).toContainText('Skip 0');
  await picks.click();
  await expect(picks).not.toContainText('Core');
  await expect(page.getByRole('region', { name: 'Good', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Selected skills by priority' }).click();

  await page.getByLabel('Search skills').fill('Focus');
  const priority = page.getByRole('group', { name: 'Priority for Focus', exact: true });
  await priority.getByRole('button', { name: 'Core' }).click();
  await expect(priority.getByRole('button', { name: 'Core' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.locator('#cw-skill-preset-select')).toContainText('Custom list');
  await page.getByRole('button', { name: 'Save and use career' }).click();

  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByRole('radio', { name: 'Front Runner' }).click();
  await page.getByRole('button', { name: 'Customize' }).click();
  await expect(page.getByLabel('Setup name')).toHaveValue('Front ace');
  await page.getByRole('button', { name: 'Back to setup library' }).click();
  await page.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Use Front ace' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Details for Pace parent loop' }).click();
  await page.getByRole('button', { name: 'Edit career' }).click();
  await expect(page.getByRole('radio', { name: 'Parent Loop' })).toHaveAttribute(
    'aria-checked',
    'true'
  );
  await expect(page.getByRole('radio', { name: 'Grandmasters' })).toBeChecked();
  await expect(page.getByText('Custom list', { exact: true })).toBeVisible();

  const sections = page.getByRole('tablist', { name: 'Setup sections' });
  for (const name of ['Skills', 'Sparks', 'Parents', 'Deck', 'Races', 'Plan']) {
    const tab = sections.getByRole('tab', { name, exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await assertNoHorizontalOverflow(page, 'phone ' + name);
  }

  await page.getByRole('button', { name: 'Toggle theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: 'Open Career Helper' }).click();
  await expect(page.getByText('Parent loop / Grandmasters')).toBeVisible();
});

test('builds a parent loop from pinned skill sources through matching white sparks', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.addInitScript(() => {
    const pins = {
      slot1: {
        pickerId: 'fixture',
        cardId: 100101,
        trainedCharaId: 123,
        viewerId: null,
        isFriend: false,
        isFollowed: false,
        label: 'Special Week',
        ancestorWhiteFactorIds: [201600]
      },
      slot2: null,
      highlightEnabled: false
    };

    localStorage.setItem('uma:companion-pre-career-pins-v1', JSON.stringify(pins));
  });
  await page.goto('/companion/setup');

  await page.getByRole('radio', { name: 'Parent Loop' }).click();
  await page.getByRole('radio', { name: 'Front Runner' }).click();
  await expect(page.getByRole('radiogroup', { name: 'Career scenario' })).toHaveCount(0);
  const summary = page.getByRole('button', { name: 'Skill sources', exact: true });
  await expect(summary).toContainText('1/11 found');
  await page.getByRole('button', { name: 'Continue to plan' }).click();
  await expect(page.getByLabel('Setup name')).toHaveValue('Front parent loop');
  await page.getByRole('radio', { name: 'Grandmasters' }).click();
  const steps = page.getByRole('tablist', { name: 'Setup sections' }).getByRole('tab');
  await expect(steps).toHaveCount(6);
  const stepTops = await steps.evaluateAll((tabs) =>
    tabs.map((tab) => tab.getBoundingClientRect().top)
  );
  expect(new Set(stepTops).size).toBe(1);
  await expect(summary).toContainText('1/11 found');
  await summary.click();
  const sources = page.getByRole('table', { name: 'Skill sources by target' });
  const groundwork = sources.getByRole('row', { name: /Groundwork/ });
  await expect(groundwork).toContainText('P1');

  await page.getByRole('radio', { name: 'Missing' }).click();
  await expect(groundwork).toHaveCount(0);
  await expect(sources.getByRole('row', { name: /Tail Held High/ })).toContainText('Missing');
  await assertNoHorizontalOverflow(page, 'phone missing skill sources');

  await page.getByRole('radio', { name: 'Found', exact: true }).click();
  await expect(groundwork).toContainText('P1');
  await expect(sources.getByRole('row', { name: /Tail Held High/ })).toHaveCount(0);
  await summary.click();

  await page.getByRole('button', { name: 'Next step, Skills' }).click();
  const skills = page.getByRole('region', { name: 'Browse skills' });
  const rows = skills.locator('.skills-grid-row');
  await expect(rows.first()).toBeVisible();
  const rowHeights = await rows.evaluateAll((items) =>
    items.map((item) => item.getBoundingClientRect().height)
  );
  expect(Math.max(...rowHeights)).toBeLessThanOrEqual(32);

  const sort = page.getByRole('button', { name: 'Sort skills', exact: true });
  await sort.click();
  await page.getByRole('menuitemradio', { name: 'Skill name' }).click();
  await sort.click();
  await expect(page.getByRole('menuitemradio', { name: 'Skill name, ascending' })).toBeChecked();
  await page.keyboard.press('Escape');

  await page.getByLabel('Search skills').fill('Groundwork');
  const priority = skills.getByRole('group', { name: 'Priority for Groundwork' });
  const core = priority.getByRole('button', { name: 'Core' });
  await expect(core).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Selected skills by priority' }).click();
  await page.getByRole('button', { name: 'Remove Groundwork', exact: true }).click();
  await expect(core).toHaveAttribute('aria-pressed', 'false');
  await expect(summary).toContainText('0/10 found');
  await core.click();
  await expect(summary).toContainText('1/11 found');

  await page.getByRole('button', { name: 'Next step, Sparks' }).click();
  await expect(page.getByRole('tab', { name: 'Sparks' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'Skill sources', exact: true })).toHaveAttribute(
    'aria-expanded',
    'false'
  );
  await page.getByRole('radio', { name: 'Whites' }).click();
  await page.getByRole('button', { name: /^Add \d+ matches$/ }).click();
  await expect(page.getByRole('button', { name: 'All added' })).toBeDisabled();
  const whites = page.getByRole('group', { name: 'Selected white sparks' });
  await expect(whites.getByRole('button')).toHaveCount(3);
  await page.getByRole('button', { name: /Show all \d+ white sparks/ }).click();
  await expect(whites.getByRole('button')).toHaveCount(8);
  await expect(summary).toContainText('1/11 found');
  await assertNoHorizontalOverflow(page, 'phone imported white sparks');

  await page.getByRole('button', { name: 'Next step, Parents' }).click();
  await expect(page.getByRole('button', { name: 'Edit spark targets' })).toBeVisible();
  await page.getByRole('button', { name: 'Previous step' }).click();
  await expect(page.getByRole('radio', { name: 'Whites' })).toBeChecked();
});

test('ranks new deck skills by training and recalculates after adding a card', async ({
  page,
  isMobile
}) => {
  await page.setViewportSize({ width: isMobile ? 320 : 640, height: 840 });
  await page.goto('/companion/setup');
  await page.getByRole('radio', { name: 'Parent Loop' }).click();
  await page.getByRole('radio', { name: 'Front Runner' }).click();
  await page.getByRole('button', { name: 'Continue to plan' }).click();
  await page.getByRole('tab', { name: 'Deck', exact: true }).click();

  const suggestions = page.getByRole('region', { name: 'Suggested cards' });
  const best = suggestions.getByRole('listitem').first();
  const training = suggestions.getByRole('radio', { name: 'Training' });
  await expect(training).toBeChecked();
  await expect(best).toContainText('Kitasan Black');
  await expect(best).toContainText('+15%');
  await expect(best).toContainText(/2\s*skills/);
  const cards = suggestions.getByRole('listitem');
  await expect(cards).toHaveCount(6);
  await suggestions.getByRole('button', { name: /Show all \d+ suggested cards/ }).click();
  await expect(cards.nth(6)).toBeVisible();
  await suggestions.getByRole('button', { name: /Show less/ }).click();
  await expect(cards).toHaveCount(6);

  await suggestions.getByRole('radio', { name: 'New skills' }).click();
  await expect(cards.nth(1)).toContainText('Silence Suzuka');
  await expect(cards.nth(1)).toContainText(/2\s*skills/);
  await training.click();
  await best.getByRole('button', { name: /^Add Kitasan Black to Slot #1/ }).click();
  await expect(page.getByRole('option', { name: /Slot #1: Kitasan Black/ })).toBeVisible();
  await expect(suggestions).not.toContainText('Kitasan Black');
  await expect(page.getByRole('button', { name: 'Skill sources', exact: true })).toContainText(
    '2/11 found'
  );
  const deck = page.getByRole('listbox', { name: 'Support deck slots' });
  const stats = deck.getByRole('button', { name: 'Inspect Kitasan Black', exact: true });
  const level = deck.getByRole('button', { name: /Limit break for Kitasan Black/ });
  await expect(level).toContainText('Lv 50');
  await expect(deck).toContainText('+15%');
  await stats.click();
  await expect(page.getByText('Target hints (2)', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await level.click();
  await page.getByRole('menuitemradio', { name: '0 LB / Lv 30' }).click();
  await expect(level).toContainText('Lv 30');
  await expect(deck).toContainText('+10%');

  await level.click();
  await expect(page.getByRole('menuitemradio', { name: '0 LB / Lv 30' })).toBeChecked();
  await page.getByRole('menuitemradio', { name: '2 LB / Lv 40' }).click();
  await expect(level).toContainText('Lv 40');
  await deck.getByRole('button', { name: /actions for Kitasan Black/ }).click();
  await expect(page.getByRole('menuitem', { name: 'Remove card' })).toBeVisible();
  await page.keyboard.press('Escape');
  await assertNoHorizontalOverflow(page, 'updated suggested cards');

  await page.getByRole('option', { name: /Slot #2: pick support card/ }).click();
  const picker = page.getByRole('dialog', { name: /Slot #2 Support Card/ });
  await expect(picker).toBeVisible();
  const bounds = await controlBounds(picker);
  expect(bounds.top).toBeGreaterThanOrEqual(0);
  expect(bounds.top).toBeLessThanOrEqual(32);
});

test('takes an ace directly from skills to parents while keeping spark targets available', async ({
  page
}) => {
  await page.setViewportSize({ width: 640, height: 840 });
  await page.goto('/companion/setup');
  await page.getByRole('radio', { name: 'Ace Run' }).click();
  await page.getByRole('radio', { name: 'Pace Chaser' }).click();
  await page.getByRole('button', { name: 'Continue to plan' }).click();
  await expect(page.getByLabel('Setup name')).toHaveValue('Pace ace');

  await page.getByRole('button', { name: 'Next step, Skills' }).click();
  await expect(page.getByRole('tab', { name: 'Sparks' })).toHaveCount(0);
  const browser = page.getByRole('region', { name: 'Browse skills' });
  await expect(browser).toBeVisible();
  await expect(page.getByRole('button', { name: 'Expand skill list' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sort by SP', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Sort by SP, currently descending' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Next step, Parents' }).click();
  await page.getByRole('button', { name: 'Edit spark targets' }).click();
  await expect(page.getByRole('dialog', { name: 'Spark targets' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Previous step' }).click();
  await expect(page.getByRole('tab', { name: /Skills/ })).toHaveAttribute('aria-selected', 'true');
  await assertNoHorizontalOverflow(page, 'dock ace skills');
});

test('edits an active setup across sections and opens the legacy routes', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => {
    pageErrors.push(error.message);
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await mockOwnerProfile(page, []);
  await mockActiveCareer()(page);
  const headers = { 'access-control-allow-origin': '*' };
  await page.route('**/api/friends/rentals', (route) =>
    route.fulfill({ headers, json: { rentals: [] } })
  );
  await page.route('**/api/simdata/manifest', (route) =>
    route.fulfill({ headers, json: { snapshots: [] } })
  );
  await page.route('**/api/sim/skill-explorer/index.json.gz', (route) =>
    route.fulfill({ json: { buildSize: 0, courses: [], skills: {} } })
  );

  await page.goto('/companion/setup');

  const companionTabs = page.getByRole('tablist', { name: 'Companion sections' });
  await expect(companionTabs).toBeVisible({ timeout: 15_000 });
  await expect(companionTabs.getByRole('tab', { name: 'Setup', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await expect(companionTabs.getByRole('tab', { name: 'Settings', exact: true })).toBeVisible();
  await expect(companionTabs.getByRole('tab', { name: 'Planner', exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Continue to plan' }).click();
  const setupRail = page.getByRole('tablist', { name: 'Setup sections' });
  await expect(setupRail).toBeVisible({ timeout: 15_000 });
  for (const stepLabel of ['Run plan', 'Skills', 'Parents', 'Support deck', 'Schedule']) {
    await expect(setupRail.getByRole('tab', { name: new RegExp(stepLabel) })).toBeVisible();
  }
  await expect(page.getByRole('radiogroup', { name: 'Game server' })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Run type' })).toBeVisible();
  await assertFullWidthTrainee(page);

  await page.getByRole('radio', { name: /Parent Loop/ }).click();
  await page.getByRole('radio', { name: /Grandmasters/ }).click();
  const umaName = page.getByLabel('Setup name');
  await expect(umaName).toBeVisible({ timeout: 10_000 });
  await umaName.fill('Oguri Parent Loop');
  await assertNoHorizontalOverflow(page, 'desktop goal scenario dark');

  await page.getByRole('button', { name: 'Add targets' }).click();
  const speed = page.getByLabel('Min Speed', { exact: true });
  await expect(speed).toBeVisible();

  await assertStatRow(page);
  await speed.fill('1500');
  const runningStyle = page.getByRole('button', { name: 'Running style' });
  await runningStyle.click();
  await page.getByRole('menuitemradio', { name: 'Pace Chaser' }).click();
  await expect(runningStyle).toContainText('Pace');
  await expect(speed).toHaveValue('1500');
  await assertNoHorizontalOverflow(page, 'desktop trainee dark');

  await setupRail.getByRole('tab', { name: 'Skills' }).click();
  await expect(page.getByRole('heading', { name: 'Browse skills' })).toBeVisible({
    timeout: 10_000
  });
  const firstCoreBtn = page.getByRole('button', { name: 'Core', exact: true }).first();
  await expect(firstCoreBtn).toBeVisible({ timeout: 15_000 });
  await firstCoreBtn.click();
  await assertNoHorizontalOverflow(page, 'desktop skills dark');

  await setupRail.getByRole('tab', { name: 'Parents' }).click();
  await expect(page.getByRole('radiogroup', { name: 'Parent pool' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit spark targets' })).toBeVisible();
  await page.getByRole('button', { name: /Pick trainee/i }).click();
  const picker = page.getByRole('dialog', { name: 'Select Character' });
  await expect(picker).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(setupRail.getByRole('tab', { name: 'Parents' })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await assertNoHorizontalOverflow(page, 'desktop legacies dark');

  await setupRail.getByRole('tab', { name: 'Support deck' }).click();
  await page.getByRole('option', { name: /Slot #1/ }).click();
  const firstSetBtn = page.getByRole('radio', { name: /Set #1:/ }).first();
  await expect(firstSetBtn).toBeVisible({ timeout: 15_000 });
  await firstSetBtn.click();
  await assertNoHorizontalOverflow(page, 'desktop deck dark');

  await setupRail.getByRole('tab', { name: 'Schedule' }).click();
  await expect(page.getByText('Junior Year')).toBeVisible({ timeout: 15_000 });
  await assertNoHorizontalOverflow(page, 'desktop schedule dark');

  await page.getByRole('button', { name: 'Save and use career' }).click();
  await expect(page.getByLabel('Pre-Career preparation')).toBeVisible({ timeout: 10_000 });
  await assertNoHorizontalOverflow(page, 'desktop career helper launchpad dark');

  await page.getByRole('button', { name: 'Edit plan' }).click();
  await expect(page.getByLabel('Setup name')).toHaveValue('Oguri Parent Loop');

  await page.getByRole('button', { name: 'Toggle theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await assertNoHorizontalOverflow(page, 'desktop setup light');
  await page.getByRole('button', { name: 'Toggle theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.setViewportSize({ width: 760, height: 900 });
  await expect(page.getByLabel('Setup name')).toBeVisible();
  await assertNoHorizontalOverflow(page, 'dock 760px setup dark');

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByLabel('Setup name')).toBeVisible();
  await assertNoHorizontalOverflow(page, 'mobile 390px setup dark');
  await assertFullWidthTrainee(page);
  await assertStatRow(page);

  await page.setViewportSize({ width: 1440, height: 900 });
  await companionTabs.getByRole('tab', { name: 'Settings', exact: true }).click();
  await expect(page).toHaveURL(/\/companion\/settings/);
  await expect(page.getByRole('heading', { name: 'Companion Settings' })).toBeVisible({
    timeout: 10_000
  });

  await page.goto('/companion/planner');
  await expect(companionTabs).toBeVisible({ timeout: 15_000 });
  await expect(companionTabs.getByRole('tab', { name: 'Setup', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );

  await page.goto('/companion?setup=1');
  await expect(companionTabs).toBeVisible({ timeout: 15_000 });
  await expect(companionTabs.getByRole('tab', { name: 'Settings', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );

  expect(pageErrors).toEqual([]);
});

test('inspects a standalone skill list and combines it with a saved deck', async ({ page }) => {
  await page.route('**/resources/**/simulator_skills.json*', (route) =>
    route.fulfill({
      json: {
        skills: [
          {
            skill_id: 201601,
            alternatives: [
              {
                base_duration: 30000,
                effects: [{ effect_type: 31, modifier: 2000, target: 1 }]
              }
            ]
          }
        ]
      }
    })
  );
  await page.goto('/companion/setup');
  const library = page.getByRole('tablist', { name: 'Setup library' });
  const button = (name: string) => page.getByRole('button', { name, exact: true });

  await library.getByRole('tab', { name: /Skills|Skill lists/ }).click();
  await button('New skill list').click();
  await page.getByLabel('Preset name').fill('Early start');
  await page.getByRole('searchbox', { name: 'Search skills' }).fill('Groundwork');

  const groundwork = page.getByRole('group', { name: 'Priority for Groundwork' });
  await groundwork.getByRole('button', { name: 'Core' }).click();
  await button('Inspect Groundwork').click();

  const details = page.getByRole('dialog', { name: 'Inspect Groundwork' });
  await expect(details).toContainText(
    'Slightly increase acceleration after activating many skills early-race.'
  );
  await expect(details).not.toContainText('EN description:');
  await expect(details).toContainText('Base effect');
  await expect(details).toContainText('Acceleration +0.2');
  await expect(details).toContainText('3 s base duration');
  await expect(details).toContainText('3 of her skills fired in the early race');
  await page.keyboard.press('Escape');
  await button('Save').click();

  const search = page.getByLabel('Search library');
  await search.fill('groundwork');
  const list = button('Details for Early start');
  await expect(list).toContainText('Groundwork');
  await expect(list.locator('img')).toHaveCount(0);

  await library.getByRole('tab', { name: /Decks/i }).click();
  await button('New deck').click();
  await page.getByLabel('Preset name').fill('First deck');
  await page.getByRole('option', { name: /Slot #1/ }).click();
  await page
    .getByRole('radio', { name: /Set #1:/ })
    .first()
    .click();
  const limitBreak = page.getByRole('button', { name: /^Limit break for/ }).first();
  await limitBreak.click();
  await page.getByRole('menuitemradio', { name: /^1 LB/ }).click();
  await expect(limitBreak).toHaveAccessibleName(/1 of 4/);
  await button('Save').click();
  await button('Details for First deck').click();
  const lineup = page.getByLabel('Support cards', { exact: true });
  await expect(lineup.locator(':scope > div')).toHaveCount(6);
  const slots = await lineup
    .locator(':scope > div')
    .evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().top));
  const rows = new Set(slots);
  expect([1, 2]).toContain(rows.size);
  for (const top of rows) {
    expect(slots.filter((value) => value === top)).toHaveLength(6 / rows.size);
  }
  await assertNoHorizontalOverflow(page, 'expanded deck');
  await library.getByRole('tab', { name: /Careers|Runs/ }).click();
  await expect(page.getByRole('button', { name: /^Use / })).toHaveCount(0);

  await library.getByRole('tab', { name: /Skills|Skill lists/ }).click();
  await button('Start career with Early start').click();
  await page.getByLabel('Setup name').fill('Training');
  await expect(page.getByRole('combobox', { name: 'Support deck', exact: true })).toHaveCount(0);

  const sections = page.getByRole('tablist', { name: 'Setup sections' });
  await sections.getByRole('tab', { name: /deck/i }).click();
  const deckSlots = page.getByRole('listbox', { name: 'Support deck slots' });
  await expect(deckSlots).toBeVisible();
  const preset = page.getByRole('combobox', { name: 'Deck preset', exact: true });
  await preset.click();
  await page.getByRole('option', { name: 'First deck' }).click();
  await expect(preset).toContainText('First deck');

  await preset.click();
  await page.getByRole('option', { name: 'Remove from career' }).click();
  await expect(preset).not.toContainText('First deck');
  await expect(button('Clear deck')).toHaveCount(0);

  await preset.click();
  await page.getByRole('option', { name: 'First deck' }).click();
  await expect(preset).toContainText('First deck');
  await expect(limitBreak).toHaveAccessibleName(/1 of 4/);

  const bounds = await controlBounds(deckSlots);
  const presetBounds = await controlBounds(preset);
  const clearBounds = await controlBounds(button('Clear deck'));
  expect(presetBounds.top).toBeCloseTo(clearBounds.top, 0);
  expect(clearBounds.right).toBeCloseTo(bounds.right, 0);
  expect(presetBounds.width).toBeGreaterThan(80);

  await button('Save').click();
  await page.reload();
  await search.fill('First deck');
  await expect(button('Details for Training')).toBeVisible();
  await search.fill('Different deck');
  await expect(button('Details for Training')).toHaveCount(0);
  await search.fill('Early start');
  await button('Details for Training').click();
  await expect(page.getByText('First deck', { exact: true })).toBeVisible();
  await button('Inspect Groundwork').click();
  await expect(details).toContainText('Acceleration +0.2');
  await assertNoHorizontalOverflow(page, 'expanded career with skill details');
});

test('continues loading collapsed careers on scroll and filters beyond the first batch', async ({
  page
}) => {
  await page.goto('/companion/setup');
  await page.getByRole('button', { name: 'Continue to plan' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('tablist', { name: 'Setup library' })).toBeVisible();
  await page.evaluate(() => {
    const key = 'uma:companion-setup-library-v2';
    const saved = localStorage.getItem(key);
    if (!saved) throw new Error('Missing career library');

    const library = JSON.parse(saved);
    const plan = library.umas[0];
    library.umas = Array.from({ length: 48 }, (_, index) => ({
      ...plan,
      id: 'run-' + index,
      name: 'Run ' + (index + 1)
    }));
    localStorage.setItem(key, JSON.stringify(library));
  });
  await page.reload();
  await expect(page.getByRole('tablist', { name: 'Setup library' })).toBeVisible({
    timeout: 15_000
  });

  const cards = page.getByRole('button', { name: /^Details for Run / });
  await expect(cards.first()).toHaveAttribute('aria-expanded', 'false');
  expect(await cards.count()).toBeLessThan(48);
  for (let batch = 0; batch < 2; batch++) {
    const count = await cards.count();
    if (count === 48) break;

    await cards.last().scrollIntoViewIfNeeded();
    await expect.poll(() => cards.count()).toBeGreaterThan(count);
  }
  await expect(cards).toHaveCount(48);
  await page.getByLabel('Search library').fill('Run 48');
  await expect(cards).toHaveCount(1);
  await cards.first().click();
  await expect(page.getByRole('button', { name: 'Edit career' })).toBeVisible();
});

test('settings categories stay usable in narrow and wide Companion windows', async ({ page }) => {
  await page.goto('/companion/settings?sample=1');
  const categories = page.getByRole('tablist', { name: 'Settings categories' });
  await expect(categories).toBeVisible();
  const tabs = categories.getByRole('tab');
  await expect(tabs).toHaveCount(5);
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Tools', exact: true })
  ).toHaveAttribute('href', '/tools');

  for (const width of [1300, 660, 390, 320]) {
    await page.setViewportSize({ width, height: 950 });
    for (const category of await tabs.all()) {
      await category.click();
      await expect(category).toHaveAttribute('aria-selected', 'true');
      const overflow = await page
        .locator('.settings-workspace')
        .evaluate((element) => element.scrollWidth - element.clientWidth);
      expect(overflow, String(width) + ' ' + (await category.innerText())).toBeLessThanOrEqual(1);
    }
  }

  await categories.getByRole('tab', { name: 'General' }).click();
  await expect(page.getByRole('button', { name: 'Customize training' })).toBeVisible();
});

test('setup keeps the new career choices while browsing the library', async ({ page }) => {
  await page.setViewportSize({ width: 1300, height: 950 });
  await page.goto('/companion/setup');
  const parent = page.getByRole('radio', { name: 'Parent Loop' });
  await parent.click();
  const library = page.getByRole('tablist', { name: 'Setup library' });
  await library.getByRole('tab', { name: /Skill lists/ }).click();
  await expect(parent).toBeChecked();
  const start = await controlBounds(page.getByRole('region', { name: 'New career' }));
  const lists = await controlBounds(page.getByRole('region', { name: 'Setup library' }));
  expect(lists.right - lists.width).toBeGreaterThan(start.right);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(parent).toBeHidden();
  await library.getByRole('tab', { name: /Careers|Runs/ }).click();
  await expect(parent).toBeChecked();
});

test('settings and library links keep the selected category on reload', async ({ page }) => {
  await page.goto('/companion/settings?sample=1');
  const categories = page.getByRole('tablist', { name: 'Settings categories' });
  await categories.getByRole('tab', { name: 'Screenshots' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Screenshots' })).toBeVisible();

  await page
    .getByRole('tablist', { name: 'Companion sections' })
    .getByRole('tab', { name: 'Setup' })
    .click();
  const lists = page
    .getByRole('tablist', { name: 'Setup library' })
    .getByRole('tab', { name: /Skills|Skill lists/ });
  await lists.click();
  await page.reload();
  await expect(lists).toHaveAttribute('aria-selected', 'true');
  expect(new URL(page.url()).searchParams.has('section')).toBe(false);
});

test('large bold text keeps setup navigation and skill coverage readable', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('uma:companion-text-v1', JSON.stringify({ size: 20, weight: 'bold' }))
  );
  await page.goto('/companion/setup');
  await page.getByRole('radio', { name: 'Parent Loop' }).click();
  await page.getByRole('radio', { name: 'Front Runner' }).click();
  await page.getByRole('button', { name: 'Continue to plan' }).click();
  const sources = page.getByRole('button', { name: 'Skill sources', exact: true });
  await expect(sources).toBeVisible();
  for (const width of [660, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const tabs = page.getByRole('tablist', { name: 'Setup sections' }).getByRole('tab');
    await expect
      .poll(() =>
        tabs.evaluateAll((items) => items.every((tab) => tab.scrollWidth <= tab.clientWidth + 1))
      )
      .toBe(true);
    await expect
      .poll(() => sources.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThanOrEqual(1);
    await expect
      .poll(() => page.locator('.setup-shell').evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThanOrEqual(1);
  }
});
