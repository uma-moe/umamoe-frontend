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

test('collection pages save independently', async ({ page }) => {
  const writes: unknown[] = [];
  await mockOwnerProfile(page, writes);
  await page.route(companion + 'runs/' + accountId + '*', (route) => route.fulfill({ json: [] }));
  await page.goto(trainer + '/runs');

  const toggle = page.getByRole('button', { name: 'Runs public', exact: true });
  await toggle.click();
  await expect
    .poll(() => writes.at(-1))
    .toEqual({ profile_hidden: false, hidden_sections: ['runs'] });
  await expect(page.getByRole('button', { name: 'Runs hidden', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Manage visibility' }).click();

  const dialog = page.getByRole('dialog', { name: 'Manage visibility' });
  await expect(dialog.getByRole('checkbox', { name: 'Runs', exact: true })).not.toBeChecked();
  const extra = [
    ['Trainees', 'trainees'],
    ['Support cards', 'support_cards'],
    ['Pulls', 'pulls'],
    ['Rolling luck', 'rolling_luck'],
    ['Replays', 'replays']
  ] as const;
  const hidden = ['runs'];
  for (const [name, key] of extra) {
    const checkbox = dialog.getByRole('checkbox', { name, exact: true });
    await expect(checkbox).toBeChecked();
    await checkbox.uncheck();
    hidden.push(key);
    await expect
      .poll(() => writes.at(-1))
      .toEqual({ profile_hidden: false, hidden_sections: hidden });
  }
  await dialog.getByRole('checkbox', { name: 'Runs', exact: true }).check();
  await expect
    .poll(() => writes.at(-1))
    .toEqual({ profile_hidden: false, hidden_sections: hidden.slice(1) });
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(toggle).toBeVisible();
});

test('one default visibility applies to new runs and replays', async ({ page }) => {
  const writes: unknown[] = [];
  await mockOwnerProfile(page, writes);
  await page.goto(trainer + '?visibility=1');
  const dialog = page.getByRole('dialog', { name: 'Manage visibility' });
  await expect(dialog.getByRole('heading', { name: 'Default visibility' })).toBeVisible();

  const control = dialog.getByRole('radiogroup', {
    name: 'Default visibility for runs and replays'
  });
  await expect(dialog.getByRole('radiogroup')).toHaveCount(1);
  await expect(control.getByRole('radio')).toHaveText(['Public', 'Unlisted', 'Private']);
  await expect(control.getByRole('radio', { name: 'Public' })).toBeChecked();

  const changes = [
    ['Unlisted', ['unlisted_new_uploads']],
    ['Private', ['private_new_uploads']],
    ['Public', []]
  ] as const;
  for (const [index, [name, hidden]] of changes.entries()) {
    const option = control.getByRole('radio', { name });
    await option.click();
    await expect.poll(() => writes.length).toBe(index + 1);
    await expect(option).toBeEnabled();
    await expect(option).toBeChecked();
    expect(writes[index]).toEqual({ profile_hidden: false, hidden_sections: hidden });
  }

  await control.getByRole('radio', { name: 'Public' }).click();
  expect(writes).toHaveLength(changes.length);
});

test('default visibility resolves conflicts to private and restores failed changes', async ({
  page
}) => {
  const writes: unknown[] = [];
  await mockOwnerProfile(page, writes);
  const url = '**/api/v4/user/profile/' + accountId + '/visibility';
  await page.route(
    url,
    (route) =>
      route.fulfill({
        json: {
          profile_hidden: false,
          hidden_sections: [
            'events',
            'private_new_runs',
            'unlisted_new_runs',
            'unlisted_new_replays'
          ]
        }
      }),
    { times: 1 }
  );
  await page.goto(trainer + '?visibility=1');
  const dialog = page.getByRole('dialog', { name: 'Manage visibility' });
  const control = dialog.getByRole('radiogroup', {
    name: 'Default visibility for runs and replays'
  });
  await expect(control.getByRole('radio', { name: 'Private' })).toBeChecked();
  await control.getByRole('radio', { name: 'Unlisted' }).click();
  await expect
    .poll(() => writes)
    .toEqual([
      {
        profile_hidden: false,
        hidden_sections: ['events', 'unlisted_new_uploads']
      }
    ]);

  await page.route(url, (route) => route.fulfill({ status: 403, json: {} }), { times: 1 });
  await control.getByRole('radio', { name: 'Public' }).click();
  await expect(dialog.getByText(/Visibility changes could not be saved/)).toBeVisible();
  await expect(control.getByRole('radio', { name: 'Unlisted' })).toBeChecked();
});

test('a failed settings read keeps owner visibility controls locked until retry', async ({
  page
}) => {
  const writes: unknown[] = [];
  await mockOwnerProfile(page, writes);
  await page.route(
    '**/api/v4/user/profile/' + accountId + '/visibility',
    (route) => route.fulfill({ status: 404, json: {} }),
    { times: 1 }
  );
  await page.goto(trainer);
  const settings = page.getByRole('button', { name: 'Manage visibility' });
  await expect(page.getByText('Could not load profile visibility.')).toBeVisible();
  await expect(settings).toBeDisabled();

  await page.getByRole('button', { name: 'Retry visibility' }).click();
  await expect(settings).toBeEnabled();
  expect(writes).toEqual([]);
});

test('visitor collection waits for valid visibility before loading public data', async ({
  page
}) => {
  const paths: string[] = [];
  await page.route('**/api/v4/user/profile/' + accountId, (route) =>
    route.fulfill({ json: profile })
  );
  await page.route(
    '**/api/v4/user/profile/' + accountId + '/visibility',
    (route) => route.fulfill({ status: 404, json: {} }),
    { times: 1 }
  );
  await page.route(companion + 'training-logs/public/' + accountId + '*', (route) => {
    paths.push(new URL(route.request().url()).pathname);
    return route.fulfill({ json: [] });
  });
  await page.goto(trainer + '/runs');
  await expect(page.getByText('Could not load profile visibility.')).toBeVisible();
  expect(paths).toEqual([]);

  await page.getByRole('button', { name: 'Retry visibility' }).click();
  await expect(page.getByText('No public runs', { exact: true })).toBeVisible();
  expect(paths).toEqual(['/api/v4/companion/training-logs/public/' + accountId]);
});

test('public profile previews link to complete results and the trophy winners', async ({
  page,
  isMobile
}) => {
  await page.route('**/api/v4/user/profile/' + accountId, (r) =>
    r.fulfill({
      json: {
        ...profile,
        cm_results: [round],
        loh_results: [{ heroes_id: 7, league_score: 24500, wins: 12, losses: 8 }],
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
  const highlights = page.getByRole('region', { name: 'Highlights' });
  await expect(highlights).toContainText('Taurus Cup');
  const chart = page.getByRole('figure', { name: 'Fan activity' });
  const chartBox = await chart.boundingBox();
  const highlightsBox = await highlights.boundingBox();
  if (!chartBox || !highlightsBox) throw new Error('Missing profile activity');

  if (isMobile) {
    expect(chartBox.y).toBeGreaterThanOrEqual(highlightsBox.y + highlightsBox.height);
  } else {
    expect(highlightsBox.x).toBeGreaterThanOrEqual(chartBox.x + chartBox.width);
  }

  const meeting = highlights.getByRole('link', { name: 'Open Results' });
  const league = highlights.getByRole('link', { name: 'Open League' });
  await expect(meeting).toContainText('80% WR');
  await expect(meeting).toContainText('4W / 1L');
  await expect(league).toContainText('60% WR');
  await expect(league).toContainText('12W / 8L');
  await expect(highlights).toContainText('10 manual');
  await expect(page.getByRole('link', { name: 'Collection', exact: true })).toHaveAttribute(
    'href',
    trainer + '/collection'
  );
  await meeting.click();
  await expect(page.getByText('7W / 3L')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Parity Trainer', exact: true })).toHaveAttribute(
    'href',
    trainer
  );
  await expect(page.getByRole('table', { name: 'Runner results' })).toContainText('70%');

  await page.getByRole('button', { name: 'Profile section, Results' }).click();
  await expect(page.getByRole('menuitem', { name: 'Collection', exact: true })).toHaveAttribute(
    'href',
    trainer + '/collection'
  );
  await page.getByRole('menuitem', { name: 'Catalog', exact: true }).click();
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
  await page.route('**/api/v4/user/profile/' + accountId + '/visibility', (route) =>
    route.fulfill({ json: { profile_hidden: false, hidden_sections: ['trainees'] } })
  );
  await page.route('**/api/auth/accounts', (r) =>
    r.fulfill({ json: [{ account_id: accountId, verification_status: 'pending' }] })
  );
  await page.route(companion + '**', (r) => {
    if (r.request().url().includes('/trainees/')) privateRequests++;
    return r.fulfill({ status: 403, json: { message: 'hidden' } });
  });

  await page.goto(trainer + '/collection');
  await expect(page.getByRole('heading', { name: 'Not sharing', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Trainees', exact: true })).toHaveCount(0);
  expect(privateRequests).toBe(0);
  await expect(page.getByRole('button', { name: 'Manage visibility' })).toHaveCount(0);
  await page.goto(trainer + '/titles');
  await expect(page.getByRole('heading', { name: 'Not sharing', exact: true })).toBeVisible();
});

test('a failed account check can be retried before loading private records', async ({ page }) => {
  await mockOwnerProfile(page, []);
  let unavailable = true;
  let traineeRequests = 0;
  const visibility = Promise.withResolvers<void>();
  await page.route('**/api/v4/user/profile/' + accountId + '/visibility', async (route) => {
    await visibility.promise;
    await route.fallback();
  });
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
  await expect(page.getByText('No trainees synced for this region')).toBeVisible();
  expect(traineeRequests).toBe(1);

  visibility.resolve();
  await expect(page.getByRole('button', { name: 'Manage visibility' })).toBeEnabled();
  await expect(page.getByText('No trainees synced for this region')).toBeVisible();
  expect(traineeRequests).toBe(1);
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
  await expect(page.locator('.entries .measure strong')).toHaveText('5');
  await page.getByRole('radio', { name: 'JP', exact: true }).click();
  await expect(page.locator('.entries .measure strong')).toHaveText('3');
  await page.getByRole('link', { name: 'Support cards', exact: true }).click();
  await expect(page.getByLabel('Limit break 4 of 4')).toBeVisible();
  await page.getByRole('button', { name: 'Collection filters' }).click();
  await page.getByRole('combobox', { name: 'Limit breaks' }).click();
  await page.getByRole('option', { name: '3 LB' }).click();
  await expect(page.getByText('No matches', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Clear collection filters' }).click();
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

test('run search matches trainee and outfit in the current page without refetching', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  const runs = [101101, 100101, 100102].map((card_id, index) => ({
    run_id: 'sample-' + index,
    card_id,
    scenario_id: 5,
    run_mode: 'manual',
    status: 'completed',
    turn_count: 72
  }));
  let requests = 0;
  await page.route(companion + 'runs/' + accountId + '*', (route) => {
    requests++;
    return route.fulfill({ json: runs });
  });
  await page.route(companion + 'analytics/' + accountId, (route) =>
    route.fulfill({ json: { manual: [], independent: [] } })
  );

  await page.goto(trainer + '/runs');
  const reports = page.getByRole('link', { name: /^Open run for / });
  const search = page.getByRole('searchbox', { name: 'Search trainees and outfits on this page' });
  await expect(reports).toHaveCount(3);

  await search.fill(' special WEEK ');
  await expect(reports).toHaveCount(2);
  await search.fill('summer');
  await expect(reports).toHaveCount(1);
  await expect(reports).toHaveAttribute('href', trainer + '/run/sample-2');

  await search.fill('absent');
  await expect(page.getByText('No matching trainees on this page')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search', exact: true }).click();
  await expect(reports).toHaveCount(3);
  expect(requests).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()?.width
  );
});

test('run rows keep the outfit, scenario and actions visible on narrow and wide screens', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  const run = {
    run_id: 'summer',
    summary_metrics: { talent_level: 3 },
    completed_at: '2026-12-07',
    card_id: 100102,
    scenario_id: 5,
    region: 'global',
    run_mode: 'manual',
    status: 'completed',
    turn_count: 72
  };
  await page.route(companion + 'runs/' + accountId + '*', (route) =>
    route.fulfill({ json: [run] })
  );

  await page.goto(trainer + '/runs');
  const results = page.locator('.results');
  const identity = results.locator('.identity');
  const course = results.locator('.line:not(.header) .course');
  const scenario = course.locator('img');
  const open = results.getByRole('link', { name: 'Open run for Special Week' });
  const compare = results.getByRole('button', { name: 'Compare Special Week' });

  for (const width of [320, 1390]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(identity.locator('.art--square img')).toHaveAttribute(
      'src',
      /\/umas\/100102\/icon-gold\.webp$/
    );
    await expect(identity.getByText('Summer', { exact: true })).toBeVisible();
    await expect(identity.getByText(/^Manual\b/)).toBeHidden();
    await expect(scenario).toBeVisible();
    await expect(scenario).toHaveAccessibleName('Grandmasters');
    await expect(scenario).toHaveCSS('object-fit', 'contain');
    const art = identity.locator('.art--square');
    const size = width === 320 ? 40 : 50;
    await expect(art).toHaveCSS('border-top-width', '0px');
    await expect(art).toHaveCSS('height', size + 'px');
    await expect(art).toHaveCSS('width', size + 'px');
    await expect(scenario).toHaveCSS('height', size + 'px');
    expect(await course.evaluate((cell) => cell.clientWidth)).toBeGreaterThanOrEqual(
      width === 320 ? 60 : 90
    );
    await expect(course).toHaveText('');
    for (const action of [open, compare]) {
      await expect(action).toHaveCSS('border-top-style', 'solid');
      await expect(action).toHaveCSS('border-top-width', '1px');
      await expect(action).not.toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
      await expect(action.locator('svg')).toBeVisible();

      const bounds = await action.evaluate((button) => {
        const box = button.getBoundingClientRect();
        const icon = button.querySelector('svg')?.getBoundingClientRect();
        if (!icon) throw new Error('Missing action icon');

        return {
          width: box.width,
          height: box.height,
          offsetX: icon.x + icon.width / 2 - (box.x + box.width / 2),
          offsetY: icon.y + icon.height / 2 - (box.y + box.height / 2)
        };
      });

      expect(bounds.width).toBeGreaterThanOrEqual(28);
      expect(bounds.width).toBe(bounds.height);
      expect(Math.abs(bounds.offsetX)).toBeLessThan(1);
      expect(Math.abs(bounds.offsetY)).toBeLessThan(1);
    }
  }
});

test('profile runs and training logs use the same controls and row dimensions', async ({
  page,
  isMobile
}) => {
  await page.setViewportSize({ width: isMobile ? 390 : 1440, height: 900 });
  await mockOwnerProfile(page, []);
  const run = {
    run_id: 'sample',
    card_id: 100102,
    scenario_id: 5,
    status: 'completed',
    region: 'global',
    run_mode: 'manual',
    completed_at: '2026-12-07T12:00:00Z',
    has_turn_log: true,
    turn_count: 72,
    rank_score: 18700,
    final_stats: [1200, 900, 1100, 500, 840],
    deck: [30028, 30010, 30034, 30011, 30031, 30001]
  };
  const levels = run.deck.map((support_card_id, i) => ({
    support_card_id,
    limit_break_count: i % 5
  }));
  const owned = { ...run, summary_metrics: { deck_limit_breaks: levels } };
  const shared = { ...run, reference: run.run_id, name: 'Sora', deck: levels };

  await page.route(companion + 'runs/' + accountId + '*', (route) =>
    route.fulfill({ json: [owned] })
  );
  await page.route(companion + 'training-logs*', (route) => route.fulfill({ json: [shared] }));

  async function measure(path: string) {
    await page.goto(path);
    const list = page.locator('.run-list');
    const row = list.locator('.results .line:not(.header)').first();
    await expect(row.locator('.support .art')).toHaveCount(6);
    await expect(row.locator('time:visible')).toContainText('7 Dec 2026');
    await expect(row.getByRole('img', { name: 'Limit break 4 of 4' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    const filter = list.locator('.history-controls .select-control').first();
    const controlHeight = await filter.evaluate((button) => button.getBoundingClientRect().height);
    const layout = await row.evaluate((line) => {
      const row = line.getBoundingClientRect();
      const columns = Array.from(
        line.querySelectorAll(
          '.identity .art, .course, .stats, .support .art, .lb-diamonds, .actions'
        ),
        (element) => {
          const box = element.getBoundingClientRect();
          return [box.x, Math.round(box.y - row.y), box.width, box.height];
        }
      );

      return { x: row.x, width: row.width, height: row.height, columns };
    });

    return { controlHeight, layout };
  }

  const profileLayout = await measure(trainer + '/runs');
  const logLayout = await measure('/training');

  expect(logLayout).toEqual(profileLayout);
});

test('only runs explicitly missing a turn log are muted and still open their summary', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  const run = {
    card_id: 101101,
    scenario_id: 5,
    run_mode: 'manual',
    status: 'completed',
    turn_count: 72
  };
  const rows = [
    { ...run, run_id: 'full', has_turn_log: true },
    { ...run, run_id: 'summary', has_turn_log: false },
    { ...run, run_id: 'unknown' }
  ];
  await page.route(companion + 'runs/' + accountId + '*', (route) => route.fulfill({ json: rows }));

  await page.goto(trainer + '/runs');
  const results = page.locator('.results .line:not(.header)');
  const summary = results.nth(1);
  await expect(results.first().locator('.trainee')).toHaveCSS('font-style', 'normal');
  await expect(results.last().locator('.trainee')).toHaveCSS('font-style', 'normal');
  await expect(summary.locator('.trainee')).toHaveCSS('font-style', 'italic');
  const logo = summary.locator('.course img');
  await expect(logo).toHaveCSS('filter', 'grayscale(1)');
  const logoDestination = await logo.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    const target = document.elementFromPoint(x + width / 2, y + height / 2);
    return target?.closest('a')?.getAttribute('href');
  });
  expect(logoDestination).toBe(trainer + '/run/summary');
  await expect(summary.locator('.trainee')).toHaveAttribute('title', /No turn log recorded/);
  await expect(summary.getByRole('link', { name: /Open run for/ })).toHaveAttribute(
    'href',
    trainer + '/run/summary'
  );
  await expect(summary.getByRole('button', { name: /Compare/ })).toBeEnabled();
});

test('run order changes locally and unfinished careers do not earn log scores', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  const base = {
    card_id: 101101,
    scenario_id: 5,
    run_mode: 'manual',
    status: 'completed',
    turn_count: 70
  };
  const rows = [
    { ...base, run_id: 'started', status: 'in_progress' },
    { ...base, run_id: 'stopped', status: 'abandoned', rank_score: 13000 },
    { ...base, run_id: 'rating', rank_score: 21300, final_stats: [500, 600, 700, 400, 300] },
    { ...base, run_id: 'stats', rank_score: 20000, final_stats: [500, 600, 700, 400, 1200] },
    {
      ...base,
      run_id: 'skills',
      rank_score: 19500,
      summary_metrics: { final_skill_ids: [200012, 200132, 200362, 200352] }
    }
  ];
  let requests = 0;
  await page.route(companion + 'runs/' + accountId + '*', (route) => {
    requests++;
    return route.fulfill({ json: rows });
  });

  await page.goto(trainer + '/runs');
  const reports = page.getByRole('link', { name: /^Open run for / });
  await expect(reports).toHaveCount(5);
  await expect(page.getByText('Abandoned', { exact: true })).toBeVisible();
  await expect(page.getByText('In progress', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Log score for / })).toHaveCount(3);

  const sort = page.getByRole('combobox', { name: 'Sort runs on this page' });
  for (const [label, run] of [
    ['Rating', 'rating'],
    ['Total stats', 'stats'],
    ['Effective SP', 'skills'],
    ['Newest', 'started']
  ] as const) {
    await sort.click();
    await page.getByRole('option', { name: new RegExp('^' + label) }).click();
    await expect(reports.first()).toHaveAttribute('href', trainer + '/run/' + run);
  }

  await sort.click();
  await page.getByRole('option', { name: 'Rating', exact: true }).click();
  await expect(sort).toContainText('Rating ↓');
  await sort.click();
  await page.getByRole('option', { name: /^Rating ↓/ }).click();
  await expect(sort).toContainText('Rating ↑');
  await expect(reports.first()).toHaveAttribute('href', trainer + '/run/stopped');
  await expect(reports.last()).toHaveAttribute('href', trainer + '/run/started');
  expect(requests).toBe(1);
});

test('run headers sort locally in both directions with missing values last', async ({
  page,
  isMobile
}) => {
  test.skip(isMobile, 'Column headers are visible on desktop.');
  await mockOwnerProfile(page, []);
  await page.setViewportSize({ width: 1390, height: 900 });
  const base = { card_id: 101101, scenario_id: 5, run_mode: 'manual', status: 'completed' };
  const rows = [
    { ...base, run_id: 'missing' },
    { ...base, run_id: 'first', rank_score: 14000, final_stats: [900, 600, 700, 400, 300] },
    { ...base, run_id: 'fast', rank_score: 16000, final_stats: [1200, 600, 700, 400, 300] },
    { ...base, run_id: 'best', rank_score: 18000, final_stats: [700, 600, 700, 400, 300] }
  ];
  let requests = 0;
  await page.route(companion + 'runs/' + accountId + '*', (route) => {
    requests++;
    return route.fulfill({ json: rows });
  });

  await page.goto(trainer + '/runs');
  const reports = page.getByRole('link', { name: /^Open run for / });
  await expect(reports).toHaveCount(rows.length);

  for (const [column, first] of [
    ['Rating', 'best'],
    ['Rating', 'first'],
    ['Speed', 'fast'],
    ['Speed', 'best']
  ] as const) {
    await page.getByRole('button', { name: 'Sort by ' + column }).click();
    await expect(reports.first()).toHaveAttribute('href', trainer + '/run/' + first);
    await expect(reports.last()).toHaveAttribute('href', trainer + '/run/missing');
  }
  expect(requests).toBe(1);
});

test('compare keeps run A across pages and links directly to the chosen pair', async ({ page }) => {
  await mockOwnerProfile(page, []);
  const rows = Array.from({ length: 26 }, (_, index) => ({
    run_id: 'sample-' + index,
    card_id: index ? 100101 : 101101,
    scenario_id: 5,
    run_mode: 'manual',
    status: 'completed',
    rank_score: 10000 + index,
    turn_count: 72
  }));
  await page.route(companion + 'runs/' + accountId + '*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    return route.fulfill({ json: rows.slice(Number(params.get('offset'))) });
  });

  await page.goto(trainer + '/runs');
  await page.getByRole('button', { name: 'Compare Grass Wonder' }).click();
  const first = 'mine.' + accountId + '.sample-0';
  await expect(page.getByRole('link', { name: 'Browse logs' })).toHaveAttribute(
    'href',
    '/training?a=' + first
  );
  await expect(
    page.getByRole('link', { name: /Use as B to compare Grass Wonder with / })
  ).toHaveCount(24);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  const second = page.getByRole('link', {
    name: 'Use as B to compare Grass Wonder with Special Week'
  });
  await expect(second).toHaveCount(1);
  await expect(second).toHaveAttribute(
    'href',
    '/training?a=' + first + '&b=mine.' + accountId + '.sample-25'
  );
  await expect(page.getByRole('link', { name: 'Open run for Special Week' })).toHaveAttribute(
    'href',
    trainer + '/run/sample-25'
  );
  await page.getByRole('button', { name: 'Cancel comparison' }).click();
  await expect(page.getByRole('button', { name: 'Compare Special Week' })).toBeVisible();
});

test('run filters query the synced history and defer rolling luck until requested', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await page.setViewportSize({ width: 320, height: 800 });
  let luckRequests = 0;
  const totals = {
    scenario_id: 5,
    run_mode: 'independent',
    run_count: 28,
    avg_rank_score: 18523,
    best_rank_score: 21712,
    total_sparks_3star: 24,
    last_run_at: '2026-03-05'
  };
  await page.route(companion + 'analytics/' + accountId, (r) =>
    r.fulfill({ json: { manual: [], independent: [totals] } })
  );
  await page.route(companion + 'luck/**', (r) => {
    luckRequests++;
    return r.fulfill({ json: { personal: [], community: [] } });
  });
  const row = {
    run_id: 'demo',
    card_id: 101101,
    scenario_id: 5,
    run_mode: 'manual',
    status: 'completed',
    turn_count: 72,
    rank_score: 21712
  };
  await page.route(companion + 'runs/' + accountId + '*', (r) => {
    const params = new URL(r.request().url()).searchParams;
    return r.fulfill({ json: params.get('status') === 'abandoned' ? [] : [row] });
  });

  await page.goto(trainer + '/runs');
  await expect(page.getByRole('link', { name: /^Open run for / })).toBeVisible();
  await page.getByRole('combobox', { name: 'Run status' }).click();
  await page.getByRole('option', { name: 'Abandoned' }).click();
  await expect(page.getByText('No matching runs')).toBeVisible();
  await page.getByRole('button', { name: 'Runs by scenario' }).click();
  const scenarios = page.getByRole('region', { name: 'Training by scenario scroll area' });
  await expect(scenarios).toContainText('Independent');
  expect(await scenarios.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('button', { name: 'Clear run filters' }).click();
  await expect(page.getByRole('link', { name: /^Open run for / })).toBeVisible();
  const filtered = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return (
      url.pathname.endsWith('/runs/' + accountId) &&
      url.searchParams.get('scenario_id') === '5' &&
      url.searchParams.get('run_mode') === 'independent' &&
      !url.searchParams.has('status')
    );
  });
  await scenarios.getByRole('button', { name: /Show Independent runs/ }).click();
  await filtered;
  await expect(scenarios).toBeHidden();
  expect(luckRequests).toBe(0);
  await page.getByRole('link', { name: 'Rolling luck', exact: true }).click();
  await expect.poll(() => luckRequests).toBe(1);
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
    ['loh', page.getByText('24,500 pts', { exact: true }).first()],
    ['events', page.getByText('Training Challenge #5', { exact: true }).first()],
    ['runs', page.getByRole('link', { name: 'Open run for Grass Wonder' })],
    ['replays', page.getByText('Room Match #22', { exact: true }).first()]
  ] as const) {
    await page.goto(trainer + '/' + path);
    await expect(content).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    const categories = page.getByRole('navigation', { name: 'Record categories' });
    await expect.poll(() => categories.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    if (path === 'loh') {
      const results = page.getByRole('region', { name: 'Runner results scroll area' });
      expect(await results.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
  }
});
