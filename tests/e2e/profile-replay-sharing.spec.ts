import { test, expect } from './fixtures/test';
import { accountId, mockOwnerProfile, mockRecordsAccess } from './fixtures/api';

const list = '**/api/v4/companion/replays/' + accountId;
const entry = {
  account_id: accountId,
  replay_id: 'sample',
  race_kind: 'room_match',
  race_id: 22,
  recorded_at: '2026-12-15T12:00:00Z'
};
const shareId = 'Qr12AS45ZX36po97';
const path = '/profile/' + accountId + '/replays';

test.beforeEach(async ({ page }) => {
  await mockRecordsAccess(page);
  await mockOwnerProfile(page, []);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value: string) => sessionStorage.setItem('copied', value)
      }
    });
  });
});

test('share creates one link, copy reuses it and Private revokes access', async ({ page }) => {
  let visibility = 'private';
  const writes: unknown[] = [];
  let recordingReads = 0;
  await page.route(list + '?*', (route) =>
    route.fulfill({
      json: [{ ...entry, visibility, share_id: visibility === 'private' ? null : shareId }]
    })
  );
  await page.route(list + '/sample?*', (route) => {
    recordingReads++;
    return route.abort();
  });
  await page.route(list + '/sample/share', (route) => {
    const request = route.request();
    expect(request.method()).toBe('PATCH');
    const body = request.postDataJSON();
    writes.push(body);
    visibility = body.visibility;
    return route.fulfill({
      json: {
        replay_id: entry.replay_id,
        visibility,
        redact_trainer: body.redact_trainer,
        share_id: visibility === 'private' ? null : shareId,
        share_cdn_url: 'https://storage.invalid/replays/raw.json.gz'
      }
    });
  });

  await page.goto(path);
  const link = new URL('/replays/' + shareId, page.url()).href;
  const share = page.getByRole('button', { name: 'Share Room Match #22', exact: true });
  const copy = page.getByRole('button', { name: 'Copy link for Room Match #22' });
  const access = page.getByRole('button', { name: /Visibility for Room Match #22/ });
  const clipboard = () => page.evaluate(() => sessionStorage.getItem('copied'));

  await share.click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(writes).toHaveLength(0);
  await share.click();
  await page.getByRole('button', { name: 'Create and copy link' }).click();

  await expect(access).toHaveAccessibleName(/Unlisted/);
  await expect.poll(clipboard).toBe(link);
  expect(writes).toEqual([{ visibility: 'unlisted', redact_trainer: true }]);

  await page.reload();
  await page.evaluate(() => sessionStorage.removeItem('copied'));
  await copy.click();
  await expect.poll(clipboard).toBe(link);
  expect(writes).toHaveLength(1);

  await access.click();
  const options = page.getByRole('menuitemradio');
  await expect(options).toHaveText(['Private', 'Unlisted', 'Public']);
  await expect(page.getByRole('menuitemradio', { checked: true })).toHaveAccessibleName('Unlisted');

  await page.getByRole('menuitemradio', { name: 'Public', exact: true }).click();
  await expect(access).toHaveAccessibleName(/Public/);
  await access.click();
  await page.getByRole('menuitemradio', { name: 'Private', exact: true }).click();

  await expect(share).toBeVisible();
  await expect(copy).toHaveCount(0);
  await page.getByRole('radio', { name: 'Room Match' }).click();
  await expect(access).toHaveAccessibleName(/Private/);
  expect(writes.slice(1)).toEqual([
    { visibility: 'public', redact_trainer: false },
    { visibility: 'private', redact_trainer: true }
  ]);
  expect(recordingReads).toBe(0);
});

test('failed revocation keeps the saved state and a denied clipboard offers manual copy', async ({
  page
}) => {
  await page.route(list + '?*', (route) =>
    route.fulfill({
      json: [{ ...entry, visibility: 'unlisted', share_id: shareId }]
    })
  );
  await page.route(list + '/sample/share', (route) => route.fulfill({ status: 503, json: {} }));
  await page.goto(path);
  const access = page.getByRole('button', { name: /Visibility for Room Match #22/ });
  await access.click();
  await page.getByRole('menuitemradio', { name: 'Private', exact: true }).click();

  await expect(page.getByText(/Could not confirm visibility/)).toBeVisible();
  await expect(access).toHaveAccessibleName(/Unlisted/);
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => {
      throw new Error('Denied');
    };
    document.execCommand = () => false;
  });
  await page.getByRole('button', { name: 'Copy link for Room Match #22' }).click();
  await expect(page.getByLabel('Replay link', { exact: true })).toHaveValue(
    new URL('/replays/' + shareId, page.url()).href
  );
});
