import { expect, test } from './fixtures/test';
import { accountId, mockRecordsAccess, mockOwnerProfile } from './fixtures/api';

const trainer = '/profile/' + accountId;
const api = '**/api/v4/companion/';
const run = {
  account_id: accountId,
  run_id: 'demo',
  run_mode: 'manual',
  status: 'completed',
  card_id: 101101,
  scenario_id: 2,
  turn_count: 72,
  has_turn_log: true,
  visibility: 'private',
  share_scope: 'summary_only',
  share_id: null,
  redact_trainer: true,
  region: 'global',
  rank_score: 15460,
  final_stats: { speed: 1200, stamina: 780, power: 1130, guts: 600, wit: 1002 },
  deck: [],
  parents: [],
  sparks: { blue_stars: 3, blue_stat: 'Speed' },
  summary_metrics: { fans: 212345, races_run: 12 },
  turn_log: {
    turns: Array.from({ length: 72 }, (_, idx) => ({
      turn: idx + 1,
      stats: [15, 7, 10, 6, 9].map((v) => v * idx + 90),
      energy: 45 + (idx % 4) * 10,
      skill_points: 10 * idx,
      chosen_facility: idx % 5
    }))
  }
};
const sample = {
  mode: 'manual',
  region: 'global',
  metric: 'blue',
  group_id: 2,
  hits: 3,
  attempts: 10,
  trainers: 1
};

test.beforeEach(async ({ page }) => {
  await mockRecordsAccess(page);
});

test('a trainer can compare award progress and missing titles against the synced population', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await page.route(api + 'achievements/*', (route) =>
    route.fulfill({ json: [{ kind: 'title', item_id: 100102 }] })
  );
  await page.route(api + 'population*', (route) =>
    route.fulfill({ json: { trainers: 1000, owners: { 100102: 850, 100101: 950 } } })
  );
  await page.goto(trainer + '/titles');
  const trusted = page.getByRole('button', { name: 'Details for Trusted Trainer' });
  await expect(trusted).toBeVisible();
  await expect(trusted.getByRole('img', { name: 'Trusted Trainer' })).toBeVisible();
  await expect(page.getByText('85%', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: /Missing/ }).click();
  await expect(trusted).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Details for Rookie Trainer' })).toBeVisible();
  await expect(page.getByText('95%', { exact: true })).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '1');
});

test('runs open as a full page, retain the turn in the link and return to history', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await page.setViewportSize({ width: 320, height: 820 });
  await page.route(api + 'luck/**', (route) =>
    route.fulfill({
      json: {
        personal: [sample],
        community: [{ ...sample, trainers: 80, hits: 10, attempts: 100 }]
      }
    })
  );
  await page.route(api + 'analytics/*', (route) =>
    route.fulfill({ json: { manual: [], independent: [] } })
  );
  await page.route(api + 'runs/**', (route) => route.fulfill({ json: [run] }));
  await page.route(api + 'shares/runs/demo*', (route) =>
    route.fulfill({ json: { ...run, share_id: 'demo', is_owner: true } })
  );
  await page.goto(trainer + '/runs');
  await expect(page.getByRole('link', { name: /^Open run for / })).toBeVisible();
  await page.getByRole('button', { name: 'Compare Grass Wonder' }).click();
  await expect(page.locator('.compare-bar .art--square img')).toHaveAttribute(
    'src',
    /\/umas\/101101\/icon\.webp$/
  );
  await expect(page.getByRole('link', { name: 'Browse logs', exact: true })).toHaveAttribute(
    'href',
    '/training?a=mine.' + accountId + '.demo'
  );
  await page.getByRole('link', { name: 'Rolling luck', exact: true }).click();
  await expect(page.getByText('2 above')).toBeVisible();
  await page.getByRole('link', { name: 'Runs', exact: true }).click();
  await page.getByRole('link', { name: /^Open run for / }).click();
  await page.getByRole('radio', { name: 'Grid', exact: true }).click();
  await expect(page.locator('.turn-cell')).toHaveCount(72);
  await page.locator('.turn-cell').nth(14).click();
  await expect(page).toHaveURL(/\/run\/demo#t=15$/);
  await expect(page.locator('.turn-inspector-head')).toBeInViewport();
  await page.reload();
  await expect(page.locator('.turn-graph .decision')).toContainText('T15 /');
  await expect(page.locator('.turn-inspector-head')).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('button', { name: 'Turn log', exact: false }).first().click();
  await expect(page.locator('.audit-table-scroll tbody tr')).toHaveCount(72);
  await page.getByRole('link', { name: 'Training runs', exact: true }).click();
  await expect(page.getByRole('link', { name: /^Open run for / })).toBeVisible();
});

test('a private run never requests data for an unverified visitor', async ({ page }) => {
  let requests = 0;
  await page.route(api + 'runs/**', (r) => {
    requests++;
    return r.fulfill({ json: run });
  });
  await page.goto(trainer + '/run/demo');
  await expect(page.getByText('Private training run', { exact: true })).toBeVisible();
  expect(requests).toBe(0);
});

test('event results keep the date and recorded zeroes on a phone', async ({ page }) => {
  await mockOwnerProfile(page, []);
  await page.route(api + 'events/' + accountId, (route) =>
    route.fulfill({
      json: [
        {
          event_id: 450,
          event_type: 'training_challenge',
          score: 420046,
          rank: 7,
          win_count: 2,
          clear_count: 0,
          updated_at: '2026-10-05T12:00:00Z'
        },
        { event_id: 451, event_type: 'story_event', score: 0, updated_at: '2026-10-04T12:00:00Z' }
      ]
    })
  );
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto(trainer + '/events');

  const events = page.getByRole('table', { name: 'Event results' });
  await expect(events).toContainText('Training Challenge');
  await expect(events).toContainText('0 clears');
  await expect(events).toContainText('5 Oct 2026');
  expect(await events.evaluate((table) => table.getBoundingClientRect().right)).toBeLessThanOrEqual(
    320
  );

  await page.getByRole('searchbox', { name: 'Search results' }).fill('451');
  await expect(events).toContainText('0 pts');
  await expect(events).not.toContainText('Training Challenge');
});

test('review an opponent win without losing the meeting record', async ({ page }) => {
  await mockOwnerProfile(page, []);
  const races = [1, 2].map((rank) => ({
    race_num: rank,
    round_no: 1,
    runners: [
      { card_id: 101101, team_id: 1, is_self: true, rank },
      { card_id: 100101, team_id: 2, rank: 3 - rank }
    ]
  }));
  await page.route(api + 'cm/' + accountId, (route) =>
    route.fulfill({
      json: [
        { cm_id: 1, round_no: 1, wins: 2, losses: 2, league: 'graded', team_json: { races } },
        { cm_id: 2, round_no: 1, wins: 3, losses: 2, league: 'graded' }
      ]
    })
  );
  await page.route(api + 'cm/' + accountId + '/chara-stats', (route) =>
    route.fulfill({ json: [] })
  );

  await page.goto(trainer + '/cm');
  const results = page.getByRole('region', { name: 'Competition history' });
  await expect(results.getByRole('group', { name: 'Team totals' })).toContainText('55.6%');
  await results.getByRole('button', { name: /Open Taurus Cup/ }).click();
  await expect(results.getByRole('heading', { name: 'Round 1 / Race 1' })).toBeVisible();

  await expect(results).toContainText('2 of 4 races recorded / 1 loss');
  await results.getByRole('button', { name: 'Opponent results' }).click();
  await results.getByRole('button', { name: /win \/ Round 1 \/ Race 2/ }).click();

  await expect(results.getByRole('heading', { name: 'Round 1 / Race 2' })).toBeFocused();
  const winningTeam = results
    .getByRole('region', { name: 'Race results' })
    .getByRole('group', { name: 'Team 2', exact: true });
  await expect(winningTeam.getByText('Winner', { exact: true })).toBeVisible();
  await expect(winningTeam).toContainText(/#1\s*Special Week/);
  await expect(results).toContainText('50% WR');
  await expect(results.getByRole('button', { name: 'Opponent results' })).toHaveAttribute(
    'aria-expanded',
    'false'
  );
});

test('ranking links respect anonymous entries and shared summaries cannot show turn data', async ({
  page
}) => {
  const entry = {
    position: 1,
    total: 2,
    score: 15460,
    account_id: accountId,
    name: 'Sora',
    card_id: 101101,
    scenario_id: 2,
    share_id: 'shared',
    full_log: false
  };
  await page.route(api + 'rankings*', (route) =>
    route.fulfill({
      json: [entry, { ...entry, position: 2, name: 'Hidden name', account_id: null }]
    })
  );
  await page.route(api + 'shares/runs/shared*', (route) =>
    route.fulfill({
      json: {
        ...run,
        visibility: 'public',
        share_id: 'shared',
        share_scope: 'summary_only',
        redact_trainer: true
      }
    })
  );
  await page.goto('/rankings/runs');
  const matchingRuns = page.getByRole('link', { name: /^Analytics for / }).first();
  await expect(matchingRuns).toHaveAttribute(
    'href',
    '/training?view=statistics&mode=manual&card=101101&scenario=2&region=global&rating=15460'
  );
  await expect(page.getByText(/\bAnonymous$/)).toBeVisible();
  await expect(page.getByText('Hidden name')).toHaveCount(0);
  const links = page.getByRole('link', { name: 'Summary', exact: true });
  await expect(links).toHaveCount(1);
  await links.click();
  await expect(page.getByText('The trainer shared the summary only.')).toBeVisible();
  await expect(page.locator('.turn-cell')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Share .*run/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Visibility for .*run/i })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'More runs' })).toHaveCount(0);
});

test('pull luck is computed across all pages and filtered by selected banner', async ({ page }) => {
  await mockOwnerProfile(page, []);
  const pull = { ...sample, mode: '', region: '', metric: 'support', group_id: 97 };
  await page.route(api + 'luck/**', (r) =>
    r.fulfill({
      json: {
        personal: [pull, { ...pull, group_id: 98 }],
        community: [{ ...pull, trainers: 10, attempts: 100, hits: 10 }]
      }
    })
  );
  await page.route(api + 'gacha/**', (r) =>
    r.fulfill({ json: { summary: { total_pulls: 20 }, pulls: [] } })
  );
  await page.goto(trainer + '/scouts');
  await expect(page.getByText('6 of 20 pulls')).toBeVisible();
  const comparison = page.getByRole('region', { name: 'Pull luck' });
  await expect(comparison.getByText('2 above expected')).toBeVisible();
  await comparison.getByRole('button', { name: 'How SSR rate is calculated', exact: true }).click();
  await expect(comparison.getByText('3 / 1.0 observed / expected')).toBeVisible();
  await expect(comparison.getByText('10 matched pulls of 20')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('combobox', { name: 'Pull banner' }).click();
  await page.getByRole('option', { name: /Banner #98/ }).click();
  await expect(page.getByText('3 of 10 pulls')).toBeVisible();
  await expect(page.getByText('Waiting for 10 trainers in a matching group')).toBeVisible();
});

test('switching award rankings updates scores and links to the selected record', async ({
  page
}) => {
  const trainerRecord = {
    position: 1,
    total: 1,
    account_id: accountId,
    name: 'Sora',
    titles: 10,
    trophies: 12
  };
  await page.route(api + 'rankings*', (route) => {
    const board = new URL(route.request().url()).searchParams.get('board');
    const score = board === 'titles' ? 10 : 22;
    return route.fulfill({ json: [{ ...trainerRecord, score }] });
  });

  await page.goto('/rankings/achievements');
  const trainerLink = page.getByRole('link', { name: 'Sora', exact: true });
  await expect(trainerLink).toHaveAttribute('href', trainer + '/achievements');
  await expect(page.getByRole('cell', { name: '22', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '10 titles / Sora', exact: true })).toHaveAttribute(
    'href',
    trainer + '/titles'
  );
  await expect(page.getByRole('link', { name: '12 trophies / Sora', exact: true })).toHaveAttribute(
    'href',
    trainer + '/achievements'
  );

  const titlesRequest = page.waitForRequest(
    (request) => new URL(request.url()).searchParams.get('board') === 'titles'
  );
  await page.locator('.ranking-nav').getByRole('link', { name: 'Titles', exact: true }).click();
  await titlesRequest;
  await expect(trainerLink).toHaveAttribute('href', trainer + '/titles');
  await expect(page.getByRole('cell', { name: '10', exact: true })).toHaveClass(/primary/);
});

test('share a run summary from Profile Runs, copy its unlisted link and retry a failed change', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value: string) => sessionStorage.setItem('copied', value)
      }
    });
  });
  const updates: unknown[] = [];
  const rows = [run, { ...run, run_id: 'other', run_mode: 'independent', has_turn_log: false }];
  await page.route(api + 'runs/' + accountId + '?*', (route) => route.fulfill({ json: rows }));
  await page.route(api + 'runs/' + accountId + '/demo/share', (route) => {
    const body = route.request().postDataJSON();
    updates.push(body);
    if (updates.length === 2) return route.fulfill({ status: 409, json: {} });

    return route.fulfill({ json: { run_id: 'demo', ...body, share_id: 'demo' } });
  });

  await page.goto(trainer + '/runs');
  const share = page.getByRole('button', { name: /^Share .*run/i });
  const visibility = page.getByRole('button', { name: /^Visibility for .*run, Unlisted$/i });
  const dialog = page.getByRole('dialog');
  const trainerOption = dialog.getByRole('checkbox', { name: /Show trainer profile/ });
  const historyOption = dialog.getByRole('checkbox', { name: /Include full turn history/ });
  await expect(share).toHaveCount(2);
  await page
    .locator('.line:not(.summary-only)')
    .getByRole('button', { name: /^Share .*run/i })
    .click();
  await expect(dialog).toHaveAccessibleName(/^Share .*run/i);
  await expect(trainerOption).not.toBeChecked();
  await expect(historyOption).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Save and copy link' }).click();

  const url = new URL('/run/demo', page.url()).href;
  const clipboard = () => page.evaluate(() => sessionStorage.getItem('copied'));
  await expect.poll(clipboard).toBe(url);
  await expect(visibility).toBeVisible();
  await expect(share).toHaveCount(1);
  await share.click();
  await expect(dialog).toBeVisible();
  await expect(historyOption).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();

  await visibility.click();
  await page.getByRole('menuitem', { name: 'Sharing options' }).click();
  await trainerOption.check();
  const save = dialog.getByRole('button', { name: 'Save changes' });
  await save.click();
  await expect(dialog.getByText(/Could not save sharing settings/)).toBeVisible();
  await expect(trainerOption).toBeChecked();
  await save.click();
  await expect(dialog).toHaveCount(0);

  await page.evaluate(() => sessionStorage.removeItem('copied'));
  await page.getByRole('button', { name: /^Copy link for .*run/i }).click();
  await expect.poll(clipboard).toBe(url);
  expect(updates).toEqual([
    { visibility: 'unlisted', share_scope: 'summary_only', redact_trainer: true },
    { visibility: 'unlisted', share_scope: 'summary_only', redact_trainer: false },
    { visibility: 'unlisted', share_scope: 'summary_only', redact_trainer: false }
  ]);
});

test('the homepage opens achievement rankings with links to trainer profiles', async ({ page }) => {
  const entry = {
    position: 1,
    total: 1,
    score: 15460,
    account_id: accountId,
    name: 'Sora',
    card_id: 101101,
    scenario_id: 2,
    titles: 2,
    trophies: 3
  };
  await page.route(api + 'rankings*', (route) => route.fulfill({ json: [entry] }));
  await page.route('**/api/v4/rankings/**', (route) => route.fulfill({ json: [] }));
  await page.goto('/');
  await page.locator('.home a[href="/rankings/achievements"]').first().click();
  const tabs = page.locator('.ranking-nav');
  await expect(tabs.getByRole('link', { name: 'Run rankings' })).toHaveCount(0);
  await expect(tabs.getByRole('link', { name: 'Completionists' })).toBeVisible();
  const board = page.getByRole('table', { name: 'Achievement rankings' });
  await expect(board).toBeVisible();
  await expect(board.getByRole('link', { name: '2 titles / Sora' })).toHaveAttribute(
    'href',
    trainer + '/titles'
  );
  await expect(board.getByRole('link', { name: '3 trophies / Sora' })).toHaveAttribute(
    'href',
    trainer + '/achievements'
  );
  await board.getByRole('link', { name: 'Sora', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(trainer + '/achievements$'));
});
