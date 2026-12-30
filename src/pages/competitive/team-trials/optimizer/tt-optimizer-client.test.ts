import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/services/http/http-client';
import { assignSlot, createEmptyLineup } from './tt-lineup-inference';
import {
  buildMetricsCacheKey,
  createTtOptimizerClient,
  MAX_TT_CANDIDATES,
  prepareEvaluationPlan,
  TtEvaluationCache,
  TtOptimizerClientError,
  type TtEvaluateResponse,
  type TtHttpRequester
} from './tt-optimizer-client';
import { candidateFromRawRecord, TT_CATEGORIES, type TtVeteranCandidate } from './tt-veterans';

function makeManyVeterans(): TtVeteranCandidate[] {
  const list: TtVeteranCandidate[] = [];
  for (let chara = 1; chara <= 25; chara += 1) {
    const cardId = (1000 + chara) * 100 + 1;
    for (let variant = 1; variant <= 8; variant += 1) {
      const id = chara * 100 + variant;
      list.push(
        candidateFromRawRecord(
          {
            trained_chara_id: id,
            card_id: cardId,
            speed: 1000 + variant * 40,
            stamina: 800 + variant * 10,
            power: 950 + variant * 15,
            guts: 600,
            wiz: 900,
            rank_score: 14000 + variant * 500,
            running_style: 2,
            proper_distance_short: 7,
            proper_distance_mile: 7,
            proper_distance_middle: 7,
            proper_distance_long: 7,
            proper_ground_turf: 7,
            proper_ground_dirt: 7
          },
          'companion'
        )!
      );
    }
  }
  return list;
}

describe('tt-optimizer-client', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('guarantees retaining at least the best build per (category, charaId) before applying the 150 cap', () => {
    const veterans = makeManyVeterans();
    const lineup = createEmptyLineup('empty');
    const plan = prepareEvaluationPlan({
      veterans,
      lineup,
      includeOffAptitude: false,
      maxCandidates: MAX_TT_CANDIDATES
    });

    expect(plan.totalUniqueBuilds).toBe(200);
    expect(plan.selectedCandidates.length).toBe(150);
    expect(plan.droppedBuilds).toBe(50);

    for (const category of TT_CATEGORIES) {
      const presentCharas = new Set(plan.eligibleByCategory[category].map((v) => v.charaId));
      expect(presentCharas.size).toBe(25);
    }
  });

  it('retains 100% of unbalanced eligible builds when total unique builds <= 150', () => {
    const unbalanced: TtVeteranCandidate[] = [];
    for (let i = 1; i <= 70; i += 1) {
      const charaBucket = (i % 10) + 1;
      const cardId = (1000 + charaBucket) * 100 + 1;
      unbalanced.push(
        candidateFromRawRecord(
          {
            trained_chara_id: i,
            card_id: cardId,
            speed: 900 + i * 10,
            stamina: 800,
            power: 900,
            guts: 600,
            wiz: 850,
            rank_score: 12000 + i * 100,
            running_style: 2,
            proper_distance_short: i <= 15 ? 7 : 3,
            proper_distance_mile: i > 10 && i <= 60 ? 7 : 3,
            proper_distance_middle: i > 20 ? 7 : 3,
            proper_distance_long: i > 45 ? 7 : 3,
            proper_ground_turf: 7,
            proper_ground_dirt: i % 7 === 0 ? 7 : 1
          },
          'companion'
        )!
      );
    }

    const plan = prepareEvaluationPlan({
      veterans: unbalanced,
      lineup: createEmptyLineup('empty'),
      includeOffAptitude: false,
      maxCandidates: MAX_TT_CANDIDATES
    });

    expect(plan.totalUniqueBuilds).toBe(70);
    expect(plan.selectedCandidates).toHaveLength(70);
    expect(plan.droppedBuilds).toBe(0);
  });

  it('executes Stage-1 and Stage-2 sequentially and caches evaluation metrics across calls', async () => {
    const v1 = candidateFromRawRecord(
      {
        trained_chara_id: 1,
        card_id: 100101,
        speed: 1200,
        stamina: 850,
        power: 1050,
        guts: 650,
        wiz: 950,
        running_style: 1,
        proper_distance_short: 7,
        proper_ground_turf: 7
      },
      'companion'
    )!;
    const v2 = candidateFromRawRecord(
      {
        trained_chara_id: 2,
        card_id: 100201,
        speed: 1220,
        stamina: 860,
        power: 1060,
        guts: 660,
        wiz: 960,
        running_style: 2,
        proper_distance_short: 7,
        proper_ground_turf: 7
      },
      'companion'
    )!;
    const v3 = candidateFromRawRecord(
      {
        trained_chara_id: 3,
        card_id: 100301,
        speed: 1240,
        stamina: 870,
        power: 1070,
        guts: 670,
        wiz: 970,
        running_style: 3,
        proper_distance_short: 7,
        proper_ground_turf: 7
      },
      'companion'
    )!;

    let lineup = createEmptyLineup('replay');
    lineup = assignSlot(lineup, 'sprint', 0, v1);
    lineup = assignSlot(lineup, 'sprint', 1, v2);
    lineup = assignSlot(lineup, 'sprint', 2, v3);

    const plan = prepareEvaluationPlan({ veterans: [v1, v2, v3], lineup });
    const cache = new TtEvaluationCache();

    let activeRequests = 0;
    let maxConcurrent = 0;
    let callCount = 0;

    const mockRequest = vi.fn(async <T>(_path: string, opts?: { body?: unknown }): Promise<T> => {
      activeRequests += 1;
      maxConcurrent = Math.max(maxConcurrent, activeRequests);
      await new Promise((resolve) => setTimeout(resolve, 15));
      callCount += 1;
      activeRequests -= 1;

      const body = opts?.body as {
        categories?: Array<{
          category: string;
          candidate_indices: number[];
          baseline_indices?: number[];
        }>;
        team_matchups?: Array<{ category: string }>;
      };
      if (body.team_matchups?.length) {
        const res: TtEvaluateResponse = {
          schema_version: 1,
          engine_build: 'test-engine',
          simulations_per_candidate: 150,
          seed: 1,
          categories: [],
          team_matchup_results: body.team_matchups.map((m) => ({
            category: m.category as 'sprint',
            total_mean_score: 98000,
            team_win_rate: 0.62,
            per_runner_mean_scores: [34000, 32500, 31500]
          }))
        };
        return res as T;
      }

      const categories = (body.categories ?? []).map((cat) => ({
        category: cat.category as 'sprint',
        course_ids: [10101],
        metrics: [...cat.candidate_indices, ...(cat.baseline_indices ?? [])].map((idx) => ({
          candidate_index: idx,
          mean_score: 30000 + idx * 500,
          p25_score: 28000,
          p75_score: 32000,
          stdev_score: 1800,
          win_rate: 0.3,
          top3_rate: 0.7,
          full_spurt_rate: 0.92,
          stamina_collapse_rate: 0.01,
          expected_skill_procs: 4.2,
          score_breakdown: {
            placing: 12000,
            margin: 1500,
            white_skills: 5000,
            gold_skills: 4000,
            unique_skills: 3500,
            strong_start: 2000,
            bonuses: 2000
          }
        }))
      }));

      return {
        schema_version: 1,
        engine_build: 'test-engine',
        simulations_per_candidate: 150,
        seed: 1,
        categories
      } as T;
    });

    const requester: TtHttpRequester = (path, opts) => mockRequest(path, opts) as Promise<never>;
    const client = createTtOptimizerClient(requester);
    const settings = {
      simulationsPerCandidate: 150,
      supportCardBonus: 200,
      selfEvaluate: 15000,
      opponentEvaluate: 16000
    };

    const [stage1, stage2] = await Promise.all([
      client.evaluateCategories({ plan, settings, cache }),
      client.evaluateTeamMatchups({
        matchups: [{ category: 'sprint', currentTrios: [v1, v2, v3], optimalTrios: [v3, v2, v1] }],
        settings
      })
    ]);

    expect(maxConcurrent).toBe(1);
    expect(callCount).toBe(2);
    expect(stage1.metrics.sprint.get(v1.buildSignature)?.mean_score).toBe(30000);
    expect(stage2[0]?.current?.team_win_rate).toBe(0.62);

    const cacheKey = buildMetricsCacheKey({
      buildSignature: v1.buildSignature,
      category: 'sprint',
      supportCardBonus: 200,
      selfEvaluate: 15000,
      opponentEvaluate: 16000,
      simulationsPerCandidate: 150
    });
    expect(cache.get(cacheKey)?.mean_score).toBe(30000);

    const stage1Second = await client.evaluateCategories({ plan, settings, cache });
    expect(callCount).toBe(2);
    expect(stage1Second.simulatedPairs).toBe(0);
    expect(stage1Second.cacheHits).toBeGreaterThanOrEqual(3);
  });

  it('retries 429 run_in_progress using Retry-After and surfaces clear error when retries exhaust', async () => {
    const v1 = candidateFromRawRecord(
      {
        trained_chara_id: 1,
        card_id: 100101,
        speed: 1200,
        stamina: 850,
        power: 1050,
        guts: 650,
        wiz: 950,
        running_style: 1,
        proper_distance_short: 7,
        proper_ground_turf: 7
      },
      'companion'
    )!;
    const plan = prepareEvaluationPlan({ veterans: [v1], lineup: createEmptyLineup('empty') });
    const cache = new TtEvaluationCache();

    let attempts = 0;
    const client = createTtOptimizerClient(async () => {
      attempts += 1;
      throw new HttpError(
        429,
        'Too Many Requests',
        '/api/sim/tt-evaluate',
        { error: 'run_in_progress', retry_after: 0.01 },
        new Response(null, { status: 429, headers: { 'Retry-After': '1' } })
      );
    });

    await expect(
      client.evaluateCategories({
        plan,
        settings: {
          simulationsPerCandidate: 150,
          supportCardBonus: 0,
          selfEvaluate: 0,
          opponentEvaluate: 0
        },
        cache
      })
    ).rejects.toBeInstanceOf(TtOptimizerClientError);

    expect(attempts).toBe(3);
  });

  it('explains that evaluation is unavailable when the endpoint returns 404', async () => {
    const veteran = makeManyVeterans()[0]!;
    const plan = prepareEvaluationPlan({ veterans: [veteran], lineup: createEmptyLineup('empty') });
    const client = createTtOptimizerClient(async () => {
      throw new HttpError(
        404,
        'Not Found',
        '/api/sim/tt-evaluate',
        null,
        new Response(null, { status: 404 })
      );
    });

    const evaluation = client.evaluateCategories({
      plan,
      settings: {
        simulationsPerCandidate: 150,
        supportCardBonus: 0,
        selfEvaluate: 0,
        opponentEvaluate: 0
      },
      cache: new TtEvaluationCache()
    });

    await expect(evaluation).rejects.toMatchObject({
      message: 'Roster evaluation is not available yet.',
      status: 404
    });
  });

  it('restricts default eligibility to A/S aptitude and evaluates multi-category rosters in sequential batches', async () => {
    const sprintA = candidateFromRawRecord(
      {
        trained_chara_id: 11,
        card_id: 100101,
        speed: 1200,
        stamina: 850,
        power: 1050,
        guts: 650,
        wiz: 950,
        running_style: 1,
        proper_distance_short: 7,
        proper_distance_mile: 6,
        proper_distance_middle: 5,
        proper_distance_long: 4,
        proper_ground_turf: 7,
        proper_ground_dirt: 1
      },
      'companion'
    )!;
    const mileS = candidateFromRawRecord(
      {
        trained_chara_id: 12,
        card_id: 100201,
        speed: 1210,
        stamina: 860,
        power: 1060,
        guts: 660,
        wiz: 960,
        running_style: 2,
        proper_distance_short: 6,
        proper_distance_mile: 8,
        proper_distance_middle: 5,
        proper_distance_long: 4,
        proper_ground_turf: 8,
        proper_ground_dirt: 6
      },
      'companion'
    )!;
    const sprintS = candidateFromRawRecord(
      {
        trained_chara_id: 13,
        card_id: 100301,
        speed: 1220,
        stamina: 870,
        power: 1070,
        guts: 670,
        wiz: 970,
        running_style: 3,
        proper_distance_short: 8,
        proper_distance_mile: 4,
        proper_distance_middle: 4,
        proper_distance_long: 4,
        proper_ground_turf: 7,
        proper_ground_dirt: 1
      },
      'companion'
    )!;

    const plan = prepareEvaluationPlan({
      veterans: [sprintA, mileS, sprintS],
      lineup: createEmptyLineup('empty'),
      includeOffAptitude: false
    });

    expect(plan.eligibleByCategory.sprint.map((v) => v.trainedCharaId).sort()).toEqual([11, 13]);
    expect(plan.eligibleByCategory.mile.map((v) => v.trainedCharaId)).toEqual([12]);
    expect(plan.eligibleByCategory.dirt).toHaveLength(0);

    const cache = new TtEvaluationCache();
    let active = 0;
    let maxActive = 0;
    const batchPayloads: Array<{ category: string; count: number; seed?: number }> = [];
    const progressEvents: Array<{ done: number; total: number; category: string }> = [];

    const client = createTtOptimizerClient(async <T>(_path: string, opts?: { body?: unknown }) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      const body = opts?.body as {
        candidates: unknown[];
        categories: Array<{
          category: 'sprint' | 'mile';
          candidate_indices: number[];
          baseline_indices?: number[];
        }>;
        seed?: number;
      };
      const cat = body.categories[0]!;
      batchPayloads.push({
        category: cat.category,
        count: body.candidates.length,
        seed: body.seed
      });
      active -= 1;

      const indices = [...(cat.baseline_indices ?? []), ...cat.candidate_indices];
      return {
        schema_version: 1,
        engine_build: 'batch-engine',
        simulations_per_candidate: 150,
        seed: body.seed ?? 1,
        categories: [
          {
            category: cat.category,
            course_ids: [10101],
            metrics: indices.map((idx) => ({
              candidate_index: idx,
              mean_score: 28000 + idx * 100,
              p25_score: 27000,
              p75_score: 29000,
              stdev_score: 700,
              win_rate: 0.35,
              top3_rate: 0.72,
              full_spurt_rate: 0.9,
              stamina_collapse_rate: 0.02,
              expected_skill_procs: 6.5,
              score_breakdown: {
                placing: 11000,
                margin: 1200,
                white_skills: 4200,
                gold_skills: 4800,
                unique_skills: 3200,
                strong_start: 1600,
                bonuses: 2000
              }
            }))
          }
        ]
      } as T;
    });

    const result = await client.evaluateCategories({
      plan,
      batchSize: 1,
      settings: {
        simulationsPerCandidate: 150,
        supportCardBonus: 0,
        selfEvaluate: 0,
        opponentEvaluate: 0
      },
      cache,
      onBatchProgress: (progress) => {
        progressEvents.push({
          done: progress.completedBatches,
          total: progress.totalBatches,
          category: progress.category
        });
      }
    });

    expect(maxActive).toBe(1);
    expect(batchPayloads).toEqual([
      { category: 'sprint', count: 1, seed: 1 },
      { category: 'sprint', count: 1, seed: 1 },
      { category: 'mile', count: 1, seed: 1 }
    ]);
    expect(progressEvents).toEqual([
      { done: 1, total: 3, category: 'sprint' },
      { done: 2, total: 3, category: 'sprint' },
      { done: 3, total: 3, category: 'mile' }
    ]);
    expect(result.simulatedPairs).toBe(3);
    expect(result.metrics.sprint.size).toBe(2);
    expect(result.metrics.mile.size).toBe(1);
  });
});
