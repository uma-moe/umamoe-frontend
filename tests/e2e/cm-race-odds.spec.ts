import { expect, test, type Locator, type Page } from './fixtures/test';
import { accountId, mockOwnerProfile } from './fixtures/api';

async function mockFullCup(page: Page) {
  const cm = '**/api/v4/companion/cm/' + accountId;
  const draws = [
    { team_wins: 999, dealt_team_wins: 0 },
    { team_wins: 0, dealt_team_wins: 1000 },
    { team_wins: 1000, dealt_team_wins: 999 },
    { team_wins: 380, dealt_team_wins: 422 },
    { team_wins: 619, dealt_team_wins: 551 }
  ];
  const qualifiers = [1, 2].flatMap((round_no) =>
    Array.from({ length: 40 }, (_, index) => ({
      cm_id: 1,
      round_no,
      race_num: index + 1,
      runs: 1000,
      won: index % 2 === 0,
      ...draws[index % draws.length]
    }))
  );
  const final = {
    cm_id: 1,
    round_no: 3,
    race_num: 1,
    runs: 1000,
    won: true,
    team_wins: 1000,
    dealt_team_wins: null
  };

  await mockOwnerProfile(page, []);
  await page.route(cm, (route) =>
    route.fulfill({
      json: [
        { cm_id: 1, round_no: 1, wins: 20, losses: 20 },
        { cm_id: 1, round_no: 2, wins: 20, losses: 20 },
        { cm_id: 1, round_no: 3, wins: 1, losses: 0, final_rank: 1 }
      ]
    })
  );
  await page.route(cm + '/chara-stats', (route) => route.fulfill({ json: [] }));
  await page.route(cm + '/win-rates', (route) => route.fulfill({ json: [...qualifiers, final] }));
}

async function expectReadableOdds(board: Locator) {
  const buttons = board.locator('.races .race button:enabled');
  await expect(buttons).toHaveCount(81);
  const labels = buttons.locator(':scope > span');
  await expect(labels).toHaveCount(81);
  const rates = await labels.locator('strong').allTextContents();
  expect(rates).toEqual(expect.arrayContaining(['0%', '99.9%', '100%']));

  const clipped = await labels.evaluateAll((items) =>
    items
      .filter((label) => label.clientWidth === 0 || label.scrollWidth > label.clientWidth + 1)
      .map((label) => ({
        race: label.closest('button')?.getAttribute('aria-label'),
        width: label.clientWidth,
        content: label.scrollWidth
      }))
  );
  expect(clipped).toEqual([]);

  const overflow = await board
    .page()
    .evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test('full cup odds fit every race and keep the selected race when moods change', async ({
  page,
  isMobile
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 844 });

  await mockFullCup(page);
  await page.goto('/profile/' + accountId + '/cm?event=1');
  const board = page.getByRole('region', { name: 'Win rate comparison' }).locator('.history');
  const wonRace = board.getByRole('button', { name: /^Round 2 \/ Race 37 \/ Win \// });
  const lostRace = board.getByRole('button', { name: /^Round 2 \/ Race 38 \/ Loss \// });

  await expect(page.getByRole('radio', { name: 'Random moods' })).toBeChecked();
  await expect(lostRace).toContainText('99.9%');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await expectReadableOdds(board);

  await wonRace.click();
  await expect(wonRace).toHaveAttribute('aria-pressed', 'true');
  await expect(lostRace).toHaveAttribute('aria-pressed', 'false');

  for (const cell of [wonRace, lostRace]) {
    await expect(cell).toHaveCSS('border-top-style', 'solid');
    await expect(cell).not.toHaveCSS('border-top-width', '0px');
    await expect(cell).not.toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
  }

  await lostRace.click();
  await expect(wonRace).toHaveAttribute('aria-pressed', 'false');
  await expect(lostRace).toHaveAttribute('aria-pressed', 'true');
  await expect(board.locator('footer')).toContainText('Round 2 / Race 38');

  await page.getByRole('radio', { name: 'Recorded moods' }).click();
  await expect(lostRace).toContainText('100%');
  await expect(lostRace).toHaveAttribute('aria-pressed', 'true');
  await expect(board.locator('footer')).toContainText('Round 2 / Race 38');
  await expectReadableOdds(board);
});
