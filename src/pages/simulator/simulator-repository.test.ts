import { encode } from '@msgpack/msgpack';
import { describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/services/http/http-client';
import { createSimulatorRepository } from './simulator-repository';
import { validateSimulatorResponse } from './simulator-response';

describe('simulator lab repository', () => {
  it.each([null, [], { alternatives: [null] }, { alternatives: [['missing result']] }])(
    'rejects malformed comparison envelopes (%j)',
    async (result) => {
      const repository = createSimulatorRepository(async () => JSON.stringify(result));
      await expect(
        repository.comparison({
          body: { input: { runners: [{}, {}] }, seeds: [1], source_input_index: 0 }
        })
      ).rejects.toThrow(/incompatible results/);
    }
  );

  it('rejects a comparison whose seed list omits part of its population', async () => {
    const alternative = {
      schema_version: 5,
      engine_build: 'fixture',
      runs: 2,
      seeds: [1],
      finish_times: [
        [80, 81],
        [81, 80]
      ],
      finish_order: [
        [0, 1],
        [1, 0]
      ],
      last_spurt_decisions: [
        [1, 1],
        [1, 1]
      ]
    };

    const repository = createSimulatorRepository(async () =>
      JSON.stringify({ version: 1, source_input_index: 0, alternatives: [['test', alternative]] })
    );

    await expect(
      repository.comparison({
        body: { input: { runners: [{}, {}] }, seeds: [1, 2], source_input_index: 0 }
      })
    ).rejects.toThrow(/incompatible results/);
  });

  it('rejects changed sample mapping and malformed HP/spurt columns', async () => {
    const result: Record<string, unknown> = {
      schema_version: 5,
      engine_build: 'fixture',
      runs: 1,
      seeds: [42],
      finish_order: [[0, 1]],
      finish_times: [[80, 81]]
    };

    const repository = createSimulatorRepository(async () => JSON.stringify(result));
    await expect(repository.monteCarlo({ body: { seeds: [43] } })).rejects.toThrow(
      /incompatible results/
    );

    result.max_hp = [[1200]];
    await expect(repository.monteCarlo({ body: {} })).rejects.toThrow(/incompatible results/);
    delete result.max_hp;
    result.check_hp = [[[800], ['invalid']]];
    await expect(repository.monteCarlo({ body: {} })).rejects.toThrow(/incompatible results/);
  });

  it('validates compact skill traces before displaying distributions', async () => {
    const result = {
      schema_version: 5,
      engine_build: 'fixture',
      runs: 1,
      seeds: [1],
      finish_order: [[0, 1]],
      finish_times: [[80, 81]],
      skill_procs: [
        { activations: [[0, 200101, 0, 0, 1, 20, 4, 1, 0, 1]], effects: [[0, 1, 2, 3]] }
      ]
    };

    const repository = createSimulatorRepository(async () => JSON.stringify(result));
    expect((await repository.monteCarlo({ body: {} })).result.skill_procs).toHaveLength(1);
    result.skill_procs[0]!.activations[0]![8] = 1;
    await expect(repository.monteCarlo({ body: {} })).rejects.toThrow(/incompatible results/);
    result.skill_procs[0]!.activations[0]![8] = 0;
    result.skill_procs[0]!.activations[0]![0] = 2;
    await expect(repository.monteCarlo({ body: {} })).rejects.toThrow(/incompatible results/);
  });

  it('posts the body to the backend simulator route without browser-supplied credentials', async () => {
    const raw = JSON.stringify({
      schema_version: 5,
      engine_build: 'fixture',
      runs: 2,
      seeds: [1, 2],
      finish_order: [
        [0, 1],
        [1, 0]
      ],
      finish_times: [
        [80, 81],
        [81, 80]
      ]
    });

    const request = vi.fn(async () => raw);
    const repository = createSimulatorRepository(request);

    const run = await repository.monteCarlo({ body: { runs: 2 } });

    expect(request).toHaveBeenCalledWith('/api/sim/monte-carlo', {
      method: 'POST',
      headers: { accept: 'application/json' },
      browserProof: false,
      body: { runs: 2 },
      responseType: 'text'
    });

    expect(run.raw).toBe(raw);
    expect(run.result.runs).toBe(2);
  });

  it('explains a non-JSON body instead of surfacing a parse error', async () => {
    const repository = createSimulatorRepository(async () => 'msgpack bytes');

    await expect(repository.monteCarlo({ body: {} })).rejects.toThrow(/incompatible response body/);
  });

  it('posts optimize runs to the backend route without browser-supplied credentials', async () => {
    const request = vi.fn(async () => '{"schema_version":3,"mode":"cm","report":{"finalists":[]}}');
    const repository = createSimulatorRepository(request);

    const run = await repository.optimize({ body: { mode: 'cm' } });

    expect(request).toHaveBeenCalledWith('/api/sim/optimize', {
      method: 'POST',
      headers: { accept: 'application/json' },
      browserProof: false,
      body: { mode: 'cm' },
      responseType: 'text'
    });

    expect(run.result.mode).toBe('cm');
  });

  it('posts generated fields to the backend route and validates their teams', async () => {
    const runner = {
      stats: { speed: 1200, stamina: 900, power: 1000, guts: 600, wisdom: 800 },
      running_style: 'Nige',
      motivation: 4,
      aptitudes: { distance: [7, 7, 7, 7], running_style: [7, 7, 7, 7], ground: [7, 7] },
      skills: [{ skill_id: 200001, level: 1 }],
      frame_order: 1,
      team_id: 1,
      is_mob: false
    };
    const result = {
      schema_version: 1,
      source: { kind: 'rooms', course_id: 10506 },
      layout: { teams: 1, team_size: 2, mobs: 0, mob_team_size: 3 },
      teams: [{ team_id: 1, kind: 'player', runners: [runner, { ...runner, frame_order: 2 }] }]
    };
    const request = vi.fn(async () => JSON.stringify(result));
    const repository = createSimulatorRepository(request);

    const run = await repository.field({ body: { course_id: 10506 } });

    expect(request).toHaveBeenCalledWith('/api/sim/field', {
      method: 'POST',
      headers: { accept: 'application/json' },
      browserProof: false,
      body: { course_id: 10506 },
      responseType: 'text'
    });
    expect(run.result.teams[0]!.runners).toHaveLength(2);

    await expect(
      createSimulatorRepository(async () => JSON.stringify({ ...result, teams: [] })).field({
        body: {}
      })
    ).rejects.toThrow(/incompatible results/);
  });

  it('posts team comparisons to the backend route and validates paired differences', async () => {
    const estimate = { samples: 200, mean: 0.4, standard_error: 0.03 };
    const ranged = { ...estimate, ci: [0.34, 0.46] };
    const races = {
      place: [1, 4],
      finish_time: [121.3, 122.1],
      lengths_behind: [0, 3.2],
      max_hp: [2000, 2000],
      final_hp: [310, 0],
      exhausted_at: [null, 1880],
      spurt: [1, 2],
      spurt_start: [1333, 1402],
      check_distance: [1333, 1333],
      check_hp: [900, 640],
      need_hp: [700, 720],
      check_result: [1, 2],
      rushed_seconds: [0, 3.5],
      late_start: [false, true],
      start_delay: [0.05, 0.12],
      hp_events: [[{ skill_id: 200331, hp: 110, late: false }], []],
      hp_curve: btoa(String.fromCharCode(250, 120, 30, 250, 90, 0))
    };
    const member = {
      win_rate: ranged,
      place: { samples: 2, mean: 2.5, standard_error: 1.5 },
      seconds_behind: { samples: 2, mean: 0.35, standard_error: 0.04 },
      finish_time: { samples: 2, mean: 121.7, standard_error: 0.4 },
      lengths_behind: { samples: 2, mean: 1.6, standard_error: 1.6 },
      skills: [{ skill_id: 200531, proc_rate: 0.85, mean_distance: 1042.5 }],
      races
    };
    const lengths = { ...estimate, mean: 0.4, ci: [0.1, 0.7] };
    const result = {
      schema_version: 1,
      engine_build: 'fixture',
      source: { course_id: 10506, distinct_rooms: 200 },
      seed: 42,
      rooms: 2,
      hp_curve_points: 3,
      teams: [
        { name: 'Base', win_rate: ranged, members: [member, member, member] },
        { name: '+ Skill', win_rate: ranged, members: [member, member, member] }
      ],
      differences: [
        {
          team: 1,
          against: 0,
          win_rate: { ...estimate, mean: 0.03, ci: [0.01, 0.05] },
          members: [{ lengths }, { lengths }, { lengths }]
        }
      ]
    };
    const body = { teams: [{ name: 'Base' }, { name: '+ Skill' }] };
    const request = vi.fn(async () => JSON.stringify(result));
    const repository = createSimulatorRepository(request);

    const run = await repository.teams({ body });

    expect(request).toHaveBeenCalledWith('/api/sim/teams', {
      method: 'POST',
      headers: { accept: 'application/json' },
      browserProof: false,
      body,
      responseType: 'text'
    });
    expect(run.result.teams).toHaveLength(2);
    expect(run.result.differences).toHaveLength(1);

    await expect(
      createSimulatorRepository(async () => JSON.stringify({ ...result, differences: [] })).teams({
        body
      })
    ).rejects.toThrow(/incompatible results/);

    const shortRaces = { ...member, races: { ...races, final_hp: [310] } };
    const missingRoom = {
      ...result,
      teams: result.teams.map((team) => ({ ...team, members: [shortRaces, member, member] }))
    };
    await expect(
      createSimulatorRepository(async () => JSON.stringify(missingRoom)).teams({ body })
    ).rejects.toThrow(/incompatible results/);
  });

  it('rejects malformed rankings and explains an unavailable service', async () => {
    const repository = createSimulatorRepository(async () =>
      JSON.stringify({
        schema_version: 5,
        engine_build: 'fixture',
        runs: 1,
        seeds: [1],
        finish_order: [[0, 0]],
        finish_times: [[80, 81]]
      })
    );

    await expect(repository.monteCarlo({ body: {} })).rejects.toThrow(/incompatible results/);
    const unavailable = createSimulatorRepository(async () => {
      throw new HttpError(
        404,
        'Not Found',
        '/api/sim/stamina',
        '',
        new Response(null, { status: 404 })
      );
    });

    await expect(unavailable.stamina({ body: {} })).rejects.toThrow(
      /backend does not provide the simulator API/
    );
  });

  it('reads what each fired skill did to her HP and rejects a malformed measure', async () => {
    const result = {
      model: 'fixture',
      course_id: 10506,
      seed: 7,
      survived: true,
      full_spurt: true,
      max_hp: 2400,
      remaining_hp: 120,
      hp_deficit: 0,
      minimum_hp: 120,
      consumed_hp: 2410,
      recovered_hp: 130,
      debuff_hp_loss: 0,
      wasted_recovery_hp: 0,
      effects_applied: 0,
      skill_activations: [{ skill_id: 200351, time_seconds: 54, distance_m: 1120 }],
      skill_hp: [{ skill_id: 200351, hp: 131.8 }],
      exhausted_at: null,
      finish_time_seconds: 121.4,
      last_spurt_start_distance_m: 1333.3,
      last_spurt_decision: 1,
      check_hp: [900],
      spurt_calculation_times: [80.1],
      spurt_calculation_distances: [1333.3],
      full_spurt_need_hp: [700],
      spurt_calculation_results: [1]
    };
    const malformed = { ...result, skill_hp: [{ skill_id: 200351, hp: 'a lot' }] };

    const run = await createSimulatorRepository(async () => JSON.stringify(result)).stamina({
      body: {}
    });

    expect(run.result.skill_hp).toEqual([{ skill_id: 200351, hp: 131.8 }]);
    await expect(
      createSimulatorRepository(async () => JSON.stringify(malformed)).stamina({ body: {} })
    ).rejects.toThrow(/incompatible results/);
  });

  it('explains local authentication failures without asking for a browser API key', async () => {
    const repository = createSimulatorRepository(async () => {
      throw new HttpError(
        401,
        'Unauthorized',
        '/api/sim/stamina',
        '',
        new Response(null, { status: 401 })
      );
    });

    await expect(repository.stamina({ body: {} })).rejects.toThrow(
      /SIMULATOR_API_KEY in \.env\.development\.local/
    );
  });

  it('keeps a plain-text framework rejection instead of only the status line', async () => {
    const repository = createSimulatorRepository(async () => {
      throw new HttpError(
        422,
        'Unprocessable Entity',
        '/api/sim/optimize',
        'Failed to deserialize the JSON body: purchases[0].skills[0] expected struct OwnedSkill',
        new Response(null, { status: 422 })
      );
    });

    await expect(repository.optimize({ body: {} })).rejects.toThrow(/purchases\[0\]\.skills\[0\]/);
  });

  it('requests career pre-race as binary by default and JSON when requested', async () => {
    const summary = {
      runs: 2,
      target_rank: 1,
      goal_protection_rank: null,
      win_count: 1,
      win_pct: 50,
      target_pass_count: 1,
      target_pass_pct: 50,
      fail_count: 1,
      fail_pct: 50,
      raw_target_pass_pct: 50,
      raw_fail_pct: 50,
      reroll_count: 0,
      reroll_pct: 0,
      top3_pct: 100,
      top5_pct: 100,
      avg_place: 1.5,
      best_place: 1,
      worst_place: 2,
      finish_histogram: [1, 1, 0, 0, 0],
      full_spurt_pct: 100,
      survived_pct: 100,
      avg_hp_deficit: 0,
      hp_shortage: false,
      top_threats: []
    };
    const baselineResult = {
      schema_version: 5,
      engine_build: 'fixture',
      runs: 2,
      seeds: [1, 2],
      finish_order: [
        [0, 1],
        [1, 0]
      ],
      finish_times: [
        [80, 81],
        [81, 80]
      ]
    };
    const result = {
      schema_version: 1,
      engine_build: 'fixture',
      source_input_index: 0,
      runs: 2,
      seeds: [1, 2],
      target_rank: 1,
      goal_protection_rank: null,
      safe_target_pct: 85,
      baseline: summary,
      baseline_result: baselineResult,
      styles: [],
      skills: [],
      combos: [],
      short_circuit: 'none',
      checked_skill_count: 0,
      checked_combo_count: 0
    };
    const packed = encode(result);
    const request = vi.fn(async (_path: string, options?: { responseType?: string }) =>
      options?.responseType === 'arrayBuffer'
        ? packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength)
        : JSON.stringify(result)
    );
    const repository = createSimulatorRepository(request);
    const binaryBody = { input: { runners: [{}, {}] }, output_format: 'msgpack' };

    const binaryRun = await repository.careerPreRace({ body: binaryBody });

    expect(request).toHaveBeenCalledWith('/api/sim/career-pre-race', {
      method: 'POST',
      headers: { accept: 'application/msgpack' },
      browserProof: false,
      body: binaryBody,
      responseType: 'arrayBuffer'
    });
    expect(binaryRun.result.schema_version).toBe(1);

    const jsonBody = { input: { runners: [{}, {}] }, output_format: 'json' };
    const jsonRun = await repository.careerPreRace({ body: jsonBody });
    expect(request).toHaveBeenLastCalledWith('/api/sim/career-pre-race', {
      method: 'POST',
      headers: { accept: 'application/json' },
      browserProof: false,
      body: jsonBody,
      responseType: 'text'
    });
    expect(jsonRun.result.short_circuit).toBe('none');
  });

  it('validates career pre-race summaries, seeds, and baseline results', () => {
    const summary = {
      runs: 2,
      target_rank: 1,
      goal_protection_rank: null,
      win_count: 1,
      win_pct: 50,
      target_pass_count: 1,
      target_pass_pct: 50,
      fail_count: 1,
      fail_pct: 50,
      raw_target_pass_pct: 50,
      raw_fail_pct: 50,
      reroll_count: 0,
      reroll_pct: 0,
      top3_pct: 100,
      top5_pct: 100,
      avg_place: 1.5,
      best_place: 1,
      worst_place: 2,
      finish_histogram: [1, 1, 0, 0, 0],
      full_spurt_pct: 100,
      survived_pct: 100,
      avg_hp_deficit: 0,
      hp_shortage: false,
      top_threats: []
    };
    const baselineResult = {
      schema_version: 5,
      engine_build: 'fixture',
      runs: 2,
      seeds: [1, 2],
      finish_order: [
        [0, 1],
        [1, 0]
      ],
      finish_times: [
        [80, 81],
        [81, 80]
      ]
    };
    const result = {
      schema_version: 1,
      engine_build: 'fixture',
      source_input_index: 0,
      runs: 2,
      seeds: [1, 2],
      target_rank: 1,
      goal_protection_rank: null,
      safe_target_pct: 85,
      baseline: summary,
      baseline_result: baselineResult,
      styles: [],
      skills: [],
      combos: [],
      short_circuit: 'none',
      checked_skill_count: 0,
      checked_combo_count: 0
    };
    const body = { input: { runners: [{}, {}] } };

    expect(() => validateSimulatorResponse('/api/sim/career-pre-race', body, result)).not.toThrow();
    expect(() =>
      validateSimulatorResponse('/api/sim/career-pre-race', body, { ...result, seeds: [1] })
    ).toThrow(/incompatible results/);
    expect(() =>
      validateSimulatorResponse('/api/sim/career-pre-race', body, { ...result, baseline: null })
    ).toThrow(/incompatible results/);
    expect(() =>
      validateSimulatorResponse('/api/sim/career-pre-race', body, {
        ...result,
        baseline_result: {
          ...baselineResult,
          finish_order: [
            [0, 0],
            [1, 0]
          ]
        }
      })
    ).toThrow(/incompatible results/);
  });
});
