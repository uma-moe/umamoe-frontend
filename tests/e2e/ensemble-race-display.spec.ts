import { expect, test } from './fixtures/test';
import { deflateSync, gunzipSync, gzipSync, inflateSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { mockAffinity, mockDatabase, mockVeteranProfile } from './fixtures/api';
import { resourceFixtures } from '../fixtures/resource-data';
import { makeDemoRaces } from '../../src/pages/competitive/demo-races';

const resources = JSON.parse(
  gunzipSync(readFileSync('tests/e2e/fixtures/replay-courses.json.gz')).toString()
);

const simulatorSkills = {
  skills: (resourceFixtures.skills as { skill_id: number }[]).map(({ skill_id }) => ({
    skill_id,
    alternatives: []
  }))
};

function generatedField(teamCount = 3, teamSize = 3) {
  const cards = [
    100201, 103201, 106801, 100103, 100701, 101101, 100602, 102101, 106001, 100301, 100401, 100501,
    100801, 100901, 101001, 101201, 101301, 101401
  ];
  const styles = ['Nige', 'Senko', 'Sashi', 'Oikomi'];
  return {
    schema_version: 1,
    source: { kind: 'rooms', course_id: 10506 },
    layout: { teams: teamCount, team_size: teamSize, mobs: 0, mob_team_size: 3 },
    teams: Array.from({ length: teamCount }, (_, teamIdx) => ({
      team_id: teamIdx + 1,
      kind: 'player',
      runners: Array.from({ length: teamSize }, (_, member) => {
        const idx = teamIdx * teamSize + member;
        return {
          card_id: cards[idx % cards.length],
          stats: { speed: 1200, stamina: 900, power: 1000, guts: 600, wisdom: 800 },
          running_style: styles[idx % styles.length],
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
          frame_order: idx + 1,
          team_member_id: member + 1,
          team_id: teamIdx + 1,
          is_mob: false
        };
      })
    }))
  };
}

/** Deterministic Monte Carlo fixture with realistic multi-modal distance and lane spread. */
function makeMonteCarloFixture(
  count: number,
  distance: number,
  runs = 100,
  includeTelemetry = true
) {
  const seeds = Array.from({ length: runs }, (_, i) => i + 1);
  const sources = Array.from({ length: count }, (_, i) => i);
  const band = (value: number) => [value, value - 0.1, value, value + 0.1, runs];

  const diagnostic = (source: number) => ({
    start_delay_seconds: 0.04,
    gate: source + 1,
    start_dash_end_seconds: 2.1,
    mid_place: source + 1,
    late_place: source + 1,
    blocked_seconds: 0,
    rushed_seconds: 0,
    downhill_seconds: 0,
    spot_struggle_seconds: 0,
    duel_seconds: 0,
    mode_seconds_by_phase: Array.from({ length: 4 }, () => [10, 0, 0, 0, 0]),
    spurt_start_m: Math.round(distance * 0.67),
    spurt_target_speed_mps: 24,
    spurt_onset_seconds: 80,
    full_spurt_target_speed_mps: 24,
    spurt_acceleration_seconds: 5,
    exhausted_at: null,
    rng_cursor: 12,
    hp_applications: []
  });

  const columns: number[][] = [[], [], [], []];
  const offsets = [0];
  const finish_seconds: number[] = [];
  const finish_values: number[][] = [];
  const finishTimesMatrix: number[][] = Array.from({ length: runs }, () => Array<number>(count));

  for (const source of sources) {
    for (let run = 0; run < runs; run++) {
      // Split outcomes into two realistic clusters (e.g. accel proc vs miss) plus lane drift.
      const surge = (run + source * 7) % 5 < 2 ? -0.9 : 0.6;
      const jitter = (((run * 37 + source * 13) % 19) - 9) * 0.06;
      const finish = 104 + source * 0.25 + surge + jitter;
      finishTimesMatrix[run]![source] = finish;

      const baseLane = 0.8 + ((source % 3) * 2.1 + Math.floor(source / 3) * 0.6);
      const laneJitter = (((run * 29 + source * 11) % 23) - 11) * 0.14;

      if (includeTelemetry) {
        for (let second = 0; second < Math.ceil(finish); second++) {
          const progress = Math.min(1, second / finish);
          const lateSplit = progress > 0.65 ? (progress - 0.65) * -surge * 14 : 0;
          const dist = Math.max(0, Math.min(distance, progress * distance + lateSplit));
          const lane = Math.max(0.2, Math.min(10.5, baseLane + laneJitter * progress));

          columns[0]!.push(dist);
          columns[1]!.push(lane);
          columns[2]!.push(22 + (progress > 0.67 ? 2.5 : 0));
          columns[3]!.push(Math.max(10, 100 - progress * 85));
        }

        offsets.push(columns[0]!.length);
        finish_seconds.push(finish);
        finish_values.push([
          distance,
          Math.max(0.2, Math.min(10.5, baseLane + laneJitter)),
          23.5,
          15
        ]);
      }
    }
  }

  const finish_order = finishTimesMatrix.map((times) =>
    [...sources].sort((a, b) => times[a]! - times[b]! || a - b)
  );

  const maxSecond = Math.ceil(Math.max(...finishTimesMatrix.flat()));

  return {
    schema_version: 5,
    engine_build: 'fixture-ensemble',
    runs,
    seeds,
    finish_order,
    finish_times: finishTimesMatrix,
    final_hp: seeds.map(() => sources.map(() => 15)),
    max_hp: seeds.map(() => sources.map(() => 100)),
    last_spurt_decisions: seeds.map(() => sources.map(() => 1)),
    hp_deficit: seeds.map(() => sources.map(() => 0)),
    report: {
      version: 2,
      clock: 'simulation_elapsed',
      units: ['s', 'm/s', 'm/s', 'm/s²', 'HP', 'm'],
      samples: runs,
      distance_m: [0, distance / 2, distance],
      elapsed_seconds: Array.from({ length: maxSecond + 1 }, (_, i) => i),
      runners: sources.map((source) => ({
        source_input_index: source,
        distance: [0, distance / 2, distance].map((d) => [
          band(d / 20),
          band(21),
          band(21),
          band(0),
          band(50),
          band(source)
        ]),
        elapsed: Array.from({ length: maxSecond + 1 }, (_, i) => [
          band(i * 20),
          band(source),
          band(21),
          band(100 - i * 0.7)
        ]),
        diagnostics: seeds.map(() => diagnostic(source)),
        representative_runs: [0, 0, runs - 1]
      })),
      crossing_times: seeds.map((_, run) =>
        sources.map((source) => [
          0,
          finishTimesMatrix[run]![source]! * 0.5,
          finishTimesMatrix[run]![source]!
        ])
      ),
      spatial_coverage: 0,
      spatial: [],
      ...(includeTelemetry
        ? { telemetry: { interval_seconds: 1, columns, offsets, finish_seconds, finish_values } }
        : {})
    }
  };
}

function makeNineRunnerCapture(courseId = 10606) {
  const count = 9;
  const frameSize = 4 + count * 12;
  const results = 36 + 4 * frameSize + 4;
  const events = results + count * 31 + 8;
  const bytes = Buffer.alloc(events + count * 16);

  for (const [offset, value] of [
    [0, 4],
    [4, 1],
    [12, count],
    [16, 12],
    [20, 31],
    [28, 4],
    [32, frameSize],
    [events - 4, count]
  ])
    bytes.writeInt32LE(value!, offset!);

  for (let i = 0; i < 4; i++) {
    const start = 36 + i * frameSize;
    bytes.writeFloatLE(i * 30, start);
    for (let h = 0; h < count; h++) {
      const p = start + 4 + h * 12;
      bytes.writeFloatLE(Math.max(0, [0, 700, 1600, 2400][i]! - h * 2), p);
      bytes.writeUInt16LE(400 + h * 200, p + 4);
      bytes.writeUInt16LE(2000, p + 6);
      bytes.writeUInt16LE([1000, 800, 400, 150][i]!, p + 8);
      bytes.writeInt8(-1, p + 11);
    }
  }

  for (let h = 0; h < count; h++) {
    const p = results + h * 31;
    bytes.writeInt32LE(h, p);
    bytes.writeFloatLE(105 + h * 0.2, p + 4);
    bytes.writeFloatLE(105 + h * 0.2, p + 27);
    bytes[p + 22] = (h % 3) + 1;
    const e = events + h * 16;
    bytes.writeInt16LE(14, e);
    bytes.writeFloatLE(0.5, e + 2);
    bytes[e + 6] = 3;
    bytes[e + 7] = 2;
    bytes.writeInt32LE(h, e + 8);
    bytes.writeInt32LE(200001, e + 12);
  }

  return {
    race_course_set: { id: courseId, lane_distance_max: 16.875 },
    race_scenario: deflateSync(bytes).toString('base64'),
    race_horse_data_array: makeDemoRaces(1)[0]!.runners.map((runner, idx) => ({
      frame_order: idx + 1,
      card_id: runner.cardId,
      chara_name: runner.name,
      trainer_name: 'Trainer ' + (Math.floor(idx / 3) + 1),
      team_id: Math.floor(idx / 3) + 1,
      speed: 1200,
      stamina: 950,
      pow: 1000,
      guts: 650,
      wiz: 850,
      skill_array: [200001]
    }))
  };
}

test.beforeEach(async ({ page }) => {
  await mockDatabase(page);
  await mockAffinity(page);
  await mockVeteranProfile(page);

  await page.addInitScript(() => {
    localStorage.setItem(
      'uma-browser-proof-v1',
      JSON.stringify({ token: 'test-browser-proof', expiresAt: Date.now() + 300_000 })
    );
    localStorage.setItem('uma:theme', 'dark');
  });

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

test('Race simulator shows stacked colored dots, display alternatives, and per-Uma toggles in both views', async ({
  page
}) => {
  test.setTimeout(120_000);

  await page.route('**/api/sim/monte-carlo', (route) =>
    route.fulfill({ json: makeMonteCarloFixture(9, 2500, 100) })
  );

  await page.goto('/simulator/race');
  await page
    .getByRole('button', { name: /^(Populate|Repopulate)$/ })
    .first()
    .click();
  await expect(page.locator('.field .runner')).toHaveCount(9);

  await page.getByLabel('Races', { exact: false }).first().fill('100');
  await page.getByRole('button', { name: 'Run 100 races', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edit setup', exact: true })).toBeVisible();

  const meanReplay = page.getByRole('region', { name: 'Mean race replay', exact: true });
  await meanReplay.scrollIntoViewIfNeeded();

  // Stage starts in Race positions + Stacked dots so 2D clouds are immediately clear.
  const stage = meanReplay.locator('.race-stage');
  await expect(stage).toBeVisible();
  await expect(stage).toHaveAttribute('data-ensemble-mode', 'dots');
  await expect(meanReplay.locator('.marker-button')).toHaveCount(0);
  await expect(meanReplay.locator('.opacity-note')).toContainText('Peak-lit density (100 races)');

  // Pressing Play from the initial finish preview starts the race from 0:00.
  const slider = meanReplay.getByRole('slider', { name: 'Replay time', exact: true });
  expect(Number(await slider.inputValue())).toBeGreaterThan(50);
  await meanReplay.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(async () => Number(await slider.inputValue())).toBeLessThan(15);
  await meanReplay.getByRole('button', { name: 'Pause', exact: true }).click();

  // Seek to late race (t = 90s) where bimodal clouds separate clearly.
  await slider.evaluate((el) => {
    (el as HTMLInputElement).value = '90';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });

  const stageCanvasHash = async () =>
    meanReplay.locator('canvas.stage-canvas').evaluate((canvas) => {
      const ctx = (canvas as HTMLCanvasElement).getContext('2d')!;
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let sum = 0;
      for (let i = 0; i < data.length; i += 43) sum = (sum + data[i]!) % 1_000_000_007;
      return sum;
    });

  const allBoostedHash = await stageCanvasHash();

  // Verify toggling Trails on changes the rendered frame.
  const trailsToggle = meanReplay.getByRole('button', { name: 'Trails', exact: true });
  await expect(trailsToggle).toHaveAttribute('aria-pressed', 'false');
  await trailsToggle.click();
  await expect(trailsToggle).toHaveAttribute('aria-pressed', 'true');
  const withTrailsHash = await stageCanvasHash();
  expect(withTrailsHash).not.toBe(allBoostedHash);
  await trailsToggle.click();

  // Test Shift+click soloing, restoring all, Picked (2), and manual 2-Uma comparison.
  const toggles = meanReplay.getByRole('region', {
    name: 'Toggle Umas on race display',
    exact: true
  });
  await toggles.locator('[data-ensemble-runner-toggle="2"]').click({ modifiers: ['Shift'] });
  await expect(toggles).toContainText('1 of 9 Umas');
  await toggles.locator('[data-ensemble-runner-toggle="2"]').click({ modifiers: ['Shift'] });
  await expect(toggles).toContainText('All 9 Umas');

  await toggles.getByRole('button', { name: 'Top 2', exact: true }).click();
  await expect(toggles).toContainText('2 of 9 Umas');

  await toggles.getByRole('button', { name: 'None', exact: true }).click();
  await expect(toggles).toContainText('0 of 9 Umas');

  await toggles.locator('[data-ensemble-runner-toggle="0"]').click();
  await toggles.locator('[data-ensemble-runner-toggle="1"]').click();
  await expect(toggles).toContainText('2 of 9 Umas');

  const twoBoostedHash = await stageCanvasHash();
  expect(twoBoostedHash).not.toBe(allBoostedHash);

  // Alternative displays: Density and Spread.
  await meanReplay.getByRole('radio', { name: 'Density', exact: true }).click();
  await expect(stage).toHaveAttribute('data-ensemble-mode', 'density');
  const densityHash = await stageCanvasHash();
  expect(densityHash).not.toBe(twoBoostedHash);

  await meanReplay.getByRole('radio', { name: 'Spread', exact: true }).click();
  await expect(stage).toHaveAttribute('data-ensemble-mode', 'spread');

  // Switch to Course map and verify shared state carries over and renders on its overlay canvas.
  await meanReplay.getByRole('radio', { name: 'Stacked dots', exact: true }).click();
  await meanReplay.getByRole('radio', { name: 'Course map', exact: true }).click();

  const mapScene = meanReplay.locator('.map-scene');
  await expect(mapScene).toBeVisible();
  await expect(mapScene).toHaveAttribute('data-ensemble-mode', 'dots');
  await expect(meanReplay.locator('.map-markers .runner-marker')).toHaveCount(0);

  const mapCanvasNonEmpty = async () =>
    meanReplay.locator('canvas.ensemble-canvas').evaluate((canvas) => {
      const ctx = (canvas as HTMLCanvasElement).getContext('2d')!;
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let nonZero = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) nonZero++;
      return nonZero;
    });

  await expect.poll(mapCanvasNonEmpty).toBeGreaterThan(20);

  // Full course + Zoom keep the ensemble canvas populated and aligned.
  await meanReplay.getByRole('button', { name: 'Follow the race', exact: true }).click();
  await expect.poll(mapCanvasNonEmpty).toBeGreaterThan(20);
  await meanReplay.getByRole('button', { name: 'Zoom course in', exact: true }).click();
  await expect.poll(mapCanvasNonEmpty).toBeGreaterThan(20);
  await meanReplay.getByRole('button', { name: 'Follow the race', exact: true }).click();

  // Switch Course map to Density and Spread and verify non-empty canvas pixels.
  await meanReplay.getByRole('radio', { name: 'Density', exact: true }).click();
  await expect(mapScene).toHaveAttribute('data-ensemble-mode', 'density');
  await expect.poll(mapCanvasNonEmpty).toBeGreaterThan(20);

  await meanReplay.getByRole('radio', { name: 'Spread', exact: true }).click();
  await expect(mapScene).toHaveAttribute('data-ensemble-mode', 'spread');
  await expect.poll(mapCanvasNonEmpty).toBeGreaterThan(20);

  // Check zero horizontal overflow on this viewport.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Race simulator keeps all 500 races for 1/500 exact stacking and supports light theme on dirt', async ({
  page
}) => {
  test.setTimeout(120_000);

  await page.addInitScript(() => {
    localStorage.setItem('uma:theme', 'light');
  });

  const dirtResources = structuredClone(resources);
  for (const course of dirtResources.simulator_courses.courses) course.surface = 2;
  for (const [name, json] of Object.entries(dirtResources))
    await page.route('**/resources/**/' + name + '.json*', (route) => route.fulfill({ json }));
  await page.route('**/api/sim/monte-carlo', (route) =>
    route.fulfill({ json: makeMonteCarloFixture(9, 2500, 500) })
  );

  await page.goto('/simulator/race');
  await page
    .getByRole('button', { name: /^(Populate|Repopulate)$/ })
    .first()
    .click();
  await expect(page.locator('.field .runner')).toHaveCount(9);

  await page.getByLabel('Races', { exact: false }).first().fill('500');
  await page.getByRole('button', { name: 'Run 500 races', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edit setup', exact: true })).toBeVisible();

  const meanReplay = page.getByRole('region', { name: 'Mean race replay', exact: true });
  await meanReplay.scrollIntoViewIfNeeded();

  // Retains all 500 races instead of silently truncating at 200.
  await expect(meanReplay.locator('h3').first()).toContainText('Mean race over 500 races');
  await expect(meanReplay.locator('.track-palette')).toHaveAttribute('data-surface', 'dirt');
  await expect(meanReplay.locator('.opacity-note')).toContainText('Peak-lit density (500 races)');

  // Course map overlay stays visibly painted across all 500 races.
  await meanReplay.getByRole('radio', { name: 'Course map', exact: true }).click();
  await expect
    .poll(() =>
      meanReplay.locator('canvas.ensemble-canvas').evaluate((canvas) => {
        const ctx = (canvas as HTMLCanvasElement).getContext('2d')!;
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let nonZero = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) nonZero++;
        return nonZero;
      })
    )
    .toBeGreaterThan(20);

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Race Analysis team win-rate estimate shows stacked race display with isolated settings and unique IDs', async ({
  page
}) => {
  test.setTimeout(120_000);

  await page.route('**/api/sim/race', (route) =>
    route.fulfill({ status: 503, json: { error: 'Unavailable in fixture' } })
  );
  await page.route('**/api/sim/monte-carlo', (route) =>
    route.fulfill({ json: makeMonteCarloFixture(9, 2400, 100) })
  );

  await page.goto('/competitive/race-analysis');
  const raw = makeNineRunnerCapture(10606);
  await page.locator('#race-upload').setInputFiles({
    name: 'team-comparison.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(raw))
  });

  await expect(page.getByRole('button', { name: 'Simulate', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Simulate', exact: true }).click();
  await page.getByRole('menuitem', { name: /Estimate win rate/ }).click();

  const winRates = page.locator('.win-rates');
  await expect(
    winRates.getByRole('heading', { name: 'Estimated win rate', exact: true })
  ).toBeVisible();

  const raceDisplay = winRates.getByRole('region', {
    name: 'Simulated race display',
    exact: true
  });
  await expect(raceDisplay).toBeVisible();
  await raceDisplay.scrollIntoViewIfNeeded();

  // Mounting a second RaceReplay inside Estimated win rate produces zero duplicate DOM IDs.
  const duplicateIds = await page.evaluate(() => {
    const counts = new Map<string, number>();
    for (const el of document.querySelectorAll('[id]')) {
      if (!el.id) continue;
      counts.set(el.id, (counts.get(el.id) ?? 0) + 1);
    }

    return [...counts.entries()].filter(([, count]) => count > 1);
  });
  expect(duplicateIds).toEqual([]);

  // Team toggles and 9 per-Uma toggles are present inside the team comparison estimate.
  await expect(raceDisplay.locator('.team-chip')).toHaveCount(3);
  await expect(raceDisplay.locator('[data-ensemble-runner-toggle]')).toHaveCount(9);

  // Toggle Team 1 off (leaves 6 of 9 Umas), then restore one runner to verify tri-state aria-pressed="mixed".
  await raceDisplay.locator('.team-chip').first().click();
  await expect(raceDisplay).toContainText('6 of 9 Umas');
  await raceDisplay.locator('[data-ensemble-runner-toggle="0"]').click();
  await expect(raceDisplay.locator('.team-chip').first()).toHaveAttribute('aria-pressed', 'mixed');

  // Top 2 button quickly isolates 2 Umas to compare head-to-head.
  await raceDisplay.getByRole('button', { name: 'Top 2', exact: true }).click();
  await expect(raceDisplay).toContainText('2 of 9 Umas');

  // Switching the embedded estimate replay to Course map must not overwrite the main replay's saved layout.
  const savedBefore = await page.evaluate(
    () => JSON.parse(localStorage.getItem('replay_settings') ?? '{}').layout
  );
  await raceDisplay.getByRole('radio', { name: 'Course map', exact: true }).click();
  await expect(raceDisplay.locator('.map-scene')).toBeVisible();
  await expect(raceDisplay.locator('canvas.ensemble-canvas')).toBeVisible();
  const savedAfter = await page.evaluate(
    () => JSON.parse(localStorage.getItem('replay_settings') ?? '{}').layout
  );
  expect(savedAfter).toBe(savedBefore);

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Race Analysis hides stacked race display gracefully when Monte Carlo report omits telemetry', async ({
  page
}) => {
  await page.route('**/api/sim/race', (route) =>
    route.fulfill({ status: 503, json: { error: 'Unavailable in fixture' } })
  );
  await page.route('**/api/sim/monte-carlo', (route) =>
    route.fulfill({ json: makeMonteCarloFixture(9, 2400, 1, false) })
  );

  await page.goto('/competitive/race-analysis');
  await page.locator('#race-upload').setInputFiles({
    name: 'team-comparison-no-telemetry.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(makeNineRunnerCapture(10606)))
  });

  await page.getByRole('button', { name: 'Simulate', exact: true }).click();
  await page.getByRole('menuitem', { name: /Estimate win rate/ }).click();

  const winRates = page.locator('.win-rates');
  await expect(
    winRates.getByRole('heading', { name: 'Estimated win rate', exact: true })
  ).toBeVisible();
  await expect(
    winRates.getByRole('region', { name: 'Simulated race display', exact: true })
  ).toHaveCount(0);
});

test('Mounted ensemble replay resets manual trackOverride when ensemble updates in place and switches courses cleanly across session races', async ({
  page
}) => {
  test.setTimeout(120_000);

  const raceOne = makeNineRunnerCapture(10606);
  const raceTwo = makeNineRunnerCapture(10506);
  const makeResimResponse = (rawCapture: ReturnType<typeof makeNineRunnerCapture>) => ({
    engineBuild: 'fixture-resim',
    seed: 42,
    replay: {
      encoding: 'base64',
      compression: 'gzip',
      format: 'uma-race-binary',
      data: gzipSync(inflateSync(Buffer.from(rawCapture.race_scenario, 'base64'))).toString(
        'base64'
      )
    },
    validation: { status: 'matched' },
    annotations: {
      schemaVersion: 7,
      flags: {},
      sampleTimes: [0, 30],
      horses: Array.from({ length: 9 }, (_, horseIndex) => ({
        horseIndex,
        spans: [],
        startHp: 1000,
        finalHp: 150,
        maxHp: 1000
      }))
    }
  });

  // Hold the first resimulation response until after the embedded ensemble replay mounts so
  // keepSimulation updates `ensemble` in place on the exact same mounted RaceReplay instance.
  let releaseResim: (() => void) | undefined;
  const resimGate = new Promise<void>((resolve) => {
    releaseResim = resolve;
  });
  let resimCount = 0;

  await page.route('**/api/sim/race', async (route) => {
    resimCount++;
    const payload = route.request().postDataJSON() as { capture?: { courseId?: number } };
    const isFirst = resimCount === 1;
    if (isFirst) await resimGate;

    const target = payload.capture?.courseId === 10506 ? raceTwo : raceOne;
    await route.fulfill({ json: makeResimResponse(target) });
  });

  await page.route('**/api/sim/monte-carlo', (route) => {
    const body = route.request().postDataJSON() as { capture?: { courseId?: number } };
    const distance = body.capture?.courseId === 10506 ? 2500 : 2400;
    return route.fulfill({ json: makeMonteCarloFixture(9, distance, 100) });
  });

  await page.goto('/competitive/race-analysis');
  await page.locator('#race-upload').setInputFiles([
    {
      name: 'race-one-10606.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(raceOne))
    },
    {
      name: 'race-two-10506.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(raceTwo))
    }
  ]);

  await expect(page.getByRole('button', { name: 'Simulate', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Simulate', exact: true }).click();
  await page.getByRole('menuitem', { name: /Estimate win rate/ }).click();

  const winRates = page.locator('.win-rates');
  const raceDisplay = winRates.getByRole('region', {
    name: 'Simulated race display',
    exact: true
  });
  await expect(raceDisplay).toBeVisible();
  await raceDisplay.scrollIntoViewIfNeeded();

  // Tag the mounted RaceReplay DOM node so we prove it is not destroyed and remounted.
  const replaySection = raceDisplay.locator('section.replay');
  await expect(replaySection).toBeVisible();
  await replaySection.evaluate((el) => {
    (el as HTMLElement).dataset.mountedInstance = 'same-replay';
  });

  // Hide one Uma and set a manual Track override in the embedded ensemble replay's Display options.
  await raceDisplay.locator('[data-ensemble-runner-toggle="1"]').click();
  await expect(raceDisplay).toContainText('8 of 9 Umas');

  await raceDisplay.getByRole('button', { name: 'Display options', exact: true }).click();
  const displayDialog = page.getByRole('dialog', { name: 'Display options' });
  const trackCombobox = displayDialog.getByRole('combobox', { name: 'Track', exact: true });
  await expect(trackCombobox).toContainText('Auto, Course 10606');
  await trackCombobox.click();
  await displayDialog.getByRole('option', { name: /1200m/ }).click();
  await expect(trackCombobox).toContainText('1200m');
  await page.keyboard.press('Escape');
  await expect(displayDialog).toBeHidden();

  // Release the background resimulation; EstimateRaceReplay rebuilds `ensemble` in place on the same RaceReplay.
  releaseResim?.();
  await expect(raceDisplay).toContainText('All 9 Umas');
  await expect(replaySection).toHaveAttribute('data-mounted-instance', 'same-replay');

  await raceDisplay.getByRole('button', { name: 'Display options', exact: true }).click();
  await expect(trackCombobox).toContainText('Auto, Course 10606');
  await page.keyboard.press('Escape');
  await expect(displayDialog).toBeHidden();

  // Switch to the second race (Course 10506) in the session, re-estimate win rates, and verify Course map updates cleanly.
  const racePicker = page.getByRole('combobox', { name: 'Race', exact: true });
  await racePicker.click();
  await page.getByRole('option', { name: /race-two-10506/ }).click();

  await page.getByRole('button', { name: 'Simulate', exact: true }).click();
  await page.getByRole('menuitem', { name: /Estimate win rate/ }).click();
  await expect(raceDisplay).toBeVisible();
  await raceDisplay.scrollIntoViewIfNeeded();

  await raceDisplay.getByRole('button', { name: 'Display options', exact: true }).click();
  await expect(trackCombobox).toContainText('Auto, Course 10506');
  await page.keyboard.press('Escape');
  await expect(displayDialog).toBeHidden();

  await raceDisplay.getByRole('radio', { name: 'Course map', exact: true }).click();
  await expect(raceDisplay.locator('.map-scene')).toBeVisible();
  await expect
    .poll(() =>
      raceDisplay.locator('canvas.ensemble-canvas').evaluate((canvas) => {
        const ctx = (canvas as HTMLCanvasElement).getContext('2d')!;
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let nonZero = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) nonZero++;
        return nonZero;
      })
    )
    .toBeGreaterThan(20);
});
