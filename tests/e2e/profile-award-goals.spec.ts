import { test, expect } from './fixtures/test';
import { accountId, mockOwnerProfile, mockRecordsAccess, profile } from './fixtures/api';
import catalog from '../fixtures/resources/profile_catalog.json' with { type: 'json' };

const trainer = '/profile/' + accountId;
const awards = [
  { kind: 'title', item_id: 100102 },
  { kind: 'trophy', item_id: 1019, meta_json: { chara_ids: [1011, 1067] } },
  { kind: 'trophy', item_id: 1001, meta_json: { chara_ids: [1067] } }
];

test.beforeEach(async ({ page }) => {
  await mockRecordsAccess(page);
  await page.route('**/api/v4/companion/achievements/' + accountId, (r) =>
    r.fulfill({ json: awards })
  );
  await page.route('**/api/v4/companion/population*', (r) =>
    r.fulfill({ json: { trainers: 42, owners: { 1019: 19 } } })
  );
});

test('open every trophy winner and follow one trainee to their Completionist progress', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  const winners = [1001, 1002, 1003, 1004, 1005, 1006, 1007, 1011, 1013, 1011];
  await page.route('**/api/v4/companion/achievements/' + accountId, (route) =>
    route.fulfill({ json: [{ kind: 'trophy', item_id: 1019, meta_json: { chara_ids: winners } }] })
  );

  await page.goto(trainer + '/achievements');
  const open = page.getByRole('button', { name: 'Winning trainees for Japan Cup' });
  await expect(open).toContainText('9');
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Japan Cup' });
  await expect(dialog.locator('.winners .line')).toHaveCount(9);
  const search = dialog.getByRole('searchbox', { name: 'Find a winning trainee' });
  await search.fill('Grass');
  await expect(dialog.locator('.winners .line')).toHaveCount(1);

  await dialog.getByRole('button', { name: 'Track Grass Wonder trophies' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('radio', { name: 'Earned' }).click();
  await expect(open).toContainText('Won');
  await open.click();
  await expect(dialog.locator('.winners .line')).toHaveCount(9);
});

test('Completionists open earned titles and the matching trainer’s trophies', async ({ page }) => {
  await mockOwnerProfile(page, []);
  const earned = {
    id: 100104,
    name: 'Grass Wonder Completionist',
    rank: 4,
    goal: 'Obtain all G1 to G3 trophies with Grass Wonder'
  };
  const missing = {
    id: 100105,
    name: 'Special Week Completionist',
    rank: 4,
    goal: 'Obtain all G1 to G3 trophies with Special Week'
  };
  await page.route('**/resources/**/profile_catalog.json*', (route) =>
    route.fulfill({ json: { ...catalog, titles: [...catalog.titles, earned, missing] } })
  );
  await page.route('**/api/v4/companion/achievements/' + accountId, (route) =>
    route.fulfill({ json: [...awards, { kind: 'title', item_id: earned.id }] })
  );
  await page.route('**/api/v4/companion/rankings*', (route) =>
    route.fulfill({
      json: [
        {
          position: 1,
          total: 1,
          account_id: accountId,
          name: 'Sora',
          score: 1,
          completionist_trainee_ids: [1011]
        }
      ]
    })
  );

  await page.goto('/rankings/achievements?category=completionists');
  await page.getByRole('link', { name: 'View titles earned by Sora' }).click();
  await expect(page.getByRole('radio', { name: 'Earned' })).toBeChecked();
  const titles = page.locator('.catalog .identity');
  await expect(titles).toHaveCount(1);
  await expect(titles).toContainText('Grass Wonder');

  await page.getByRole('link', { name: 'View trophies for Grass Wonder' }).click();
  await expect(page).toHaveURL(trainer + '/achievements?trainee=1011&status=complete');
  await expect(page.getByRole('radio', { name: 'Earned' })).toBeChecked();
  await expect(page.locator('.catalog .identity')).toHaveCount(1);
  await expect(page.locator('.catalog .identity')).toContainText('Japan Cup');
});

test('track a Completionist title by missing race, grade and career date', async ({ page }) => {
  await mockOwnerProfile(page, []);
  const title = {
    id: 100104,
    name: 'Grass Wonder Completionist',
    rank: 4,
    goal: 'Obtain all G1 to G3 trophies with Grass Wonder'
  };
  const trophy = {
    id: 2005,
    name: 'Nakayama Kinen',
    grade: 2,
    banner: 2005,
    ground: 1,
    venue: 'Nakayama',
    distance: 1800
  };
  await page.route('**/resources/**/profile_catalog.json*', (route) =>
    route.fulfill({
      json: {
        ...catalog,
        titles: [...catalog.titles, title],
        trophies: [...catalog.trophies, trophy]
      }
    })
  );

  await page.goto(trainer + '/titles');
  await page.getByRole('link', { name: 'Track Grass Wonder trophies' }).click();

  await expect(page.getByRole('progressbar', { name: 'Catalog progress' })).toHaveAttribute(
    'value',
    '1'
  );
  await page.getByRole('radio', { name: 'G1 1/2' }).click();
  await expect(page.locator('.catalog .identity')).toContainText('February Stakes');
  await expect(page.locator('.catalog .value')).toContainText('No win');
  await expect(page.locator('.race-dates')).toContainText('Senior Late Feb');
  await page.getByRole('button', { name: 'Details for February Stakes' }).click();
  await expect(page.getByRole('dialog')).toContainText('No recorded win with Grass Wonder');
  await page.keyboard.press('Escape');
  await page.getByRole('radio', { name: 'Earned' }).click();
  await expect(page.locator('.catalog .identity')).toContainText('Japan Cup');
  await expect(page.locator('.catalog .value')).toContainText('Won');
  await expect(page.locator('.race-dates')).toContainText('Classic Late Nov / Senior Late Nov');
});

test('do not report zero Completionist progress when the winning trainee is unknown', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await page.route('**/api/v4/companion/achievements/' + accountId, (route) =>
    route.fulfill({
      json: [{ kind: 'trophy', item_id: 1019 }]
    })
  );

  await page.goto(trainer + '/achievements?trainee=1011');
  await expect(
    page.getByText('These trophies have no recorded winning trainees. Showing all races.')
  ).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Catalog progress' })).toHaveCount(0);
  await expect(page.locator('.catalog .identity')).toHaveCount(2);
});

for (const owner of [true, false]) {
  test(
    'profile highlights open the specific award and trainer runs, ' + (owner ? 'owner' : 'visitor'),
    async ({ page }) => {
      if (owner) await mockOwnerProfile(page, []);
      await page.route('**/api/v4/user/profile/' + accountId, (route) =>
        route.fulfill({
          json: {
            ...profile,
            achievements: [awards[0]],
            companion_summary: {
              manual_runs: 10,
              independent_runs: 2,
              best_manual_rank_score: 16000,
              total_sparks_3star: 6
            }
          }
        })
      );

      await page.goto(trainer);
      const highlights = page.getByRole('region', {
        name: owner ? 'Your highlights' : 'Highlights'
      });
      await expect(highlights).toContainText('Trusted Trainer');
      const runs = highlights.getByRole('link', {
        name: owner ? 'Open training runs' : 'Open public training runs'
      });
      await expect(runs).toHaveAttribute('href', trainer + '/runs');

      await highlights.getByRole('link', { name: 'Open collection catalog' }).click();
      await expect(page.getByRole('searchbox', { name: 'Search titles' })).toHaveValue(
        'Trusted Trainer'
      );
      await expect(page.locator('.catalog .identity')).toHaveCount(1);
    }
  );
}
