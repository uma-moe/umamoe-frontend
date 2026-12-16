import type { CompactDatabaseFilterState } from '../../src/pages/database/database-preferences';
import { expect, test, setSliderValue, replaceQuery, type Page } from './fixtures/test';
import { mockDatabase, mockAffinity } from './fixtures/api';

async function openFactorFilters(page: Page) {
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('radio', { name: 'Advanced', exact: true }).click();

  for (const group of ['inheritance', 'main']) {
    const header = page.locator(`[data-filter-group="${group}"] .group-title`);
    if ((await header.getAttribute('aria-expanded')) === 'false') await header.click();
  }
}

async function openSharedFactorFilters(page: Page, state: CompactDatabaseFilterState) {
  await mockDatabase(page);
  await mockAffinity(page);

  const requests: URLSearchParams[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith('/search/query')) requests.push(url.searchParams);
  });

  const sharedFilters = Buffer.from(JSON.stringify(state)).toString('base64');
  await page.goto('/database?filters=' + encodeURIComponent(sharedFilters));
  await openFactorFilters(page);

  return requests;
}

test('main parent stats, aptitudes and uniques use OR while other joins stay editable', async ({
  page
}) => {
  const requests = await openSharedFactorFilters(page, {
    mb: [[10, 3, 3]],
    mp: [[320, 3, 3]],
    mg: [[1001010, 3, 3]],
    mw: [[201600, 1, 3]],
    p: [[320, 1, 9]]
  });

  for (const id of ['main-blue', 'main-pink', 'main-green']) {
    const editor = page.locator('#' + id);
    await editor.getByRole('button', { name: /^Add .* Factor/ }).click();

    await expect(editor.locator('.match-label')).toHaveText(['Match', 'OR']);
    await expect(editor.getByRole('radiogroup', { name: 'Requirement operator' })).toHaveCount(0);
  }

  await expect
    .poll(() => requests.at(-1)?.get('uql'))
    .toBe(
      '(main_blue_factors in (103) or main_blue_factors in (1, 2, 3)) and ' +
        '(main_pink_factors in (3203) or main_pink_factors in (1, 2, 3)) and ' +
        '(main_green_factors in (10010103) or main_green_factors in (1, 2, 3))'
    );

  for (const id of ['main-white', 'pink-factors']) {
    const editor = page.locator('#' + id);
    await editor.getByRole('button', { name: /^Add .* Factor/ }).click();

    const operator = editor.getByRole('radiogroup', { name: 'Requirement operator' });
    const orOption = operator.getByRole('radio', { name: 'OR', exact: true });
    await expect(operator.getByRole('radio', { name: 'AND', exact: true })).toBeChecked();

    await orOption.click();
    await expect(orOption).toBeChecked();
  }
});

test('factor toggles apply only the selected range and retain their values after reload', async ({
  page
}) => {
  const requests = await openSharedFactorFilters(page, {
    fm: 'advanced',
    w: [[201600, 1, 9]],
    mb: [[10, 1, 3, 0, 0, 0, 1]],
    mp: [[0, 1, 3]],
    mg: [[0, 1, 3]],
    mw: [[201600, 1, 3]]
  });

  const white = page.locator('#white-factors');
  await setSliderValue(white.locator('input[type="range"]').first(), 7);
  await white.getByRole('radio', { name: 'Parent occurrences', exact: true }).click();
  await setSliderValue(white.locator('input[type="range"]').first(), 3);
  const chips = page.locator('.active-filter-chips button').filter({ hasText: /^White:/ });
  await expect(chips).toContainText('3–3×');
  await expect(chips).not.toContainText('★');
  await expect.poll(() => requests.at(-1)?.get('uql')).toContain('main_white_factors');
  expect(requests.at(-1)!.get('uql')).not.toContain('2016007, 2016008, 2016009');
  await white.getByRole('radio', { name: 'Total stars', exact: true }).click();
  await expect(white.locator('input[type="range"]').first()).toHaveValue('7');
  await expect(chips).toContainText('7–9★');
  await expect(chips).not.toContainText('×');
  await expect.poll(() => requests.at(-1)?.get('white_sparks')).toBe('2016007,2016008,2016009');
  expect(requests.at(-1)!.get('uql')).not.toContain('white_factors');
  await white.getByRole('radio', { name: 'Parent occurrences', exact: true }).click();
  await expect(white.locator('input[type="range"]').first()).toHaveValue('3');
  const main = page.locator('#main-blue');
  await main.getByRole('button', { name: 'Add Blue Factor (Stats)', exact: true }).click();
  await expect(main.locator('.match-label')).toHaveText(['Match', 'OR']);
  const first = main.locator('.requirement').first();
  for (const id of ['main-blue', 'main-pink', 'main-green', 'main-white']) {
    const editor = page.locator('#' + id);
    await expect(
      editor.getByRole('radiogroup', { name: 'Factor range metric', exact: true })
    ).toHaveCount(0);

    await expect(editor.locator('input[type="range"]').first()).toHaveAttribute('min', '1');
    await expect(editor.locator('input[type="range"]').last()).toHaveAttribute('max', '3');
  }

  await setSliderValue(first.locator('input[type="range"]').first(), 2);
  await setSliderValue(first.locator('input[type="range"]').last(), 2);
  await expect(first.locator('input[type="range"]').first()).toHaveValue('2');
  await expect(first.locator('input[type="range"]').last()).toHaveValue('2');
  await expect(first.locator('small')).toHaveCount(0);
  const viewport = page.viewportSize()!;
  for (const width of [320, viewport.width]) {
    await page.setViewportSize({ ...viewport, width });
    for (const row of [
      white.locator('.requirement').first(),
      main.locator('.requirement').last()
    ]) {
      const boxes = await row.evaluate((element) =>
        Array.from(element.children, (child) => {
          const { x, y, width, height } = child.getBoundingClientRect();
          return { x, y, width, height };
        })
      );

      expect(boxes).toHaveLength(
        (await row.evaluate((element) => element.classList.contains('stars-only'))) ? 4 : 5
      );
      for (let index = 1; index < boxes.length - 1; index++) {
        expect(boxes[index]!.x).toBeGreaterThanOrEqual(
          boxes[index - 1]!.x + boxes[index - 1]!.width
        );
        expect(
          Math.abs(boxes[index]!.y + boxes[index]!.height / 2 - boxes[0]!.y - boxes[0]!.height / 2)
        ).toBeLessThan(1);
      }

      expect(boxes.at(-1)!.y).toBeGreaterThanOrEqual(boxes[0]!.y + boxes[0]!.height);
    }

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }

  await expect
    .poll(() =>
      page.evaluate(() => {
        const saved = JSON.parse(localStorage.getItem('database-filter-state-v2')!);
        return JSON.parse(atob(saved.formState)).w[0].slice(1);
      })
    )
    .toEqual([7, 9, null, 3, 3, 1]);

  await expect
    .poll(() =>
      page.evaluate(() => {
        const saved = JSON.parse(localStorage.getItem('database-filter-state-v2')!);
        return JSON.parse(atob(saved.formState)).mb;
      })
    )
    .toEqual([
      [10, 2, 2],
      [0, 1, 3, 1]
    ]);

  await white.screenshot({ path: test.info().outputPath('factor-occurrences.png') });
  await main.screenshot({ path: test.info().outputPath('main-parent-stars.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()!.width
  );
  // A shared URL intentionally takes precedence over saved preferences.
  await page.evaluate(() => history.replaceState(null, '', '/database'));
  await page.reload();
  await openFactorFilters(page);
  await expect(white.getByRole('radio', { name: 'Parent occurrences', exact: true })).toBeChecked();
  await expect(white.locator('input[type="range"]').first()).toHaveValue('3');
  await expect(chips).not.toContainText('★');
  await expect(main.locator('.match-label')).toHaveText(['Match', 'OR']);
  await expect(first.locator('input[type="range"]').first()).toHaveValue('2');
  await expect(first.locator('input[type="range"]').last()).toHaveValue('2');
  await expect(
    main.getByRole('radiogroup', { name: 'Factor range metric', exact: true })
  ).toHaveCount(0);

  await white.getByRole('button', { name: 'Add White Factor', exact: true }).click();
  const second = white.locator('.requirement').nth(1);
  await second.getByRole('combobox').fill('Groundwork');
  await page.getByRole('option', { name: 'Groundwork', exact: true }).click();
  await setSliderValue(second.locator('input[type="range"]').first(), 7);
  await expect(chips).toHaveCount(2);
  await expect(chips.nth(0)).toContainText('3–3×');
  await expect(chips.nth(1)).toContainText('7–9★');
  await expect.poll(() => requests.at(-1)?.get('uql')).toContain('2016007, 2016008, 2016009');
  expect(requests.at(-1)!.get('uql')).toContain('main_white_factors');
  await page.getByRole('radio', { name: 'UQL', exact: true }).click();
  await replaceQuery(
    page.getByRole('textbox', { name: 'UQL query', exact: true }),
    'Groundwork > 6 and Groundwork = 3x'
  );

  await expect(page.locator('.uql-status')).toContainText('Valid');
});
