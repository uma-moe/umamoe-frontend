import { expect, test, type Page } from './fixtures/test';
import { accountId, mockOwnerProfile, mockRecordsAccess } from './fixtures/api';

const api = '**/api/v4/companion/';
const cm = api + 'cm/' + accountId;
const report = '/profile/' + accountId + '/cm?event=1';
const first = { cm_id: 1, round_no: 1, race_num: 1, runs: 1000, team_wins: 600, won: true };
const second = { ...first, round_no: 2, team_wins: 500, won: false };
const final = { ...first, round_no: 3, team_wins: 400, dealt_team_wins: null };
const simulated = [{ ...first, dealt_team_wins: 0 }, { ...second, dealt_team_wins: 800 }, final];

async function ownerCup(page: Page) {
  await mockOwnerProfile(page, []);
  await page.route(cm, (route) =>
    route.fulfill({
      json: [
        { cm_id: 1, round_no: 1, wins: 1, losses: 0 },
        { cm_id: 1, round_no: 2, wins: 0, losses: 1 },
        { cm_id: 1, round_no: 3, wins: 1, losses: 0, final_rank: 1 }
      ]
    })
  );
  await page.route(cm + '/chara-stats', (route) => route.fulfill({ json: [] }));
}

test('mood selection keeps the same races, recorded final and actual wins when expanding the odds inline', async ({
  page
}) => {
  await ownerCup(page);
  let loads = 0;
  await page.route(cm + '/win-rates', (route) => {
    loads++;
    return route.fulfill({ json: simulated });
  });

  await page.goto(report);
  const kpis = page.getByRole('region', { name: 'Matched races' });
  const odds = page.getByRole('slider', { name: 'Inspect win total' });
  await expect(page.getByRole('radio', { name: 'Random moods' })).toBeChecked();
  await expect(kpis).toContainText('2 of 3 won');
  const forecast = kpis.locator('.kpi').filter({ hasText: 'Pre-race WR' });
  await expect(forecast).toContainText('Before final');
  await expect(forecast).toContainText('40%');
  await expect(kpis.locator('.kpi').filter({ hasText: 'Calculated WR' })).toContainText('40%');
  await expect(odds).toHaveAttribute('aria-valuenow', '2');
  await expect(odds).toHaveAttribute('aria-valuetext', /exactly 32\.00%/i);

  await page.getByRole('button', { name: /Round 1 .* Race 1 .* Win .* 0% calculated WR/ }).click();
  const race = page.getByRole('region', { name: 'Win rate comparison' }).locator('footer');
  await expect(race).toContainText('Pre-race 33.3%');
  await expect(page.getByText(/New moods each simulation/)).toBeVisible();
  await expect(race).toContainText('Random 0%');
  await expect(race).toContainText('Recorded 60%');
  await expect(race).toContainText('Mood effect +60.0 pp');

  await page.getByRole('radio', { name: 'Recorded moods' }).click();
  await expect(race).toContainText('Mood effect +60.0 pp');
  await expect(kpis).toContainText('2 of 3 won');
  await expect(page.getByText(/Each runner keeps their original mood/)).toBeVisible();
  await expect(kpis).toContainText('50%');
  await expect(forecast).toContainText('40%');
  await expect(odds).toHaveAttribute('aria-valuetext', /exactly 38\.00%/i);
  await odds.press('End');
  await expect(odds).toHaveAttribute('aria-valuenow', '3');
  await expect(odds).toHaveAttribute('aria-valuetext', /exactly 12\.00%/i);

  await page.getByRole('button', { name: 'Aggregated WR', exact: true }).click();
  const inline = page.getByRole('region', { name: 'Win rate comparison' });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(odds).toHaveAttribute('aria-valuenow', '3');
  const aggregate = inline.getByRole('region', { name: 'Matched win rates' });
  await expect(inline.getByRole('radio', { name: 'Recorded moods' })).toBeChecked();
  await expect(aggregate).toContainText('50%');
  await inline.getByRole('radio', { name: 'Random moods' }).click();
  await expect(aggregate.locator('.kpi').filter({ hasText: 'Calculated WR' })).toContainText('40%');
  await expect(odds).toHaveAttribute('aria-valuetext', /exactly 0\.00%/i);
  await odds.press('Home');
  await page.keyboard.press('Escape');
  await expect(aggregate).toBeHidden();
  await expect(race).toContainText('Round 1 / Race 1');
  await expect(page.getByRole('radio', { name: 'Random moods' })).toBeChecked();
  await expect(kpis).toContainText('40%');
  expect(loads).toBe(1);
});

test('an owner can calculate missing mood draws for earlier qualifiers using only their race keys', async ({
  page
}) => {
  await ownerCup(page);
  const previous = [first, second].map((row) => ({
    ...row,
    dealt_team_wins: null,
    can_draw_moods: true
  }));
  await page.route(cm + '/win-rates', (route) =>
    route.fulfill({ json: [...previous, final, { ...first, cm_id: 2, can_draw_moods: true }] })
  );
  const calls: string[] = [];
  await page.route(cm + '/win-rates/**/mood-draws', (route) => {
    const request = route.request();
    expect(request.method()).toBe('POST');
    expect(request.postData()).toBeNull();
    const path = new URL(request.url()).pathname;
    calls.push(path);
    const row = simulated.find((race) => path.endsWith('/1/' + race.round_no + '/1/mood-draws'));

    return route.fulfill({ json: row });
  });

  await page.goto(report);
  const dealt = page.getByRole('radio', { name: 'Random moods' });
  await expect(dealt).toBeDisabled();
  await expect(page.getByRole('radio', { name: 'Recorded moods' })).toBeChecked();
  expect(calls).toHaveLength(0);

  await page.getByRole('button', { name: /Calculate mood draws/ }).click();
  await expect(dealt).toBeEnabled();
  await dealt.click();
  await expect(page.getByRole('region', { name: 'Matched races' })).toContainText('40%');
  const prefix = '/api/v4/companion/cm/' + accountId + '/win-rates/1/';
  expect(calls).toEqual([prefix + '1/1/mood-draws', prefix + '2/1/mood-draws']);
});

test('retry resumes at the first missing qualifier after a mood draw fails', async ({ page }) => {
  await ownerCup(page);
  const pending = [first, second].map((row) => ({ ...row, can_draw_moods: true }));
  await page.route(cm + '/win-rates', (route) => route.fulfill({ json: [...pending, final] }));
  const requests: number[] = [];
  await page.route(cm + '/win-rates/**/mood-draws', (route) => {
    const round = Number(new URL(route.request().url()).pathname.split('/').at(-3));
    requests.push(round);
    if (requests.length === 2) return route.fulfill({ status: 503 });

    return route.fulfill({ json: simulated[round - 1] });
  });

  await page.goto(report);
  await page.getByRole('button', { name: 'Calculate mood draws' }).click();
  await expect(
    page.getByText('Could not draw moods for 1 race. Completed draws are saved.')
  ).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Random moods' })).toBeChecked();
  await expect(page.getByRole('region', { name: 'Matched races' })).toContainText('2 of 2 won');
  await page.getByRole('button', { name: 'Retry mood draws' }).click();

  await expect(page.getByRole('radio', { name: 'Random moods' })).toBeChecked();
  await expect(page.getByRole('region', { name: 'Matched races' })).toContainText('40%');
  expect(requests).toEqual([1, 2, 2]);
});

async function communityCup(page: Page) {
  await mockRecordsAccess(page);
  const entry = {
    kind: 'cm',
    event: 1,
    account_id: accountId,
    name: 'Parity Trainer',
    cards: [101101],
    updated_at: '2026-12-10',
    wins: 2,
    losses: 1
  };
  await page.route(api + 'competition-logs?*', (route) => route.fulfill({ json: [entry] }));
  await page.route(api + 'competition-logs/events?*', (route) => route.fulfill({ json: [1] }));
  await page.route(api + 'cm-scores', (route) =>
    route.fulfill({ json: { schema_version: 1, events: [] } })
  );
}

test('CM Logs only loads the selected cup once when comparing mood draws', async ({ page }) => {
  await communityCup(page);
  const queries: string[] = [];
  await page.route(cm + '/win-rates*', (route) => {
    queries.push(new URL(route.request().url()).search);
    return route.fulfill({ json: simulated });
  });

  await page.goto('/logs/cm?event=1');
  await page.getByRole('button', { name: /Aggregated WR \/ Parity Trainer/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Aggregated WR' });
  const totals = dialog.getByRole('region', { name: 'Matched win rates' });
  await expect(dialog.getByRole('radio', { name: 'Random moods' })).toBeChecked();
  await expect(totals).toContainText('40%');
  await expect(totals).toContainText('2 of 3 won');

  await dialog.getByRole('radio', { name: 'Recorded moods' }).click();
  await expect(totals).toContainText('50%');
  await expect(totals).toContainText('2 of 3 won');
  await expect(dialog.getByRole('button', { name: /Calculate mood draws/ })).toHaveCount(0);
  expect(queries).toEqual(['?cm_id=1']);
});

test('CM Logs show the teams from the chosen race and clear them for missing lineups', async ({
  page
}) => {
  await communityCup(page);
  const runners = [101101, 100101, 100201, 106701, 100301, 100601, 100501, 100701, 100801].map(
    (card_id, index) => ({
      card_id,
      team_id: Math.floor(index / 3) + 1,
      is_self: index < 3,
      rank: index + 1,
      frame_order: index + 1
    })
  );
  const results = [
    { ...simulated[0], runners },
    {
      ...simulated[1],
      runners: runners.map((runner, index) => ({ ...runner, rank: ((index + 6) % 9) + 1 }))
    },
    final
  ];
  await page.route(cm + '/win-rates*', (route) => route.fulfill({ json: results }));

  await page.goto('/logs/cm?event=1');
  await page.getByRole('button', { name: /Aggregated WR \/ Parity Trainer/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Aggregated WR' });
  const teams = dialog.getByRole('region', { name: 'Selected race teams' });
  const trainer = teams.getByRole('group', { name: 'Parity Trainer' });

  await dialog.getByRole('button', { name: /Round 1 \/ Race 1 \/ Win/ }).click();
  await expect(teams.getByRole('group')).toHaveCount(3);
  await expect(trainer).toContainText('#1');
  await dialog.getByRole('button', { name: /Round 2 \/ Race 1 \/ Loss/ }).click();
  await expect(trainer).toContainText('#7');
  await expect(teams.getByRole('group', { name: 'Team 2' })).toContainText('#1');
  await expect(teams.getByRole('group', { name: 'Team 3' })).toContainText('#4');

  await dialog.getByRole('radio', { name: 'Recorded moods' }).click();
  await expect(trainer).toContainText('#7');
  await dialog.getByRole('button', { name: /Final \/ Win/ }).click();
  await expect(teams).toHaveCount(0);
  await expect(dialog.getByText('No lineup recorded for this race.')).toBeVisible();
});

test('eligible owners can complete mood draws from the Logs dialog', async ({ page }) => {
  await communityCup(page);
  await page.route(cm + '/win-rates*', (route) =>
    route.fulfill({ json: [{ ...first, can_draw_moods: true }, simulated[1], final] })
  );
  await page.route(cm + '/win-rates/1/1/1/mood-draws', (route) =>
    route.fulfill({ json: simulated[0] })
  );

  await page.goto('/logs/cm?event=1');
  await page.getByRole('button', { name: /Aggregated WR \/ Parity Trainer/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Aggregated WR' });
  await expect(dialog.getByRole('radio', { name: 'Random moods' })).toBeChecked();
  await expect(dialog.getByText('1 of 2 qualifiers paired')).toBeVisible();
  await dialog.getByRole('button', { name: 'Calculate mood draws' }).click();

  await expect(dialog.getByRole('radio', { name: 'Random moods' })).toBeChecked();
  await expect(dialog.getByRole('region', { name: 'Matched win rates' })).toContainText('40%');
  await expect(dialog.getByRole('slider')).toHaveAttribute('aria-valuetext', /exactly 32\.00%/i);
});

test('partial draws compare identical races and keep every recorded result accessible', async ({
  page
}) => {
  await communityCup(page);
  await page.route(cm + '/win-rates*', (route) =>
    route.fulfill({ json: [simulated[0], second, final] })
  );

  await page.goto('/logs/cm?event=1');
  await page.getByRole('button', { name: /Aggregated WR \/ Parity Trainer/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Aggregated WR' });
  const totals = dialog.getByRole('region', { name: 'Matched win rates' });
  const rate = totals.locator('.kpi').filter({ hasText: 'Calculated WR' });
  const missingRace = dialog.getByRole('button', { name: /Round 2 \/ Race 1 \/ Loss/ });
  await expect(dialog.getByText('1 of 2 qualifiers paired')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Calculate mood draws' })).toHaveCount(0);
  await expect(totals).toContainText('2 of 2 won');
  await expect(rate).toContainText('20%');
  await expect(missingRace).toHaveCount(0);

  await dialog.getByRole('radio', { name: 'Recorded moods' }).click();
  await expect(totals).toContainText('2 of 2 won');
  await expect(rate).toContainText('50%');
  await expect(missingRace).toHaveCount(0);

  await dialog.getByRole('radio', { name: 'All recorded' }).click();
  await expect(totals).toContainText('2 of 3 won');
  await expect(missingRace).toBeVisible();
  await expect(dialog.getByText('Recorded mood effect')).toHaveCount(0);
});

test('one invalid race does not block later qualifiers or send completed draws again', async ({
  page
}) => {
  await ownerCup(page);
  const pending = [first, second].map((row) => ({ ...row, can_draw_moods: true }));
  await page.route(cm + '/win-rates', (route) => route.fulfill({ json: [...pending, final] }));
  const requests: number[] = [];
  await page.route(cm + '/win-rates/**/mood-draws', (route) => {
    const round = Number(new URL(route.request().url()).pathname.split('/').at(-3));
    requests.push(round);
    if (requests.length === 1) return route.fulfill({ status: 400 });

    return route.fulfill({ json: simulated[round - 1] });
  });

  await page.goto(report);
  await page.getByRole('button', { name: 'Calculate mood draws' }).click();
  await expect(page.getByText('1 of 2 qualifiers paired')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Matched races' })).toContainText('1 of 2 won');
  await page.getByRole('button', { name: 'Retry mood draws' }).click();

  await expect(page.getByRole('region', { name: 'Matched races' })).toContainText('2 of 3 won');
  await expect(page.getByRole('radio', { name: 'All recorded' })).toHaveCount(0);
  expect(requests).toEqual([1, 2, 1]);
});

test('repeated simulator failures pause a long batch without substituting recorded moods', async ({
  page
}) => {
  await ownerCup(page);
  const pending = Array.from({ length: 10 }, (_, index) => ({
    ...first,
    race_num: index + 1,
    can_draw_moods: true
  }));
  await page.route(cm + '/win-rates', (route) => route.fulfill({ json: pending }));
  let requests = 0;
  await page.route(cm + '/win-rates/**/mood-draws', (route) => {
    requests++;
    return route.fulfill({ status: 503 });
  });

  await page.goto(report);
  await page.getByRole('button', { name: 'Calculate mood draws' }).click();

  await expect(page.getByText(/Paused after 3 failed draws/)).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Random moods' })).toBeDisabled();
  await expect(page.getByRole('radio', { name: 'Recorded moods' })).toBeChecked();
  expect(requests).toBe(3);
});
