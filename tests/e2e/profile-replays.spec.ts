import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { test, expect, type Page } from './fixtures/test';
import { accountId, mockOwnerProfile, mockRecordsAccess } from './fixtures/api';
import { captureFile } from './fixtures/race-capture';

const entry = {
  account_id: accountId,
  replay_id: 'sample',
  race_kind: 'room_match',
  race_id: 22,
  visibility: 'private',
  recorded_at: '2026-12-15T12:00:00Z'
};
const list = '**/api/v4/companion/replays/' + accountId;
const open = 'Open replay for Room Match #22';

test.beforeEach(async ({ page }) => {
  await mockRecordsAccess(page);
  await mockOwnerProfile(page, []);
  await page.route(list + '?*', (route) => route.fulfill({ json: [entry] }));
});

async function mockReplayCourses(page: Page) {
  const courses: Record<string, unknown> = JSON.parse(
    gunzipSync(readFileSync('tests/e2e/fixtures/replay-courses.json.gz')).toString()
  );
  for (const [name, json] of Object.entries(courses)) {
    await page
      .context()
      .route('**/resources/**/' + name + '.json*', (route) => route.fulfill({ json }));
  }
}

test('shows the lineup, winner and average time inside each row without requesting individual recordings', async ({
  page
}) => {
  await mockReplayCourses(page);
  const race = {
    ...entry,
    summary: {
      overview: {
        course_id: 10606,
        runner_count: 9,
        winner_card_id: 100601,
        lineup_card_ids: [100101, 100201, 100301, 100401, 100501],
        lineup_ranks: [2, 3, 4, 5, 6],
        average_finish_ms: 142139,
        margin_ms: 139,
        best_card_id: 100101,
        best_rank: 2
      }
    }
  };
  const trials = {
    ...entry,
    race_kind: 'team_trials',
    replay_id: 'trials',
    summary: { overview: { rounds: 5, total_score: 605321, lineup_card_ids: [100201, 100301] } }
  };
  await page.route(list + '?*', (route) => route.fulfill({ json: [race, trials] }));
  let reads = 0;
  await page.route(list + '/*', (route) => {
    reads++;
    return route.abort();
  });

  await page.goto('/profile/' + accountId + '/replays');
  const reports = page.getByRole('table', { name: 'Race replays' });
  const result = reports.getByRole('row').filter({ has: page.getByRole('button', { name: open }) });
  const winner = result.getByRole('img', { name: 'Winner, Oguri Cap' });
  const specialWeek = result.getByRole('img', { name: 'Special Week, 2nd place' });
  await expect(winner).toBeVisible();
  await expect(specialWeek).toBeVisible();
  const portraits = result.locator('[data-label="Lineup"] .art');
  await expect(portraits).toHaveCount(6);
  await expect(portraits.nth(0)).toHaveCSS('border-top-color', 'rgb(255, 215, 0)');
  await expect(portraits.nth(1)).toHaveCSS('border-top-color', 'rgb(192, 192, 192)');
  await expect(portraits.nth(2)).toHaveCSS('border-top-color', 'rgb(205, 127, 50)');
  const overlap = await portraits.evaluateAll(([first, second]) =>
    first && second ? first.getBoundingClientRect().right - second.getBoundingClientRect().left : 0
  );
  expect(overlap).toBeGreaterThan(0);
  const ownerBest = result
    .locator('[data-label="Your best"]')
    .getByTitle('Special Week, 2nd place');
  if ((page.viewportSize()?.width ?? 0) > 1000) {
    const winnerCell = result.locator('[data-label="Winner"]');
    await expect(winnerCell.getByRole('img', { name: 'Oguri Cap' })).toBeVisible();
    await expect(winnerCell.getByText('Oguri Cap')).toBeVisible();
    await expect(winnerCell.locator('.art')).toHaveCSS('border-top-color', 'rgb(255, 215, 0)');
    await expect(reports.getByRole('columnheader', { name: 'Your best' })).toBeVisible();
  }

  await expect(ownerBest).toBeVisible();
  const bestPortrait = ownerBest.getByRole('img', { name: 'Special Week' });
  await expect(bestPortrait).toBeVisible();
  await expect(ownerBest).toContainText('2nd');
  await expect(result.getByText('2:22.139', { exact: false })).toBeVisible();
  await expect(result).toContainText('Tokyo Turf 2,400 m');
  await expect(result).not.toContainText('placed');
  await expect(reports).not.toContainText('605,321 pts');
  await expect(reports.getByRole('row')).toHaveCount(3);

  await page.setViewportSize({ width: 320, height: 800 });
  await expect(ownerBest.getByText('Your best', { exact: true })).toBeVisible();
  await expect(bestPortrait).toBeVisible();
  await expect(ownerBest).toBeVisible();
  await expect(winner).toBeVisible();
  await expect(specialWeek).toBeVisible();
  await expect(result.getByText('2:22.139', { exact: false })).toBeVisible();
  const region = page.getByRole('region', { name: 'Race replays scroll area' });
  expect(await region.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
  await page.getByRole('searchbox', { name: 'Search replays on this page' }).fill('Special Week');
  await expect(reports.getByRole('row')).toHaveCount(2);
  await expect(result).toBeVisible();
  expect(reads).toBe(0);
});

test('open a synced private race in both replay views without uploading or sharing it', async ({
  page
}) => {
  await mockReplayCourses(page);

  let reads = 0;
  let simulations = 0;
  const payload: unknown = JSON.parse(captureFile('owner.json').buffer.toString());
  await page.context().route('**/api/sim/race', (route) => {
    simulations++;
    return route.abort();
  });
  await page.route(list + '/sample?include_payload=true', (route) => {
    reads++;
    return route.fulfill({ json: { ...entry, payload } });
  });
  await page.goto('/profile/' + accountId + '/replays');
  const button = page.getByRole('button', { name: open });
  await expect(button).toBeVisible();
  expect(reads).toBe(0);
  const opened = page.waitForEvent('popup');
  await button.click();
  const analysis = await opened;
  await expect(analysis).toHaveURL('/competitive/race-analysis');

  await expect(analysis.getByRole('slider', { name: 'Replay time', exact: true })).toBeVisible();
  const track = analysis.getByRole('region', { name: 'Race replay section' });
  const results = analysis.getByRole('region', { name: 'Race results section' });
  await expect(track).toBeInViewport();
  const trackTop = await track.evaluate((node) => node.getBoundingClientRect().top);
  const resultsTop = await results.evaluate((node) => node.getBoundingClientRect().top);
  expect(trackTop).toBeLessThan(resultsTop);

  await analysis.getByRole('radio', { name: 'Course map', exact: true }).click();
  await expect(analysis.locator('.map-markers .replay-marker')).toHaveCount(1);
  await analysis.getByRole('radio', { name: 'Race positions', exact: true }).click();
  await expect(
    analysis.getByRole('radio', { name: 'Race positions', exact: true })
  ).toHaveAttribute('aria-checked', 'true');
  await expect
    .poll(() => analysis.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
  await analysis.close();
  await expect(button).toBeVisible();
  expect(reads).toBe(1);
  expect(simulations).toBe(0);
});

test('recover from a missing recording and reject the wrong trainer', async ({ page }) => {
  let attempt = 0;
  await page.route(list + '/sample?include_payload=true', (route) => {
    attempt++;
    const replay = attempt === 1 ? { ...entry, account_id: 'other' } : entry;
    return route.fulfill({ json: { replay, payload: null } });
  });
  await page.goto('/profile/' + accountId + '/replays');
  await page.getByRole('button', { name: open }).click();
  const error = page.getByRole('alert').filter({ hasText: 'Replay unavailable' });
  await expect(error).toBeVisible();
  await page.getByRole('button', { name: open }).click();
  await expect.poll(() => attempt).toBe(2);
  await expect(error).toBeVisible();
  await expect(page.getByRole('button', { name: open })).toBeVisible();
});

test('source toggles filter a short history locally and retain the current cup and date', async ({
  page
}) => {
  const rows = [
    entry,
    { ...entry, replay_id: 'meeting', race_kind: 'cm', cm_id: 1, race_id: 34 },
    { ...entry, replay_id: 'second', race_kind: 'champions_meeting', cm_id: 1, race_id: 35 }
  ];
  let requests = 0;
  await page.route(list + '?*', (route) => {
    requests++;
    return route.fulfill({ json: rows });
  });

  await page.goto('/profile/' + accountId + '/replays');
  const reports = page.getByRole('table', { name: 'Race replays' });
  await expect(reports.getByRole('button', { name: open })).toBeVisible();
  const meeting = page.getByRole('radio', { name: 'Champions Meeting' });
  await expect(meeting).toContainText('Champions Meeting (2)');
  await meeting.click();

  await expect(reports.getByRole('button', { name: open })).toHaveCount(0);
  await expect(
    reports.getByRole('button', { name: 'Open replay for Taurus Cup #34' })
  ).toBeVisible();
  await expect(
    reports.getByRole('button', { name: 'Open replay for Taurus Cup #35' })
  ).toBeVisible();
  await expect(reports).toContainText('15 Dec 2026');

  await page.setViewportSize({ width: 320, height: 800 });
  const area = page.getByRole('region', { name: 'Race replays scroll area' });
  await expect(reports.getByText('Tokyo Turf 2,400 m').filter({ visible: true })).toHaveCount(2);
  expect(await area.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);

  await page.getByRole('radio', { name: 'League of Heroes' }).click();
  await expect(page.getByText('No replays from this source')).toBeVisible();
  await page.getByRole('button', { name: 'Show all sources' }).click();
  await expect(reports.getByRole('button', { name: open })).toBeVisible();
  expect(requests).toBe(1);
});

test('filtering a paged replay list includes older uploads and carries the source across pages', async ({
  page
}) => {
  const requests: string[] = [];
  await page.route(list + '?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    const source = params.get('race_kind');
    const offset = Number(params.get('offset'));
    requests.push((source ?? 'all') + '/' + offset);
    if (source === 'team_stadium') return route.fulfill({ json: [] });
    if (source === 'tt') {
      return route.fulfill({
        json: [
          {
            ...entry,
            replay_id: 'older-key',
            race_id: 150,
            race_kind: source,
            recorded_at: '2026-12-16T12:00:00Z'
          }
        ]
      });
    }

    const remaining = Math.min(26 - offset, Number(params.get('limit')));
    const rows = Array.from({ length: remaining }, (_, i) => ({
      ...entry,
      replay_id: 'entry' + (i + offset),
      race_kind: source ?? 'room_match',
      race_id: i + offset
    }));
    return route.fulfill({ json: rows });
  });

  await page.goto('/profile/' + accountId + '/replays');
  await expect(
    page.getByRole('button', { name: 'Open replay for Room Match #0', exact: true })
  ).toBeVisible();
  await page.getByRole('radio', { name: 'Team Trials' }).click();
  await expect(
    page.getByRole('button', { name: 'Open replay for Team Trials #0', exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Open replay for Team Trials #150' })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open replay for Team Trials #24' })).toHaveCount(
    0
  );

  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Open replay for Team Trials #24' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open replay for Team Trials #25' })).toBeVisible();
  await page.getByRole('radio', { name: 'All sources' }).click();
  await expect(
    page.getByRole('button', { name: 'Open replay for Room Match #0', exact: true })
  ).toBeVisible();
  expect(requests.sort()).toEqual([
    'all/0',
    'team_stadium/0',
    'team_trials/0',
    'team_trials/24',
    'tt/0'
  ]);
});

test('an unavailable recording keeps the source, search and sort', async ({ page }) => {
  const replays = [
    entry,
    { ...entry, replay_id: 'other', race_id: 8 },
    { ...entry, replay_id: 'meeting', race_kind: 'cm', cm_id: 1 }
  ];
  await page.route(list + '?*', (route) => route.fulfill({ json: replays }));
  await page.route(list + '/sample?include_payload=true', (route) =>
    route.fulfill({ json: { replay: entry, payload: null } })
  );

  await page.goto('/profile/' + accountId + '/replays');
  const reports = page.getByRole('table', { name: 'Race replays' });
  const source = page.getByRole('radio', { name: 'Room Match' });
  const search = page.getByRole('searchbox', { name: 'Search replays on this page' });
  await source.click();
  await search.fill('private room');
  await reports.getByRole('button', { name: 'Race', exact: true }).click();
  await expect(reports.getByRole('row').nth(1)).toContainText('Room Match #8');
  await reports.getByText('Room Match #22', { exact: true }).click();

  await expect(page.getByRole('alert').filter({ hasText: 'Replay unavailable' })).toBeVisible();
  await expect(source).toHaveAttribute('aria-checked', 'true');
  await expect(search).toHaveValue('private room');
  await expect(reports.getByRole('columnheader', { name: 'Race' })).toHaveAttribute(
    'aria-sort',
    'ascending'
  );
  await expect(reports.getByRole('row').nth(1)).toContainText('Room Match #8');
});

test('a shared replay opens both views without owner lookup and stops working after revocation', async ({
  page
}) => {
  await mockRecordsAccess(page);
  await mockReplayCourses(page);
  const shareId = 'Abcdef1234567890';
  const payload: unknown = JSON.parse(captureFile('owner.json').buffer.toString());
  let revoked = false;
  let shareReads = 0;
  let ownerReads = 0;

  await page.route('**/api/v4/companion/replays/**', (route) => {
    ownerReads++;
    return route.fulfill({ status: 403, json: {} });
  });
  await page.route(
    '**/api/v4/companion/shares/replays/' + shareId + '?include_payload=true',
    (route) => {
      shareReads++;
      if (revoked)
        return route.fulfill({ status: 404, json: { error: 'Shared replay not found' } });

      return route.fulfill({
        json: {
          ...entry,
          share_id: shareId,
          visibility: 'unlisted',
          account_id: null,
          cm_id: null,
          redact_trainer: true,
          summary: {},
          payload
        }
      });
    }
  );

  await page.goto('/replays/' + shareId);
  const playback = page.getByRole('slider', { name: 'Replay time', exact: true });
  await expect(playback).toBeVisible();
  await expect(page.getByRole('button', { name: 'All replays' })).toHaveCount(0);
  await page.getByRole('radio', { name: 'Course map', exact: true }).click();
  await expect(page.locator('.map-markers .replay-marker')).toHaveCount(1);

  const positions = page.getByRole('radio', { name: 'Race positions', exact: true });
  await positions.click();
  await expect(positions).toHaveAttribute('aria-checked', 'true');

  revoked = true;
  await page.reload();

  await expect(page.getByRole('heading', { name: 'Replay unavailable' })).toBeVisible();
  await expect(playback).toHaveCount(0);
  expect(shareReads).toBe(2);
  expect(ownerReads).toBe(0);
});
