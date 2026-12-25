import { expect, test, type Page } from './fixtures/test';
import { accountId, mockOwnerProfile, mockRecordsAccess } from './fixtures/api';

const api = '**/api/v4/companion/';
const MIN_TEXT_PX = 12;

const rollup = {
  scenario_id: 2,
  run_count: 128,
  total_sparks_3star: 42,
  best_rank_score: 15460,
  avg_rank_score: 13210
};
const run = {
  account_id: accountId,
  run_id: 'demo',
  run_mode: 'manual',
  status: 'completed',
  card_id: 101101,
  scenario_id: 2,
  turn_count: 72,
  visibility: 'private',
  share_scope: 'summary_only',
  share_id: null,
  redact_trainer: true,
  region: 'global',
  rank_score: 15460
};
const teamClass = {
  team_class: 6,
  sample_count: 1200,
  promotion_point: 1234567,
  keep_point: 987654,
  demotion_point: 456789
};

async function mockCompanionRecords(page: Page): Promise<void> {
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
  await mockRecordsAccess(page);
  await mockOwnerProfile(page, []);
  await page.route(api + 'replays/*', (route) => route.fulfill({ json: [] }));
  await page.route(api + 'runs/**', (route) => route.fulfill({ json: [run] }));
  await page.route(api + 'analytics/*', (route) =>
    route.fulfill({ json: { manual: [rollup], independent: [rollup] } })
  );
  await page.route(api + 'tt/**', (route) =>
    route.fulfill({
      json: {
        region: 'global',
        term_id: 12,
        estimated_total_players: 54321,
        classes: [teamClass],
        history: [],
        terms: []
      }
    })
  );
  await page.route(api + 'prefs/*', (route) => route.fulfill({ json: {} }));
  await page.route(api + 'automation/attestation/*', (route) =>
    route.fulfill({ json: { attested: false } })
  );
}

/** Lists visible text drawn below the minimum size, with any zoom on its ancestors applied. */
function findSmallText(page: Page): Promise<string[]> {
  return page.locator('[data-companion-stage]').evaluate((stage, minimum) => {
    const small: string[] = [];
    const walker = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);

    while (walker.nextNode()) {
      const text = walker.currentNode.textContent?.trim();
      const element = walker.currentNode.parentElement;
      if (!text || !element?.checkVisibility()) continue;

      const size = parseFloat(getComputedStyle(element).fontSize) * element.currentCSSZoom;
      if (size < minimum) small.push(`${text} (${size}px)`);
    }

    return small;
  }, MIN_TEXT_PX);
}

/** Lists elements that reach past the right edge of the companion page. */
function findOverflow(page: Page): Promise<string[]> {
  return page.locator('[data-companion-stage]').evaluate((stage) => {
    const edge = stage.getBoundingClientRect().right + 1;

    return Array.from(stage.querySelectorAll('*'))
      .filter(
        (element) => element.checkVisibility() && element.getBoundingClientRect().right > edge
      )
      .map((element) => element.className.toString() || element.tagName);
  });
}

const tabs = [
  { route: '/companion/runs', ready: 'Class 6', grid: '.runs-compare' },
  { route: '/companion/sync', ready: 'Race replays', grid: '.sync-checks' }
];

for (const { route, ready, grid } of tabs) {
  test(`${route} stays readable at narrow and wide window sizes`, async ({ page }) => {
    await mockCompanionRecords(page);
    await page.goto(route);
    await expect(page.getByText(ready, { exact: true })).toBeVisible();

    const columnCount = () =>
      page
        .locator(grid)
        .evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length);

    for (const { width, columns } of [
      { width: 390, columns: 1 },
      { width: 600, columns: 1 },
      { width: 700, columns: 1 },
      { width: 1536, columns: 2 }
    ]) {
      await page.setViewportSize({ width, height: 960 });
      await expect.poll(columnCount, `columns at ${width}px`).toBe(columns);
      expect(await findSmallText(page), `small text at ${width}px`).toEqual([]);
      expect(await findOverflow(page), `overflow at ${width}px`).toEqual([]);
    }
  });
}
