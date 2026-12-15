import { describe, expect, it, vi } from 'vitest';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type { MonteCarloResult } from '@/pages/simulator/simulator-repository';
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

  it('applies career goal protection analytically in a single Monte Carlo call and saves SP when protected', async () => {
    const preview = buildSampleCareerRacePreview();
    const attempt0Places = [...new Array<number>(75).fill(1), ...new Array<number>(25).fill(5)];

    const mcSpy = vi.fn().mockResolvedValueOnce({
      result: makeMonteCarloResult(
        100,
        preview.runners.length,
        preview.player_index,
        attempt0Places
      ),
      raw: ''
    });
    const compareSpy = vi.fn();

    const analysis = await runPreRaceAnalysis({
      preview,
      simulator: {
        monteCarlo: mcSpy,
        comparison: compareSpy
      },
      targetRank: 3,
      goalRankTarget: 3,
      spBudget: 540,
      hasFastLearner: true,
      learnedSkills: [],
      skillHints: [],
      seed: 1000
    });

    expect(mcSpy).toHaveBeenCalledTimes(1);
    expect(analysis.baseline.goalProtectionRank).toBe(3);
    expect(analysis.baseline.rawTargetPassPct).toBe(75);
    expect(analysis.baseline.rerollCount).toBe(25);
    expect(analysis.baseline.targetPassPct).toBe(98.4);
    expect(analysis.baseline.failPct).toBe(1.6);
    expect(analysis.recommendation.kind).toBe('save_already_safe');
    expect(compareSpy).not.toHaveBeenCalled();
  });

  it('only applies goal protection to goal failures even when evaluating Win 1st on a Top 3 goal', async () => {
    const preview = buildSampleCareerRacePreview();
    const attempt0Places = [
      ...new Array<number>(40).fill(1),
      ...new Array<number>(50).fill(2),
      ...new Array<number>(10).fill(6)
    ];

    const mcSpy = vi.fn().mockResolvedValueOnce({
      result: makeMonteCarloResult(
        100,
        preview.runners.length,
        preview.player_index,
        attempt0Places
      ),
      raw: ''
    });

    const analysis = await runPreRaceAnalysis({
      preview,
      simulator: {
        monteCarlo: mcSpy,
        comparison: vi.fn(async () => ({
          result: {
            version: 1 as const,
            source_input_index: preview.player_index,
            alternatives: []
          },
          raw: ''
        }))
      },
      targetRank: 1,
      goalRankTarget: 3,
      spBudget: 540,
      hasFastLearner: false,
      learnedSkills: [],
      skillHints: [],
      seed: 1000
    });

    expect(mcSpy).toHaveBeenCalledTimes(1);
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

    const simulator: PreRaceSimulatorClient = {
      monteCarlo: vi.fn(async () => ({ result: baselineMc, raw: '' })),
      comparison: vi.fn(async ({ body }) => {
        const alts = (body.alternatives as Array<{ name: string }>).map((alt) => {
          if (alt.name === 'skill:200132')
            return [alt.name, cheapSafeMc] as [string, MonteCarloResult];
          if (alt.name === 'skill:200131')
            return [alt.name, expensiveSafeMc] as [string, MonteCarloResult];
          return [alt.name, weakMc] as [string, MonteCarloResult];
        });
        return {
          result: {
            version: 1 as const,
            source_input_index: preview.player_index,
            alternatives: alts
          },
          raw: ''
        };
      })
    };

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
    const compareSpy = vi.fn();
    const analysis = await runPreRaceAnalysis({
      preview,
      simulator: {
        monteCarlo: vi.fn(async () => ({ result: safeMc, raw: '' })),
        comparison: compareSpy
      },
      spBudget: 400,
      hasFastLearner: false,
      learnedSkills: [],
      skillHints: [],
      seed: 111
    });

    expect(compareSpy).not.toHaveBeenCalled();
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

    const analysis = await runPreRaceAnalysis({
      preview,
      simulator: {
        monteCarlo: vi.fn(async () => ({ result: baselineMc, raw: '' })),
        comparison: vi.fn(async ({ body }) => ({
          result: {
            version: 1 as const,
            source_input_index: preview.player_index,
            alternatives: (body.alternatives as Array<{ name: string }>).map(
              (alt): [string, MonteCarloResult] => [
                alt.name,
                alt.name === 'style:3' ? freeStyleSafeMc : baselineMc
              ]
            )
          },
          raw: ''
        }))
      },
      spBudget: 350,
      hasFastLearner: false,
      learnedSkills: [],
      skillHints: [],
      seed: 222
    });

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

  it('serializes all simulator calls to 1 in-flight request across multi-chunk comparisons and concurrent analyses', async () => {
    const preview = buildSampleCareerRacePreview();
    const skillIds = [200132, 200332, 200352, 200372, 200512, 200522];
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
    const skillHints = skillIds.map((id, idx) => ({
      skillId: id,
      name: `Test Skill ${idx + 1} ○`,
      hintLevel: 3,
      rarity: 'normal' as const,
      skillData: skillsCatalog.get(id)
    }));

    const baselineMc = makeMonteCarloResult(100, preview.runners.length, preview.player_index, [
      ...new Array<number>(50).fill(1),
      ...new Array<number>(50).fill(4)
    ]);
    const improvedMc = makeMonteCarloResult(100, preview.runners.length, preview.player_index, [
      ...new Array<number>(68).fill(1),
      ...new Array<number>(32).fill(4)
    ]);

    let inFlight = 0;
    let maxInFlight = 0;
    const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 10));

    const simulator: PreRaceSimulatorClient = {
      monteCarlo: vi.fn(async () => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        try {
          await tick();
          return { result: baselineMc, raw: '' };
        } finally {
          inFlight -= 1;
        }
      }),
      comparison: vi.fn(async ({ body }) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        try {
          await tick();
          const alts = (body.alternatives as Array<{ name: string }>).map(
            (alt): [string, MonteCarloResult] => [
              alt.name,
              alt.name.startsWith('style:') ? baselineMc : improvedMc
            ]
          );
          return {
            result: {
              version: 1 as const,
              source_input_index: preview.player_index,
              alternatives: alts
            },
            raw: ''
          };
        } finally {
          inFlight -= 1;
        }
      })
    };

    const [first, second] = await Promise.all([
      runPreRaceAnalysis({
        preview,
        simulator,
        spBudget: 500,
        hasFastLearner: false,
        learnedSkills: [],
        skillHints,
        skillsCatalog
      }),
      runPreRaceAnalysis({
        preview,
        simulator,
        spBudget: 500,
        hasFastLearner: false,
        learnedSkills: [],
        skillHints,
        skillsCatalog
      })
    ]);

    expect(maxInFlight).toBe(1);
    expect(first.checkedSkillCount).toBe(6);
    expect(first.checkedComboCount).toBeGreaterThan(0);
    expect(second.checkedSkillCount).toBe(6);
  });

  it('retries transient 429 run_in_progress errors and stops batches on hard 429 rate_limited', async () => {
    vi.useFakeTimers();
    try {
      const preview = buildSampleCareerRacePreview();
      const skillIds = [200132, 200332, 200352, 200372, 200512];
      const skillsCatalog = new Map<number, SkillData>(
        skillIds.map((id, idx) => [
          id,
          {
            skill_id: id,
            name: `Hint ${idx + 1} ○`,
            rarity: 1,
            icon: 'utx_ico_skill_20011',
            baseCost: 110,
            description: 'Slightly increases speed.'
          }
        ])
      );
      const skillHints = skillIds.map((id, idx) => ({
        skillId: id,
        name: `Hint ${idx + 1} ○`,
        hintLevel: 3,
        rarity: 'normal' as const,
        skillData: skillsCatalog.get(id)
      }));
      const baselineMc = makeMonteCarloResult(100, preview.runners.length, preview.player_index, [
        ...new Array<number>(50).fill(1),
        ...new Array<number>(50).fill(4)
      ]);

      const mcSpy = vi
        .fn()
        .mockRejectedValueOnce(
          Object.assign(new Error('429'), { status: 429, body: { error: 'run_in_progress' } })
        )
        .mockResolvedValueOnce({ result: baselineMc, raw: '' });

      const compareSpy = vi
        .fn()
        .mockResolvedValueOnce({
          result: {
            version: 1 as const,
            source_input_index: preview.player_index,
            alternatives: [
              ['style:1', baselineMc],
              ['style:3', baselineMc],
              ['style:4', baselineMc]
            ]
          },
          raw: ''
        })
        .mockRejectedValueOnce(
          Object.assign(new Error('429'), { status: 429, body: { error: 'rate_limited' } })
        );

      const pending = runPreRaceAnalysis({
        preview,
        simulator: { monteCarlo: mcSpy, comparison: compareSpy },
        spBudget: 500,
        hasFastLearner: false,
        learnedSkills: [],
        skillHints,
        skillsCatalog
      });

      await vi.advanceTimersByTimeAsync(1000);
      const analysis = await pending;

      expect(mcSpy).toHaveBeenCalledTimes(2);
      expect(compareSpy).toHaveBeenCalledTimes(2);
      expect(analysis.baseline.winPct).toBe(50);
    } finally {
      vi.useRealTimers();
    }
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
    const compareSpy = vi.fn();
    const startedAnalysis = await runPreRaceAnalysis({
      preview: started,
      simulator: {
        monteCarlo: vi.fn(async () => ({ result: unsafeMc, raw: '' })),
        comparison: compareSpy
      },
      spBudget: 400,
      hasFastLearner: false,
      learnedSkills: [],
      skillHints: []
    });
    expect(compareSpy).not.toHaveBeenCalled();
    expect(startedAnalysis.baseline.winPct).toBe(45);
  });
});
