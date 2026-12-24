// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { compile, preprocess } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';

import type { SkillData } from '@/lib/game-data/skills/skills';
import type { TrainingRunDetail, TrainingRunRow } from '@/pages/companion/companion-repository';
import {
  analyzeTrainingRun,
  canBuildDeck,
  compareCareerSchedules,
  defaultDeckAndRunFilters,
  filterDecks,
  filterSupportCards,
  formatCountdownHm,
  feedPlayerName,
  getParseTier,
  interpolatePercentile,
  matchesHintSkill,
  msUntilDailyReset,
  resolveHintSkill,
  shortDeckHash,
  supportCardTypeToIndex
} from './training-analysis';
import {
  buildPreviewTrainingDataset,
  buildPreviewTurnLog,
  DEFAULT_TRAINEE_GOAL_SCHEDULES,
  mergeUserRunsIntoDecks,
  mergeUserRunsIntoFeed
} from './training-repository';
import { buildTurnTrajectoryChart } from './training-charts';

const TRAINING_COMPONENTS = ['src/pages/training/RunAnalysisView.svelte'];

describe('Training analytics Svelte 5 components compile cleanly with zero warnings', () => {
  for (const relativePath of TRAINING_COMPONENTS) {
    it(`compiles ${relativePath} for browser DOM with zero warnings`, async () => {
      const filename = path.resolve(relativePath);
      const source = readFileSync(filename, 'utf8');
      const preprocessed = await preprocess(source, vitePreprocess(), { filename });
      const compiled = compile(preprocessed.code, { filename, generate: 'client' });
      expect(compiled.warnings).toEqual([]);
    });
  }
});

describe('run feed names', () => {
  it('distinguishes an owner from anonymous community records without displaying a legacy ID', () => {
    const run = { player_label: 'Trainer #4a91f2' };

    expect(feedPlayerName(run)).toBe('Anonymous');
    expect(feedPlayerName({ ...run, is_mine: true })).toBe('You');
    expect(feedPlayerName({ player_label: 'Sora' })).toBe('Sora');
  });
});

describe('parse tiering & percentile interpolation', () => {
  it('assigns color tiers cleanly at every boundary', () => {
    expect(getParseTier(100).tier).toBe('gold');
    expect(getParseTier(99).tier).toBe('pink');
    expect(getParseTier(95).tier).toBe('orange');
    expect(getParseTier(75).tier).toBe('purple');
    expect(getParseTier(50).tier).toBe('blue');
    expect(getParseTier(25).tier).toBe('green');
    expect(getParseTier(12).tier).toBe('gray');
  });

  it('interpolates run parse percentile monotonically across scenario benchmarks', () => {
    const band = {
      p10: 16000,
      p25: 18000,
      p50: 20000,
      p75: 22000,
      p90: 23500,
      p95: 24200,
      p99: 25000
    };
    expect(interpolatePercentile(20000, band)).toBe(50);
    expect(interpolatePercentile(23500, band)).toBe(90);
    expect(interpolatePercentile(25000, band)).toBe(99);
    expect(interpolatePercentile(10000, band)).toBe(1);
    expect(interpolatePercentile(28000, band)).toBe(100);
  });
});

describe('LB-aware Decks I can build & filter parity', () => {
  it('allows at most 1 missing or under-LB card (borrowed friend card)', () => {
    const deck = [
      { card_id: 30028, limit_break: 4 },
      { card_id: 30107, limit_break: 4 },
      { card_id: 30037, limit_break: 3 },
      { card_id: 30080, limit_break: 4 },
      { card_id: 30016, limit_break: 4 },
      { card_id: 30137, limit_break: 4 }
    ];

    // Own 5 at >= required LB, missing 30137 -> buildable via friend borrow!
    const rosterFiveOwned = new Map([
      [30028, 4],
      [30107, 4],
      [30037, 4],
      [30080, 4],
      [30016, 4]
    ]);
    expect(canBuildDeck(deck, rosterFiveOwned)).toBe(true);

    // Own 30028 only at 2LB (required 4LB) AND missing 30137 -> 2 gaps -> NOT buildable!
    const rosterUnderLb = new Map([
      [30028, 2],
      [30107, 4],
      [30037, 4],
      [30080, 4],
      [30016, 4]
    ]);
    expect(canBuildDeck(deck, rosterUnderLb)).toBe(false);
    expect(canBuildDeck(deck, new Map())).toBe(false);
  });

  it('filters decks by include/exclude cards, AND/OR logic, exact types, and skill hints', () => {
    const preview = buildPreviewTrainingDataset();
    const base = defaultDeckAndRunFilters();

    // Include 30028 AND exclude 30052
    const f1 = filterDecks(
      preview.decks.decks,
      { ...base, includeCards: [30028], excludeCards: [30052] },
      new Map()
    );
    expect(f1.map((d) => d.deck_hash)).toEqual(['gm811b42', 'gc294a10']);

    // Exact 3 Speed cards -> only gc294a10
    const f2 = filterDecks(preview.decks.decks, { ...base, exactTypes: { 0: 3 } }, new Map());
    expect(f2.map((d) => d.deck_hash)).toEqual(['gc294a10']);

    // Skill hint filter (matches both 6-digit skill_id and legacy 5-digit group_id)
    const f3 = filterDecks(preview.decks.decks, { ...base, skillId: 200612 }, new Map());
    expect(f3.map((d) => d.deck_hash)).toEqual(['gc294a10']);
    const f3Legacy = filterDecks(preview.decks.decks, { ...base, skillId: 20061 }, new Map());
    expect(f3Legacy.map((d) => d.deck_hash)).toEqual(['gc294a10']);

    // Search by card name and trainee name via nameLookup
    const f4 = filterDecks(preview.decks.decks, { ...base, search: 'kitasan' }, new Map(), {
      cardName: (id) => (id === 30028 ? 'Kitasan Black' : `Card ${id}`),
      traineeName: (id) => (id === 100601 ? 'Oguri Cap' : `Trainee ${id}`)
    });
    expect(f4.length).toBe(3);

    const f5 = filterDecks(preview.decks.decks, { ...base, includeTrainees: [102401] }, new Map());
    expect(f5.map((d) => d.deck_hash)).toEqual(['gc294a10']);
  });

  it('filters support cards by type, LB, skill hint, races, and owned roster', () => {
    const preview = buildPreviewTrainingDataset();
    const res = filterSupportCards(
      preview.cards.cards,
      {
        scenarioId: 5,
        cardType: 'speed',
        limitBreak: -1,
        skillId: null,
        racesMin: null,
        racesMax: null,
        onlyMine: true,
        search: ''
      },
      new Map([[30028, 4]])
    );
    expect(res.map((c) => c.support_card_id)).toEqual([30028]);

    // Per-LB slice filtering works cleanly in preview mode (MLB = 4)
    const mlbRes = filterSupportCards(
      preview.cards.cards,
      {
        scenarioId: 5,
        cardType: 'all',
        limitBreak: 4,
        skillId: 200331,
        racesMin: 10,
        racesMax: 20,
        onlyMine: false,
        search: ''
      },
      new Map()
    );
    expect(mlbRes.map((c) => c.support_card_id)).toEqual([30137]);
  });

  it('resolves both 6-digit skill_ids and 5-digit group_ids cleanly', () => {
    const mockSkills = new Map<number, SkillData>([
      [200132, { skill_id: 200132, name: 'Standard Distance ○' } as SkillData],
      [200331, { skill_id: 200331, name: 'Professor of Curvature' } as SkillData]
    ]);
    expect(resolveHintSkill(mockSkills, 200132)?.name).toBe('Standard Distance ○');
    expect(resolveHintSkill(mockSkills, 20013)?.name).toBe('Standard Distance ○');
    expect(resolveHintSkill(mockSkills, 20033)?.name).toBe('Professor of Curvature');
    expect(matchesHintSkill([200132], 20013)).toBe(true);
    expect(matchesHintSkill([20013], 200132)).toBe(true);
    expect(matchesHintSkill([200132], 200612)).toBe(false);
  });

  it('merges personal companion runs into feeds & decks with career_static LBs and non-colliding hashes', () => {
    const preview = buildPreviewTrainingDataset();
    const matchedOwnRun: TrainingRunRow = {
      run_id: 'own-run-matched',
      account_id: '777',
      trained_chara_id: 1,
      card_id: 100601,
      scenario_id: 5,
      region: 'global',
      run_mode: 'manual',
      status: 'completed',
      has_turn_log: true,
      turn_count: 72,
      last_turn: 72,
      r2_key: null,
      r2_prefix: null,
      r2_turns_prefix: null,
      r2_archived_key: null,
      r2_size_bytes: null,
      rank_score: 22000,
      luck_score: 70,
      final_stats: { speed: 1400, stamina: 750, power: 1050, guts: 550, wit: 950 },
      // Real companion uploader sends bare card IDs here and puts LBs in summary_metrics.career_static
      deck: [30028, 30107, 30037, 30080, 30016, 30137],
      parents: [],
      sparks: { total_3star_count: 2, white_count: 8 },
      summary_metrics: {
        races_run: 14,
        fans: 320000,
        unspent_sp: 2400,
        career_static: {
          chara_info: {
            support_card_array: [
              { position: 1, support_card_id: 30028, limit_break_count: 4 },
              { position: 2, support_card_id: 30107, limit_break_count: 4 },
              { position: 3, support_card_id: 30037, limit_break_count: 4 },
              { position: 4, support_card_id: 30080, limit_break_count: 4 },
              { position: 5, support_card_id: 30016, limit_break_count: 4 },
              { position: 6, support_card_id: 30137, limit_break_count: 4 }
            ]
          }
        }
      },
      share_id: null,
      visibility: 'private',
      share_scope: 'summary_only',
      redact_trainer: false,
      started_at: null,
      completed_at: '2026-12-05T10:00:00Z',
      created_at: '2026-12-05T10:00:00Z',
      updated_at: '2026-12-05T10:00:00Z'
    };

    const uniqueOwnRun: TrainingRunRow = {
      ...matchedOwnRun,
      run_id: 'own-run-custom-lb',
      deck: [30028, 30001, 30002, 30003, 30004, 30005],
      summary_metrics: {
        races_run: 12,
        fans: 210000,
        unspent_sp: 1900,
        career_static: {
          chara_info: {
            support_card_array: [
              { position: 1, support_card_id: 30028, limit_break_count: 1 },
              { position: 2, support_card_id: 30001, limit_break_count: 2 },
              { position: 3, support_card_id: 30002, limit_break_count: 0 },
              { position: 4, support_card_id: 30003, limit_break_count: 3 },
              { position: 5, support_card_id: 30004, limit_break_count: 4 },
              { position: 6, support_card_id: 30005, limit_break_count: 4 }
            ]
          }
        }
      }
    };

    const mergedRuns = mergeUserRunsIntoFeed(
      preview.runs.runs,
      [matchedOwnRun, uniqueOwnRun],
      preview.benchmarks,
      preview.decks.decks
    );
    const matchedRow = mergedRuns.find((r) => r.run_id === 'own-run-matched');
    const customRow = mergedRuns.find((r) => r.run_id === 'own-run-custom-lb');
    expect(matchedRow?.deck_hash).toBe('gm811b42');
    expect(customRow?.deck_cards[0]).toEqual({ card_id: 30028, limit_break: 1 });
    expect(customRow?.deck_cards[2]).toEqual({ card_id: 30002, limit_break: 0 });
    expect(customRow?.deck_hash).not.toBe(matchedRow?.deck_hash);

    // Distinct decks sharing first card 30028 never collide in shortDeckHash
    expect(
      shortDeckHash([
        { card_id: 30028, limit_break: 4 },
        { card_id: 30001, limit_break: 4 }
      ])
    ).not.toBe(
      shortDeckHash([
        { card_id: 30028, limit_break: 4 },
        { card_id: 30099, limit_break: 4 }
      ])
    );

    const mergedDecks = mergeUserRunsIntoDecks(preview.decks.decks, mergedRuns, new Map());
    const mineOnly = filterDecks(
      mergedDecks,
      { ...defaultDeckAndRunFilters(), onlyMine: true },
      new Map()
    );
    expect(mineOnly.map((d) => d.deck_hash)).toContain('gm811b42');
    expect(mineOnly.length).toBe(2);
  });
});

describe('Recorded run analysis', () => {
  it('analyzes lossless turn logs, detects rainbows, failures, wasted energy, and bond tempo', () => {
    const preview = buildPreviewTrainingDataset();
    const benchmark = preview.benchmarks.scenarios.find((s) => s.scenario_id === 5) ?? null;

    const run: TrainingRunDetail = {
      run_id: 'run-test-1',
      account_id: '123456789',
      trained_chara_id: 99,
      card_id: 100601,
      scenario_id: 5,
      region: 'global',
      run_mode: 'manual',
      status: 'completed',
      has_turn_log: true,
      turn_count: 3,
      last_turn: 22,
      r2_key: null,
      r2_prefix: null,
      r2_turns_prefix: null,
      r2_archived_key: null,
      r2_size_bytes: null,
      rank_score: 23800,
      luck_score: 75,
      final_stats: { speed: 1450, stamina: 780, power: 1100, guts: 600, wit: 1050 },
      deck: [
        { support_card_id: 30028, limit_break: 4 },
        { support_card_id: 30037, limit_break: 4 }
      ],
      parents: [],
      sparks: { total_3star_count: 3 },
      summary_metrics: { races_run: 14, fans: 310000, unspent_sp: 2200 },
      share_id: null,
      visibility: 'private',
      share_scope: 'full_replay',
      redact_trainer: false,
      started_at: null,
      completed_at: '2026-12-05T00:00:00Z',
      created_at: '2026-12-05T00:00:00Z',
      updated_at: '2026-12-05T00:00:00Z',
      turn_log: {
        turns: [
          {
            turn: 20,
            payload: {
              home: {
                single_mode_load_common: {
                  chara_info: {
                    turn: 20,
                    speed: 500,
                    stamina: 300,
                    power: 350,
                    guts: 200,
                    wiz: 300,
                    skill_point: 300,
                    vital: 80,
                    max_vital: 100,
                    motivation: 5,
                    fans: 12000,
                    evaluation_info_array: [{ target_id: 1, evaluation: 85 }]
                  },
                  home_info: {
                    command_info_array: [
                      {
                        command_id: 101,
                        failure_rate: 0,
                        training_partner_array: [1],
                        params_inc_dec_info_array: [{ target_type: 1, value: 38 }]
                      }
                    ]
                  }
                }
              }
            }
          },
          {
            turn: 21,
            payload: {
              home: {
                single_mode_load_common: {
                  chara_info: {
                    turn: 21,
                    speed: 538,
                    stamina: 300,
                    power: 350,
                    guts: 200,
                    wiz: 300,
                    skill_point: 310,
                    vital: 92,
                    max_vital: 100,
                    motivation: 5,
                    fans: 12000,
                    evaluation_info_array: [{ target_id: 1, evaluation: 90 }]
                  },
                  home_info: {
                    command_info_array: [
                      {
                        command_id: 101,
                        failure_rate: 30,
                        training_partner_array: [1],
                        params_inc_dec_info_array: [{ target_type: 1, value: 30 }]
                      }
                    ]
                  }
                }
              }
            }
          },
          {
            turn: 22,
            payload: {
              home: {
                single_mode_load_common: {
                  chara_info: {
                    turn: 22,
                    speed: 523,
                    stamina: 300,
                    power: 350,
                    guts: 200,
                    wiz: 300,
                    skill_point: 310,
                    vital: 70,
                    max_vital: 100,
                    motivation: 4,
                    fans: 12000,
                    evaluation_info_array: [{ target_id: 1, evaluation: 90 }]
                  },
                  home_info: { command_info_array: [] }
                }
              }
            }
          }
        ]
      }
    };

    const report = analyzeTrainingRun(
      run,
      benchmark,
      new Map([
        [30028, 0],
        [30037, 4]
      ])
    );
    expect(report.turns).toHaveLength(3);
    expect(report.totalRainbows).toBe(1);
    expect(report.totalFailures).toBe(1);
    // The failed turn has no recorded choice, so the offered 30% risk is unconfirmed.
    expect(report.turns[1]?.failRate).toBeNull();
    expect(report.riskyClicks).toBe(0);
    expect(report.parsePct).toBeGreaterThan(90);
    expect(report.cards[0]?.turnToOrange).toBe(20);
    expect(report.insights.some((i) => i.category === 'Risk')).toBe(false);
    expect(report.insights.some((i) => i.category === 'Parse')).toBe(true);
  });

  it("parses Project L'Arc command IDs, scenario bonus commands, training_partner_id, career_static LBs, canonical skill tips, and infirmary cures", () => {
    const run: TrainingRunDetail = {
      run_id: 'run-larc-1',
      account_id: '123456789',
      trained_chara_id: 100,
      card_id: 100601,
      scenario_id: 6,
      region: 'global',
      run_mode: 'manual',
      status: 'completed',
      has_turn_log: true,
      turn_count: 3,
      last_turn: 26,
      r2_key: null,
      r2_prefix: null,
      r2_turns_prefix: null,
      r2_archived_key: null,
      r2_size_bytes: null,
      rank_score: 24200,
      luck_score: 80,
      final_stats: { speed: 1500, stamina: 900, power: 1150, guts: 650, wit: 1100 },
      deck: [30028, 30037],
      parents: [],
      sparks: {},
      summary_metrics: {
        races_run: 10,
        fans: 220000,
        unspent_sp: 2100,
        career_static: {
          chara_info: {
            support_card_array: [
              { position: 1, support_card_id: 30028, limit_break_count: 2 },
              { position: 2, support_card_id: 30037, limit_break_count: 3 }
            ]
          }
        }
      },
      share_id: null,
      visibility: 'private',
      share_scope: 'full_replay',
      redact_trainer: false,
      started_at: null,
      completed_at: '2026-12-05T00:00:00Z',
      created_at: '2026-12-05T00:00:00Z',
      updated_at: '2026-12-05T00:00:00Z',
      turn_log: {
        turns: [
          {
            turn: 24,
            payload: {
              home: {
                single_mode_load_common: {
                  chara_info: {
                    turn: 24,
                    speed: 600,
                    stamina: 300,
                    power: 400,
                    guts: 250,
                    wiz: 350,
                    skill_point: 400,
                    vital: 80,
                    max_vital: 100,
                    motivation: 5,
                    fans: 25000,
                    evaluation_info_array: [{ training_partner_id: 1, evaluation: 85 }],
                    skill_tips_array: [],
                    chara_effect_id_array: []
                  },
                  home_info: {
                    command_info_array: [
                      {
                        command_id: 2101, // Project L'Arc Speed training
                        failure_rate: 0,
                        training_partner_array: [1],
                        params_inc_dec_info_array: [{ target_type: 1, value: 30 }]
                      }
                    ]
                  }
                },
                arc_data_set: {
                  command_info_array: [
                    {
                      command_id: 2101,
                      params_inc_dec_info_array: [{ target_type: 1, value: 12 }]
                    }
                  ]
                }
              }
            }
          },
          {
            turn: 25,
            payload: {
              home: {
                single_mode_load_common: {
                  chara_info: {
                    turn: 25,
                    speed: 642, // +30 base +12 arc bonus
                    stamina: 300,
                    power: 400,
                    guts: 250,
                    wiz: 350,
                    skill_point: 410,
                    vital: 60,
                    max_vital: 100,
                    motivation: 5,
                    fans: 25000,
                    evaluation_info_array: [{ training_partner_id: 1, evaluation: 90 }],
                    skill_tips_array: [{ group_id: 20033, rarity: 2, level: 2 }],
                    chara_effect_id_array: [2] // Slacker bad status
                  },
                  home_info: { command_info_array: [] }
                }
              }
            }
          },
          {
            turn: 26,
            payload: {
              home: {
                single_mode_load_common: {
                  chara_info: {
                    turn: 26,
                    speed: 642,
                    stamina: 300,
                    power: 400,
                    guts: 250,
                    wiz: 350,
                    skill_point: 410,
                    vital: 80,
                    max_vital: 100,
                    motivation: 5,
                    fans: 25000,
                    evaluation_info_array: [{ training_partner_id: 1, evaluation: 90 }],
                    skill_tips_array: [{ group_id: 20033, rarity: 2, level: 2 }],
                    chara_effect_id_array: [] // Cured at infirmary
                  },
                  home_info: { command_info_array: [] }
                }
              }
            }
          }
        ]
      }
    };

    const report = analyzeTrainingRun(
      run,
      null,
      new Map([
        [30028, 0],
        [30037, 4]
      ])
    );
    expect(report.deck).toEqual([
      { card_id: 30028, limit_break: 2 },
      { card_id: 30037, limit_break: 3 }
    ]);
    expect(report.turns[0]?.action).toBe('training');
    expect(report.turns[0]?.facility).toBe(0);
    expect(report.turns[0]?.isRainbow).toBe(true);
    expect(report.turns[0]?.hintsGained).toMatchObject([{ skillId: 200331, gain: 2, level: 2 }]);
    expect(report.turns[1]?.action).toBe('infirmary');
    expect(report.cards[0]?.bondAtTurn24).toBe(85);
    expect(report.cards[0]?.limitBreak).toBe(2);
  });

  it('maps support card type strings including intelligence/wisdom/wit and handles summary-only runs', () => {
    expect(supportCardTypeToIndex('speed')).toBe(0);
    expect(supportCardTypeToIndex('intelligence')).toBe(4);
    expect(supportCardTypeToIndex('wisdom')).toBe(4);
    expect(supportCardTypeToIndex('wit')).toBe(4);
    expect(supportCardTypeToIndex('friend')).toBe(5);
    expect(supportCardTypeToIndex('group')).toBe(6);
    expect(supportCardTypeToIndex('unknown')).toBe(-1);

    const summaryOnly: TrainingRunDetail = {
      run_id: 'summary-only-empty',
      account_id: 'acc',
      trained_chara_id: null,
      card_id: 0,
      scenario_id: 999,
      region: 'global',
      run_mode: 'independent',
      status: 'completed',
      has_turn_log: false,
      turn_count: 0,
      last_turn: 0,
      r2_key: null,
      r2_prefix: null,
      r2_turns_prefix: null,
      r2_archived_key: null,
      r2_size_bytes: null,
      rank_score: null,
      luck_score: null,
      final_stats: {},
      deck: [],
      parents: [],
      sparks: {},
      summary_metrics: {},
      share_id: null,
      visibility: 'private',
      share_scope: 'summary_only',
      redact_trainer: true,
      started_at: null,
      completed_at: null,
      created_at: '2026-12-05T00:00:00Z',
      updated_at: '2026-12-05T00:00:00Z'
    };
    const report = analyzeTrainingRun(summaryOnly, null, new Map());
    expect(report.turns).toEqual([]);
    expect(report.statSum).toBe(0);
    expect(report.parsePct).toBe(50);
    expect(report.insights.some((i) => i.category === 'Telemetry')).toBe(true);
  });

  it('attributes rainbows & failures on explicitAction turns and reads chara_info.total_races', () => {
    const run: TrainingRunDetail = {
      run_id: 'explicit-and-races',
      account_id: 'acc',
      trained_chara_id: null,
      card_id: 100601,
      scenario_id: 5,
      region: 'global',
      run_mode: 'manual',
      status: 'completed',
      has_turn_log: true,
      turn_count: 3,
      last_turn: 22,
      r2_key: null,
      r2_prefix: null,
      r2_turns_prefix: null,
      r2_archived_key: null,
      r2_size_bytes: null,
      rank_score: 21000,
      luck_score: 50,
      final_stats: { speed: 1200, stamina: 700, power: 900, guts: 500, wit: 800 },
      deck: [{ card_id: 30028, limit_break: 4 }],
      parents: [],
      sparks: {},
      summary_metrics: {},
      share_id: null,
      visibility: 'private',
      share_scope: 'full_replay',
      redact_trainer: false,
      started_at: null,
      completed_at: '2026-12-05T00:00:00Z',
      created_at: '2026-12-05T00:00:00Z',
      updated_at: '2026-12-05T00:00:00Z',
      turn_log: [
        {
          turn: 20,
          stats: [400, 250, 300, 200, 250],
          energy: 75,
          max_energy: 100,
          mood: 5,
          fans: 5000,
          action: 'speed',
          evaluations: [{ chara_id: 30028, bond: 85 }],
          facilities: [
            {
              facility: 0,
              fail_rate: 5,
              gains: [40, 0, 15, 0, 0],
              partners: [{ chara_id: 30028 }, { chara_id: 30028 }]
            }
          ]
        },
        {
          turn: 21,
          stats: [440, 250, 315, 200, 250],
          energy: 30,
          max_energy: 100,
          mood: 5,
          fans: 5000,
          action: 'speed',
          evaluations: [{ chara_id: 30028, bond: 90 }],
          facilities: [
            {
              facility: 0,
              fail_rate: 32,
              gains: [30, 0, 10, 0, 0],
              partners: [{ chara_id: 30028 }]
            }
          ]
        },
        {
          turn: 22,
          stats: [425, 250, 315, 200, 250],
          energy: 30,
          max_energy: 100,
          mood: 4,
          fans: 5000,
          evaluations: [{ chara_id: 30028, bond: 90 }],
          facilities: []
        }
      ]
    };
    const report = analyzeTrainingRun(run, null, new Map([[30028, 0]]));
    expect(report.turns[0]?.isRainbow).toBe(true);
    expect(report.cards[0]?.rainbows).toBe(1);
    expect(report.cards[0]?.appearances).toBe(2);
    expect(report.cards[0]?.attributedStatSum).toBe(55);
    expect(report.turns[1]?.failed).toBe(true);
    expect(report.totalFailures).toBe(1);
    expect(report.riskyClicks).toBe(1);

    // Format 1 lossless turn with chara_info.total_races increasing (<100 fan delta)
    const raceRun: TrainingRunDetail = {
      ...run,
      turn_log: [
        {
          turn: 12,
          payload: {
            home: {
              chara_info: {
                turn: 12,
                speed: 200,
                stamina: 200,
                power: 200,
                guts: 200,
                wiz: 200,
                skill_point: 100,
                vital: 80,
                max_vital: 100,
                motivation: 4,
                fans: 500,
                total_races: 0
              },
              home_info: { command_info_array: [] }
            }
          }
        },
        {
          turn: 13,
          payload: {
            home: {
              chara_info: {
                turn: 13,
                speed: 205,
                stamina: 205,
                power: 205,
                guts: 205,
                wiz: 205,
                skill_point: 120,
                vital: 65,
                max_vital: 100,
                motivation: 4,
                fans: 540,
                total_races: 1
              },
              home_info: { command_info_array: [] }
            }
          }
        }
      ]
    };
    const raceReport = analyzeTrainingRun(raceRun, null, new Map());
    expect(raceReport.turns[0]?.action).toBe('race');
    expect(raceReport.races).toHaveLength(1);
    expect(raceReport.races[0]?.turn).toBe(12);
    expect(raceReport.races[0]?.fanGain).toBe(40);
  });

  it('decodes legacy raw factors, parent factor_id_array, and final_stats.wiz cleanly', () => {
    const legacyDetail: TrainingRunDetail = {
      run_id: 'legacy-1',
      account_id: '123456789012',
      trained_chara_id: 77,
      card_id: 103801,
      scenario_id: 5,
      region: 'global',
      run_mode: 'manual',
      status: 'completed',
      has_turn_log: false,
      turn_count: 78,
      last_turn: 78,
      r2_key: null,
      r2_prefix: null,
      r2_turns_prefix: null,
      r2_archived_key: null,
      r2_size_bytes: null,
      rank_score: 23500,
      luck_score: null,
      final_stats: { speed: 1200, stamina: 800, power: 1100, guts: 600, wiz: 950 },
      deck: [30028],
      parents: [
        {
          position_id: 10,
          card_id: 106701,
          rank: 18500,
          factor_id_array: [103, 1202, 2003302]
        }
      ],
      sparks: {
        factors: [
          { factor_id: 303, level: 3 },
          { factor_id: 3202, level: 2 },
          { factor_id: 10060102, level: 2 },
          { factor_id: 2003301, level: 1 }
        ]
      },
      summary_metrics: { turns: 78, fans: 120000 },
      share_id: null,
      visibility: 'private',
      share_scope: 'summary_only',
      redact_trainer: false,
      started_at: null,
      completed_at: '2026-12-09T00:00:00Z',
      created_at: '2026-12-09T00:00:00Z',
      updated_at: '2026-12-09T00:00:00Z',
      turn_log: null
    };

    const report = analyzeTrainingRun(legacyDetail, null);
    expect(report.finalStats).toEqual([1200, 800, 1100, 600, 950]);
    expect(report.sparks).toEqual({
      blueStat: 'Power',
      blueStars: 3,
      pinkType: 'Mile',
      pinkStars: 2,
      greenStars: 2,
      whiteCount: 1,
      total3Star: 1
    });
    expect(report.parents).toEqual([
      {
        cardId: 106701,
        blueStat: 'Speed',
        pinkType: 'Dirt',
        greenId: 0,
        whites: [{ id: 200330, stars: 2 }],
        blueStars: 3,
        pinkStars: 2,
        greenStars: 0,
        whiteCount: 1,
        positionId: 10,
        rankScore: 18500,
        isBorrowed: false
      }
    ]);
  });
  it('builds a rich deterministic preview turn log that parses into full FFLogs analytics', () => {
    const preview = buildPreviewTrainingDataset();
    const runRow = preview.runs.runs.find((r) => r.has_turn_log)!;
    const turnLog = buildPreviewTurnLog(runRow);
    expect(turnLog.length).toBeGreaterThanOrEqual(70);

    const cardTypes = new Map<number, number>([
      [30028, 0],
      [30107, 0],
      [30037, 4],
      [30080, 2],
      [30016, 4],
      [30137, 6]
    ]);
    const bench =
      preview.benchmarks.scenarios.find((s) => s.scenario_id === runRow.scenario_id) ?? null;
    const report = analyzeTrainingRun(
      {
        run_id: runRow.run_id,
        account_id: 'community',
        trained_chara_id: null,
        card_id: runRow.card_id,
        scenario_id: runRow.scenario_id,
        region: runRow.region,
        run_mode: 'manual',
        status: 'completed',
        has_turn_log: true,
        turn_count: runRow.turn_count,
        last_turn: runRow.turn_count,
        r2_key: null,
        r2_prefix: null,
        r2_turns_prefix: null,
        r2_archived_key: null,
        r2_size_bytes: null,
        rank_score: runRow.rank_score,
        luck_score: runRow.luck_score,
        final_stats: {
          speed: runRow.stats[0],
          stamina: runRow.stats[1],
          power: runRow.stats[2],
          guts: runRow.stats[3],
          wit: runRow.stats[4]
        },
        deck: runRow.deck_cards,
        parents: [],
        sparks: {},
        summary_metrics: {
          unspent_sp: runRow.unspent_sp,
          races_run: runRow.races_run,
          fans: runRow.fans
        },
        share_id: null,
        visibility: 'public',
        share_scope: 'full_replay',
        redact_trainer: true,
        started_at: null,
        completed_at: runRow.completed_at,
        created_at: runRow.completed_at,
        updated_at: runRow.completed_at,
        turn_log: turnLog
      },
      bench,
      cardTypes
    );

    expect(report.turns.length).toBeGreaterThanOrEqual(70);
    expect(report.totalRainbows).toBeGreaterThan(0);
    expect(report.phases.some((p) => p.trainings > 0)).toBe(true);
    expect(report.cards.some((c) => c.appearances > 0 && c.turnToOrange !== null)).toBe(true);
    // Invariant: no support card can ever appear more than once per turn
    for (const card of report.cards) {
      expect(card.appearances).toBeLessThanOrEqual(report.turns.length);
    }
    // Authentic Umamusume stat pairs: Wit training must not gain Stamina, Power training must not gain Wit
    for (let i = 0; i + 1 < report.turns.length; i += 1) {
      const cur = report.turns[i]!;
      const next = report.turns[i + 1]!;
      if (cur.action === 'training' && cur.facility === 4) {
        expect(next.deltas[1]).toBe(0);
      }
      if (cur.action === 'training' && cur.facility === 2) {
        expect(next.deltas[4]).toBe(0);
      }
    }
  });

  it('keeps preview leaderboards strictly sorted descending and parse percentiles consistent with benchmarks', () => {
    const preview = buildPreviewTrainingDataset();
    const isDesc = (arr: readonly number[]) => arr.every((v, i) => i === 0 || arr[i - 1]! >= v);

    expect(isDesc(preview.overview.top_runs_30d.map((r) => r.rank_score))).toBe(true);

    // Every preview run's feed parse_pct matches RunAnalysisView's benchmark interpolation
    const benchMap = new Map(preview.benchmarks.scenarios.map((s) => [s.scenario_id, s]));
    for (const row of preview.runs.runs) {
      const bench = benchMap.get(row.scenario_id)!;
      expect(row.parse_pct).toBe(interpolatePercentile(row.rank_score, bench.score_percentiles));
    }

    // Summary-only trajectory chart plots a final summary marker alongside P50/P90 benchmarks
    const gmBench = benchMap.get(5)!;
    const summaryChart = buildTurnTrajectoryChart('dark', [], gmBench, 'stat_sum', {
      statSum: 4120,
      score: 19420,
      sp: 3120,
      fans: 589200
    });
    const series = (summaryChart.series ?? []) as Array<{ name: string; data: unknown[] }>;
    const finalSeries = series.find((s) => s.name === 'This Run (Final)');
    expect(finalSeries).toBeDefined();
    expect(finalSeries?.data[finalSeries.data.length - 1]).toBe(4120);
  });

  it('extracts offered facilities, luck summary, action counts, skills, and turn_gain/energy charts for per-run breakdown', () => {
    const preview = buildPreviewTrainingDataset();
    const sampleRow = preview.runs.runs[0]!;
    const turnLog = buildPreviewTurnLog(sampleRow);
    const detail: TrainingRunDetail = {
      run_id: sampleRow.run_id,
      account_id: 'community',
      trained_chara_id: null,
      card_id: sampleRow.card_id,
      scenario_id: sampleRow.scenario_id,
      region: sampleRow.region,
      run_mode: 'manual',
      status: 'completed',
      has_turn_log: true,
      turn_count: sampleRow.turn_count,
      last_turn: sampleRow.turn_count,
      r2_key: null,
      r2_prefix: null,
      r2_turns_prefix: null,
      r2_archived_key: null,
      r2_size_bytes: null,
      rank_score: sampleRow.rank_score,
      luck_score: sampleRow.luck_score,
      final_stats: {
        speed: sampleRow.stats[0],
        stamina: sampleRow.stats[1],
        power: sampleRow.stats[2],
        guts: sampleRow.stats[3],
        wit: sampleRow.stats[4]
      },
      deck: sampleRow.deck_cards,
      parents: [
        {
          card_id: 100101,
          talent_level: 4,
          blue_stars: 3,
          pink_stars: 3,
          green_stars: 2,
          white_count: 6,
          is_borrowed: true
        }
      ],
      sparks: {
        blue_stat: 'Speed',
        blue_stars: 3,
        pink_type: 'Turf',
        pink_stars: 2,
        green_stars: 2,
        white_count: 11,
        total_3star_count: 4
      },
      summary_metrics: {
        talent_level: 2,
        player_label: sampleRow.player_label,
        unspent_sp: sampleRow.unspent_sp,
        races_run: sampleRow.races_run,
        fans: sampleRow.fans
      },
      share_id: null,
      visibility: 'public',
      share_scope: 'full_replay',
      redact_trainer: true,
      started_at: null,
      completed_at: sampleRow.completed_at,
      created_at: sampleRow.completed_at,
      updated_at: sampleRow.completed_at,
      turn_log: turnLog
    };

    const bench =
      preview.benchmarks.scenarios.find((s) => s.scenario_id === sampleRow.scenario_id) ?? null;
    const report = analyzeTrainingRun(detail, bench);

    expect(report.turns.length).toBeGreaterThan(50);
    expect(report.playerLabel).toBe(sampleRow.player_label);
    expect(report.luck.parseHeadline).toMatch(/^Better than \d+% of runs$/);
    expect(report.luck.trainingTurns).toBeGreaterThan(20);
    expect(report.races.length).toBeGreaterThan(0);
    expect(report.races.length).toBe(sampleRow.races_run);
    expect(report.turns[report.turns.length - 1]?.action).toBe('race');
    expect(report.races.some((r) => r.raceName === 'NHK Mile Cup')).toBe(true);
    expect(report.races.some((r) => r.raceName.startsWith('Finale'))).toBe(true);
    expect(report.learnedSkills.length).toBeGreaterThan(0);
    expect(
      report.turns.some((t) =>
        t.offeredFacilities.some((f) =>
          f.partners.some((p) => p.targetId === 102 && p.cardId === null)
        )
      )
    ).toBe(true);
    expect(report.parents).toHaveLength(1);
    expect(report.parents[0]?.isBorrowed).toBe(true);
    expect(report.potentialLevel).toBe(2);
    expect(report.parents[0]?.potentialLevel).toBe(4);
    expect(report.sparks?.total3Star).toBe(4);
    expect(report.allHints.length).toBeGreaterThan(0);

    const firstTraining = report.turns.find((t) => t.action === 'training');
    expect(firstTraining).toBeDefined();
    expect(firstTraining!.offeredFacilities.length).toBe(5);
    expect(firstTraining!.offeredFacilities.some((f) => f.isChosen)).toBe(true);
    expect(firstTraining!.offeredFacilities[0]?.energyDelta).not.toBeNull();
    expect(firstTraining!.calendarLabel).toMatch(/^(Junior|Classic|Senior|Finals)/);

    const gainChart = buildTurnTrajectoryChart('dark', report.turns, bench, 'turn_gain');
    expect(Array.isArray(gainChart.series)).toBe(true);
    expect((gainChart.series as unknown[]).length).toBe(5);

    const energyChart = buildTurnTrajectoryChart('light', report.turns, bench, 'energy');
    expect(Array.isArray(energyChart.series)).toBe(true);
    expect((energyChart.series as unknown[]).length).toBe(1);
  });

  it('decodes legacy raw factors, parent factor_id_array, and final_stats.wiz cleanly', () => {
    const legacyDetail: TrainingRunDetail = {
      run_id: 'legacy-1',
      account_id: '123456789012',
      trained_chara_id: 77,
      card_id: 103801,
      scenario_id: 5,
      region: 'global',
      run_mode: 'manual',
      status: 'completed',
      has_turn_log: false,
      turn_count: 78,
      last_turn: 78,
      r2_key: null,
      r2_prefix: null,
      r2_turns_prefix: null,
      r2_archived_key: null,
      r2_size_bytes: null,
      rank_score: 23500,
      luck_score: null,
      final_stats: { speed: 1200, stamina: 800, power: 1100, guts: 600, wiz: 950 },
      deck: [30028],
      parents: [
        {
          position_id: 10,
          card_id: 106701,
          rank: 18500,
          factor_id_array: [103, 1202, 2003302]
        }
      ],
      sparks: {
        factors: [
          { factor_id: 303, level: 3 },
          { factor_id: 3202, level: 2 },
          { factor_id: 10060102, level: 2 },
          { factor_id: 2003301, level: 1 }
        ]
      },
      summary_metrics: { turns: 78, fans: 120000 },
      share_id: null,
      visibility: 'private',
      share_scope: 'summary_only',
      redact_trainer: false,
      started_at: null,
      completed_at: '2026-12-09T00:00:00Z',
      created_at: '2026-12-09T00:00:00Z',
      updated_at: '2026-12-09T00:00:00Z',
      turn_log: null
    };

    const report = analyzeTrainingRun(legacyDetail, null);
    expect(report.finalStats).toEqual([1200, 800, 1100, 600, 950]);
    expect(report.sparks).toEqual({
      blueStat: 'Power',
      blueStars: 3,
      pinkType: 'Mile',
      pinkStars: 2,
      greenStars: 2,
      whiteCount: 1,
      total3Star: 1
    });
    expect(report.parents).toEqual([
      {
        cardId: 106701,
        blueStat: 'Speed',
        pinkType: 'Dirt',
        greenId: 0,
        whites: [{ id: 200330, stars: 2 }],
        blueStars: 3,
        pinkStars: 2,
        greenStars: 0,
        whiteCount: 1,
        positionId: 10,
        rankScore: 18500,
        isBorrowed: false
      }
    ]);
  });
});

describe('6-trainee Career Schedule Comparator & Reset Timer', () => {
  it('flags aligned turns green and conflicting turns red across real Global master.mdb schedules', () => {
    // Verified against Global master.mdb:
    // Mayano Top Gun (102401 -> chara 1024) has Hanshin Daishoten on Turn 54;
    // Maruzensky (100401 -> chara 1004) has Osaka Hai on Turn 54 -> REAL Conflict!
    // Both share Arima Kinen on Turn 48 and Tenno Sho (Autumn) on Turn 68 -> Compatible!
    const cells = compareCareerSchedules(
      [102401, 100401, null, null, null, null],
      DEFAULT_TRAINEE_GOAL_SCHEDULES
    );
    expect(cells).toHaveLength(72);
    expect(cells[53]?.state).toBe('conflict');
    expect(cells[47]?.state).toBe('compatible');
    expect(cells[67]?.state).toBe('compatible');
    expect(cells[36]?.isSummerCamp).toBe(true);

    // Outfit card_id (100602 Christmas Oguri Cap) resolves chara_id 1006 schedule seamlessly
    const outfitCells = compareCareerSchedules(
      [100602, null, null, null, null, null],
      DEFAULT_TRAINEE_GOAL_SCHEDULES
    );
    expect(outfitCells[32]?.entries[0]?.raceName).toBe('NHK Mile Cup');
    expect(DEFAULT_TRAINEE_GOAL_SCHEDULES.size).toBeGreaterThanOrEqual(70);
  });

  it('computes daily reset countdown cleanly across UTC rollover', () => {
    const before = new Date('2026-12-05T13:15:00Z');
    expect(formatCountdownHm(msUntilDailyReset(before))).toBe('1h 45m');
    const after = new Date('2026-12-05T16:00:00Z');
    expect(formatCountdownHm(msUntilDailyReset(after))).toBe('23h 00m');
  });
});
