import { describe, expect, it } from 'vitest';
import type { CharacterData } from '@/lib/game-data/characters';
import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type { SupportCardData } from '@/lib/game-data/support-cards/support-card-details';
import { decodeBuildCode, encodeBuildCode } from '@/pages/simulator/setup/build/code/build-code';
import type { LiveCareerPacketPayload, LiveTrainingTurnPayload } from '../companion-live-state';
import {
  buildStatBars,
  computeBaseStatRating,
  computeScenarioAdvisories,
  discountedSkillCost,
  judgeLiveRunPace,
  nextRankProgress,
  solveSpKnapsack,
  statRatingScore
} from './career-planner';
import {
  buildCareerBuildCodePayload,
  buildCareerCmMetaUrl,
  buildCareerSimulatorHandoff,
  buildGameToraEventHelperUrl,
  buildLiveCareerViewModel,
  calculatePartnerBondGain,
  compensateOvercap,
  decodeConditions,
  estimateFacilityUpgradeProgress,
  formatCareerCalendar,
  resolveNpcInfo,
  resolveSkillTipId,
  SAMPLE_CAREER_PACKET,
  SAMPLE_CAREER_TURN,
  scoreFacilityEv,
  usefulBondCutoff,
  type CareerGameCatalog
} from './career-helper';

function makeTestCatalog(): CareerGameCatalog {
  const characters = new Map<number, CharacterData>([
    [100601, { id: '100601', name: 'Oguri Cap', image: '', subtitle: 'Starlight Beat' }]
  ]);
  const supportCards = new Map<number, SupportCardData>([
    [
      30028,
      { id: '30028', name: 'Kitasan Black', rarity: 3, type: 'speed', release_date: '2021-03-30' }
    ],
    [
      30025,
      { id: '30025', name: 'Special Week', rarity: 3, type: 'speed', release_date: '2021-03-02' }
    ],
    [
      30019,
      { id: '30019', name: 'Biko Pegasus', rarity: 3, type: 'speed', release_date: '2021-02-24' }
    ],
    [
      30016,
      { id: '30016', name: 'Super Creek', rarity: 3, type: 'stamina', release_date: '2021-02-24' }
    ],
    [30005, { id: '30005', name: 'Vodka', rarity: 3, type: 'power', release_date: '2021-02-24' }],
    [
      30037,
      { id: '30037', name: 'Rice Shower', rarity: 3, type: 'power', release_date: '2021-08-30' }
    ],
    [
      30010,
      { id: '30010', name: 'Fine Motion', rarity: 3, type: 'wisdom', release_date: '2021-02-24' }
    ],
    [
      30054,
      { id: '30054', name: 'Nice Nature', rarity: 3, type: 'wisdom', release_date: '2021-09-20' }
    ],
    [
      30024,
      {
        id: '30024',
        name: 'Matikanefukukitaru',
        rarity: 3,
        type: 'wisdom',
        release_date: '2021-06-29'
      }
    ]
  ]);
  const skills = new Map<number, SkillData>([
    [
      100061,
      {
        skill_id: 100061,
        name: 'Triumphant Pulse',
        rarity: 4,
        icon: 'utx_ico_skill_20013',
        unique: true
      }
    ],
    [
      200331,
      { skill_id: 200331, name: 'Professor of Curvature', rarity: 2, icon: 'utx_ico_skill_20012' }
    ],
    [200332, { skill_id: 200332, name: 'Corner Adept', rarity: 1, icon: 'utx_ico_skill_20011' }],
    [
      200352,
      { skill_id: 200352, name: 'Straightaway Adept', rarity: 1, icon: 'utx_ico_skill_20011' }
    ]
  ]);
  const racePrograms = new Map<number, RaceProgramEntry>([
    [
      74,
      {
        id: '101201',
        programId: 74,
        raceInstanceId: 101201,
        name: 'Takarazuka Kinen',
        shortName: 'Takarazuka',
        grade: 'G1',
        month: 6,
        half: 2,
        turnLabel: 'Jun Late',
        years: ['classic', 'senior'],
        needFanCount: 60000
      }
    ],
    [
      10602,
      {
        id: '10602',
        programId: 10602,
        raceInstanceId: 10602,
        name: 'Takarazuka Kinen',
        shortName: 'Takarazuka',
        grade: 'G1',
        month: 6,
        half: 2,
        turnLabel: 'Jun Late',
        years: ['classic', 'senior'],
        needFanCount: 60000
      }
    ]
  ]);
  return { characters, supportCards, skills, racePrograms };
}

describe('career-helper pure calculations', () => {
  it('applies UmaLauncher overcap stat compensation above 1200', () => {
    expect(compensateOvercap(800, 35)).toBe(35);
    expect(compensateOvercap(1190, 30)).toBe(50);
    expect(compensateOvercap(1250, 25)).toBe(50);
    expect(compensateOvercap(1200, 0)).toBe(0);
    expect(compensateOvercap(1200, -5)).toBe(-5);
  });

  it('formats career turns into Pre-Debut Junior, Junior, Classic, Senior, and Finale labels', () => {
    expect(formatCareerCalendar(1)).toEqual({
      label: 'Junior Apr Early (Pre-Debut)',
      maxTurns: 78
    });
    expect(formatCareerCalendar(12)).toEqual({
      label: 'Junior Jun Late (Pre-Debut)',
      maxTurns: 78
    });
    expect(formatCareerCalendar(13)).toEqual({ label: 'Junior Jul Early', maxTurns: 78 });
    expect(formatCareerCalendar(24)).toEqual({ label: 'Junior Dec Late', maxTurns: 78 });
    expect(formatCareerCalendar(36)).toEqual({ label: 'Classic Jun Late', maxTurns: 78 });
    expect(formatCareerCalendar(72)).toEqual({ label: 'Senior Dec Late', maxTurns: 78 });
    expect(formatCareerCalendar(73)).toEqual({ label: 'Finale Qualifiers', maxTurns: 78 });
    expect(formatCareerCalendar(77)).toEqual({ label: 'Finale Finals', maxTurns: 78 });
    expect(formatCareerCalendar(20, 6)).toEqual({ label: 'Junior Oct Late', maxTurns: 66 });
  });

  it('decodes trainee conditions using master.mdb IDs and deduplicates IDs', () => {
    expect(decodeConditions([8, 7, 8, 999, 2, 10]).map((c) => c.label)).toEqual([
      'Charming',
      'Fast Learner',
      'Slacker',
      'Practice Perfect'
    ]);
  });

  it('computes useful bond cutoffs and gains with Charming, Hot Topic, and hints', () => {
    expect(
      usefulBondCutoff(
        { charaId: 1, supportCardId: 30028, isFriendOrGroup: false, isSpecialNpc: false },
        5
      )
    ).toBe(80);
    expect(
      usefulBondCutoff(
        { charaId: 6, supportCardId: 30160, isFriendOrGroup: true, isSpecialNpc: false },
        6
      )
    ).toBe(60);
    expect(
      usefulBondCutoff(
        { charaId: 6, supportCardId: 30160, isFriendOrGroup: true, isSpecialNpc: false },
        5
      )
    ).toBe(0);
    expect(
      usefulBondCutoff(
        { charaId: 6, supportCardId: 30188, isFriendOrGroup: true, isSpecialNpc: false },
        7
      )
    ).toBe(60);
    expect(
      usefulBondCutoff(
        { charaId: 102, supportCardId: null, isFriendOrGroup: false, isSpecialNpc: true },
        5
      )
    ).toBe(60);
    expect(
      usefulBondCutoff(
        { charaId: 102, supportCardId: null, isFriendOrGroup: false, isSpecialNpc: true },
        6
      )
    ).toBe(0);

    const withCharmingAndHint = calculatePartnerBondGain({
      bond: 70,
      cutoff: 80,
      isFriendOrGroup: false,
      isSpecialNpc: false,
      isAkikawa: false,
      hasHint: true,
      hasCharming: true,
      hasHotTopic: false
    });
    expect(withCharmingAndHint).toEqual({ total: 16, useful: 10 });

    const akikawaHotTopic = calculatePartnerBondGain({
      bond: 55,
      cutoff: 60,
      isFriendOrGroup: false,
      isSpecialNpc: true,
      isAkikawa: true,
      hasHint: false,
      hasCharming: false,
      hasHotTopic: true
    });
    expect(akikawaHotTopic).toEqual({ total: 9, useful: 5 });
  });

  it('encodes exact GameTora Training Event Helper deck URLs using BigInt base36', () => {
    const url = buildGameToraEventHelperUrl(100601, 5, [30028, 30019, 30016, 30037, 30010, 30024]);
    expect(url).toBe(
      `https://gametora.com/umamusume/training-event-helper?deck=${BigInt('1006015').toString(36)}-${BigInt('300283001930016').toString(36)}-${BigInt('300373001030024').toString(36)}`
    );
    expect(
      buildGameToraEventHelperUrl(0, 5, [30028, 30019, 30016, 30037, 30010, 30024])
    ).toBeNull();
    expect(buildGameToraEventHelperUrl(100601, 5, [30028, 30019])).toBeNull();
  });

  it('builds verified Champions Meeting archetype search links for resolved trainees', () => {
    expect(buildCareerCmMetaUrl('Oguri Cap')).toBe(
      '/competitive/cm-data?tab=archetypes&q=Oguri%20Cap'
    );
    expect(buildCareerCmMetaUrl('Trainee 100601')).toBe('/competitive/cm-data?tab=archetypes');
    expect(buildCareerCmMetaUrl('   ')).toBe('/competitive/cm-data?tab=archetypes');
  });

  it('weights failure risk and early-game bond in facility EV scoring', () => {
    const safeScore = scoreFacilityEv({
      totalCompensatedGain: 50,
      skillPointGain: 6,
      usefulBondGain: 14,
      rainbowCount: 1,
      hintCount: 0,
      energyDelta: -20,
      failRate: 0,
      turn: 15
    });
    const riskyScore = scoreFacilityEv({
      totalCompensatedGain: 50,
      skillPointGain: 6,
      usefulBondGain: 14,
      rainbowCount: 1,
      hintCount: 0,
      energyDelta: -20,
      failRate: 35,
      turn: 15
    });
    expect(safeScore).toBeGreaterThan(riskyScore);
    expect(riskyScore).toBeGreaterThanOrEqual(0);
  });

  it('merges live training turn and career packet into a complete view model and simulator handoffs', async () => {
    expect(
      buildLiveCareerViewModel({ turn: null, packet: null, catalog: makeTestCatalog() })
    ).toBeNull();

    const model = buildLiveCareerViewModel({
      turn: SAMPLE_CAREER_TURN,
      packet: SAMPLE_CAREER_PACKET,
      catalog: makeTestCatalog(),
      benchmarks: [
        {
          scenario_id: 5,
          run_mode: 'manual',
          run_count: 8,
          best_rank_score: 24500,
          avg_rank_score: 21800,
          total_sparks_3star: 4,
          avg_luck_score: 0.45,
          last_run_at: '2026-12-01T00:00:00Z'
        }
      ]
    });

    expect(model).not.toBeNull();
    expect(model!.traineeName).toBe('Oguri Cap');
    expect(model!.scenarioName).toBe('Grandmasters');
    expect(model!.facilities).toHaveLength(5);

    const speed = model!.facilities[0]!;
    expect(speed.rainbowCount).toBe(2);
    expect(speed.hintCount).toBe(1);
    expect(speed.energyDelta).toBe(-23);
    expect(speed.skillPointGain).toBe(8);
    expect(speed.isRecommended).toBe(true);

    const wit = model!.facilities[4]!;
    expect(wit.energyDelta).toBe(5);
    expect(wit.skillPointGain).toBe(11);
    expect(wit.usefulBondGain).toBeGreaterThan(0);

    expect(model!.deckPartners[0]?.limitBreak).toBe(4);
    expect(model!.scheduledRaces[0]?.badge.name).toBe('Takarazuka Kinen');
    expect(model!.scheduledRaces[0]?.fanDeficit).toBe(60000 - 48200);
    expect(model!.skillHints).toHaveLength(3);
    expect(model!.pace.benchmarkBestScore).toBe(24500);
    expect(model!.scenarioTracker?.kind).toBe('grand_masters');

    const handoff = buildCareerSimulatorHandoff(model!);
    expect(handoff.version).toBe(1);
    expect(handoff.umas[0]?.cardId).toBe(100601);
    expect(handoff.umas[0]?.trainee.speed).toBe('782');

    const buildCode = buildCareerBuildCodePayload(model!);
    expect(buildCode.uma1?.sp).toBe(540);
    expect(buildCode.uma1?.fastLearner).toBe(true);
    expect(buildCode.chartSkills).toEqual(['200332', '200352', '200132']);

    const encoded = await encodeBuildCode(buildCode);
    const decoded = await decodeBuildCode(encoded);
    expect(decoded.uma1?.speed).toBe(782);
    expect(decoded.hintLevels?.['200332']).toBe(3);
  });

  it('builds a view model from real nested single_mode_load_common packets with UAF bonuses, group_id hints, and reserved races', () => {
    const catalog = makeTestCatalog();
    const uafPacket: LiveCareerPacketPayload = {
      capture_id: 'uaf-nested-1',
      turn: 30,
      card_id: 100601,
      scenario_id: 7,
      fans: 25000,
      deck_ids: [30028, 30019, 30016, 30037, 30010, 30024],
      kind: 'home',
      career_static: {
        schema: 'cygames.single_mode.static.v1',
        chara_info: {
          support_card_array: [
            { position: 1, support_card_id: 30028, limit_break_count: 4 },
            { position: 2, support_card_id: 30019, limit_break_count: 3 }
          ]
        }
      },
      data: {
        single_mode_load_common: {
          chara_info: {
            speed: 500,
            stamina: 350,
            power: 420,
            guts: 300,
            wiz: 410,
            vital: 65,
            max_vital: 100,
            motivation: 4,
            skill_point: 310,
            chara_effect_id_array: [7, 8],
            proper_ground_turf: 7,
            proper_ground_dirt: 6,
            proper_distance_short: 3,
            proper_distance_mile: 7,
            proper_distance_middle: 7,
            proper_distance_long: 5,
            proper_running_style_nige: 3,
            proper_running_style_senko: 7,
            proper_running_style_sashi: 7,
            proper_running_style_oikomi: 4,
            training_level_info_array: [{ command_id: 101, level: 4 }],
            evaluation_info_array: [
              { training_partner_id: 1, evaluation: 60 },
              { training_partner_id: 2, evaluation: 50 },
              { training_partner_id: 9001, evaluation: 45 },
              { training_partner_id: 9002, evaluation: 55 }
            ],
            skill_tips_array: [
              { group_id: 20033, rarity: 1, level: 2 },
              { group_id: 90006, rarity: 1, level: 1 }
            ]
          },
          home_info: {
            command_info_array: [
              {
                command_type: 1,
                command_id: 2301,
                failure_rate: 0,
                training_partner_array: [1, 2],
                tips_event_partner_array: [1, 2],
                params_inc_dec_info_array: [
                  { target_type: 1, value: 20 },
                  { target_type: 3, value: 8 },
                  { target_type: 10, value: -20 },
                  { target_type: 30, value: 4 }
                ]
              }
            ]
          },
          reserved_race_array: [{ deck_num: 0, race_array: [{ year: 2, program_id: 10602 }] }]
        },
        sport_data_set: {
          training_array: [
            { command_id: 2101, sport_rank: 15 },
            { command_id: 2102, sport_rank: 10 },
            { command_id: 2201, sport_rank: 18 },
            { command_id: 2301, sport_rank: 22 }
          ],
          effected_stance_array: [{ stance_id: 301, remain_count: 2 }],
          command_info_array: [
            {
              command_type: 1,
              command_id: 2301,
              params_inc_dec_info_array: [
                { target_type: 1, value: 10 },
                { target_type: 30, value: 12 }
              ]
            }
          ]
        }
      }
    };

    const model = buildLiveCareerViewModel({ turn: null, packet: uafPacket, catalog });
    expect(model).not.toBeNull();
    expect(model!.hasFastLearner).toBe(true);
    expect(model!.hasCharming).toBe(true);
    expect(model!.facilities[0]?.rawGains).toEqual([30, 0, 8, 0, 0]);
    expect(model!.facilities[0]?.skillPointGain).toBe(16);
    expect(model!.facilities[0]?.level).toBe(4);
    expect(model!.facilities[0]?.totalBondGain).toBe(9 + 9 + 7);
    expect(model!.deckPartners.find((p) => p.charaId === 9001)?.name).toBe('Tazuna Hayakawa');
    expect(model!.deckPartners.find((p) => p.charaId === 9002)?.name).toBe('Director Akikawa');
    expect(
      model!.skillHints.map((h) => ({ id: h.skillId, name: h.name, rarity: h.rarity }))
    ).toEqual([
      { id: 200332, name: 'Corner Adept', rarity: 'normal' },
      { id: 900061, name: 'Triumphant Pulse', rarity: 'unique-inherited' }
    ]);
    expect(model!.scheduledRaces[0]).toMatchObject({
      turn: 33,
      isGoal: true,
      badge: { name: 'NHK Mile Cup', grade: 'G1' }
    });
    expect(model!.scheduledRaces[1]).toMatchObject({
      turn: 36,
      isGoal: false,
      badge: { name: 'Takarazuka Kinen' }
    });
    expect(model!.aptitudes.length).toBe(10);
    expect(model!.scenarioTracker).toEqual({
      kind: 'uaf',
      blueLevel: 25,
      redLevel: 18,
      yellowLevel: 22,
      heatCount: 1,
      targetRank: 20,
      sports: [
        { color: 'blue', facilityIndex: 0, rank: 15 },
        { color: 'blue', facilityIndex: 1, rank: 10 },
        { color: 'red', facilityIndex: 0, rank: 18 },
        { color: 'yellow', facilityIndex: 0, rank: 22 }
      ]
    });
  });

  it('extracts Project LArc SS Match from arc_data_set.selection_info and formats approval_rate tenths', () => {
    const larcPacket: LiveCareerPacketPayload = {
      capture_id: 'larc-1',
      turn: 40,
      card_id: 100601,
      scenario_id: 6,
      fans: 70000,
      deck_ids: [30028, 30019, 30016, 30037, 30010, 30024],
      kind: 'home',
      career_static: {},
      data: {
        chara_info: {
          speed: 900,
          stamina: 600,
          power: 750,
          guts: 500,
          wiz: 650,
          vital: 70,
          max_vital: 100,
          motivation: 5,
          skill_point: 420
        },
        arc_data_set: {
          arc_info: { global_exp: 850, approval_rate: 452 },
          arc_rival_array: [
            { chara_id: 1001, selection_peff_array: [{ effect_group_id: 3 }] },
            { chara_id: 1002, selection_peff_array: [{ effect_group_id: 7 }] }
          ],
          selection_info: {
            selection_rival_info_array: [{ chara_id: 1001 }, { chara_id: 1002 }],
            params_inc_dec_info_array: [
              { target_type: 1, value: 15 },
              { target_type: 30, value: 20 }
            ],
            bonus_params_inc_dec_info_array: [
              { target_type: 3, value: 12 },
              { target_type: 30, value: 10 }
            ]
          }
        },
        home_info: { command_info_array: [] }
      }
    };

    const model = buildLiveCareerViewModel({
      turn: null,
      packet: larcPacket,
      catalog: makeTestCatalog()
    });
    expect(model).not.toBeNull();
    expect(model!.facilities).toHaveLength(6);
    expect(model!.facilities[5]?.label).toBe('SS Match');
    expect(model!.facilities[5]?.rawGains).toEqual([15, 0, 12, 0, 0]);
    expect(model!.facilities[5]?.skillPointGain).toBe(30);
    expect(model!.facilities[5]?.energyDelta).toBe(20);
    expect(model!.scenarioTracker).toEqual({
      kind: 'project_larc',
      aptitudePoints: 850,
      starGauge: 2,
      ssMatchReady: true,
      expectationGauge: 45.2
    });
  });

  it('decodes real Grandmasters venus_data_set spirit_id fragments and Godolphin Blue multi-hint stacking', () => {
    const gmPacket: LiveCareerPacketPayload = {
      capture_id: 'gm-1',
      turn: 36,
      card_id: 100601,
      scenario_id: 5,
      fans: 40000,
      deck_ids: [30028, 30019, 30016, 30037, 30010, 30024],
      kind: 'home',
      career_static: {},
      data: {
        chara_info: {
          speed: 700,
          stamina: 500,
          power: 600,
          guts: 400,
          wiz: 550,
          vital: 70,
          max_vital: 100,
          motivation: 5,
          skill_point: 200,
          evaluation_info_array: [
            { training_partner_id: 1, evaluation: 60 },
            { training_partner_id: 2, evaluation: 60 }
          ]
        },
        home_info: {
          command_info_array: [
            {
              command_type: 1,
              command_id: 101,
              training_partner_array: [1, 2],
              tips_event_partner_array: [1, 2],
              params_inc_dec_info_array: [{ target_type: 1, value: 30 }]
            }
          ]
        },
        venus_data_set: {
          spirit_info_array: [
            { spirit_num: 1, spirit_id: 2 },
            { spirit_num: 2, spirit_id: 11 },
            { spirit_num: 3, spirit_id: 19 }
          ],
          venus_chara_info_array: [
            { chara_id: 9040, venus_level: 3 },
            { chara_id: 9041, venus_level: 2 },
            { chara_id: 9042, venus_level: 1 }
          ],
          venus_spirit_active_effect_info_array: [{ chara_id: 9041 }]
        }
      }
    };

    const model = buildLiveCareerViewModel({
      turn: null,
      packet: gmPacket,
      catalog: makeTestCatalog()
    });
    expect(model?.scenarioTracker).toMatchObject({
      kind: 'grand_masters',
      goddessLevels: { red: 3, blue: 2, yellow: 1 },
      activeEffectLabel: 'Godolphin Wisdom Active'
    });
    if (model?.scenarioTracker?.kind === 'grand_masters') {
      expect(model.scenarioTracker.fragments.slice(0, 4).map((f) => f.color)).toEqual([
        'red',
        'blue',
        'yellow',
        'empty'
      ]);
    }
    expect(model?.facilities[0]?.totalBondGain).toBe(7 + 5 + 7 + 5);
  });

  it('ignores non-deck scenario NPCs for useful bond, computes energyRatio, and prefers newer career.packet over stale training.turn', () => {
    const catalog = makeTestCatalog();
    const realTurn: LiveTrainingTurnPayload = {
      capture_id: 'real-turn-5',
      turn: 5,
      month: 2,
      card_id: 100601,
      scenario_id: 1,
      stats: [243, 146, 162, 198, 102],
      stat_caps: [1429, 1416, 1413, 1400, 1400],
      energy: 81,
      max_energy: 100,
      mood: 5,
      skill_points: 141,
      fans: 1,
      win_count: 0,
      total_races: 0,
      star: 3,
      evaluation_value: 1079,
      conditions: [],
      aptitudes: {
        ground: [7, 6],
        distance: [3, 7, 7, 6],
        style: [2, 7, 7, 4]
      },
      scenario: null,
      bond_pressures: [],
      deck: [
        { slot: 1, support_card_id: 30028 },
        { slot: 2, support_card_id: 30019 },
        { slot: 3, support_card_id: 30016 },
        { slot: 4, support_card_id: 30037 },
        { slot: 5, support_card_id: 30010 },
        { slot: 6, support_card_id: 30024 }
      ],
      evaluations: [
        { chara_id: 1, bond: 25, training_facility: 0, story_step: 0, is_appear: true },
        { chara_id: 2, bond: 30, training_facility: 0, story_step: 0, is_appear: true }
      ],
      facilities: [
        {
          facility: 0,
          level: 1,
          fail_rate: 0,
          gains: [18, 0, 6, 0, 0],
          total_gain: 24,
          partners: [
            { chara_id: 1, bond: 25 },
            { chara_id: 2, bond: 30 },
            { chara_id: 2001, bond: 0 }
          ]
        }
      ],
      skills: [],
      reserved_races: []
    };

    const sameTurnModel = buildLiveCareerViewModel({ turn: realTurn, packet: null, catalog });
    expect(sameTurnModel).not.toBeNull();
    const speed = sameTurnModel!.facilities[0]!;
    expect(speed.usefulBondGain).toBe(14);
    expect(speed.partners.find((p) => p.id === 2001)?.name).toBe('Happy Meek');
    expect(speed.partners.find((p) => p.id === 2001)?.isSpecialNpc).toBe(true);
    expect(speed.scenarioNote).toBe('Meek');
    expect(sameTurnModel!.scenarioTracker).toMatchObject({
      kind: 'ura',
      happyMeekPresent: true
    });
    expect(speed.energyRatio).toBeCloseTo(24 / 21, 2);
    expect(sameTurnModel!.facilities[4]?.energyRatio).toBeNull();

    const sampleModel = buildLiveCareerViewModel({
      turn: SAMPLE_CAREER_TURN,
      packet: SAMPLE_CAREER_PACKET,
      catalog
    });
    expect(sampleModel?.facilities[0]?.energyRatio).toBeCloseTo(
      sampleModel!.facilities[0]!.totalCompensatedGain / 23,
      2
    );

    const newerPacket: LiveCareerPacketPayload = {
      capture_id: 'pkt-turn-6',
      turn: 6,
      card_id: 100601,
      scenario_id: 1,
      fans: 1000,
      deck_ids: [30028, 30019, 30016, 30037, 30010, 30024],
      kind: 'home',
      career_static: {},
      data: {
        chara_info: {
          speed: 280,
          stamina: 150,
          power: 170,
          guts: 200,
          wiz: 110,
          vital: 62,
          max_vital: 100,
          motivation: 5,
          skill_point: 160
        },
        home_info: { command_info_array: [] }
      }
    };
    const newerModel = buildLiveCareerViewModel({ turn: realTurn, packet: newerPacket, catalog });
    expect(newerModel?.turn).toBe(6);
    expect(newerModel?.stats[0]).toBe(280);
    expect(newerModel?.skillPoints).toBe(160);
  });
});

describe('career-planner UmaLadder calculations', () => {
  it('computes exact Uma Musume 5-stat rating scores, next-rank gaps, and split-1200 overcap bars', () => {
    expect(statRatingScore(0)).toBe(0);
    expect(statRatingScore(1200)).toBe(3841);
    expect(statRatingScore(1600)).toBeGreaterThan(statRatingScore(1200));
    expect(computeBaseStatRating([1200, 1200, 1200, 1200, 1200])).toBe(3841 * 5);

    const progress = nextRankProgress(19205);
    expect(progress.currentRank.label).toBe('SS+');
    expect(progress.nextRankLabel).toBe('UG0');
    expect(progress.pointsToNext).toBe(19600 - 19205);
    expect(progress.progressPct).toBeGreaterThanOrEqual(0);
    expect(progress.progressPct).toBeLessThanOrEqual(100);

    const ultraProgress = nextRankProgress(19650);
    expect(ultraProgress.currentRank.label).toBe('UG0');
    expect(ultraProgress.nextRankLabel).toBe('UG1');
    expect(ultraProgress.pointsToNext).toBe(20000 - 19650);

    const bars = buildStatBars({
      stats: [1400, 900, 1200, 600, 1000],
      statCaps: [1600, 1200, 1400, 1200, 1400],
      deltas: [25, 0, 10, -5, 15]
    });
    expect(bars[0]?.baseFillPct).toBe(100);
    expect(bars[0]?.overcapFillPct).toBe(50);
    expect(bars[0]?.overcapRatioPct).toBe(25);
    expect(bars[0]?.delta).toBe(25);
    expect(bars[1]?.overcapRatioPct).toBe(0);
  });

  it('solves 0/1 SP knapsack across strategies, Fast Learner discounts, Lock/Skip overrides, and SP-bank fallback', () => {
    expect(discountedSkillCost(180, 3, false)).toBe(126);
    expect(discountedSkillCost(180, 3, true)).toBe(108);

    const emptyFallback = solveSpKnapsack({
      budget: 200,
      floorScore: 1000,
      hasFastLearner: false,
      aptitudes: null,
      hints: [],
      strategy: 'rating',
      sortBy: 'efficiency'
    });
    expect(emptyFallback.estimatedFromBank).toBe(true);
    expect(emptyFallback.ceilingScore).toBe(1440);

    const hints = [
      {
        skillId: 1,
        name: 'Gold Mile Boost',
        hintLevel: 2,
        rarity: 'gold' as const,
        skillData: {
          skill_id: 1,
          name: 'Gold Mile Boost',
          rarity: 2,
          icon: '',
          baseCost: 200,
          description: 'Mile race boost'
        }
      },
      {
        skillId: 2,
        name: 'Sprint Cheap Skill',
        hintLevel: 5,
        rarity: 'normal' as const,
        skillData: {
          skill_id: 2,
          name: 'Sprint Cheap Skill',
          rarity: 1,
          icon: '',
          baseCost: 120,
          description: 'Sprint race boost'
        }
      },
      {
        skillId: 3,
        name: 'Medium Solid Skill',
        hintLevel: 3,
        rarity: 'normal' as const,
        skillData: {
          skill_id: 3,
          name: 'Medium Solid Skill',
          rarity: 1,
          icon: '',
          baseCost: 120,
          description: 'Medium race boost'
        }
      }
    ];
    const aptitudes = {
      ground: ['A', 'B'] as ['A', 'B'],
      distance: ['E', 'A', 'A', 'B'] as ['E', 'A', 'A', 'B'],
      style: ['E', 'A', 'A', 'C'] as ['E', 'A', 'A', 'C']
    };

    const goldPlan = solveSpKnapsack({
      budget: 180,
      floorScore: 10000,
      hasFastLearner: false,
      aptitudes,
      hints,
      strategy: 'gold',
      sortBy: 'efficiency'
    });
    expect(goldPlan.estimatedFromBank).toBe(false);
    expect(goldPlan.rows.find((r) => r.skillId === 1)?.recommended).toBe(true);
    expect(goldPlan.spentSp).toBeLessThanOrEqual(180);

    const skippedGold = solveSpKnapsack({
      budget: 180,
      floorScore: 10000,
      hasFastLearner: false,
      aptitudes,
      hints,
      strategy: 'gold',
      sortBy: 'efficiency',
      avoidedIds: new Set([1]),
      lockedIds: new Set([3])
    });
    expect(skippedGold.rows.find((r) => r.skillId === 1)?.recommended).toBe(false);
    expect(skippedGold.rows.find((r) => r.skillId === 3)?.recommended).toBe(true);
    expect(skippedGold.rows.find((r) => r.skillId === 3)?.locked).toBe(true);
  });

  it('produces Grandmasters golden-rule and fan-gate advisories', () => {
    const advisories = computeScenarioAdvisories({
      turn: 74,
      energy: 80,
      maxEnergy: 100,
      mood: 5,
      scenarioTracker: {
        kind: 'grand_masters',
        readyToAbsorb: false,
        unresolvedSlots: 0,
        fragments: [
          { index: 0, color: 'red', label: 'Red' },
          { index: 1, color: 'blue', label: 'Blue' },
          { index: 2, color: 'red', label: 'Red' },
          { index: 3, color: 'blue', label: 'Blue' },
          { index: 4, color: 'empty', label: 'Empty' },
          { index: 5, color: 'empty', label: 'Empty' },
          { index: 6, color: 'empty', label: 'Empty' },
          { index: 7, color: 'empty', label: 'Empty' }
        ],
        goddessLevels: { red: 2, blue: 2, yellow: 1 },
        activeEffectLabel: 'Godolphin Wisdom Active'
      },
      nextRaceFanDeficit: 5000,
      nextRaceTurnsUntil: 3,
      hasFastLearner: true,
      hasCharming: false
    });
    expect(advisories.some((a) => a.text.includes('Fan gate'))).toBe(true);
    expect(advisories.some((a) => a.text.includes('Slot 5 next'))).toBe(true);
    expect(advisories.some((a) => a.text.includes('Red (+50 energy'))).toBe(true);
  });

  it('builds scenario milestones and turn-by-turn log entries with stat, SP, and fan deltas', () => {
    const catalog = makeTestCatalog();
    const model = buildLiveCareerViewModel({
      turn: SAMPLE_CAREER_TURN,
      packet: SAMPLE_CAREER_PACKET,
      catalog,
      turnHistory: [
        {
          turn: 10,
          cardId: SAMPLE_CAREER_TURN.card_id,
          scenarioId: SAMPLE_CAREER_TURN.scenario_id,
          stats: [400, 350, 380, 300, 320],
          skillPoints: 120,
          energy: 80,
          mood: 4,
          fans: 2500,
          evaluationValue: 2000,
          timestamp: '2026-12-05T10:00:00Z',
          skillIds: [100011]
        },
        {
          turn: 11,
          cardId: SAMPLE_CAREER_TURN.card_id,
          scenarioId: SAMPLE_CAREER_TURN.scenario_id,
          stats: [422, 350, 392, 300, 320],
          skillPoints: 132,
          energy: 59,
          mood: 5,
          fans: 2500,
          evaluationValue: 2200,
          timestamp: '2026-12-05T10:01:00Z',
          skillIds: [100011, 200332],
          eventStoryIds: [801001001]
        }
      ]
    });

    expect(model).not.toBeNull();
    expect(model!.milestones.some((m) => m.turn === 37 && m.kind === 'summer')).toBe(true);
    expect(model!.milestones.some((m) => m.turn === 61 && m.kind === 'summer')).toBe(true);
    expect(model!.turnLog).toHaveLength(2);
    expect(model!.turnLog[0]).toMatchObject({
      turn: 11,
      statDeltas: [22, 0, 12, 0, 0],
      spDelta: 12,
      energyDelta: -21,
      gainedSkills: ['Corner Adept']
    });
  });

  it('prefers exact master.mdb gradeValue and condition aptitude match inside SP knapsack', () => {
    const plan = solveSpKnapsack({
      budget: 200,
      floorScore: 1000,
      hasFastLearner: false,
      aptitudes: {
        distance: ['E', 'A', 'A', 'B'],
        style: ['F', 'A', 'A', 'D'],
        ground: ['A', 'B']
      },
      hints: [
        {
          skillId: 200131,
          name: 'Standard Distance ○',
          hintLevel: 0,
          rarity: 'normal',
          skillData: {
            skill_id: 200131,
            name: 'Standard Distance ○',
            rarity: 1,
            icon: 'utx_ico_skill_10011',
            baseCost: 90,
            gradeValue: 174
          }
        },
        {
          skillId: 200999,
          name: 'Mile Specialist',
          hintLevel: 0,
          rarity: 'normal',
          skillData: {
            skill_id: 200999,
            name: 'Mile Specialist',
            rarity: 1,
            icon: 'utx_ico_skill_20011',
            baseCost: 90,
            gradeValue: 217,
            conditions: 'mile pace'
          }
        }
      ],
      strategy: 'rating',
      sortBy: 'efficiency'
    });

    const green = plan.rows.find((r) => r.skillId === 200131)!;
    const mile = plan.rows.find((r) => r.skillId === 200999)!;
    expect(green.ratingPoints).toBe(174);
    expect(mile.aptitudeMatch).toBe('match');
    expect(mile.ratingPoints).toBe(Math.round(217 * 1.1 * 1.1));
  });

  it('never recommends negative purple skills and avoids prose false-positives on universal skills', () => {
    const plan = solveSpKnapsack({
      budget: 500,
      floorScore: 1000,
      hasFastLearner: true,
      aptitudes: {
        distance: ['E', 'A', 'A', 'B'],
        style: ['F', 'A', 'A', 'D'],
        ground: ['A', 'B']
      },
      hints: [
        {
          skillId: 200053,
          name: 'Hanshin Racecourse ×',
          hintLevel: 5,
          rarity: 'normal',
          skillData: {
            skill_id: 200053,
            name: 'Hanshin Racecourse ×',
            rarity: 1,
            icon: 'utx_ico_skill_10014',
            baseCost: 50,
            gradeValue: -129,
            conditions: ''
          }
        },
        {
          skillId: 200301,
          name: 'Long Shot ◎',
          hintLevel: 0,
          rarity: 'normal',
          skillData: {
            skill_id: 200301,
            name: 'Long Shot ◎',
            rarity: 1,
            icon: 'utx_ico_skill_10011',
            baseCost: 110,
            gradeValue: 174,
            description: 'Increase performance when 4th favorite or below.'
          }
        },
        {
          skillId: 200501,
          name: 'Lane Legerdemain',
          hintLevel: 0,
          rarity: 'gold',
          skillData: {
            skill_id: 200501,
            name: 'Lane Legerdemain',
            rarity: 2,
            icon: 'utx_ico_skill_20042',
            baseCost: 160,
            gradeValue: 334,
            description: 'Increase navigation late-race.'
          }
        },
        {
          skillId: 200531,
          name: 'Taking the Lead',
          hintLevel: 0,
          rarity: 'gold',
          skillData: {
            skill_id: 200531,
            name: 'Taking the Lead',
            rarity: 2,
            icon: 'utx_ico_skill_20052',
            baseCost: 160,
            gradeValue: 334,
            description: 'Increase ability to go to the front early-race. (Front Runner)'
          }
        }
      ],
      strategy: 'rating',
      sortBy: 'efficiency'
    });

    const debuff = plan.rows.find((r) => r.skillId === 200053)!;
    expect(debuff.ratingPoints).toBe(-129);
    expect(debuff.recommended).toBe(false);
    expect(debuff.sparkChancePct).toBeNull();

    // Long Shot and Lane Legerdemain must stay neutral (1.0x), not match "long" or "late"
    expect(plan.rows.find((r) => r.skillId === 200301)?.ratingPoints).toBe(174);
    expect(plan.rows.find((r) => r.skillId === 200301)?.aptitudeMatch).toBe('neutral');
    expect(plan.rows.find((r) => r.skillId === 200501)?.ratingPoints).toBe(334);
    expect(plan.rows.find((r) => r.skillId === 200501)?.aptitudeMatch).toBe('neutral');

    // Explicit "(Front Runner)" tag still matches Front Runner = F (0.8x mismatch)
    expect(plan.rows.find((r) => r.skillId === 200531)?.aptitudeMatch).toBe('mismatch');
    expect(plan.rows.find((r) => r.skillId === 200531)?.ratingPoints).toBe(Math.round(334 * 0.8));
  });

  it('filters absent 0-bond special NPCs from deckPartners and deduplicates unmapped UAF commands', () => {
    const catalog = makeTestCatalog();
    const uafWithNoise: LiveCareerPacketPayload = {
      capture_id: 'uaf-noise',
      turn: 12,
      card_id: 100601,
      scenario_id: 7,
      fans: 5000,
      deck_ids: [30028, 30025, 30016, 30005, 30010, 30054],
      kind: 'home',
      career_static: {},
      data: {
        chara_info: {
          speed: 300,
          stamina: 250,
          power: 280,
          guts: 200,
          wiz: 260,
          vital: 70,
          max_vital: 100,
          motivation: 4,
          skill_point: 100,
          evaluation_info_array: [
            { training_partner_id: 101, evaluation: 0 },
            { training_partner_id: 102, evaluation: 15 },
            { training_partner_id: 106, evaluation: 0 }
          ]
        },
        sport_data_set: {
          training_array: [
            { command_id: 2101, sport_rank: 15 },
            { command_id: 2101, sport_rank: 20 },
            { command_id: 2199, sport_rank: 5 }
          ]
        }
      }
    };

    const model = buildLiveCareerViewModel({ turn: null, packet: uafWithNoise, catalog });
    expect(model).not.toBeNull();
    const npcs = model!.deckPartners.filter((p) => p.isSpecialNpc);
    expect(npcs.map((n) => n.charaId)).toEqual([102]);
    expect(model!.scenarioTracker?.kind).toBe('uaf');
    if (model!.scenarioTracker?.kind === 'uaf') {
      expect(model!.scenarioTracker.sports).toEqual([
        { color: 'blue', facilityIndex: 0, rank: 20 }
      ]);
    }
  });

  it('resolves non-standard skill tip IDs via master skillsByGroup without returning debuffs', () => {
    const skillsByGroup = new Map<string, number[]>([
      ['20006:2', [200064]],
      ['20096:2', [200963]],
      ['20234:1', [202343, 202342]]
    ]);
    const emptySkills = new Map<number, SkillData>();

    expect(
      resolveSkillTipId(
        { skillId: null, groupId: 20006, rarity: 2, level: 2 },
        emptySkills,
        new Set(),
        skillsByGroup
      )
    ).toBe(200064);
    expect(
      resolveSkillTipId(
        { skillId: null, groupId: 20096, rarity: 2, level: 1 },
        emptySkills,
        new Set(),
        skillsByGroup
      )
    ).toBe(200963);
    expect(
      resolveSkillTipId(
        { skillId: null, groupId: 20234, rarity: 1, level: 1 },
        emptySkills,
        new Set(),
        skillsByGroup
      )
    ).toBe(202343);
    expect(
      resolveSkillTipId(
        { skillId: null, groupId: 20234, rarity: 1, level: 2 },
        emptySkills,
        new Set([202343]),
        skillsByGroup
      )
    ).toBe(202342);
  });

  it('wires cached local NPC portraits and Grandmasters venus sprites only when indexed', () => {
    const baseCatalog = makeTestCatalog();
    const uncachedCatalog = {
      ...baseCatalog,
      companionHttpOrigin: 'http://127.0.0.1:42420',
      cachedCharaAssets: new Set<number>(),
      cachedVenusAssets: new Set<string>()
    };
    const cachedCatalog = {
      ...baseCatalog,
      companionHttpOrigin: 'http://127.0.0.1:42420',
      cachedCharaAssets: new Set<number>([2001, 9003, 9002]),
      cachedVenusAssets: new Set<string>(['fragment_1', 'fragment_10', 'venus_level_9040'])
    };

    expect(resolveNpcInfo(2001, 1, uncachedCatalog)?.image).toContain(
      '/art/characters/2001/icon.webp'
    );
    expect(resolveNpcInfo(103, 1, uncachedCatalog)?.image).toContain(
      '/art/characters/9003/icon.webp'
    );
    expect(resolveNpcInfo(102, 1, uncachedCatalog)?.image).toContain(
      '/art/characters/9002/icon.webp'
    );
    expect(resolveNpcInfo(101, 1, uncachedCatalog)?.image).toContain(
      '/art/characters/9001/icon.webp'
    );
    expect(resolveNpcInfo(102, 1, uncachedCatalog)?.image).not.toContain('support-cards');
    expect(resolveNpcInfo(2001, 1, uncachedCatalog)?.image).not.toContain('support-cards');
    expect(resolveNpcInfo(2001, 1, cachedCatalog)?.image).toBe(
      'http://127.0.0.1:42420/api/assets/chara/2001'
    );
    expect(resolveNpcInfo(103, 1, cachedCatalog)?.image).toBe(
      'http://127.0.0.1:42420/api/assets/chara/9003'
    );
    expect(resolveNpcInfo(102, 1, cachedCatalog)?.image).toBe(
      'http://127.0.0.1:42420/api/assets/chara/9002'
    );

    const gmTurn: LiveTrainingTurnPayload = {
      ...SAMPLE_CAREER_TURN,
      scenario_id: 5,
      scenario: {
        id: 5,
        state: {
          type: 'grand_masters',
          ready_to_absorb: false,
          unresolved_slots: 0,
          goddess_levels: [2, 1, 3],
          observed_slots: [
            { spirit_num: 0, spirit_id: 1, effect_group_id: 10 },
            { spirit_num: 1, spirit_id: 10, effect_group_id: 11 },
            { spirit_num: 2, spirit_id: 18, effect_group_id: 12 }
          ]
        }
      }
    };

    const uncachedGm = buildLiveCareerViewModel({
      turn: gmTurn,
      packet: null,
      catalog: uncachedCatalog
    });
    expect(uncachedGm?.scenarioTracker?.kind).toBe('grand_masters');
    if (uncachedGm?.scenarioTracker?.kind === 'grand_masters') {
      expect(uncachedGm.scenarioTracker.fragments[0]?.image).toBeUndefined();
      expect(uncachedGm.scenarioTracker.goddessImages).toBeUndefined();
      expect(uncachedGm.scenarioTracker.goddessLevels).toEqual({ red: 2, blue: 1, yellow: 3 });
    }

    const cachedGm = buildLiveCareerViewModel({
      turn: gmTurn,
      packet: null,
      catalog: cachedCatalog
    });
    expect(cachedGm?.scenarioTracker?.kind).toBe('grand_masters');
    if (cachedGm?.scenarioTracker?.kind === 'grand_masters') {
      expect(cachedGm.scenarioTracker.fragments[0]).toMatchObject({
        color: 'red',
        spiritId: 1,
        spriteKey: 'fragment_1',
        image: 'http://127.0.0.1:42420/api/assets/venus/fragment_1'
      });
      expect(cachedGm.scenarioTracker.fragments[1]?.image).toBe(
        'http://127.0.0.1:42420/api/assets/venus/fragment_10'
      );
      expect(cachedGm.scenarioTracker.fragments[2]?.image).toBeUndefined();
      expect(cachedGm.scenarioTracker.goddessImages?.red).toBe(
        'http://127.0.0.1:42420/api/assets/venus/venus_level_9040'
      );
      expect(cachedGm.scenarioTracker.goddessImages?.blue).toBeUndefined();
    }

    const iconPreferredCatalog = {
      ...cachedCatalog,
      cachedVenusAssets: new Set<string>(['fragment_10', 'venus_icon_9040', 'venus_level_9040'])
    };
    const nonZeroFirstTurn: LiveTrainingTurnPayload = {
      ...gmTurn,
      scenario: {
        id: 5,
        state: {
          type: 'grand_masters',
          ready_to_absorb: false,
          unresolved_slots: 0,
          goddess_levels: [2, 1, 3],
          observed_slots: [{ spirit_num: 1, spirit_id: 10, effect_group_id: 11 }]
        }
      }
    };
    const sparseGm = buildLiveCareerViewModel({
      turn: nonZeroFirstTurn,
      packet: null,
      catalog: iconPreferredCatalog
    });
    expect(sparseGm?.scenarioTracker?.kind).toBe('grand_masters');
    if (sparseGm?.scenarioTracker?.kind === 'grand_masters') {
      expect(sparseGm.scenarioTracker.fragments[0]?.color).toBe('empty');
      expect(sparseGm.scenarioTracker.fragments[1]).toMatchObject({
        index: 1,
        color: 'blue',
        spiritId: 10,
        image: 'http://127.0.0.1:42420/api/assets/venus/fragment_10'
      });
      expect(sparseGm.scenarioTracker.goddessImages?.red).toBe(
        'http://127.0.0.1:42420/api/assets/venus/venus_icon_9040'
      );
    }
  });

  it('populates trainee career goals into both timeline milestones and schedule countdown (with master.mdb priority)', () => {
    const baseCatalog = makeTestCatalog();
    const oguriTurn7: LiveTrainingTurnPayload = {
      ...SAMPLE_CAREER_TURN,
      turn: 7,
      card_id: 100601,
      scenario_id: 1,
      fans: 1,
      reserved_races: []
    };

    const fallbackModel = buildLiveCareerViewModel({
      turn: oguriTurn7,
      packet: null,
      catalog: baseCatalog
    });
    expect(fallbackModel).not.toBeNull();
    const goalMilestones = fallbackModel!.milestones.filter(
      (m) => m.kind === 'debut' || m.kind === 'goal'
    );
    expect(goalMilestones.map((m) => [m.turn, m.label])).toEqual([
      [12, 'Junior Make Debut'],
      [33, 'NHK Mile Cup'],
      [46, 'Mile Championship'],
      [48, 'Arima Kinen'],
      [68, 'Tenno Sho (Autumn)'],
      [72, 'Arima Kinen']
    ]);
    expect(
      fallbackModel!.scheduledRaces.slice(0, 3).map((r) => [r.turn, r.badge.name, r.isGoal])
    ).toEqual([
      [12, 'Junior Make Debut', true],
      [33, 'NHK Mile Cup', true],
      [46, 'Mile Championship', true]
    ]);
    expect(fallbackModel!.scenarioTracker).toMatchObject({
      kind: 'ura',
      completedGoals: 0,
      totalGoals: 6
    });

    const masterRoutes = new Map([
      [
        1006,
        [
          {
            turn: 12,
            scenarioGroupId: 0,
            conditionType: 1,
            conditionId: 1001,
            value1: 0,
            value2: 0,
            raceName: 'Junior Make Debut',
            grade: 700,
            thumbnailId: null
          },
          {
            turn: 24,
            scenarioGroupId: 0,
            conditionType: 3,
            conditionId: 0,
            value1: 3000,
            value2: 0,
            raceName: null,
            grade: null,
            thumbnailId: null
          },
          {
            turn: 33,
            scenarioGroupId: 0,
            conditionType: 1,
            conditionId: 2001,
            value1: 5,
            value2: 0,
            raceName: 'NHK Mile Cup',
            grade: 100,
            thumbnailId: 1001
          }
        ]
      ]
    ]);
    const masterModel = buildLiveCareerViewModel({
      turn: oguriTurn7,
      packet: null,
      catalog: { ...baseCatalog, routes: masterRoutes }
    });
    expect(masterModel!.milestones.some((m) => m.kind === 'fans' && m.fanDeficit === 2999)).toBe(
      true
    );
    expect(
      masterModel!.scheduledRaces.map((r) => [r.turn, r.goalRequirement, r.fanDeficit])
    ).toEqual([
      [12, 'Run', 0],
      [24, '3,000 fans', 2999],
      [33, 'Top 5', 0]
    ]);
  });

  it('evaluates live mid-run luck/pace against empirical benchmarks and synthetic fallbacks', () => {
    expect(judgeLiveRunPace({ turn: 0, maxTurns: 78, totalStats: 1200, scenarioId: 1 })).toBeNull();
    expect(judgeLiveRunPace({ turn: 10, maxTurns: 78, totalStats: 0, scenarioId: 1 })).toBeNull();

    const syntheticEarlyNormal = judgeLiveRunPace({
      turn: 7,
      maxTurns: 78,
      totalStats: 923,
      scenarioId: 1
    });
    expect(syntheticEarlyNormal).not.toBeNull();
    expect(syntheticEarlyNormal!.parsePct).toBeGreaterThanOrEqual(40);
    expect(syntheticEarlyNormal!.parsePct).toBeLessThanOrEqual(80);
    expect(syntheticEarlyNormal!.verdict).not.toBe('God Roll');

    const syntheticHigh = judgeLiveRunPace({
      turn: 36,
      maxTurns: 78,
      totalStats: 2800,
      scenarioId: 1
    });
    expect(syntheticHigh).not.toBeNull();
    expect(syntheticHigh!.parsePct).toBeGreaterThanOrEqual(90);
    expect(syntheticHigh!.deltaVsMedian).toBeGreaterThan(0);
    expect(syntheticHigh!.detail).not.toContain('—');

    const syntheticLow = judgeLiveRunPace({
      turn: 36,
      maxTurns: 78,
      totalStats: 900,
      scenarioId: 1
    });
    expect(syntheticLow).not.toBeNull();
    expect(syntheticLow!.parsePct).toBeLessThanOrEqual(25);
    expect(syntheticLow!.verdict).toBe('Lowroll');

    const empirical = judgeLiveRunPace({
      turn: 30,
      maxTurns: 72,
      totalStats: 2620,
      scenarioId: 5,
      scenarioBenchmark: {
        scenario_id: 5,
        sample_runs: 500,
        turn_log_runs: 320,
        score_percentiles: {
          p10: 15000,
          p25: 17000,
          p50: 19000,
          p75: 21000,
          p90: 23000,
          p95: 24000,
          p99: 25000
        },
        stat_sum_percentiles: {
          p10: 3400,
          p25: 3800,
          p50: 4200,
          p75: 4600,
          p90: 5000,
          p95: 5200,
          p99: 5400
        },
        phase_benchmarks: [],
        turn_curves: [
          {
            turn: 30,
            sample_count: 320,
            stat_sum: {
              p10: 1500,
              p25: 1700,
              p50: 2000,
              p75: 2250,
              p90: 2500,
              p95: 2600,
              p99: 2700
            },
            score: { p10: 5000, p25: 6000, p50: 7000, p75: 8000, p90: 9000, p95: 9500, p99: 10000 },
            stats_p50: [500, 350, 450, 300, 400],
            stats_p90: [620, 420, 560, 380, 520],
            sp_p50: 800,
            sp_p90: 1100,
            fans_p50: 30000,
            orange_bonds_p50: 3
          }
        ]
      }
    });
    expect(empirical).not.toBeNull();
    expect(empirical!.parsePct).toBeGreaterThanOrEqual(95);
    expect(empirical!.sampleRuns).toBe(320);
    expect(empirical!.medianStatsAtTurn).toBe(2000);
    expect(empirical!.p90StatsAtTurn).toBe(2500);
  });

  it('uses NPC character icons instead of support card art and computes per-partner bond increases', () => {
    const catalog = makeTestCatalog();
    const meek = resolveNpcInfo(2001, 1, catalog);
    expect(meek).not.toBeNull();
    expect(meek!.name).toBe('Happy Meek');
    expect(meek!.image).toContain('/art/characters/2001/icon.webp');
    expect(meek!.image).not.toContain('support-cards');

    const akikawa = resolveNpcInfo(102, 1, catalog);
    expect(akikawa).not.toBeNull();
    expect(akikawa!.isAkikawa).toBe(true);
    expect(akikawa!.image).toContain('/art/characters/9002/icon.webp');

    const model = buildLiveCareerViewModel({
      turn: {
        ...SAMPLE_CAREER_TURN,
        conditions: [8],
        evaluations: [
          { chara_id: 30028, bond: 74, story_step: 1, is_appear: true },
          { chara_id: 30025, bond: 88, story_step: 2, is_appear: true },
          { chara_id: 9002, bond: 55, story_step: 1, is_appear: true }
        ],
        facilities: [
          {
            facility: 0,
            level: 3,
            gains: [30, 0, 12, 0, 0],
            total_gain: 42,
            fail_rate: 0,
            partners: [
              { chara_id: 30028, bond: 74 },
              { chara_id: 30025, bond: 88 },
              { chara_id: 9002, bond: 55 }
            ]
          }
        ]
      },
      packet: null,
      catalog
    });

    expect(model).not.toBeNull();
    const speedCol = model!.facilities.find((f) => f.facilityIndex === 0);
    expect(speedCol).toBeDefined();
    const kitasanPartner = speedCol!.partners.find((p) => p.name === 'Kitasan Black');
    expect(kitasanPartner?.bondGain).toBe(9);
    expect(kitasanPartner?.usefulBondGain).toBe(6);
    expect(kitasanPartner?.reachesCutoff).toBe(true);
    expect(kitasanPartner?.unlocksRainbow).toBe(true);
    expect(kitasanPartner?.isRainbowReady).toBe(false);

    const kitasanDeck = model!.deckPartners.find((p) => p.name === 'Kitasan Black');
    expect(kitasanDeck?.trainingBondGain).toBe(9);
    expect(kitasanDeck?.reachesCutoff).toBe(true);
    expect(kitasanDeck?.unlocksRainbow).toBe(true);

    const akikawaDeck = model!.deckPartners.find((p) => p.name === 'Director Akikawa');
    expect(akikawaDeck?.isSpecialNpc).toBe(true);
    // Charming boosts support cards (+2) while Director Akikawa uses Hot Topic, so base +7 applies here.
    expect(akikawaDeck?.trainingBondGain).toBe(7);
    expect(akikawaDeck?.reachesCutoff).toBe(true);
    expect(akikawaDeck?.unlocksRainbow).toBe(false);
  });

  it('tracks facility trainings remaining until level-up cleanly per scenario and ignores Summer Camp 601-605 overrides', () => {
    const mkHist = (
      turn: number,
      stats: [number, number, number, number, number],
      levels: [number, number, number, number, number],
      fans = 1000
    ) => ({
      turn,
      cardId: 100601,
      scenarioId: 1,
      stats,
      energy: 80,
      skillPoints: 100,
      fans,
      mood: 4,
      evaluationValue: null,
      facilityLevels: levels,
      timestamp: '2026-12-06T00:00:00Z'
    });

    // Full run from Turn 1: 3 Speed trainings (SPD+PWR), 1 Race, then Lv.5 Wit -> exact countdowns
    const history = [
      mkHist(1, [150, 150, 150, 150, 150], [1, 1, 1, 1, 5]),
      mkHist(2, [172, 150, 160, 150, 150], [1, 1, 1, 1, 5]), // Speed #1
      mkHist(3, [194, 150, 170, 150, 150], [1, 1, 1, 1, 5]), // Speed #2
      mkHist(4, [218, 150, 181, 150, 150], [1, 1, 1, 1, 5]), // Speed #3
      mkHist(5, [225, 157, 188, 157, 157], [1, 1, 1, 1, 5], 5000) // Race (ignored)
    ];

    const prog = estimateFacilityUpgradeProgress({
      scenarioId: 1,
      turn: 5,
      cardId: 100601,
      currentLevels: [1, 1, 1, 1, 5],
      turnHistory: history
    });
    expect(prog[0]).toEqual({ trainingsToNextLevel: 1, exact: true });
    expect(prog[1]).toEqual({ trainingsToNextLevel: 4, exact: true });
    expect(prog[4]).toEqual({ trainingsToNextLevel: 0, exact: true });

    // Mid-run attachment (starts at Turn 12): returns null for unobserved facilities and upper bound (exact: false) for observed
    const midRun = estimateFacilityUpgradeProgress({
      scenarioId: 1,
      turn: 14,
      cardId: 100601,
      currentLevels: [2, 1, 1, 1, 1],
      turnHistory: [
        mkHist(12, [400, 200, 300, 200, 200], [2, 1, 1, 1, 1]),
        mkHist(13, [425, 200, 312, 200, 200], [2, 1, 1, 1, 1]), // Speed +1
        mkHist(14, [450, 200, 324, 200, 200], [2, 1, 1, 1, 1]) // Speed +2
      ]
    });
    expect(midRun[0]).toEqual({ trainingsToNextLevel: 2, exact: false });
    expect(midRun[1]).toEqual({ trainingsToNextLevel: null, exact: false });

    // Non-click-upgrade scenarios (Unity Cup 2, UAF 7) do not fabricate countdowns
    const unity = estimateFacilityUpgradeProgress({
      scenarioId: 2,
      turn: 5,
      cardId: 100601,
      currentLevels: [2, 2, 2, 2, 2],
      turnHistory: history.map((h) => ({ ...h, scenarioId: 2 }))
    });
    expect(unity.every((p) => p.trainingsToNextLevel === null)).toBe(true);

    // Base training_level_info_array ignores Summer Camp 601..605 Lv.5 overrides on non-summer turns
    const summerOverridePacket: LiveCareerPacketPayload = {
      capture_id: 'lvl-check-1',
      turn: 7,
      card_id: 100601,
      scenario_id: 1,
      fans: 1,
      deck_ids: [30028, 30019, 30016, 30037, 30010, 30024],
      kind: 'home',
      career_static: {},
      data: {
        chara_info: {
          speed: 279,
          stamina: 161,
          power: 174,
          guts: 207,
          wiz: 102,
          vital: 41,
          max_vital: 100,
          motivation: 5,
          skill_point: 157,
          training_level_info_array: [
            { command_id: 101, level: 1 },
            { command_id: 102, level: 1 },
            { command_id: 103, level: 1 },
            { command_id: 105, level: 1 },
            { command_id: 106, level: 1 },
            { command_id: 601, level: 5 },
            { command_id: 602, level: 5 },
            { command_id: 603, level: 5 },
            { command_id: 604, level: 5 },
            { command_id: 605, level: 5 }
          ]
        },
        home_info: {
          command_info_array: [
            {
              command_id: 101,
              failure_rate: 0,
              params_inc_dec_info_array: [{ target_type: 1, value: 20 }]
            }
          ]
        }
      }
    };
    const vm = buildLiveCareerViewModel({
      turn: null,
      packet: summerOverridePacket,
      catalog: makeTestCatalog()
    });
    expect(vm?.facilities[0]?.level).toBe(1);
    expect(vm?.facilities[4]?.level).toBe(1);
  });
});
