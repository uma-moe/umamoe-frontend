import { test, expect } from './fixtures/test';
import {
  accountId,
  mockOwnerProfile,
  mockRecordsAccess,
  mockCharacterCatalog,
  profile,
  supportCards
} from './fixtures/api';

const trainer = '/profile/' + accountId;
const api = '**/api/v4/companion/';
const shared = '/public/' + accountId;

test.beforeEach(async ({ page }) => {
  await mockRecordsAccess(page);
  await page.route('**/api/v4/user/profile/' + accountId, (r) => r.fulfill({ json: profile }));
  await page.route(api + 'luck' + shared + '?*', (r) =>
    r.fulfill({ json: { personal: [], community: [] } })
  );
});

test('visitors can inspect the shared roster and pull history without requesting owner data', async ({
  page
}) => {
  const ownerRequests: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (
      pathname.startsWith('/api/v4/companion/') &&
      pathname.includes(accountId) &&
      !pathname.includes('/public/')
    )
      ownerRequests.push(pathname);
  });
  await mockCharacterCatalog(page);
  await page.route('**/resources/**/support-cards-db.json*', (r) =>
    r.fulfill({ json: supportCards })
  );
  await page.route(api + 'trainees' + shared + '*', (r) =>
    r.fulfill({ json: [{ card_id: 100101, talent_level: 4 }] })
  );
  await page.route(api + 'roster' + shared + '*', (r) =>
    r.fulfill({ json: [{ support_card_id: 30028, limit_break: 4, level: 50, experience: 0 }] })
  );
  await page.route(api + 'population*', (r) =>
    r.fulfill({ json: { trainers: 100, owners: { 100101: 40 } } })
  );
  const pull = {
    pull_uid: '1',
    gacha_type: 'character',
    item_id: 101101,
    banner_id: 3,
    rarity: 3,
    pulled_at: '2026-03-05'
  };
  await page.route(api + 'gacha' + shared + '*', (r) =>
    r.fulfill({ json: { summary: { total_pulls: 1 }, pulls: [pull] } })
  );

  await page.goto(trainer + '/collection');
  await expect(page.getByRole('button', { name: /^Inspect Special Week/ })).toBeVisible();

  await page.goto(trainer + '/supports');
  await expect(page.getByRole('button', { name: /^Inspect Kitasan Black/ })).toBeVisible();

  await page.goto(trainer + '/scouts');
  await expect(page.getByText('Individual pulls (1)')).toBeVisible();
  expect(ownerRequests).toEqual([]);
});

test('visitor rolling luck reads only public full logs and links to the shared run', async ({
  page
}) => {
  const runs = Array.from({ length: 10 }, (_, i) => ({
    reference: 'shared-' + i,
    account_id: accountId,
    card_id: 101101,
    scenario_id: 1,
    run_mode: 'manual',
    region: 'global',
    turn_count: 1,
    has_turn_log: i !== 3,
    sparks: { blue_stars: 2 }
  }));
  const requested: string[] = [];
  await page.route(api + 'luck' + shared + '/runs', (r) => r.fulfill({ json: runs }));
  await page.route(api + 'training-history' + shared + '*', (r) => {
    const ids = new URL(r.request().url()).searchParams.get('ids')?.split(',') ?? [];
    requested.push(...ids);
    const facilities = Array.from({ length: 5 }, (_, facility) => ({
      facility,
      partners: facility === 2 ? [{ chara_id: 2001 }] : []
    }));
    const log = { turns: [{ turn: 1, action: 'speed', facilities }] };
    return r.fulfill({ json: Object.fromEntries(ids.map((id) => [id, log])) });
  });

  await page.goto(trainer + '/runs?view=luck');
  await expect(page.getByRole('region', { name: 'Rolling training outcomes' })).toContainText(
    '9 of 10 logs measured'
  );
  expect(requested.sort()).toEqual(
    runs.filter((run) => run.has_turn_log).map((run) => run.reference)
  );
  await expect(page.locator('a[href^="/run/shared-"]').first()).toBeVisible();
});

test('footer visibility stays in sync when the trainer then hides a page', async ({ page }) => {
  const writes: unknown[] = [];
  await mockOwnerProfile(page, writes);
  await page.goto(trainer);
  const manage = page.getByRole('button', { name: 'Manage visibility' });
  await expect(manage).toBeEnabled();

  await page
    .locator('.site-footer')
    .getByRole('button', { name: 'Global settings', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Global settings' });
  const control = dialog.getByRole('radiogroup', {
    name: 'Default visibility for runs and replays'
  });
  await expect(dialog.getByRole('radiogroup')).toHaveCount(1);
  await expect(control.getByRole('radio', { name: 'Public' })).toBeChecked();
  await control.getByRole('radio', { name: 'Unlisted' }).click();
  await expect.poll(() => writes.length).toBe(1);
  await expect(control.getByRole('radio', { name: 'Unlisted' })).toBeEnabled();
  await page.keyboard.press('Escape');
  await manage.click();

  const profileDialog = page.getByRole('dialog', { name: 'Manage visibility' });
  await expect(
    profileDialog
      .getByRole('radiogroup', { name: 'Default visibility for runs and replays' })
      .getByRole('radio', { name: 'Unlisted' })
  ).toBeChecked();
  await profileDialog.getByRole('checkbox', { name: 'Pulls' }).uncheck();
  await expect
    .poll(() => writes.at(-1))
    .toEqual({
      profile_hidden: false,
      hidden_sections: ['unlisted_new_uploads', 'pulls']
    });
});
