import { expect, test } from './fixtures/test';
import { mockDatabase, mockCharacterCatalog } from './fixtures/api';

test.beforeEach(async ({ page }) => {
  await mockDatabase(page);
  await mockCharacterCatalog(page);
});

test('removing a filter chip preserves other requirements and clears support-card limit break with the card', async ({
  page
}) => {
  const requests: URLSearchParams[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/search/query?'))
      requests.push(new URL(request.url()).searchParams);
  });

  const state = {
    fm: 'advanced',
    b: [
      [10, 3, 3],
      [20, 2, 2]
    ],
    sc: '123',
    lb: 4
  };

  await page.goto(
    '/database?filters=' + encodeURIComponent(Buffer.from(JSON.stringify(state)).toString('base64'))
  );
  const chips = page.getByRole('region', { name: 'Active filters', exact: true });
  await chips.getByRole('button', { name: /Blue: .*3★/ }).click();
  await expect(chips.getByRole('button', { name: /^Blue:/ })).toHaveCount(1);
  await expect.poll(() => requests.at(-1)?.getAll('blue_sparks')).toEqual(['202']);

  await chips.getByRole('button', { name: /Support: .*, LB4/ }).click();
  await expect.poll(() => requests.at(-1)?.get('support_card_id')).toBeNull();
  await expect.poll(() => requests.at(-1)?.get('min_limit_break')).toBeNull();
  await expect(chips.getByRole('button', { name: /^Blue:/ })).toHaveCount(1);
  await page.reload();
  await expect(chips.getByRole('button', { name: /^Blue:/ })).toHaveCount(1);
  await expect(chips.getByRole('button', { name: /^Support:/ })).toHaveCount(0);
});

test('UQL shows one query chip and clearing it removes the query from the search', async ({
  page
}) => {
  const requests: URLSearchParams[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/search/query?'))
      requests.push(new URL(request.url()).searchParams);
  });

  const state = { fm: 'uql', uql: 'speed >= 1000', mwc: 5 };

  await page.goto(
    '/database?filters=' + encodeURIComponent(Buffer.from(JSON.stringify(state)).toString('base64'))
  );
  const chips = page.locator('.active-filter-chips > button');
  await expect(chips).toHaveCount(1);
  await expect(chips).toHaveText('UQL: Active');
  await chips.click();
  await expect(chips).toHaveCount(0);
  await expect.poll(() => requests.at(-1)?.get('uql')).toBeNull();
});

test('shared main white category filter is visible, clearable, and does not stay stuck across reloads', async ({
  page,
  isMobile
}) => {
  const requests: URLSearchParams[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/search/query?'))
      requests.push(new URL(request.url()).searchParams);
  });

  await page.goto('/database?filters=eyJtY3djIjoyMH0%3D');

  const activeFilters = page.getByRole('region', { name: 'Active filters', exact: true });
  const mcwcChip = activeFilters.getByRole('button', {
    name: 'Main common factors ≥ 20',
    exact: true
  });

  await expect(mcwcChip).toBeVisible();
  await expect.poll(() => requests.at(-1)?.get('min_main_common_white_count')).toBe('20');

  if (isMobile) await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('radio', { name: 'Basic', exact: true }).click();
  await expect(mcwcChip).toBeVisible();

  await page.getByRole('radio', { name: 'UQL', exact: true }).click();
  await expect(activeFilters).toBeHidden();
  await expect.poll(() => new URL(page.url()).searchParams.get('filters')).toBeNull();

  await page.getByRole('radio', { name: 'Advanced', exact: true }).click();
  await expect(mcwcChip).toBeVisible();

  await mcwcChip.click();
  await expect(activeFilters).toBeHidden();
  await expect.poll(() => requests.at(-1)?.get('min_main_common_white_count')).toBeNull();
  await expect.poll(() => new URL(page.url()).searchParams.get('filters')).toBeNull();

  await page.goto('/database');
  await expect(activeFilters).toBeHidden();
  await expect.poll(() => requests.at(-1)?.get('min_main_common_white_count')).toBeNull();
  expect(new URL(page.url()).searchParams.get('filters')).toBeNull();
});

test('setting a white category threshold to zero clears it from the query and URL', async ({
  page,
  isMobile
}) => {
  const requests: URLSearchParams[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/search/query?'))
      requests.push(new URL(request.url()).searchParams);
  });

  await page.goto('/database?filters=eyJtY3djIjoyMH0%3D');
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  if (isMobile) await page.locator('[data-filter-group="main"] .group-title').click();

  const mainCategories = page.getByRole('region', {
    name: 'Main Parent White Categories',
    exact: true
  });

  await mainCategories.getByRole('button', { name: /^Common/ }).click();
  const commonCount = mainCategories.getByLabel('Minimum common count', { exact: true });
  await expect(commonCount).toHaveValue('20');
  await commonCount.fill('0');

  await expect.poll(() => requests.at(-1)?.get('min_main_common_white_count')).toBeNull();
  await expect.poll(() => new URL(page.url()).searchParams.get('filters')).toBeNull();
  await expect(page.getByRole('region', { name: 'Active filters', exact: true })).toBeHidden();
});
