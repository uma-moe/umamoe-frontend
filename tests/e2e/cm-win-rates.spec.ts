import { captureFile } from './fixtures/race-capture';
import { expect, test, type Page } from './fixtures/test';
import { accountId, mockOwnerProfile, profile } from './fixtures/api';

const cm = '**/api/v4/companion/cm/' + accountId;
const report = '/profile/' + accountId + '/cm?event=1';
const first = { cm_id: 1, round_no: 1, race_num: 1, runs: 1000, team_wins: 200, won: true };

test('matched races set the denominator and runner history follows the selected cup', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await page.route(cm, (route) =>
    route.fulfill({
      json: [
        { cm_id: 1, round_no: 1, wins: 3, losses: 1 },
        { cm_id: 2, round_no: 1, wins: 1, losses: 0 }
      ]
    })
  );
  const runner = { trained_chara_id: 8, card_id: 101101 };
  await page.route(cm + '/chara-stats', (route) =>
    route.fulfill({
      json: [
        { ...runner, cm_id: 1, win_count: 2, race_count: 4, history_json: [1, 3, 1, 7] },
        { ...runner, cm_id: 2, win_count: 1, race_count: 1, history_json: [1] }
      ]
    })
  );
  await page.route(cm + '/win-rates', (route) =>
    route.fulfill({
      json: [
        first,
        { ...first, race_num: 3, won: false, team_wins: 900 },
        { ...first, cm_id: 2, team_wins: 400 }
      ]
    })
  );

  await page.goto(report);
  const comparison = page.getByRole('region', { name: 'Matched races' });
  await expect(comparison).toContainText('1 of 2 won');
  await expect(comparison).toContainText('55%');
  await expect(comparison).toContainText('-5.0 pp');
  await expect(page.getByText('2 of 4 matched')).toBeVisible();

  const aggregate = page.getByRole('button', { name: 'Aggregated WR', exact: true });
  await aggregate.click();
  const totals = page.getByRole('region', { name: 'Win rate comparison' });
  await expect(page.getByRole('button', { name: 'Expand', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Collapse', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true'
  );
  await expect(totals).toContainText('2 of 4 with simulations');
  await expect(totals).toContainText('55%');
  await page.keyboard.press('Escape');
  await expect(aggregate).toBeFocused();

  const table = page.getByRole('table', { name: 'Runner results' });
  await expect(table.locator('td[data-label="Avg. finish"]')).toHaveText('3.0');
  const details = table.getByRole('button', { name: 'Details for Grass Wonder' });
  await expect(details).toBeVisible();
  await details.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Grass Wonder' });
  await expect(dialog).toContainText('Taurus Cup');
  await expect(dialog).toContainText('4 recorded');
  await expect(dialog).toContainText(/Avg\. finish\s*3\.0/);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(details).toBeFocused();

  await page.getByRole('button', { name: /Race 1 .* Win .*20% calculated WR/ }).click();
  await expect(page.getByText('200 / 1,000 simulated wins')).toBeVisible();
  await page.getByRole('radio', { name: 'Runners', exact: true }).click();
  await expect(page.getByText('2 / 4 wins', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Open Gemini Cup/ }).click();
  await expect(page.getByText('1 / 1 wins', { exact: true })).toBeVisible();
  await expect(page.locator('.ranks b')).toHaveCount(1);
  await page.getByRole('button', { name: 'Details for Grass Wonder' }).click();
  await expect(dialog).toContainText('Gemini Cup');
  await expect(dialog).toContainText('1 recorded');
  await page.keyboard.press('Escape');

  await page.getByRole('radio', { name: 'Overview', exact: true }).click();
  await expect(comparison).toContainText('+60.0 pp');
  await expect(comparison).not.toContainText('55%');
});

test('a rotating CM roster sorts every runner and expands beyond three visible rows', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  const cards = [101101, 100101, 100201, 100301, 100401, 101101];
  const roster = cards.map((card_id, index) => ({
    cm_id: 1,
    trained_chara_id: 100 + index,
    card_id,
    race_count: index === 5 ? 13 : 10,
    win_count: 5 - index
  }));
  await page.route(cm, (route) =>
    route.fulfill({ json: [{ cm_id: 1, round_no: 1, wins: 15, losses: 6 }] })
  );
  await page.route(cm + '/chara-stats', (route) => route.fulfill({ json: roster }));
  await page.route(cm + '/win-rates', (route) => route.fulfill({ json: [first] }));
  await page.goto(report);
  const runners = page.getByRole('table', { name: 'Runner results' });
  const expand = page.getByRole('button', { name: 'Show all 6 runners' });
  const positions = runners.locator('tbody tr[data-virtual-index]');
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expect(positions.first()).toContainText('#100');
  const comparisonHeading = page.getByRole('heading', { name: 'Win rate comparison' });
  const trainerHeading = page.getByRole('heading', { name: 'Your performance' });
  const top = await comparisonHeading.evaluate((node) => node.getBoundingClientRect().top);
  const performanceTop = await trainerHeading.evaluate((node) => node.getBoundingClientRect().top);
  expect(top).toBeLessThan(performanceTop);

  await runners.getByRole('columnheader', { name: 'Starts' }).getByRole('button').click();
  await expect(positions.first()).toContainText('#105');
  await expand.click();

  await expect(positions).toHaveCount(6);
  await expect(positions.last()).toBeVisible();
  await page.getByRole('button', { name: 'Collapse runner list' }).click();
  await expect(positions.first()).toContainText('#105');
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
});

test('owner matches a stored recording with only race keys and opens analysis on demand', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await page.route(cm, (route) =>
    route.fulfill({ json: [{ cm_id: 1, round_no: 1, wins: 1, losses: 0 }] })
  );
  await page.route(cm + '/chara-stats', (route) => route.fulfill({ json: [] }));
  await page.route(cm + '/win-rates', (route) => route.fulfill({ json: [] }));
  const replay_id = 'meeting-recording';
  const replays = '**/api/v4/companion/replays/' + accountId;
  await page.route(replays + '?*', (route) =>
    route.fulfill({
      json: [
        {
          account_id: accountId,
          replay_id,
          cm_id: 1,
          race_kind: 'cm',
          summary: { round_no: 1, race_num: 1 },
          recorded_at: '2026-10-12T08:30:00Z'
        }
      ]
    })
  );
  const links: unknown[] = [];
  let reads = 0;
  await page.route(replays + '/' + replay_id + '?include_payload=true', (route) => {
    reads++;
    return route.fulfill({ status: 404, json: {} });
  });
  await page.route(cm + '/win-rates/replays/' + replay_id, (route) => {
    links.push(route.request().postDataJSON());
    return route.fulfill({ json: { ...first, replay_id } });
  });

  await page.goto(report);
  await page.getByRole('button', { name: 'Match replays' }).click();
  const dialog = page.getByRole('dialog', { name: /Match replays/ });
  await dialog.getByRole('button', { name: 'Calculate WR' }).click();
  await expect(dialog).toContainText('added to the report');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Matched races' })).toContainText('+80.0 pp');
  expect(links).toEqual([{ cm_id: 1, round_no: 1, race_num: 1 }]);
  expect(reads).toBe(0);
  await page.getByRole('button', { name: 'Multi Race Analysis' }).click();
  await expect.poll(() => reads).toBe(1);
});

function raceLineup(won: boolean) {
  return [101101, 100101, 100201, 106701, 100301, 100601, 100501, 100701, 100801].map(
    (card_id, index) => ({
      card_id,
      team_id: Math.floor(index / 3) + 1,
      is_self: index < 3,
      rank: won ? index + 1 : ((index + 6) % 9) + 1,
      frame_order: index + 1,
      running_style: (index % 4) + 1
    })
  );
}

async function cupWithReplay(page: Page) {
  await mockOwnerProfile(page, []);
  await page.route(cm, (route) =>
    route.fulfill({
      json: [
        { cm_id: 1, round_no: 1, wins: 1, losses: 0 },
        { cm_id: 1, round_no: 2, wins: 0, losses: 2 }
      ]
    })
  );
  await page.route(cm + '/chara-stats', (route) => route.fulfill({ json: [] }));

  const runners = raceLineup(false);
  const loss = { ...first, round_no: 2, won: false, team_wins: 875, runners };
  await page.route(cm + '/win-rates', (route) =>
    route.fulfill({
      json: [
        {
          ...first,
          runners: raceLineup(true),
          replay_available: true
        },
        { ...loss, replay_available: true },
        { ...loss, race_num: 2, replay_available: false }
      ]
    })
  );

  const requests: string[] = [];
  const data: unknown = JSON.parse(captureFile('fixture.json').buffer.toString());
  if (
    !data ||
    typeof data !== 'object' ||
    !('race_horse_data_array' in data) ||
    !('race_scenario' in data)
  )
    throw new Error('Invalid test recording');
  const seed = 0;
  await page.route(cm + '/win-rates/**/replay', (route) => {
    requests.push(new URL(route.request().url()).pathname);
    return route.fulfill({
      json: {
        courseId: 10606,
        capture: {
          course_id: 10606,
          random_seed: seed,
          race_horse_data_array: data.race_horse_data_array
        },
        resimulation: {
          seed,
          engineBuild: 'fixture',
          replay: {
            data: data.race_scenario,
            encoding: 'base64',
            compression: 'gzip',
            format: 'uma-race-binary'
          },
          annotations: { schemaVersion: 7, flags: {}, horses: [{ horseIndex: 0, spans: [] }] }
        }
      }
    });
  });
  await page.goto(report);
  return requests;
}

test('race odds show all teams and keep the selected race in sync with race history', async ({
  page
}) => {
  const requests = await cupWithReplay(page);
  const comparison = page.getByRole('region', { name: 'Win rate comparison' });
  const results = page.getByRole('region', { name: 'Race results' });
  const teams = results.locator('.positions');
  const trainer = teams.getByRole('group', { name: 'You' });

  await expect(page.getByRole('group', { name: 'You' })).toHaveCount(1);

  await expect(results.getByRole('heading', { name: 'Round 2 / Race 1' })).toBeVisible();
  await expect(trainer).toContainText(/#7\s*Grass Wonder/);
  await expect(trainer.getByTitle('Front Runner')).toBeVisible();
  await expect(teams.locator('.average strong')).toHaveText(['8.0', '2.0', '5.0']);

  await comparison.getByRole('button', { name: /Round 1 \/ Race 1 \/ Win/ }).click();
  await expect(teams.getByRole('group')).toHaveCount(3);
  await expect(trainer).toContainText(/#1\s*Grass Wonder/);
  await expect(teams.locator('.average strong')).toHaveText(['2.0', '5.0', '8.0']);
  await expect(trainer.getByText('Winner', { exact: true })).toBeVisible();
  await expect(results.getByRole('heading', { name: 'Round 1 / Race 1' })).toBeVisible();

  await comparison.getByRole('button', { name: /Round 2 \/ Race 1 \/ Loss/ }).click();
  await expect(trainer).toContainText(/#7\s*Grass Wonder/);
  await expect(teams.getByRole('group', { name: 'Team 2' })).toContainText('#1');
  await expect(teams.getByRole('group', { name: 'Team 3' })).toContainText('#4');
  await expect(results.getByRole('heading', { name: 'Round 2 / Race 1' })).toBeVisible();
  expect(requests).toEqual([]);

  await trainer.getByRole('button', { name: 'Details for Special Week, gate 2' }).click();
  const build = page.getByRole('dialog', { name: 'Runner build' });
  await expect(build).toContainText(/1,?200/);
  await page.keyboard.press('Escape');
  await expect(build).toBeHidden();
  expect(requests).toEqual(['/api/v4/companion/cm/' + accountId + '/win-rates/1/2/1/replay']);

  await results.getByRole('button', { name: 'Next race' }).click();
  await expect(
    comparison.getByRole('button', { name: /Round 2 \/ Race 2 \/ Loss/ })
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(teams.getByRole('group')).toHaveCount(3);
  await expect(teams.getByRole('button', { name: /^Details for/ })).toHaveCount(0);
});

test('selecting race odds reveals the shared lineup even outside a history filter', async ({
  page
}) => {
  await cupWithReplay(page);
  const history = page.getByRole('region', { name: 'Race history' });
  const results = page.getByRole('region', { name: 'Race results' });
  const comparison = page.getByRole('region', { name: 'Win rate comparison' });
  await history.getByRole('radio', { name: 'Losses 2' }).click();
  await results.getByRole('radio', { name: 'Finish order' }).click();

  await comparison.getByRole('button', { name: /Round 1 \/ Race 1 \/ Win/ }).click();

  await expect(history.getByRole('radio', { name: /^All / })).toBeChecked();
  await expect(results.getByRole('heading', { name: 'Round 1 / Race 1' })).toBeVisible();
  await expect(results.getByRole('radio', { name: 'Teams' })).toBeChecked();
  await expect(page.getByRole('group', { name: 'You' })).toHaveCount(1);
});

test('late selections fill the last eleven rows and keep the active race when collapsed', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  const rows = Array.from({ length: 32 }, (_, index) => ({
    ...first,
    runners: raceLineup(true),
    race_num: index + 1,
    replay_available: true
  }));
  await page.route(cm, (route) =>
    route.fulfill({ json: [{ cm_id: 1, round_no: 1, wins: 32, losses: 0 }] })
  );
  await page.route(cm + '/chara-stats', (route) => route.fulfill({ json: [] }));
  await page.route(cm + '/win-rates', (route) => route.fulfill({ json: rows }));
  await page.goto(report);
  const history = page.getByRole('region', { name: 'Race history' });
  const selected = history.getByRole('button', { name: /^Round 1 \/ Race 23 \// });

  await page.getByRole('button', { name: /Round 1 \/ Race 23 \/ Win/ }).click();

  await expect(history.getByRole('heading', { name: /22-32 of 32/ })).toBeVisible();
  await expect(history.getByRole('button', { name: /^Watch / })).toHaveCount(11);
  const historyBox = await history.locator('.race-row').last().boundingBox();
  const standingsBox = await page.getByRole('region', { name: 'Race results' }).boundingBox();
  if (historyBox && standingsBox && standingsBox.x > historyBox.x + historyBox.width) {
    const bottom = historyBox.y + historyBox.height;
    const standingsBottom = standingsBox.y + standingsBox.height;
    expect(Math.abs(bottom - standingsBottom)).toBeLessThanOrEqual(1);
  }
  await expect(selected).toHaveAttribute('aria-pressed', 'true');
  await history.getByRole('button', { name: 'Show all 32 races' }).click();
  await expect(history.getByRole('button', { name: /^Watch / })).toHaveCount(32);
  await history.getByRole('button', { name: 'Show fewer races' }).click();
  await expect(selected).toHaveAttribute('aria-pressed', 'true');
});

test('CM losses show all teams, and open the exact seeded race from its own play button', async ({
  page
}) => {
  const requests = await cupWithReplay(page);
  const history = page.getByRole('region', { name: 'Race history' });
  await history.getByRole('combobox', { name: 'Round', exact: true }).click();
  await page.getByRole('option', { name: 'Round 2' }).click();
  await expect(history.getByRole('radio', { name: 'All 2' })).toBeChecked();
  await expect(history.getByRole('radio', { name: 'Wins 0' })).toBeVisible();
  await history.getByRole('radio', { name: 'Losses 2' }).click();
  await expect(history.locator('.race-group')).toHaveCount(6);
  await expect(history.locator('.race-runner')).toHaveCount(18);
  await expect(history.getByRole('button', { name: /^Watch / })).toHaveCount(1);
  expect(requests).toEqual([]);

  const opened = page.waitForEvent('popup');
  await history.getByRole('button', { name: 'Watch Round 2 / Race 1' }).click();
  const analysis = await opened;
  await expect(analysis).toHaveURL('/competitive/race-analysis');
  await expect(analysis.getByText('Reconstructed from seed 0', { exact: true })).toBeVisible();
  await expect(analysis.getByRole('slider', { name: 'Replay time', exact: true })).toBeVisible();
  expect(requests).toEqual(['/api/v4/companion/cm/' + accountId + '/win-rates/1/2/1/replay']);
  await analysis.close();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(history.getByRole('radio', { name: 'Losses 2' })).toBeChecked();
  await history.getByRole('button', { name: /Round 2 \/ Race 2 \/ Best/ }).click();
  await expect(page.getByText(/Replay unavailable\. Reconstructing/)).toBeVisible();
  expect(requests).toHaveLength(1);

  await history.getByRole('button', { name: /Round 2 \/ Race 1 \/ Best/ }).click();
  const panel = page.getByRole('region', { name: 'Race results' });
  const runnerDetails = panel.getByRole('button', { name: 'Details for Special Week, gate 2' });
  await runnerDetails.click();
  const build = page.getByRole('dialog', { name: 'Runner build' });
  await expect(build).toContainText(/1,?200/);
  await page.keyboard.press('Escape');
  await expect(build).toBeHidden();

  await panel.getByRole('radio', { name: 'Finish order' }).click();
  await runnerDetails.click();
  await expect(build).toContainText(/1,?200/);
  expect(requests).toHaveLength(2);
});

test('synced rounds survive a missing runner endpoint and retry restores runner details', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await page.route(cm, (route) =>
    route.fulfill({ json: [{ cm_id: 1, round_no: 1, wins: 3, losses: 2 }] })
  );
  await page.route(cm + '/chara-stats', (route) =>
    route.fulfill({
      json: [{ cm_id: 1, trained_chara_id: 11, card_id: 101101, race_count: 5, win_count: 3 }]
    })
  );
  await page.route(cm + '/chara-stats', (route) => route.fulfill({ status: 404, json: {} }), {
    times: 1
  });
  await page.route(cm + '/win-rates', (route) => route.fulfill({ status: 404, json: {} }));

  await page.goto(report);
  const history = page.getByRole('region', { name: 'Competition history' });
  await expect(history.getByRole('row', { name: 'Round 1 3W / 2L 60%' })).toBeVisible();
  const error = page.getByRole('status').filter({ hasText: 'Runner stats unavailable' });
  await error.getByRole('button', { name: 'Retry' }).click();

  await expect(error).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Runner performance' })).toBeVisible();
});

test('owners can find their CM recordings even when the simulations API is offline', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await page.route(cm, (route) => route.fulfill({ json: [] }));
  await page.route(cm + '/chara-stats', (route) => route.fulfill({ json: [] }));
  await page.route(cm + '/win-rates', (route) => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/v4/companion/replays/' + accountId + '**', (route) =>
    route.fulfill({ json: [] })
  );

  await page.goto(report);
  await page.getByRole('link', { name: 'View CM replays' }).click();

  await expect(page).toHaveURL('/profile/' + accountId + '/replays?source=cm');
  await expect(page.getByRole('radio', { name: 'Champions Meeting' })).toBeChecked();
});

async function mockMissingRounds(page: Page) {
  await mockOwnerProfile(page, []);
  await page.route(cm, (route) => route.fulfill({ json: [] }));
  await page.route(cm + '/chara-stats', (route) => route.fulfill({ json: [] }));
  await page.route(cm + '/win-rates', (route) => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/v4/companion/prefs/' + accountId, (route) =>
    route.fulfill({ json: { account_id: accountId, sync_cm_results: false } })
  );
}

test('CM shows verified replay results without rounds or the simulation service', async ({
  page
}) => {
  await mockMissingRounds(page);
  const url = '**/api/v4/companion/replays/' + accountId;
  const row = {
    account_id: accountId,
    recorded_at: '2026-10-12T08:30:00Z',
    cm_id: 1,
    visibility: 'private'
  };
  const payloads: string[] = [];
  await page.route(url + '?*', (route) => {
    const race_kind = new URL(route.request().url()).searchParams.get('race_kind');
    if (race_kind === 'champions_meeting') {
      return route.fulfill({ json: [{ ...row, race_kind, replay_id: 'legacy', summary: {} }] });
    }

    return route.fulfill({
      json: [
        {
          ...row,
          race_kind,
          replay_id: 'win',
          summary: { overview: { best_rank: 1, best_card_id: 101101, winner_card_id: 101101 } }
        },
        {
          ...row,
          race_kind,
          replay_id: 'loss',
          summary: { overview: { best_rank: 4, best_card_id: 100101, winner_card_id: 101101 } }
        },
        { ...row, race_kind, account_id: '9999', replay_id: 'wrong' }
      ]
    });
  });
  await page.route(url + '/*?include_payload=true', (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-1) ?? '';
    payloads.push(id);
    return route.fulfill({
      json: {
        account_id: accountId,
        replay_id: id,
        payload: JSON.parse(captureFile('fixture.json').buffer.toString())
      }
    });
  });

  await page.goto('/profile/' + accountId + '/cm');
  const panel = page.getByRole('region', { name: 'CM recordings' });
  await expect(panel).toContainText('2 of 3 results known');
  await expect(panel).toContainText('50% WR');
  await expect(panel).toContainText('1W / 1L');
  await expect(panel.getByRole('button', { name: /Open replay for/ })).toHaveCount(3);
  expect(payloads).toEqual([]);

  await panel.getByRole('button', { name: 'Read finishes' }).click();
  await expect(panel).toContainText('could not be verified');
  await expect(panel).toContainText('1W / 1L');
  expect(payloads).toEqual(['legacy']);

  const opened = page.waitForEvent('popup');
  await panel
    .getByRole('button', { name: /Open replay for/ })
    .first()
    .click();
  const analysis = await opened;
  await expect(analysis).toHaveURL('/competitive/race-analysis');
  await expect(analysis.getByRole('slider', { name: 'Replay time', exact: true })).toBeVisible();
  await expect(panel).toBeVisible();
});

test('owner can inspect a local CM archive with no synced cup and refresh into a real result', async ({
  page
}) => {
  await mockMissingRounds(page);
  await page.route('**/api/v4/companion/replays/' + accountId + '?*', (route) =>
    route.fulfill({ json: [] })
  );
  await page.goto('/profile/' + accountId + '/cm');
  const panel = page.getByRole('region', { name: 'CM recordings' });
  await expect(panel).toContainText('results sync is off');
  const input = panel.locator('input[type="file"]');
  const race = {
    race_num: 1,
    runners: [
      { card_id: 101101, trainer_id: accountId, team_id: 1, rank: 2 },
      { card_id: 100101, trainer_id: '999', team_id: 2, rank: 1 },
      { card_id: 100201, trainer_id: '998', team_id: 3, rank: 3 }
    ]
  };
  await input.setInputFiles({
    name: 'race-history.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({ type: 'cm.race_history', payload: { cm_id: 1, races: [race, race] } })
    )
  });
  await expect(page.getByText('Local history')).toBeVisible();
  await expect(page.getByText('0W / 1L', { exact: true }).first()).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Race history' }).getByRole('radio', { name: 'Losses 1' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Close file' }).click();

  await page.route(cm, (route) =>
    route.fulfill({ json: [{ cm_id: 1, round_no: 1, wins: 4, losses: 1 }] })
  );
  await panel.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByRole('row', { name: 'Round 1 4W / 1L 80%' })).toBeVisible();
  await expect(panel).toHaveCount(0);
});

test('visitors never request private CM recordings or sync settings', async ({ page }) => {
  await mockMissingRounds(page);
  await page.route('**/api/auth/accounts', (route) => route.fulfill({ json: [] }));
  const privateReads: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (/\/companion\/(replays|prefs)\//.test(path)) privateReads.push(path);
  });

  await page.goto('/profile/' + accountId + '/cm');
  await expect(page.getByText('No meetings recorded')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open history' })).toHaveCount(0);
  expect(privateReads).toEqual([]);
});

test('the verified trainer can still see the rounds delivered by their profile during a CM API outage', async ({
  page
}) => {
  await mockMissingRounds(page);
  const rounds = [{ account_id: accountId, cm_id: 1, round_no: 1, wins: 2, losses: 3 }];
  await page.route('**/api/v4/user/profile/' + accountId, (route) =>
    route.fulfill({ json: { ...profile, cm_results: rounds } })
  );
  await page.route(cm, (route) => route.fulfill({ status: 503, json: {} }));
  await page.route(cm + '/chara-stats', (route) => route.fulfill({ status: 404, json: {} }));

  await page.goto('/profile/' + accountId + '/cm');
  await expect(
    page.getByText('Showing the last rounds saved on your profile', { exact: false })
  ).toBeVisible();
  await expect(page.getByRole('row', { name: 'Round 1 2W / 3L 40%' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'CM recordings' })).toHaveCount(0);
});

test('a denied CM request cannot expose cached rounds or private replays', async ({ page }) => {
  await mockMissingRounds(page);
  const rounds = [{ account_id: accountId, cm_id: 1, round_no: 1, wins: 5, losses: 0 }];
  await page.route('**/api/v4/user/profile/' + accountId, (route) =>
    route.fulfill({ json: { ...profile, cm_results: rounds } })
  );
  await page.route(cm, (route) => route.fulfill({ status: 403, json: {} }));
  const reads: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/companion/replays/')) reads.push(request.url());
  });

  await page.goto('/profile/' + accountId + '/cm');
  await expect(page.getByRole('heading', { name: 'Not sharing', exact: true })).toBeVisible();
  await expect(page.getByText('5W / 0L')).toHaveCount(0);
  expect(reads).toEqual([]);
});

test('CM uses recorded places across views and shows Runaway without a badge', async ({ page }) => {
  await mockOwnerProfile(page, []);
  const runners = [
    { card_id: 101101, rank: 1, running_style: 5 },
    { card_id: 100101, rank: 4, running_style: 1 },
    { card_id: 100201, rank: null, running_style: 3 }
  ].map((runner, index) => ({
    ...runner,
    is_self: true,
    team_id: 1,
    trained_chara_id: index + 10
  }));
  const roster = runners.map(({ card_id, trained_chara_id, rank }) => ({
    cm_id: 1,
    card_id,
    trained_chara_id,
    race_count: 3,
    win_count: rank === 1 ? 1 : 0
  }));
  await page.route(cm, (route) =>
    route.fulfill({ json: [{ cm_id: 1, round_no: 1, wins: 1, losses: 2 }] })
  );
  await page.route(cm + '/chara-stats', (route) => route.fulfill({ json: roster }));
  await page.route(cm + '/win-rates', (route) => route.fulfill({ json: [{ ...first, runners }] }));

  await page.goto(report);
  const team = page
    .getByRole('region', { name: 'Race results' })
    .getByRole('group', { name: 'You' });
  await expect(team).toContainText(/Avg\. finish\s*2\.5\s*\(2\/3\)/);
  await expect(team.getByText('Runaway', { exact: true })).toBeVisible();

  const table = page.getByRole('table', { name: 'Runner results' });
  const grass = table.getByRole('row').filter({ hasText: 'Grass Wonder' });
  await expect(grass.locator('[data-label="Avg. finish"]')).toHaveText(/1\.0\s*1 recorded/);
  const missing = table.getByRole('row').filter({ hasText: 'Silence Suzuka' });
  await expect(missing.locator('[data-label="Avg. finish"]')).toHaveText('-');

  await page.setViewportSize({ width: 320, height: 800 });
  const overflow = await table.evaluate((element) => {
    const wrapper = element.closest('.table-wrap');
    if (!wrapper) throw new Error('Missing runner table container');

    return wrapper.scrollWidth - wrapper.clientWidth;
  });
  expect(overflow).toBeLessThanOrEqual(1);

  await page.getByRole('radio', { name: 'Runners', exact: true }).click();
  const runner = page.locator('.runner-line').filter({ hasText: 'Grass Wonder' });
  await expect(runner).toContainText(/Avg\. finish\s*1\.0\s*\(1 recorded\)/);
  await runner.getByRole('button', { name: 'Details for Grass Wonder' }).click();
  const dialog = page.getByRole('dialog', { name: 'Grass Wonder' });
  await expect(dialog).toContainText(/Avg\. finish\s*1\.0\s*\(1 recorded\)/);
});
