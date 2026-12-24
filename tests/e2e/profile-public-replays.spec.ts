import { test, expect } from './fixtures/test';
import { accountId, mockRecordsAccess, profile } from './fixtures/api';

const path = '/profile/' + accountId + '/replays';
const endpoint = '/api/v4/companion/replays/public/' + accountId;
const race = {
  share_id: 'sample-share',
  race_kind: 'room_match',
  race_id: 22,
  cm_id: null,
  recorded_at: '2026-12-15T12:00:00Z',
  summary: {
    overview: {
      winner_card_id: 100601,
      lineup_card_ids: [100101, 100201, 100301],
      lineup_ranks: [2, 3, 4],
      best_card_id: 100101,
      best_rank: 2,
      average_finish_ms: 142139
    }
  }
};

test.beforeEach(async ({ page }) => {
  await mockRecordsAccess(page.context());
  await page.route('**/api/v4/user/profile/' + accountId, (route) =>
    route.fulfill({ json: profile })
  );
});

test('visitors can filter and play public replays without owner controls or private requests', async ({
  page
}) => {
  const reads: string[] = [];
  page.context().on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (
      pathname.startsWith('/api/v4/companion/replays/') ||
      pathname.startsWith('/api/v4/companion/shares/replays/')
    ) {
      reads.push(pathname);
    }
  });

  await page.route('**' + endpoint + '*', (route) =>
    route.fulfill({
      json: [race, { ...race, share_id: 'another', race_kind: 'team_trials', race_id: 23 }]
    })
  );
  await page
    .context()
    .route('**/api/v4/companion/shares/replays/sample-share*', (route) =>
      route.fulfill({ status: 404, json: {} })
    );

  await page.goto(path);
  const play = page.getByRole('link', { name: 'Open replay for Room Match #22' });
  await expect(play).toHaveAttribute('href', '/competitive/race-analysis?share=sample-share');
  await expect(
    page.getByRole('button', { name: /^(Visibility for|Share |Copy link for|Delete cloud replay)/ })
  ).toHaveCount(0);
  await expect(page.getByText('2nd', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Open replay for/ })).toHaveCount(2);
  await page.getByRole('radio', { name: 'Room Match' }).click();
  await expect(page.getByRole('link', { name: /Open replay for/ })).toHaveCount(1);
  expect(reads).toEqual([endpoint]);

  await page.setViewportSize({ width: 320, height: 800 });
  const region = page.getByRole('region', { name: 'Race replays scroll area' });
  await expect(region.getByText('2:22.139', { exact: false })).toBeVisible();
  expect(await region.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);

  const opened = page.waitForEvent('popup');
  await play.click();
  const analysis = await opened;
  await expect(analysis).toHaveURL('/competitive/race-analysis?share=sample-share');
  await expect(analysis.getByText('Replay unavailable')).toBeVisible();
  await expect(page).toHaveURL(path);
  await expect.poll(() => reads).toContain('/api/v4/companion/shares/replays/sample-share');
});

test('hidden public replays show the privacy message instead of falling back to owner history', async ({
  page
}) => {
  const reads: string[] = [];
  await page.route('**/api/v4/companion/replays/**', (route) => {
    reads.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 403, json: {} });
  });

  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'Not sharing', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Open replay for/ })).toHaveCount(0);
  expect(reads).toEqual([endpoint]);
});

test('invalid replay links stay unavailable until a successful retry', async ({ page }) => {
  let failed = false;
  await page.route('**' + endpoint + '*', (route) => {
    if (failed) return route.fulfill({ json: [] });

    failed = true;
    return route.fulfill({ json: [{ ...race, share_id: '../bad-link' }] });
  });

  await page.goto(path);
  await expect(page.getByText('Records unavailable', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Open replay for/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText('No public replays', { exact: true })).toBeVisible();
});

test('public replay pages load further public results and return to the start', async ({
  page
}) => {
  const races = Array.from({ length: 26 }, (_, index) => ({
    ...race,
    share_id: 'share-' + index,
    race_id: index + 1
  }));
  await page.route('**' + endpoint + '*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    return route.fulfill({ json: races.slice(Number(params.get('offset'))) });
  });

  await page.goto(path);
  const replay = page.getByRole('link', { name: /Open replay for/ });
  await expect(replay.first()).toHaveAttribute('href', '/competitive/race-analysis?share=share-0');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(replay).toHaveCount(1);
  await expect(replay).toHaveAttribute('href', '/competitive/race-analysis?share=share-25');
  await page.getByRole('button', { name: 'Previous', exact: true }).click();
  await expect(
    page.getByRole('link', { name: 'Open replay for Room Match #1', exact: true })
  ).toHaveAttribute('href', '/competitive/race-analysis?share=share-0');
});
