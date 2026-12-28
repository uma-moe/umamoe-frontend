import { expect, test } from './fixtures/test';
import type { Page } from '@playwright/test';
import { gunzipSync, gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { mockDatabase, mockAffinity, mockVeteranProfile, veteran } from './fixtures/api';
import { resourceFixtures } from '../fixtures/resource-data';
const resources = JSON.parse(
  gunzipSync(readFileSync('tests/e2e/fixtures/replay-courses.json.gz')).toString()
);

// The Build optimizer offers only skills the simulator can race: here, every fixture skill.
const simulatorSkills = {
  skills: (resourceFixtures.skills as { skill_id: number }[]).map(({ skill_id }) => ({
    skill_id,
    alternatives: []
  }))
};

const cm = JSON.parse(
  gunzipSync(readFileSync('tests/e2e/fixtures/hakuraku-cm.json.gz')).toString()
);

/** A nine-runner field the auto-populate endpoint can answer with, so race tests start as they used to. */
function generatedField() {
  const cards = [100201, 103201, 106801, 100103, 100701, 101101, 100602, 102101, 106001];
  const styles = ['Nige', 'Senko', 'Sashi'];
  return {
    schema_version: 1,
    source: { kind: 'rooms', course_id: 10506 },
    layout: { teams: 3, team_size: 3, mobs: 0, mob_team_size: 3 },
    teams: [1, 2, 3].map((teamId) => ({
      team_id: teamId,
      kind: 'player',
      runners: [0, 1, 2].map((member) => ({
        card_id: cards[(teamId - 1) * 3 + member],
        stats: { speed: 1200, stamina: 900, power: 1000, guts: 600, wisdom: 800 },
        running_style: styles[member],
        motivation: 4,
        aptitudes: {
          distance: [7, 7, 7, 7],
          running_style: [7, 7, 7, 7],
          ground: [7, 7]
        },
        skills: [
          { skill_id: 200001, level: 1 },
          { skill_id: 200012, level: 1 }
        ],
        frame_order: (teamId - 1) * 3 + member + 1,
        team_member_id: member + 1,
        team_id: teamId,
        is_mob: false
      }))
    }))
  };
}

async function populateField(page: Page) {
  await page
    .getByRole('button', { name: /^(Populate|Repopulate)$/ })
    .first()
    .click();
  await expect(page.locator('.field .runner')).toHaveCount(9);
}

async function gotoRaceField(page: Page) {
  await page.goto('/simulator/race');
  await populateField(page);
}

async function loadExampleField(page: Page) {
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Load example', exact: true }).click();
  await expect(page.locator('.field .runner')).toHaveCount(9);
}

async function expandField(page: Page) {
  await expect(page.getByRole('region', { name: 'Race field', exact: true })).toBeVisible();
}

// The run bar says why the search cannot run, beside its disabled button.
async function expectBuildBlocked(page: Page, message: string) {
  const bar = page.getByRole('region', { name: 'Plan skills', exact: true });
  await expect(bar.getByRole('status')).toHaveText(message);
  await expect(bar.getByRole('button', { name: 'Plan skills', exact: true })).toBeDisabled();
}

async function openBuildCode(page: Page) {
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Build code', exact: true }).click();

  const dialog = page.getByRole('dialog', { name: 'Build code', exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^Copy/ })).toHaveCount(0);

  return dialog;
}

async function copyBuildCode(page: Page) {
  await page.getByRole('button', { name: 'Copy build code', exact: true }).click();

  await expect(page.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Build code', exact: true })).toBeHidden();

  const code = await page.evaluate(() => navigator.clipboard.readText());
  expect(code).toMatch(/^H4sI/);

  return code;
}

async function useTwoRunners(page: Page) {
  await expandField(page);
  const field = page.getByRole('region', { name: 'Race field', exact: true });
  if ((await field.locator('.runner').count()) === 0) await populateField(page);
  while ((await field.locator('.runner').count()) > 2) {
    await field
      .getByRole('button', { name: /^Delete / })
      .last()
      .click();
  }
}

test.beforeEach(async ({ page }) => {
  await mockDatabase(page);
  await mockAffinity(page);
  await mockVeteranProfile(page);
  // Exercise beta's verification path without a deployed Turnstile site key.
  await page.route('**/app/index-*.js', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body: (await response.text()).replace('siteKey:""', 'siteKey:"test-browser-verification"')
    });
  });

  await page.addInitScript(() =>
    localStorage.setItem(
      'uma-browser-proof-v1',
      JSON.stringify({ token: 'test-browser-proof', expiresAt: Date.now() + 300_000 })
    )
  );

  for (const [name, json] of Object.entries(resources))
    await page.route('**/resources/**/' + name + '.json*', (route) => route.fulfill({ json }));
  await page.route('**/resources/**/room_match_races.json*', (route) =>
    route.fulfill({ json: { races: [{ race_instance_id: 800023, course_set_id: 10506 }] } })
  );
  await page.route('**/resources/**/simulator_skills.json*', (route) =>
    route.fulfill({ json: simulatorSkills })
  );
  await page.route('**/api/sim/field', (route) => route.fulfill({ json: generatedField() }));
});

test('Race field opens empty and populates for its race settings', async ({ page }) => {
  await page.goto('/simulator/race');
  await expect(page.locator('.field .runner')).toHaveCount(0);
  await expect(page.getByText('CM races only')).toBeVisible();
  const populate = page.getByRole('button', { name: 'Populate', exact: true });
  await expect(populate.first()).toBeEnabled();
  await populate.first().click();
  await expect(page.locator('.field .runner')).toHaveCount(9);
  await expect(page.getByText(/Populated 9 real CM runners/)).toBeVisible();
});

test('Populating explains a course without CM data and the minute limit', async ({ page }) => {
  let reply = { status: 503, json: { error: 'no published CM snapshot for course 10601' } };
  await page.route('**/api/sim/field', (route) => route.fulfill(reply));

  await page.goto('/simulator/race');
  const populate = page.getByRole('button', { name: 'Populate', exact: true }).first();
  await populate.click();
  await expect(page.getByText(/This course has no CM data/)).toBeVisible();

  reply = { status: 429, headers: { 'retry-after': '42' }, json: { error: 'rate_limited' } };
  await populate.click();
  await expect(page.getByText(/once a minute. Try again in 42 seconds/)).toBeVisible();
});

test('Populating keeps the user’s runners, and imports keep the populated CM runners', async ({
  page
}) => {
  const imports = [100101, 100201].map((card, index) => ({
    ...veteran,
    id: 100 + index,
    member_id: null,
    trained_chara_id: 90001 + index,
    card_id: card,
    skill_array: [],
    skills: []
  }));

  await page.goto('/veterans');
  await page.locator('.collection-controls input[type=file]').setInputFiles({
    name: 'veterans.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ veterans: imports }))
  });
  await expect(page.locator('.feedback')).toContainText('2');

  await page.goto('/simulator/race');
  const field = page.getByRole('region', { name: 'Race field', exact: true });
  const runners = field.locator('.runner');
  const picker = page.getByRole('dialog', { name: 'Choose from Veterans', exact: true });
  const addVeteran = async (row: number) => {
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Choose from Veterans', exact: true }).click();
    const name = await picker.locator('.row .name').nth(row).innerText();
    await picker.locator('.row').nth(row).getByRole('checkbox').check();
    await picker.getByRole('button', { name: 'Add 1 to the field', exact: true }).click();
    await expect(picker).toBeHidden();
    return name;
  };

  // A lone runner gets an opponent, so the user's field is two runners.
  const own = await addVeteran(0);
  await expect(runners).toHaveCount(2);

  await field.getByRole('button', { name: 'Populate', exact: true }).click();
  await expect(runners).toHaveCount(11);
  await expect(runners.first()).toContainText(own);
  await expect(runners.first()).not.toContainText('[Populated]');
  await expect(runners.filter({ hasText: '[Populated]' })).toHaveCount(9);

  await field.getByRole('button', { name: 'Repopulate', exact: true }).click();
  await expect(page.getByText(/Populated 9 real CM runners/)).toBeVisible();
  await expect(runners).toHaveCount(11);
  await expect(runners.first()).toContainText(own);

  const imported = await addVeteran(1);
  await expect(runners).toHaveCount(12);
  await expect(runners.last()).toContainText(imported);
  await expect(field.getByRole('button', { name: 'Repopulate', exact: true })).toBeVisible();
});

test('Course setup preserves every searchable resource option and its breakdown', async ({
  page
}, info) => {
  const courses = resources.simulator_courses.courses.map((course: { race_track_id: number }) =>
    course.race_track_id === 10009 ? { ...course, race_track_id: 10006 } : course
  );

  await page.route('**/resources/**/simulator_courses.json*', (route) =>
    route.fulfill({ json: { courses } })
  );

  await page.goto('/simulator/race');
  await populateField(page);
  // The setup reads top to bottom: the race with its course and sampling, then the field; running stays in the bar
  // under them.
  const race = page.getByRole('region', { name: 'Race', exact: true }),
    controls = page.getByRole('region', { name: 'Run simulation', exact: true });

  await expect(race.getByRole('radiogroup', { name: 'Gates', exact: true })).toBeVisible();
  await expect(race.getByRole('combobox', { name: 'Course', exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Race format', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Race settings', exact: true })).toHaveCount(0);

  if (info.project.name === 'mobile-chromium') {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const layout = await page.locator('.bare').evaluate((bar) => {
        const pickers = Array.from(bar.querySelectorAll('.course-picker')).map((node) =>
          node.getBoundingClientRect()
        );
        const conditions = Array.from(bar.querySelectorAll('.conditions > div')).map((node) =>
          node.getBoundingClientRect()
        );

        return {
          pickerTops: pickers.map((rect) => rect.top),
          conditionTops: conditions.map((rect) => rect.top),
          conditionLefts: conditions.map((rect) => rect.left),
          height: bar.getBoundingClientRect().height
        };
      });

      expect(layout.pickerTops[0]).toBe(layout.pickerTops[1]);
      expect(layout.conditionTops[0]).toBe(layout.conditionTops[1]);
      expect(layout.conditionTops[2]).toBe(layout.conditionTops[3]);
      expect(layout.conditionLefts[0]).toBe(layout.conditionLefts[2]);
      // The conditions, sampled races, seed, gates and position skills.
      expect(layout.height).toBeLessThan(360);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      );
    }

    await page.setViewportSize({ width: 390, height: 844 });
    const ground = page.getByRole('radiogroup', { name: 'Ground', exact: true });
    await ground.getByRole('radio', { name: 'Heavy', exact: true }).click();
    await expect(ground.getByRole('radio', { name: 'Heavy', exact: true })).toBeChecked();
    await ground.getByRole('radio', { name: 'Firm', exact: true }).click();
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: info.outputPath('compact-race-setup.png') });
  }

  await race.getByLabel('Sampled races', { exact: true }).fill('250');
  await expect(controls.getByRole('button', { name: 'Run 250 races', exact: true })).toBeEnabled();
  await race.getByLabel('Sampled races', { exact: true }).fill('100');
  const heights = await race
    .locator('#race-samples,#race-seed')
    .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height));

  expect(new Set(heights).size).toBe(1);
  if (info.project.name === 'chromium') {
    // A wide form keeps the track, course, sampling, gates and position skills on one row.
    const bottoms = await race
      .locator(
        '#sim-track,#sim-course,#race-samples,#race-seed,#race-gates,label[for="race-position-checks"]'
      )
      .evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().bottom)));

    expect(new Set(bottoms).size).toBe(1);
  }

  const track = page.getByRole('combobox', { name: 'Track', exact: true });
  await track.click();
  await expect(page.getByRole('option')).toHaveCount(
    new Set(courses.map((course: { race_track_id: number }) => course.race_track_id)).size
  );
  await track.fill('Tokyo');
  await page.getByRole('option', { name: /Tokyo/ }).click();
  const course = page.getByRole('combobox', { name: 'Course', exact: true });
  await course.click();
  await expect(page.getByRole('option')).toHaveCount(2);
  await course.fill('2200');
  await page.getByRole('option').click();
  await expect(course).toHaveValue('Turf 2,200 m (Right)');
  const profile = page.getByRole('region', { name: 'Course profile', exact: true });
  const spurt = profile.getByRole('button', { name: /Final spurt: Final spurt window/ });
  await expect(spurt).toBeVisible();
  await spurt.focus();
  await expect(profile.locator('.outline .highlight')).toHaveAttribute(
    'data-start',
    String((2200 * 2) / 3)
  );
  await expect(profile.locator('.outline .highlight')).toHaveAttribute('data-end', '2200');
  await expect(profile.locator('.spurt-line')).toHaveCount(1);
  await expect(track).toHaveValue('Tokyo');
  await expect(profile.locator('svg polyline.track')).toHaveCount(1);
  await expect(profile.locator('[data-band=slopes] .flat').first()).toBeVisible();
  await profile.locator('[data-band=slopes] .flat').first().focus();
  await expect(profile.locator('.section-detail')).toContainText('Flat');
  await expect(profile.locator('.outline .highlight')).toHaveCount(1);
  await expect(profile.locator('.outline svg')).toHaveAttribute('aria-label', /Flat:.*highlighted/);
  const late = profile.getByRole('button', { name: /Race phase: Late race/ });
  await late.hover();
  await expect(profile.locator('.outline .highlight')).toHaveAttribute('data-end', '2200');
  await expect(profile.locator('.outline .highlight')).toHaveAttribute(
    'data-start',
    String((2200 * 2) / 3)
  );
  expect(await profile.locator('.highlight-section').getAttribute('points')).not.toEqual(
    await profile.locator('.track').getAttribute('points')
  );
  await late.focus();
  await expect(late).toHaveAttribute('aria-pressed', 'true');
  await course.click();
  await course.press('Escape');
  await expect(course).toHaveValue('Turf 2,200 m (Right)');
  await expect(profile.locator('.outline .range-boundary')).toHaveCount(2);
  await expect(profile.locator('.section-detail')).toContainText('Late race');
  await expect(
    profile.locator('[data-band=sections] .segment').filter({ hasText: 'Corner 1' })
  ).toHaveCount(1);

  await expect(profile.locator('.travel-arrow')).toHaveCount(2);
  await expect(profile.locator('[data-band=race-sections] button')).toHaveCount(24);
  await profile.getByRole('button', { name: /^24 sections: Section 12,/ }).focus();
  await expect(profile.locator('.section-detail')).toContainText('Section 12');
  await expect(profile.locator('.outline .highlight')).toHaveAttribute(
    'data-start',
    String((2200 * 11) / 24)
  );
  await expect(profile.locator('.outline .highlight')).toHaveAttribute('data-end', '1100');
  await profile.screenshot({ path: info.outputPath('course-final-spurt.png') });
});

test('Setup rows preserve cancelled edits and enforce the field capacity', async ({ page }) => {
  await page.goto('/simulator/race');
  await useTwoRunners(page);
  const field = page.getByRole('region', { name: 'Race field', exact: true }),
    editor = page.getByRole('dialog', { name: 'Edit Uma', exact: true });

  await page.getByLabel('Sampled races', { exact: true }).fill('250');
  await expect(page.getByRole('button', { name: 'Run 250 races', exact: true })).toBeEnabled();
  await page.getByLabel('Sampled races', { exact: true }).fill('0');
  await expect(page.getByRole('button', { name: 'Run samples', exact: true })).toBeDisabled();
  await page.getByLabel('Sampled races', { exact: true }).fill('250');
  await expect(field.getByRole('button', { name: /^Delete / }).first()).toBeEnabled();
  const firstName = await field.locator('.runner h3').first().getAttribute('title');
  await field
    .getByRole('button', { name: /^Edit / })
    .first()
    .click();
  const speed = await editor.getByLabel('Speed', { exact: true }).inputValue();
  await editor.getByLabel('Speed', { exact: true }).fill('1400');
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  await field.getByRole('button', { name: 'Edit ' + String(firstName), exact: true }).click();
  await expect(editor.getByLabel('Speed', { exact: true })).toHaveValue(speed);
  await editor.getByLabel('Speed', { exact: true }).fill('1400');
  await editor.getByRole('button', { name: 'Save Uma', exact: true }).click();
  await expect(field.getByRole('definition').filter({ hasText: '1400' })).toHaveCount(1);

  const copyRunner = field
    .locator('.runner')
    .first()
    .getByRole('button', { name: /^Copy / });
  for (let index = 0; index < 16; index++) {
    await copyRunner.click();
  }

  await expect(field.locator('.runner')).toHaveCount(18);
  await expect(field.getByRole('button', { name: 'Add Uma', exact: true })).toBeDisabled();
  await expect(copyRunner).toBeDisabled();
  await expect(field.getByRole('button', { name: 'Copy build code', exact: true })).toBeEnabled();

  // Veterans sit in the Import menu, closed to a full field too.
  await field.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(
    page.getByRole('menuitem', { name: 'Choose from Veterans', exact: true })
  ).toBeDisabled();
  await page.keyboard.press('Escape');

  await field
    .getByRole('button', { name: /^Edit / })
    .last()
    .click();
  await expect(editor).toBeVisible();
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Single-race report uses the selected conditions and retains its editable setup', async ({
  page
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let sent = false;
  await page.route('**/api/sim/monte-carlo', (route) => {
    const body = route.request().postDataJSON();
    expect(body.seeds).toEqual([12345]);
    expect(body.output_mode).toBe('report');
    expect(body.gateOrder).toBeUndefined();
    expect(route.request().headers()['x-api-key']).toBeUndefined();
    expect(body.input.setup).toMatchObject({
      ground_condition: 4,
      weather: 3,
      season: 4,
      start_time_type: 4
    });

    sent = true;
    const motion = {
      distance: 0,
      lane_units: 100,
      speed_units: 2100,
      hp_units: 2000,
      temptation: 0,
      block_front_index: -1
    };

    return route.fulfill({
      json: {
        schema_version: 5,
        engine_build: 'fixture',
        runs: 1,
        seeds: [12345],
        finish_order: [[0, 1]],
        finish_times: [[150, 151]],
        final_hp: [[150, 100]],
        last_spurt_decisions: [[2, 2]],
        skills: [],
        first_replay: {
          schema_version: 3,
          seed: 12345,
          course_id: body.input.course_id,
          runner_source_indices: [0, 1],
          frames: [
            { time: 0, runners: [motion, motion] },
            {
              time: 160,
              runners: [
                { ...motion, distance: 2600 },
                { ...motion, distance: 2550 }
              ]
            }
          ],
          events: []
        }
      }
    });
  });

  await page.goto('/simulator/race');
  await useTwoRunners(page);
  await page.getByLabel('Seed', { exact: true }).fill('12345');
  const conditions = page.getByRole('region', { name: 'Race conditions', exact: true });
  await conditions
    .getByRole('radiogroup', { name: 'Ground', exact: true })
    .getByRole('radio', { name: 'Heavy', exact: true })
    .click();

  await conditions
    .getByRole('radiogroup', { name: 'Weather', exact: true })
    .getByRole('radio', { name: 'Rainy', exact: true })
    .click();

  await conditions
    .getByRole('radiogroup', { name: 'Season', exact: true })
    .getByRole('radio', { name: 'Winter', exact: true })
    .click();

  await conditions
    .getByRole('radiogroup', { name: 'Time of day', exact: true })
    .getByRole('radio', { name: 'Night', exact: true })
    .click();

  await page.getByRole('button', { name: 'Run one race', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edit setup', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Race field', exact: true })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Field overview', exact: true })).toBeVisible();
  await page
    .getByRole('region', { name: 'Session races', exact: true })
    .getByRole('button', { name: 'Watch race 1', exact: true })
    .click();

  await expect(page.locator('#simulation-samples .replay')).toBeVisible();
  await page.getByRole('button', { name: 'Edit setup', exact: true }).click();
  await expect(page.getByLabel('Seed', { exact: true })).toHaveValue('12345');
  await expect(page.locator('.field .runner')).toHaveCount(2);
  expect(sent).toBe(true);
  expect(errors).toEqual([]);
});

for (const count of [2, 9, 18])
  test(
    'Simulation report compares ' + count + ' runners without fetching per-seed replays',
    async ({ page }) => {
      test.setTimeout(120_000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      let replayRequests = 0,
        submitted: unknown;

      await page.route('**/api/sim/monte-carlo', (route) => {
        const body = route.request().postDataJSON();
        const sample = Boolean(body.seeds);
        if (sample) replayRequests++;
        else {
          submitted = body.input;
          expect(body.output_mode).toBe('report');
          expect(body.output_format).toBe('msgpack');
        }

        const seeds: number[] = body.seeds ?? Array.from({ length: 100 }, (_, i) => i),
          runs = seeds.length,
          sources = Array.from({ length: count }, (_, i) => i);

        const band = (value: number) => [value, value - 0.1, value, value + 0.1, runs];
        const spotSeconds = [3, 5, 0, 0];
        const diagnostic = (source: number, run: number) => ({
          start_delay_seconds: 0.05,
          gate: source + 1,
          start_dash_end_seconds: 2,
          mid_place: source + 1,
          late_place: source + 1,
          blocked_seconds: 1,
          rushed_seconds: 0,
          downhill_seconds: 1,
          spot_struggle_seconds: spotSeconds[run % spotSeconds.length],
          duel_seconds: 0,
          mode_seconds_by_phase: Array.from({ length: 4 }, () => [0, 0, 0, 0, 0]),
          spurt_start_m: 1700,
          spurt_target_speed_mps: 22,
          spurt_acceleration_seconds: 1,
          exhausted_at: null,
          hp_applications: [],
          rng_cursor: 42
        });

        const report = {
          version: count === 2 ? 1 : 2,
          clock: 'simulation_elapsed',
          units: ['s', 'm/s', 'm/s', 'm/s²', 'HP', 'm'],
          samples: runs,
          distance_m: [0, 1250, 2500],
          elapsed_seconds: Array.from({ length: 111 }, (_, i) => i),
          runners: sources.map((source) => ({
            source_input_index: source,
            distance: [0, 50, 100].map((t) => [
              band(t + source),
              band(21),
              band(22),
              band(0.1),
              band(100 - t),
              band(source)
            ]),
            elapsed: Array.from({ length: 111 }, (_, i) => [
              band(i * 25),
              band(source),
              band(21),
              band(100 - i)
            ]),
            diagnostics: seeds.map((_, run) => diagnostic(source, run)),
            // Every learned skill rolls each race; the first one never loses, as it fires in all of them.
            skill_lotteries: body.input.runners[source].skills.map(
              (skill: { skill_id: number }, index: number) => [
                skill.skill_id,
                runs,
                index === 0 ? 0 : Math.min(runs, 10)
              ]
            ),
            representative_runs: [0, 0, runs - 1]
          })),
          crossing_times: seeds.map(() =>
            sources.map((source) => [0, 50 + source, 100 + source * 2])
          ),
          spatial_coverage: 2,
          spatial: [0, 1].map((run_index) => ({
            run_index,
            trajectories: sources.map((source) =>
              Array.from({ length: 111 }, (_, i) => [i * 25, source, 21, 100 - i])
            )
          }))
        };

        if (count !== 2) {
          const columns: number[][] = [[], [], [], []],
            offsets = [0],
            finish_seconds: number[] = [],
            finish_values: number[][] = [];

          for (const source of sources)
            for (const seed of seeds) {
              const finish = 100 + source * 0.5 + seed * 0.002;
              for (let second = 0; second < Math.ceil(finish); second++) {
                columns[0]!.push((second / finish) * 2500);
                columns[1]!.push(source * 0.25);
                columns[2]!.push(23);
                columns[3]!.push(100 - second * 0.8);
              }

              offsets.push(columns[0]!.length);
              finish_seconds.push(finish);
              finish_values.push([2500, source * 0.25, 23, 14]);
            }

          Object.assign(report, {
            telemetry: { interval_seconds: 1, columns, offsets, finish_seconds, finish_values },
            spatial: [],
            spatial_coverage: 0
          });
        }

        const motion = {
          distance: 0,
          lane_units: 100,
          speed_units: 2100,
          hp_units: 2000,
          temptation: 0,
          block_front_index: -1
        };

        return route.fulfill({
          json: {
            schema_version: 5,
            engine_build: 'fixture',
            runs,
            seeds,
            max_hp: seeds.map(() => sources.map(() => 100)),
            finish_order: seeds.map((seed) => (seed < 70 ? sources : [1, 0, ...sources.slice(2)])),
            finish_times: seeds.map((seed) =>
              sources.map((source) => {
                if (source > 1) {
                  return 102 + source;
                }

                if (seed < 70) {
                  return 100 + source * 2;
                }

                return 102 - source * 2;
              })
            ),
            final_hp: seeds.map(() => sources.map((source) => 100 - source)),
            last_spurt_decisions: seeds.map(() => sources.map(() => 2)),
            skill_procs: seeds.map(() => ({
              activations: sources.map((source) => [
                source,
                body.input.runners[source].skills[0].skill_id,
                0,
                0,
                10 + source * 2,
                200 + source * 40,
                4 + source * 2,
                1,
                0,
                0
              ]),
              effects: []
            })),
            ...(sample
              ? {
                  first_replay: {
                    schema_version: 3,
                    seed: seeds[0],
                    course_id: body.input.course_id,
                    runner_source_indices: sources,
                    frames: [
                      { time: 0, runners: sources.map(() => motion) },
                      {
                        time: 50,
                        runners: sources.map((source) => ({
                          ...motion,
                          distance: 1250 - source * 50
                        }))
                      },
                      { time: 110, runners: sources.map(() => ({ ...motion, distance: 2600 })) }
                    ],
                    events: []
                  }
                }
              : { report })
          }
        });
      });

      await page.route('**/api/sim/comparison', (route) => {
        const body = route.request().postDataJSON(),
          sources = Array.from({ length: count }, (_, i) => i);

        return route.fulfill({
          json: {
            version: 1,
            source_input_index: body.source_input_index,
            alternatives: body.alternatives.map((a: { name: string }) => [
              a.name,
              {
                schema_version: 5,
                engine_build: 'fixture',
                runs: body.seeds.length,
                seeds: body.seeds,
                finish_order: body.seeds.map(() => sources),
                finish_times: body.seeds.map(() => sources.map((source) => 100 + source * 2)),
                last_spurt_decisions: body.seeds.map(() => sources.map(() => 2))
              }
            ])
          }
        });
      });

      await gotoRaceField(page);
      if (count === 2) await useTwoRunners(page);
      if (count === 18) {
        const copyRunner = page
          .locator('.field .runner')
          .first()
          .getByRole('button', { name: /^Copy / });

        for (let i = 0; i < 9; i++) {
          await copyRunner.click();
        }
      }

      await page.getByLabel('Sampled races', { exact: true }).fill('100');
      await page.getByRole('button', { name: 'Run 100 races', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Edit setup', exact: true })).toBeVisible();
      await expect(page.getByRole('region', { name: 'Race field', exact: true })).toHaveCount(0);
      // One page of sections under the course header, whose tabs jump between them.
      const tabs = page.getByRole('navigation', { name: 'Jump to results section' });
      const tab = (name: string) => tabs.getByRole('button', { name, exact: true }).click();

      await expect(tabs.getByRole('button')).toHaveCount(5);
      for (const name of ['Results', 'Uma details', 'Race', 'Skills', 'Matchups'])
        await expect(tabs.getByRole('button', { name, exact: true })).toBeVisible();

      // Results: every runner's outcome on one line, favourite first; the runners a populate seated stay marked.
      const fieldPanel = page.getByRole('region', { name: 'Field overview', exact: true }),
        favouriteRow = fieldPanel.locator('tbody tr[data-virtual-index="0"]');

      await expect(fieldPanel).toContainText('[Populated]');
      await expect(favouriteRow.locator('[title^="Spurt often reduced"]')).toBeAttached();
      await expect(favouriteRow.locator('[title^="Stamina OK"]')).toBeAttached();

      // Three races stand for the batch: the followed runner's fastest, average and slowest.
      const replays = page.getByRole('region', { name: 'Race replays', exact: true });
      await expect(replays.getByRole('button', { name: /^Watch: / })).toHaveCount(3);
      await expect(replays).toContainText('Fastest race');
      await expect(replays).toContainText('Slowest race');

      // The whole race list stays folded away until it is asked for, each race with a replay to open.
      const races = page.getByRole('region', { name: 'Session races', exact: true });
      await expect(races).toHaveCount(0);
      await page.getByRole('button', { name: 'All races', exact: true }).click();
      await expect(races.getByRole('button', { name: /^Watch race \d+$/ })).toHaveCount(100);

      // Opening a runner follows her in the Uma details, drawn with the multi-race analysis's cards.
      await favouriteRow.getByRole('button', { name: /^Open .+ details$/ }).click();
      const details = page.locator('[data-report-section="runner"]');
      await expect(
        details.getByRole('heading', { name: 'Uma details', exact: true })
      ).toBeInViewport();

      const hpCard = details.getByRole('region', { name: 'HP and spurt summary', exact: true });
      await expect(hpCard).toContainText('Full last spurt');
      await expect(hpCard).toContainText('Recovery scenarios');
      if (count !== 2) {
        await hpCard.scrollIntoViewIfNeeded();
        await expect(hpCard.locator('.chart-host svg')).toHaveCount(1);
      }

      await expect(
        details
          .getByRole('region', { name: 'Placements and mood breakdown', exact: true })
          .locator('.placements li')
      ).toHaveCount(count);
      const behaviour = details.getByRole('region', { name: 'Race behaviour', exact: true });
      const spotStruggle = behaviour.getByRole('row', { name: /Spot struggle/ });

      await behaviour.scrollIntoViewIfNeeded();
      await expect(behaviour).toContainText('Rushed');
      await expect(spotStruggle).toContainText('50/100');
      await expect(spotStruggle.getByRole('cell', { name: '4.0 s', exact: true })).toBeVisible();

      if (count !== 2)
        await expect(
          details.getByRole('region', { name: 'Where the HP goes', exact: true })
        ).toContainText('Max');

      // The next Uma in the switcher is the runner-up.
      const followed = details.locator('.identity-title h3');
      const favourite = await followed.innerText();
      await details.getByRole('button', { name: 'Next Uma', exact: true }).click();
      await expect(followed).not.toHaveText(favourite);
      await details.getByRole('button', { name: 'Previous Uma', exact: true }).click();
      await expect(followed).toHaveText(favourite);

      // Comparing puts another runner's cards beside hers, card for card.
      const compareWith = details.getByRole('combobox', { name: 'Compare with', exact: true });
      await compareWith.click();
      await page.getByRole('option').nth(1).click();
      await expect(details.locator('.identity-title h3')).toHaveCount(2);
      await expect(
        details.getByRole('region', { name: 'HP and spurt summary', exact: true })
      ).toHaveCount(2);
      await expect(
        page.getByRole('region', { name: 'Skill activations', exact: true })
      ).toHaveCount(2);
      await compareWith.click();
      await page.getByRole('option', { name: 'No comparison', exact: true }).click();
      await expect(details.locator('.identity-title h3')).toHaveCount(1);

      // Race: the race replay's chart over the mean race (built from the report, no extra requests), with the
      // skills on its clock and no field stage.
      await tab('Race');
      const meanReplay = page.getByRole('region', { name: 'Mean race replay', exact: true });
      await expect(meanReplay).toBeVisible();
      expect(await meanReplay.locator('figure h3').first().innerText()).toMatch(/^Mean race/);
      if (count === 2) await expect(meanReplay).toContainText('Race telemetry unavailable');
      else {
        await meanReplay.scrollIntoViewIfNeeded();
        await expect(
          meanReplay.getByRole('radiogroup', { name: 'Progression display' })
        ).toHaveCount(0);
        // The mean race keeps only Play, the metrics and the speed: no Progress, step, restart, finish or expand buttons.
        const controls = meanReplay.getByRole('toolbar', {
          name: 'Playback and telemetry controls'
        });

        await expect(controls.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
        for (const name of ['Restart', '−1s', '+1s', 'Finish', 'Expand Race telemetry'])
          await expect(controls.getByRole('button', { name, exact: true })).toHaveCount(0);
        await expect(
          controls
            .getByRole('combobox', { name: 'Telemetry metric', exact: true })
            .or(controls.getByRole('button', { name: 'Telemetry display options', exact: true }))
        ).toBeVisible();

        await meanReplay.locator('.telemetry-track').scrollIntoViewIfNeeded();
        const telemetry = meanReplay.locator('.telemetry-track .chart-host svg');
        await expect(telemetry).toHaveCount(1);
        // Hovering must not reorder the lines: Safari stops painting lines whose clip paths are renumbered.
        const clippedLines = () =>
          telemetry
            .locator('g[clip-path]')
            .evaluateAll((groups) =>
              groups.map(
                (group) =>
                  group.getAttribute('clip-path') +
                  ' ' +
                  group.firstElementChild?.getAttribute('d')?.length
              )
            );

        const restingLines = await clippedLines();
        const plot = (await telemetry.boundingBox())!;
        for (let x = plot.x + 2; x < plot.x + plot.width - 2; x += 4) {
          await page.mouse.move(x, plot.y + plot.height / 2);
          expect(await clippedLines()).toEqual(restingLines);
        }

        await page.mouse.move(0, 0);
        // Skills sit on the chart's own clock, for the followed runner.
        const skillStrips = meanReplay.getByRole('region', {
          name: 'Skills over the race',
          exact: true
        });

        const skillRow = skillStrips
          .getByRole('button', { name: /fires in \d+% of races/ })
          .first();
        await expect(skillRow).toBeVisible();
        await expect(skillRow.locator('.active, .instant')).toBeAttached();
        await expect(skillRow.locator('.range')).toBeAttached();
        await skillRow.hover();
        await expect(page.getByRole('tooltip').filter({ hasText: 'fires in' })).toBeVisible();
        await expect(skillStrips.locator('.who')).toHaveText(favourite);
        const clock = controls.locator('p strong'),
          before = await clock.innerText();

        await skillRow.click();
        await expect(clock).not.toHaveText(before);
      }

      expect(replayRequests).toBe(0);

      // Skills: how often each learned skill activates, as the multi-race analysis lists it; worth needs its own run.
      await tab('Skills');
      const skills = page.getByRole('region', { name: 'Skills', exact: true });
      const activations = skills.getByRole('region', { name: 'Skill activations', exact: true });
      await expect(activations.locator('tbody tr[data-virtual-index]').first()).toContainText('%');
      // Every race was simulated, so the table says why a skill stayed silent instead of estimating it.
      await expect(activations.locator('thead').first()).toContainText('Wit fail');
      await expect(activations.locator('thead').first()).not.toContainText('Wit norm');
      // On a phone too the table keeps to the card's width: the figures take fixed columns and the skill the rest.
      const sidewaysOverflow = await activations
        .getByRole('region', { name: /skill activations.* scroll area$/ })
        .first()
        .evaluate((wrap) => wrap.scrollWidth - wrap.clientWidth);
      expect(sidewaysOverflow).toBeLessThanOrEqual(1);

      const impact = skills.getByRole('region', { name: 'Skill impact', exact: true });
      await expect(impact).toContainText('Not measured yet');
      await impact.getByRole('button', { name: /^Measure \d+ skills/ }).click();
      await expect(
        impact.getByRole('button', { name: 'All skills measured', exact: true })
      ).toBeDisabled({ timeout: 20_000 });

      await expect(impact.getByRole('button', { name: 'Measure', exact: true })).toHaveCount(0);
      await expect(
        impact
          .getByRole('table', { name: /^Skill impact for / })
          .locator('.value')
          .first()
      ).toContainText(' L');

      const builds = page.getByRole('region', { name: 'Alternative builds', exact: true });
      await builds.getByRole('button', { name: 'Add alternative', exact: true }).click();
      const editor = page.getByRole('dialog', { name: 'Edit Uma', exact: true });
      await editor.getByLabel('Name', { exact: true }).fill('Test alternative');
      await editor.getByRole('button', { name: 'Save Uma', exact: true }).click();
      await builds.getByRole('button', { name: 'Run comparison', exact: true }).click();
      // An alternative reads like a matchup against the current build: its figures, then its lead in every race.
      const alternativeRows = builds.getByRole('listitem', {
        name: 'Test alternative',
        exact: true
      });
      await expect(alternativeRows).toHaveCount(1);
      await expect(
        alternativeRows.locator('.tile', { hasText: 'Gain' }).locator('strong')
      ).toBeVisible();
      await expect(alternativeRows.locator('.facts dt')).toHaveText([
        'Stats',
        'Aptitude',
        'Skills',
        'Changes'
      ]);
      await expect(alternativeRows).toContainText('Same build');
      // The fixture's alternative finishes earlier over the batch, so it is called faster and its gain reads green.
      await expect(alternativeRows.locator('.verdict.better')).toHaveText('Faster');
      await expect(alternativeRows.locator('.tile.good', { hasText: 'Gain' })).toHaveCount(1);
      // The words for either side share the tick line: ahead in green on the left, behind in red on the right.
      await expect(alternativeRows.locator('.axis .side')).toHaveCount(2);
      await expect(alternativeRows.locator('.axis .side.good')).toContainText('ahead');
      await expect(alternativeRows.locator('.axis .side.bad')).toContainText('behind');
      await builds.getByRole('button', { name: 'Remove Test alternative', exact: true }).click();
      await expect(alternativeRows).toHaveCount(0);

      // Matchups: every runner against every other, strongest first; runner 0 finishes ahead of runner 1 in 70 races.
      await tab('Matchups');
      const headToHead = page.getByRole('figure', { name: 'Head-to-head' });
      await expect(headToHead.locator('tbody tr')).toHaveCount(count);
      await expect(headToHead.locator('td.self')).toHaveCount(count);
      await expect(headToHead.locator('td[title*=" in 70 of 100 races"]')).toHaveCount(1);
      // Every other runner gets one line against the baseline, and the favourite's rival is ahead in 30 races.
      const fieldFinishes = page.getByRole('figure', { name: 'Who finishes ahead' });
      await expect(fieldFinishes.locator('.line:not(.head):not(.foot)')).toHaveCount(count - 1);
      await expect(fieldFinishes).toContainText('30.0%');

      await page.getByRole('button', { name: /^Setup, clocks and engine/ }).click();
      const downloadPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Download data', exact: true }).click();
      const exported = JSON.parse(readFileSync((await (await downloadPromise).path())!, 'utf8'));
      expect(exported.input).toEqual(submitted);
      expect(exported.result.report.samples).toBe(100);

      // A race from the history replays below, and the header gains a tab for it.
      await races.getByRole('button', { name: 'Watch race 2', exact: true }).click();
      await expect(page.locator('.sample-heading')).toContainText('Race 2 of 100');
      await expect(tabs.getByRole('button', { name: 'Race replay', exact: true })).toBeVisible();
      await expect.poll(() => replayRequests).toBe(1);
      await page.getByRole('button', { name: 'Edit setup', exact: true }).click();
      await page.getByRole('button', { name: 'See result', exact: true }).click();
      expect(replayRequests).toBe(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      );
      expect(errors).toEqual([]);
    }
  );

test('Default comparison uses complete CM builds and Veterans is a collection picker', async ({
  page
}) => {
  await page.goto('/simulator/race');
  await loadExampleField(page);
  await expect(page.locator('.field .runner')).toHaveCount(9);
  await expect(page.locator('.field .team-indicator')).toHaveText([
    'Blue team',
    'Blue team',
    'Blue team',
    'Purple team',
    'Purple team',
    'Purple team',
    'Amber team',
    'Amber team',
    'Amber team'
  ]);
  const first = page.locator('.field .runner').first();
  await expect(
    first.getByRole('button', { name: 'Skills for Silence Suzuka', exact: true })
  ).toHaveText('21 skills');
  await first.getByRole('button', { name: 'Skills for Silence Suzuka', exact: true }).click();
  const skillList = page.getByRole('dialog', { name: 'Skills for Silence Suzuka', exact: true });
  await expect(skillList.locator('.all-skills li')).toHaveCount(21);
  await page.keyboard.press('Escape');
  await first.getByRole('button', { name: 'Assign team for Silence Suzuka', exact: true }).click();
  const colors = page.getByRole('dialog', { name: 'Assign team for Silence Suzuka', exact: true });
  await expect(colors.locator('.swatch')).toHaveCount(5);
  await colors.getByRole('button', { name: 'Purple team', exact: true }).click();
  await expect(first.locator('.team-indicator')).toHaveText('Purple team');
  await first.getByRole('button', { name: 'Edit Silence Suzuka', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit Uma', exact: true });
  await expect
    .poll(async () => Number(await editor.locator('.skills .count').innerText()))
    .toBeGreaterThanOrEqual(17);
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Choose from Veterans', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Choose from Veterans', exact: true });
  await expect(picker).toBeVisible();
  await expect(picker.locator('input[type=file]')).toHaveCount(0);
  // An empty collection points to the Veterans page, where the game export is uploaded.
  await expect(picker.getByRole('link', { name: 'Go to Veterans', exact: true })).toHaveAttribute(
    'href',
    '/veterans'
  );
});

test('Veterans already in the race field show as added in the picker', async ({ page }) => {
  const imports = [100101, 100201].map((card, index) => ({
    ...veteran,
    id: 100 + index,
    member_id: null,
    trained_chara_id: 90001 + index,
    card_id: card,
    skill_array: [],
    skills: []
  }));

  await page.goto('/veterans');
  await page.locator('.collection-controls input[type=file]').setInputFiles({
    name: 'veterans.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ veterans: imports }))
  });
  await expect(page.locator('.feedback')).toContainText('2');

  await page.goto('/simulator/race');
  const picker = page.getByRole('dialog', { name: 'Choose from Veterans', exact: true });
  const openPicker = async () => {
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Choose from Veterans', exact: true }).click();
    await expect(picker.locator('.row')).toHaveCount(2);
  };

  await openPicker();
  const chosenName = await picker.locator('.row .name').first().innerText();
  await picker.locator('.row').first().getByRole('checkbox').check();
  await picker.getByRole('button', { name: 'Add 1 to the field', exact: true }).click();
  await expect(picker).toBeHidden();

  await openPicker();
  const chosenRow = picker.locator('.row', {
    has: page.locator('.name', { hasText: chosenName })
  });
  const otherRow = picker.locator('.row', {
    hasNot: page.locator('.name', { hasText: chosenName })
  });

  await expect(chosenRow.locator('.added-tag')).toHaveText('Added');
  await expect(chosenRow.getByRole('checkbox')).toBeChecked();
  await expect(chosenRow.getByRole('checkbox')).toBeDisabled();
  await expect(otherRow.locator('.added-tag')).toHaveCount(0);
  await expect(otherRow.getByRole('checkbox')).not.toBeChecked();
  await expect(otherRow.getByRole('checkbox')).toBeEnabled();
  await expect(
    picker.getByRole('button', { name: 'Add to the field', exact: true })
  ).toBeDisabled();
});

// Find my best team is hidden for the initial release; restore with its buttons.
test.skip('CM Data opens a Veteran search with common benchmark opponents, seeds and conditions', async ({
  page
}) => {
  const imports = [100101, 100102, 100201, 100301].map((card, index) => ({
    ...veteran,
    id: 100 + index,
    member_id: null,
    trained_chara_id: 90001 + index,
    card_id: card,
    skill_array: [],
    skills: []
  }));

  await page.goto('/veterans');
  await page.locator('.collection-controls input[type=file]').setInputFiles({
    name: 'veterans.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ veterans: imports }))
  });

  await expect(page.locator('.feedback')).toContainText('4');
  await page.route('https://uma.moe/api/simdata/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/teams'))
      expect(JSON.parse(new URL(route.request().url()).searchParams.get('slots')!)).toEqual([
        {},
        {},
        {}
      ]);
    const team = cm.teams.teams.find(
      (team: { id: string }) => team.id === decodeURIComponent(path.split('/').at(-1)!)
    );

    return route.fulfill({
      json: path.endsWith('/manifest')
        ? cm.manifest
        : path.endsWith('/summary')
          ? cm.summary
          : path.endsWith('/teams')
            ? cm.teams
            : { snapshotId: cm.summary.snapshotId, team, skills: {} }
    });
  });

  let called = false;
  await page.route('**/api/sim/batch', (route) => {
    const body = route.request().postDataJSON();
    called = true;
    expect(body.races).toHaveLength(8);
    for (const race of body.races) {
      expect(race.course_id).toBe(10506);
      expect(race.setup).toMatchObject({
        race_instance_id: 800023,
        season: 4,
        weather: 2,
        // CM20 ran on Good going.
        ground_condition: 2,
        start_time_type: 1
      });

      expect(race.runners.map((runner: { team_id: number }) => runner.team_id)).toEqual([
        1, 1, 1, 2, 2, 2, 3, 3, 3
      ]);
      expect(race.runners.every((runner: { motivation: number }) => runner.motivation === 5)).toBe(
        true
      );
    }

    for (let index = 0; index < 4; index++) {
      expect(body.races[index].seed).toBe(body.races[index + 4].seed);
      expect(body.races[index].runners.slice(3)).toEqual(body.races[index + 4].runners.slice(3));
      expect(
        body.races[index].runners.map((runner: { frame_order: number }) => runner.frame_order)
      ).toEqual(
        body.races[index + 4].runners.map((runner: { frame_order: number }) => runner.frame_order)
      );
    }

    expect(
      body.races[0].runners.slice(3).map((runner: { stats: unknown }) => runner.stats)
    ).not.toEqual(body.races[1].runners.slice(3).map((runner: { stats: unknown }) => runner.stats));
    return route.fulfill({
      json: {
        schema_version: 3,
        engine_builds: { fixture: 'same' },
        results: body.races.map((race: { seed: number }, index: number) => ({
          seed: race.seed,
          finish_order: (index < 4 ? index < 3 : index === 4)
            ? [0, 1, 2, 3, 4, 5, 6, 7, 8]
            : [3, 0, 1, 2, 4, 5, 6, 7, 8]
        }))
      }
    });
  });

  await page.goto('/competitive/cm-data');
  await page.getByRole('link', { name: 'Find my best team', exact: true }).click();
  const search = page.getByRole('dialog', { name: 'Find my best team', exact: true });
  await expect(search.getByText(/races two of these \d+ leading teams/)).toBeVisible();
  // Every Veteran with stats is picked to start with: four builds of three characters make two teams.
  await expect(search.getByRole('region', { name: 'Your Veterans' })).toContainText(
    '4 picked, 2 teams'
  );

  await search.getByLabel('Races per team', { exact: true }).fill('4');
  await search.getByRole('button', { name: 'Find the best team', exact: true }).click();
  await expect(search.getByText('8 of 8 races done', { exact: true })).toBeVisible();
  const best = search.getByRole('region', { name: 'Best teams' });
  await expect(best).toContainText('75.0%');
  await expect(best).toContainText('places 1.25 on average');
  await search.getByRole('button', { name: 'Race this team', exact: true }).click();
  await expect(page.locator('.field .runner')).toHaveCount(9);
  await expandField(page);
  await expect(page.getByRole('combobox', { name: 'Course', exact: true })).toHaveValue(
    'Turf 2,500 m (Right)'
  );

  expect(called).toBe(true);
});

test.skip('Veteran collection search evaluates every legal team and imports the selected pairing', async ({
  page
}) => {
  const imports = [100101, 100102, 100201, 100301].map((card, index) => ({
    ...veteran,
    id: 100 + index,
    member_id: null,
    trained_chara_id: 90001 + index,
    card_id: card,
    skill_array: [],
    skills: []
  }));

  await page.goto('/veterans');
  await page.locator('.collection-controls input[type=file]').setInputFiles({
    name: 'veterans.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ veterans: imports }))
  });

  await expect(page.locator('.feedback')).toContainText('4');
  await page.goto('/simulator/race');
  await useTwoRunners(page);
  for (let index = 0; index < 4; index++) {
    await page.getByRole('button', { name: 'Add Uma', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Add Uma', exact: true })
      .getByRole('button', { name: 'Save Uma', exact: true })
      .click();
  }

  const calls: unknown[] = [];
  await page.route('**/api/sim/batch', (route) => {
    const body = route.request().postDataJSON();
    calls.push(body);
    expect(body.races).toHaveLength(4);
    for (const race of body.races)
      expect(race.runners.map((runner: { team_id: number }) => runner.team_id)).toEqual([
        1, 1, 1, 2, 2, 2, 3, 3, 3
      ]);
    return route.fulfill({
      json: {
        schema_version: 3,
        engine_builds: { fixture: 'same-resources' },
        results: body.races.map((race: { seed: number }) => ({
          seed: race.seed,
          finish_order: [0, 1, 2, 3, 4, 5, 6, 7, 8]
        }))
      }
    });
  });

  await page.getByRole('button', { name: 'Find my best team', exact: true }).click();
  const search = page.getByRole('dialog', { name: 'Find my best team', exact: true });
  const pool = search.getByRole('region', { name: 'Your Veterans' });
  await expect(pool).toContainText('4 picked, 2 teams');
  // Unticking one Special Week build leaves one team; ticking it again brings both back.
  await pool.getByRole('checkbox', { name: 'Special Week' }).first().uncheck();
  await expect(pool).toContainText('3 picked, 1 team');
  await pool.getByRole('checkbox', { name: 'Special Week' }).first().check();
  await expect(pool).toContainText('4 picked, 2 teams');
  await search.getByLabel('Races per team', { exact: true }).fill('2');
  await search.getByRole('button', { name: 'Find the best team', exact: true }).click();
  await expect(search.getByText('4 of 4 races done', { exact: true })).toBeVisible();
  await search.getByRole('button', { name: 'Race this team', exact: true }).click();
  await expect(page.locator('.field .runner')).toHaveCount(9);
  expect(calls).toHaveLength(1);
  // Veterans are ticked and added to the field together.
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Choose from Veterans', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Choose from Veterans', exact: true });
  await picker.getByRole('checkbox').nth(0).check();
  await picker.getByRole('checkbox').nth(1).check();
  await picker.getByRole('button', { name: 'Add 2 to the field', exact: true }).click();
  await expect(page.locator('.field .runner')).toHaveCount(11);
});

test('captured CM builds transfer to the simulator with the exact course and skill levels', async ({
  page
}) => {
  await page.route('https://uma.moe/api/simdata/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const team = cm.teams.teams.find(
      (team: { id: string }) => team.id === decodeURIComponent(path.split('/').at(-1)!)
    );

    const payload = path.endsWith('/manifest')
      ? cm.manifest
      : path.endsWith('/summary')
        ? cm.summary
        : path.endsWith('/team-distribution')
          ? cm.distribution
          : path.endsWith('/teams')
            ? cm.teams
            : { snapshotId: cm.summary.snapshotId, team, skills: {} };

    return route.fulfill({ json: payload });
  });

  await page.goto('/competitive/cm-data?tab=archetypes');
  await page.getByRole('button', { name: 'View team 1 details', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Team details', exact: true });
  await dialog.getByRole('button', { name: 'Add team to lobby', exact: true }).click();
  await page.keyboard.press('Escape');
  await page
    .getByRole('complementary', { name: 'Lobby', exact: true })
    .getByRole('button', { name: 'Open in simulator', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Race simulator', exact: true })).toBeVisible();
  await expect(page.locator('.field .runner')).toHaveCount(3);

  await page.route('**/api/sim/monte-carlo', (route) => {
    const body = route.request().postDataJSON(),
      count = body.input.runners.length;

    return route.fulfill({
      json: {
        schema_version: 5,
        engine_build: 'fixture',
        runs: 1,
        seeds: body.seeds,
        finish_order: [Array.from({ length: count }, (_, index) => index)],
        finish_times: [Array.from({ length: count }, (_, index) => 150 + index)],
        final_hp: [Array.from({ length: count }, () => 100)],
        last_spurt_decisions: [Array.from({ length: count }, () => 2)],
        skill_procs: [
          {
            activations: [
              [0, body.input.runners[0].skills[0].skill_id, 0, 20, 30, 600, 4, 1, 0, 0]
            ],
            effects: []
          }
        ],
        skills: [
          {
            source_input_index: 0,
            skill_id: body.input.runners[0].skills[0].skill_id,
            runs_triggered: 1,
            trigger_probability: 1,
            total_activations: 1,
            mean_activation_distance_m: 600
          }
        ]
      }
    });
  });

  await page.getByRole('button', { name: 'Run one race', exact: true }).click();
  await expect(
    page
      .getByRole('region', { name: 'Skill activations', exact: true })
      .locator('tbody tr[data-virtual-index]')
      .first()
  ).toContainText('100.0%');

  await expect(page.getByRole('button', { name: 'Full race analysis', exact: true })).toHaveCount(
    0
  );

  await expect(
    page
      .getByRole('region', { name: 'Session races', exact: true })
      .getByRole('button', { name: /^Watch race \d+$/ })
  ).toHaveCount(1);
});

test('CM builds from the captured teams page can be assigned to teams', async ({ page }) => {
  const ids = [
    ...new Set<number>(
      cm.teams.teams.flatMap((team: { members: { skills: [number, number][] }[] }) =>
        team.members.flatMap((member) => member.skills.map(([id]) => id))
      )
    )
  ];

  await page.route('**/resources/**/skills.json*', (route) =>
    route.fulfill({
      json: ids.map((id) => ({
        skill_id: id,
        name: 'Learned skill ' + id,
        rarity: 1,
        icon: '',
        base_cost: 125
      }))
    })
  );

  await page.route('https://uma.moe/api/simdata/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const team = cm.teams.teams.find(
      (team: { id: string }) => team.id === decodeURIComponent(path.split('/').at(-1)!)
    );

    return route.fulfill({
      json: path.endsWith('/manifest')
        ? cm.manifest
        : path.endsWith('/summary')
          ? cm.summary
          : path.endsWith('/team-distribution')
            ? cm.distribution
            : path.endsWith('/teams')
              ? cm.teams
              : { snapshotId: cm.summary.snapshotId, team, skills: {} }
    });
  });

  await page.goto('/competitive/cm-data?tab=archetypes');
  await page.getByRole('button', { name: 'View team 1 details', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Team details', exact: true })
    .getByRole('button', { name: 'Add team to lobby', exact: true })
    .click();
  await page.keyboard.press('Escape');
  await page
    .getByRole('complementary', { name: 'Lobby', exact: true })
    .getByRole('button', { name: 'Open in simulator', exact: true })
    .click();

  await expandField(page);
  await expect(page.locator('.field .runner')).toHaveCount(3);
  await expect(page.getByRole('combobox', { name: 'Course', exact: true })).toHaveValue(
    'Turf 2,500 m (Right)'
  );

  const first = page.locator('.field .runner').first();
  const sp =
    new Set(cm.teams.teams[0].members[0].skills.map(([id]: [number, number]) => id)).size * 125;

  await first.getByRole('button', { name: /^Edit / }).click();
  const editor = page.getByRole('dialog', { name: 'Edit Uma', exact: true });
  await expect
    .poll(async () =>
      Number((await editor.locator('.head > .skill-points').innerText()).replace(/[^0-9]/g, ''))
    )
    .toBe(sp);
  await editor.getByRole('button', { name: 'Team color', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Team color', exact: true })
    .getByRole('button', { name: 'Purple team', exact: true })
    .click();

  await editor.getByRole('button', { name: 'Save Uma', exact: true }).click();
  await expect(first.locator('.team-indicator')).toHaveText('Purple team');

  await page.route('**/api/sim/monte-carlo', (route) => {
    const body = route.request().postDataJSON();
    expect(body.input.course_id).toBe(10506);
    expect(body.input.setup.race_instance_id).toBe(800023);
    expect(body.input.runners.map((runner: { team_id: number }) => runner.team_id)).toEqual([
      2, 1, 1
    ]);
    expect(body.input.runners[0].stats.speed).toBe(cm.teams.teams[0].members[0].stats[0]);
    expect(body.input.runners[0].skills[0]).toEqual({
      skill_id: cm.teams.teams[0].members[0].skills[0][0],
      level: cm.teams.teams[0].members[0].skills[0][1]
    });

    return route.fulfill({
      json: {
        schema_version: 5,
        engine_build: 'fixture',
        runs: 1,
        seeds: body.seeds,
        finish_order: [[0, 1, 2]],
        finish_times: [[100, 101, 102]]
      }
    });
  });

  await page.getByRole('button', { name: 'Run one race', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'The race at a glance', exact: true })
  ).toBeVisible();
});

test('Color teams support custom colors, direct row actions and independent runners', async ({
  page
}) => {
  await page.goto('/simulator/race');
  await loadExampleField(page);
  const field = page.getByRole('region', { name: 'Race field', exact: true }),
    first = field.locator('.runner').first();

  await first.getByRole('button', { name: 'Assign team for Silence Suzuka', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Assign team for Silence Suzuka', exact: true });
  await expect(picker.locator('.swatch')).toHaveCount(5);
  await picker.getByLabel('Add team color', { exact: true }).evaluate((node) => {
    const input = node as HTMLInputElement;
    input.value = '#123abc';
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });

  await expect(picker).not.toBeVisible();
  await expect(first.locator('.team-indicator')).toHaveText('#123ABC team');
  await expect(first.locator('.team-indicator>i')).toHaveCSS(
    'background-color',
    'rgb(18, 58, 188)'
  );
  const second = field.locator('.runner').nth(1);
  await second.getByRole('button', { name: 'Assign team for Agnes Tachyon', exact: true }).click();
  const other = page.getByRole('dialog', { name: 'Assign team for Agnes Tachyon', exact: true });
  await expect(other.locator('.swatch')).toHaveCount(6);
  await other.getByRole('button', { name: '#123ABC team', exact: true }).click();
  await first.getByRole('button', { name: 'Copy Silence Suzuka', exact: true }).click();
  await expect(field.locator('.runner')).toHaveCount(10);
  const copy = field.locator('.runner').filter({ hasText: 'Silence Suzuka copy' });
  await expect(copy.locator('.team-indicator')).toHaveText('#123ABC team');
  await copy.getByRole('button', { name: 'Delete Silence Suzuka copy', exact: true }).click();
  await expect(field.locator('.runner')).toHaveCount(9);
  await first.getByRole('button', { name: 'Edit Silence Suzuka', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit Uma', exact: true });
  await editor.getByRole('button', { name: 'Team color', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Team color', exact: true })
    .getByRole('button', { name: 'Blue team', exact: true })
    .click();

  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(first.locator('.team-indicator')).toHaveText('#123ABC team');
  await second.getByRole('button', { name: 'Assign team for Agnes Tachyon', exact: true }).click();
  await other.getByRole('button', { name: 'No team', exact: true }).click();
  await expect(second.locator('.team-indicator')).toHaveText('No team');
  let sent = false;
  await page.route('**/api/sim/monte-carlo', (route) => {
    const body = route.request().postDataJSON();
    sent = true;
    expect(body.input.runners.map((runner: { team_id: number }) => runner.team_id)).toEqual([
      6, 0, 1, 2, 2, 2, 3, 3, 3
    ]);
    expect(body.input.runners[0].team_color).toBeUndefined();
    return route.fulfill({
      json: {
        schema_version: 5,
        engine_build: 'fixture',
        runs: 1,
        seeds: body.seeds,
        finish_order: [[0, 1, 2, 3, 4, 5, 6, 7, 8]],
        finish_times: [[100, 101, 102, 103, 104, 105, 106, 107, 108]]
      }
    });
  });

  await page.getByRole('button', { name: 'Run one race', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edit setup', exact: true })).toBeVisible();
  expect(sent).toBe(true);
  await page.getByRole('button', { name: 'Edit setup', exact: true }).click();
  await expect(first.locator('.team-indicator')).toHaveText('#123ABC team');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Setup shows a compact card per runner with her stats, skill points, skill count and team', async ({
  page
}) => {
  const ordinarySkills = [
    200132, 200142, 200431, 200532, 200691, 200831, 200841, 200851, 200861, 200871, 200891, 200911,
    200921, 200941, 201152, 201601, 201621, 201641, 202051
  ];

  await page.route('**/resources/**/skills.json*', (route) =>
    route.fulfill({
      json: [
        ...JSON.parse(readFileSync('tests/fixtures/resources/skills.json', 'utf8')),
        ...ordinarySkills.map((skill_id, index) => ({
          skill_id,
          name: 'Learned skill ' + skill_id,
          rarity: 1,
          base_cost: 100 + index * 10
        })),
        { skill_id: 110071, name: '564 Escapades', rarity: 4, unique: true }
      ]
    })
  );

  await page.route('**/resources/**/character.json*', (route) =>
    route.fulfill({
      json: [{ id: '100201', name: 'Silence Suzuka', subtitle: 'Original', isReleased_en: true }]
    })
  );

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/simulator/race');
  await loadExampleField(page);
  const cards = page.locator('.field .runner'),
    first = cards.first(),
    skillList = first.getByRole('button', { name: 'Skills for Silence Suzuka', exact: true });

  // Wide, one card per runner, three a row.
  await expect(cards).toHaveCount(9);
  const cardTops = async () =>
    cards.evaluateAll((nodes) =>
      nodes.slice(0, 4).map((node) => Math.round(node.getBoundingClientRect().top))
    );

  const [firstTop, secondTop, thirdTop, fourthTop] = await cardTops();
  expect([secondTop, thirdTop]).toEqual([firstTop, firstTop]);
  expect(fourthTop).toBeGreaterThan(firstTop!);
  // Two lines a card: her name, outfit and style beside her buttons, then her five stats beside her SP and skills.
  await expect(first.locator('.team-indicator')).toHaveText('Blue team');
  await expect(first.locator('h3')).toHaveText('Silence Suzuka');
  await expect(first.locator('.identity')).toContainText('Original');
  await expect(first.locator('.skill-points')).toHaveText(/3[.,]810/);
  await expect(skillList).toHaveText('21 skills');
  await expect(first.locator('.skill-chip:visible')).toHaveCount(0);
  const portrait = await first.locator('.art').boundingBox();
  expect(portrait!.width).toBeGreaterThanOrEqual(48);
  expect(portrait!.height).toBeGreaterThanOrEqual(48);
  expect(await first.locator('.row-tools .ui-button').allInnerTexts()).toEqual(['', '', '']);
  const statTops = await first
    .locator('.stats [data-stat]')
    .evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().top)));

  const nameTop = await first
    .locator('h3')
    .evaluate((node) => Math.round(node.getBoundingClientRect().top));

  expect(statTops).toHaveLength(5);
  expect(new Set(statTops).size).toBe(1);
  expect(statTops[0]).toBeGreaterThan(nameTop);
  // On a phone the cards stack and nothing scrolls sideways.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(async () => {
      const [top, next] = await cardTops();
      return next! > top!;
    })
    .toBe(true);

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // The full list: own unique first, then the rest by base SP cost.
  await skillList.click();
  const list = page.getByRole('dialog', { name: 'Skills for Silence Suzuka', exact: true });
  await expect(list.locator('.all-skills li')).toHaveCount(21);
  await expect(list.locator('.all-skills li').first()).toHaveClass(/owned-unique/);
  await expect(list.locator('.skill-level').first()).toHaveText('Lv 5');
  await expect(list.locator('.skill-cost').nth(1)).toContainText('SP');
  const costs = await list
    .locator('.all-skills li:not(.owned-unique)')
    .evaluateAll((nodes) => nodes.map((node) => Number(node.getAttribute('data-sp'))));

  expect(costs).toEqual([...costs].sort((a, b) => b - a));
  await page.keyboard.press('Escape');
  await expect(skillList).toBeFocused();
});

test('HP calculator offers only the HP debuffs its race allows', async ({ page }) => {
  const debuff = (skill_id: number, name: string, rarity: number, conditions: string) => ({
    skill_id,
    name,
    rarity,
    conditions,
    icon: 'utx_ico_skill_30051.webp'
  });
  const debuffs = [
    { ...debuff(201221, 'Stamina Siphon', 2, 'distance_type==4&phase_random==1'), modifier: -100 },
    { ...debuff(201441, 'All-Seeing Eyes', 2, 'phase_random==2'), modifier: -300 },
    { ...debuff(201022, 'Sprint Drain', 1, 'distance_type==1&phase_random==0'), modifier: -100 }
  ];

  await page.route('**/resources/**/skills.json*', (route) => route.fulfill({ json: debuffs }));
  await page.route('**/resources/**/simulator_skills.json*', (route) =>
    route.fulfill({
      json: {
        skills: debuffs.map(({ skill_id, conditions, modifier }) => ({
          skill_id,
          alternatives: [
            {
              base_duration: 0,
              precondition: '',
              condition: conditions,
              effects: [{ effect_type: 9, modifier, target: 9 }]
            }
          ]
        }))
      }
    })
  );

  await page.goto('/simulator/hp');
  const counts = page.getByRole('region', { name: 'HP debuffs', exact: true });
  const siphon = counts.getByRole('spinbutton', { name: 'Stamina Siphon from rivals' });

  // Debuffs are counted by tier: on this 2,500 m race a gold one is Stamina Siphon.
  const triggers = page.getByRole('region', { name: 'Included skills and triggers' });
  await counts.getByRole('spinbutton', { name: 'Gold HP debuffs from rivals' }).fill('1');
  await expect(triggers).toContainText('Stamina Siphon ×1');

  // By skill they are counted instead, never on top. The sprint debuff has no counter here.
  await expect(siphon).toBeHidden();
  await counts.getByRole('radio', { name: 'Detailed' }).click();
  await expect(siphon).toHaveValue('0');
  await expect(counts).not.toContainText('Sprint Drain');
  await expect(page.getByText('Stamina Siphon ×1')).toBeHidden();

  await siphon.fill('2');
  await expect(triggers).toContainText('Stamina Siphon ×2');

  // The same counts can mean hits on her instead, and the page remembers both choices.
  await expect(counts.getByRole('radio', { name: 'Debuffs in race' })).toBeChecked();
  await counts.getByRole('radio', { name: 'Debuffs hitting her' }).click();

  await page.reload();
  await expect(siphon).toHaveValue('2');
  await expect(counts.getByRole('radio', { name: 'Debuffs hitting her' })).toBeChecked();

  await counts.getByRole('button', { name: 'Clear HP debuffs', exact: true }).click();
  await expect(siphon).toHaveValue('0');
  await counts.getByRole('button', { name: 'Undo clear HP debuffs', exact: true }).click();
  await expect(siphon).toHaveValue('2');

  // The counts by tier are still there.
  await counts.getByRole('radio', { name: 'Simple' }).click();
  await expect(counts.getByRole('spinbutton', { name: 'Gold HP debuffs from rivals' })).toHaveValue(
    '1'
  );
  await expect(triggers).toContainText('Stamina Siphon ×1');
});

test('HP calculator races her many times and answers with how often she spurts at top speed', async ({
  page
}) => {
  type Sent = {
    samples: number;
    seed: number;
    simulated_field: boolean;
    uma: { stats: { stamina: number } };
    effects: {
      count: number;
      hp_percent: number;
      start_distance_m: number;
      end_distance_m?: number;
    }[];
    extra_skills: { count: number; stretch: string; target_speed_add_mps: number }[];
    forced_modes?: { rushed?: boolean };
  };

  let sent: Sent | undefined,
    rushes = 0,
    fail: false | 'old' | 'down' = false,
    requests = 0,
    spares = [141, 141, 141, 141, 141, 141, 141, 141, 141, 141];

  // Ten sampled races: spare HP at the spurt decision per race; the fifth is the median one the result carries.
  const reply = () => {
    const n = spares.length,
      finish = spares.map((spare) => Math.max(0, 5 + spare));

    const distribution = {
      seeds: spares.map((_, i) => 1 + i),
      check_hp: spares.map((spare) => 771 + spare),
      full_spurt_need_hp: spares.map(() => 771),
      check_distance_m: spares.map(() => 1668),
      first_spurt_result: spares.map((spare) => (spare >= 0 ? 1 : 8)),
      last_spurt_decision: spares.map((spare) => (spare >= 0 ? 1 : spare > -60 ? 2 : 8)),
      remaining_hp: finish,
      hp_deficit: spares.map(() => 0),
      exhausted_distance_m: spares.map(() => null),
      finish_time_seconds: spares.map(() => 149.284),
      recovered_hp: spares.map(() => 443),
      debuff_hp_loss: spares.map(() => 0),
      wasted_recovery_hp: spares.map(() => 0),
      consumed_before_check_hp: spares.map((spare) => 2614 + 443 - 771 - spare),
      recovered_before_check_hp: spares.map(() => 443),
      debuff_before_check_hp: spares.map(() => 0),
      effect_rate_before_check: spares.map(() => 0.055),
      effect_rate: spares.map(() => 0.055),
      full_spurt_margin_hp: spares,
      needed_max_hp: spares.map((spare) => 2614 - spare),
      hp_loss_seconds: spares.map((spare) => Math.max(0, -spare) / 200),
      rushed: spares.map((_, i) => i === 3),
      hp_band: {
        distance_m: [0, 1250, 2500],
        p10: [2614, 1500, 100],
        p50: [2614, 1600, 146],
        p90: [2614, 1700, 200]
      },
      median: 4
    };

    const modes = (seconds: number) =>
      Array.from({ length: 24 }, (_, section) => (section === 1 ? seconds : 0));

    return {
      model: 'simulated_field',
      course_id: 10506,
      seed: 5,
      survived: true,
      full_spurt: false,
      max_hp: 2614,
      remaining_hp: finish[4],
      hp_deficit: 0,
      minimum_hp: finish[4],
      consumed_hp: 2911,
      recovered_hp: 443,
      debuff_hp_loss: 0,
      wasted_recovery_hp: 0,
      effects_applied: 1,
      skill_activations: [
        { skill_id: 200012, time_seconds: 0, distance_m: 0 },
        { skill_id: 200351, time_seconds: 56.2, distance_m: 1120 }
      ],
      skill_hp: [
        { skill_id: 200012, hp: -6.2 },
        { skill_id: 200351, hp: 131.4 }
      ],
      exhausted_at: null,
      finish_time_seconds: 149.284,
      last_spurt_start_distance_m: 1668,
      last_spurt_decision: distribution.last_spurt_decision[4],
      spurt_calculation_times: [97.2],
      spurt_calculation_distances: [1668],
      check_hp: [771 + spares[4]!],
      full_spurt_need_hp: [771],
      spurt_calculation_results: [1],
      mode_seconds: { pace_down: modes(1.2), rushed: modes(rushes * 3) },
      mode_races: { pace_down: 0.4, rushed: rushes },
      skill_races: { 200012: 1, 200351: 0.92 },
      distribution,
      n
    };
  };

  await page.route('**/api/sim/stamina', (route) => {
    requests++;
    sent = route.request().postDataJSON();
    if (fail === 'old')
      return route.fulfill({
        status: 422,
        contentType: 'text/plain',
        body: 'Failed to deserialize the JSON body into the target type: unknown field `simulated_field`'
      });
    if (fail) return route.fulfill({ status: 500, json: { error: 'simulator offline' } });
    return route.fulfill({ json: reply() });
  });

  // The simulator's old bare address leads to the HP calculator's own.
  await page.goto('/simulator');
  await expect(page).toHaveURL(/\/simulator\/hp$/);
  // Build skills race directly and show up in Included skills & triggers. Extra skills count additional triggers on top.
  await page.getByRole('button', { name: 'Add skills', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit Uma', exact: true });
  for (const [typed, option] of [
    ['Swinging', /Swinging Maestro/],
    ['Right-Handed', /Right-Handed ○/],
    ['Left-Handed', /Left-Handed ○/]
  ] as const) {
    await editor.getByRole('combobox', { name: 'Add a skill' }).fill(typed);
    await page.getByRole('option', { name: option }).first().click();
  }

  await editor.getByRole('button', { name: 'Save Uma', exact: true }).click();
  const gold = page.getByRole('spinbutton', { name: 'Gold recovery skills', exact: true });
  await expect(gold).toHaveValue('0');
  await page.getByRole('button', { name: 'More gold recovery skills', exact: true }).click();
  await expect(gold).toHaveValue('1');
  await page.getByRole('button', { name: 'More white velocity skills', exact: true }).click();
  // Extra skills appear in Included skills and triggers before calculating.
  const preTriggers = page.getByRole('region', {
    name: 'Included skills and triggers',
    exact: true
  });
  await expect(preTriggers).toContainText('Recovery (1 gold)');
  await expect(preTriggers).toContainText('Velocity (1 white)');
  // The race row has four controls aligned across the form.
  const lefts = (ids: string) =>
    page
      .locator(ids)
      .evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().left)));

  const narrowForm = await page
    .getByRole('group', { name: 'HP calculator input' })
    .evaluate((node) => node.clientWidth <= 560);

  const row = await page
    .locator('#sim-track,#sim-course,#hp-ground,#hp-race-type')
    .evaluateAll((nodes) =>
      nodes.map((node) => [
        Math.round(node.getBoundingClientRect().top),
        Math.round(node.getBoundingClientRect().height)
      ])
    );

  if (narrowForm) {
    const [track, course, ground, format] = row;
    expect(course![0]).toBeGreaterThan(track![0]!);
    expect(ground![0]).toBeGreaterThan(course![0]!);
    expect(format![0]).toBeGreaterThan(ground![0]!);
    const formLefts = await lefts('#sim-track,#sim-course,#hp-ground,#hp-race-type');
    expect(new Set(formLefts).size).toBe(1);
  } else expect(new Set(row.map(([top]) => top)).size).toBe(1);

  expect(new Set(row.map(([, height]) => height)).size).toBe(1);
  await expect(page.getByRole('radiogroup', { name: 'Time of day', exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Seed', { exact: true })).toHaveCount(0);
  // The result sits under the form, at its full width.
  const result = page.getByRole('complementary', { name: 'HP result', exact: true });
  const [form, side] = await Promise.all([
    page.getByRole('group', { name: 'HP calculator input' }).boundingBox(),
    result.boundingBox()
  ]);

  expect(side!.y).toBeGreaterThan(form!.y + form!.height - 1);
  expect(Math.round(side!.width)).toBe(Math.round(form!.width));
  // Nothing is sent until she is calculated once. Enter in a number field calculates 1,000 races.
  expect(requests).toBe(0);
  await page.getByRole('spinbutton', { name: 'Stamina', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(result.getByRole('status').first()).toContainText('100%');
  await expect(result).toContainText('Full spurt');
  await expect(result).toContainText('Never runs out');
  await expect(result).toContainText('Stamina needed');
  await expect(result).toContainText('2:29.28');
  await result.locator('.echarts-wrap').scrollIntoViewIfNeeded();
  await expect(result.locator('.echarts-wrap .chart-host svg')).toHaveCount(1);
  // Build skills and extra velocity/recovery triggers are both shown in Included skills & triggers.
  const included = result.getByRole('region', {
    name: 'Included skills and triggers',
    exact: true
  });
  await expect(included).toContainText('Swinging Maestro');
  await expect(included).toContainText('1,120 m');
  await expect(included).toContainText('fires in 92%');
  await expect(included).toContainText('Velocity (1 white)');
  // A skill that stayed silent says why: this right-handed course rules Left-Handed out.
  await expect(included.locator('.summary-meta')).toContainText('2 fired, 1 not for this race');
  await included.getByRole('button', { name: '+1 not triggered', exact: true }).click();
  await expect(included.getByRole('list', { name: 'Skills this race rules out' })).toContainText(
    'Left-handed only'
  );
  await included.getByRole('button', { name: 'Hide untriggered', exact: true }).click();

  expect(sent?.samples).toBe(1000);
  expect(sent?.seed).toBe(1);
  expect(sent?.simulated_field).toBe(true);
  expect(sent?.uma.stats.stamina).toBe(900);
  // Recovery can land anywhere in mid race, and velocity skills are raced as skills of the last spurt.
  expect(sent?.effects).toEqual([
    expect.objectContaining({
      count: 1,
      hp_percent: 5.5,
      start_distance_m: expect.any(Number),
      end_distance_m: expect.any(Number)
    })
  ]);

  expect(sent?.extra_skills).toEqual([
    expect.objectContaining({ count: 1, stretch: 'spurt', target_speed_add_mps: 0.15 })
  ]);
  // What the pack did in her races is listed with how often it happened.
  await expect(included).toContainText('Pace down in 40%');
  await expect(included).not.toContainText('Rushed');
  // HP breakdown is one sum of the median race. Her measured skills are one total line (each skill's figure is on
  // its chip), the recovery her Maestro gave leaves the race's total, and running is what remains.
  const ledger = result.getByRole('table', { name: 'HP from the start to the finish' });
  await expect(ledger.getByRole('row', { name: /Max HP/ })).toContainText('2,614');
  await expect(ledger.getByRole('row', { name: /Running/ })).toContainText('−2,905');
  await expect(ledger.getByRole('row', { name: /^Skills/ })).toContainText('+125');
  await expect(ledger.getByRole('row', { name: /Swinging Maestro/ })).toHaveCount(0);
  await expect(included).toContainText('+131 HP');
  await expect(ledger.getByRole('row', { name: /Other recovery/ })).toContainText('+312');
  await expect(ledger.getByRole('row', { name: /Finish HP/ })).toContainText('146');

  // After that the result follows the form (after a deliberate pause, or immediately via Recalculate).
  await page.getByRole('button', { name: 'More gold recovery skills', exact: true }).click();
  await expect(gold).toHaveValue('2');
  await expect(
    page.getByRole('button', { name: 'Recalculate', exact: true }).first()
  ).toBeVisible();
  await expect.poll(() => requests, { timeout: 6000 }).toBe(2);
  // The answer counts her full spurts, and shows what more of them take.
  spares = [-100, -40, -20, 30, 60, 90, 120, 150, 180, 200];
  rushes = 0.1;
  await page.getByRole('button', { name: 'More white recovery skills', exact: true }).click();
  await page.getByRole('button', { name: 'Recalculate', exact: true }).first().click();
  await expect(result.getByRole('status').first()).toContainText('70%');
  const targets = result.getByRole('region', { name: 'Full spurt targets', exact: true });
  await expect(targets.getByRole('row', { name: /^80%/ })).toContainText('+20 HP (1 white)');
  await expect(targets.getByRole('row', { name: /^99%/ })).toContainText('+100 HP (1 gold)');
  // A click on Rushed races her without it, another in every race, and removing it leaves it to the race.
  await included.getByRole('button', { name: 'Rushed in 10%', exact: true }).click();
  await included.getByRole('button', { name: 'Never rushed', exact: true }).click();
  await expect(included.getByRole('button', { name: 'Always rushed', exact: true })).toBeVisible();
  expect(sent?.forced_modes).toEqual({ rushed: true });
  await result.getByRole('button', { name: 'Remove Always rushed', exact: true }).click();
  await expect(included.getByRole('button', { name: 'Rushed in 10%', exact: true })).toBeVisible();
  expect(sent?.forced_modes).toBeUndefined();
  // Counts can be typed, Clear takes every count back to none, and Undo brings them back.
  const white = page.getByRole('spinbutton', { name: 'White recovery skills', exact: true });
  await white.fill('3');
  await expect(white).toHaveValue('3');
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(gold).toHaveValue('0');
  await page.getByRole('button', { name: 'Undo clear', exact: true }).click();
  await expect(gold).toHaveValue('2');
  // A failed calculation says so, with a retry, and is not sent again until something changes.
  fail = 'down';
  await white.fill('0');
  await page.getByRole('button', { name: 'Recalculate', exact: true }).first().click();
  await expect(result.getByRole('status').first()).toContainText('Couldn’t calculate');
  const failed = requests;
  await page.waitForTimeout(800);
  expect(requests).toBe(failed);
  // An older simulator without the simulated field is named as such.
  fail = 'old';
  await result.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(result).toContainText('older build that cannot race her in a simulated field');
  fail = false;
  spares = spares.map(() => 141);
  await result.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(result.getByRole('status').first()).toContainText('100%');
  // The setup is kept in this browser.
  await page.reload();
  await expect(gold).toHaveValue('2');
  // On a phone the result goes under the form, and the run bar floats at the bottom while the form is in view.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => scrollTo(0, 0));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const bar = page.getByRole('region', { name: 'Calculate HP', exact: true });
  await expect(bar).toBeVisible();
  await bar.getByRole('button', { name: 'Calculate HP', exact: true }).click();
  await expect(result.getByRole('status').first()).toContainText('100%');
  await expect(result).toBeInViewport();
  // Her build is the calculator's own: the race field stays empty and did not learn the skill.
  await page.getByRole('link', { name: 'Race sim', exact: true }).click();
  const raceField = page.getByRole('region', { name: 'Race field', exact: true });
  await expect(raceField.locator('.runner')).toHaveCount(0);
  await expect(raceField).not.toContainText('Swinging Maestro');
});

test('Build search prices the skills on offer by hint and answers with the skills to buy', async ({
  page
}) => {
  const estimate = (mean: number, error = 0.011) => ({ samples: 256, mean, standard_error: error });
  const evaluation = (time: number) => ({
    fitness: estimate(-time),
    scenarios: [
      {
        name: 'x',
        fitness: estimate(-time),
        win_rate: estimate(1),
        team_win_rate: estimate(0),
        finish_time_seconds: estimate(time),
        skill_activations: estimate(2)
      }
    ]
  });

  const finalist = (
    purchases: number[],
    cost: number,
    gain: number,
    contributions: { purchases: number[]; gain: ReturnType<typeof estimate> }[] = []
  ) => ({
    build: { purchases, stats: [] },
    sp_cost: cost,
    search: evaluation(150 - gain),
    validation: evaluation(150 - gain),
    gain: estimate(gain, 0.02),
    validation_gain: estimate(gain, 0.03),
    contributions
  });

  type Sent = {
    sp_budget: number;
    mode: string;
    purchases: { name: string; cost: number; requires?: number[]; replaces?: number[] }[];
    scenarios: { input: { course_id: number; setup: { race_type: number }; runners: unknown[] } }[];
  };

  let sent: Sent | undefined,
    nothing = false,
    old = false,
    field = false,
    inert = false;

  await page.route('**/api/sim/optimize', (route) => {
    sent = route.request().postDataJSON();
    if (old)
      return route.fulfill({
        json: {
          schema_version: 3,
          mode: 'cm',
          runs_per_variation_per_scenario: 10,
          validation_runs_per_finalist_per_scenario: 10,
          report: {
            schema_version: 1,
            backend: 'cpu',
            candidates_evaluated: 100,
            fully_evaluated_candidates: 3,
            simulations: 1030,
            exhaustive: false,
            search_seeds: [1],
            validation_seeds: [2],
            finalists: [
              {
                build: { purchases: [0], stats: [] },
                sp_cost: 102,
                search: { fitness: estimate(0.5), scenarios: [] },
                validation: null
              }
            ]
          }
        }
      });
    const finalists = inert
      ? [finalist([0], 102, 0.3, [{ purchases: [0], gain: estimate(0.3) }])]
      : nothing
        ? [finalist([], 0, 0)]
        : [
            finalist([0, 1], 272, 0.42, [
              { purchases: [0], gain: estimate(0.21) },
              { purchases: [1], gain: estimate(0.12) }
            ]),
            finalist([0], 102, 0.3)
          ];

    // A timed race on a course no CM ran on can still weigh what CM races say, in seconds.
    const impacts = inert
      ? [
          {
            purchase: 0,
            alone: estimate(0.3),
            together: estimate(0.3),
            evidence: { mean: 0.25, error: 0.05 }
          }
        ]
      : field
        ? [
            {
              purchase: 0,
              alone: estimate(0.3),
              together: estimate(0.28),
              evidence: { mean: 0.34, error: 0.18 }
            },
            {
              purchase: 1,
              alone: { ...estimate(0.14), samples: 1 },
              together: estimate(0.12),
              evidence: { mean: 0.05, error: 0.05 }
            }
          ]
        : nothing
          ? [
              { purchase: 0, alone: estimate(-0.2, 0.01), together: estimate(-0.21, 0.01) },
              { purchase: 1, alone: estimate(-0.1, 0.01), together: estimate(-0.09, 0.01) }
            ]
          : [
              { purchase: 0, alone: estimate(0.3), together: estimate(0.28) },
              { purchase: 1, alone: estimate(0.14), together: estimate(0.12) }
            ];

    // What the theory says each finalist and each skill on her own is worth, in lengths, and how each fires.
    const fire = (rate: number, mean_m: number | null) => ({ rate, mean_m });
    const worth = (purchases: number[], lengths: number, skills: [number, number][]) => ({
      purchases,
      lengths,
      hp_left: 120,
      skills: skills.map(([purchase, value]) => ({ purchase, lengths: value, fire: fire(1, 1030) }))
    });
    const theoryFinalists = inert
      ? [worth([0], 0.8, [[0, 0.8]])]
      : nothing
        ? [worth([], 0, [])]
        : [worth([0, 1], 1.6, [[1, 1.6]]), worth([0], 0.9, [[0, 0.9]])];
    const alone = nothing ? [-0.2, -0.1] : [0.9, 1.6];
    const theory = {
      unit: 'lengths',
      search_draws: 64,
      report_draws: 256,
      builds_valued: 9,
      lengths_per_second: 8,
      runners_per_length: 0.3,
      phase_bounds: [0, 400, 1600, 2000, 2400],
      field: {
        position_fight_seconds: 0,
        rushed_chance: 0.12,
        drain_mean: 0.054,
        drain_spread: 0.034,
        base_hp_left: 100
      },
      finalists: theoryFinalists,
      offers: (inert ? [0] : [0, 1]).map((purchase) => ({
        purchase,
        lengths: alone[purchase]!,
        fire: fire(1, 1030),
        source: 'physics',
        effect: 'recovery',
        count_gated: false
      }))
    };

    return route.fulfill({
      json: {
        schema_version: 8,
        mode: 'cm',
        theory,
        ...(inert ? { inert: [{ purchase: 1, why: ['distance'] }] } : {}),
        ...(field
          ? {
              objective: 'field_place',
              fields: {
                course_id: 10506,
                fields: 32,
                held_out_races: 34834,
                winner_accuracy: 0.375,
                winner_accuracy_without_skills: 0.331
              }
            }
          : {}),
        runs_per_variation_per_scenario: 256,
        validation_runs_per_finalist_per_scenario: 64,
        report: {
          schema_version: 5,
          backend: 'cpu',
          candidates_evaluated: 9,
          fully_evaluated_candidates: 3,
          simulations: 2304,
          exhaustive: false,
          search_seeds: [1, 2],
          validation_seeds: Array.from({ length: 64 }, (_, i) => 1000 + i),
          finalists,
          baseline: evaluation(150),
          impacts,
          screen: { builds: 9, combinations: 3, full: estimate(0.42), full_cost: 272 }
        }
      }
    });
  });

  // The old Optimize build address leads to the Build optimizer's own.
  await page.goto('/simulator/build');
  await expect(page).toHaveURL(/\/simulator\/skills$/);
  // She races with the simulator's own fixed pack: there is no one to pick to race against.
  const setup = page.getByRole('region', { name: 'Setup', exact: true });
  await expect(setup.getByRole('radio', { name: 'Copies of her' })).toHaveCount(0);
  const find = page.getByRole('button', { name: 'Plan skills', exact: true });
  await expect(find).toBeVisible();
  await expectBuildBlocked(page, 'Add the skills she can buy first.');
  // Skills on offer are typed by name; a gold one says what it needs first.
  const search = page.getByRole('combobox', { name: 'Add a skill on offer' });
  for (const name of ['Corner Recovery', 'Swinging Maestro']) {
    await search.fill(name);
    await page
      .getByRole('option', { name: new RegExp('^' + name) })
      .first()
      .click();
  }

  const offers = page.getByRole('list', { name: 'Skills on offer' });
  await expect(offers.getByRole('listitem')).toHaveCount(2);
  await expect(offers).toContainText('needs Corner Recovery ○ first');
  // HP debuffs from other runners can be part of every race.
  await page.locator('#build-debuffs').fill('2');
  await page.locator('#build-debuff-percent').fill('3');
  // A hint takes its discount off the cost: hint 5 is 40% off.
  const raiseHint = page.getByRole('button', {
    name: 'Raise the hint for Corner Recovery ○',
    exact: true
  });

  for (let hint = 0; hint < 5; hint++) {
    await raiseHint.click();
  }

  await expect(page.getByRole('group', { name: 'Hint for Corner Recovery ○' })).toContainText('5');
  // The game's shop order: the gold she buys sits above the ○ it upgrades, so the list can be bought in one pass.
  const offerRows = offers.getByRole('listitem');
  await expect(offerRows.first()).toContainText('Swinging Maestro');
  await expect(offerRows.nth(1)).toContainText('102 SP');
  await find.click();
  const result = page.getByRole('region', { name: 'Result', exact: true });
  // The answer: how many skills to buy, their SP and what they gain her. An upgrade and the skill it builds on are one
  // skill to buy, with both costs together.
  const answer = result.getByRole('status');
  await expect(answer).toContainText('Buy 1 skill');
  await expect(answer).toContainText('272 / 1,200 SP');
  await expect(answer).toContainText(
    'They do not predict your Uma’s performance or win rate in game.'
  );

  const toBuy = result.getByRole('list', { name: 'Skills to buy', exact: true });
  await expect(toBuy.getByRole('listitem')).toHaveCount(1);
  const maestro = toBuy.getByRole('listitem').first();
  await expect(maestro).toContainText(/Swinging Maestro\s*with Corner Recovery ○\s*272\s*SP/);
  // What it and Corner Recovery ○ add to the build, in lengths, with where and how often it fires and what values it.
  await expect(maestro.locator('.value')).toContainText('+1.60');
  await expect(maestro.locator('.value')).toHaveAttribute(
    'title',
    '+1.60 L in this build. Fires in 100% of races, first mid race (~1,030 m). Valued by racing her alone through her whole race'
  );

  // Both build options and their skill lists stay visible for direct comparison.
  const builds = result.getByRole('region', { name: 'Build options', exact: true });
  await expect(builds.getByRole('article')).toHaveCount(2);
  const pick = builds.getByRole('article', { name: '1st', exact: true });
  await expect(pick).toContainText('Recommended build');
  await expect(pick).toContainText('+1.6');
  await expect(pick.locator('.score')).toHaveAttribute('title', '+0.42 s when checked in 64 races');
  // The next build's worth is its own; on the pick's line it holds only Corner Recovery ○ of the chain.
  const runnerUp = builds.getByRole('article', { name: '2nd', exact: true });
  await expect(runnerUp).toContainText('+0.90');
  await expect(runnerUp).toContainText('−0.70 L vs the pick');
  const runnerUpSkills = runnerUp.getByRole('list', {
    name: 'Skills in the 2nd build',
    exact: true
  });

  await expect(runnerUpSkills.getByRole('listitem')).toHaveCount(1);
  await expect(runnerUpSkills).toContainText('Corner Recovery ○');
  await expect(runnerUpSkills).not.toContainText('Swinging Maestro');

  // How the theory valued it opens from the title.
  const aboutButton = result.getByRole('button', { name: 'About the result', exact: true });
  const about = page.getByRole('dialog', { name: 'About the result', exact: true });
  await aboutButton.click();
  await expect(about).toContainText('Every skill is valued by theory before any race');
  await expect(about).toContainText(
    'The theory valued 9 builds over 64 drawn races each, then the best ones and her build as it is raced 64 real races to check them.'
  );

  await page.keyboard.press('Escape');
  const runBar = page.getByRole('region', { name: 'Plan skills', exact: true });
  await expect(runBar.getByRole('status')).toContainText('1 skill for 272 SP');
  expect(sent?.sp_budget).toBe(1200);
  expect(sent?.mode).toBe('cm');
  expect((sent as unknown as { hp_changes: unknown }).hp_changes).toEqual([
    { count: 2, hp_percent: -3, from: 1 / 6, to: 2 / 3 }
  ]);

  // Only her in the race, on a CM race type.
  expect(sent!.scenarios).toHaveLength(1);
  expect(sent!.scenarios[0]!.input.runners).toHaveLength(1);
  expect(sent!.scenarios[0]!.input.setup.race_type).toBe(0);
  expect(sent?.purchases).toEqual([
    expect.objectContaining({ name: 'Corner Recovery ○', cost: 102 }),
    expect.objectContaining({ name: 'Swinging Maestro', requires: [0], replaces: [200352] })
  ]);

  // When no skill she can afford gains her anything, she keeps the SP.
  nothing = true;
  await find.click();
  await expect(answer).toContainText('Buy nothing');
  await expect(result).toContainText('The optimizer selected no additional skills for this setup.');
  await expect(toBuy.getByRole('listitem')).toHaveCount(0);
  await expect(result.getByRole('region', { name: /^All skill scores/ })).toContainText(
    'Corner Recovery ○'
  );

  // An older optimizer service is named as such, not read as an answer, whether it answers or refuses a solo race.
  old = true;
  await find.click();
  await expect(result.getByRole('status')).toContainText('Optimizer report unavailable');
  await expect(result).not.toContainText('Buy nothing');
  const refuse = (route: import('@playwright/test').Route) =>
    route.fulfill({ status: 422, json: { error: 'runner count must be 2..=18' } });

  await page.route('**/api/sim/optimize', refuse);
  await find.click();
  await expect(result.getByRole('status')).toContainText('older build');
  await page.unroute('**/api/sim/optimize', refuse);
  // A simulator with CM races on her course races her in those real CM fields: gains are runners beaten.
  old = false;
  nothing = false;
  field = true;
  await find.click();
  await expect(answer).toContainText('Buy 1 skill');
  // Worth stays in lengths; the races that check a build count runners beaten in those fields.
  await expect(pick.locator('.score')).toHaveAttribute(
    'title',
    '+0.42 runners beaten when checked in 64 races'
  );
  await aboutButton.click();
  await expect(about).toContainText('She raced in 32 races recorded at this CM');
  await page.keyboard.press('Escape');
  await expect(runBar.getByRole('status')).toContainText('1 skill for 272 SP');
  field = false;
  // A skill that can never fire for her here (another distance, style, track or day) is skipped, and says why.
  inert = true;
  await find.click();
  const cantFire = result.getByRole('region', { name: /^Can’t fire here/ });
  await expect(cantFire).toContainText('Swinging Maestro');
  await expect(cantFire.getByRole('listitem').first()).toHaveAttribute(
    'title',
    'Needs another distance'
  );

  await expect(toBuy).not.toContainText('Swinging Maestro');
  await aboutButton.click();
  await expect(about).toContainText(
    'In her race here she gets rushed in 12% of races, and the field takes 5.4 ± 3.4% of her HP beyond that.'
  );

  await page.keyboard.press('Escape');
  inert = false;
  // A change marks the result as out of date; the setup is kept in this browser.
  old = false;
  nothing = false;
  await find.click();
  await expect(answer).toContainText('Buy 1 skill');
  await page
    .getByRole('radiogroup', { name: 'Fast Learner', exact: true })
    .getByRole('radio', { name: /another 10% off/ })
    .click();

  await expect(result).toContainText('Setup changed since this search');
  await page.reload();
  await expect(
    page.getByRole('list', { name: 'Skills on offer' }).getByRole('listitem')
  ).toHaveCount(2);

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Build options sort every build’s skills by the shop, SP or gain at once', async ({
  page
}) => {
  const estimate = (mean: number) => ({ samples: 256, mean, standard_error: 0.01 });
  const evaluation = (time: number) => ({
    fitness: estimate(-time),
    scenarios: [
      {
        name: 'x',
        fitness: estimate(-time),
        win_rate: estimate(1),
        team_win_rate: estimate(0),
        finish_time_seconds: estimate(time),
        skill_activations: estimate(2)
      }
    ]
  });

  const finalist = (purchases: number[], gain: number) => ({
    build: { purchases, stats: [] },
    sp_cost: 400,
    search: evaluation(150 - gain),
    validation: evaluation(150 - gain),
    gain: estimate(gain),
    validation_gain: estimate(gain),
    contributions: purchases.map((purchase) => ({
      purchases: [purchase],
      gain: estimate(gain / purchases.length)
    }))
  });

  const fire = { rate: 1, mean_m: 1030 };
  const worth = (skills: [purchase: number, lengths: number][]) => ({
    purchases: skills.map(([purchase]) => purchase),
    lengths: skills.reduce((total, [, lengths]) => total + lengths, 0),
    hp_left: 120,
    skills: skills.map(([purchase, lengths]) => ({ purchase, lengths, fire }))
  });

  // Purchases 0, 1 and 2 are Corner Recovery ○, Straightaway Adept and Focus, as they are added below.
  const alone = [0.5, 1.4, 0.9];
  await page.route('**/api/sim/optimize', (route) =>
    route.fulfill({
      json: {
        schema_version: 8,
        mode: 'cm',
        theory: {
          unit: 'lengths',
          search_draws: 64,
          report_draws: 256,
          builds_valued: 9,
          lengths_per_second: 8,
          runners_per_length: 0.3,
          phase_bounds: [0, 400, 1600, 2000, 2400],
          field: {
            position_fight_seconds: 0,
            rushed_chance: 0.12,
            drain_mean: 0.054,
            drain_spread: 0.034,
            base_hp_left: 100
          },
          finalists: [
            worth([
              [0, 0.5],
              [1, 1.4],
              [2, 0.9]
            ]),
            worth([
              [1, 0.3],
              [2, 1.1]
            ])
          ],
          offers: alone.map((lengths, purchase) => ({
            purchase,
            lengths,
            fire,
            source: 'physics',
            effect: 'speed',
            count_gated: false
          }))
        },
        runs_per_variation_per_scenario: 256,
        validation_runs_per_finalist_per_scenario: 64,
        report: {
          schema_version: 5,
          backend: 'cpu',
          candidates_evaluated: 9,
          fully_evaluated_candidates: 2,
          simulations: 2304,
          exhaustive: false,
          search_seeds: [1, 2],
          validation_seeds: [1000],
          finalists: [finalist([0, 1, 2], 2.8), finalist([1, 2], 1.4)],
          baseline: evaluation(150),
          impacts: alone.map((lengths, purchase) => ({
            purchase,
            alone: estimate(lengths / 8),
            together: estimate(lengths / 8)
          }))
        }
      }
    })
  );

  await page.goto('/simulator/skills');
  await expectBuildBlocked(page, 'Add the skills she can buy first.');
  const search = page.getByRole('combobox', { name: 'Add a skill on offer' });
  for (const name of ['Corner Recovery', 'Straightaway Adept', 'Focus']) {
    await search.fill(name);
    await page
      .getByRole('option', { name: new RegExp('^' + name) })
      .first()
      .click();
  }

  await page.getByRole('button', { name: 'Plan skills', exact: true }).click();

  const builds = page
    .getByRole('region', { name: 'Result', exact: true })
    .getByRole('region', { name: 'Build options', exact: true });
  const pick = builds.getByRole('article', { name: '1st', exact: true });
  const runnerUp = builds.getByRole('article', { name: '2nd', exact: true });
  const pickSkills = pick.getByRole('listitem').locator('.name strong');
  const runnerUpSkills = runnerUp.getByRole('listitem').locator('.name strong');

  // The skill shop's order first, so a plan can be bought in one pass.
  await expect(pickSkills).toHaveText(['Corner Recovery ○', 'Straightaway Adept', 'Focus']);
  await expect(runnerUpSkills).toHaveText(['Straightaway Adept', 'Focus']);

  await pick.getByRole('button', { name: /^Gain/ }).click();

  await expect(pickSkills).toHaveText(['Straightaway Adept', 'Focus', 'Corner Recovery ○']);
  await expect(runnerUpSkills).toHaveText(['Focus', 'Straightaway Adept']);
  await expect(runnerUp.getByRole('button', { name: /^Gain/ })).toContainText('sorted descending');
  await builds.screenshot({ path: test.info().outputPath('build-options-by-gain.png') });

  await runnerUp.getByRole('button', { name: /^Gain/ }).click();

  await expect(pickSkills).toHaveText(['Corner Recovery ○', 'Focus', 'Straightaway Adept']);

  // Corner Recovery ○ and Straightaway Adept both cost 170 SP, so they keep the shop's order between them.
  await pick.getByRole('button', { name: /^SP/ }).click();

  await expect(pickSkills).toHaveText(['Corner Recovery ○', 'Straightaway Adept', 'Focus']);

  await pick.getByRole('button', { name: /^SP/ }).click();

  await expect(pickSkills).toHaveText(['Focus', 'Corner Recovery ○', 'Straightaway Adept']);

  await pick.getByRole('button', { name: /^Skill/ }).click();

  await expect(pickSkills).toHaveText(['Corner Recovery ○', 'Straightaway Adept', 'Focus']);

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await pick.screenshot({ path: test.info().outputPath('build-option-phone.png') });
});

test('Build codes load the runner, the course, the goal and what she can buy on every tab', async ({
  page,
  context
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const horse = {
    outfitId: '100101',
    starCount: 4,
    speed: 1564,
    stamina: 1104,
    power: 1015,
    guts: 768,
    wisdom: 765,
    strategy: 'Nige',
    distanceAptitude: 'B',
    surfaceAptitude: 'A',
    strategyAptitude: 'A',
    aptitudes: ['C', 'B', 'A', 'S', 'A', 'E', 'G', 'G', 'A', 'G'],
    skills: ['200362'],
    uniqueLv: 4,
    mood: 2,
    popularity: 1
  };

  const state = {
    version: 1,
    courseId: 10506,
    racedef: { ground: 2, weather: 3, season: 3, time: 3, grade: 100 },
    mode: 'tt_long',
    opponents: 'mirror',
    scoring: { selfEvaluate: 30000, opponentEvaluate: 28000, supportCardBonus: 5, winsBefore: 1 },
    uma1: { ...horse, sp: 1450, fans: 254000, fastLearner: true },
    uma2: { ...horse, outfitId: '101101', strategy: 'Sasi' },
    chartSkills: ['200352', '200351', '200362', '201601'],
    hintLevels: { '200352': 5, '201601': 3 }
  };

  const code = gzipSync(JSON.stringify(state)).toString('base64');
  let sent:
      | {
          sp_budget: number;
          mode: string;
          tt_goal?: string;
          scenarios: {
            input: {
              course_id: number;
              setup: { race_instance_id: number; race_type: number };
              runners: { fan_count?: number }[];
            };
          }[];
        }
      | undefined,
    fail = true;

  await page.route('**/api/sim/optimize', (route) => {
    sent = route.request().postDataJSON();
    return fail
      ? route.fulfill({
          status: 400,
          json: {
            error:
              'unsupported skill 201601: fan-count scaling requires the captured fan_count input.'
          }
        })
      : route.fulfill({
          json: {
            schema_version: 3,
            mode: 'tt_long',
            runs_per_variation_per_scenario: 10,
            report: {
              schema_version: 1,
              backend: 'fixture',
              candidates_evaluated: 1,
              fully_evaluated_candidates: 1,
              simulations: 10,
              exhaustive: true,
              search_seeds: [1],
              validation_seeds: [],
              finalists: []
            }
          }
        });
  });

  // Build search takes her build and fans, the course, the goal, her skill points and Fast Learner, and the skills on offer.
  await page.goto('/simulator/skills');
  const dialog = await openBuildCode(page);
  await dialog.getByLabel('Build code', { exact: true }).fill('https://example.com/#' + code);
  await expect(dialog).toContainText('not a link');
  await dialog.getByLabel('Build code', { exact: true }).fill(code);
  await expect(dialog).toContainText('Turf 2500m');
  await expect(dialog).toContainText('Good, Rainy, Autumn, Evening');
  await expect(dialog).toContainText('254,000 fans');
  await expect(dialog).toContainText('1,450 SP, Fast Learner');
  await expect(dialog).toContainText('Team Trials (Long)');
  await expect(dialog).not.toContainText('against');
  await dialog.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(dialog).toBeHidden();
  const stamina = page.getByRole('spinbutton', { name: 'Stamina', exact: true });
  await expect(stamina).toHaveValue('1104');
  await expect(page.locator('#build-budget')).toHaveValue('1450');
  await expect(page.locator('#build-fans')).toHaveValue('254000');
  await expect(
    page
      .getByRole('radiogroup', { name: 'Fast Learner', exact: true })
      .getByRole('radio', { name: /another 10% off/ })
  ).toHaveAttribute('aria-checked', 'true');
  const offers = page.getByRole('list', { name: 'Skills on offer' });
  await expect(offers.getByRole('listitem')).toHaveCount(3);
  // Fast Learner takes another 10% off: 170 at hint 5 is 50% off.
  const cornerRecovery = offers
    .getByRole('listitem')
    .filter({ has: page.getByRole('group', { name: 'Hint for Corner Recovery ○' }) });
  await expect(cornerRecovery).toContainText('85 SP');
  // Team Trials draws its course per race, so she races the distance's pool of tracks, one per race.
  const tracks = page.getByRole('group', { name: 'Tracks', exact: true });
  await expect(tracks).toContainText('1 of 1 courses');
  await expect(tracks.getByRole('button', { name: /2,500 m$/ })).toHaveAttribute(
    'aria-pressed',
    'true'
  );

  await expect(page.getByRole('combobox', { name: 'Course', exact: true })).toHaveCount(0);
  await expect(page.getByRole('radiogroup', { name: 'Ground', exact: true })).toHaveCount(0);
  await expect(
    page
      .getByRole('radiogroup', { name: 'Optimize for', exact: true })
      .getByRole('radio', { name: /^Optimize raw Team Trials points/ })
  ).toHaveAttribute('aria-checked', 'true');
  // Her fans go to the search; a skill that needs them says so in the page's words.
  await page.getByRole('button', { name: 'Plan skills', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Result', exact: true })).toContainText(
    'grows with her fans'
  );
  expect(sent?.sp_budget).toBe(1450);
  expect(sent?.scenarios[0]!.input.runners[0]!.fan_count).toBe(254000);
  expect(sent?.mode).toBe('tt_long');
  expect(sent?.tt_goal).toBe('points');
  expect(sent!.scenarios.map((scenario) => scenario.input.course_id)).toEqual([10506]);
  expect(sent!.scenarios[0]!.input.setup).toMatchObject({ race_instance_id: 0, race_type: 14 });
  expect(sent!.scenarios.every((scenario) => scenario.input.runners.length === 1)).toBe(true);
  // Switching the only track off leaves nothing to race.
  await tracks.getByRole('button', { name: /2,500 m$/ }).click();
  await expectBuildBlocked(page, 'Pick at least one track for Team Trials.');
  await tracks.getByRole('button', { name: 'All', exact: true }).click();
  await expect(tracks).toContainText('1 of 1 courses');

  const optimizerCode = await copyBuildCode(page);

  // The HP calculator takes her build.
  await page.getByRole('link', { name: 'HP calculator', exact: true }).click();
  await openBuildCode(page);
  await dialog.getByLabel('Build code', { exact: true }).fill(optimizerCode);
  await expect(dialog).toContainText('254,000 fans');
  await dialog.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(stamina).toHaveValue('1104');

  const hpCode = await copyBuildCode(page);
  await stamina.fill('900');
  await openBuildCode(page);
  await dialog.getByLabel('Build code', { exact: true }).fill(hpCode);
  await expect(dialog).toContainText('Replaces the whole HP calculator');
  await dialog.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(stamina).toHaveValue('1104');

  // A code pasted on the race sim opens the dialog with both runners, who join the field.
  await page.getByRole('link', { name: 'Race sim', exact: true }).click();
  await expandField(page);
  await expect(page.locator('.field .runner')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copy build code', exact: true })).toHaveCount(0);
  await populateField(page);
  await page.evaluate((text) => {
    const data = new DataTransfer();
    data.setData('text', text);
    document.body.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true })
    );
  }, code);

  await expect(dialog.getByText('Runners', { exact: true })).toBeVisible();
  await expect(dialog).toContainText('both runners to the race field and sets the course');
  await dialog.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(page.locator('.field .runner')).toHaveCount(11);
  await expect(page.locator('.field .runner').nth(9)).toContainText('Special Week');

  // A code copied from a tab loads that whole tab back there: the field, its seed and its race options.
  await page.locator('#race-seed').fill('4242');
  const raceCode = await copyBuildCode(page);

  await page.locator('#race-seed').fill('1');
  await openBuildCode(page);
  await dialog.getByLabel('Build code', { exact: true }).fill(optimizerCode);
  await dialog.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(page.locator('.field .runner')).toHaveCount(12);
  await openBuildCode(page);
  await dialog.getByLabel('Build code', { exact: true }).fill(raceCode);
  await expect(dialog).toContainText('Replaces the whole race field with these 11 runners');
  await dialog.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(page.locator('.field .runner')).toHaveCount(11);
  await expect(page.locator('#race-seed')).toHaveValue('4242');

  // The Build optimizer's whole tab comes back too, with what she can buy and its locks.
  await page.getByRole('link', { name: 'Build optimizer', exact: true }).click();
  const planner = page.getByRole('list', { name: 'Skills on offer' }).getByRole('listitem');
  await expect(planner).toHaveCount(3);
  await page.locator('#build-budget').fill('999');
  await openBuildCode(page);
  await dialog.getByLabel('Build code', { exact: true }).fill(optimizerCode);
  await expect(dialog).toContainText('Replaces the whole Build optimizer');
  await dialog.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(page.locator('#build-budget')).toHaveValue('1450');
  await expect(planner).toHaveCount(3);
});

test('JSON files load a career’s final turn, and the game API’s trained Uma join the race field', async ({
  page
}) => {
  const careerState = {
    card_id: 100101,
    speed: 1588,
    stamina: 435,
    power: 1217,
    wiz: 1259,
    guts: 682,
    motivation: 5,
    fans: 301830,
    skill_point: 2984,
    race_running_style: 2,
    proper_distance_short: 8,
    proper_distance_mile: 7,
    proper_distance_middle: 7,
    proper_distance_long: 6,
    proper_running_style_nige: 2,
    proper_running_style_senko: 7,
    proper_running_style_sashi: 7,
    proper_running_style_oikomi: 4,
    proper_ground_turf: 7,
    proper_ground_dirt: 6,
    skill_array: [{ skill_id: 200362, level: 1 }],
    skill_tips_array: []
  };
  const trainedUma = (trainedCharaId: number, cardId: number) => ({
    ...careerState,
    trained_chara_id: trainedCharaId,
    card_id: cardId,
    running_style: 1,
    rank_score: 15000
  });
  const jsonFile = (name: string, value: unknown) => ({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(value))
  });

  // Build search takes the turn umadump saved as her build, her skill points and fans.
  await page.goto('/simulator/skills');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('menuitem', { name: 'JSON file', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'JSON file', exact: true });
  await expect(dialog.getByRole('link', { name: 'Get umadump', exact: true })).toHaveAttribute(
    'href',
    'https://werseter.github.io/umadump/'
  );
  await expect(dialog).not.toContainText('build code');
  await dialog
    .locator('input[type=file]')
    .first()
    .setInputFiles(
      jsonFile('turn_078_001.json', { single_mode_load_common: { chara_info: careerState } })
    );
  await expect(dialog).toContainText('A career’s final turn');
  await expect(dialog).toContainText('301,830 fans');
  await expect(dialog).toContainText('2,984 SP');
  await dialog.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#build-budget')).toHaveValue('2984');

  // The race field points race files to Race analysis and lets the game API's trained Uma join it.
  await page.goto('/simulator/race');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('menuitem', { name: 'JSON file', exact: true }).click();
  await dialog
    .locator('input[type=file]')
    .first()
    .setInputFiles(jsonFile('race_info_replay.json', { raceHorse: [], simDataBase64: '' }));
  await expect(dialog.getByRole('alert')).toContainText('This is a race file');

  await dialog
    .locator('input[type=file]')
    .first()
    .setInputFiles(
      jsonFile('trained_chara_load.json', {
        data_headers: { result_code: 1 },
        data: { trained_chara_array: [trainedUma(90001, 100101), trainedUma(90002, 100201)] }
      })
    );
  await expect(dialog).toContainText('2 Veterans');
  await dialog.getByRole('button', { name: 'Choose Veterans', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Choose from Veterans', exact: true });
  await expect(picker).toContainText('From trained_chara_load.json');
  await expect(picker.locator('.row')).toHaveCount(2);
  for (const row of await picker.locator('.row').all()) await row.getByRole('checkbox').check();
  await picker.getByRole('button', { name: 'Add 2 to the field', exact: true }).click();
  await expect(picker).toBeHidden();
  await expect(page.getByText('from a JSON file')).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Race field', exact: true }).locator('.runner')
  ).toHaveCount(2);
});

test('Team compare branches skill variants, shows baseline diffs, and compares teams in real CM rooms', async ({
  page
}) => {
  const savedRunner = (
    id: string,
    name: string,
    cardId: number,
    skills: Array<{ skillId: number; level: number }>
  ) => ({
    id,
    name,
    cardId,
    skills,
    trainee: {
      speed: '1200',
      stamina: '900',
      power: '1000',
      guts: '600',
      wisdom: '800',
      runningStyle: 'Nige',
      motivation: '4',
      distanceAptitudes: ['A', 'A', 'A', 'A'],
      styleAptitudes: ['A', 'A', 'A', 'A'],
      groundAptitudes: ['A', 'A']
    }
  });

  await page.addInitScript(
    (payload) => localStorage.setItem('uma.simulator.teams.v1', JSON.stringify(payload)),
    {
      rooms: '500',
      teams: [
        {
          id: 'team-base',
          name: 'Base CM',
          umas: [
            savedRunner('u-1', 'Silence Suzuka', 100202, [{ skillId: 200012, level: 1 }]),
            savedRunner('u-2', 'Tokai Teio', 100303, []),
            savedRunner('u-3', 'Gold Ship', 100703, [])
          ]
        },
        { id: 'team-empty', name: 'Team 2', umas: [] }
      ]
    }
  );

  let sentTeams: Array<{ name: string; runners: Array<{ skills: Array<{ skill_id: number }> }> }> =
    [];
  await page.route('**/api/sim/teams', async (route) => {
    const body = route.request().postDataJSON() as {
      course_id: number;
      seed: number;
      rooms: number;
      teams: typeof sentTeams;
    };
    sentTeams = body.teams;
    const rooms = body.rooms;
    const estimate = (mean: number) => ({ samples: rooms, mean, standard_error: 0.01 });
    const ranged = (mean: number) => ({ ...estimate(mean), ci: [mean - 0.02, mean + 0.02] });
    const everyRoom = <T>(value: (room: number) => T) =>
      Array.from({ length: rooms }, (_, room) => value(room));

    // She wins her first `wins` rooms, and runs out of HP on a short spurt in her last `dry`.
    const member = (wins: number, dry: number, skillIds: number[]) => {
      const ranDry = (room: number) => room >= rooms - dry;

      return {
        win_rate: ranged(wins / rooms),
        place: estimate(3),
        seconds_behind: estimate(0.25),
        finish_time: estimate(95.2),
        lengths_behind: estimate(1.5),
        races: {
          place: everyRoom((room) => (room < wins ? 1 : 3)),
          finish_time: everyRoom(() => 95.2),
          lengths_behind: everyRoom((room) => (room < wins ? 0 : 1.5)),
          max_hp: everyRoom(() => 2000),
          final_hp: everyRoom((room) => (ranDry(room) ? 0 : 200)),
          exhausted_at: everyRoom((room) => (ranDry(room) ? 1500 : null)),
          spurt: everyRoom((room) => (ranDry(room) ? 2 : 1)),
          spurt_start: everyRoom(() => 1067),
          check_distance: everyRoom(() => 1067),
          check_hp: everyRoom(() => 900),
          need_hp: everyRoom(() => 700),
          check_result: everyRoom((room) => (ranDry(room) ? 2 : 1)),
          rushed_seconds: everyRoom(() => 0),
          late_start: everyRoom(() => false),
          start_delay: everyRoom(() => 0.05),
          hp_events: everyRoom(() => []),
          hp_curve: ''
        },
        skills: skillIds.map((skill_id) => ({ skill_id, proc_rate: 0.8, mean_distance: 400 }))
      };
    };

    const rates = [0.35, 0.42, 0.31];
    const leadWins = [100, 120, 90];
    const leadDry = [100, 50, 100];
    const differences: Array<{
      team: number;
      against: number;
      win_rate: ReturnType<typeof ranged>;
      members: Array<{ lengths: ReturnType<typeof ranged> }>;
    }> = [];
    for (let i = 1; i < body.teams.length; i++) {
      for (let j = 0; j < i; j++) {
        differences.push({
          team: i,
          against: j,
          win_rate: ranged(rates[i]! - rates[j]!),
          members: [{ lengths: ranged(0.3) }, { lengths: ranged(0) }, { lengths: ranged(0) }]
        });
      }
    }

    await route.fulfill({
      json: {
        schema_version: 1,
        engine_build: 'e2e',
        source: { course_id: body.course_id, distinct_rooms: rooms },
        seed: body.seed,
        rooms,
        hp_curve_points: 41,
        teams: body.teams.map((team, index) => ({
          name: team.name,
          win_rate: ranged(rates[index] ?? 0.3),
          members: [
            member(
              leadWins[index] ?? 100,
              leadDry[index] ?? 100,
              team.runners[0]!.skills.map((skill) => skill.skill_id)
            ),
            member(50, 0, []),
            member(25, 0, [])
          ]
        })),
        differences
      }
    });
  });

  await page.goto('/simulator/teams');
  await page
    .getByRole('button', { name: 'What if for Silence Suzuka on Base CM', exact: true })
    .click();

  const dialog = page.getByRole('dialog', { name: 'What if for Silence Suzuka', exact: true });
  await expect(dialog).toBeVisible();
  const skillInput = dialog.getByRole('combobox', { name: 'Add a skill to test', exact: true });
  await skillInput.fill('Right-Handed ◎');
  await page.getByRole('option', { name: 'Right-Handed ◎', exact: true }).click();
  await skillInput.fill('Left-Handed ○');
  await page.getByRole('option', { name: 'Left-Handed ○', exact: true }).click();

  await dialog.getByRole('checkbox', { name: 'Separate team for each added skill' }).check();
  await dialog.getByRole('button', { name: 'Add 2 variants', exact: true }).click();
  await expect(dialog).toBeHidden();

  // Untouched empty Team 2 is replaced, leaving Base CM and the two auto-named skill variants.
  const rightCard = page.locator('section.team[aria-label="+ Right-Handed ◎"]');
  const leftCard = page.locator('section.team[aria-label="+ Left-Handed ○"]');
  await expect(rightCard).toBeVisible();
  await expect(leftCard).toBeVisible();
  await expect(rightCard.locator('.team-diff')).toContainText('Right-Handed ◎');
  await expect(leftCard.locator('.team-diff')).toContainText('Left-Handed ○');

  await page.getByRole('button', { name: 'Compare teams', exact: true }).click();
  const result = page.getByRole('region', { name: 'Team comparison', exact: true });
  await expect(result).toBeVisible();

  expect(sentTeams.map((team) => team.name)).toEqual([
    'Base CM',
    '+ Right-Handed ◎',
    '+ Left-Handed ○'
  ]);
  expect(sentTeams[1]!.runners[0]!.skills.map((skill) => skill.skill_id)).toContain(200011);
  expect(sentTeams[2]!.runners[0]!.skills.map((skill) => skill.skill_id)).toContain(200022);

  await expect(result).toContainText('Most wins');
  await expect(result).toContainText('Wins more');
  await expect(result.locator('.team-diff')).toHaveCount(2);
  await expect(result.locator('.team-diff').first()).toContainText('Right-Handed ◎');
  await expect(result.locator('.team-diff').first()).toContainText('fired 80%');

  // A team reads as its runners' win rate and HP only: the baseline plain, the others with what changed against it.
  const baseTeam = result.getByRole('region', { name: 'Base CM', exact: true });
  const rightTeam = result.getByRole('region', { name: '+ Right-Handed ◎', exact: true });
  const leadOf = (team: typeof baseTeam) => team.getByRole('row', { name: /Silence Suzuka/ });
  await expect(rightTeam.getByRole('columnheader')).toHaveText([
    'Runner',
    'Win rate',
    'Place',
    'Time',
    'Full spurt',
    'Survived',
    'Finish HP'
  ]);
  await expect(baseTeam.getByRole('row')).toHaveCount(4);
  await expect(leadOf(baseTeam).locator('td b')).toHaveText([
    '20.0%',
    '2.6',
    '1:35.20',
    '80.0%',
    '80.0%',
    '160'
  ]);
  await expect(leadOf(baseTeam).locator('.difference')).toHaveCount(0);
  await expect(leadOf(rightTeam).locator('td b')).toHaveText([
    '24.0%',
    '2.5',
    '1:35.20',
    '90.0%',
    '90.0%',
    '180'
  ]);
  // A lower place is the better one, and a time that did not move is neither.
  await expect(leadOf(rightTeam).locator('.difference')).toHaveText([
    /^\+4\.0/,
    /^−0\.1/,
    /^0\.00/,
    /^\+10\.0/,
    /^\+10\.0/,
    /^\+20/
  ]);
  await expect(leadOf(rightTeam).locator('.difference.better')).toHaveCount(5);
  await expect(leadOf(rightTeam).locator('.difference.even')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Runner details', exact: true })).toHaveCount(0);
  await expect(result).not.toContainText('Skill activations');

  // Under the teams the same rooms read as charts. Rooms won: a line a team, and the rooms that changed hands.
  const chartLines = '.line:not(.head):not(.foot)';
  const roomsWon = page.getByRole('figure', { name: 'Rooms won', exact: true });
  await expect(roomsWon.getByRole('rowheader')).toHaveText([
    'Base CM',
    '+ Right-Handed ◎',
    '+ Left-Handed ○'
  ]);
  await expect(roomsWon.locator('.swing').first()).toContainText('+20');
  await expect(roomsWon.locator('.swing').first()).toContainText('−0');
  // Each runner against her counterpart on the baseline: a line for each of the two other teams.
  const leads = page.getByRole('figure', { name: 'Finish against Base CM', exact: true });
  await expect(leads.locator(chartLines)).toHaveCount(6);
  await expect(leads.locator('.runner-group')).toHaveText([
    /Silence Suzuka/,
    /Tokai Teio/,
    /Gold Ship/
  ]);
  // HP at the spurt check lists every team under each runner, the baseline too: she held 900 where 700 was needed.
  const spurtHp = page.getByRole('figure', { name: 'HP at the spurt check', exact: true });
  await expect(spurtHp.locator(chartLines)).toHaveCount(9);
  await expect(spurtHp.locator(chartLines).first()).toContainText('+200');

  // Switching the comparison baseline updates the verdicts, the diff chips and every runner's differences.
  await result.getByRole('combobox', { name: 'Compare with', exact: true }).click();
  await page.getByRole('option', { name: '+ Right-Handed ◎', exact: true }).click();
  await expect(result.locator('.team-diff').first()).toContainText('−');
  await expect(result.locator('.team-diff').first()).toContainText('Right-Handed ◎');
  await expect(leadOf(rightTeam).locator('.difference')).toHaveCount(0);
  await expect(
    page.getByRole('figure', { name: 'Finish against + Right-Handed ◎', exact: true })
  ).toBeVisible();
  await expect(leadOf(baseTeam).locator('.difference.worse')).toHaveText([
    /^−4\.0/,
    /^\+0\.1/,
    /^−10\.0/,
    /^−10\.0/,
    /^−20/
  ]);

  // Against a single other team each runner is one line under one axis, headed by that team's name.
  await page.getByRole('button', { name: 'Remove + Left-Handed ○', exact: true }).click();
  await page.getByRole('button', { name: 'Compare teams', exact: true }).click();
  await expect(roomsWon.getByRole('rowheader')).toHaveText(['Base CM', '+ Right-Handed ◎']);
  await expect(leads.locator(chartLines)).toHaveCount(3);
  await expect(leads.locator('.runner-group')).toHaveCount(0);
  await expect(leads.locator('.line.head')).toContainText('+ Right-Handed ◎');
  await expect(leads.locator('.axis')).toHaveCount(1);
});

test('All simulator pages support one-click clear with undo and removing down to zero', async ({
  page
}, info) => {
  // 1. Race sim: delete individual runners down to 0, and one-click Clear field with Undo.
  await page.goto('/simulator/race');
  await useTwoRunners(page);
  const field = page.getByRole('region', { name: 'Race field', exact: true });
  const runMulti = page.getByRole('button', { name: /^Run \d+ races$/ });

  await field.getByRole('button', { name: 'Clear field', exact: true }).click();
  await expect(field.locator('.runner')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Run one race', exact: true })).toBeDisabled();
  await expect(runMulti).toBeDisabled();

  await field.getByRole('button', { name: 'Undo clear field', exact: true }).click();
  await expect(field.locator('.runner')).toHaveCount(2);

  await field
    .getByRole('button', { name: /^Delete / })
    .first()
    .click();
  await expect(field.locator('.runner')).toHaveCount(1);
  await expect(runMulti).toBeDisabled();

  await field
    .getByRole('button', { name: /^Delete / })
    .first()
    .click();
  await expect(field.locator('.runner')).toHaveCount(0);

  // 2. Build optimizer: one-click Clear runner (and Edit Uma Clear skills) plus Skills to buy Clear with Undo.
  await page.goto('/simulator/skills');
  const runnerSection = page.getByRole('region', { name: 'Runner', exact: true });
  await expect(
    runnerSection.getByRole('button', { name: 'Clear runner', exact: true })
  ).toBeDisabled();

  await runnerSection.getByRole('button', { name: 'Pick an Uma', exact: true }).click();
  const characterDialog = page.getByRole('dialog', { name: 'Select Character', exact: true });
  await characterDialog.getByRole('radio').first().click();
  await expect(characterDialog).toBeHidden();
  await expect(
    runnerSection.getByRole('button', { name: 'Change Uma', exact: true })
  ).toBeVisible();

  await runnerSection.getByLabel('Speed', { exact: true }).fill('1550');
  await runnerSection.getByRole('button', { name: 'Add skills', exact: true }).click();
  const editDialog = page.getByRole('dialog', { name: 'Edit Uma', exact: true });
  const skillSearch = editDialog.getByRole('combobox', { name: 'Add a skill', exact: true });
  await skillSearch.click();
  await page.getByRole('option').first().click();
  await expect(editDialog.locator('.picked li')).not.toHaveCount(0);

  await editDialog.getByRole('button', { name: 'Clear skills', exact: true }).click();
  await expect(editDialog.locator('.picked li')).toHaveCount(0);
  await editDialog.getByRole('button', { name: 'Undo clear skills', exact: true }).click();
  await expect(editDialog.locator('.picked li')).not.toHaveCount(0);
  await editDialog.getByRole('button', { name: 'Save Uma', exact: true }).click();
  await expect(editDialog).toBeHidden();

  await runnerSection.screenshot({ path: info.outputPath('sim-build-runner.png') });
  await runnerSection.getByRole('button', { name: 'Clear runner', exact: true }).click();
  await expect(
    runnerSection.getByRole('button', { name: 'Pick an Uma', exact: true })
  ).toBeVisible();
  await expect(runnerSection.getByLabel('Speed', { exact: true })).toHaveValue('1200');
  await expect(runnerSection).toContainText('No skills yet.');

  await runnerSection.getByRole('button', { name: 'Undo clear runner', exact: true }).click();
  await expect(
    runnerSection.getByRole('button', { name: 'Change Uma', exact: true })
  ).toBeVisible();
  await expect(runnerSection.getByLabel('Speed', { exact: true })).toHaveValue('1550');

  const offersSection = page.getByRole('region', { name: 'Skills to buy', exact: true });
  const offerSearch = offersSection.getByRole('combobox', {
    name: 'Add a skill on offer',
    exact: true
  });
  await offerSearch.click();
  await page.getByRole('option').first().click();
  await expect(offersSection.locator('.offers li')).toHaveCount(1);
  await offersSection.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(offersSection.locator('.offers li')).toHaveCount(0);
  await offersSection
    .getByRole('button', { name: 'Undo clear skills to buy', exact: true })
    .click();
  await expect(offersSection.locator('.offers li')).toHaveCount(1);

  // 3. HP calculator: one-click Clear runner.
  await page.goto('/simulator/hp');
  const hpRunner = page.getByRole('region', { name: 'Runner', exact: true });
  await expect(hpRunner.getByRole('button', { name: 'Clear runner', exact: true })).toBeEnabled();
  await hpRunner.getByRole('button', { name: 'Clear runner', exact: true }).click();
  await expect(hpRunner.getByRole('button', { name: 'Pick an Uma', exact: true })).toBeVisible();
  await expect(hpRunner.getByLabel('Speed', { exact: true })).toHaveValue('1200');

  // 4. Team compare: one-click Clear teams with Undo, remove all teams down to 0, and persist empty state.
  await page.goto('/simulator/teams');
  const teamsSection = page.getByRole('region', { name: 'Teams', exact: true });
  await expect(teamsSection.locator('section.team')).toHaveCount(2);
  await teamsSection.screenshot({ path: info.outputPath('sim-teams-actions.png') });

  await teamsSection.getByRole('button', { name: 'Clear teams', exact: true }).click();
  await expect(teamsSection.locator('section.team')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Compare teams', exact: true })).toBeDisabled();
  await expect(page.getByText('Add at least one team first.')).toBeVisible();

  await teamsSection.getByRole('button', { name: 'Undo clear teams', exact: true }).click();
  await expect(teamsSection.locator('section.team')).toHaveCount(2);

  await teamsSection.getByRole('button', { name: 'Remove Team 1', exact: true }).click();
  await expect(teamsSection.locator('section.team')).toHaveCount(1);
  await expect(
    teamsSection.getByRole('button', { name: 'Remove Team 2', exact: true })
  ).toBeEnabled();
  await teamsSection.getByRole('button', { name: 'Remove Team 2', exact: true }).click();
  await expect(teamsSection.locator('section.team')).toHaveCount(0);

  await page.reload();
  await expect(
    page.getByRole('region', { name: 'Teams', exact: true }).locator('section.team')
  ).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Shop skills picker auto-adds prerequisites, syncs white hints, advances hint focus, and excludes owned upgrades', async ({
  page
}, info) => {
  await page.goto('/simulator/skills');

  const offersSection = page.getByRole('region', { name: 'Skills to buy', exact: true });
  await offersSection.getByRole('button', { name: 'Shop skills', exact: true }).click();

  const dialog = page.getByRole('dialog', { name: 'Shop skills', exact: true });
  await expect(dialog).toBeVisible();

  // Negative purple debuffs never appear in the shop picker.
  const shopSearch = dialog.getByLabel('Search shop skills', { exact: true });
  await shopSearch.fill('Left-Handed ×');
  await expect(dialog).toContainText('No shop skills match');

  // Search, press ArrowDown into the grid, and press Enter to add Swinging Maestro + Corner Recovery ○.
  await shopSearch.fill('Swinging Maestro');
  await shopSearch.press('ArrowDown');
  await page.keyboard.press('Enter');

  // Also add Right-Handed ◎, which auto-adds Right-Handed ○ (and shares one white hint).
  await page.keyboard.press('`');
  await shopSearch.fill('Right-Handed ◎');
  await shopSearch.press('ArrowDown');
  await page.keyboard.press('Enter');

  await shopSearch.fill('');
  if (info.project.name === 'mobile-chromium') {
    await dialog.getByRole('radio', { name: /^Selected \(4\)/ }).click();
  }

  const maestroHint = dialog.getByLabel('Hint level for Swinging Maestro', { exact: true });
  const recoveryHint = dialog.getByLabel('Hint level for Corner Recovery ○', { exact: true });
  const rightHandedHint = dialog.getByLabel('Hint level for Right-Handed ◎', { exact: true });

  await expect(maestroHint).toBeVisible();
  await expect(recoveryHint).toBeVisible();
  await expect(rightHandedHint).toBeVisible();

  // Typing a digit sets the hint and automatically advances focus to the next hint input.
  await rightHandedHint.click();
  await page.keyboard.type('3');
  await expect(rightHandedHint).toHaveValue('3');
  await expect(maestroHint).toBeFocused();
  await page.keyboard.type('2');
  await expect(maestroHint).toHaveValue('2');
  await expect(recoveryHint).toBeFocused();
  await page.keyboard.type('5');
  await expect(recoveryHint).toHaveValue('5');

  await dialog.screenshot({ path: info.outputPath('shop-skill-picker.png') });
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(dialog).toBeHidden();

  // Both Right-Handed ◎ and Right-Handed ○ share hint 3 (-30%).
  const offersList = offersSection.getByRole('list', { name: 'Skills on offer', exact: true });
  await expect(offersList.getByRole('listitem')).toHaveCount(4);
  await expect(
    offersList
      .getByRole('listitem')
      .filter({ has: page.getByRole('group', { name: 'Hint for Right-Handed ◎' }) })
  ).toContainText('−30%');
  await expect(
    offersList
      .getByRole('listitem')
      .filter({ has: page.getByRole('group', { name: 'Hint for Right-Handed ○' }) })
  ).toContainText('−30%');

  // Typing a digit directly in the main Skills to buy list syncs ○/◎ and advances focus to the next distinct skill.
  if (info.project.name === 'chromium') {
    const mainRightHanded = offersList.getByLabel('Hint level for Right-Handed ◎', { exact: true });
    const mainMaestro = offersList.getByLabel('Hint level for Swinging Maestro', { exact: true });
    await mainRightHanded.click();
    await page.keyboard.type('4');
    await expect(mainRightHanded).toHaveValue('4');
    await expect(
      offersList.getByLabel('Hint level for Right-Handed ○', { exact: true })
    ).toHaveValue('4');
    await expect(mainMaestro).toBeFocused();
  }

  await offersSection.screenshot({ path: info.outputPath('skills-to-buy-offers.png') });

  // Adding Swinging Maestro as owned removes both Swinging Maestro and Corner Recovery ○ from offers.
  const runnerSection = page.getByRole('region', { name: 'Runner', exact: true });
  await runnerSection.getByRole('button', { name: 'Add skills', exact: true }).click();
  const editDialog = page.getByRole('dialog', { name: 'Edit Uma', exact: true });
  const runnerSearch = editDialog.getByRole('combobox', { name: 'Add a skill', exact: true });
  await runnerSearch.fill('Swinging Maestro');
  await page.getByRole('option', { name: 'Swinging Maestro', exact: true }).click();
  await editDialog.getByRole('button', { name: 'Save Uma', exact: true }).click();
  await expect(editDialog).toBeHidden();

  await expect(offersList.getByRole('listitem')).toHaveCount(2);
  await expect(offersList).not.toContainText('Swinging Maestro');
  await expect(offersList).not.toContainText('Corner Recovery ○');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test.describe('Killer Tunes offers', () => {
  test.beforeEach(async ({ page }) => {
    const conditions = 'distance_type==3&phase_random==1&order_rate<=50';
    const skills = [
      {
        skill_id: 201601,
        name: 'Groundwork',
        rarity: 1,
        base_cost: 100,
        conditions: 'phase==0',
        icon: 'utx_ico_skill_20041.webp'
      },
      { skill_id: 200722, name: 'Up-Tempo', rarity: 1, base_cost: 160, conditions },
      {
        skill_id: 200721,
        name: 'Killer Tunes',
        rarity: 2,
        base_cost: 160,
        conditions,
        icon: 'utx_ico_skill_20012.webp'
      },
      {
        skill_id: 102102111,
        name: 'A Prayer for Our Predecessors',
        rarity: 6,
        evolves_from: 200721,
        character_ids: [102102],
        conditions
      },
      {
        skill_id: 100901111,
        name: 'Perfectly Tuned',
        rarity: 6,
        evolves_from: 200721,
        character_ids: [100901],
        conditions
      },
      {
        skill_id: 102701111,
        name: 'Let Those Muscles SING!',
        rarity: 6,
        evolves_from: 200721,
        character_ids: [102701],
        conditions
      }
    ];

    await page.route('**/resources/**/skills.json*', (route) => route.fulfill({ json: skills }));
    await page.route('**/resources/**/simulator_skills.json*', (route) =>
      route.fulfill({ json: { skills: skills.map(({ skill_id }) => ({ skill_id })) } })
    );
    await page.route('**/resources/**/character.json*', (route) =>
      route.fulfill({
        json: [
          { id: '100901', name: 'Daiwa Scarlet', isReleased_en: true },
          { id: '102701', name: 'Mejiro Ryan', isReleased_en: true }
        ]
      })
    );
    await page.addInitScript(() =>
      localStorage.setItem('uma.simulator.course', JSON.stringify({ courseId: '10606' }))
    );

    await page.goto('/simulator/skills');
  });

  async function pickRunner(page: Page, name: string) {
    const runner = page.getByRole('region', { name: 'Runner', exact: true });
    const picker = page.getByRole('dialog', { name: 'Select Character', exact: true });

    await runner.getByRole('button', { name: /^(Pick an Uma|Change Uma)$/ }).click();
    await picker.getByRole('radio', { name, exact: true }).click();
    await expect(runner.getByRole('button', { name: 'Change Uma' })).toHaveText(name);
  }

  test('Enter in the skill search chooses the named gold and only the selected outfit’s evolution', async ({
    page
  }) => {
    await pickRunner(page, 'Daiwa Scarlet');
    const search = page.getByRole('combobox', { name: 'Add a skill on offer' });
    const offers = page.getByRole('list', { name: 'Skills on offer' });

    await search.fill('Killer Tunes');
    await expect(page.getByRole('option', { name: 'Killer Tunes', exact: true })).toBeVisible();
    await search.press('Enter');

    await expect(offers.getByRole('listitem')).toHaveCount(3);
    await expect(offers).toContainText('Up-Tempo');
    await expect(offers).toContainText('Perfectly Tuned');
    await expect(offers).toContainText('needs Killer Tunes first');
    await expect(offers).not.toContainText('A Prayer for Our Predecessors');
  });

  test('changing the runner updates automatic evolutions and respects manual removal', async ({
    page
  }) => {
    const offers = page.getByRole('list', { name: 'Skills on offer' });

    await page.getByRole('combobox', { name: 'Add a skill on offer' }).fill('Killer Tunes');
    await page.getByRole('option', { name: 'Killer Tunes', exact: true }).click();
    await expect(offers.getByRole('listitem')).toHaveCount(2);

    await pickRunner(page, 'Daiwa Scarlet');
    await expect(offers).toContainText('Perfectly Tuned');

    const lock = offers.getByRole('button', {
      name: 'Lock Perfectly Tuned so every build buys it'
    });
    await lock.click();
    await expect(lock).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(lock).toHaveAttribute('aria-pressed', 'true');

    await pickRunner(page, 'Mejiro Ryan');
    await expect(offers).toContainText('Let Those Muscles SING!');
    await expect(offers).not.toContainText('Perfectly Tuned');

    await offers.getByRole('button', { name: 'Remove Let Those Muscles SING!' }).click();
    await offers.getByRole('button', { name: 'Raise the hint for Killer Tunes' }).click();

    await page.reload();
    await expect(offers.getByRole('group', { name: 'Hint for Killer Tunes' })).toContainText('1');
    await expect(offers).not.toContainText('Let Those Muscles SING!');
    await expect(offers.getByRole('listitem')).toHaveCount(2);
  });

  test('distance and effect icon filters narrow the skill list and reset cleanly', async ({
    page
  }, info) => {
    await page.getByRole('button', { name: 'Shop skills', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Shop skills', exact: true });
    const gold = dialog.getByRole('button', { name: 'Killer Tunes', exact: true });
    const unrestricted = dialog.getByRole('button', { name: 'Groundwork', exact: true });

    await expect(gold).toBeVisible();
    await expect(unrestricted).toBeVisible();

    if (info.project.name === 'mobile-chromium') {
      await dialog.getByRole('button', { name: 'Filters', exact: true }).click();
    }

    const distance = dialog.getByRole('group', { name: 'Filter by distance', exact: true });
    const medium = distance.getByRole('button', { name: 'Medium', exact: true });

    await medium.click();
    await expect(gold).toBeVisible();
    await expect(unrestricted).toHaveCount(0);

    await medium.click();
    await expect(unrestricted).toBeVisible();

    const effects = dialog.getByRole('group', { name: 'Filter by effect icon' });
    await effects.getByRole('button', { name: 'Acceleration', exact: true }).click();
    await expect(unrestricted).toBeVisible();
    await expect(gold).toHaveCount(0);

    await dialog.getByRole('button', { name: 'Reset filters', exact: true }).click();
    await expect(gold).toBeVisible();
  });

  test('Enter in Shop skills adds the matching gold before evolutions found by keyword', async ({
    page
  }) => {
    await pickRunner(page, 'Daiwa Scarlet');
    await page.getByRole('button', { name: 'Shop skills', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Shop skills', exact: true });
    const search = dialog.getByLabel('Search shop skills', { exact: true });

    await expect(dialog).toBeVisible();
    await search.fill('Killer Tunes');
    await expect(dialog.getByRole('button', { name: 'Killer Tunes', exact: true })).toBeVisible();
    await search.press('Enter');
    await dialog.getByRole('button', { name: 'Done', exact: true }).click();

    const offers = page.getByRole('list', { name: 'Skills on offer' });
    await expect(offers).toContainText('Perfectly Tuned');
    await expect(offers).not.toContainText('A Prayer for Our Predecessors');
    await expect(offers.getByRole('listitem')).toHaveCount(3);
  });
});

test('Shop skills hint buttons keep both white ranks in sync and stop at levels 0 and 5', async ({
  page
}, info) => {
  await page.goto('/simulator/skills');
  await page.getByRole('button', { name: 'Shop skills', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Shop skills', exact: true });

  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Right-Handed ◎', exact: true }).click();

  if (info.project.name === 'mobile-chromium') {
    await dialog.getByRole('radio', { name: /^Selected \(2\)/ }).click();
  }

  const lower = dialog.getByRole('button', { name: 'Lower the hint for Right-Handed ◎' });
  const raise = dialog.getByRole('button', { name: 'Raise the hint for Right-Handed ◎' });
  const hint = dialog.getByLabel('Hint level for Right-Handed ◎', { exact: true });
  await expect(lower).toBeDisabled();

  for (let level = 1; level <= 5; level++) {
    await raise.click();
  }

  await expect(hint).toHaveValue('5');
  await expect(raise).toBeDisabled();

  await lower.click();
  await expect(hint).toHaveValue('4');
  await expect(raise).toBeEnabled();

  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  const offers = page.getByRole('list', { name: 'Skills on offer' });

  for (const rank of ['◎', '○']) {
    await expect(
      offers.getByRole('group', { name: 'Hint for Right-Handed ' + rank })
    ).toContainText('4');
  }
});
