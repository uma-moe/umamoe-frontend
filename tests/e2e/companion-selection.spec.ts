import { expect, test, type Page } from '@playwright/test';
import { mockActiveCareer } from './fixtures/active-career';
import {
  mockAdvertising,
  mockAffinity,
  mockGameArt,
  mockOwnerProfile,
  mockParentRowProfile,
  mockResources
} from './fixtures/api';

async function prepareClient(page: Page, connect: ReturnType<typeof mockActiveCareer>) {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await mockAffinity(page);
  await mockOwnerProfile(page, []);
  await mockParentRowProfile(page);
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
  await page.route('**/api/v4/career-plans/**', (route) => {
    const saved = { plan_id: 'parent-loop', visibility: 'private' };
    return route.fulfill({ json: route.request().method() === 'PUT' ? saved : [] });
  });
  await connect(page);
}

async function mockCompanionCatalog(page: Page) {
  await page.route('**/game-data/career-supports-*.json.gz', (route) => route.abort());
  await page.route('http://127.0.0.1:42420/api/master/catalog?*', (route) =>
    route.fulfill({
      json: {
        support_card_levels: { 3: [0] },
        support_cards: [
          {
            id: 30028,
            name: 'Kitasan Black',
            chara_name: 'Kitasan Black',
            chara_id: 1068,
            title: '',
            rarity: 3,
            command_id: 101,
            support_card_type: 1,
            hint_skills: [200332, 200352, 200382, 200432, 200762, 201182, 201242, 201262],
            effects: [{ effect_type: 8, values: [-1, -1, 1, -1, -1, 5, 5, -1, -1, 10, -1] }],
            unique_effect: { lv: 30, type_0: 8, value_0: 5, type_1: 19, value_1: 20 }
          }
        ]
      }
    })
  );
}

function waitForSelection(page: Page, method: 'PUT' | 'GET') {
  return page.waitForResponse(
    (response) =>
      response.url().endsWith('/helper/active') &&
      response.request().method() === method &&
      response.ok()
  );
}

async function expectActivePlan(page: Page) {
  await expect(page.getByRole('heading', { name: 'Shared loop' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Special Week / Front Runner' })).toBeVisible();
  await expect(page.getByText('Parent loop / Any scenario', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Skill sources', exact: true })).toContainText(
    '2/11 found'
  );
  await expect(page.getByLabel('Armed support deck')).toContainText('Kitasan Black');
  await expect(page.getByText('Train +15%', { exact: true })).toBeVisible();
}

async function expectParents(page: Page) {
  await expect(page.getByText('P1 / Mejiro McQueen', { exact: true })).toBeVisible();
  await expect(page.getByText('P2 / Oguri Cap', { exact: true })).toBeVisible();
}

test('asks before using a device-only career for an empty linked account', async ({ page }) => {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
  await page.goto('/companion/setup');
  await page.getByRole('button', { name: 'Continue to plan' }).click();
  await page.getByLabel('Setup name').fill('My old setup');
  await page.getByRole('button', { name: 'Save and use career' }).click();
  const heading = page.getByRole('heading', { name: 'My old setup' });
  await expect(heading).toBeVisible();

  await mockOwnerProfile(page, []);
  await mockActiveCareer()(page);
  await page.goto('/companion/career');
  const useLocal = page.getByRole('button', { name: 'Sync to account' });
  await expect(useLocal).toBeVisible();
  await expect(heading).toBeHidden();

  const saved = waitForSelection(page, 'PUT');
  await useLocal.click();
  await saved;
  await expect(heading).toBeVisible();
  await expect(useLocal).toBeHidden();
});

test('shares the active plan across isolated clients and refreshes cleared pins on focus', async ({
  page,
  browser,
  baseURL
}) => {
  const connect = mockActiveCareer();
  await prepareClient(page, connect);
  await page.goto('/companion/setup');
  await page.getByRole('radio', { name: /Parent Loop/ }).click();
  await page.getByRole('radio', { name: 'Front Runner' }).click();
  await page.getByRole('button', { name: 'Continue to plan' }).click();
  await page.getByRole('button', { name: /Pick trainee/i }).click();
  const picker = page.getByRole('dialog', { name: 'Select Character' });
  await picker.getByRole('searchbox').fill('100101');
  await picker.getByRole('radio', { name: /Special Week/ }).click();
  await page.getByLabel('Setup name').fill('Shared loop');
  await page.getByRole('tab', { name: /Parents|Legacies/ }).click();

  const pinsSaved = waitForSelection(page, 'PUT');
  await page.getByRole('button', { name: 'Use pair, Mejiro McQueen and Oguri Cap' }).click();
  await pinsSaved;
  await page.getByRole('tab', { name: /Deck/i }).click();
  const topPick = page
    .getByRole('region', { name: 'Suggested cards' })
    .getByRole('listitem')
    .first();
  await expect(topPick).toContainText('Kitasan Black');
  await topPick.getByRole('button', { name: /^Add Kitasan Black to Slot #1/ }).click();

  const planSaved = waitForSelection(page, 'PUT');
  await page.getByRole('button', { name: 'Save and use career' }).click();
  await planSaved;
  await expectActivePlan(page);
  await expectParents(page);

  const desktop = await browser.newContext({ baseURL, viewport: { width: 640, height: 840 } });
  try {
    const companion = await desktop.newPage();
    await prepareClient(companion, connect);
    await mockCompanionCatalog(companion);
    await companion.goto('/companion/career');
    await expectActivePlan(companion);
    await expectParents(companion);

    const pinsCleared = waitForSelection(companion, 'PUT');
    await companion.getByRole('button', { name: 'Clear parents' }).click();
    await pinsCleared;
    await expect(companion.getByRole('heading', { name: 'Selected parents' })).toBeHidden();

    const refreshed = waitForSelection(page, 'GET');
    await page.bringToFront();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await refreshed;
    await expect(page.getByRole('heading', { name: 'Selected parents' })).toBeHidden();
    await expectActivePlan(page);
  } finally {
    await desktop.close();
  }
});
