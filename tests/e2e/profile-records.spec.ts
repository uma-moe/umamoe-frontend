import { test, expect } from './fixtures/test';
import { accountId, mockRecordsAccess, mockOwnerProfile, profile } from './fixtures/api';

const trainer = '/profile/' + accountId;
const companion = '**/api/v4/companion/';
const round = {
  cm_id: 1,
  round_no: 1,
  league: 'graded',
  wins: 4,
  losses: 1,
  team_json: [11],
  recorded_at: '2026-05-04T00:00:00Z'
};
const awards = [
  { kind: 'title', item_id: 100102, meta_json: { step: 2 } },
  { kind: 'trophy', item_id: 1019, meta_json: { chara_ids: [1011, 1011, 1067] } }
];

test.beforeEach(async ({ page }) => {
  await mockRecordsAccess(page);
});

test('verified owners see the sharing dialog and edit the backend section keys', async ({
  page
}) => {
  const writes: unknown[] = [];
  await mockOwnerProfile(page, writes);
  await page.goto(trainer + '?visibility=1');
  const dialog = page.getByRole('dialog', { name: 'Manage visibility' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('checkbox', { name: 'Trophies and titles' }).uncheck();
  await expect.poll(() => writes.length).toBe(1);
  await dialog.getByRole('checkbox', { name: 'Event results' }).uncheck();
  await expect.poll(() => writes.length).toBe(2);
  expect(writes[1]).toEqual({ profile_hidden: false, hidden_sections: ['achievements', 'events'] });
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toHaveCount(0);
});

test('public profile previews link to complete results and the trophy winners', async ({
  page
}) => {
  await page.route('**/api/v4/user/profile/' + accountId, (r) =>
    r.fulfill({
      json: {
        ...profile,
        cm_results: [round],
        achievements: [awards[0]],
        companion_summary: {
          manual_runs: 10,
          independent_runs: 2,
          best_manual_rank_score: 16000,
          total_sparks_3star: 6
        }
      }
    })
  );
  await page.route(companion + 'cm/' + accountId, (r) =>
    r.fulfill({ json: [round, { ...round, round_no: 2, wins: 3, losses: 2 }] })
  );
  await page.route(companion + 'cm/' + accountId + '/chara-stats', (r) =>
    r.fulfill({
      json: [{ cm_id: 1, trained_chara_id: 11, card_id: 101101, race_count: 10, win_count: 7 }]
    })
  );
  await page.route(companion + 'achievements/' + accountId, (r) => r.fulfill({ json: awards }));

  await page.goto(trainer);
  const highlights = page.getByRole('region', { name: 'Trainer highlights' });
  await expect(highlights).toContainText('Taurus Cup');
  await expect(highlights).toContainText('10 manual');
  await expect(page.getByRole('link', { name: 'My records', exact: true })).toHaveCount(0);
  await highlights.getByRole('link', { name: 'Open Results' }).click();
  await expect(page.getByText('7W / 3L')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Runner results' })).toContainText('70%');

  await page.getByRole('link', { name: 'Catalog', exact: true }).click();
  await expect(page.locator('.cup img')).toHaveAttribute(
    'src',
    /\/art\/races\/trophies\/1019\.webp$/
  );
  await page.getByRole('button', { name: 'Details for Japan Cup' }).click();
  await expect(page.getByRole('dialog')).toContainText('Winning trainees');
  await expect(page.locator('.winners .line')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Titles', exact: true }).click();
  await expect(page.getByText('Reach Team Rank D')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Details for Trusted Trainer' }).locator('img')
  ).toHaveAttribute('src', /\/art\/ui\/titles\/100102\.webp$/);
  await page.getByRole('searchbox', { name: 'Search titles' }).fill('unknown');
  await expect(page.getByText('No matching titles')).toBeVisible();
});

test('private routes and hidden records stay private on direct navigation', async ({ page }) => {
  let privateRequests = 0;
  await mockOwnerProfile(page, []);
  await page.route('**/api/auth/accounts', (r) =>
    r.fulfill({ json: [{ account_id: accountId, verification_status: 'pending' }] })
  );
  await page.route(companion + '**', (r) => {
    if (r.request().url().includes('/trainees/')) privateRequests++;
    return r.fulfill({ status: 403, json: { message: 'hidden' } });
  });

  await page.goto(trainer + '/collection');
  await expect(page.getByText('Private collection')).toBeVisible();
  expect(privateRequests).toBe(0);
  await expect(page.getByRole('button', { name: 'Manage visibility' })).toHaveCount(0);
  await page.goto(trainer + '/titles');
  await expect(page.getByText('Private records')).toBeVisible();
});

test('a failed account check can be retried before loading private records', async ({ page }) => {
  await mockOwnerProfile(page, []);
  let unavailable = true;
  let traineeRequests = 0;
  await page.route('**/api/auth/accounts', (route) => {
    if (unavailable) return route.fulfill({ status: 503, json: {} });

    return route.fallback();
  });
  await page.route(companion + 'trainees/' + accountId + '*', (route) => {
    traineeRequests++;
    return route.fulfill({ json: [] });
  });

  await page.goto(trainer + '/collection');
  const retry = page.getByRole('button', { name: 'Retry account check' });
  await expect(retry).toBeVisible();
  expect(traineeRequests).toBe(0);

  unavailable = false;
  await retry.click();
  await expect(page.getByRole('heading', { name: 'Trainees', exact: true })).toBeVisible();
  await expect.poll(() => traineeRequests).toBe(1);
});

test('linked trainer can switch regions, inspect support levels and filter scout banners', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await page.route(companion + 'trainees/' + accountId + '*', (r) =>
    r.fulfill({
      json: [{ card_id: 101101, talent_level: r.request().url().includes('region=jp') ? 3 : 5 }]
    })
  );
  await page.route(companion + 'roster/' + accountId + '*', (r) =>
    r.fulfill({ json: [{ support_card_id: 30028, limit_break: 4, level: 50 }] })
  );
  await page.route(companion + 'gacha/' + accountId + '*', (r) =>
    r.fulfill({
      json: {
        summary: { total_pulls: 1, ssr_or_3star_pulls: 1 },
        pulls: [
          {
            pull_uid: 'a',
            gacha_type: 'character',
            banner_id: 9,
            item_id: 101101,
            rarity: 3,
            pity_count: 0
          }
        ]
      }
    })
  );

  await page.goto(trainer + '/collection');
  await expect(page.locator('.line .measure strong')).toHaveText('5');
  await page.getByRole('radio', { name: 'JP', exact: true }).click();
  await expect(page.locator('.line .measure strong')).toHaveText('3');
  await page.getByRole('link', { name: 'Support cards', exact: true }).click();
  await expect(page.getByLabel('Limit break 4 of 4')).toBeVisible();
  await page.getByRole('link', { name: 'Pulls', exact: true }).click();
  await page.getByRole('button', { name: /Banner history/ }).click();
  await expect(page.getByText(/Pity 0/)).toBeVisible();
  await expect(page.locator('.tracker .pull')).toHaveCount(0);
  await page.getByRole('button', { name: /Individual pulls/ }).click();
  await expect(page.locator('.tracker .pull').first()).toBeVisible();
  await page.getByRole('button', { name: /Individual pulls/ }).click();
  await expect(page.getByRole('region', { name: 'Trainees' })).toContainText('Since last 3★');
  await page.getByRole('button', { name: 'Filter by banner 9' }).click();
  const focusedBanner = page.getByRole('region', { name: 'Banner details' });
  await expect(focusedBanner).toContainText('Banner #9');
  await expect(focusedBanner).toContainText('Recorded pity');
  await expect(page.getByRole('button', { name: 'All banners' })).toBeVisible();
});

test('competition details and owner history fit at 320px', async ({ page }) => {
  await mockOwnerProfile(page, []);
  await page.setViewportSize({ width: 320, height: 810 });
  await page.route(companion + 'loh/' + accountId, (r) =>
    r.fulfill({
      json: {
        results: [{ heroes_id: 7, league_score: 24500, ranking: 72 }],
        chara_stats: [
          {
            heroes_id: 7,
            trained_chara_id: 22,
            card_id: 101101,
            rank_count_1: 3,
            rank_count_unplaced: 1
          }
        ]
      }
    })
  );
  await page.route(companion + 'events/' + accountId, (r) =>
    r.fulfill({
      json: [{ event_type: 'training_challenge', event_id: 5, score: 200, win_count: 4 }]
    })
  );
  await page.route(companion + 'analytics/' + accountId, (r) =>
    r.fulfill({ json: { manual: [], independent: [] } })
  );
  await page.route(companion + 'runs/' + accountId + '*', (r) =>
    r.fulfill({
      json: [
        {
          run_id: 'r1',
          card_id: 101101,
          scenario_id: 1,
          run_mode: 'manual',
          status: 'completed',
          rank_score: 17533
        }
      ]
    })
  );
  await page.route(companion + 'replays/' + accountId + '*', (r) =>
    r.fulfill({
      json: [{ replay_id: 'r2', race_kind: 'room_match', race_id: 22, visibility: 'private' }]
    })
  );

  for (const [path, content] of [
    ['loh', '24,500 pts'],
    ['events', 'Training Challenge #5'],
    ['runs', 'Details'],
    ['replays', 'Room Match #22']
  ] as const) {
    await page.goto(trainer + '/' + path);
    await expect(page.getByText(content, { exact: true }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    if (path === 'loh') {
      const results = page.getByRole('region', { name: 'Runner results scroll area' });
      expect(await results.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
  }
});
