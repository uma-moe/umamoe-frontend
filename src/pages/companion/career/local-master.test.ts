import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  decodeChoiceRewardOptions,
  loadLocalAssetIndex,
  parseLocalMasterCatalog,
  remoteFactorsToMasterCatalog
} from './local-master';

describe('local-master catalog parsing and choice reward decoding', () => {
  it('links an evolved skill to its gold skill only when the companion sends it', () => {
    const wireSkill = {
      description: '',
      rarity: 6,
      group_id: 0,
      group_rate: 0,
      disp_order: 10,
      icon_id: 20011,
      grade_value: 461,
      base_cost: null,
      tag_id: ''
    };

    const catalog = parseLocalMasterCatalog({
      skills: [
        { ...wireSkill, id: 102001211, name: 'Breakaway Scheme', evolves_from: 200541 },
        { ...wireSkill, id: 101901111, name: 'Ultimate Uma Simp' },
        { ...wireSkill, id: 101901112, name: 'Zero Link Evo', evolves_from: 0 }
      ]
    });

    expect(catalog.skills.get(102001211)?.evolvesFrom).toBe(200541);
    expect(catalog.skills.get(101901111)?.evolvesFrom).toBeUndefined();
    expect(catalog.skills.get(101901112)?.evolvesFrom).toBeUndefined();
  });

  it('parses local master.mdb wire JSON into lookup maps including routes and NPC names', () => {
    const catalog = parseLocalMasterCatalog({
      source: 'local_master_mdb',
      region: 'global',
      characters: [
        {
          id: 100601,
          chara_id: 1006,
          name: 'Oguri Cap',
          subtitle: '[Starlight Beat]',
          default_rarity: 3
        }
      ],
      support_cards: [
        {
          id: 30028,
          chara_id: 1068,
          name: '[Fire at My Heels] Kitasan Black',
          title: '[Fire at My Heels]',
          chara_name: 'Kitasan Black',
          rarity: 3,
          command_id: 101,
          support_card_type: 1,
          hint_skills: [200332, 200352, 0, -5, 200332]
        }
      ],
      skills: [
        {
          id: 200332,
          name: 'Corner Adept',
          description: 'Moderately increase velocity on a corner.',
          rarity: 1,
          group_id: 20033,
          group_rate: 1,
          disp_order: 10,
          icon_id: 20011,
          grade_value: 217,
          base_cost: 180,
          tag_id: '',
          condition_1: 'distance_type==2&phase==1',
          condition_2: 'running_style==2'
        },
        {
          id: 200053,
          name: 'Hanshin Racecourse ×',
          description: 'Moderately decrease performance at Hanshin Racecourse.',
          rarity: 1,
          group_id: 20005,
          group_rate: -1,
          disp_order: 20,
          icon_id: 10014,
          grade_value: -129,
          base_cost: 50,
          tag_id: '',
          condition_1: 'track_id==10009',
          condition_2: ''
        }
      ],
      races: [
        {
          id: 1070,
          base_program_id: 1070,
          race_instance_id: 1070,
          race_id: 1070,
          name: 'Junior Make Debut',
          month: 6,
          half: 2,
          grade: 700,
          race_permission: 1,
          need_fan_count: 0,
          thumbnail_id: 1070
        }
      ],
      unique_charas: { '1:102': 9002 },
      chara_names: { '2001': 'Happy Meek', '9002': 'Director Akikawa' },
      event_titles: { '801001001': 'Eyes of <i>Tanzanite</i>' },
      story_meta: { '801001001': { card_id: 0, support_card_id: 30028, chara_id: 1068 } },
      support_chains: { '30028': [830028001, 830028002, 830028003] },
      choice_rewards: {
        '1': { disp_type: 0, t0: 2, t1: 1, t2: 0, text: '{0} +{1}' },
        '4': {
          disp_type: 0,
          t0: 3,
          t1: 1,
          t2: 0,
          text: 'Bond ({0}) +{1} (Friendship cannot change for Support Cards not in your deck)'
        }
      },
      conditions: { '7': 'Charming ○', '1': 'Night Owl' },
      routes: {
        '1006': [
          {
            turn: 12,
            scenario_group_id: 0,
            condition_type: 1,
            condition_id: 1070,
            value_1: 1,
            value_2: 0,
            race_name: 'Junior Make Debut',
            grade: 700,
            thumbnail_id: 1070
          }
        ]
      },
      scenario_schedules: { aoharu: [24, 36, 48, 60, 72], grand_live: [24, 48, 72] }
    });

    expect(catalog.source).toBe('local_master_mdb');
    expect(catalog.characters.get(100601)?.name).toBe('Oguri Cap');
    expect(catalog.supportCards.get(30028)?.cardTitle).toBe('Fire at My Heels');
    expect(catalog.supportCardHintSkills.get(30028)).toEqual([200332, 200352]);
    expect(catalog.skills.get(200332)?.icon).toBe('utx_ico_skill_20011');
    expect(catalog.skills.get(200332)?.gradeValue).toBe(217);
    expect(catalog.skills.get(200332)?.groupId).toBe(20033);
    expect(catalog.skills.get(200332)?.groupRate).toBe(1);
    expect(catalog.skills.get(200332)?.conditions).toBe('mile pace');
    expect(catalog.skills.get(200053)?.gradeValue).toBe(-129);
    expect(catalog.skills.get(200053)?.conditions).toBe('');
    expect(catalog.skillsByGroup.get('20033:1')).toEqual([200332]);
    expect(catalog.skillsByGroup.get('20005:1')).toBeUndefined();
    expect(catalog.supportChains.get(30028)).toEqual([830028001, 830028002, 830028003]);
    expect(catalog.uniqueCharas.get('1:102')).toBe(9002);
    expect(catalog.charaNames.get(2001)).toBe('Happy Meek');
    expect(catalog.eventTitles.get(801001001)).toBe('Eyes of Tanzanite');
    expect(catalog.routes.get(1006)?.[0]?.raceName).toBe('Junior Make Debut');
    expect(catalog.scenarioSchedules.aoharu).toEqual([24, 36, 48, 60, 72]);

    const decoded = decodeChoiceRewardOptions(
      [
        {
          choice_number: 1,
          branches: [
            {
              branch_index: 0,
              gains: [
                { display_id: 1, effect_value_0: 1, effect_value_1: 15, effect_value_2: 0 },
                { display_id: 2, effect_value_0: 10, effect_value_1: 10, effect_value_2: 0 },
                { display_id: 4, effect_value_0: 9002, effect_value_1: 5, effect_value_2: 0 },
                { display_id: 6, effect_value_0: 200332, effect_value_1: 2, effect_value_2: 0 },
                { display_id: 9, effect_value_0: 1, effect_value_1: 0, effect_value_2: 0 }
              ]
            }
          ]
        }
      ],
      {
        skills: catalog.skills,
        charaNames: catalog.charaNames,
        conditions: catalog.conditions,
        choiceRewards: catalog.choiceRewards
      }
    );

    expect(decoded).toHaveLength(1);
    const items = decoded[0]!.branches[0]!.items;
    expect(items[0]).toMatchObject({ kind: 'param', label: 'Speed +15', tone: 'positive' });
    expect(items[1]).toMatchObject({ kind: 'param', label: 'Energy -10', tone: 'negative' });
    expect(items[2]).toMatchObject({
      kind: 'bond',
      label: 'Bond (Director Akikawa) +5',
      tone: 'positive'
    });
    expect(items[3]).toMatchObject({
      kind: 'skill',
      tone: 'positive',
      skill: { skillId: 200332, name: 'Corner Adept', levelLabel: 'Hint +2' }
    });
    expect(items[4]).toMatchObject({
      kind: 'condition',
      label: 'Gain Night Owl',
      tone: 'negative'
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('orders skillsByGroup by group_rate ascending and excludes negative debuffs', () => {
    const catalog = parseLocalMasterCatalog({
      skills: [
        {
          id: 202344,
          name: 'Muddy ×',
          description: '',
          rarity: 1,
          group_id: 20234,
          group_rate: -1,
          disp_order: 1,
          icon_id: 10014,
          grade_value: -129,
          base_cost: 50,
          tag_id: ''
        },
        {
          id: 202342,
          name: 'Muddy ◎',
          description: '',
          rarity: 1,
          group_id: 20234,
          group_rate: 2,
          disp_order: 2,
          icon_id: 10012,
          grade_value: 174,
          base_cost: 110,
          tag_id: ''
        },
        {
          id: 202343,
          name: 'Muddy ○',
          description: '',
          rarity: 1,
          group_id: 20234,
          group_rate: 1,
          disp_order: 3,
          icon_id: 10011,
          grade_value: 129,
          base_cost: 90,
          tag_id: ''
        },
        {
          id: 200064,
          name: 'Yodo Invicta',
          description: '',
          rarity: 2,
          group_id: 20006,
          group_rate: 3,
          disp_order: 4,
          icon_id: 10012,
          grade_value: 461,
          base_cost: 180,
          tag_id: ''
        }
      ]
    });

    expect(catalog.skillsByGroup.get('20234:1')).toEqual([202343, 202342]);
    expect(catalog.skillsByGroup.get('20006:2')).toEqual([200064]);
  });

  it('loads and sanitizes the companion local asset index', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          chara: [2001, 9003, 0, -5, 'bad'],
          venus: ['fragment_1', 'venus_level_9040', '../escape', 'bad/key']
        })
      })
    );

    const idx = await loadLocalAssetIndex('http://127.0.0.1:42420/');
    expect(idx).not.toBeNull();
    expect([...idx!.chara]).toEqual([2001, 9003]);
    expect([...idx!.venus]).toEqual(['fragment_1', 'venus_level_9040']);
  });

  it('converts remote factors.json entries into star-expanded MasterFactorEntry records', () => {
    const map = remoteFactorsToMasterCatalog([
      { id: '10', text: 'Speed', type: 0 },
      { id: '330', text: 'Medium', type: 1 },
      { id: '100100', text: 'Japanese Derby', type: 2 },
      { id: '201590', text: 'Uma Stan', type: 3 },
      { id: '300050', text: 'Grandmasters', type: 4 },
      { id: '1058010', text: 'I Never Goof Up!', type: 5 },
      { id: '400010', text: 'Carnival Bonus', type: -1 }
    ]);

    expect(map.get(103)).toEqual({ id: 103, name: 'Speed', factorType: 1, rarity: 3 });
    expect(map.get(3302)).toEqual({ id: 3302, name: 'Medium', factorType: 2, rarity: 2 });
    expect(map.get(1001002)).toEqual({
      id: 1001002,
      name: 'Japanese Derby',
      factorType: 5,
      rarity: 2
    });
    expect(map.get(2015902)).toEqual({ id: 2015902, name: 'Uma Stan', factorType: 4, rarity: 2 });
    expect(map.get(3000501)).toEqual({
      id: 3000501,
      name: 'Grandmasters',
      factorType: 6,
      rarity: 1
    });
    expect(map.get(10580101)).toEqual({
      id: 10580101,
      name: 'I Never Goof Up!',
      factorType: 3,
      rarity: 1
    });
    expect(map.get(4000102)).toEqual({
      id: 4000102,
      name: 'Carnival Bonus',
      factorType: 7,
      rarity: 2
    });
  });

  it('parses g1_saddle_id, g1GroupId, and short_name on local master races', () => {
    const catalog = parseLocalMasterCatalog({
      g1_saddle_groups: { '12': 22 },
      races: [
        {
          id: 166,
          base_program_id: 166,
          race_instance_id: 101001,
          race_id: 1010,
          name: 'Tokyo Yushun (Japanese Derby)',
          short_name: 'Japanese Derby',
          grade: 100,
          thumbnail_id: 1010,
          month: 5,
          half: 2,
          race_permission: 2,
          need_fan_count: 6000,
          has_g1_spark: true,
          g1_saddle_id: 12
        }
      ]
    });

    const derby = catalog.racePrograms.get(166);
    expect(derby?.name).toBe('Tokyo Yushun (Japanese Derby)');
    expect(derby?.shortName).toBe('Japanese Derby');
    expect(derby?.hasG1Spark).toBe(true);
    expect(derby?.g1SaddleId).toBe(12);
    expect(derby?.g1GroupId).toBe(22);
  });
});
