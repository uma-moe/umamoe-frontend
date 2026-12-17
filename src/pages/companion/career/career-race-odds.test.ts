import { describe, expect, it, vi } from 'vitest';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type {
  CareerPreRaceApiResult,
  CareerPreRaceComboOutcomeResult,
  CareerPreRaceOddsSummaryResult,
  CareerPreRaceSkillOutcomeResult,
  CareerPreRaceStyleOutcomeResult,
  MonteCarloResult,
  RunningStyleSimName,
  SimulatorRunRequest
} from '@/pages/simulator/simulator-repository';
import {
  buildBuyablePreRaceCandidates,
  buildCareerRaceMonteCarloBody,
  buildRacePreviewSimulatorHandoff,
  buildSampleCareerRacePreview,
  buildSamplePreRaceAnalysis,
  careerGoalRerollSeedCandidates,
  careerRacePreviewFingerprint,
  deriveCareerGoalRerollSeed,
  deterministicCareerRaceSeed,
  normalizeRunnerSkillsForSim,
  ownUniqueSkillIdForCard,
  parseGoalRankTarget,
  runPreRaceAnalysis,
  safeThresholdForTarget,
  summarizeCareerRaceOdds,
  type PreRaceSimulatorClient
} from './career-race-odds';

function makeMonteCarloResult(
  runs: number,
  runnerCount: number,
  playerIndex: number,
  playerPlaces: number[],
  fullSpurtFlags?: boolean[],
  finalHpValues?: number[]
): MonteCarloResult {
  const finish_order: number[][] = [];
  const finish_times: number[][] = [];
  const last_spurt_decisions: number[][] = [];
  const final_hp: number[][] = [];
  const hp_deficit: number[][] = [];
  const seeds = Array.from({ length: runs }, (_, i) => 1000 + i);

  for (let r = 0; r < runs; r += 1) {
    const targetPlace = Math.max(1, Math.min(runnerCount, playerPlaces[r] ?? 1));
    const others = Array.from({ length: runnerCount }, (_, i) => i).filter(
      (i) => i !== playerIndex
    );
    const order = [
      ...others.slice(0, targetPlace - 1),
      playerIndex,
      ...others.slice(targetPlace - 1)
    ];
    finish_order.push(order);
    finish_times.push(Array.from({ length: runnerCount }, (_, i) => 150 + i * 0.1));
    const spurtRow = new Array<number>(runnerCount).fill(1);
    spurtRow[playerIndex] = fullSpurtFlags?.[r] === false ? 2 : 1;
    last_spurt_decisions.push(spurtRow);
    const hpRow = new Array<number>(runnerCount).fill(120);
    hpRow[playerIndex] = finalHpValues?.[r] ?? 80;
    final_hp.push(hpRow);
    const defRow = new Array<number>(runnerCount).fill(0);
    defRow[playerIndex] = (finalHpValues?.[r] ?? 80) <= 0 ? 55 : 0;
    hp_deficit.push(defRow);
  }

  return {
    schema_version: 5,
    engine_build: 'test',
    runs,
    seeds,
    finish_order,
    finish_times,
    last_spurt_decisions,
    final_hp,
    hp_deficit
  };
}

function serverSummaryFrom(
  summary: ReturnType<typeof summarizeCareerRaceOdds>
): CareerPreRaceOddsSummaryResult {
  return {
    runs: summary.runs,
    target_rank: summary.targetRank,
    goal_protection_rank: summary.goalProtectionRank,
    win_count: summary.winCount,
    win_pct: summary.winPct,
    target_pass_count: summary.targetPassCount,
    target_pass_pct: summary.targetPassPct,
    fail_count: summary.failCount,
    fail_pct: summary.failPct,
    raw_target_pass_pct: summary.rawTargetPassPct,
    raw_fail_pct: summary.rawFailPct,
    reroll_count: summary.rerollCount,
    reroll_pct: summary.rerollPct,
    top3_pct: summary.top3Pct,
    top5_pct: summary.top5Pct,
    avg_place: summary.avgPlace,
    best_place: summary.bestPlace,
    worst_place: summary.worstPlace,
    finish_histogram: summary.finishHistogram,
    full_spurt_pct: summary.fullSpurtPct ?? 0,
    survived_pct: summary.survivedPct ?? 0,
    avg_hp_deficit: summary.avgHpDeficit ?? 0,
    hp_shortage: summary.hpShortage,
    top_threats: summary.topThreats.map((threat) => ({
      source_input_index: threat.index,
      win_pct: threat.winPct,
      avg_place: threat.avgPlace
    }))
  };
}

function serverSummaryForMc(
  preview: ReturnType<typeof buildSampleCareerRacePreview>,
  mc: MonteCarloResult,
  options: { targetRank?: number; goalProtectionRank?: number | null } = {}
): CareerPreRaceOddsSummaryResult {
  return serverSummaryFrom(
    summarizeCareerRaceOdds(preview, mc, {
      targetRank: options.targetRank,
      goalProtectionRank: options.goalProtectionRank
    })
  );
}

function makeCareerPreRaceResult(params: {
  preview: ReturnType<typeof buildSampleCareerRacePreview>;
  baselineMc: MonteCarloResult;
  targetRank?: number;
  goalProtectionRank?: number | null;
  styles?: CareerPreRaceStyleOutcomeResult[];
  skills?: CareerPreRaceSkillOutcomeResult[];
  combos?: CareerPreRaceComboOutcomeResult[];
  shortCircuit?: CareerPreRaceApiResult['short_circuit'];
  checkedSkillCount?: number;
  checkedComboCount?: number;
  includeBaselineResult?: boolean;
}): CareerPreRaceApiResult {
  const targetRank = params.targetRank ?? 1;
  const goalProtectionRank = params.goalProtectionRank ?? null;
  const baseline = serverSummaryForMc(params.preview, params.baselineMc, {
    targetRank,
    goalProtectionRank
  });
  return {
    schema_version: 1,
    engine_build: 'test',
    source_input_index: params.preview.player_index,
    runs: baseline.runs,
    seeds: params.baselineMc.seeds,
    target_rank: targetRank,
    goal_protection_rank: goalProtectionRank,
    safe_target_pct: safeThresholdForTarget(targetRank),
    baseline,
    ...(params.includeBaselineResult === false ? {} : { baseline_result: params.baselineMc }),
    styles: params.styles ?? [],
    skills: params.skills ?? [],
    combos: params.combos ?? [],
    short_circuit: params.shortCircuit ?? 'none',
    checked_skill_count: params.checkedSkillCount ?? params.skills?.length ?? 0,
    checked_combo_count: params.checkedComboCount ?? params.combos?.length ?? 0
  };
}

function makeStyleOutcome(params: {
  preview: ReturnType<typeof buildSampleCareerRacePreview>;
  baselineMc: MonteCarloResult;
  style: RunningStyleSimName;
  mc: MonteCarloResult;
  targetRank?: number;
  goalProtectionRank?: number | null;
}): CareerPreRaceStyleOutcomeResult {
  const targetRank = params.targetRank ?? 1;
  const goalProtectionRank = params.goalProtectionRank ?? null;
  const baseline = serverSummaryForMc(params.preview, params.baselineMc, {
    targetRank,
    goalProtectionRank
  });
  const summary = serverSummaryForMc(params.preview, params.mc, { targetRank, goalProtectionRank });
  return {
    running_style: params.style,
    summary,
    target_gain_pct: Math.round((summary.target_pass_pct - baseline.target_pass_pct) * 10) / 10,
    win_gain_pct: Math.round((summary.win_pct - baseline.win_pct) * 10) / 10,
    meets_safe_target: summary.target_pass_pct >= safeThresholdForTarget(targetRank)
  };
}

function makeSkillOutcome(params: {
  id: string;
  skillIds: number[];
  spCost: number;
  preview: ReturnType<typeof buildSampleCareerRacePreview>;
  baselineMc: MonteCarloResult;
  mc: MonteCarloResult;
  targetRank?: number;
  goalProtectionRank?: number | null;
}): CareerPreRaceSkillOutcomeResult {
  const targetRank = params.targetRank ?? 1;
  const goalProtectionRank = params.goalProtectionRank ?? null;
  const baseline = serverSummaryForMc(params.preview, params.baselineMc, {
    targetRank,
    goalProtectionRank
  });
  const summary = serverSummaryForMc(params.preview, params.mc, { targetRank, goalProtectionRank });
  const targetGainPct = Math.round((summary.target_pass_pct - baseline.target_pass_pct) * 10) / 10;
  const winGainPct = Math.round((summary.win_pct - baseline.win_pct) * 10) / 10;
  return {
    id: params.id,
    skill_ids: params.skillIds,
    sp_cost: params.spCost,
    summary,
    target_gain_pct: targetGainPct,
    win_gain_pct: winGainPct,
    fail_drop_pct: Math.round((baseline.fail_pct - summary.fail_pct) * 10) / 10,
    gain_per_100_sp:
      params.spCost > 0 ? Math.round((targetGainPct / params.spCost) * 100 * 10) / 10 : 0,
    meets_safe_target: summary.target_pass_pct >= safeThresholdForTarget(targetRank)
  };
}

describe('career-race-odds', () => {
  it('parses goal requirement ranks cleanly', () => {
    expect(parseGoalRankTarget('1st')).toBe(1);
    expect(parseGoalRankTarget('Top 3')).toBe(3);
    expect(parseGoalRankTarget('Top 5')).toBe(5);
    expect(parseGoalRankTarget('Run')).toBeNull();
    expect(parseGoalRankTarget('5,000 fans')).toBeNull();
    expect(parseGoalRankTarget(null)).toBeNull();
  });

  it('shifts inherited unique skills for player runners without touching own unique or NPC skills', () => {
    expect(ownUniqueSkillIdForCard(100601)).toBe(100061);
    const preview = buildSampleCareerRacePreview();
    const player = preview.runners[preview.player_index]!;
    const skills = normalizeRunnerSkillsForSim({
      runner: {
        ...player,
        skills: [
          { skill_id: 100061, level: 4 },
          { skill_id: 100451, level: 1 },
          { skill_id: 200332, level: 1 }
        ]
      },
      livePlayerSkills: [{ skill_id: 200132, level: 1 }]
    });

    expect(skills).toEqual([
      { skill_id: 100061, level: 4 },
      { skill_id: 900451, level: 1 },
      { skill_id: 200332, level: 1 },
      { skill_id: 200132, level: 1 }
    ]);

    const npc = preview.runners[0]!;
    expect(normalizeRunnerSkillsForSim({ runner: npc })).toEqual([
      { skill_id: 100451, level: 3 },
      { skill_id: 200351, level: 1 }
    ]);
  });

  it('builds a career single-race 100-run Monte Carlo request with isCareer and race_type 6', () => {
    const preview = buildSampleCareerRacePreview();
    const body = buildCareerRaceMonteCarloBody(preview, { seed: 424242 });

    expect(body.runs).toBe(100);
    expect(body.isCareer).toBe(true);
    expect(body.input.isCareer).toBe(true);
    expect(body.output_mode).toBe('results');
    expect(body.output_format).toBe('json');
    expect(body.input.course_id).toBe(10506);
    expect(body.input.seed).toBe(424242);
    expect(body.input.setup.race_type).toBe(6);
    expect(body.input.setup.race_instance_id).toBe(102301);
    expect(body.input.runners).toHaveLength(9);
    expect(body.input.runners[preview.player_index]?.has_viewer_id).toBe(true);
    expect(body.input.runners[preview.player_index]?.stats.speed).toBe(980);
    expect(body.input.runners[preview.player_index]?.stats.stamina).toBe(590);
    expect(body.input.runners[0]?.has_viewer_id).toBe(false);
  });

  it('derives deterministic IEEE CRC-32 career goal-protection reroll seeds matching the server', () => {
    expect(careerGoalRerollSeedCandidates(134_524_885, 1)).toContain(1_506_962_463);
    expect(careerGoalRerollSeedCandidates(1_928_230_733, 1)).toContain(654_531_270);
    expect(careerGoalRerollSeedCandidates(984_675_628, 2)).toContain(236_711_182);
    expect(deriveCareerGoalRerollSeed(134_524_885, 1)).toBe(
      careerGoalRerollSeedCandidates(134_524_885, 1)[0]
    );
  });

  it('uses one career pre-race call with analytical goal protection and saves SP when protected', async () => {
    const preview = buildSampleCareerRacePreview();
    const attempt0Places = [...new Array<number>(75).fill(1), ...new Array<number>(25).fill(5)];
    const baselineMc = makeMonteCarloResult(
      100,
      preview.runners.length,
      preview.player_index,
      attempt0Places
    );
    const careerPreRace = vi.fn(async (_run: SimulatorRunRequest) => ({
      result: makeCareerPreRaceResult({
        preview,
        baselineMc,
        targetRank: 3,
        goalProtectionRank: 3
      }),
      raw: ''
    }));

    const analysis = await runPreRaceAnalysis({
      preview,
      simulator: { careerPreRace },
      targetRank: 3,
      goalRankTarget: 3,
      spBudget: 540,
      hasFastLearner: true,
      learnedSkills: [],
      skillHints: [],
      seed: 1000
    });

    expect(careerPreRace).toHaveBeenCalledTimes(1);
    expect(analysis.baseline.goalProtectionRank).toBe(3);
    expect(analysis.baseline.rawTargetPassPct).toBe(75);
    expect(analysis.baseline.rerollCount).toBe(25);
    expect(analysis.baseline.targetPassPct).toBe(98.4);
    expect(analysis.baseline.failPct).toBe(1.6);
    expect(analysis.recommendation.kind).toBe('save_already_safe');
  });

  it('only applies goal protection to goal failures even when evaluating Win 1st on a Top 3 goal', async () => {
    const preview = buildSampleCareerRacePreview();
    const attempt0Places = [
      ...new Array<number>(40).fill(1),
      ...new Array<number>(50).fill(2),
      ...new Array<number>(10).fill(6)
    ];

    const baselineMc = makeMonteCarloResult(
      100,
      preview.runners.length,
      preview.player_index,
      attempt0Places
    );
    const careerPreRace = vi.fn(async (_run: SimulatorRunRequest) => ({
      result: makeCareerPreRaceResult({
        preview,
        baselineMc,
        targetRank: 1,
        goalProtectionRank: 3
      }),
      raw: ''
    }));

    const analysis = await runPreRaceAnalysis({
      preview,
      simulator: { careerPreRace },
      targetRank: 1,
      goalRankTarget: 3,
      spBudget: 540,
      hasFastLearner: false,
      learnedSkills: [],
      skillHints: [],
      seed: 1000
    });

    expect(careerPreRace).toHaveBeenCalledTimes(1);
    expect(analysis.baseline.goalProtectionRank).toBe(3);
    expect(analysis.baseline.rawTargetPassPct).toBe(40);
    expect(analysis.baseline.winPct).toBe(44.4);
    expect(analysis.baseline.top3Pct).toBe(99.9);
  });

  it('summarizes win/fail odds, goal clear rate, HP shortage, and top threats', () => {
    const preview = buildSampleCareerRacePreview();
    const places = [
      ...new Array<number>(55).fill(1),
      ...new Array<number>(25).fill(2),
      ...new Array<number>(10).fill(3),
      ...new Array<number>(10).fill(6)
    ];
    const spurt = Array.from({ length: 100 }, (_, i) => i < 70);
    const mc = makeMonteCarloResult(
      100,
      preview.runners.length,
      preview.player_index,
      places,
      spurt
    );

    const winGoal = summarizeCareerRaceOdds(preview, mc, { targetRank: 1 });
    expect(winGoal.winPct).toBe(55);
    expect(winGoal.failPct).toBe(45);
    expect(winGoal.top3Pct).toBe(90);
    expect(winGoal.fullSpurtPct).toBe(70);
    expect(winGoal.hpShortage).toBe(true);
    expect(winGoal.topThreats).toHaveLength(3);

    const top3Goal = summarizeCareerRaceOdds(preview, mc, { targetRank: 3 });
    expect(top3Goal.targetPassPct).toBe(90);
    expect(top3Goal.failPct).toBe(10);
  });

  it('filters incompatible hints and recommends the cheapest skill that crosses the safe win threshold', async () => {
    const preview = buildSampleCareerRacePreview();
    const skillsCatalog = new Map<number, SkillData>([
      [
        200132,
        {
          skill_id: 200132,
          name: 'Corner Recovery ○',
          rarity: 1,
          icon: 'utx_ico_skill_20021',
          baseCost: 170,
          description: 'Moderately recovers endurance on a corner.'
        }
      ],
      [
        200131,
        {
          skill_id: 200131,
          name: 'Swinging Maestro',
          rarity: 2,
          icon: 'utx_ico_skill_20022',
          baseCost: 170,
          description: 'Recovers endurance on a corner.'
        }
      ],
      [
        200372,
        {
          skill_id: 200372,
          name: 'Pace Chaser Corners ○',
          rarity: 1,
          icon: 'utx_ico_skill_20011',
          baseCost: 130,
          conditions: 'pace',
          description: 'Increases speed on corners for Pace Chasers.'
        }
      ],
      [
        200999,
        {
          skill_id: 200999,
          name: 'Sprint Straightaways ○',
          rarity: 1,
          icon: 'utx_ico_skill_20011',
          baseCost: 100,
          conditions: 'sprint',
          description: 'Increases speed on straightaways in Sprint races.'
        }
      ]
    ]);

    const hints = [
      {
        skillId: 200132,
        name: 'Corner Recovery ○',
        hintLevel: 3,
        rarity: 'normal' as const,
        skillData: skillsCatalog.get(200132)
      },
      {
        skillId: 200131,
        name: 'Swinging Maestro',
        hintLevel: 2,
        rarity: 'gold' as const,
        skillData: skillsCatalog.get(200131)
      },
      {
        skillId: 200372,
        name: 'Pace Chaser Corners ○',
        hintLevel: 4,
        rarity: 'normal' as const,
        skillData: skillsCatalog.get(200372)
      },
      {
        skillId: 200999,
        name: 'Sprint Straightaways ○',
        hintLevel: 5,
        rarity: 'normal' as const,
        skillData: skillsCatalog.get(200999)
      }
    ];

    const candidates = buildBuyablePreRaceCandidates({
      preview,
      runningStyle: 2,
      spBudget: 400,
      hasFastLearner: false,
      learnedSkills: [],
      skillHints: hints,
      skillsCatalog,
      hpShortage: true
    });
    expect(candidates.map((c) => c.skillId)).not.toContain(200999);
    expect(candidates.find((c) => c.skillId === 200131)?.spCost).toBeGreaterThan(
      candidates.find((c) => c.skillId === 200132)!.spCost
    );

    const baselineMc = makeMonteCarloResult(
      100,
      preview.runners.length,
      preview.player_index,
      [...new Array<number>(55).fill(1), ...new Array<number>(45).fill(2)],
      Array.from({ length: 100 }, (_, i) => i < 65)
    );
    const cheapSafeMc = makeMonteCarloResult(100, preview.runners.length, preview.player_index, [
      ...new Array<number>(88).fill(1),
      ...new Array<number>(12).fill(2)
    ]);
    const expensiveSafeMc = makeMonteCarloResult(
      100,
      preview.runners.length,
      preview.player_index,
      [...new Array<number>(94).fill(1), ...new Array<number>(6).fill(2)]
    );
    const weakMc = makeMonteCarloResult(100, preview.runners.length, preview.player_index, [
      ...new Array<number>(64).fill(1),
      ...new Array<number>(36).fill(2)
    ]);

    const outcomeMcById = new Map<string, MonteCarloResult>([
      ['skill:200132', cheapSafeMc],
      ['skill:200131', expensiveSafeMc],
      ['skill:200372', weakMc]
    ]);
    const skillOutcomes = candidates.map((cand) =>
      makeSkillOutcome({
        id: cand.id,
        skillIds: cand.skillIdsToAdd,
        spCost: cand.spCost,
        preview,
        baselineMc,
        mc: outcomeMcById.get(cand.id) ?? weakMc
      })
    );
    const careerPreRace = vi.fn(async (_run: SimulatorRunRequest) => ({
      result: makeCareerPreRaceResult({
        preview,
        baselineMc,
        skills: skillOutcomes,
        checkedSkillCount: skillOutcomes.length
      }),
      raw: ''
    }));
    const simulator: PreRaceSimulatorClient = { careerPreRace };

    const analysis = await runPreRaceAnalysis({
      preview,
      simulator,
      spBudget: 400,
      hasFastLearner: false,
      learnedSkills: [],
      skillHints: hints,
      skillsCatalog,
      seed: 12345
    });

    expect(careerPreRace).toHaveBeenCalledTimes(1);
    const requestBody = careerPreRace.mock.calls[0]![0]!.body;
    expect(requestBody.isCareer).toBe(true);
    expect(requestBody.source_input_index).toBe(preview.player_index);
    expect(requestBody.output_format).toBe('msgpack');
    expect(requestBody.scan_upgrades).toBe(true);
    expect(requestBody.allow_combos).toBe(true);
    expect(requestBody.styles).toBeNull();
    const payloadCandidates = requestBody.skill_candidates as Array<Record<string, unknown>>;
    expect(payloadCandidates).toHaveLength(3);
    expect(payloadCandidates.map((c) => c.id).sort()).toEqual([
      'skill:200131',
      'skill:200132',
      'skill:200372'
    ]);
    expect(payloadCandidates.find((c) => c.id === 'skill:200131')).toMatchObject({
      sp_cost: candidates.find((c) => c.skillId === 200131)!.spCost,
      is_gold: true,
      is_recovery: true,
      is_speed_or_accel: false
    });

    expect(analysis.baseline.winPct).toBe(55);
    expect(analysis.baseline.failPct).toBe(45);
    expect(analysis.recommendation.kind).toBe('buy_min_sp_safe');
    expect(analysis.recommendation.recommendedBuy?.skills[0]?.skillId).toBe(200132);
    expect(analysis.recommendation.spToSpend).toBe(119);
    expect(analysis.recommendation.spSaved).toBe(281);
  });

  it('skips spending SP when baseline is already safe', async () => {
    const preview = buildSampleCareerRacePreview();
    const safeMc = makeMonteCarloResult(100, preview.runners.length, preview.player_index, [
      ...new Array<number>(91).fill(1),
      ...new Array<number>(9).fill(2)
    ]);
    const careerPreRace = vi.fn(async (_run: SimulatorRunRequest) => ({
      result: makeCareerPreRaceResult({ preview, baselineMc: safeMc }),
      raw: ''
    }));
    const analysis = await runPreRaceAnalysis({
      preview,
      simulator: { careerPreRace },
      spBudget: 400,
      hasFastLearner: false,
      learnedSkills: [],
      skillHints: [],
      seed: 111
    });

    expect(careerPreRace).toHaveBeenCalledTimes(1);
    expect(analysis.recommendation.kind).toBe('save_already_safe');
    expect(analysis.recommendation.spToSpend).toBe(0);
    expect(analysis.recommendation.spSaved).toBe(400);
  });

  it('prefers a free running style switch (0 SP) over buying skills', async () => {
    const preview = buildSampleCareerRacePreview();
    const baselineMc = makeMonteCarloResult(100, preview.runners.length, preview.player_index, [
      ...new Array<number>(60).fill(1),
      ...new Array<number>(40).fill(2)
    ]);
    const freeStyleSafeMc = makeMonteCarloResult(
      100,
      preview.runners.length,
      preview.player_index,
      [...new Array<number>(89).fill(1), ...new Array<number>(11).fill(2)]
    );

    const careerPreRace = vi.fn(async (_run: SimulatorRunRequest) => ({
      result: makeCareerPreRaceResult({
        preview,
        baselineMc,
        styles: [
          makeStyleOutcome({
            preview,
            baselineMc,
            style: 'Sashi',
            mc: freeStyleSafeMc
          })
        ]
      }),
      raw: ''
    }));
    const analysis = await runPreRaceAnalysis({
      preview,
      simulator: { careerPreRace },
      spBudget: 350,
      hasFastLearner: false,
      learnedSkills: [],
      skillHints: [],
      seed: 222
    });

    expect(careerPreRace).toHaveBeenCalledTimes(1);
    expect(analysis.recommendation.kind).toBe('switch_style_free');
    expect(analysis.recommendation.recommendedStyle?.label).toBe('Late');
    expect(analysis.recommendation.spToSpend).toBe(0);
    expect(analysis.recommendation.spSaved).toBe(350);
  });

  it('builds a Race Simulator handoff containing the full paddock field on the career sim path', () => {
    const preview = buildSampleCareerRacePreview();
    const handoff = buildRacePreviewSimulatorHandoff(preview, { seed: 777 });
    expect(handoff.courseId).toBe(10506);
    expect(handoff.raceType).toBe(6);
    expect(handoff.isCareer).toBe(true);
    expect(handoff.umas).toHaveLength(9);
    expect(handoff.gateOrder).toBe('sent');
    expect(handoff.conditions).toEqual({ ground: '1', weather: '1', season: '4' });
  });

  it('computes sample pre-race analysis dynamically with goal protection and real offered demo hints', () => {
    const preview = buildSampleCareerRacePreview();
    const top3Pace = buildSamplePreRaceAnalysis(preview, 540, {
      targetRank: 3,
      goalRankTarget: 3,
      runningStyle: 2
    });
    expect(top3Pace.baseline.goalProtectionRank).toBe(3);
    expect(top3Pace.baseline.rawTargetPassPct).toBe(52);
    expect(top3Pace.baseline.targetPassPct).toBeGreaterThan(85);
    expect(top3Pace.baseline.targetPassPct).toBeLessThan(92);
    expect(top3Pace.recommendation.kind).toBe('buy_min_sp_safe');
    expect(top3Pace.recommendation.recommendedBuy?.skills[0]?.skillId).toBe(200352);
    expect(top3Pace.recommendation.spToSpend).toBe(119);

    const winLate = buildSamplePreRaceAnalysis(preview, 540, {
      targetRank: 1,
      goalRankTarget: 3,
      runningStyle: 3
    });
    expect(winLate.baseline.goalProtectionRank).toBe(3);
    expect(winLate.baseline.rawTargetPassPct).toBe(30);
    expect(winLate.baseline.targetPassPct).toBeGreaterThan(30);
    expect(winLate.styleOptions.find((s) => s.runningStyle === 3)?.isCurrent).toBe(true);
  });

  it('sends every eligible skill candidate with normalized inherited uniques and server selection fields', async () => {
    const preview = buildSampleCareerRacePreview();
    const skillIds = [
      200132, 200332, 200352, 200372, 200512, 200522, 200602, 200612, 200622, 200632
    ];
    const skillsCatalog = new Map<number, SkillData>(
      skillIds.map((id, idx) => [
        id,
        {
          skill_id: id,
          name: `Test Skill ${idx + 1} ○`,
          rarity: 1,
          icon: 'utx_ico_skill_20011',
          baseCost: 110 + idx * 10,
          description: 'Slightly increases speed.'
        }
      ])
    );
    const skillHints = [
      ...skillIds.map((id, idx) => ({
        skillId: id,
        name: `Test Skill ${idx + 1} ○`,
        hintLevel: 3,
        rarity: 'normal' as const,
        skillData: skillsCatalog.get(id)
      })),
      {
        skillId: 100451,
        name: 'Inherited Unique',
        hintLevel: 5,
        rarity: 'normal' as const,
        skillData: undefined
      }
    ];
    const baselineMc = makeMonteCarloResult(100, preview.runners.length, preview.player_index, [
      ...new Array<number>(50).fill(1),
      ...new Array<number>(50).fill(4)
    ]);
    const careerPreRace = vi.fn(async (_run: SimulatorRunRequest) => ({
      result: makeCareerPreRaceResult({ preview, baselineMc }),
      raw: ''
    }));

    await runPreRaceAnalysis({
      preview,
      simulator: { careerPreRace },
      spBudget: 500,
      hasFastLearner: false,
      learnedSkills: [],
      skillHints,
      skillsCatalog,
      seed: 12345
    });

    expect(careerPreRace).toHaveBeenCalledTimes(1);
    const body = careerPreRace.mock.calls[0]![0]!.body;
    const payloadCandidates = body.skill_candidates as Array<Record<string, unknown>>;
    expect(payloadCandidates).toHaveLength(11);
    expect(payloadCandidates.find((cand) => cand.id === 'skill:100451')).toMatchObject({
      skill_ids: [900451]
    });
    expect(payloadCandidates.filter((cand) => cand.id !== 'skill:100451')).toHaveLength(10);
    expect(body).toMatchObject({
      isCareer: true,
      source_input_index: preview.player_index,
      runs: 100,
      output_format: 'msgpack',
      target_rank: 1,
      goal_protection_rank: null,
      safe_target_pct: 85,
      scan_upgrades: true,
      force_skill_scan: false,
      styles: null,
      sp_budget: 500,
      max_single_candidates: 8,
      allow_combos: true,
      max_combos: 4,
      include_baseline_result: true
    });
  });

  it('sends empty styles when the career race forces a running style', async () => {
    const preview = { ...buildSampleCareerRacePreview(), is_force_running_style: true };
    const baselineMc = makeMonteCarloResult(100, preview.runners.length, preview.player_index, [
      ...new Array<number>(50).fill(1),
      ...new Array<number>(50).fill(4)
    ]);
    const careerPreRace = vi.fn(async (_run: SimulatorRunRequest) => ({
      result: makeCareerPreRaceResult({ preview, baselineMc }),
      raw: ''
    }));

    await runPreRaceAnalysis({
      preview,
      simulator: { careerPreRace },
      spBudget: 400,
      hasFastLearner: false,
      learnedSkills: [],
      skillHints: []
    });

    const body = careerPreRace.mock.calls[0]![0]!.body;
    expect(body.styles).toEqual([]);
  });

  it('hydrates top threats, styles, single skills, combos, and the raw baseline result', async () => {
    const preview = buildSampleCareerRacePreview();
    const skillsCatalog = new Map<number, SkillData>([
      [
        200132,
        {
          skill_id: 200132,
          name: 'Corner Recovery ○',
          rarity: 1,
          icon: 'utx_ico_skill_20021',
          baseCost: 170,
          description: 'Moderately recovers endurance on a corner.'
        }
      ],
      [
        200131,
        {
          skill_id: 200131,
          name: 'Swinging Maestro',
          rarity: 2,
          icon: 'utx_ico_skill_20022',
          baseCost: 170,
          description: 'Recovers endurance on a corner.'
        }
      ]
    ]);
    const skillHints = [
      {
        skillId: 200132,
        name: 'Corner Recovery ○',
        hintLevel: 3,
        rarity: 'normal' as const,
        skillData: skillsCatalog.get(200132)
      },
      {
        skillId: 200131,
        name: 'Swinging Maestro',
        hintLevel: 2,
        rarity: 'gold' as const,
        skillData: skillsCatalog.get(200131)
      }
    ];
    const candidates = buildBuyablePreRaceCandidates({
      preview,
      runningStyle: 2,
      spBudget: 400,
      hasFastLearner: false,
      learnedSkills: [],
      skillHints,
      skillsCatalog
    });
    const candidateById = new Map(candidates.map((cand) => [cand.id, cand]));
    const baselineMc = makeMonteCarloResult(100, preview.runners.length, preview.player_index, [
      ...new Array<number>(55).fill(1),
      ...new Array<number>(25).fill(2),
      ...new Array<number>(20).fill(6)
    ]);
    const acrossStyleMc = makeMonteCarloResult(100, preview.runners.length, preview.player_index, [
      ...new Array<number>(90).fill(1),
      ...new Array<number>(10).fill(3)
    ]);
    const lateStyleMc = makeMonteCarloResult(100, preview.runners.length, preview.player_index, [
      ...new Array<number>(60).fill(1),
      ...new Array<number>(40).fill(2)
    ]);
    const comboMc = makeMonteCarloResult(100, preview.runners.length, preview.player_index, [
      ...new Array<number>(96).fill(1),
      ...new Array<number>(4).fill(2)
    ]);
    const singleOutcomes = candidates.map((cand) =>
      makeSkillOutcome({
        id: cand.id,
        skillIds: cand.skillIdsToAdd,
        spCost: cand.spCost,
        preview,
        baselineMc,
        mc: acrossStyleMc
      })
    );
    const comboId = 'combo:200132+200131';
    const comboOutcome = makeSkillOutcome({
      id: comboId,
      skillIds: [200132, 200131],
      spCost:
        (candidateById.get('skill:200132')?.spCost ?? 0) +
        (candidateById.get('skill:200131')?.spCost ?? 0),
      preview,
      baselineMc,
      mc: comboMc
    });
    const careerPreRace = vi.fn(async (_run: SimulatorRunRequest) => ({
      result: makeCareerPreRaceResult({
        preview,
        baselineMc,
        styles: [
          makeStyleOutcome({ preview, baselineMc, style: 'Sashi', mc: lateStyleMc }),
          makeStyleOutcome({ preview, baselineMc, style: 'Nige', mc: acrossStyleMc })
        ],
        skills: singleOutcomes,
        combos: [
          {
            id: comboId,
            candidate_ids: ['skill:200132', 'skill:200131'],
            skill_ids: comboOutcome.skill_ids,
            sp_cost: comboOutcome.sp_cost,
            summary: comboOutcome.summary,
            target_gain_pct: comboOutcome.target_gain_pct,
            win_gain_pct: comboOutcome.win_gain_pct,
            fail_drop_pct: comboOutcome.fail_drop_pct,
            gain_per_100_sp: comboOutcome.gain_per_100_sp,
            meets_safe_target: comboOutcome.meets_safe_target
          }
        ],
        checkedSkillCount: 2,
        checkedComboCount: 1
      }),
      raw: ''
    }));

    const analysis = await runPreRaceAnalysis({
      preview,
      simulator: { careerPreRace },
      spBudget: 400,
      hasFastLearner: false,
      learnedSkills: [],
      skillHints,
      skillsCatalog,
      seed: 777
    });

    expect(analysis.rawBaselineResult).toBe(baselineMc);
    expect(analysis.seeds).toEqual(baselineMc.seeds);
    expect(analysis.checkedSkillCount).toBe(2);
    expect(analysis.checkedComboCount).toBe(1);
    expect(analysis.baseline.topThreats.length).toBeGreaterThan(0);
    const firstThreat = analysis.baseline.topThreats[0]!;
    const firstThreatRunner = preview.runners[firstThreat.index]!;
    expect(firstThreat).toMatchObject({
      name: firstThreatRunner.name,
      frameOrder: firstThreatRunner.frame_order,
      popularity: firstThreatRunner.popularity,
      runningStyle: firstThreatRunner.running_style,
      cardId: firstThreatRunner.card_id,
      stats: firstThreatRunner.stats
    });
    expect(analysis.styleOptions.map((style) => style.runningStyle)).toEqual([1, 2, 3]);
    expect(analysis.styleOptions.find((style) => style.runningStyle === 3)).toMatchObject({
      label: 'Late',
      isCurrent: false
    });
    expect(analysis.styleOptions.find((style) => style.runningStyle === 2)?.isCurrent).toBe(true);
    expect(analysis.skillOptions.find((option) => option.id === 'skill:200132')).toMatchObject({
      label: 'Corner Recovery ○',
      totalSpCost: candidateById.get('skill:200132')?.spCost
    });
    expect(analysis.skillOptions.find((option) => option.id === comboId)).toMatchObject({
      label: 'Corner Recovery ○ + Swinging Maestro',
      skills: [candidateById.get('skill:200132'), candidateById.get('skill:200131')]
    });
  });
  it('keeps fingerprints and seeds stable across entry/analyze/started stages and skips upgrades once started', async () => {
    const entry = buildSampleCareerRacePreview();
    const analyze = { ...entry, capture_id: 'different-capture', stage: 'analyze' as const };
    const started = {
      ...entry,
      capture_id: 'started-capture',
      stage: 'started' as const,
      continue_num: 1,
      runners: entry.runners.map((r, idx) =>
        idx === entry.player_index ? { ...r, running_style: 3 } : r
      )
    };

    expect(careerRacePreviewFingerprint(analyze)).toBe(careerRacePreviewFingerprint(entry));
    expect(careerRacePreviewFingerprint(started)).toBe(careerRacePreviewFingerprint(entry));

    const seedA = deterministicCareerRaceSeed(entry, entry.course_id, 2, [
      { skill_id: 200332, level: 1 },
      { skill_id: 200132, level: 1 }
    ]);
    const seedB = deterministicCareerRaceSeed(analyze, entry.course_id, 2, [
      { skill_id: 200132, level: 1 },
      { skill_id: 200332, level: 1 }
    ]);
    expect(seedA).toBe(seedB);

    const unsafeMc = makeMonteCarloResult(100, entry.runners.length, entry.player_index, [
      ...new Array<number>(45).fill(1),
      ...new Array<number>(55).fill(4)
    ]);
    const careerPreRace = vi.fn(async (_run: SimulatorRunRequest) => ({
      result: makeCareerPreRaceResult({ preview: started, baselineMc: unsafeMc }),
      raw: ''
    }));
    const startedAnalysis = await runPreRaceAnalysis({
      preview: started,
      simulator: { careerPreRace },
      spBudget: 400,
      hasFastLearner: false,
      learnedSkills: [],
      skillHints: []
    });
    expect(careerPreRace).toHaveBeenCalledTimes(1);
    expect(careerPreRace.mock.calls[0]![0]!.body.scan_upgrades).toBe(false);
    expect(startedAnalysis.baseline.winPct).toBe(45);
  });
});
