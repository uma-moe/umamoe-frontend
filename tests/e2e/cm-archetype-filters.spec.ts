import { test, expect } from './fixtures/test';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { matchesTeam } from '../../src/pages/competitive/hakuraku-query';
import { lowerBoundBin } from '../../src/pages/competitive/champions-meeting/archetypes/field-range';
import type {
  Performer,
  Requirement,
  TeamDistributionResponse
} from '../../src/pages/competitive/hakuraku-types';

const fixture = JSON.parse(
  gunzipSync(readFileSync('tests/e2e/fixtures/hakuraku-cm.json.gz')).toString()
);

function buildDistribution(snapshotId: string, teams: Performer[]): TeamDistributionResponse {
  const buckets = new Map<
    number,
    { index: number; count: number; observedMin: number; observedMax: number }
  >();
  const lowers: number[] = [];

  for (const team of teams) {
    const lb = team.ci[0];
    const rate = team.n > 0 ? team.wins / team.n : 0;
    lowers.push(lb);

    const index = lowerBoundBin(lb);
    const existing = buckets.get(index) ?? {
      index,
      count: 0,
      observedMin: rate,
      observedMax: rate
    };
    existing.count += 1;
    existing.observedMin = Math.min(existing.observedMin, rate);
    existing.observedMax = Math.max(existing.observedMax, rate);
    buckets.set(index, existing);
  }

  lowers.sort((a, b) => a - b);
  const quantile = (q: number) => {
    if (!lowers.length) return null;
    const position = (lowers.length - 1) * q;
    const lo = Math.floor(position);
    const hi = Math.ceil(position);
    const frac = position - lo;
    return lowers[lo]! * (1 - frac) + lowers[hi]! * frac;
  };
  const percentiles = lowers.length
    ? Array.from({ length: 101 }, (_, p) => quantile(p / 100)!)
    : null;

  return {
    snapshotId,
    totalTeams: teams.length,
    median: quantile(0.5),
    topDecile: quantile(0.9),
    percentiles,
    bins: [...buckets.values()].sort((a, b) => a.index - b.index)
  };
}

// Spread fixture teams cleanly across lower-bound bins so range dragging filters distinct subsets.
const sampleTeams: Performer[] = (fixture.teams.teams as Performer[]).map((team, index) => {
  const lower = Math.max(0.05, Math.min(0.88, 0.85 - index * 0.055));
  const rate = Math.min(0.95, lower + 0.06);
  const n = 1000;
  const wins = Math.round(rate * n);
  const oldWins = team.wins || 1;
  const memberWins = team.memberWins.map((count) => Math.round((count / oldWins) * wins));
  const baseSp = 4600 - index * 140;
  return {
    ...team,
    members: team.members.map((member, memberIndex) => ({
      ...member,
      skillPoints: member.skillPoints ?? Math.max(2000, baseSp - memberIndex * 120)
    })),
    n,
    wins,
    memberWins,
    ci: [lower, Math.min(0.99, rate + 0.05)]
  };
});

const firstMember = sampleTeams[0]!.members[0]!;
const firstSkillId = firstMember.skills?.[0]?.[0] ?? 100021;
const secondSkillId = firstMember.skills?.[1]?.[0] ?? 200132;
const firstSupportId = firstMember.deck?.[0]?.id ?? 30014;
const firstSupportLb = firstMember.deck?.[0]?.lb ?? 4;

test.describe('CM Data archetype filters and Matching field drag', () => {
  let teamRequests: { slots: Requirement[]; offset: number; limit: number; sort: string }[] = [];
  let distributionSlots: Requirement[] = [];

  test.beforeEach(async ({ page }) => {
    teamRequests = [];
    distributionSlots = [];

    await page.route('**/resources/**/skills.json*', (route) =>
      route.fulfill({
        json: [
          {
            skill_id: firstSkillId,
            name: 'Anchor Unique',
            rarity: 4,
            icon: 'utx_ico_skill_20011',
            unique: true
          },
          {
            skill_id: secondSkillId,
            name: 'Swinging Maestro',
            rarity: 2,
            icon: 'utx_ico_skill_20021'
          },
          {
            skill_id: 910071,
            name: 'Angling and Scheming',
            rarity: 4,
            icon: 'utx_ico_skill_20011',
            inherited: true
          }
        ]
      })
    );

    await page.route('**/resources/**/simulator_skills.json*', (route) =>
      route.fulfill({
        json: {
          skills: [{ skill_id: firstSkillId }, { skill_id: secondSkillId }, { skill_id: 910071 }]
        }
      })
    );

    await page.route('**/resources/**/support-cards-db.json*', (route) =>
      route.fulfill({
        json: [
          {
            id: String(firstSupportId),
            character_name: 'Kitasan Black',
            card_title: 'Fire at My Heels',
            rarity: 3,
            type: 'speed',
            release_date: '2025-07-16',
            isReleased_en: true
          },
          {
            id: '30028',
            character_name: 'Super Creek',
            card_title: 'Piece of Mind',
            rarity: 3,
            type: 'stamina',
            release_date: '2025-06-26',
            isReleased_en: true
          }
        ]
      })
    );

    await page.route('https://uma.moe/api/simdata/**', async (route) => {
      const url = new URL(route.request().url());
      const id = url.pathname.split('/snapshots/')[1]?.split('/')[0] ?? fixture.summary.snapshotId;

      if (url.pathname.endsWith('/manifest')) {
        await route.fulfill({
          json: fixture.manifest,
          headers: { 'access-control-allow-origin': '*' }
        });
        return;
      }

      if (url.pathname.endsWith('/summary')) {
        await route.fulfill({
          json: { ...fixture.summary, snapshotId: id },
          headers: { 'access-control-allow-origin': '*' }
        });
        return;
      }

      if (url.pathname.endsWith('/team-distribution')) {
        const slots = JSON.parse(url.searchParams.get('slots') ?? '[]') as Requirement[];
        distributionSlots = slots;
        const matching = sampleTeams.filter((team) => matchesTeam(team.members, slots));
        await route.fulfill({
          json: buildDistribution(id, matching),
          headers: { 'access-control-allow-origin': '*' }
        });
        return;
      }

      if (url.pathname.endsWith('/teams')) {
        const slots = JSON.parse(url.searchParams.get('slots') ?? '[]') as Requirement[];
        const offset = Number(url.searchParams.get('offset') ?? '0');
        const limit = Number(url.searchParams.get('limit') ?? '30');
        const sort = url.searchParams.get('sort') ?? 'lower';
        teamRequests.push({ slots, offset, limit, sort });

        const matching = sampleTeams
          .filter((team) => matchesTeam(team.members, slots))
          .sort((a, b) => (sort === 'rate' ? b.wins / b.n - a.wins / a.n : b.ci[0] - a.ci[0]));

        const unique = [...new Map(matching.map((team) => [team.owner.id, team])).values()];
        const pool = url.searchParams.get('players') === 'unique' ? unique : matching;

        await route.fulfill({
          json: {
            snapshotId: id,
            teams: pool.slice(offset, offset + limit),
            totalOwners: unique.length,
            totalTeams: matching.length
          },
          headers: { 'access-control-allow-origin': '*' }
        });
        return;
      }

      throw new Error('Unexpected CM request ' + url);
    });
  });

  test('filters runners by stats, aptitudes, learned skills, support cards, and detail exclusions', async ({
    page
  }, info) => {
    await page.goto('/competitive/cm-data?tab=archetypes');
    await expect(page.locator('.loaded-count')).toContainText(
      `${sampleTeams.length} of ${sampleTeams.length} teams loaded`
    );

    // Lineup filters start collapsed on narrow phones; open them before interacting.
    const lineupToggle = page.getByRole('button', { name: 'Lineup filters', exact: true });
    if ((await lineupToggle.getAttribute('aria-expanded')) === 'false') {
      await lineupToggle.click();
    }

    // Cancel clears stale Combobox search text when reopening the dialog for another runner.
    await page.getByRole('button', { name: 'Runner 2 details', exact: true }).click();
    const runner2Dialog = page.getByRole('dialog', { name: 'Runner 2 details', exact: true });
    await expect(runner2Dialog).toBeVisible();
    const runner2SkillSearch = runner2Dialog.getByRole('combobox', {
      name: 'Search learned skill',
      exact: true
    });
    const runner2SupportSearch = runner2Dialog.getByRole('combobox', {
      name: 'Search support card',
      exact: true
    });
    await runner2SkillSearch.click();
    await runner2SkillSearch.fill('Swinging');
    await runner2SupportSearch.click();
    await runner2SupportSearch.fill('Kitasan');
    await runner2Dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(runner2Dialog).not.toBeVisible();

    await page.getByRole('button', { name: 'Runner 3 details', exact: true }).click();
    const runner3Dialog = page.getByRole('dialog', { name: 'Runner 3 details', exact: true });
    await expect(runner3Dialog).toBeVisible();
    await expect(
      runner3Dialog.getByRole('combobox', { name: 'Search learned skill', exact: true })
    ).toHaveValue('');
    await expect(
      runner3Dialog.getByRole('combobox', { name: 'Search support card', exact: true })
    ).toHaveValue('');
    await runner3Dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(runner3Dialog).not.toBeVisible();

    // Open Runner 1 details dialog.
    await page.getByRole('button', { name: 'Runner 1 details', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Runner 1 details', exact: true });
    await expect(dialog).toBeVisible();

    // Verify no horizontal overflow inside the dialog on both desktop and mobile.
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);

    // Validate min > max error, aria-invalid linkage, and inline clearing.
    const speedMin = dialog.getByLabel('Speed minimum', { exact: true });
    const speedMax = dialog.getByLabel('Speed maximum', { exact: true });
    await speedMin.fill('500');
    await speedMax.fill('abc');
    await dialog.getByRole('button', { name: 'Apply filters', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText('Use a whole number.');
    await expect(speedMax).toHaveAttribute('aria-invalid', 'true');
    await expect(speedMax).toBeFocused();
    await expect(speedMin).not.toHaveAttribute('aria-invalid', 'true');

    await speedMin.fill('1800');
    await speedMax.fill('900');
    await dialog.getByRole('button', { name: 'Apply filters', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText('Min cannot exceed Max.');
    await expect(speedMin).toHaveAttribute('aria-invalid', 'true');
    await expect(speedMax).toHaveAttribute('aria-invalid', 'true');
    await expect(dialog).toBeVisible();

    await speedMin.fill('500');
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    await speedMax.fill('1900');

    // Set Surface aptitude At least A.
    await dialog.getByRole('combobox', { name: 'Surface aptitude grade', exact: true }).click();
    await dialog
      .getByRole('listbox', { name: 'Surface aptitude grade', exact: true })
      .getByRole('option', { name: 'A', exact: true })
      .click();

    // Pick a learned skill.
    const skillSearch = dialog.getByRole('combobox', { name: 'Search learned skill', exact: true });
    await skillSearch.click();
    await skillSearch.fill('Swinging Maestro');
    await page.getByRole('option', { name: 'Swinging Maestro', exact: true }).click();
    await expect(dialog.getByRole('list', { name: 'Selected learned skills' })).toContainText(
      'Swinging Maestro'
    );

    // Pick a support card and set its LB.
    const supportSearch = dialog.getByRole('combobox', {
      name: 'Search support card',
      exact: true
    });
    await supportSearch.click();
    await supportSearch.fill('Kitasan Black');
    await page.getByRole('option', { name: /Kitasan Black/ }).click();
    await expect(dialog.getByRole('list', { name: 'Selected support cards' })).toContainText(
      'Kitasan Black'
    );

    await dialog
      .getByRole('combobox', { name: 'Limit break for Kitasan Black', exact: true })
      .click();
    await dialog
      .getByRole('listbox', { name: 'Limit break for Kitasan Black', exact: true })
      .getByRole('option', {
        name: firstSupportLb === 4 ? 'MLB' : `${firstSupportLb}LB`,
        exact: true
      })
      .click();

    // Every action control in the picked support row shares one height.
    const supportRowHeights = await dialog
      .getByRole('list', { name: 'Selected support cards' })
      .locator('.picked-actions > *')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
    expect(Math.max(...supportRowHeights) - Math.min(...supportRowHeights)).toBeLessThanOrEqual(1);

    await dialog.screenshot({ path: info.outputPath('cm-slot-details-dialog.png') });
    await dialog.getByRole('button', { name: 'Apply filters', exact: true }).click();
    await expect(dialog).not.toBeVisible();

    // Verify wire payload sent to both /teams and /team-distribution.
    await expect
      .poll(() => teamRequests.at(-1)?.slots[0]?.details)
      .toEqual([
        { kind: 'number', field: 'speed', min: 500, max: 1900 },
        { kind: 'aptitude', field: 'surface', mode: 'atLeast', grade: 7 },
        { kind: 'skill', id: secondSkillId },
        { kind: 'support', id: firstSupportId, lb: firstSupportLb }
      ]);
    expect(distributionSlots[0]?.details).toEqual(teamRequests.at(-1)?.slots[0]?.details);

    // Verify detail chips render under Runner 1 and URL persists details.
    const chips = page.getByRole('list', { name: 'Runner 1 build filters', exact: true });
    await expect(chips).toContainText('Speed 500-1,900');
    await expect(chips).toContainText('Surface >= A');
    await expect(chips).toContainText('Swinging Maestro');
    await expect(chips).toContainText('Kitasan Black');
    expect(new URL(page.url()).searchParams.get('details')).toBeTruthy();

    // Matching field panel stays anchored at its bottom without orphan whitespace as filter height grows.
    if (info.project.name === 'chromium') {
      await expect
        .poll(async () =>
          page.locator('.field-panel').evaluate((panel) => {
            const help = panel.querySelector('.field-help')!.getBoundingClientRect();
            return panel.getBoundingClientRect().bottom - help.bottom;
          })
        )
        .toBeLessThan(16);
    }

    // Removing one chip updates the request directly.
    await page.getByRole('button', { name: /Remove Runner 1 filter Surface >= A/ }).click();
    await expect.poll(() => teamRequests.at(-1)?.slots[0]?.details?.length).toBe(3);

    // Reload preserves details from the URL.
    await page.reload();
    await expect(
      page.getByRole('list', { name: 'Runner 1 build filters', exact: true })
    ).toContainText('Speed 500-1,900');

    // Add a detail-based exclusion via Advanced filters (Enter in stat input submits the dialog).
    await page.getByRole('button', { name: 'Advanced filters', exact: true }).click();
    await page.getByRole('button', { name: 'Exclusion details', exact: true }).click();
    const excludeDialog = page.getByRole('dialog', { name: 'Exclusion details', exact: true });
    const witMin = excludeDialog.getByLabel('Wit minimum', { exact: true });
    await witMin.fill('1100');
    await witMin.press('Enter');
    await expect(excludeDialog).not.toBeVisible();
    await page.getByRole('button', { name: 'Add exclusion', exact: true }).click();

    await expect
      .poll(() =>
        teamRequests
          .at(-1)
          ?.slots.some(
            (slot) =>
              slot.exclude &&
              slot.details?.some((d) => d.kind === 'number' && d.field === 'wit' && d.min === 1100)
          )
      )
      .toBe(true);

    // Duplicate detail exclusions are rejected.
    await page.getByRole('button', { name: 'Exclusion details', exact: true }).click();
    const duplicateDialog = page.getByRole('dialog', { name: 'Exclusion details', exact: true });
    await duplicateDialog.getByLabel('Wit minimum', { exact: true }).fill('1100');
    await duplicateDialog.getByRole('button', { name: 'Apply filters', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Add exclusion', exact: true })).toBeDisabled();
    await expect(page.locator('.rule-preview')).toContainText('This choice is already applied.');

    // Reset clears all runner details and exclusions.
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(page.getByRole('list', { name: 'Runner 1 build filters' })).toHaveCount(0);
    await expect
      .poll(() => teamRequests.at(-1)?.slots.every((slot) => !slot.details?.length))
      .toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize()!.width
    );
  });

  test('drags Matching field handles and pan band to adjust stats and filter captured teams', async ({
    page
  }, info) => {
    await page.goto('/competitive/cm-data?tab=archetypes');
    await expect(page.locator('.loaded-count')).toContainText(
      `${sampleTeams.length} of ${sampleTeams.length} teams loaded`
    );

    const fieldPanel = page.locator('.field-panel');
    await expect(fieldPanel.locator('.chart-host svg')).toBeVisible();

    // Matching field title must stay on one line on both desktop and phones.
    const titleBox = await fieldPanel.locator('#cm-team-distribution-title').boundingBox();
    expect(titleBox?.height ?? 99).toBeLessThan(26);
    const startHandle = fieldPanel.getByRole('slider', {
      name: 'Matching field win-rate range start',
      exact: true
    });
    const endHandle = fieldPanel.getByRole('slider', {
      name: 'Matching field win-rate range end',
      exact: true
    });

    await expect(startHandle).toHaveAttribute('aria-valuenow', '0');
    await expect(endHandle).toHaveAttribute('aria-valuenow', '33');

    const overlayBox = await fieldPanel.locator('.field-range-overlay').boundingBox();
    const startBox = await startHandle.boundingBox();
    expect(overlayBox).not.toBeNull();
    expect(startBox).not.toBeNull();

    const requestsBeforeDrag = teamRequests.length;

    // Drag start handle to ~45% across multiple move steps.
    await page.mouse.move(startBox!.x + startBox!.width / 2, startBox!.y + startBox!.height / 2);
    await page.mouse.down();
    for (const fraction of [0.15, 0.25, 0.35, 0.45]) {
      await page.mouse.move(
        overlayBox!.x + overlayBox!.width * fraction,
        overlayBox!.y + overlayBox!.height / 2
      );
    }

    // Stats update live while dragging, without spamming /teams requests before pointer release.
    await expect(fieldPanel.locator('.field-stats')).toContainText('Teams in range');
    await expect(fieldPanel.locator('.field-stats')).toContainText('Share of field');
    await expect(fieldPanel.locator('.field-stats')).toContainText('Observed wins');
    expect(teamRequests.length).toBe(requestsBeforeDrag);

    // Active drag readout stays inside the bottom of the plot, clear of "Equal teams at 33.3%" and the grip,
    // and the overlay bottom aligns tightly with the ECharts x-axis line.
    const startReadout = startHandle.locator('.handle-readout');
    const startGrip = startHandle.locator('.handle-grip');
    await expect(startReadout).toHaveCSS('opacity', '1');
    const activeReadoutBox = await startReadout.boundingBox();
    const activeGripBox = await startGrip.boundingBox();
    expect(activeReadoutBox).not.toBeNull();
    expect(activeGripBox).not.toBeNull();
    expect(activeReadoutBox!.y).toBeGreaterThanOrEqual(overlayBox!.y + overlayBox!.height * 0.5);
    expect(activeReadoutBox!.y).toBeGreaterThanOrEqual(
      activeGripBox!.y + activeGripBox!.height - 1
    );
    expect(activeReadoutBox!.y + activeReadoutBox!.height).toBeLessThanOrEqual(
      overlayBox!.y + overlayBox!.height + 1
    );
    const inlineBottomDelta = await fieldPanel.evaluate((panel) => {
      const overlay = panel.querySelector('.field-range-overlay')!.getBoundingClientRect();
      const svg = panel.querySelector('.chart-host svg')!;
      const svgRect = svg.getBoundingClientRect();
      const axis = [...svg.querySelectorAll('path')]
        .map((path) => ({
          stroke: path.getAttribute('stroke'),
          rect: path.getBoundingClientRect()
        }))
        .find(
          (entry) =>
            entry.stroke &&
            entry.stroke !== 'none' &&
            entry.rect.height < 2 &&
            entry.rect.width > svgRect.width * 0.5 &&
            entry.rect.bottom < svgRect.bottom - 10 &&
            entry.rect.bottom > svgRect.bottom - 60
        );
      return axis ? Math.abs(overlay.bottom - axis.rect.top) : 99;
    });
    expect(inlineBottomDelta).toBeLessThanOrEqual(2);
    await fieldPanel.screenshot({ path: info.outputPath('cm-matching-field-active-drag.png') });

    await page.mouse.up();

    // Pointer release keeps DOM focus for immediate keyboard use without any lingering readout or focus ring.
    await expect(startHandle).toBeFocused();
    await expect(startReadout).toHaveCSS('opacity', '0');
    await expect(startHandle).toHaveCSS('box-shadow', 'none');
    await expect(startHandle).toHaveCSS('outline-style', 'none');
    const postDragGripShadow = await startGrip.evaluate((el) => getComputedStyle(el).boxShadow);
    expect(postDragGripShadow).not.toContain('4px');

    // Exactly one /teams request commits on release, narrowing the displayed captured teams.
    await expect.poll(() => teamRequests.length).toBe(requestsBeforeDrag + 1);
    const narrowedStart = Number(await startHandle.getAttribute('aria-valuenow'));
    expect(narrowedStart).toBeGreaterThanOrEqual(12);

    const expectedCount = sampleTeams.filter(
      (team) => lowerBoundBin(team.ci[0]) >= narrowedStart
    ).length;
    await expect(page.locator('.loaded-count')).toContainText(
      `${expectedCount} of ${expectedCount} teams loaded`
    );

    // Reset and Expand controls in Matching field and Reset in Lineup filters share the same height.
    const fieldHeaderButtonHeights = await fieldPanel
      .locator('.chart-tools .ui-button')
      .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height));
    expect(fieldHeaderButtonHeights).toHaveLength(2);
    expect(
      Math.max(...fieldHeaderButtonHeights) - Math.min(...fieldHeaderButtonHeights)
    ).toBeLessThanOrEqual(1);
    const filterResetHeight = await page
      .locator('.filter-heading')
      .getByRole('button', { name: 'Reset', exact: true })
      .evaluate((button) => button.getBoundingClientRect().height);
    expect(Math.abs(filterResetHeight - fieldHeaderButtonHeights[0]!)).toBeLessThanOrEqual(1);

    await page.screenshot({ path: info.outputPath('cm-matching-field-dragged.png') });

    // Drag end handle left to narrow the upper edge, then pan the window with the top band.
    const endBox = await endHandle.boundingBox();
    await page.mouse.move(endBox!.x + endBox!.width / 2, endBox!.y + endBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      overlayBox!.x + overlayBox!.width * 0.72,
      overlayBox!.y + overlayBox!.height / 2
    );
    await page.mouse.up();

    const narrowedEnd = Number(await endHandle.getAttribute('aria-valuenow'));
    expect(narrowedEnd).toBeLessThan(33);
    const spanBeforePan = narrowedEnd - narrowedStart;

    const band = fieldPanel.locator('.field-range-band');
    await expect(band).toBeVisible();
    const bandBox = await band.boundingBox();
    await page.mouse.move(bandBox!.x + bandBox!.width / 2, bandBox!.y + bandBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      bandBox!.x + bandBox!.width / 2 - overlayBox!.width * 0.15,
      bandBox!.y + bandBox!.height / 2
    );
    await page.mouse.up();

    const pannedStart = Number(await startHandle.getAttribute('aria-valuenow'));
    const pannedEnd = Number(await endHandle.getAttribute('aria-valuenow'));
    expect(pannedStart).toBeLessThan(narrowedStart);
    expect(pannedEnd - pannedStart).toBe(spanBeforePan);

    // Virtual list indices stay 0-based even when the jumped team rank starts past #1.
    await expect(page.locator('.team-row').first()).toHaveAttribute('data-virtual-index', '0');

    // Touch pointer drag on the start handle updates the range cleanly.
    const touchTargetX = overlayBox!.x + overlayBox!.width * 0.2;
    const touchTargetY = overlayBox!.y + overlayBox!.height / 2;
    await startHandle.evaluate(
      (el, { x, y }) => {
        const rect = el.getBoundingClientRect();
        el.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            cancelable: true,
            pointerId: 42,
            pointerType: 'touch',
            button: 0,
            clientX: rect.left + rect.width / 2,
            clientY: rect.top + rect.height / 2
          })
        );
        window.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            pointerId: 42,
            pointerType: 'touch',
            button: 0,
            clientX: x,
            clientY: y
          })
        );
        window.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            pointerId: 42,
            pointerType: 'touch',
            button: 0,
            clientX: x,
            clientY: y
          })
        );
      },
      { x: touchTargetX, y: touchTargetY }
    );
    const touchStart = Number(await startHandle.getAttribute('aria-valuenow'));
    expect(touchStart).toBeGreaterThanOrEqual(5);
    expect(touchStart).toBeLessThanOrEqual(9);
    await expect(startReadout).toHaveCSS('opacity', '0');
    await expect(startHandle).toHaveCSS('box-shadow', 'none');

    // Non-navigation keys like Control do not flash the focus ring or readout from pointer focus.
    await page.keyboard.press('Control');
    await expect(startReadout).toHaveCSS('opacity', '0');

    // Immediate keyboard arrow nudge works from pointer-retained focus and reveals a non-overlapping readout.
    await page.keyboard.press('ArrowRight');
    await expect(startHandle).toHaveAttribute('aria-valuenow', String(touchStart + 1));
    await expect(startReadout).toHaveCSS('opacity', '1');
    await expect(startHandle).toHaveCSS('box-shadow', 'none');
    const keyboardReadoutBox = await startReadout.boundingBox();
    expect(keyboardReadoutBox).not.toBeNull();
    expect(keyboardReadoutBox!.y).toBeGreaterThanOrEqual(overlayBox!.y + overlayBox!.height * 0.5);

    // Narrow 2-bin range hides the band grip pill so it cannot overflow past the handles.
    const currentEnd = Number(await endHandle.getAttribute('aria-valuenow'));
    await endHandle.focus();
    const targetNarrowEnd = Math.min(currentEnd, touchStart + 3);
    for (let step = currentEnd; step > targetNarrowEnd; step--) {
      await page.keyboard.press('ArrowLeft');
    }
    await expect(endHandle).toHaveAttribute('aria-valuenow', String(targetNarrowEnd));
    await expect(fieldPanel.locator('.band-grip')).toHaveCount(0);

    // Re-drag start handle and press Escape: resets quietly without flashing a lingering readout.
    const freshStartBox = await startHandle.boundingBox();
    await page.mouse.move(
      freshStartBox!.x + freshStartBox!.width / 2,
      freshStartBox!.y + freshStartBox!.height / 2
    );
    await page.mouse.down();
    await page.mouse.move(
      overlayBox!.x + overlayBox!.width * 0.3,
      overlayBox!.y + overlayBox!.height / 2
    );
    await page.mouse.up();
    await expect(startReadout).toHaveCSS('opacity', '0');

    await page.keyboard.press('Escape');
    await expect(startHandle).toHaveAttribute('aria-valuenow', '0');
    await expect(endHandle).toHaveAttribute('aria-valuenow', '33');
    await expect(startReadout).toHaveCSS('opacity', '0');
    await expect(page.locator('.loaded-count')).toContainText(
      `${sampleTeams.length} of ${sampleTeams.length} teams loaded`
    );

    // Desktop direct bar sweep selects a range across the plot area.
    if (info.project.name === 'chromium') {
      const requestsBeforeSweep = teamRequests.length;
      await page.mouse.move(
        overlayBox!.x + overlayBox!.width * 0.25,
        overlayBox!.y + overlayBox!.height * 0.5
      );
      await page.mouse.down();
      await page.mouse.move(
        overlayBox!.x + overlayBox!.width * 0.65,
        overlayBox!.y + overlayBox!.height * 0.5
      );
      await page.mouse.up();

      await expect.poll(() => teamRequests.length).toBe(requestsBeforeSweep + 1);
      expect(Number(await startHandle.getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(7);
      expect(Number(await endHandle.getAttribute('aria-valuenow'))).toBeLessThanOrEqual(23);
      await fieldPanel
        .getByRole('button', { name: 'Reset Matching field range', exact: true })
        .click();
    }

    // Expanded Matching field dialog also supports dragging handles and resetting.
    await page.getByRole('button', { name: 'Expand Matching field', exact: true }).click();
    const expandedDialog = page.getByRole('dialog', { name: 'Matching field', exact: true });
    await expect(expandedDialog).toBeVisible();
    const expandedStart = expandedDialog.getByRole('slider', {
      name: 'Matching field win-rate range start',
      exact: true
    });
    const expandedOverlayBox = await expandedDialog.locator('.field-range-overlay').boundingBox();
    await expandedStart.focus();
    await page.keyboard.press('Shift+ArrowRight');
    await expect(expandedStart).toHaveAttribute('aria-valuenow', '5');
    const expandedReadout = expandedStart.locator('.handle-readout');
    await expect(expandedReadout).toHaveCSS('opacity', '1');
    await expect(expandedStart).toHaveCSS('box-shadow', 'none');
    const expandedReadoutBox = await expandedReadout.boundingBox();
    expect(expandedOverlayBox).not.toBeNull();
    expect(expandedReadoutBox).not.toBeNull();
    expect(expandedReadoutBox!.y).toBeGreaterThanOrEqual(
      expandedOverlayBox!.y + expandedOverlayBox!.height * 0.5
    );
    // Expanded stats (including Observed wins range) and Reset range button fit without clipping or wrapping.
    const expandedDialogBox = await expandedDialog.boundingBox();
    const expandedObservedBox = await expandedDialog
      .locator('.field-stats dd.stat-range')
      .boundingBox();
    const expandedResetBox = await expandedDialog
      .getByRole('button', { name: 'Reset Matching field range', exact: true })
      .boundingBox();
    expect(expandedDialogBox).not.toBeNull();
    expect(expandedObservedBox).not.toBeNull();
    expect(expandedResetBox).not.toBeNull();
    expect(expandedObservedBox!.x + expandedObservedBox!.width).toBeLessThanOrEqual(
      expandedDialogBox!.x + expandedDialogBox!.width + 1
    );
    expect(expandedResetBox!.height).toBeLessThanOrEqual(34);
    await expandedDialog.screenshot({ path: info.outputPath('cm-matching-field-expanded.png') });
    await expandedDialog
      .getByRole('button', { name: 'Reset Matching field range', exact: true })
      .click();
    await expect(expandedStart).toHaveAttribute('aria-valuenow', '0');
    await page.keyboard.press('Escape');
    await expect(expandedDialog).not.toBeVisible();

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize()!.width
    );
  });

  test('paginates >100-team cohorts under reliable win rate and recovers cleanly under observed win rate', async ({
    page
  }) => {
    const baseTemplate = sampleTeams[0]!;
    // 160 teams: 60 high (bins 22..29), 50 mid (bins 12..16), 50 low (bins 3..8).
    // Observed rate mirrors lower bound so top 100 by sort=rate contain zero teams from bins 3..8.
    const largeCohort: Performer[] = Array.from({ length: 160 }, (_, index) => {
      const lower =
        index < 60
          ? 0.68 + ((59 - index) / 60) * 0.22
          : index < 110
            ? 0.37 + ((109 - index) / 50) * 0.14
            : 0.1 + ((159 - index) / 50) * 0.16;
      const rate = Math.min(0.97, lower + 0.04);
      const n = 1000;
      return {
        ...baseTemplate,
        id: `cohort-team-${index}`,
        owner: { id: `owner-${index}`, names: [`Player ${index}`] },
        n,
        wins: Math.round(rate * n),
        memberWins: [Math.round(rate * n), 0, 0],
        ci: [lower, Math.min(0.99, rate + 0.04)]
      };
    });

    const largeRequests: { offset: number; limit: number; sort: string }[] = [];
    await page.route('https://uma.moe/api/simdata/**', async (route) => {
      const url = new URL(route.request().url());
      const id = url.pathname.split('/snapshots/')[1]?.split('/')[0] ?? fixture.summary.snapshotId;

      if (url.pathname.endsWith('/manifest')) {
        await route.fulfill({
          json: fixture.manifest,
          headers: { 'access-control-allow-origin': '*' }
        });
        return;
      }

      if (url.pathname.endsWith('/summary')) {
        await route.fulfill({
          json: { ...fixture.summary, snapshotId: id },
          headers: { 'access-control-allow-origin': '*' }
        });
        return;
      }

      if (url.pathname.endsWith('/team-distribution')) {
        await route.fulfill({
          json: buildDistribution(id, largeCohort),
          headers: { 'access-control-allow-origin': '*' }
        });
        return;
      }

      if (url.pathname.endsWith('/teams')) {
        const offset = Number(url.searchParams.get('offset') ?? '0');
        const limit = Number(url.searchParams.get('limit') ?? '30');
        const sort = url.searchParams.get('sort') ?? 'lower';
        largeRequests.push({ offset, limit, sort });
        const sorted = [...largeCohort].sort((a, b) =>
          sort === 'rate' ? b.wins / b.n - a.wins / a.n : b.ci[0] - a.ci[0]
        );
        await route.fulfill({
          json: {
            snapshotId: id,
            teams: sorted.slice(offset, offset + limit),
            totalOwners: sorted.length,
            totalTeams: sorted.length
          },
          headers: { 'access-control-allow-origin': '*' }
        });
        return;
      }

      throw new Error('Unexpected CM request ' + url);
    });

    await page.goto('/competitive/cm-data?tab=archetypes');
    await expect(page.locator('.loaded-count')).toContainText('of 160 teams loaded');

    // Switch to sort=rate, then narrow to bins 0..9 (0% - 27.3%) where top 100 by rate have 0 matches.
    await page.getByRole('combobox', { name: 'Rank teams by', exact: true }).click();
    await page.getByRole('option', { name: 'Win rate', exact: true }).click();
    await expect.poll(() => largeRequests.at(-1)?.sort).toBe('rate');

    const fieldPanel = page.locator('.field-panel');
    const endHandle = fieldPanel.getByRole('slider', {
      name: 'Matching field win-rate range end',
      exact: true
    });
    const overlayBox = await fieldPanel.locator('.field-range-overlay').boundingBox();
    const endBox = await endHandle.boundingBox();
    const countBeforeNarrow = largeRequests.length;

    await page.mouse.move(endBox!.x + endBox!.width / 2, endBox!.y + endBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      overlayBox!.x + overlayBox!.width * (9 / 33),
      overlayBox!.y + overlayBox!.height / 2
    );
    await page.mouse.up();

    // Exactly 1 /teams scan request fires (no automatic cascade), and the recovery empty state appears.
    await expect.poll(() => largeRequests.length).toBe(countBeforeNarrow + 1);
    await expect(page.getByText('No matches in the top 100 teams')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Scan next 100', exact: true })).toBeVisible();
    expect(largeRequests.length).toBe(countBeforeNarrow + 1);

    // Explicit scan loads the next 60 teams and reveals the 50 matches cleanly.
    await page.getByRole('button', { name: 'Scan next 100', exact: true }).click();
    await expect(page.locator('.loaded-count')).toContainText('50 of 50 teams loaded');
    await expect(page.locator('.team-row').first()).toHaveAttribute('data-virtual-index', '0');

    // Reset, switch back to sort=lower, narrow to mid band (bins 12..17 = 50 teams), and paginate past 34.
    await fieldPanel
      .getByRole('button', { name: 'Reset Matching field range', exact: true })
      .click();
    await page.getByRole('combobox', { name: 'Rank teams by', exact: true }).click();
    await page.getByRole('option', { name: 'Reliable win rate', exact: true }).click();
    await expect.poll(() => largeRequests.at(-1)?.sort).toBe('lower');

    const startHandle = fieldPanel.getByRole('slider', {
      name: 'Matching field win-rate range start',
      exact: true
    });
    const freshStartBox = await startHandle.boundingBox();
    await page.mouse.move(
      freshStartBox!.x + freshStartBox!.width / 2,
      freshStartBox!.y + freshStartBox!.height / 2
    );
    await page.mouse.down();
    await page.mouse.move(
      overlayBox!.x + overlayBox!.width * (12 / 33),
      overlayBox!.y + overlayBox!.height / 2
    );
    await page.mouse.up();

    const freshEndBox = await endHandle.boundingBox();
    await page.mouse.move(
      freshEndBox!.x + freshEndBox!.width / 2,
      freshEndBox!.y + freshEndBox!.height / 2
    );
    await page.mouse.down();
    await page.mouse.move(
      overlayBox!.x + overlayBox!.width * (18 / 33),
      overlayBox!.y + overlayBox!.height / 2
    );
    await page.mouse.up();

    await expect(page.locator('.team-row').first()).toHaveAttribute('data-virtual-index', '0');
    await expect(page.locator('.team-row .team-number').first()).not.toHaveText('#1');

    // Scroll to the bottom so virtualScroll fetches page 2 and finishes all 50 teams in range.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(page.locator('.loaded-count')).toContainText('50 of 50 teams loaded');
  });

  test('renders cleanly in light theme, 320px narrow phones, and 0-team empty distributions', async ({
    page
  }, info) => {
    await page.addInitScript(() => localStorage.setItem('uma-color-mode', 'light'));
    await page.goto('/competitive/cm-data?tab=archetypes');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('.loaded-count')).toContainText(
      `${sampleTeams.length} of ${sampleTeams.length} teams loaded`
    );

    const fieldPanel = page.locator('.field-panel');
    await expect(fieldPanel.locator('.chart-host svg')).toBeVisible();
    const startHandle = fieldPanel.getByRole('slider', {
      name: 'Matching field win-rate range start',
      exact: true
    });
    const overlayBox = await fieldPanel.locator('.field-range-overlay').boundingBox();
    const startBox = await startHandle.boundingBox();

    await page.mouse.move(startBox!.x + startBox!.width / 2, startBox!.y + startBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      overlayBox!.x + overlayBox!.width * 0.4,
      overlayBox!.y + overlayBox!.height / 2
    );
    await page.mouse.up();
    await expect(fieldPanel.locator('.field-stats')).toContainText('Teams in range');
    await expect(startHandle.locator('.handle-readout')).toHaveCSS('opacity', '0');
    await page.screenshot({ path: info.outputPath('cm-matching-field-light.png') });

    // Open Runner 1 details in light theme with filled filters and verify layout.
    const lineupToggle = page.getByRole('button', { name: 'Lineup filters', exact: true });
    if ((await lineupToggle.getAttribute('aria-expanded')) === 'false') {
      await lineupToggle.click();
    }
    await page.getByRole('button', { name: 'Runner 1 details', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Runner 1 details', exact: true });
    await dialog.getByLabel('Speed minimum', { exact: true }).fill('1200');
    await dialog.getByLabel('Speed maximum', { exact: true }).fill('1800');
    await dialog.getByRole('combobox', { name: 'Surface aptitude grade', exact: true }).click();
    await dialog
      .getByRole('listbox', { name: 'Surface aptitude grade', exact: true })
      .getByRole('option', { name: 'S', exact: true })
      .click();
    const lightSkillSearch = dialog.getByRole('combobox', {
      name: 'Search learned skill',
      exact: true
    });
    await lightSkillSearch.click();
    await lightSkillSearch.fill('Swinging Maestro');
    await page.getByRole('option', { name: 'Swinging Maestro', exact: true }).click();
    const lightSupportSearch = dialog.getByRole('combobox', {
      name: 'Search support card',
      exact: true
    });
    await lightSupportSearch.click();
    await lightSupportSearch.fill('Kitasan Black');
    await page.getByRole('option', { name: /Kitasan Black/ }).click();
    await dialog.screenshot({ path: info.outputPath('cm-slot-details-light.png') });

    // Clear details resets all inputs and queries cleanly, then apply an impossible stat to verify 0-team state.
    await lightSkillSearch.click();
    await lightSkillSearch.fill('Anchor');
    await dialog.getByRole('button', { name: 'Clear details', exact: true }).click();
    await expect(lightSkillSearch).toHaveValue('');
    await dialog.getByLabel('Speed minimum', { exact: true }).fill('99999');
    await dialog.getByRole('button', { name: 'Apply filters', exact: true }).click();

    // With 0 matching teams, Matching field removes useless drag handles.
    await expect(fieldPanel.locator('.field-stats')).toContainText('0');
    await expect(fieldPanel.getByRole('slider')).toHaveCount(0);

    // Tablet width (700px) collapses the picker grid to 1 column so support card rows keep full width.
    if (info.project.name === 'chromium') {
      await page.setViewportSize({ width: 700, height: 900 });
      await page.getByRole('button', { name: /Runner 1 details/ }).click();
      await expect(dialog).toBeVisible();
      const pickerColumns = await dialog
        .locator('.picker-grid')
        .evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').length);
      expect(pickerColumns).toBe(1);
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    }

    // Narrow 320px phone check with active range and wrapped support card row in details dialog.
    if (info.project.name === 'mobile-chromium') {
      await page.setViewportSize({ width: 320, height: 667 });
      await page.getByRole('button', { name: 'Reset', exact: true }).click();
      await expect(fieldPanel.getByRole('slider')).toHaveCount(2);
      const narrowStart = fieldPanel.getByRole('slider', {
        name: 'Matching field win-rate range start',
        exact: true
      });
      await narrowStart.focus();
      await page.keyboard.press('Shift+ArrowRight');
      await expect(fieldPanel.locator('#cm-team-distribution-title')).toBeVisible();
      const titleBox = await fieldPanel.locator('#cm-team-distribution-title').boundingBox();
      expect(titleBox?.height ?? 99).toBeLessThan(26);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        320
      );

      // On 320px phones, support card names stay readable instead of getting crushed beside Without + LB + Remove.
      await page.getByRole('button', { name: 'Runner 1 details', exact: true }).click();
      await expect(dialog).toBeVisible();
      const narrowSupportSearch = dialog.getByRole('combobox', {
        name: 'Search support card',
        exact: true
      });
      await narrowSupportSearch.click();
      await narrowSupportSearch.fill('Kitasan Black');
      await page.getByRole('option', { name: /Kitasan Black/ }).click();
      await dialog.getByRole('button', { name: 'Toggle match mode for Kitasan Black' }).click();
      const narrowIdentityWidth = await dialog
        .locator('.picked-list .picked-identity')
        .evaluate((el) => el.getBoundingClientRect().width);
      expect(narrowIdentityWidth).toBeGreaterThanOrEqual(140);
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    }
  });

  test('shows explicit catalog loading and error states and guards loaded-count totals', async ({
    page
  }) => {
    let releaseSkills!: () => void;
    let releaseSupports!: () => void;
    const skillsGate = new Promise<void>((resolve) => (releaseSkills = resolve));
    const supportsGate = new Promise<void>((resolve) => (releaseSupports = resolve));

    await page.route('**/resources/**/skills.json*', async (route) => {
      await skillsGate;
      await route.fulfill({ status: 500, body: 'unavailable' });
    });

    await page.route('**/resources/**/support-cards-db.json*', async (route) => {
      await supportsGate;
      await route.fulfill({ status: 500, body: 'unavailable' });
    });

    // Return a distribution count slightly smaller than /teams to verify the denominator guard.
    await page.route('https://uma.moe/api/simdata/**', async (route) => {
      const url = new URL(route.request().url());
      const id = url.pathname.split('/snapshots/')[1]?.split('/')[0] ?? fixture.summary.snapshotId;

      if (url.pathname.endsWith('/team-distribution')) {
        const subset = sampleTeams.slice(0, Math.max(1, sampleTeams.length - 3));
        await route.fulfill({
          json: buildDistribution(id, subset),
          headers: { 'access-control-allow-origin': '*' }
        });
        return;
      }

      await route.fallback();
    });

    await page.goto('/competitive/cm-data?tab=archetypes');
    await expect(page.locator('.loaded-count')).toContainText(
      `${sampleTeams.length} of ${sampleTeams.length} teams loaded`
    );

    const lineupToggle = page.getByRole('button', { name: 'Lineup filters', exact: true });
    if ((await lineupToggle.getAttribute('aria-expanded')) === 'false') {
      await lineupToggle.click();
    }

    await page.getByRole('button', { name: 'Runner 1 details', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Runner 1 details', exact: true });
    await expect(dialog).toBeVisible();

    const skillSearch = dialog.getByRole('combobox', { name: 'Search learned skill', exact: true });
    await skillSearch.click();
    await expect(
      page.getByRole('listbox', { name: 'Search learned skill suggestions' })
    ).toContainText('Loading skills…');

    const supportSearch = dialog.getByRole('combobox', {
      name: 'Search support card',
      exact: true
    });
    await supportSearch.click();
    await expect(
      page.getByRole('listbox', { name: 'Search support card suggestions' })
    ).toContainText('Loading support cards…');

    releaseSkills();
    releaseSupports();

    await skillSearch.click();
    const skillListbox = page.getByRole('listbox', { name: 'Search learned skill suggestions' });
    await expect(skillListbox).toContainText('Skill names could not be loaded.');
    await expect(skillListbox).not.toContainText('SP totals');

    await supportSearch.click();
    await expect(
      page.getByRole('listbox', { name: 'Search support card suggestions' })
    ).toContainText('Support card names could not be loaded.');

    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(dialog).not.toBeVisible();

    // Narrow the Matching field range when distribution reports fewer teams than /teams returns.
    const fieldPanel = page.locator('.field-panel');
    const startHandle = fieldPanel.getByRole('slider', {
      name: 'Matching field win-rate range start',
      exact: true
    });
    await startHandle.focus();
    await page.keyboard.press('ArrowRight');
    await expect(startHandle).toHaveAttribute('aria-valuenow', '1');
    await expect
      .poll(async () => {
        const footerText = (await page.locator('.loaded-count').textContent()) ?? '';
        const headingText = (await page.locator('.browser-heading p').textContent()) ?? '';
        const footerMatch = footerText.match(/(\d+)\s+of\s+(\d+)\s+teams loaded/);
        const headingMatch = headingText.match(/(\d+)\s+matching teams/);
        if (!footerMatch || !headingMatch) return false;
        const loaded = Number(footerMatch[1]);
        const reportedTotal = Number(footerMatch[2]);
        const headingTotal = Number(headingMatch[1]);
        return loaded > 0 && loaded <= reportedTotal && headingTotal >= loaded;
      })
      .toBe(true);
  });

  test('filters by Effective SP and compares top percentiles on the Percentile ranking tab', async ({
    page
  }, info) => {
    await page.goto('/competitive/cm-data?tab=archetypes');
    await expect(page.locator('.loaded-count')).toContainText(
      `${sampleTeams.length} of ${sampleTeams.length} teams loaded`
    );

    const fieldPanel = page.locator('.field-panel');
    await expect(fieldPanel.locator('.chart-host svg')).toBeVisible();

    // Switch to the Percentile ranking tab unfiltered first.
    const percentileTab = fieldPanel.getByRole('radio', {
      name: 'Percentile ranking',
      exact: true
    });
    const fieldTab = fieldPanel.getByRole('radio', { name: 'Matching field', exact: true });
    await expect(fieldTab).toHaveAttribute('aria-checked', 'true');
    await percentileTab.click();
    await expect(percentileTab).toHaveAttribute('aria-checked', 'true');
    await expect(fieldPanel.locator('#cm-team-distribution-title')).toHaveText(
      'Percentile ranking'
    );
    await expect(fieldPanel.locator('.field-stats')).toContainText('Top 10% (P90)');
    await expect(fieldPanel.locator('.field-stats')).toContainText('Top 5% (P95)');
    await expect(fieldPanel.locator('.field-stats')).toContainText('Top 1% (P99)');
    await expect(fieldPanel.getByRole('slider')).toHaveCount(2);

    // Apply an Effective SP filter in Runner 1 details to compare high-SP teams against the full field.
    const lineupToggle = page.getByRole('button', { name: 'Lineup filters', exact: true });
    if ((await lineupToggle.getAttribute('aria-expanded')) === 'false') {
      await lineupToggle.click();
    }
    await page.getByRole('button', { name: 'Runner 1 details', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Runner 1 details', exact: true });
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);

    const spMin = dialog.getByLabel('Effective SP minimum', { exact: true });
    const spMax = dialog.getByLabel('Effective SP maximum', { exact: true });
    await spMin.fill('3800');
    await spMax.fill('5000');
    await dialog.screenshot({ path: info.outputPath('cm-slot-details-effective-sp.png') });
    await dialog.getByRole('button', { name: 'Apply filters', exact: true }).click();
    await expect(dialog).not.toBeVisible();

    await expect
      .poll(() => teamRequests.at(-1)?.slots[0]?.details)
      .toEqual([{ kind: 'number', field: 'skillPoints', min: 3800, max: 5000 }]);
    await expect(
      page.getByRole('list', { name: 'Runner 1 build filters', exact: true })
    ).toContainText('Effective SP 3,800-5,000');

    // Filtered percentile bell curve compares against the full field with percentage-point deltas.
    await expect(fieldPanel.locator('.stat-delta')).toHaveCount(3);
    await expect(fieldPanel.locator('.field-help')).toContainText('Dashed: full field.');
    await fieldPanel.screenshot({ path: info.outputPath('cm-percentile-ranking.png') });

    // Dragging the slider handle directly on the Percentile ranking bell curve filters captured teams.
    const bellStartHandle = fieldPanel.getByRole('slider', {
      name: 'Percentile ranking range start',
      exact: true
    });
    const bellOverlayBox = await fieldPanel.locator('.field-range-overlay').boundingBox();
    const bellStartBox = await bellStartHandle.boundingBox();
    await page.mouse.move(
      bellStartBox!.x + bellStartBox!.width / 2,
      bellStartBox!.y + bellStartBox!.height / 2
    );
    await page.mouse.down();
    await page.mouse.move(
      bellOverlayBox!.x + bellOverlayBox!.width * 0.7,
      bellOverlayBox!.y + bellOverlayBox!.height / 2
    );
    await page.mouse.up();
    await expect(fieldPanel.locator('.field-stats')).toContainText('Selected slice');
    await expect(fieldPanel.locator('.field-stats')).toContainText('Teams in range');
    await expect(fieldPanel.locator('.field-stats')).toContainText('Slice median');
    await expect(
      fieldPanel.getByRole('button', { name: 'Reset Matching field range', exact: true })
    ).toBeVisible();
    const draggedCount = await page.locator('.team-row').count();
    expect(draggedCount).toBeGreaterThan(0);
    expect(draggedCount).toBeLessThan(6);
    await fieldPanel.screenshot({ path: info.outputPath('cm-percentile-ranking-filtered.png') });

    // Reset restores Top 10% button; one-click Filter top 10% narrows to the top decile.
    await fieldPanel
      .getByRole('button', { name: 'Reset Matching field range', exact: true })
      .click();
    await fieldPanel.getByRole('button', { name: 'Filter top 10%', exact: true }).click();
    await expect(
      fieldPanel.getByRole('button', { name: 'Reset Matching field range', exact: true })
    ).toBeVisible();
    const filteredCount = await page.locator('.team-row').count();
    expect(filteredCount).toBeGreaterThan(0);

    // Expanded dialog supports the interactive slider and switching between Percentile ranking and Matching field.
    await page.getByRole('button', { name: 'Expand Percentile ranking', exact: true }).click();
    const expandedPercentileDialog = page.getByRole('dialog', {
      name: 'Percentile ranking',
      exact: true
    });
    await expect(expandedPercentileDialog).toBeVisible();
    await expect(expandedPercentileDialog.getByRole('slider')).toHaveCount(2);
    await expandedPercentileDialog.screenshot({
      path: info.outputPath('cm-percentile-ranking-expanded.png')
    });
    await expandedPercentileDialog
      .getByRole('radio', { name: 'Matching field', exact: true })
      .click();
    const expandedFieldDialog = page.getByRole('dialog', {
      name: 'Matching field',
      exact: true
    });
    await expect(expandedFieldDialog).toBeVisible();
    await expect(expandedFieldDialog.getByRole('slider')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(expandedFieldDialog).not.toBeVisible();

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize()!.width
    );
  });
});
