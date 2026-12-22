import { test, expect } from './fixtures/test';
import {
  accountId,
  mockOwnerProfile,
  mockRecordsAccess,
  supportCards,
  mockCharacterCatalog
} from './fixtures/api';

const trainer = '/profile/' + accountId;
const companion = '**/api/v4/companion/';

test.beforeEach(async ({ page }) => {
  await mockRecordsAccess(page);
  await mockOwnerProfile(page, []);
});

test('roster switches between owned outfits and gaps, including on narrow screens', async ({
  page
}) => {
  await mockCharacterCatalog(page);
  await page.setViewportSize({ width: 320, height: 820 });
  await page.route(companion + 'trainees/' + accountId + '*', (route) =>
    route.fulfill({
      json: [
        { card_id: 100101, talent_level: 4 },
        { card_id: 101101, talent_level: 5 }
      ]
    })
  );
  await page.route(companion + 'population*', (route) =>
    route.fulfill({ json: { trainers: 100, owners: { 100101: 40, 101101: 82 } } })
  );

  await page.goto(trainer + '/collection');
  const inspect = page.getByRole('button', { name: /^Inspect / });
  await expect(inspect).toHaveCount(2);
  await expect(page.getByRole('progressbar', { name: 'Catalog progress' })).toHaveCount(0);
  await expect(inspect.first()).not.toContainText('%');
  await page.getByRole('button', { name: 'Collection stats' }).click();
  await expect(page.getByRole('progressbar', { name: 'Catalog progress' })).toHaveAttribute(
    'value',
    '2'
  );
  await page.getByRole('button', { name: 'Collection filters' }).click();
  await page.getByRole('combobox', { name: 'Sort collection' }).click();
  await page.getByRole('option', { name: 'Least owned' }).click();
  await expect(inspect.first()).toHaveAccessibleName(/Special Week/);
  await expect(inspect.first()).toContainText('40%');
  const metrics = await inspect.first().evaluate((element) => {
    const art = element.querySelector('.art')?.getBoundingClientRect();
    const potentialLevel = element.querySelector('.measure')?.getBoundingClientRect();
    const rate = element.querySelector('.rate')?.getBoundingClientRect();
    if (!art || !potentialLevel || !rate) throw new Error('Missing gallery data');
    return { imageBottom: art.bottom, levelBottom: potentialLevel.bottom, rateTop: rate.top };
  });
  expect(metrics.levelBottom).toBeLessThanOrEqual(metrics.imageBottom);
  expect(metrics.rateTop).toBeGreaterThanOrEqual(metrics.imageBottom);

  await page.getByRole('radio', { name: 'List', exact: true }).click();
  await expect(inspect.first()).toContainText('40%');
  await page.getByRole('button', { name: 'Collection stats' }).click();
  await expect(inspect.first()).not.toContainText('%');
  await page.getByRole('combobox', { name: 'Potential level' }).click();
  await page.getByRole('option', { name: 'Potential Lv 4', exact: true }).click();
  await expect(inspect).toHaveCount(1);

  await page.getByRole('radio', { name: /Missing / }).click();
  await page.getByRole('searchbox', { name: 'Search collection' }).fill('Special Week');
  await expect(inspect).toHaveCount(1);
  await expect(inspect).toHaveAccessibleName(/Missing/);
  await inspect.click();
  const dialog = page.getByRole('dialog', { name: 'Special Week' });
  await expect(dialog.getByRole('link', { name: 'Training logs' })).toHaveAttribute(
    'href',
    /card=100102&region=global/
  );
  await expect(dialog.getByRole('progressbar', { name: 'Potential level' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('trainee gallery pairs outfits with their art and shows missing outfits in grayscale', async ({
  page
}) => {
  await mockCharacterCatalog(page);
  await page.route(companion + 'trainees/' + accountId + '*', (route) =>
    route.fulfill({
      json: [
        { card_id: 100101, talent_level: 3 },
        { card_id: 101101, talent_level: 2 }
      ]
    })
  );
  await page.route(companion + 'population*', (route) =>
    route.fulfill({ json: { trainers: 20, owners: { 100101: 12, 101101: 8 } } })
  );

  await page.goto(trainer + '/collection');
  const outfits = page.locator('.gallery').getByRole('button', { name: /^Inspect / });
  const owned = page.getByRole('radio', { name: 'Owned', exact: true });
  const sort = page.getByRole('combobox', { name: 'Sort collection' });
  await expect(owned).toHaveAttribute('aria-checked', 'true');
  await expect(outfits).toHaveCount(2);
  await sort.click();
  await page.getByRole('option', { name: 'Highest potential' }).click();
  await expect(outfits.first()).toHaveAccessibleName(/Special Week.*Original.*Potential Lv 3/);

  await page.getByRole('radio', { name: 'Collection', exact: true }).click();
  await expect(outfits).toHaveCount(9);
  const original = outfits.filter({ hasText: 'Original' });
  const summer = outfits.filter({ hasText: 'Summer' });
  await expect(original.locator('.name strong')).toHaveText('Special Week');
  await expect(original.locator('img')).toHaveAttribute('src', /umas\/100101\/icon-gold\.webp/);
  await expect(original.locator('.portrait')).toHaveCSS('filter', 'none');
  await expect(summer.locator('.portrait')).toHaveCSS('filter', 'grayscale(1)');
  await expect(summer).toHaveAccessibleName(/Special Week.*Summer.*Missing/);
  await expect(summer.locator('.measure')).not.toContainText('Potential');
  await expect(summer.locator('img')).toHaveAttribute('src', /umas\/100102\/icon\.webp/);

  await sort.click();
  await page.getByRole('option', { name: 'Lowest potential' }).click();
  await expect(outfits.first()).toHaveAccessibleName(/Grass Wonder.*Potential Lv 2/);
  await expect(outfits.first().locator('img')).toHaveAttribute('src', /umas\/101101\/icon\.webp/);
  await owned.click();
  await expect(outfits).toHaveCount(2);
  await expect(summer).toHaveCount(0);
});

test('trainee upgrades keep stars, awakening skills and permanent hints separate', async ({
  page
}) => {
  await mockCharacterCatalog(page);
  await page.route(companion + 'trainees/' + accountId + '*', (route) =>
    route.fulfill({
      json: [
        {
          card_id: 100101,
          talent_level: 3,
          rarity: 4,
          hint_levels: [{ skill_id: 200512, level: 2 }]
        },
        { card_id: 100102, talent_level: 2, rarity: 5, hint_levels: [] },
        { card_id: 101101, talent_level: 5 }
      ]
    })
  );
  await page.route('**/game-data/potential-skills.json.gz*', (route) =>
    route.fulfill({
      json: {
        cards: [
          {
            card: 100101,
            skills: [
              [1, 200512],
              [4, 200612],
              [5, 200511]
            ]
          }
        ]
      }
    })
  );
  await page.route('**/skill-explorer/providers.json.gz', (route) =>
    route.fulfill({
      json: {
        umas: [{ card: 100101, path: '100101-special-week', skills: [200511, 200512] }],
        supports: []
      }
    })
  );
  await page.route('**/resources/**/skills.json*', (route) =>
    route.fulfill({
      json: [
        { skill_id: 200512, name: 'Corner Recovery ○', rarity: 1, base_cost: 170 },
        { skill_id: 200612, name: 'Straightaway Recovery', rarity: 1, base_cost: 170 },
        { skill_id: 200511, name: 'Swinging Maestro', rarity: 2, base_cost: 170 }
      ]
    })
  );

  await page.goto(trainer + '/collection');
  const outfits = page.getByRole('button', { name: /^Inspect / });
  const sort = page.getByRole('combobox', { name: 'Sort collection' });
  await sort.click();
  await page.getByRole('option', { name: 'Current stars' }).click();
  await expect(outfits.first()).toHaveAccessibleName(/Summer.*5★ now.*Potential Lv 2/);
  await expect(outfits.first().locator('img')).toHaveAttribute('src', /100102\/icon\.webp/);
  await sort.click();
  await page.getByRole('option', { name: 'Hint levels', exact: true }).click();
  await expect(outfits.first()).toContainText('2 hint levels');
  await page.getByRole('button', { name: 'Collection filters' }).click();
  await page.getByRole('combobox', { name: 'Permanent hints' }).click();
  await page.getByRole('option', { name: 'Upgraded hints' }).click();
  await expect(outfits).toHaveCount(1);
  await outfits.first().click();

  const dialog = page.getByRole('dialog', { name: 'Special Week' });
  const table = dialog.getByRole('table', { name: 'Awakening skills' });
  await expect(dialog.getByText('4 stars')).toBeAttached();
  await expect(dialog.getByText('Base rarity 3★')).toBeVisible();
  await expect(table.getByRole('row', { name: /Unlocked Lv 1/ })).toContainText('136');
  await expect(table.getByRole('row', { name: /Next unlock Lv 4/ })).toContainText(
    'Straightaway Recovery'
  );
  await expect(table.getByRole('row', { name: /Locked Lv 5/ })).toContainText('Swinging Maestro');
  await expect(dialog.getByText('Swinging Maestro')).toHaveCount(1);
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('the gallery shows every synced trainee without paging', async ({ page, isMobile }) => {
  const outfits = Array.from({ length: 55 }, (_, index) => ({
    card_id: 100101 + index * 100,
    talent_level: 5
  }));
  await page.route(companion + 'trainees/' + accountId + '*', (route) =>
    route.fulfill({ json: outfits })
  );

  await page.goto(trainer + '/collection');
  const gallery = page.locator('.gallery');
  await expect(gallery.getByRole('button', { name: /^Inspect / })).toHaveCount(55);
  await page.getByRole('radio', { name: 'Compact', exact: true }).click();
  await expect(gallery.getByRole('button', { name: /^Inspect / })).toHaveCount(55);
  const columns = await gallery.evaluate(
    (element) => getComputedStyle(element).gridTemplateColumns.split(' ').length
  );
  expect(columns).toBeGreaterThanOrEqual(isMobile ? 5 : 16);
  await page.getByRole('radio', { name: 'List', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Show 7 more' })).toBeVisible();
});

test('support collection uses name cards, exact upgrades and compact art on narrow screens', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 820 });
  await page.route('**/resources/**/support-cards-db.json*', (route) =>
    route.fulfill({ json: supportCards })
  );
  await page.route(companion + 'roster/' + accountId + '*', (route) =>
    route.fulfill({
      json: [
        { support_card_id: 30028, limit_break: 0, level: 1, experience: 23884 },
        { support_card_id: 30189, limit_break: 3, level: 43 }
      ]
    })
  );
  await page.route('**/resources/**/skills.json*', (route) =>
    route.fulfill({
      json: [
        { skill_id: 200332, name: 'Corner Adept ○', rarity: 1 },
        { skill_id: 200001, name: 'Event skill', rarity: 2 }
      ]
    })
  );
  await page.route('**/skill-explorer/providers.json.gz', (route) =>
    route.fulfill({
      json: {
        umas: [],
        supports: [{ card: 30028, skills: [200332, 200001], path: '30028-kitasan-black' }]
      }
    })
  );

  await page.goto(trainer + '/supports');
  const cards = page.getByRole('button', { name: /^Inspect / });
  const kitasan = page.getByRole('button', { name: /^Inspect Kitasan Black, SSR/ });
  await expect(cards).toHaveCount(2);
  await expect(kitasan.locator('.portrait img')).toHaveCount(1);
  await expect(kitasan.locator('.name strong').first()).toHaveText('Kitasan Black');
  await expect(kitasan.locator('.name')).toContainText('Lv 29');
  await expect(kitasan.locator('.name').getByAltText('Speed')).toBeVisible();
  await expect(kitasan.locator('.name').getByLabel('Limit break 0 of 4')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Sort collection' })).toBeVisible();

  await page.getByRole('radio', { name: 'Collection', exact: true }).click();
  const missing = page.getByRole('button', { name: /^Inspect Kitasan Black, R Speed/ });
  await expect(missing.locator('.portrait')).toHaveCSS('filter', 'grayscale(1)');
  await expect(missing.locator('.name')).toContainText('Missing');
  await page.getByRole('button', { name: 'Collection filters' }).click();
  await page.getByRole('combobox', { name: 'Limit breaks' }).click();
  await page.getByRole('option', { name: '0 LB', exact: true }).click();
  await expect(cards).toHaveCount(1);
  await page.getByRole('radio', { name: 'Compact', exact: true }).click();
  await expect(kitasan.locator('.name')).toHaveCount(0);
  await expect(kitasan.getByLabel('Limit break 0 of 4')).toBeVisible();
  await page.getByRole('radio', { name: 'List', exact: true }).click();
  await expect(kitasan).toContainText('Fire at My Heels');
  await kitasan.click();

  const dialog = page.getByRole('dialog', { name: 'Kitasan Black' });
  await expect(dialog).toContainText('1 XP to Lv 30');
  await expect(dialog.getByRole('table', { name: 'Base support bonuses' })).toContainText(
    'Next LB'
  );
  await expect(dialog.getByRole('heading', { name: /Training hints/ })).toBeVisible();
  await expect(dialog.getByText('Corner Adept ○')).toHaveCount(1);
  await expect(dialog.getByText('Event skill')).toBeVisible();
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('a support shows its own level cap and loads its skill pool only on inspection', async ({
  page
}) => {
  let lookups = 0;
  await page.route('**/resources/**/support-cards-db.json*', (route) =>
    route.fulfill({ json: supportCards })
  );
  await page.route('**/skill-explorer/providers.json.gz', (route) => {
    lookups++;
    return route.fulfill({
      json: { umas: [], supports: [{ card: 30028, skills: [200001], path: '30028-kitasan-black' }] }
    });
  });
  await page.route('**/resources/**/skills.json*', (route) =>
    route.fulfill({ json: [{ skill_id: 200001, name: 'Sample hint', rarity: 1, icon: '' }] })
  );
  await page.route(companion + 'roster/' + accountId + '*', (route) =>
    route.fulfill({
      json: [
        { support_card_id: 30028, limit_break: 0, level: 25 },
        { support_card_id: 10028, limit_break: 4, level: 40 }
      ]
    })
  );

  await page.goto(trainer + '/supports');
  const owned = page.getByRole('button', { name: /Inspect Kitasan Black/ });
  await expect(owned).toHaveCount(2);
  await expect(page.getByLabel('Limit break 0 of 4')).toBeVisible();
  await page.getByRole('button', { name: 'Collection filters' }).click();
  await page.getByRole('combobox', { name: 'Sort collection' }).click();
  await page.getByRole('option', { name: 'Level', exact: true }).click();
  await expect(owned.first()).toContainText('Lv 40');
  expect(lookups).toBe(0);
  await owned.last().click();
  const dialog = page.getByRole('dialog', { name: 'Kitasan Black' });
  await expect(dialog).toContainText('Level 25 / 30');
  await expect(dialog).toContainText('Next limit break raises the cap to 35');
  await expect(dialog).toContainText('Sample hint');
  await expect(dialog.getByRole('link', { name: 'Training logs' })).toHaveAttribute(
    'href',
    /support=30028&region=global/
  );
  await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
  await owned.first().click();
  await expect(dialog).toContainText('Max limit break');
  expect(lookups).toBe(1);
});

test('rolling luck has a direct URL and browser navigation preserves both views', async ({
  page
}) => {
  let luck = 0;
  let history = 0;
  await page.route(companion + 'analytics/' + accountId, (route) =>
    route.fulfill({ json: { manual: [], independent: [] } })
  );
  await page.route(companion + 'luck/**', (route) => {
    luck++;
    return route.fulfill({ json: { personal: [], community: [] } });
  });
  await page.route(companion + 'runs/' + accountId + '*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (!params.has('status')) history++;
    return route.fulfill({ json: [] });
  });

  await page.goto(trainer + '/runs?view=luck');
  await expect(page).toHaveURL(trainer + '/runs?view=luck');
  await expect(page.getByText('No completed runs yet', { exact: true })).toBeVisible();
  expect(history).toBe(0);

  await page.getByRole('link', { name: 'Runs', exact: true }).click();
  await expect(page).toHaveURL(trainer + '/runs');
  await expect.poll(() => history).toBe(1);
  await page.goBack();
  await expect(page).toHaveURL(trainer + '/runs?view=luck');
  await expect(page.getByText('No completed runs yet', { exact: true })).toBeVisible();
  expect(luck).toBe(1);

  await page.getByRole('link', { name: 'Runs', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Run status' })).toBeVisible();
  expect(history).toBe(1);
});

test('filter replays on the current page without fetching a recording', async ({ page }) => {
  const replays = [
    { replay_id: 'a', race_kind: 'room_match', race_id: 22 },
    { replay_id: 'b', race_kind: 'team_trials', race_id: 55 }
  ];
  let requests = 0;
  await page.route(companion + 'replays/' + accountId + '*', (route) => {
    requests++;
    return route.fulfill({
      json: replays.map((entry) => ({
        ...entry,
        recorded_at: '2026-12-15T12:00:00Z',
        visibility: 'private'
      }))
    });
  });

  await page.goto(trainer + '/replays');
  const search = page.getByRole('searchbox', { name: 'Search replays on this page' });
  await search.fill('team trials');
  await expect(page.getByRole('button', { name: 'Open replay for Team Trials #55' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Open replay for Room/ })).toHaveCount(0);

  await search.fill('none');
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page.getByRole('button', { name: /Open replay for/ })).toHaveCount(2);
  expect(requests).toBe(1);
});
