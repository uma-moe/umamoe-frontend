import { test, expect } from './fixtures/test';
import { accountId, mockOwnerProfile, mockRecordsAccess } from './fixtures/api';
import catalog from '../fixtures/resources/profile_catalog.json' with { type: 'json' };

const trainer = '/profile/' + accountId;
const api = '**/api/v4/companion/';

test.beforeEach(async ({ page }) => {
  await mockRecordsAccess(page);
  await mockOwnerProfile(page, []);
  await page.route(api + 'population*', (route) =>
    route.fulfill({ json: { trainers: 42, owners: { 1019: 19 } } })
  );
});

test('Completionist titles and the trainee picker agree on individual trophy wins', async ({
  page
}) => {
  const goal = {
    id: 100104,
    name: 'Grass Wonder Completionist',
    rank: 4,
    goal: 'Obtain all G1 to G3 trophies with Grass Wonder'
  };
  await page.route('**/resources/**/profile_catalog.json*', (route) =>
    route.fulfill({ json: { ...catalog, titles: [...catalog.titles, goal] } })
  );
  await page.route(api + 'achievements/*', (route) =>
    route.fulfill({
      json: [
        { kind: 'trophy', item_id: 1019, meta_json: { chara_ids: [1011, 1067] } },
        { kind: 'trophy', item_id: 1001, meta_json: { chara_ids: [1067] } }
      ]
    })
  );

  await page.goto(trainer + '/titles');
  const link = page.getByRole('link', { name: 'Track Grass Wonder trophies' });
  await expect(link).toContainText('1/2 wins');
  await link.click();
  const races = page.locator('.catalog .identity');
  await expect(races).toHaveCount(1);
  await expect(races).toContainText('February Stakes');

  await page.getByRole('button', { name: 'All trainees' }).click();
  await expect(races).toHaveCount(2);
  await page.getByRole('combobox', { name: 'Completionist trainee' }).click();
  const options = page
    .getByRole('listbox', { name: 'Completionist trainee suggestions' })
    .getByRole('option');
  await expect(options.first()).toContainText('2/2');
  await expect(options.filter({ hasText: 'Grass Wonder' })).toContainText('1/2');
});

test('mission filters stay visible at 320px and guide the trainer to unfinished rewards', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 820 });
  await page.route(api + 'achievements/*', (route) =>
    route.fulfill({
      json: [
        { kind: 'mission', item_id: 301000 },
        { kind: 'mission', item_id: 301001, meta_json: { progress: 1 } }
      ]
    })
  );

  await page.goto(trainer + '/missions');
  const filter = page.getByRole('radiogroup', { name: 'Completion', exact: true });
  await expect(filter.getByRole('radio', { name: 'Missing' })).toBeVisible();
  expect(await filter.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await filter.getByRole('radio', { name: '1 in progress' }).click();
  await expect(page.locator('.catalog .identity')).toHaveCount(1);
  await expect(page.locator('.catalog .value')).toContainText('1 / 2');
  await expect(page.locator('.catalog .reward')).toContainText('30 Carats');
});

test('title pages can be linked and a new search or sort starts at the first page', async ({
  page
}) => {
  const titles = Array.from({ length: 100 }, (_, index) => ({
    id: 900001 + index,
    name: 'Paged title ' + String(index + 1).padStart(3, '0'),
    rank: 1,
    goal: 'Win a race'
  }));
  await page.route('**/resources/**/profile_catalog.json*', (route) =>
    route.fulfill({ json: { ...catalog, titles } })
  );
  await page.route(api + 'achievements/*', (route) => route.fulfill({ json: [] }));

  await page.goto(trainer + '/titles');
  const rows = page.locator('.catalog .identity');
  const pages = page.getByRole('navigation', { name: 'Titles pages' });
  const search = page.getByRole('searchbox', { name: 'Search titles' });
  await expect(rows).toHaveCount(48);
  await expect(page.getByRole('button', { name: /Show \d+ more/ })).toHaveCount(0);

  await pages.getByRole('button', { name: 'Page 3' }).click();
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText('Paged title 097');
  await expect(search).toBeInViewport();
  await expect(page).toHaveURL(/\/titles\?page=3$/);

  await page.reload();
  await expect(rows.first()).toContainText('Paged title 097');

  await page.getByRole('combobox', { name: 'Sort by' }).click();
  await page.getByRole('option', { name: 'Name', exact: true }).click();
  await expect(rows.first()).toContainText('Paged title 001');
  await expect(page).toHaveURL(/\/titles$/);

  await pages.getByRole('button', { name: 'Next page' }).click();
  await expect(rows.first()).toContainText('Paged title 049');
  await search.fill('Paged title 0');
  await expect(rows.first()).toContainText('Paged title 001');
  await expect(pages.getByRole('button', { name: 'Page 3' })).toBeVisible();

  await search.fill('Paged title 09');
  await expect(rows).toHaveCount(10);
  await expect(pages).toHaveCount(0);

  await page.goto(trainer + '/titles?page=99');
  await expect(rows.first()).toContainText('Paged title 097');
});
