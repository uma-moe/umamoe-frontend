import { expect, test, type Page } from './fixtures/test';
import { accountId, mockAffinity, mockOwnerProfile } from './fixtures/api';

const LOOP_STORAGE_KEY = 'uma:loop-planner-state-v1';

async function mockCompanionLoopSync(
  page: Page,
  options?: { failRoster?: boolean; failProfile?: boolean }
) {
  await mockAffinity(page);
  await mockOwnerProfile(page, []);

  await page.route('**/resources/**/support-cards-db.json*', (route) =>
    route.fulfill({
      json: [
        {
          id: '30028',
          name: 'Kitasan Black',
          card_title: 'Fire at My Heels',
          rarity: 3,
          type: 'speed',
          release_date: '2026-08-01',
          isReleased_en: true
        },
        {
          id: '20010',
          name: 'Eishin Flash',
          card_title: '5:00 AM',
          rarity: 2,
          type: 'speed',
          release_date: '2025-05-01',
          isReleased_en: true
        },
        {
          id: '30010',
          name: 'Eishin Flash',
          card_title: 'Moonlit',
          rarity: 3,
          type: 'speed',
          release_date: '2026-02-01',
          isReleased_en: true
        },
        {
          id: '30189',
          name: 'Fine Motion',
          card_full_name: '[Wave of Gratitude] Fine Motion',
          rarity: 3,
          type: 'power',
          release_date: '2026-07-01',
          isReleased_en: true
        }
      ]
    })
  );

  if (options?.failRoster) {
    await page.route(`**/api/v4/companion/roster/${accountId}`, (route) =>
      route.fulfill({ status: 503, json: { error: 'Roster unavailable' } })
    );
  } else {
    await page.route(`**/api/v4/companion/roster/${accountId}`, (route) =>
      route.fulfill({
        json: [
          {
            account_id: accountId,
            support_card_id: 30028,
            limit_break: 4,
            level: 50,
            experience: 0,
            updated_at: '2026-12-07T00:00:00Z'
          },
          {
            account_id: accountId,
            support_card_id: 30010,
            limit_break: 3,
            level: 45,
            experience: 0,
            updated_at: '2026-12-07T00:00:00Z'
          },
          {
            account_id: accountId,
            support_card_id: 20010,
            limit_break: 4,
            level: 45,
            experience: 0,
            updated_at: '2026-12-07T00:00:00Z'
          }
        ]
      })
    );
  }

  const syncedVeterans = [
    {
      id: 9001,
      member_id: null,
      trained_chara_id: 99001,
      card_id: 101301,
      distance_type: 3,
      running_style: 1,
      speed: 1200,
      stamina: 900,
      power: 950,
      guts: 650,
      wiz: 1000,
      rank_score: 19200,
      factor_info_array: [
        { factor_id: 10, level: 2 },
        { factor_id: 120, level: 2 },
        { factor_id: 201600, level: 3 },
        { factor_id: 210050, level: 2 }
      ],
      inheritance: {
        blue_sparks: [102],
        pink_sparks: [1202],
        green_sparks: [],
        white_sparks: [2016003, 2100502],
        blue_stars_sum: 2,
        pink_stars_sum: 2,
        green_stars_sum: 0,
        white_stars_sum: 5
      },
      win_saddle_id_array: [16, 20],
      race_results: [1601],
      succession_chara_array: [
        {
          position_id: 10,
          card_id: 106701,
          rank: 15000,
          rarity: 4,
          talent_level: 4,
          factor_id_array: [103, 2016002]
        },
        {
          position_id: 20,
          card_id: 108801,
          rank: 14800,
          rarity: 4,
          talent_level: 4,
          factor_id_array: [1201]
        }
      ]
    },
    {
      id: 9002,
      member_id: null,
      trained_chara_id: 99002,
      card_id: 101302,
      distance_type: 2,
      running_style: 3,
      speed: 1180,
      stamina: 850,
      power: 980,
      guts: 620,
      wiz: 920,
      rank_score: 18400,
      factor_info_array: [
        { factor_id: 10, level: 3 },
        { factor_id: 110, level: 3 },
        { factor_id: 201590, level: 3 }
      ],
      inheritance: {
        blue_sparks: [103],
        pink_sparks: [1103],
        green_sparks: [],
        white_sparks: [2015903],
        blue_stars_sum: 3,
        pink_stars_sum: 3,
        green_stars_sum: 0,
        white_stars_sum: 3
      },
      win_saddle_id_array: [1],
      race_results: [101],
      succession_chara_array: []
    }
  ];

  await page.route(`**/api/v4/user/profile/${accountId}`, (route) => {
    if (options?.failProfile) {
      return route.fulfill({ status: 503, json: { error: 'Profile unavailable' } });
    }
    return route.fulfill({
      json: {
        trainer: {
          account_id: accountId,
          name: 'Loop Tester',
          follower_num: 10,
          own_follow_num: 2,
          best_team_class: 6,
          team_class: 6,
          team_evaluation_point: 100000,
          rank_score: 19200,
          comment: null
        },
        circle: null,
        circle_history: [],
        fan_history: { monthly: [], rolling: null, alltime: null },
        inheritance: null,
        support_card: null,
        team_stadium: [],
        veterans: syncedVeterans
      }
    });
  });
}

async function collectCopyHygieneViolations(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const main = document.querySelector('[data-route-id="lineage-planner"]');
    if (!main) return ['Missing [data-route-id="lineage-planner"]'];
    const text = (main as HTMLElement).innerText ?? '';
    const matches = text.match(/[—·;]/g) ?? [];
    return [...new Set(matches)];
  });
}

async function collectFeatureRoundedBorderViolations(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const excludedSelector = [
      '.ui-button',
      '.badge',
      '.segments',
      '.select-control',
      '.banner',
      '.checkbox',
      '.skill-chip',
      '.spark',
      '.tab',
      '.inspect',
      '.toast'
    ].join(',');

    const parseChannels = (value: string): [number, number, number, number] | null => {
      const match = value.match(/rgba?\(([^)]+)\)/);
      if (!match) return null;
      const parts = match[1]!
        .replace('/', ',')
        .split(/[,\s]+/)
        .filter(Boolean)
        .map(Number);
      if (parts.length < 3 || parts.slice(0, 3).some((n) => Number.isNaN(n))) return null;
      return [parts[0]!, parts[1]!, parts[2]!, parts[3] ?? 1];
    };

    const isColored = (value: string): boolean => {
      const channels = parseChannels(value);
      if (!channels || channels[3] === 0) return false;
      const [r, g, b] = channels;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      return chroma > 40;
    };

    const roots = [...document.querySelectorAll('.loop-planner-shell, .tree-canvas, .odds-panel')];
    const violations: string[] = [];

    for (const root of roots) {
      const candidates = [root, ...root.querySelectorAll('*')];
      for (const node of candidates) {
        if (!(node instanceof HTMLElement)) continue;
        if (node.closest(excludedSelector)) continue;
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const box = node.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) continue;
        const radius = parseFloat(style.borderTopLeftRadius);
        if (!Number.isFinite(radius) || radius <= 0) continue;

        const edges = [
          [style.borderTopWidth, style.borderTopStyle, style.borderTopColor],
          [style.borderRightWidth, style.borderRightStyle, style.borderRightColor],
          [style.borderBottomWidth, style.borderBottomStyle, style.borderBottomColor],
          [style.borderLeftWidth, style.borderLeftStyle, style.borderLeftColor]
        ] as const;

        for (const [width, borderStyle, color] of edges) {
          if (parseFloat(width) > 0 && borderStyle !== 'none' && isColored(color)) {
            violations.push(`${node.tagName.toLowerCase()}.${node.className}: ${color}`);
            break;
          }
        }
      }
    }

    return violations;
  });
}

test('Lineage Planner renders the classic tree directly without public loop controls or loop tool copy', async ({
  page
}) => {
  await mockAffinity(page);
  await page.goto('/tools/lineage-planner');

  await expect(page.getByRole('button', { name: 'Choose Target', exact: true })).toBeVisible();
  await expect(page.locator('.tree-canvas')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Overview', exact: true })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Target Skills', exact: true })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'GM Cards', exact: true })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Lineage & Sync', exact: true })).toHaveCount(0);
  await expect(page.locator('.loop-controls-layer')).toHaveCount(0);

  await page.goto('/tools');
  await expect(page.getByText('Plan your inheritance tree', { exact: true })).toBeVisible();
  await expect(page.getByText(/0\/6 to 6\/6 loops/)).toHaveCount(0);
});

test.describe.skip('hidden public loop planner UI', () => {
  test('Loop Planner guided overview, scenario progression, and disclosures persist cleanly', async ({
    page
  }) => {
    await mockAffinity(page);
    await page.goto('/tools/lineage-planner');

    await expect(page.getByRole('tab', { name: 'Overview', exact: true })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(page.getByRole('heading', { name: 'Next Loop Step', exact: true })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: '0/6 to 6/6 Lineage Ramp', exact: true })
    ).toBeVisible();

    await page
      .getByRole('radiogroup', { name: 'Style Goal', exact: true })
      .getByRole('radio', { name: 'Front', exact: true })
      .click();
    await expect(page.getByText('Front Runner', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Groundwork 0/6', { exact: true })).toBeVisible();
    await expect(page.getByText('Ignited Spirit WIT 0/6', { exact: true })).toBeVisible();

    await page
      .getByRole('radiogroup', { name: 'Run Mode', exact: true })
      .getByRole('radio', { name: 'Independent', exact: true })
      .click();
    await expect(page.getByText('Independent Training', { exact: true }).first()).toBeVisible();

    await page.locator('#loop-stage-select').click();
    await page.getByRole('option', { name: '5/6', exact: true }).click();
    await expect(page.getByText('5/6 Stage', { exact: true })).toBeVisible();
    await expect(page.getByText('32.2%', { exact: true })).toBeVisible();
    await expect(page.getByText('40.3%', { exact: true })).toBeVisible();
    await expect(page.getByText('64.4%', { exact: true })).toBeVisible();
    await expect(
      page.getByText('Recommended Scenario (Grand Concert)', { exact: true })
    ).toBeVisible();

    await page.locator('#loop-scenario-select').click();
    await page.getByRole('option', { name: 'Trackblazer', exact: true }).click();
    await expect(
      page.getByText('Recommended Scenario (Trackblazer)', { exact: true })
    ).toBeVisible();

    const stepCheckbox = page.getByRole('checkbox', {
      name: 'Mark 0/6 Start complete',
      exact: true
    });
    await stepCheckbox.click();
    await expect(stepCheckbox).toBeChecked();

    for (const ruleTitle of [
      'Side-grade parent switching',
      'G1 Race Rotation',
      'Uma Selection and Inbreeding',
      'Dirt Pinks and Affinity',
      'Plus vs Non-Plus Scenario Sparks',
      'Agnes Tachyon Spark Research'
    ]) {
      const summary = page.locator('summary[role="button"]', { hasText: ruleTitle }).first();
      await summary.click();
      await expect(summary).toHaveAttribute('aria-expanded', 'true');
    }
    await expect(
      page.getByRole('table', {
        name: 'Agnes Tachyon Spark Research upgrade priority',
        exact: true
      })
    ).toBeVisible();

    await page.reload();
    await expect(
      page
        .getByRole('radiogroup', { name: 'Style Goal', exact: true })
        .getByRole('radio', { name: 'Front', exact: true })
    ).toHaveAttribute('aria-checked', 'true');
    await expect(
      page
        .getByRole('radiogroup', { name: 'Run Mode', exact: true })
        .getByRole('radio', { name: 'Independent', exact: true })
    ).toHaveAttribute('aria-checked', 'true');
    await expect(
      page.getByRole('checkbox', { name: 'Mark 0/6 Start complete', exact: true })
    ).toBeChecked();

    const storedState = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!),
      LOOP_STORAGE_KEY
    );
    expect(storedState).toMatchObject({
      styleGoal: 'front',
      runMode: 'independent',
      stageMode: 'manual',
      manualStage: 5,
      selectedScenario: 'trackblazer'
    });
  });

  test('Target Skills tab supports filtering, pinning, rowDetail, columnHelp, and info disclosures', async ({
    page
  }) => {
    await mockAffinity(page);
    await page.goto('/tools/lineage-planner');

    await page.getByRole('tab', { name: 'Target Skills', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Target Loop Skills', exact: true })
    ).toBeVisible();

    await page
      .getByRole('radiogroup', { name: 'Skill view scope', exact: true })
      .getByRole('radio', { name: 'All Skills', exact: true })
      .click();

    await page.getByRole('button', { name: 'Pin Tail Held High', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Unpin Tail Held High', exact: true })
    ).toBeVisible();

    await page.locator('#loop-skill-search').fill('Early Lead');
    await expect(page.getByText('Early Lead', { exact: true }).first()).toBeVisible();
    await page.getByRole('cell', { name: 'Early Lead' }).first().click();
    await expect(page.getByText(/Gold upgrade: Buying Taking the Lead/)).toBeVisible();

    await page.locator('#loop-skill-search').fill('');
    await page.locator('#loop-skill-generic-only').click();
    await expect(page.getByText('Uma Stan', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Early Lead', { exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'About Gen. Odds', exact: true }).click();
    await expect(page.getByText(/base rate \(20% White/)).toBeVisible();
    await page.keyboard.press('Escape');

    const noteSummary = page
      .locator('summary[role="button"]', { hasText: 'Future anniversary roadmap shifts' })
      .first();
    await noteSummary.click();
    await expect(noteSummary).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText(/1.5 Anni adds new dirt races/)).toBeVisible();
  });

  test('GM Cards tab displays all 102 cards, filters cleanly, and supports companion roster and 503 fallback', async ({
    page
  }) => {
    await mockCompanionLoopSync(page);
    await page.goto('/tools/lineage-planner');

    await page.getByRole('tab', { name: 'GM Cards', exact: true }).click();
    await expect(page.getByText('102 / 102 Cards', { exact: true })).toBeVisible();
    await expect(page.getByText(/Owned Matches/)).toBeVisible();

    await page
      .getByRole('radiogroup', { name: 'Card type', exact: true })
      .getByRole('radio', { name: 'Speed', exact: true })
      .click();
    await expect(page.getByText('35 / 102 Cards', { exact: true })).toBeVisible();

    await page
      .getByRole('radiogroup', { name: 'Limit break', exact: true })
      .getByRole('radio', { name: 'MLB', exact: true })
      .click();

    await page.locator('#gm-card-spec').click();
    await page.getByRole('option', { name: 'Generic', exact: true }).click();
    await expect(page.getByText('Kitasan Black', { exact: true }).first()).toBeVisible();

    await page.locator('#gm-card-only-owned').click();
    await expect(page.getByText('1 / 102 Cards', { exact: true })).toBeVisible();

    await page
      .getByRole('cell', { name: /Kitasan Black/ })
      .first()
      .click();
    await expect(page.getByText('Exact LB Owned', { exact: true })).toBeVisible();
    await expect(
      page.locator('.loop-detail-panel').getByText('Speed', { exact: true })
    ).toBeVisible();

    await page.locator('#gm-card-only-owned').click();
    await page
      .getByRole('radiogroup', { name: 'Card type', exact: true })
      .getByRole('radio', { name: 'All', exact: true })
      .click();
    await page
      .getByRole('radiogroup', { name: 'Limit break', exact: true })
      .getByRole('radio', { name: 'All LBs', exact: true })
      .click();
    await page.locator('#gm-card-spec').click();
    await page.getByRole('option', { name: 'All Specializations', exact: true }).click();
    await page.locator('#gm-card-search').fill('Haru Urara');
    await expect(page.getByText('1 / 102 Cards', { exact: true })).toBeVisible();

    await mockCompanionLoopSync(page, { failRoster: true, failProfile: true });
    await page.goto('/tools/lineage-planner');
    await page.getByRole('tab', { name: 'GM Cards', exact: true }).click();
    await expect(page.getByText('Support roster sync unavailable', { exact: true })).toBeVisible();
    await expect(page.getByText('102 / 102 Cards', { exact: true })).toBeVisible();
    await expect(page.locator('#gm-card-only-owned')).toBeDisabled();
  });

  test('Lineage & Sync tab scores synced veterans, places into tree, updates Overview coverage, and warns on conflicts', async ({
    page
  }) => {
    await mockCompanionLoopSync(page);
    await page.goto('/tools/lineage-planner');

    await page
      .getByRole('radiogroup', { name: 'Style Goal', exact: true })
      .getByRole('radio', { name: 'Front', exact: true })
      .click();

    await page.getByRole('tab', { name: 'Lineage & Sync', exact: true }).click();
    await expect(page.getByText('Synced Account', { exact: true })).toBeVisible();
    await expect(page.getByText('2 Veterans', { exact: true })).toBeVisible();
    await expect(page.getByText('3 Support Cards', { exact: true })).toBeVisible();
    await expect(page.getByText('Tachyon Candidate', { exact: true })).toBeVisible();
    await expect(page.getByText(/Dirt Pink 3★/)).toBeVisible();

    const firstVeteranRow = page.locator('.loop-veteran-row').first();
    await firstVeteranRow.getByRole('button', { name: 'P1', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Change Parent 1: Mejiro McQueen', exact: true })
    ).toBeVisible();

    await page
      .locator('.loop-veteran-row')
      .nth(1)
      .getByRole('button', { name: 'P2', exact: true })
      .click();
    await expect(
      page.getByText('This slot cannot use the same character as a conflicting slot.', {
        exact: true
      })
    ).toBeVisible();

    await page.getByRole('tab', { name: 'Overview', exact: true }).click();
    await expect(page.getByText('Groundwork 2/6', { exact: true })).toBeVisible();
    await expect(page.getByText('Ignited Spirit WIT 1/6', { exact: true })).toBeVisible();
    await expect(page.getByText(/Active \(3★ on 2 slots\)/)).toBeVisible();
  });

  test('Loop Planner header and Companion Sync dropdowns open above lower cards without pointer interception', async ({
    page
  }) => {
    await mockCompanionLoopSync(page);

    for (const width of [1536, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/tools/lineage-planner');

      await page.locator('#loop-stage-select').click();
      await page.getByRole('option', { name: '4/6', exact: true }).click();
      await expect(page.getByText('4/6 Stage', { exact: true })).toBeVisible();

      await page.locator('#loop-stage-select').click();
      await page.getByRole('option', { name: '6/6', exact: true }).click();
      await expect(page.getByText('6/6 Stage', { exact: true })).toBeVisible();

      await page.locator('#loop-scenario-select').click();
      await page.getByRole('option', { name: 'Grand Concert', exact: true }).click();
      await expect(
        page.getByText('Recommended Scenario (Grand Concert)', { exact: true })
      ).toBeVisible();

      await page.locator('#loop-scenario-select').click();
      await page.getByRole('option', { name: 'Trackblazer', exact: true }).click();
      await expect(
        page.getByText('Recommended Scenario (Trackblazer)', { exact: true })
      ).toBeVisible();

      await page.getByRole('tab', { name: 'Lineage & Sync', exact: true }).click();
      await expect(page.locator('.loop-veteran-row').first()).toBeVisible();
      await page.locator('#loop-veteran-sort').click();
      await page.getByRole('option', { name: 'Most White Copies', exact: true }).click();
      await expect(page.locator('#loop-veteran-sort')).toContainText('Most White Copies');
    }
  });

  test('Loop Planner satisfies responsive layout, DataTable pinning, border, and copy hygiene checks in dark and light themes', async ({
    page
  }) => {
    await mockCompanionLoopSync(page);
    await page.goto('/tools/lineage-planner');

    for (const theme of ['dark', 'light'] as const) {
      if (theme === 'light') {
        await page.getByRole('button', { name: 'Toggle theme', exact: true }).click();
      }

      for (const width of [1536, 390, 320]) {
        await page.setViewportSize({ width, height: 844 });

        for (const tabName of ['Overview', 'Target Skills', 'GM Cards', 'Lineage & Sync']) {
          await page.getByRole('tab', { name: tabName, exact: true }).click();

          expect(
            await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
            `${theme} ${width}px ${tabName} overflow`
          ).toBe(true);

          expect(
            await collectCopyHygieneViolations(page),
            `${theme} ${width}px ${tabName} copy hygiene`
          ).toEqual([]);

          expect(
            await collectFeatureRoundedBorderViolations(page),
            `${theme} ${width}px ${tabName} rounded borders`
          ).toEqual([]);

          if (tabName === 'Target Skills' || tabName === 'GM Cards') {
            const tableMetrics = await page
              .locator('.loop-table-region .table-wrap')
              .evaluate((wrap) => {
                const firstRow = wrap.querySelector('tbody tr.interactive') as HTMLElement | null;
                const firstCell = firstRow?.querySelector('td:first-child') as HTMLElement | null;
                const labelSpan =
                  (firstCell?.querySelector(
                    '.loop-pinned-text, .skill-name'
                  ) as HTMLElement | null) ?? firstCell;
                const range = document.createRange();
                if (labelSpan) range.selectNodeContents(labelSpan);
                const distinctTops = new Set(
                  [...range.getClientRects()].map((rect) => Math.round(rect.top))
                );
                return {
                  wrapWidth: wrap.clientWidth,
                  cellWidth: firstCell?.offsetWidth ?? 0,
                  whiteSpace: firstCell ? getComputedStyle(firstCell).whiteSpace : '',
                  rowHeight: firstRow?.getBoundingClientRect().height ?? 0,
                  lineCount: distinctTops.size
                };
              });

            expect(tableMetrics.rowHeight, `${tabName} row height`).toBeLessThanOrEqual(60);
            expect(tableMetrics.lineCount, `${tabName} single line`).toBeLessThanOrEqual(1);
            if (width <= 767) {
              expect(tableMetrics.whiteSpace).toBe('nowrap');
              expect(tableMetrics.cellWidth).toBeLessThanOrEqual(tableMetrics.wrapWidth * 0.45);
            }
          }
        }
      }
    }
  });
});
