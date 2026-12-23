import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { test, expect, type Page } from './fixtures/test';
import { accountId, mockOwnerProfile, mockRecordsAccess } from './fixtures/api';
import { captureFile } from './fixtures/race-capture';

const racesPath = '/companion/races';
const archiveUrl = 'http://127.0.0.1:42420/api/races';
const cloudUrl = '**/api/v4/companion/replays/' + accountId;
const localRace = {
  kind: 'cm',
  fileName: 'qualifier.json',
  modifiedAtMs: Date.parse('2026-12-15T13:00:00Z'),
  sizeBytes: 1224
};
const cloudRace = {
  account_id: accountId,
  replay_id: 'sample',
  race_kind: 'room_match',
  race_id: 22,
  recorded_at: '2026-12-15T12:00:00Z',
  visibility: 'private',
  redact_trainer: true,
  share_id: null
};

test.beforeEach(async ({ page }) => {
  await mockRecordsAccess(page);
  await mockOwnerProfile(page, []);
  await page.route(/^http:\/\/127\.0\.0\.1:4242\d\//, (route) => route.abort());
  await page.route(archiveUrl, (route) => route.fulfill({ json: { races: [localRace] } }));
  await page.route(cloudUrl + '/**', (route) => route.abort());
  await page.route(cloudUrl + '?*', (route) => route.fulfill({ json: [cloudRace] }));
});

async function mockReplayCourses(page: Page) {
  const courses: Record<string, unknown> = JSON.parse(
    gunzipSync(readFileSync('tests/e2e/fixtures/replay-courses.json.gz')).toString()
  );

  for (const [name, json] of Object.entries(courses)) {
    await page.route('**/resources/**/' + name + '.json*', (route) => route.fulfill({ json }));
  }
}

function raceRow(page: Page, source: string) {
  return page
    .getByRole('table', { name: 'Race replays' })
    .getByRole('row')
    .filter({
      has: page.getByText(source, { exact: true })
    });
}

test('the recording source filter switches between local and cloud races without reloading', async ({
  page
}) => {
  let requests = 0;
  await page.route(cloudUrl + '?*', (route) => {
    requests++;
    return route.fulfill({ json: [cloudRace] });
  });

  await page.goto(racesPath);
  const sections = page.getByLabel('Companion sections');
  await expect(sections.getByText('Races', { exact: true })).toBeVisible();

  const sources = page.getByRole('radiogroup', { name: 'Recording source' });
  await expect(raceRow(page, 'Cloud')).toBeVisible();
  const initialRequests = requests;

  await sources.getByRole('radio', { name: /^Local/ }).click();
  await expect(raceRow(page, 'Local')).toBeVisible();
  await expect(raceRow(page, 'Cloud')).toHaveCount(0);

  await sources.getByRole('radio', { name: /^Cloud/ }).click();
  await expect(raceRow(page, 'Cloud')).toBeVisible();
  await expect(raceRow(page, 'Local')).toHaveCount(0);
  expect(requests).toBe(initialRequests);
});

for (const source of ['Local', 'Cloud']) {
  test(
    'opens a ' + source.toLowerCase() + ' race directly from the combined replay table',
    async ({ page }) => {
      await mockReplayCourses(page);
      const payload: unknown = JSON.parse(captureFile('fixture.json').buffer.toString());
      const reads: string[] = [];
      await page.route(archiveUrl + '/cm/qualifier.json', (route) => {
        reads.push('Local');
        return route.fulfill({ json: payload });
      });
      await page.route(cloudUrl + '/sample?include_payload=true', (route) => {
        reads.push('Cloud');
        return route.fulfill({ json: { ...cloudRace, payload } });
      });
      await page.route('**/api/sim/race', (route) => route.abort());

      await page.goto(racesPath);
      await expect(raceRow(page, 'Cloud')).toContainText('Room Match');
      await expect(raceRow(page, 'Local')).toBeVisible();
      await expect(
        raceRow(page, 'Local').getByRole('button', { name: /Delete cloud|Share |Visibility for/ })
      ).toHaveCount(0);
      expect(reads).toEqual([]);

      await raceRow(page, source)
        .getByRole('button', { name: /^Open replay for / })
        .click();

      await expect(page.getByRole('slider', { name: 'Replay time', exact: true })).toBeVisible();
      expect(reads).toEqual([source]);
    }
  );
}

test('deleting a cloud replay requires confirmation and leaves the local recording available', async ({
  page
}) => {
  const localCopy = { ...localRace, kind: cloudRace.race_kind, replayId: cloudRace.replay_id };
  await page.route(archiveUrl, (route) => route.fulfill({ json: { races: [localCopy] } }));
  let deletions = 0;
  await page.route(cloudUrl + '?*', (route) =>
    route.fulfill({ json: deletions ? [] : [cloudRace] })
  );
  await page.route(cloudUrl + '/sample', (route) => {
    expect(route.request().method()).toBe('DELETE');
    deletions++;
    return route.fulfill({ json: { replay_id: 'sample', deleted: true } });
  });

  await page.goto(racesPath);
  const pairedRace = raceRow(page, 'Local + cloud');
  const remove = pairedRace.getByRole('button', { name: /^Delete cloud replay for / });
  const confirmation = page.getByRole('dialog', { name: 'Delete cloud replay' });
  await expect(pairedRace).toBeVisible();
  await expect(raceRow(page, 'Local')).toHaveCount(0);
  await expect(raceRow(page, 'Cloud')).toHaveCount(0);
  await remove.click();
  await expect(confirmation).toContainText('local archive copy');
  await confirmation.getByRole('button', { name: 'Cancel' }).click();
  await expect(confirmation).toBeHidden();
  expect(deletions).toBe(0);

  await remove.click();
  await confirmation.getByRole('button', { name: 'Delete replay' }).click();

  await expect(pairedRace).toHaveCount(0);
  await expect(
    raceRow(page, 'Local').getByRole('button', { name: /^Open replay for / })
  ).toBeVisible();
  expect(deletions).toBe(1);
});

test('sharing a cloud race copies the revocable viewer URL and Private removes the link', async ({
  page
}) => {
  const shareId = 'Qr12AS45ZX36po97';
  const writes: unknown[] = [];
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (value: string) => sessionStorage.setItem('copied', value) }
    });
  });
  await page.route(cloudUrl + '/sample/share', (route) => {
    const request = route.request();
    expect(request.method()).toBe('PATCH');
    writes.push(request.postDataJSON());
    const visibility = writes.length === 1 ? 'unlisted' : 'private';
    return route.fulfill({
      json: {
        replay_id: cloudRace.replay_id,
        visibility,
        redact_trainer: true,
        share_id: visibility === 'private' ? null : shareId,
        share_cdn_url: 'https://storage.invalid/replays/raw.json.gz'
      }
    });
  });

  await page.goto(racesPath);
  const row = raceRow(page, 'Cloud');
  const share = row.getByRole('button', { name: /^Share / });
  const access = row.getByRole('button', { name: /^Visibility for / });
  await share.click();
  await page.getByRole('button', { name: 'Create and copy link' }).click();

  await expect(access).toHaveAccessibleName(/Unlisted/);
  const viewerUrl = new URL('/replays/' + shareId, page.url()).href;
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('copied'))).toBe(viewerUrl);

  await access.click();
  await page.getByRole('menuitemradio', { name: 'Private', exact: true }).click();

  await expect(share).toBeVisible();
  await expect(row.getByRole('button', { name: /^Copy link for / })).toHaveCount(0);
  expect(writes).toEqual([
    { visibility: 'unlisted', redact_trainer: true },
    { visibility: 'private', redact_trainer: true }
  ]);
});
