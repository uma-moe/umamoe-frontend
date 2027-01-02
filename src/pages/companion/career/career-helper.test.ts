import { assert, describe, expect, it } from 'vitest';
import type { PotentialSkills } from '@/lib/game-data/cards/potential-skills';
import type { CharacterData } from '@/lib/game-data/characters';
import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type { SupportCardData } from '@/lib/game-data/support-cards/support-card-details';
import {
  buildCodeGoal,
  decodeBuildCode,
  encodeBuildCode
} from '@/pages/simulator/setup/build/code/build-code';
import { restoreBuildSearch } from '@/pages/simulator/setup/build/build-search.svelte';
import {
  bundledGrandLiveTokenUrl,
  bundledGrandMastersFragmentUrl,
  bundledUafAtlasUrl
} from '@/components/game/scenario-atlas-assets';
import type { LiveCareerPacketPayload, LiveTrainingTurnPayload } from '../companion-live-state';
import {
  applyOvercapStatGain,
  buildStatBars,
  computeBaseStatRating,
  computeCareerEndingBonusEstimate,
  computeScenarioAdvisories,
  discountedSkillCost,
  judgeLiveRunPace,
  nextRankProgress,
  safeStatCeiling,
  solveSpKnapsack,
  statRatingScore
} from './career-planner';
import {
  computeSparkRerollOdds,
  SAMPLE_CAREER_FACTORS,
  SAMPLE_FACTORS_CATALOG
} from './career-sparks';
import {
  analyzeEventChoicesForCareer,
  buildPreviewSpPlan,
  SAMPLE_LIVE_EVENT_EFFECTS
} from './career-events';
import {
  extractExplorerSkillPoints,
  resolveCareerExplorerSelection
} from './career-skill-explorer';
import {
  buildCareerBuildCodePayload,
  buildCareerCmMetaUrl,
  buildCareerSimulatorHandoff,
  buildGameToraEventHelperUrl,
  buildLiveCareerViewModel,
  calculatePartnerBondGain,
  compensateOvercap,
  computeAkikawaFanFest,
  computeGrandMastersDuel,
  computeRunCounters,
  decodeConditions,
  chainStepFromStory,
  eventNames,
  fillGaps,
  estimateFacilityUpgradeProgress,
  formatCareerCalendar,
  resolveNpcInfo,
  resolveSkillTipId,
  SAMPLE_CAREER_PACKET,
  SAMPLE_CAREER_TURN,
  usefulBondCutoff,
  type CareerGameCatalog,
  type LiveCareerViewModel
} from './career-helper';
import { buildAceSkillOffers } from './career-end-ace-offers';
import { planParentSkillBuys } from './career-end-planner';
import { GENERAL_SPARK_PRESET } from './spark-presets';

function grandMastersActionShards(commands: ReadonlyArray<Record<string, unknown>>) {
  const model = buildLiveCareerViewModel({
    turn: SAMPLE_CAREER_TURN,
    packet: {
      ...SAMPLE_CAREER_PACKET,
      data: {
        ...SAMPLE_CAREER_PACKET.data,
        venus_data_set: { venus_chara_command_info_array: commands }
      }
    },
    catalog: makeTestCatalog()
  });
  assert(model?.scenarioTracker?.kind === 'grand_masters');

  return model.scenarioTracker.duel?.actionShards.map(({ label, color, doubled }) => ({
    label,
    color,
    doubled
  }));
}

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

  it('suggests a turn action from the best training and the trainee mood', () => {
    const greatMood = buildLiveCareerViewModel({
      turn: { ...SAMPLE_CAREER_TURN, mood: 5 },
      packet: SAMPLE_CAREER_PACKET,
      catalog: makeTestCatalog()
    });
    const goodMood = buildLiveCareerViewModel({
      turn: { ...SAMPLE_CAREER_TURN, mood: 4 },
      packet: SAMPLE_CAREER_PACKET,
      catalog: makeTestCatalog()
    });

    expect(greatMood?.turnAction).toMatchObject({ kind: 'train' });
    expect(goodMood?.turnAction).toEqual({ kind: 'rec' });
  });

  it.each([
    { turn: 36, kind: 'rec' },
    { turn: 37, kind: 'restAndRec' },
    { turn: 40, kind: 'restAndRec' },
    { turn: 41, kind: 'rec' },
    { turn: 60, kind: 'rec' },
    { turn: 61, kind: 'restAndRec' },
    { turn: 64, kind: 'restAndRec' },
    { turn: 65, kind: 'rec' }
  ])('suggests $kind for low mood on turn $turn', ({ turn, kind }) => {
    const model = buildLiveCareerViewModel({
      turn: { ...SAMPLE_CAREER_TURN, turn, mood: 4 },
      packet: null,
      catalog: makeTestCatalog()
    });

    expect(model?.turnAction?.kind).toBe(kind);
  });

  it('shows energy from a same-turn event over the training turn snapshot', () => {
    const packetAfterEvent: LiveCareerPacketPayload = {
      ...SAMPLE_CAREER_PACKET,
      event_chara_info: { vital: 89, max_vital: 110 }
    };

    const model = buildLiveCareerViewModel({
      turn: SAMPLE_CAREER_TURN,
      packet: packetAfterEvent,
      catalog: makeTestCatalog()
    });

    expect(model?.energy).toBe(89);
    expect(model?.maxEnergy).toBe(110);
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

  function makeGmHintPacket(activeWisdom: 'blue' | null): LiveCareerPacketPayload {
    return {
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
            { training_partner_id: 1, evaluation: 72 },
            { training_partner_id: 2, evaluation: 68 }
          ]
        },
        home_info: {
          command_info_array: [
            {
              command_type: 1,
              command_id: 101,
              training_partner_array: [1, 2],
              tips_event_partner_array: [1, 2],
              params_inc_dec_info_array: [
                { target_type: 1, value: 30 },
                { target_type: 10, value: -20 }
              ]
            },
            {
              command_type: 1,
              command_id: 102,
              params_inc_dec_info_array: [{ target_type: 3, value: 70 }]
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
          venus_spirit_active_effect_info_array: activeWisdom === 'blue' ? [{ chara_id: 9041 }] : []
        }
      }
    };
  }

  it('decodes real Grandmasters venus_data_set spirit_id fragments and Godolphin Blue multi-hint stacking', () => {
    const model = buildLiveCareerViewModel({
      turn: null,
      packet: makeGmHintPacket('blue'),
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

  it('credits one hint normally and ranks offers after Blue Wisdom grants both hints', () => {
    const catalog = makeTestCatalog();
    const normal = buildLiveCareerViewModel({
      turn: null,
      packet: makeGmHintPacket(null),
      catalog
    });
    const blue = buildLiveCareerViewModel({
      turn: null,
      packet: makeGmHintPacket('blue'),
      catalog
    });

    const normalSpeed = normal?.facilities[0];
    expect(normalSpeed?.totalBondGain).toBe(19);
    expect(normalSpeed?.usefulBondGain).toBe(19);
    expect(normalSpeed?.evBreakdown.breakpoints).toBe(4);
    expect(normal?.pace.recommendedFacility?.id).toBe('power');

    const speed = blue?.facilities[0];
    assert.isDefined(speed);
    expect(speed.usefulBondGain).toBe(20);
    expect(speed.evBreakdown.breakpoints).toBe(8);
    expect(speed.evBreakdown.blueBurst).toBe(58);

    const total = Object.values(speed.evBreakdown).reduce((sum, part) => sum + part, 0);
    expect(speed.evScore).toBeCloseTo(total);
    expect(blue?.facilities.filter((offer) => offer.isRecommended)).toEqual([speed]);
    expect(blue?.pace.recommendedFacility).toBe(speed);
  });

  it('does not fall back to stale pending_slots when authoritative GM packet or memory tablet slots are empty', () => {
    const stalePendingTurn: LiveTrainingTurnPayload = {
      ...SAMPLE_CAREER_TURN,
      turn: 35,
      scenario_id: 5,
      scenario: {
        id: 5,
        state: {
          type: 'grand_masters',
          ready_to_absorb: true,
          unresolved_slots: 2,
          goddess_levels: [1, 1, 2],
          observed_slots: [],
          run: {
            pending_slots: Array.from({ length: 19 }, (_, i) => ({
              color: i % 2 === 0 ? 'Red' : 'Yellow',
              training: 'Speed',
              source: 'Training',
              turn: 17 + i
            })),
            goddess_levels: [1, 1, 2]
          }
        }
      }
    };

    const emptyPacket: LiveCareerPacketPayload = {
      capture_id: 'gm-empty-t35',
      turn: 35,
      card_id: 100601,
      scenario_id: 5,
      fans: 22000,
      deck_ids: [30028, 30025],
      kind: 'home',
      career_static: {},
      data: {
        chara_info: {
          card_id: 100601,
          scenario_id: 5,
          turn: 35,
          speed: 454,
          stamina: 296,
          power: 367,
          guts: 363,
          wiz: 435
        },
        venus_data_set: {
          spirit_info_array: [],
          venus_chara_info_array: [
            { chara_id: 9040, venus_level: 1 },
            { chara_id: 9041, venus_level: 1 },
            { chara_id: 9042, venus_level: 2 }
          ],
          venus_spirit_active_effect_info_array: []
        }
      }
    };

    const withPacket = buildLiveCareerViewModel({
      turn: stalePendingTurn,
      packet: emptyPacket,
      catalog: makeTestCatalog()
    });
    expect(withPacket?.scenarioTracker?.kind).toBe('grand_masters');
    if (withPacket?.scenarioTracker?.kind === 'grand_masters') {
      expect(withPacket.scenarioTracker.fragments.every((f) => f.color === 'empty')).toBe(true);
      expect(withPacket.scenarioTracker.readyToAbsorb).toBe(false);
      expect(withPacket.scenarioTracker.activeEffectLabel).toBeNull();
      expect(withPacket.scenarioTracker.unresolvedSlots).toBe(0);
    }

    const memoryOnly = buildLiveCareerViewModel({
      turn: stalePendingTurn,
      packet: null,
      catalog: makeTestCatalog()
    });
    expect(memoryOnly?.scenarioTracker?.kind).toBe('grand_masters');
    if (memoryOnly?.scenarioTracker?.kind === 'grand_masters') {
      expect(memoryOnly.scenarioTracker.fragments.every((f) => f.color === 'empty')).toBe(true);
      expect(memoryOnly.scenarioTracker.readyToAbsorb).toBe(false);
    }

    const activeBurstPacket: LiveCareerPacketPayload = {
      ...emptyPacket,
      capture_id: 'gm-active-t34',
      turn: 34,
      data: {
        ...emptyPacket.data,
        venus_data_set: {
          spirit_info_array: Array.from({ length: 8 }, (_, idx) => ({
            spirit_num: idx + 1,
            spirit_id: idx < 4 ? 1 : 18
          })),
          venus_chara_info_array: [
            { chara_id: 9040, venus_level: 1 },
            { chara_id: 9041, venus_level: 1 },
            { chara_id: 9042, venus_level: 1 }
          ],
          venus_spirit_active_effect_info_array: [{ chara_id: 9042 }]
        }
      }
    };
    const duringBurst = buildLiveCareerViewModel({
      turn: null,
      packet: activeBurstPacket,
      catalog: makeTestCatalog()
    });
    expect(duringBurst?.scenarioTracker?.kind).toBe('grand_masters');
    if (duringBurst?.scenarioTracker?.kind === 'grand_masters') {
      expect(duringBurst.scenarioTracker.readyToAbsorb).toBe(false);
      expect(duringBurst.scenarioTracker.activeEffectLabel).toBe('Byerley Wisdom Active');
    }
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
    expect(advisories.some((a) => a.text.includes('Darley (Red)'))).toBe(true);
    expect(advisories.some((a) => a.text.includes('Godolphin Wisdom active'))).toBe(true);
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
    expect(masterModel?.milestones.find((item) => item.kind === 'fans')?.isRace).toBe(false);
    expect(masterModel?.milestones.find((item) => item.kind === 'goal')?.isRace).toBe(true);
    expect(
      masterModel!.scheduledRaces.map((r) => [r.turn, r.goalRequirement, r.fanDeficit])
    ).toEqual([
      [12, 'Run', 0],
      [24, '3,000 fans', 2999],
      [33, 'Top 5', 0]
    ]);
  });

  it('only ranks an exact live turn with a measured scenario reference', () => {
    const point = {
      turn: 30,
      runs: 320,
      stats: { anchors: [1500, 1700, 2000, 2300, 2500, 2600, 2800] },
      median: 2000,
      topTen: 2500,
      medianStats: [400, 400, 400, 400, 400],
      medianSp: 120,
      medianBonds: 3
    };
    const params = {
      turn: 30,
      totalStats: 2600,
      scenarioId: 5,
      scenarioBenchmark: {
        id: 5,
        runs: 500,
        rating: { anchors: [] },
        turns: new Map([[30, point]])
      }
    };

    const result = judgeLiveRunPace(params);

    expect(result).toMatchObject({
      parsePct: 95,
      sampleRuns: 320,
      medianStatsAtTurn: 2000,
      p90StatsAtTurn: 2500,
      deltaVsMedian: 600
    });
    expect(judgeLiveRunPace({ ...params, turn: 29 })).toBeNull();
    expect(judgeLiveRunPace({ ...params, scenarioId: 4 })).toBeNull();
    expect(judgeLiveRunPace({ ...params, scenarioBenchmark: null })).toBeNull();
    expect(judgeLiveRunPace({ ...params, totalStats: 0 })).toBeNull();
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

    const alreadyReady = speedCol?.partners.find((partner) => partner.id === 30025);
    expect(alreadyReady).toMatchObject({
      usefulBondGain: 0,
      reachesCutoff: false,
      isRainbowReady: true
    });
    expect(speedCol?.usefulBondGain).toBe(11);
    expect(speedCol?.evBreakdown.breakpoints).toBe(8);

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

  it('builds the skill plan inputs of an idle run from its skill shop data alone', () => {
    const model = buildLiveCareerViewModel({
      turn: null,
      packet: null,
      catalog: makeTestCatalog(),
      skillShopOverlay: {
        turn: 78,
        card_id: 100601,
        scenario_id: 5,
        skill_points: 3709,
        stats: [1270, 744, 787, 552, 772],
        aptitudes: { distance: [2, 5, 7, 7], style: [1, 7, 7, 5], ground: [7, 1] },
        skills: [{ skill_id: 100061, level: 4 }],
        skill_tips: [{ group_id: 20035, rarity: 1, level: 3 }]
      }
    });

    expect(model).toMatchObject({
      turn: 78,
      cardId: 100601,
      scenarioId: 5,
      skillPoints: 3709,
      stats: [1270, 744, 787, 552, 772],
      rawAptitudes: {
        distance: ['F', 'C', 'A', 'A'],
        style: ['G', 'A', 'A', 'C'],
        ground: ['A', 'G']
      }
    });
    expect(model?.learnedSkills.map((skill) => skill.skillId)).toEqual([100061]);
    expect(model?.skillHints).toHaveLength(1);
  });

  it('tracks support card chain progression from evaluations, packets, and turn history', () => {
    const baseCatalog = makeTestCatalog();
    const catalog = {
      ...baseCatalog,
      supportChains: new Map<number, number[]>([
        [30028, [830028001, 830028002, 830028003]],
        [30025, [830025001, 830025002, 830025003]]
      ])
    };
    const vm = buildLiveCareerViewModel({
      turn: SAMPLE_CAREER_TURN,
      packet: SAMPLE_CAREER_PACKET,
      catalog,
      turnHistory: [
        {
          turn: 20,
          cardId: 100601,
          scenarioId: 5,
          stats: [400, 300, 350, 220, 300],
          skillPoints: 200,
          energy: 70,
          mood: 4,
          fans: 12000,
          evaluationValue: null,
          timestamp: '2026-12-06T00:00:00Z',
          eventStoryIds: [830028001, 830028002, 830028003]
        }
      ],
      isSample: true
    });
    expect(vm).not.toBeNull();
    const deck = vm!.deckPartners.filter((p) => !p.isSpecialNpc);
    expect(deck[0]?.chainTotal).toBe(3);
    expect(deck[0]?.chainStep).toBe(3);
    expect(deck[1]?.chainStep).toBe(3);
    expect(deck[3]?.chainStep).toBe(0);
    expect(deck[3]?.chainTotal).toBeGreaterThanOrEqual(2);
  });

  it('computes Akikawa Fan Fest deficits for Turf (70k) vs Dirt (60k) and skips Project L Arc', () => {
    const turfDeficit = computeAkikawaFanFest({
      scenarioId: 5,
      turn: 36,
      bond: 54,
      fans: 48200,
      rawAptitudes: {
        ground: ['A', 'G'],
        distance: ['E', 'A', 'A', 'B'],
        style: ['D', 'A', 'A', 'D']
      }
    });
    expect(turfDeficit.applicable).toBe(true);
    expect(turfDeficit.isDirt).toBe(false);
    expect(turfDeficit.fanTarget).toBe(70000);
    expect(turfDeficit.ready).toBe(false);
    expect(turfDeficit.done).toBe(false);

    const dirtReady = computeAkikawaFanFest({
      scenarioId: 1,
      turn: 50,
      bond: 65,
      fans: 61000,
      rawAptitudes: {
        ground: ['E', 'A'],
        distance: ['E', 'A', 'A', 'B'],
        style: ['D', 'A', 'A', 'D']
      }
    });
    expect(dirtReady.isDirt).toBe(true);
    expect(dirtReady.fanTarget).toBe(60000);
    expect(dirtReady.ready).toBe(true);

    const pastFanFest = computeAkikawaFanFest({
      scenarioId: 5,
      turn: 55,
      bond: 70,
      fans: 80000,
      rawAptitudes: null
    });
    expect(pastFanFest.done).toBe(true);
    expect(pastFanFest.ready).toBe(false);

    const larc = computeAkikawaFanFest({
      scenarioId: 6,
      turn: 30,
      bond: 40,
      fans: 20000,
      rawAptitudes: null
    });
    expect(larc.applicable).toBe(false);
  });

  it('computes Grandmasters knowledge pyramid, 50/50 coin-flip ties, and turn shard simulations', () => {
    const mkSlots = (colors: Array<'red' | 'blue' | 'yellow' | 'empty'>) =>
      Array.from({ length: 8 }, (_, index) => ({
        index,
        color: colors[index] ?? ('empty' as const),
        label: `Slot ${index + 1}`
      }));

    const tie = computeGrandMastersDuel({
      fragments: mkSlots(['red', 'red', 'blue', 'blue', 'blue', 'red', 'yellow', 'yellow']),
      turn: 36
    });
    expect(tie.layer2).toEqual(['red', 'blue', 'blue', 'yellow']);
    expect(tie.layer3).toEqual(['red', 'blue']);
    expect(tie.status).toBe('coin_flip');
    expect(tie.apex).toBe('tie');
    expect(tie.goddessNotes.yellow.eliminated).toBe(true);
    expect(tie.nextRaceLabel).toBe('WBC');
    expect(tie.nextRaceTurnsUntil).toBe(12);

    const guaranteed = computeGrandMastersDuel({
      fragments: mkSlots(['blue', 'red', 'yellow', 'red', 'blue', 'empty', 'empty', 'empty']),
      turn: 24
    });
    expect(guaranteed.status).toBe('guaranteed');
    expect(guaranteed.winner).toBe('blue');
    expect(guaranteed.goddessNotes.red.eliminated).toBe(true);
    expect(guaranteed.goddessNotes.yellow.eliminated).toBe(true);
    expect(guaranteed.nextRaceLabel).toBe('Grow Up');
    expect(guaranteed.nextRaceTurnsUntil).toBe(0);

    const vm = buildLiveCareerViewModel({
      turn: SAMPLE_CAREER_TURN,
      packet: SAMPLE_CAREER_PACKET,
      catalog: makeTestCatalog(),
      isSample: true
    });
    expect(vm?.scenarioTracker?.kind).toBe('grand_masters');
    if (vm?.scenarioTracker?.kind === 'grand_masters') {
      expect(vm.scenarioTracker.duel?.turnOptions.length).toBeGreaterThanOrEqual(4);
      const spdOpt = vm.scenarioTracker.duel?.turnOptions.find((o) => o.label === 'SPD');
      expect(spdOpt?.count).toBe(2);
      expect(spdOpt?.addedColor).toBe('red');
      expect(vm.scenarioTracker.duel?.actionShards.map((s) => s.label)).toEqual([
        'Rest',
        'Rec',
        'Race'
      ]);
      const restOpt = vm.scenarioTracker.duel?.turnOptions.find((o) => o.label === 'Rest');
      expect(restOpt?.addedColor).toBe('yellow');
      expect(restOpt?.count).toBe(1);
    }
  });

  it('tracks group card outing steps, failed trainings, and at-risk (>=25%) trainings', () => {
    const counters = computeRunCounters({
      cardId: 100601,
      scenarioId: 5,
      currentTurn: 12,
      totalRaces: 0,
      currentFacilities: [],
      turnHistory: [
        {
          turn: 5,
          cardId: 100601,
          scenarioId: 5,
          stats: [200, 150, 180, 120, 140],
          skillPoints: 50,
          energy: 30,
          mood: 3,
          fans: 1000,
          evaluationValue: null,
          offeredGains: [
            [24, 0, 10, 0, 0],
            [0, 12, 0, 6, 0],
            [0, 6, 12, 0, 0],
            [4, 0, 4, 10, 0],
            [6, 0, 0, 0, 12]
          ],
          offeredFailRates: [32, 28, 25, 30, 0],
          offeredRainbowFlags: [true, false, false, false, false],
          timestamp: '2026-12-06T00:00:00Z'
        },
        {
          turn: 6,
          cardId: 100601,
          scenarioId: 5,
          stats: [224, 150, 190, 120, 140],
          skillPoints: 55,
          energy: 10,
          mood: 3,
          fans: 1000,
          evaluationValue: null,
          timestamp: '2026-12-06T00:01:00Z'
        },
        {
          turn: 7,
          cardId: 100601,
          scenarioId: 5,
          stats: [214, 150, 190, 120, 140],
          skillPoints: 55,
          energy: 10,
          mood: 2,
          fans: 1000,
          evaluationValue: null,
          timestamp: '2026-12-06T00:02:00Z'
        }
      ]
    });
    expect(counters.atRisk).toBe(1);
    expect(counters.rainbows).toBe(1);
    expect(counters.failed).toBe(1);

    const sparkOdds = computeSparkRerollOdds({
      factors: SAMPLE_CAREER_FACTORS,
      targets: { priority: 'balanced', wantedBlueStats: new Set(), wantedPinkKeys: new Set() },
      factorsCatalog: SAMPLE_FACTORS_CATALOG
    });
    expect(sparkOdds.whiteCandidateCount).toBeGreaterThan(0);
    expect(sparkOdds.whiteCountBuckets.length).toBeGreaterThanOrEqual(5);
    const pctSum = sparkOdds.whiteCountBuckets.reduce((acc, b) => acc + b.pct, 0);
    expect(pctSum).toBeGreaterThan(98);
    expect(pctSum).toBeLessThan(102);
    expect(sparkOdds.whiteCountBuckets.filter((b) => b.isOriginal).length).toBe(1);
  });

  it('computes run counters and emits zero em-dashes or middle dots in career strings', () => {
    const counters = computeRunCounters({
      cardId: 100601,
      scenarioId: 5,
      currentTurn: 10,
      totalRaces: 1,
      currentFacilities: [],
      turnHistory: [
        {
          turn: 5,
          cardId: 100601,
          scenarioId: 5,
          stats: [200, 150, 180, 120, 140],
          skillPoints: 50,
          energy: 30,
          mood: 3,
          fans: 1000,
          evaluationValue: null,
          timestamp: '2026-12-06T00:00:00Z'
        },
        {
          turn: 6,
          cardId: 100601,
          scenarioId: 5,
          stats: [200, 150, 180, 120, 140],
          skillPoints: 50,
          energy: 80,
          mood: 3,
          fans: 1000,
          evaluationValue: null,
          timestamp: '2026-12-06T00:01:00Z'
        },
        {
          turn: 7,
          cardId: 100601,
          scenarioId: 5,
          stats: [200, 150, 180, 120, 140],
          skillPoints: 50,
          energy: 95,
          mood: 4,
          fans: 1000,
          evaluationValue: null,
          timestamp: '2026-12-06T00:02:00Z'
        },
        {
          turn: 8,
          cardId: 100601,
          scenarioId: 5,
          stats: [240, 150, 192, 120, 140],
          skillPoints: 60,
          energy: 75,
          mood: 4,
          fans: 1000,
          evaluationValue: null,
          timestamp: '2026-12-06T00:03:00Z'
        }
      ]
    });
    expect(counters.rests).toBe(1);
    expect(counters.recreations).toBe(1);
    expect(counters.rainbows).toBe(1);
    expect(counters.turnsSinceRainbow).toBe(3);

    const vm = buildLiveCareerViewModel({
      turn: SAMPLE_CAREER_TURN,
      packet: SAMPLE_CAREER_PACKET,
      catalog: makeTestCatalog(),
      isSample: true
    });
    const serialized = JSON.stringify(vm);
    expect(serialized).not.toContain('—');
    expect(serialized).not.toContain('·');

    const keepOdds = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        factors: [103, 3203, 10060103, 2003303, 2001303, 1001203, 1002303, 3000103]
      },
      targets: { priority: 'balanced', wantedBlueStats: new Set(), wantedPinkKeys: new Set() },
      factorsCatalog: SAMPLE_FACTORS_CATALOG
    });
    const borderlineOdds = computeSparkRerollOdds({
      factors: {
        ...SAMPLE_CAREER_FACTORS,
        factors: [102, 3202, 10060102, 2003302]
      },
      targets: { priority: 'balanced', wantedBlueStats: new Set(), wantedPinkKeys: new Set() },
      factorsCatalog: SAMPLE_FACTORS_CATALOG
    });
    const rerollOdds = computeSparkRerollOdds({
      factors: SAMPLE_CAREER_FACTORS,
      targets: { priority: 'balanced', wantedBlueStats: new Set(), wantedPinkKeys: new Set() },
      factorsCatalog: SAMPLE_FACTORS_CATALOG
    });
    expect(keepOdds.verdict).toBe('keep');
    expect(borderlineOdds.verdict).toBe('borderline');
    expect(rerollOdds.verdict).toBe('reroll');
    for (const summary of [keepOdds.summary, borderlineOdds.summary, rerollOdds.summary]) {
      expect(summary).not.toContain('—');
      expect(summary).not.toContain('·');
      expect(summary).not.toContain(';');
    }
  });

  it('wires Grandmasters venus_chara_command_info_array spirit IDs and gates atlas URLs on cachedVenusAssets', () => {
    const uncachedVm = buildLiveCareerViewModel({
      turn: SAMPLE_CAREER_TURN,
      packet: SAMPLE_CAREER_PACKET,
      catalog: {
        ...makeTestCatalog(),
        companionHttpOrigin: 'http://127.0.0.1:42420',
        cachedVenusAssets: new Set()
      },
      isSample: true
    });
    expect(uncachedVm).not.toBeNull();
    expect(uncachedVm!.facilities[0]?.gmShardSpiritId).toBe(1);
    expect(uncachedVm!.facilities[0]?.gmShardColor).toBe('red');
    expect(uncachedVm!.facilities[0]?.gmShardDoubled).toBe(true);
    expect(uncachedVm!.facilities[0]?.gmShardImage).toBeUndefined();
    expect(uncachedVm!.facilities[2]?.gmShardSpiritId).toBe(11);
    expect(uncachedVm!.facilities[3]?.gmShardSpiritId).toBe(20);
    if (uncachedVm!.scenarioTracker?.kind === 'grand_masters') {
      const restShard = uncachedVm!.scenarioTracker.duel?.actionShards.find(
        (s) => s.label === 'Rest'
      );
      expect(restShard?.spiritId).toBe(22);
      expect(restShard?.image).toBeUndefined();
    }

    const cachedVm = buildLiveCareerViewModel({
      turn: SAMPLE_CAREER_TURN,
      packet: SAMPLE_CAREER_PACKET,
      catalog: {
        ...makeTestCatalog(),
        companionHttpOrigin: 'http://127.0.0.1:42420',
        cachedVenusAssets: new Set(['fragment_1', 'fragment_11', 'fragment_22'])
      },
      isSample: true
    });
    expect(cachedVm!.facilities[0]?.gmShardImage).toBe(
      'http://127.0.0.1:42420/api/assets/venus/fragment_1'
    );
    expect(cachedVm!.facilities[2]?.gmShardImage).toBe(
      'http://127.0.0.1:42420/api/assets/venus/fragment_11'
    );
    expect(cachedVm!.facilities[1]?.gmShardImage).toBeUndefined();
    if (cachedVm!.scenarioTracker?.kind === 'grand_masters') {
      const spdOpt = cachedVm!.scenarioTracker.duel?.turnOptions.find((o) => o.label === 'SPD');
      expect(spdOpt?.spiritId).toBe(1);
      expect(spdOpt?.image).toBe('http://127.0.0.1:42420/api/assets/venus/fragment_1');
      const restShard = cachedVm!.scenarioTracker.duel?.actionShards.find(
        (s) => s.label === 'Rest'
      );
      expect(restShard?.image).toBe('http://127.0.0.1:42420/api/assets/venus/fragment_22');
    }
  });

  it('populates structured scenario atlas metadata for Grand Live, U.A.F., and Unity Cup facilities', () => {
    const baseTurn = {
      ...SAMPLE_CAREER_TURN,
      facilities: SAMPLE_CAREER_TURN.facilities.slice(0, 5)
    };

    const glVm = buildLiveCareerViewModel({
      turn: { ...baseTurn, scenario_id: 3 },
      packet: {
        ...SAMPLE_CAREER_PACKET,
        scenario_id: 3,
        data: {
          ...SAMPLE_CAREER_PACKET.data,
          venus_data_set: undefined,
          live_data_set: {
            command_info_array: [
              {
                command_id: 101,
                performance_inc_dec_info_array: [
                  { performance_type: 1, value: 18 },
                  { performance_type: 2, value: 9 }
                ]
              }
            ]
          }
        }
      },
      catalog: makeTestCatalog()
    });
    expect(glVm?.facilities[0]?.glTokens).toEqual([
      { key: 'dance', delta: 18 },
      { key: 'passion', delta: 9 }
    ]);

    const uafVm = buildLiveCareerViewModel({
      turn: { ...baseTurn, scenario_id: 7 },
      packet: {
        ...SAMPLE_CAREER_PACKET,
        scenario_id: 7,
        data: {
          ...SAMPLE_CAREER_PACKET.data,
          venus_data_set: undefined,
          sport_data_set: {
            command_info_array: [{ command_id: 2101 }],
            training_array: [{ command_id: 2101, sport_rank: 24 }]
          }
        }
      },
      catalog: makeTestCatalog()
    });
    expect(uafVm?.facilities[0]?.uafSport).toEqual({
      color: 'blue',
      commandId: 2101,
      rank: 24
    });

    const aoharuVm = buildLiveCareerViewModel({
      turn: { ...baseTurn, scenario_id: 2 },
      packet: {
        ...SAMPLE_CAREER_PACKET,
        scenario_id: 2,
        data: {
          ...SAMPLE_CAREER_PACKET.data,
          venus_data_set: undefined,
          team_data_set: {
            command_info_array: [
              {
                command_id: 101,
                soul_event_state: 1,
                guide_chara_id_array: [1001, 1002]
              }
            ]
          }
        }
      },
      catalog: makeTestCatalog()
    });
    expect(aoharuVm?.facilities[0]?.aoharuBurstCount).toBe(1);
    expect(aoharuVm?.facilities[0]?.aoharuSpiritCount).toBe(2);
  });

  it.each([
    { scenarioId: 2, isRace: true },
    { scenarioId: 3, isRace: false },
    { scenarioId: 5, isRace: true },
    { scenarioId: 7, isRace: false }
  ])('classifies race markers for scenario $scenarioId', ({ scenarioId, isRace }) => {
    const model = buildLiveCareerViewModel({
      turn: { ...SAMPLE_CAREER_TURN, scenario_id: scenarioId },
      packet: { ...SAMPLE_CAREER_PACKET, scenario_id: scenarioId },
      catalog: makeTestCatalog(),
      isSample: true
    });

    const events = model?.milestones.filter((item) => item.kind === 'scenario') ?? [];

    expect(events.length).toBeGreaterThan(0);
    expect(events.every((event) => event.isRace === isRace)).toBe(true);
    expect(model?.milestones.find((item) => item.kind === 'summer')?.isRace).toBe(false);
    expect(model?.milestones.find((item) => item.kind === 'finale')?.isRace).toBe(true);
  });

  it('always emits discrete Finals race milestones at T74, T76, and T78 for 3-stage scenarios and single T78 GM Finals', () => {
    const threeStageScenarios = [
      { id: 3, prefix: 'Grand Live', shortPrefix: 'Live' },
      { id: 2, prefix: 'Unity Cup', shortPrefix: 'Unity' },
      { id: 1, prefix: 'URA', shortPrefix: 'URA' }
    ];
    for (const { id, prefix, shortPrefix } of threeStageScenarios) {
      const vm = buildLiveCareerViewModel({
        turn: { ...SAMPLE_CAREER_TURN, scenario_id: id },
        packet: { ...SAMPLE_CAREER_PACKET, scenario_id: id },
        catalog: makeTestCatalog(),
        isSample: true
      });
      const finales = (vm?.milestones ?? []).filter((m) => m.turn >= 73 && m.kind === 'finale');
      expect(finales.map((m) => m.turn)).toEqual([74, 76, 78]);
      expect(finales.map((m) => m.label)).toEqual([
        `${prefix} Qualifiers`,
        `${prefix} Semifinals`,
        `${prefix} Finals`
      ]);
      expect(finales.map((m) => m.shortLabel)).toEqual([
        `${shortPrefix} Quals`,
        `${shortPrefix} Semis`,
        `${shortPrefix} Finals`
      ]);
      expect(finales.every((m) => m.endTurn === undefined)).toBe(true);
    }

    const gmVm = buildLiveCareerViewModel({
      turn: { ...SAMPLE_CAREER_TURN, scenario_id: 5 },
      packet: { ...SAMPLE_CAREER_PACKET, scenario_id: 5 },
      catalog: makeTestCatalog(),
      isSample: true
    });
    const gmFinales = (gmVm?.milestones ?? []).filter((m) => m.turn >= 73 && m.kind === 'finale');
    expect(gmFinales.map((m) => m.turn)).toEqual([78]);
    expect(gmFinales.map((m) => m.label)).toEqual(['Grand Masters Finals']);
    expect(gmFinales.map((m) => m.shortLabel)).toEqual(['GM Finals']);
  });

  it('resolves bundled scenario atlas assets for Grandmasters, Grand Live, and U.A.F.', () => {
    const gmIds = [1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 14, 17, 18, 19, 20, 21, 22];
    for (const id of gmIds) {
      expect(bundledGrandMastersFragmentUrl(id)).toContain(
        `gm-frag_${String(id).padStart(2, '0')}`
      );
    }
    expect(bundledGrandMastersFragmentUrl(undefined, 'empty')).toContain('gm-frag_00');
    expect(bundledGrandMastersFragmentUrl(undefined, 'red')).toContain('gm-frag_01');
    expect(bundledGrandMastersFragmentUrl(undefined, 'blue')).toContain('gm-frag_09');
    expect(bundledGrandMastersFragmentUrl(undefined, 'yellow')).toContain('gm-frag_17');

    for (const key of ['dance', 'passion', 'vocal', 'visual', 'mental'] as const) {
      expect(bundledGrandLiveTokenUrl(key)).toContain(`gl-${key}`);
    }

    expect(bundledUafAtlasUrl('blue', 2101)).toContain('uaf-sport-2101');
    expect(bundledUafAtlasUrl('red', 2203)).toContain('uaf-sport-2203');
    expect(bundledUafAtlasUrl('yellow', 2305)).toContain('uaf-sport-2305');
    expect(bundledUafAtlasUrl('blue')).toContain('uaf-genre-2100');
    expect(bundledUafAtlasUrl('red')).toContain('uaf-genre-2200');
    expect(bundledUafAtlasUrl('yellow')).toContain('uaf-genre-2300');
  });

  it('computes end-of-career bonus stats, overcap half-gains, and safe stat ceilings', () => {
    expect(applyOvercapStatGain(1100, 60)).toBe(1160);
    expect(applyOvercapStatGain(1180, 60)).toBe(1220);
    expect(applyOvercapStatGain(1300, 60)).toBe(1330);
    expect(applyOvercapStatGain(1200, 0)).toBe(1200);
    expect(applyOvercapStatGain(1200, -10)).toBe(1190);

    expect(safeStatCeiling(1200, 60)).toBe(1140);
    expect(safeStatCeiling(1600, 60)).toBe(1570);
    expect(safeStatCeiling(1220, 60)).toBe(1180);
    expect(safeStatCeiling(1600, 0)).toBe(1600);

    const gmEstimate = computeCareerEndingBonusEstimate({
      scenarioId: 5,
      turn: 70,
      maxTurns: 78,
      raceBonusPct: 50,
      akikawaBond: 100,
      otonashiBond: 95
    });
    expect(gmEstimate.remainingFinaleRaces).toBe(1);
    expect(gmEstimate.rawPerStat).toBe(30 + 30 + 22 + 7);
    expect(gmEstimate.breakdown.map((b) => b.label)).toEqual([
      'GM Finals',
      'Scenario ending',
      'Director Akikawa',
      'Reporter Otonashi'
    ]);

    const lateFinale = computeCareerEndingBonusEstimate({
      scenarioId: 5,
      turn: 77,
      maxTurns: 78,
      raceBonusPct: 0,
      akikawaBond: 40
    });
    expect(lateFinale.remainingFinaleRaces).toBe(1);
    expect(lateFinale.rawPerStat).toBe(20 + 20);

    const larcEstimate = computeCareerEndingBonusEstimate({
      scenarioId: 6,
      turn: 60,
      maxTurns: 66,
      raceBonusPct: 20,
      akikawaBond: 100
    });
    expect(larcEstimate.remainingFinaleRaces).toBe(1);
    expect(larcEstimate.rawPerStat).toBe(18 + 24);

    const bars = buildStatBars({
      stats: [1585, 1130, 900, 1200, 1340],
      statCaps: [1600, 1200, 1400, 1200, 1400],
      endingBonusRaw: 80,
      turn: 70,
      maxTurns: 78
    });
    expect(bars[0]?.safeCap).toBe(1560);
    expect(bars[0]?.wastedEndingStats).toBe(25);
    expect(bars[0]?.nearOvercap).toBe(true);
    expect(bars[1]?.safeCap).toBe(1120);
    expect(bars[1]?.wastedEndingStats).toBe(10);
    expect(bars[2]?.safeCap).toBe(1360);
    expect(bars[2]?.wastedEndingStats).toBe(0);
    expect(bars[2]?.nearOvercap).toBe(false);
    expect(bars[4]?.safeCap).toBe(1360);
    expect(bars[4]?.wastedEndingStats).toBe(0);
    expect(bars[4]?.nearOvercap).toBe(true);
  });

  it('tracks training hint pools, hint level gain, all-maxed detection, and event skill hints', () => {
    const baseCatalog = makeTestCatalog();
    const catalog: CareerGameCatalog = {
      ...baseCatalog,
      supportCardEffects: new Map([
        [
          30028,
          {
            supportCardId: 30028,
            rarity: 3,
            effects: [{ effectType: 17, values: [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2] }],
            uniqueEffect: null
          }
        ]
      ]),
      supportCardHintSkills: new Map([
        [30028, [200332, 200352]],
        [30025, [200332, 200382]],
        [30016, []]
      ]),
      supportChains: new Map([[30028, [830028003]]]),
      eventTitles: new Map([[830028003, 'Paying It Forward']]),
      eventEffectsCache: new Map([
        [
          830028003,
          [
            {
              choice_number: 1,
              branches: [
                {
                  branch_index: 0,
                  gains: [
                    { display_id: 6, effect_value_0: 200331, effect_value_1: 2, effect_value_2: 0 }
                  ]
                }
              ]
            }
          ]
        ]
      ])
    };

    const turn: LiveTrainingTurnPayload = {
      ...SAMPLE_CAREER_TURN,
      deck: [
        { slot: 1, support_card_id: 30028 },
        { slot: 2, support_card_id: 30025 },
        { slot: 3, support_card_id: 30016 }
      ],
      facilities: [
        {
          facility: 0,
          level: 3,
          fail_rate: 0,
          gains: [20, 0, 8, 0, 0],
          total_gain: 28,
          partners: [
            { chara_id: 1, bond: 85 },
            { chara_id: 2, bond: 80 },
            { chara_id: 3, bond: 70 }
          ]
        }
      ],
      skills: [{ skill_id: 200352, level: 1 }]
    };

    const packet: LiveCareerPacketPayload = {
      ...SAMPLE_CAREER_PACKET,
      deck_ids: [30028, 30025, 30016],
      career_static: {
        schema: 'cygames.single_mode.static.v1',
        chara_info: {
          support_card_array: [
            { position: 1, support_card_id: 30028, limit_break_count: 4 },
            { position: 2, support_card_id: 30025, limit_break_count: 4 },
            { position: 3, support_card_id: 30016, limit_break_count: 4 }
          ]
        }
      },
      data: {
        chara_info: {
          skill_tips_array: [
            { skill_id: 200332, level: 5 },
            { skill_id: 200382, level: 2 }
          ]
        },
        home_info: {
          command_info_array: [
            {
              command_type: 1,
              command_id: 101,
              tips_event_partner_array: [1, 2, 3],
              training_partner_array: [1, 2, 3]
            }
          ]
        }
      }
    };

    const vm = buildLiveCareerViewModel({
      turn,
      packet,
      catalog
    });
    expect(vm).not.toBeNull();

    const kitasanPool = vm!.partnerHintPools.find((p) => p.supportCardId === 30028);
    expect(kitasanPool?.hintGainPerHit).toBe(3);
    expect(kitasanPool?.hasHintNow).toBe(true);
    expect(
      kitasanPool?.trainingSkills.map((s) => [s.skillId, s.currentHintLevel, s.isOwned, s.isMaxed])
    ).toEqual([
      [200332, 5, false, true],
      [200352, 0, true, true]
    ]);
    expect(kitasanPool?.allTrainingMaxed).toBe(true);
    expect(kitasanPool?.openTrainingCount).toBe(0);
    expect(kitasanPool?.eventSkills.map((s) => [s.skillId, s.eventHintDelta])).toEqual([
      [200331, 2]
    ]);
    expect(vm!.eventSkillPool.some((s) => s.skillId === 200331)).toBe(true);

    const spePool = vm!.partnerHintPools.find((p) => p.supportCardId === 30025);
    expect(spePool?.allTrainingMaxed).toBe(false);
    expect(spePool?.openTrainingCount).toBe(1);
    expect(spePool?.trainingSkills.find((s) => s.skillId === 200382)?.currentHintLevel).toBe(2);

    const kitasanDeck = vm!.deckPartners.find((p) => p.supportCardId === 30028);
    expect(kitasanDeck?.allHintsMaxed).toBe(true);
    expect(kitasanDeck?.hintGainPerHit).toBe(3);

    const kitasanFacPartner = vm!.facilities[0]?.partners.find((p) => p.id === 1);
    expect(kitasanFacPartner?.allHintsMaxed).toBe(true);

    const emptyPoolCard = vm!.partnerHintPools.find((p) => p.supportCardId === 30016);
    expect(emptyPoolCard?.trainingSkills).toEqual([]);
    expect(emptyPoolCard?.allTrainingMaxed).toBe(false);

    const sampleOfflineVm = buildLiveCareerViewModel({
      turn: SAMPLE_CAREER_TURN,
      packet: SAMPLE_CAREER_PACKET,
      catalog: {
        characters: new Map(),
        supportCards: new Map(),
        skills: new Map(),
        racePrograms: new Map()
      },
      isSample: true
    });
    expect(sampleOfflineVm?.deckPartners[0]?.name).toBe('Kitasan Black');
    expect(sampleOfflineVm?.partnerHintPools[0]?.trainingSkills[0]?.name).toBe('Corner Adept ○');
    expect(sampleOfflineVm?.partnerHintPools[0]?.trainingSkills[0]?.isOwned).toBe(false);
    expect(sampleOfflineVm?.partnerHintPools[0]?.trainingSkills[0]?.currentHintLevel).toBe(3);
    expect(sampleOfflineVm?.partnerHintPools[0]?.openTrainingCount).toBe(8);
    expect(sampleOfflineVm?.skillHints.find((h) => h.skillId === 200132)?.name).toBe(
      'Standard Distance ○'
    );
  });

  it('resolves gold-superseded base hints as owned and tracks single-to-double circle upgrades in hint pools', () => {
    const baseCatalog = makeTestCatalog();
    const skills = new Map(baseCatalog.skills);
    skills.set(200331, {
      skill_id: 200331,
      name: 'Professor of Curvature',
      rarity: 2,
      icon: 'utx_ico_skill_20012',
      groupId: 20033,
      groupRate: 2
    });
    skills.set(200332, {
      skill_id: 200332,
      name: 'Corner Adept ○',
      rarity: 1,
      icon: 'utx_ico_skill_20011',
      groupId: 20033,
      groupRate: 1
    });
    skills.set(200012, {
      skill_id: 200012,
      name: 'Right-Handed ○',
      rarity: 1,
      icon: 'utx_ico_skill_10011',
      groupId: 20001,
      groupRate: 1
    });
    skills.set(200011, {
      skill_id: 200011,
      name: 'Right-Handed ◎',
      rarity: 1,
      icon: 'utx_ico_skill_10011',
      groupId: 20001,
      groupRate: 2
    });
    skills.set(200192, {
      skill_id: 200192,
      name: 'Fall Runner ○',
      rarity: 1,
      icon: 'utx_ico_skill_10011',
      groupId: 20019,
      groupRate: 1
    });

    const catalog: CareerGameCatalog = {
      ...baseCatalog,
      skills,
      skillsByGroup: new Map([
        ['20033:1', [200332]],
        ['20033:2', [200331]],
        ['20001:1', [200012, 200011]],
        ['20019:1', [200192]]
      ]),
      supportCardHintSkills: new Map([
        [30028, [200332]],
        [30010, [200012, 200192]]
      ])
    };

    const baseTurn: LiveTrainingTurnPayload = {
      ...SAMPLE_CAREER_TURN,
      deck: [
        { slot: 1, support_card_id: 30028 },
        { slot: 2, support_card_id: 30010 }
      ],
      facilities: [
        {
          facility: 0,
          level: 4,
          fail_rate: 0,
          gains: [30, 0, 10, 0, 0],
          total_gain: 40,
          partners: [
            { chara_id: 1, bond: 100 },
            { chara_id: 2, bond: 100 }
          ]
        }
      ],
      skills: [
        { skill_id: 200331, level: 1 },
        { skill_id: 200012, level: 1 }
      ]
    };

    const packet: LiveCareerPacketPayload = {
      ...SAMPLE_CAREER_PACKET,
      deck_ids: [30028, 30010],
      data: {
        chara_info: {
          skill_tips_array: [
            { skill_id: 200332, level: 3 },
            { group_id: 20001, rarity: 1, level: 3 },
            { skill_id: 200192, level: 5 }
          ]
        },
        home_info: {
          command_info_array: [
            {
              command_type: 1,
              command_id: 101,
              training_partner_array: [1, 2],
              tips_event_partner_array: [1, 2]
            }
          ]
        }
      }
    };

    const vm = buildLiveCareerViewModel({ turn: baseTurn, packet, catalog });
    expect(vm).not.toBeNull();

    const kitasan = vm!.partnerHintPools.find((p) => p.supportCardId === 30028)!;
    expect(kitasan.trainingSkills[0]?.isOwned).toBe(true);
    expect(kitasan.trainingSkills[0]?.isMaxed).toBe(true);
    expect(kitasan.allTrainingMaxed).toBe(true);
    expect(vm!.skillHints.some((h) => h.skillId === 200332)).toBe(false);

    const fine = vm!.partnerHintPools.find((p) => p.supportCardId === 30010)!;
    expect(fine.trainingSkills[0]).toMatchObject({
      skillId: 200011,
      name: 'Right-Handed ◎',
      currentHintLevel: 3,
      isOwned: false,
      isMaxed: false
    });
    expect(fine.trainingSkills[1]).toMatchObject({
      skillId: 200192,
      currentHintLevel: 5,
      isMaxed: true
    });
    expect(fine.allTrainingMaxed).toBe(false);
    expect(fine.openTrainingCount).toBe(1);

    const upgradedVm = buildLiveCareerViewModel({
      turn: {
        ...baseTurn,
        skills: [
          { skill_id: 200331, level: 1 },
          { skill_id: 200011, level: 1 }
        ]
      },
      packet,
      catalog
    });
    const fineUpgraded = upgradedVm!.partnerHintPools.find((p) => p.supportCardId === 30010)!;
    expect(fineUpgraded.trainingSkills[0]?.isOwned).toBe(true);
    expect(fineUpgraded.allTrainingMaxed).toBe(true);
  });

  it('previews event branch outcomes, SP delta, and updated knapsack picks on hover', () => {
    const baseCatalog = makeTestCatalog();
    const cornerAdept: SkillData = {
      skill_id: 200332,
      name: 'Corner Adept',
      rarity: 1,
      icon: 'utx_ico_skill_20011',
      baseCost: 180,
      gradeValue: 217
    };
    const straightAdept: SkillData = {
      skill_id: 200352,
      name: 'Straightaway Adept',
      rarity: 1,
      icon: 'utx_ico_skill_20011',
      baseCost: 160,
      gradeValue: 217
    };
    const skills = new Map<number, SkillData>([
      ...baseCatalog.skills,
      [200332, cornerAdept],
      [200352, straightAdept]
    ]);
    const hints = [
      {
        skillId: 200332,
        name: 'Corner Adept',
        hintLevel: 1,
        rarity: 'normal' as const,
        skillData: cornerAdept
      },
      {
        skillId: 200352,
        name: 'Straightaway Adept',
        hintLevel: 0,
        rarity: 'normal' as const,
        skillData: straightAdept
      }
    ];
    const basePlan = solveSpKnapsack({
      budget: 160,
      floorScore: 14000,
      hasFastLearner: false,
      aptitudes: null,
      hints,
      strategy: 'rating',
      sortBy: 'efficiency'
    });
    expect(basePlan.pickedCount).toBe(1);

    const analyzed = analyzeEventChoicesForCareer({
      choices: [
        {
          choice_number: 1,
          branches: [
            {
              branch_index: 0,
              gains: [
                { display_id: 1, effect_value_0: 30, effect_value_1: 120, effect_value_2: 0 },
                { display_id: 6, effect_value_0: 200352, effect_value_1: 3, effect_value_2: 0 }
              ]
            },
            {
              branch_index: 1,
              gains: [
                { display_id: 7, effect_value_0: 200332, effect_value_1: 0, effect_value_2: 0 }
              ]
            }
          ]
        }
      ],
      career: {
        turn: 36,
        maxTurns: 78,
        energy: 64,
        maxEnergy: 100,
        mood: 4,
        skillPoints: 160,
        fans: 48200,
        stats: [700, 500, 600, 400, 550],
        statCaps: [1200, 1200, 1200, 1200, 1200],
        ratingFloor: 14000,
        conditions: [],
        hasCharming: false,
        hasHotTopic: false,
        hasFastLearner: false,
        rawAptitudes: null,
        deckPartners: [],
        learnedSkills: [],
        skillHints: hints,
        nextRaceFanDeficit: 0
      },
      spPlan: basePlan,
      spStrategy: 'rating',
      spSort: 'efficiency',
      catalog: { ...baseCatalog, skills }
    });

    const branch0 = analyzed[0]!.branches[0]!;
    const branch1 = analyzed[0]!.branches[1]!;
    expect(branch0.preview.spDelta).toBe(120);
    expect(branch0.preview.highlightedSkillIds.has(200352)).toBe(true);
    expect(branch0.preview.skillHintUpgrades).toEqual([
      { skillId: 200352, hintLevel: 3, directGain: false }
    ]);

    const previewEventPlan = buildPreviewSpPlan({
      career: {
        skillPoints: 160,
        ratingFloor: 14000,
        hasFastLearner: false,
        rawAptitudes: null,
        learnedSkills: [],
        skillHints: hints
      },
      skillsCatalog: skills,
      spDelta: branch0.preview.spDelta,
      skillHintUpgrades: branch0.preview.skillHintUpgrades,
      strategy: 'rating',
      sortBy: 'efficiency'
    });
    expect(previewEventPlan.budget).toBe(280);
    expect(previewEventPlan.pickedCount).toBe(2);
    expect(previewEventPlan.ceilingScore).toBeGreaterThan(basePlan.ceilingScore);

    expect(branch1.preview.skillHintUpgrades).toEqual([
      { skillId: 200332, hintLevel: 1, directGain: true }
    ]);
    const directGainPlan = buildPreviewSpPlan({
      career: {
        skillPoints: 160,
        ratingFloor: 14000,
        hasFastLearner: false,
        rawAptitudes: null,
        learnedSkills: [],
        skillHints: hints
      },
      skillsCatalog: skills,
      spDelta: branch1.preview.spDelta,
      skillHintUpgrades: branch1.preview.skillHintUpgrades,
      strategy: 'rating',
      sortBy: 'efficiency'
    });
    expect(directGainPlan.floorScore).toBe(14000 + 217);
    expect(directGainPlan.rows.some((r) => r.skillId === 200332)).toBe(false);

    const trainingSpPreview = buildPreviewSpPlan({
      career: {
        skillPoints: 160,
        ratingFloor: 14000,
        hasFastLearner: false,
        rawAptitudes: null,
        learnedSkills: [],
        skillHints: [hints[0]!]
      },
      skillsCatalog: skills,
      spDelta: 8,
      strategy: 'rating',
      sortBy: 'efficiency'
    });
    expect(trainingSpPreview.budget).toBe(168);
    expect(trainingSpPreview.pickedCount).toBe(1);
    expect(trainingSpPreview.remainingSp).toBe(6);

    expect(SAMPLE_LIVE_EVENT_EFFECTS.choices.length).toBeGreaterThan(0);
  });

  it.each([
    { commands: 'IDs and types', withType: true },
    { commands: 'IDs only', withType: false }
  ])('gives each Grand Masters action its own shard from $commands', ({ withType }) => {
    const actions = [
      { command_type: 3, command_id: 301, spirit_id: 14, color: 'blue', is_boost: 1 },
      { command_type: 4, command_id: 401, spirit_id: 22, color: 'yellow', is_boost: 0 },
      { command_type: 7, command_id: 701, spirit_id: 6, color: 'red', is_boost: 1 },
      { command_type: 8, command_id: 801, spirit_id: 14, color: 'blue', is_boost: 0 }
    ];

    const shards = grandMastersActionShards(
      actions.map(({ command_type, ...action }) =>
        withType ? { command_type, ...action } : action
      )
    );

    expect(shards).toEqual([
      { label: 'Rest', color: 'red', doubled: true },
      { label: 'Rec', color: 'blue', doubled: true },
      { label: 'Race', color: 'yellow', doubled: false }
    ]);
  });

  it('shows no shard for the Grand Masters actions that have none', () => {
    const shards = grandMastersActionShards([
      { command_type: 7, command_id: 701, spirit_id: 6, color: 'red', is_boost: 0 },
      { command_type: 8, command_id: 801, spirit_id: 14, color: 'blue', is_boost: 0 }
    ]);

    expect(shards).toEqual([{ label: 'Rest', color: 'red', doubled: false }]);
  });

  it('extracts Grand Masters action shards, turnKey, and Skill Explorer SP ranking from live career data', () => {
    const model = buildLiveCareerViewModel({
      turn: SAMPLE_CAREER_TURN,
      packet: SAMPLE_CAREER_PACKET,
      catalog: makeTestCatalog()
    });
    expect(model).not.toBeNull();
    expect(model!.turn).toBe(36);
    expect(model!.scenarioTracker?.kind).toBe('grand_masters');

    const actionShards =
      model!.scenarioTracker?.kind === 'grand_masters'
        ? (model!.scenarioTracker.duel?.actionShards ?? [])
        : [];
    expect(actionShards.map((s) => s.label)).toEqual(['Rest', 'Rec', 'Race']);
    expect(actionShards.map((s) => s.color)).toEqual(['yellow', 'blue', 'red']);

    const selection = resolveCareerExplorerSelection(model!.rawAptitudes);
    expect(selection).toEqual({
      scope: { kind: 'group', surface: '1', distance: '2' },
      styleKey: '2'
    });

    const explorerMap = extractExplorerSkillPoints(
      {
        courses: 10,
        styles: {
          '1': [],
          '2': [
            {
              skillId: 200332,
              win: 1.5,
              winAlone: 1.5,
              expected: 1.5,
              rate: 1,
              mean: 0.4,
              courses: 10,
              sections: new Array<number>(24).fill(0),
              forced: 0
            },
            {
              skillId: 200352,
              win: 3.6,
              winAlone: 3.6,
              expected: 3.6,
              rate: 1,
              mean: 0.8,
              courses: 10,
              sections: new Array<number>(24).fill(0),
              forced: 0
            }
          ],
          '3': [],
          '4': [],
          all: []
        },
        margins: {}
      },
      selection.styleKey
    );

    const plan = solveSpKnapsack({
      budget: model!.skillPoints,
      floorScore: model!.ratingFloor,
      hasFastLearner: model!.hasFastLearner,
      aptitudes: model!.rawAptitudes,
      hints: model!.skillHints,
      strategy: 'rating',
      sortBy: 'explorer',
      explorerPointsBySkillId: explorerMap
    });
    expect(plan.rows[0]?.skillId).toBe(200352);
    expect(plan.rows[0]?.explorerWinPts).toBeCloseTo(3.6, 4);
    expect(plan.rows[0]?.explorerWinPer100Sp).toBeCloseTo((3.6 * 100) / plan.rows[0]!.spCost, 4);
    expect(plan.floorScore).toBe(model!.ratingFloor);
    expect(plan.ceilingScore).toBeGreaterThan(plan.floorScore);
  });

  it('preserves Team Trials mode, goal, tracks, debuffs, locked and skipped offers in build code handoff', async () => {
    const model = buildLiveCareerViewModel({
      turn: SAMPLE_CAREER_TURN,
      packet: SAMPLE_CAREER_PACKET,
      catalog: makeTestCatalog(),
      isSample: true
    });
    expect(model).not.toBeNull();
    const hints = model!.skillHints;
    expect(hints.length).toBeGreaterThanOrEqual(2);
    const lockedId = hints[0]!.skillId;
    const skippedId = hints[1]!.skillId;

    const payload = buildCareerBuildCodePayload(model!, {
      runningStyle: 'Sashi',
      mode: 'tt_mile',
      ttGoal: 'procs',
      tracks: [10602, 10802],
      debuffs: { count: 2, percent: 3 },
      lockedSkillIds: new Set([lockedId]),
      skippedSkillIds: new Set([skippedId])
    });
    const decoded = await decodeBuildCode(await encodeBuildCode(payload));
    const goal = buildCodeGoal(decoded);
    expect(goal.mode).toBe('tt_mile');
    expect(goal.ttGoal).toBe('procs');
    expect(goal.tracks).toEqual([10602, 10802]);
    expect(decoded.chartSkills).toContain(String(lockedId));
    expect(decoded.chartSkills).not.toContain(String(skippedId));
    expect(decoded.page?.tab).toBe('build');
    if (decoded.page?.tab === 'build') {
      const restored = restoreBuildSearch(decoded.page.setup);
      expect(restored.mode).toBe('tt_mile');
      expect(restored.ttGoal).toBe('procs');
      expect(restored.tracks.tt_mile).toEqual([10602, 10802]);
      expect(restored.debuffs).toEqual({ count: '2', percent: '3' });
      expect(restored.offers.find((o) => o.skillId === lockedId)?.locked).toBe(true);
      expect(restored.offers.some((o) => o.skillId === skippedId)).toBe(false);
    }
  });
});

describe('skills she can buy without a hint', () => {
  const innateSkills: SkillData[] = [
    { skill_id: 200342, name: 'Innate Corners ○', rarity: 1, icon: '', baseCost: 130 },
    { skill_id: 200341, name: 'Innate Corners ◎', rarity: 1, icon: '', baseCost: 110 },
    { skill_id: 201062, name: 'Innate White', rarity: 1, icon: '', baseCost: 160 },
    { skill_id: 200222, name: 'Level Two White', rarity: 1, icon: '', baseCost: 160 }
  ];
  const potentialSkills: PotentialSkills = new Map([
    [
      100601,
      [
        { level: 1, skillId: 200342 },
        { level: 1, skillId: 201062 },
        { level: 2, skillId: 200222 },
        { level: 3, skillId: 200341 }
      ]
    ]
  ]);

  function buildModel({
    talentLevel,
    learned = [],
    hint
  }: {
    talentLevel?: number;
    learned?: number[];
    hint?: { skill_id: number; level: number };
  }) {
    const catalog = makeTestCatalog();
    const skills = new Map([
      ...catalog.skills,
      ...innateSkills.map((skill): [number, SkillData] => [skill.skill_id, skill])
    ]);

    return buildLiveCareerViewModel({
      turn: {
        ...SAMPLE_CAREER_TURN,
        skills: learned.map((skill_id) => ({ skill_id, level: 1 }))
      },
      packet: {
        ...SAMPLE_CAREER_PACKET,
        career_static: { chara_info: { talent_level: talentLevel } },
        data: { chara_info: { skill_tips_array: hint ? [hint] : [] } }
      },
      catalog: { ...catalog, skills, potentialSkills }
    })!;
  }

  const listed = (model: LiveCareerViewModel) =>
    model.unhintedSkills.map(({ skillId, hintLevel }) => ({ skillId, hintLevel }));

  it('lists the unlocked skills at their normal price and leaves out locked ones', () => {
    expect(listed(buildModel({ talentLevel: 2 }))).toEqual([
      { skillId: 200342, hintLevel: 0 },
      { skillId: 201062, hintLevel: 0 },
      { skillId: 200222, hintLevel: 0 }
    ]);
  });

  it('lists only the starting skills when the potential level is unknown', () => {
    expect(listed(buildModel({})).map((skill) => skill.skillId)).toEqual([200342, 201062]);
  });

  it('reads the potential level from the skill shop when there is no career packet', () => {
    const catalog = makeTestCatalog();
    const model = buildLiveCareerViewModel({
      turn: null,
      packet: null,
      skillShopOverlay: {
        turn: 78,
        card_id: 100601,
        scenario_id: 5,
        talent_level: 2,
        skill_points: 1000,
        stats: [1000, 800, 900, 500, 700],
        aptitudes: null,
        skills: [],
        skill_tips: []
      },
      catalog: {
        ...catalog,
        skills: new Map(innateSkills.map((skill) => [skill.skill_id, skill])),
        potentialSkills
      }
    })!;

    expect(listed(model).map((skill) => skill.skillId)).toEqual([200342, 201062, 200222]);
  });

  it('leaves a hinted skill in the hint list only', () => {
    const model = buildModel({ talentLevel: 1, hint: { skill_id: 201062, level: 3 } });

    expect(model.skillHints).toMatchObject([{ skillId: 201062, hintLevel: 3 }]);
    expect(listed(model)).toEqual([{ skillId: 200342, hintLevel: 0 }]);
  });

  it('gives a ◎ skill the hint level of its ○ skill', () => {
    const model = buildModel({ talentLevel: 3, hint: { skill_id: 200342, level: 2 } });

    expect(listed(model)).toContainEqual({ skillId: 200341, hintLevel: 2 });
  });

  it('leaves out skills she bought and the lower ranks they replace', () => {
    const model = buildModel({ talentLevel: 3, learned: [200341, 201062] });

    expect(listed(model)).toEqual([{ skillId: 200222, hintLevel: 0 }]);
  });

  it('offers them to Looping, Ace / TT and the Full Optimizer', () => {
    const model = buildModel({ talentLevel: 1 });
    const skillLookup = new Map(innateSkills.map((skill) => [skill.skill_id, skill]));

    const loopingPlan = planParentSkillBuys({
      spBudget: 1000,
      hasFastLearner: false,
      learnedSkills: [],
      skillHints: model.unhintedSkills,
      skillsCatalog: skillLookup,
      activePreset: GENERAL_SPARK_PRESET
    });
    const aceOffers = buildAceSkillOffers({
      learnedSkillIds: [],
      skillHints: model.unhintedSkills,
      skillLookup
    });
    const buildCode = buildCareerBuildCodePayload(model);

    expect(loopingPlan.candidates.find((c) => c.skillId === 201062)).toMatchObject({
      spCost: 160,
      recommended: true
    });
    expect(aceOffers.displayOffers.find((offer) => offer.skillId === 201062)?.cost).toBe(160);
    expect(buildCode.chartSkills).toEqual(['200342', '201062']);
  });
});

describe('event names', () => {
  const cards = new Map<number, SupportCardData>([
    [30137, { id: '30137', name: 'The Ancestors', rarity: 3, type: 'friend', release_date: '' }]
  ]);
  const skills = new Map<number, SkillData>([
    [200999, { skill_id: 200999, name: 'New Skill', rarity: 1, icon: '' }]
  ]);

  function named(displayId: number, id: number, second = 0) {
    const gain = {
      display_id: displayId,
      effect_value_0: id,
      effect_value_1: second,
      effect_value_2: 0
    };
    return eventNames({
      choices: [{ choice_number: 1, branches: [{ branch_index: 0, gains: [gain] }] }],
      catalog: {
        characters: new Map(),
        supportCards: fillGaps(new Map(), cards),
        skills: fillGaps(
          new Map([[1, { skill_id: 1, name: 'Old Skill', rarity: 1, icon: '' }]]),
          skills
        ),
        racePrograms: new Map()
      },
      deckPartners: [],
      scenarioId: 5
    });
  }

  it('finds partners by support card or scenario ID', () => {
    expect(named(4, 30137, 5).charaNames.get(30137)).toBe('The Ancestors');
    expect(named(4, 102, 5).charaNames.get(102)).toBe('Director Akikawa');
  });

  it('finds skills and conditions that the local master does not have', () => {
    expect(named(6, 200999, 1).skills.get(200999)?.name).toBe('New Skill');
    expect(named(31, 1, 200999).skills.get(200999)?.name).toBe('New Skill');
    expect(named(9, 8).conditions.get(8)).toBe('Charming');
  });

  it('reads the chain step from the story when the chain list is missing', () => {
    expect(chainStepFromStory(830137004, 30137)).toEqual({ step: 4, total: 5 });
    expect(chainStepFromStory(830028002, 30028)).toEqual({ step: 2, total: 3 });
    expect(chainStepFromStory(801028002, 30028)).toBeNull();
    expect(chainStepFromStory(830028002, 0)).toBeNull();
  });
});
