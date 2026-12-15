import { test, expect } from './fixtures/test';
import { mockOwnerProfile, accountId } from './fixtures/api';

const trainer = '/profile/' + accountId + '/scouts';
const api = '**/api/v4/companion/';
test.beforeEach(async ({ page }) => {
  await mockOwnerProfile(page, []);
  await page.route(api + 'luck/**', (route) =>
    route.fulfill({ json: { personal: [], community: [] } })
  );
  await page.route('**/resources/**/banner_timeline.json*', (route) =>
    route.fulfill({
      json: {
        events: [
          {
            id: 'a',
            title: 'Spring Scout',
            type: 'support_card_banner',
            is_confirmed: true,
            global_release_date: '2025-02-01',
            gacha_type: 3,
            gacha_id: 200
          },
          {
            id: 'b',
            title: 'Trainee Spotlight',
            type: 'character_banner',
            is_confirmed: true,
            global_release_date: '2025-01-01',
            gacha_id: 201
          }
        ]
      }
    })
  );
});

test('the full history determines recent pulls and banner filters without reloading summaries', async ({
  page
}) => {
  const requests: number[] = [];
  const pulls = Array.from({ length: 502 }, (_, index) => ({
    pull_uid: String(index),
    item_id: index === 501 ? 101101 : 10001,
    banner_id: index === 501 ? 201 : 200,
    gacha_type: index === 501 ? 'character' : 'support',
    rarity: index >= 499 ? 3 : 1,
    is_pickup: index === 499,
    is_free: index === 500,
    pulled_at: '2025-02-02T00:00:00Z'
  }));
  for (const pull of pulls.slice(499, 501)) pull.item_id = 30028;
  await page.route(api + 'gacha/**', (route) => {
    const offset = Number(new URL(route.request().url()).searchParams.get('offset'));
    requests.push(offset);
    return route.fulfill({
      json: { summary: { total_pulls: pulls.length }, pulls: pulls.slice(offset, offset + 500) }
    });
  });

  await page.goto(trainer);
  const support = page.getByRole('region', { name: 'Support cards' });
  await expect(support).toContainText('501 pulls');
  await expect(support).toContainText('1.0');
  await expect(support.getByText('Free', { exact: true })).toBeVisible();
  await expect(support.getByRole('button', { name: /Inspect Kitasan Black/ })).toHaveCount(2);
  await expect(page.locator('.tracker .pull')).toHaveCount(0);

  await page.getByRole('button', { name: /Filter by banner 200/ }).click();
  await expect(page.getByRole('region', { name: 'Banner details' })).toContainText('Spring Scout');
  await expect(page.getByRole('region', { name: 'Trainees' })).toHaveCount(0);
  await page.getByRole('button', { name: /Individual pulls/ }).click();
  await page.getByRole('radio', { name: 'Featured' }).click();
  await expect(page.locator('.tracker .pull')).toHaveCount(1);
  await page.getByRole('searchbox', { name: 'Search pulls' }).fill('missing');
  await expect(page.getByText('No matching pulls.')).toBeVisible();

  await page.getByRole('button', { name: 'All banners', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Trainees' })).toContainText('1 pull');
  await expect(page.locator('.tracker .pull')).toHaveCount(0);
  expect(requests).toEqual([0, 500]);
});

test('empty history has a sync action and no fake luck', async ({ page }) => {
  await page.route(api + 'gacha/**', (r) =>
    r.fulfill({ json: { summary: { total_pulls: 0 }, pulls: [] } })
  );
  await page.goto(trainer);
  await expect(page.getByText('No pulls synced yet')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Companion sync' })).toHaveAttribute(
    'href',
    '/companion/sync'
  );
  await expect(page.getByRole('region', { name: 'Pull luck' })).toHaveCount(0);
});

test('retry replaces a changed history instead of counting the same page twice', async ({
  page
}) => {
  let changed = true;
  const pull = { pull_uid: '1', item_id: 30028, gacha_type: 'support', banner_id: 200, rarity: 3 };
  await page.route(api + 'gacha/**', (r) =>
    r.fulfill({ json: { summary: { total_pulls: changed ? 2 : 1 }, pulls: [pull] } })
  );
  await page.goto(trainer);
  await expect(page.getByText('Records unavailable')).toBeVisible();
  changed = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('region', { name: 'Support cards' })).toContainText('1 pull');
});

test('an incorrect top rarity from Companion does not inflate support luck', async ({ page }) => {
  const samples = {
    metric: 'support',
    group_id: 200,
    mode: '',
    region: '',
    attempts: 2,
    hits: 2,
    trainers: 1
  };
  await page.route(api + 'luck/**', (r) =>
    r.fulfill({
      json: {
        personal: [samples],
        community: [{ ...samples, attempts: 100, hits: 100, trainers: 12 }]
      }
    })
  );
  await page.route(api + 'gacha/**', (r) =>
    r.fulfill({
      json: {
        summary: { total_pulls: 2 },
        pulls: [10001, 30028].map((id) => ({
          pull_uid: String(id),
          item_id: id,
          banner_id: 200,
          gacha_type: 'support',
          rarity: 3
        }))
      }
    })
  );
  await page.goto(trainer);
  const support = page.getByRole('region', { name: 'Support cards' });
  await expect(support.getByText('1 of 2 pulls')).toBeVisible();
  await expect(support.getByText('SSR base odds')).toBeVisible();
  await expect(support.getByText('Free', { exact: true })).toHaveCount(0);
  await expect(support.getByRole('button', { name: /Inspect / })).toHaveCount(1);
  await expect(page.getByRole('region', { name: 'Banner history' })).not.toContainText('100%');
});
