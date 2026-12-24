import { expect, test } from './fixtures/test';
import { accountId, mockOwnerProfile } from './fixtures/api';

const trainer = '/profile/' + accountId;
const api = '**/api/v4/companion/';

test('choose a cup by win rate and step through its losses without changing team totals', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  const races = [1, 2, 1, 2].map((rank, index) => ({
    race_num: index + 1,
    round_no: 1,
    runners: [
      { card_id: 101101, team_id: 1, is_self: true, rank },
      { card_id: 100101, team_id: 2, rank: 3 - rank }
    ]
  }));
  await page.route(api + 'cm/' + accountId, (route) =>
    route.fulfill({
      json: [
        { cm_id: 1, round_no: 1, wins: 2, losses: 2, team_json: { races } },
        { cm_id: 2, round_no: 1, wins: 4, losses: 0 }
      ]
    })
  );
  await page.route(api + 'cm/' + accountId + '/chara-stats', (route) =>
    route.fulfill({ json: [] })
  );

  await page.goto(trainer + '/cm');
  const results = page.getByRole('region', { name: 'Competition history' });
  const cup = results.getByRole('button', { name: /Open Taurus Cup/ });
  await cup.click();
  await expect(page).toHaveURL(trainer + '/cm?event=1');
  await page.reload();
  await expect(cup).toHaveAttribute('aria-pressed', 'true');

  await results.getByRole('radio', { name: 'Losses 2' }).click();
  await expect(results.getByRole('heading', { name: 'Round 1 / Race 2' })).toBeVisible();
  await results.getByRole('button', { name: 'Next race' }).click();
  await expect(results.getByRole('heading', { name: 'Round 1 / Race 4' })).toBeVisible();
  await expect(results.getByRole('button', { name: 'Next race' })).toBeDisabled();
  await expect(results.getByRole('group', { name: 'Team totals' })).toContainText('75% WR');
  await expect(results).toContainText('50% WR');

  await results.getByRole('radio', { name: 'Wins 2' }).click();
  await expect(results.getByRole('heading', { name: 'Round 1 / Race 1' })).toBeVisible();
  await results.getByRole('button', { name: 'Opponent results' }).click();
  await results.getByRole('button', { name: /win \/ Round 1 \/ Race 4/ }).click();
  await expect(results.getByRole('radio', { name: 'All 4' })).toBeChecked();
  await expect(results.getByRole('heading', { name: 'Round 1 / Race 4' })).toBeFocused();
});

test('missing league report offers other seasons without silently showing a different team', async ({
  page
}) => {
  await mockOwnerProfile(page, []);
  await page.route(api + 'loh/' + accountId, (route) =>
    route.fulfill({
      json: {
        results: [
          { heroes_id: 1, wins: 3, losses: 2, league_score: 24500, league_rank: 41, ranking: 24 },
          { heroes_id: 2, league_score: 25100 }
        ],
        chara_stats: []
      }
    })
  );

  await page.goto(trainer + '/loh?event=3');
  const history = page.getByRole('region', { name: 'Competition history' });
  await expect(history.getByText('Report unavailable')).toBeVisible();
  await expect(history.getByRole('group', { name: 'Team totals' })).toContainText('1 of 2 events');
  const picker = history.getByRole('group', { name: 'League points by event' });
  const firstLeague = picker.getByRole('button', { name: /Open League of Heroes #1/ });
  await expect(firstLeague).toHaveAccessibleName(/24,500 points .* Rank #24/);
  await firstLeague.click();
  await expect(page).toHaveURL(trainer + '/loh?event=1');
  const summary = history.locator('.report-summary');
  await expect(summary.getByText('24,500 pts', { exact: true })).toBeVisible();
  await expect(summary).toContainText('Rank #24');
  await expect(summary).toContainText('Platinum 1');
  await expect(summary).toContainText('60% WR');
});

test('event type and search narrow the history together', async ({ page }) => {
  await mockOwnerProfile(page, []);
  await page.route(api + 'events/' + accountId, (route) =>
    route.fulfill({
      json: [
        { event_id: 31, event_type: 'story_event', score: 1300 },
        { event_id: 32, event_type: 'story_event', score: 2800 },
        { event_id: 33, event_type: 'challenge', score: 0 }
      ]
    })
  );
  await page.goto(trainer + '/events');
  const table = page.getByRole('table', { name: 'Event results' });

  await page.getByRole('combobox', { name: 'Event type' }).click();
  await page.getByRole('option', { name: 'Story Event' }).click();
  await expect(table).not.toContainText('Challenge');
  await page.getByRole('searchbox', { name: 'Search results' }).fill('#31');
  await expect(table).toContainText('1,300');
  await expect(table).not.toContainText('2,800');
});
