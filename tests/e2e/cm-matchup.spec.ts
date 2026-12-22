import type { WebSocketRoute } from '@playwright/test';
import { expect, test, type Page } from './fixtures/test';
import { accountId, mockOwnerProfile } from './fixtures/api';
import catalog from '../fixtures/resources/profile_catalog.json' with { type: 'json' };

const api = '**/api/v4/companion/';
const meeting = api + 'cm/' + accountId;
const forecastPath = meeting + '/win-rates/forecast';

function matchupInput() {
  const runners = Array.from({ length: 9 }, (_, index) => ({
    team_id: (index % 3) + 1,
    frame_order: index + 1,
    card_id: 100101 + index * 100,
    trainer_name: 'Local only',
    speed: 1200,
    stamina: 900,
    pow: 910,
    guts: 700,
    wiz: 1010,
    running_style: 2,
    motivation: 3,
    proper_distance_short: 1,
    proper_distance_mile: 6,
    proper_distance_middle: 8,
    proper_distance_long: 7,
    proper_running_style_nige: 1,
    proper_running_style_senko: 7,
    proper_running_style_sashi: 1,
    proper_running_style_oikomi: 1,
    proper_ground_turf: 7,
    proper_ground_dirt: 1,
    skill_array: [{ skill_id: 200011, level: 1 }]
  }));

  return {
    cm_id: 1,
    round_no: 1,
    courseId: 10606,
    season: 1,
    weather: 2,
    ground_condition: 1,
    own_gates: [1, 4, 7],
    runners
  };
}

function lineupFile() {
  return {
    name: 'lineup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(matchupInput()))
  };
}

async function activeCup(page: Page) {
  await mockOwnerProfile(page, []);
  await page.route('http://127.0.0.1:42420/pair', (route) => route.abort());
  const now = Date.now();
  const competitions = [
    { kind: 'cm', region: 'global', id: 1, phase: 1, start: now - 3600000, end: now + 3600000 }
  ];
  const record = { wins: 3, losses: 2 };
  await page.route('**/resources/**/profile_catalog.json*', (route) =>
    route.fulfill({ json: { ...catalog, competitions } })
  );
  await page.route(meeting, (route) =>
    route.fulfill({ json: [{ cm_id: 1, round_no: 1, ...record }] })
  );
  await page.route(meeting + '/chara-stats', (route) => route.fulfill({ json: [] }));
  await page.route(meeting + '/win-rates', (route) => route.fulfill({ json: [] }));
  await page.route(api + 'cm-scores', (route) =>
    route.fulfill({ json: { schema_version: 1, events: [] } })
  );

  return record;
}

async function openLineup(page: Page) {
  await page.goto('/profile/' + accountId + '/cm?event=1');
  const forecast = page.getByRole('region', { name: 'Race forecast' });
  await expect(forecast).toContainText('Next race WR');
  await expect(forecast).toContainText('50%');
  await forecast.getByRole('button', { name: /Load lineup/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Upcoming matchup' });
  await dialog.locator('input[type=file]').setInputFiles(lineupFile());

  return { forecast, dialog };
}

test('an active CM keeps the history estimate until this matchup is ready and clears it after the race', async ({
  page
}) => {
  const record = await activeCup(page);
  const simulation = Promise.withResolvers<void>();
  await page.route(forecastPath, async (route) => {
    await simulation.promise;
    await route.fulfill({
      json: { cm_id: 1, round_no: 1, race_num: 6, team_wins: 731, runs: 1000 }
    });
  });

  const { forecast, dialog } = await openLineup(page);
  const submitted = page.waitForRequest(forecastPath);
  await dialog.getByRole('button', { name: 'Simulate matchup' }).click();
  try {
    const request = await submitted;
    expect(request.method()).toBe('POST');
    expect(request.postDataJSON()).toMatchObject({
      cm_id: 1,
      round_no: 1,
      race_num: 6,
      own_gates: [1, 4, 7]
    });
    expect(request.postDataJSON().runners).toHaveLength(9);
    expect(request.postData()).not.toContain('Local only');
    await expect(dialog).toBeHidden();
    await expect(forecast).toContainText('50%');
    await expect(forecast).not.toContainText('Matchup WR');
  } finally {
    simulation.resolve();
  }

  await expect(forecast).toContainText('Matchup WR');
  await expect(forecast).toContainText('73.1%');

  record.wins = 4;
  await page.getByRole('button', { name: 'Refresh results' }).click();
  await expect(forecast).toContainText('4W / 2L so far');
  await expect(forecast).toContainText('Next race WR');
  await expect(forecast).not.toContainText('73.1%');
});
test('a different lobby cannot replace the forecast and retry accepts zero wins', async ({
  page
}) => {
  await activeCup(page);
  let race = 5;
  await page.route(forecastPath, (route) =>
    route.fulfill({
      json: { cm_id: 1, round_no: 1, race_num: race, team_wins: 0, runs: 1000 }
    })
  );

  const { forecast, dialog } = await openLineup(page);
  await dialog.getByRole('button', { name: 'Simulate matchup' }).click();

  const alert = page.getByRole('alert').filter({ hasText: 'Could not simulate' });
  await expect(alert).toBeVisible();
  await expect(forecast).toContainText('50%');
  await expect(forecast).not.toContainText('Matchup WR');

  race = 6;
  await alert.getByRole('button', { name: 'Retry' }).click();
  await expect(forecast).toContainText('Matchup WR');
  await expect(forecast.locator('strong')).toHaveText('0%');
  await forecast.getByRole('button', { name: /Clear/ }).click();
  await expect(forecast).toContainText('50%');
});

async function mockCompanion(page: Page) {
  let channel: WebSocketRoute | undefined;
  const target = { type: 'cm.lineup', account: accountId, region: 'global', meeting: 1, round: 1 };
  await page.route('http://127.0.0.1:42420/pair', (route) =>
    route.fulfill({
      json: {
        endpoint: 'ws://127.0.0.1:42420/ws',
        token: 'sample-token',
        cmLineupPath: '/ws/cm-lineup',
        expiresAt: new Date(Date.now() + 900000).toISOString()
      }
    })
  );
  await page.routeWebSocket(/^ws:\/\/127\.0\.0\.1:42420\/ws\/cm-lineup\?/, (socket) => {
    channel = socket;
  });
  await page.route('**/resources/**/room_match_races.json*', (route) =>
    route.fulfill({
      json: {
        races: [{ race_instance_id: 1234, course_set_id: 10606 }]
      }
    })
  );

  const { courseId, ...data } = matchupInput();
  const lineup = { ...data, race_instance_id: 1234 };
  function showRoom(roomId: string, gates = data.own_gates) {
    if (!channel) throw new Error('Expected Companion socket');
    channel.send(
      JSON.stringify({
        ...target,
        matchup: { roomId, expiresAt: Date.now() + 90000, lineup: { ...lineup, own_gates: gates } }
      })
    );
  }

  function clearRoom() {
    if (!channel) throw new Error('Expected Companion socket');
    channel.send(JSON.stringify({ ...target, matchup: null }));
  }

  return { courseId, showRoom, clearRoom };
}

test('My event receives the first lineup without an existing race or manual import', async ({
  page
}) => {
  await activeCup(page);
  await page.route(meeting, (route) => route.fulfill({ json: [] }));
  const { showRoom } = await mockCompanion(page);
  await page.route(forecastPath, (route) =>
    route.fulfill({
      json: {
        cm_id: 1,
        round_no: 1,
        race_num: 1,
        team_wins: 615,
        runs: 1000
      }
    })
  );

  await page.goto('/logs/cm/current');
  const forecast = page.getByRole('region', { name: 'Race forecast' });
  await expect(forecast).toContainText('Waiting for lineup');
  const submission = page.waitForRequest(forecastPath);
  showRoom('8012', [2, 5, 8]);
  const request = await submission;
  expect(request.postDataJSON()).toMatchObject({ race_num: 1, own_gates: [2, 5, 8] });
  await expect(forecast).toContainText('61.5%');
  const trainer = page
    .getByRole('region', { name: 'Upcoming teams' })
    .getByRole('group', { name: 'Trainer team' });
  await expect(trainer.getByRole('button', { name: /gate 2/ })).toBeVisible();
});

test('Companion fills the active matchup, exposes all three teams and retires the previous race', async ({
  page
}) => {
  const record = await activeCup(page);
  const { courseId, showRoom, clearRoom } = await mockCompanion(page);
  const requests: string[] = [];
  await page.route(forecastPath, (route) => {
    requests.push(route.request().postData() ?? '');
    return route.fulfill({
      json: {
        cm_id: 1,
        round_no: 1,
        race_num: record.wins + record.losses + 1,
        team_wins: 731,
        runs: 1000
      }
    });
  });

  await page.goto('/profile/' + accountId + '/cm?event=1');
  const forecast = page.getByRole('region', { name: 'Race forecast' });
  await expect(forecast).toContainText('Waiting for lineup');

  showRoom('9021');
  await expect(forecast).toContainText('73.1%');
  expect(requests).toHaveLength(1);
  expect(JSON.parse(requests[0])).toMatchObject({ courseId, race_num: 6, own_gates: [1, 4, 7] });
  expect(requests[0]).not.toContain('Local only');

  const teams = page.getByRole('region', { name: 'Upcoming teams' });
  await expect(teams.getByRole('group')).toHaveCount(3);
  await expect(teams.getByRole('img', { name: 'Normal mood' })).toHaveCount(9);
  const details = teams.getByRole('button', { name: /Details for/ });
  await expect(details).toHaveCount(9);
  await details.first().click();
  const dialog = page.getByRole('dialog', { name: 'Runner build' });
  await expect(dialog).toContainText(/1,?200/);
  await expect(dialog).toContainText('Normal');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  record.wins++;
  await page.getByRole('button', { name: 'Refresh results' }).click();
  await expect(forecast).toContainText('Waiting for lineup');
  await expect(teams).toBeHidden();

  showRoom('9021');
  showRoom('9022');
  await expect(forecast).toContainText('73.1%');
  expect(requests).toHaveLength(2);
  expect(JSON.parse(requests[1])).toMatchObject({ race_num: 7 });

  clearRoom();
  await expect(teams).toBeHidden();
  await expect(forecast).toContainText('Waiting for lineup');
});
