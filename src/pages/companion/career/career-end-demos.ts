import type { SkillData } from '@/lib/game-data/skills/skills';
import type { OptimizeMode } from '@/pages/simulator/requests/optimize-request';
import type {
  LiveCareerFactorsPayload,
  LiveCareerPacketPayload,
  LiveTrainingTurnPayload
} from '../companion-live-state';
import { careerPacketLineage } from '../companion-live-state';
import { extractParentLineageCountsFromPacket } from './career-end-planner';
import type { MasterFactorEntry } from './local-master';

export const DEMO_FINISH_SKILL_CATALOG: ReadonlyMap<number, SkillData> = new Map([
  [
    100061,
    {
      skill_id: 100061,
      name: 'Triumphant Pulse',
      rarity: 5,
      icon: 'utx_ico_skill_20013.png',
      baseCost: 0,
      gradeValue: 340,
      unique: true
    }
  ],
  [
    200331,
    {
      skill_id: 200331,
      name: 'Professor of Curvature',
      rarity: 2,
      icon: 'utx_ico_skill_20012.png',
      baseCost: 180,
      gradeValue: 508
    }
  ],
  [
    200332,
    {
      skill_id: 200332,
      name: 'Corner Adept ○',
      rarity: 1,
      icon: 'utx_ico_skill_20011.png',
      baseCost: 180,
      gradeValue: 217
    }
  ],
  [
    200351,
    {
      skill_id: 200351,
      name: 'Swinging Maestro',
      rarity: 2,
      icon: 'utx_ico_skill_20022.png',
      baseCost: 170,
      gradeValue: 508
    }
  ],
  [
    200352,
    {
      skill_id: 200352,
      name: 'Corner Recovery ○',
      rarity: 1,
      icon: 'utx_ico_skill_20021.png',
      baseCost: 170,
      gradeValue: 217
    }
  ],
  [
    200492,
    {
      skill_id: 200492,
      name: 'Nimble Navigator',
      rarity: 1,
      icon: 'utx_ico_skill_20041.png',
      baseCost: 160,
      gradeValue: 217
    }
  ],
  [
    200491,
    {
      skill_id: 200491,
      name: 'No Stopping Me!',
      rarity: 2,
      icon: 'utx_ico_skill_20042.png',
      baseCost: 180,
      gradeValue: 508
    }
  ],
  [
    201591,
    {
      skill_id: 201591,
      name: 'Uma Stan',
      rarity: 1,
      icon: 'utx_ico_skill_20011.png',
      baseCost: 170,
      gradeValue: 217
    }
  ],
  [
    201611,
    {
      skill_id: 201611,
      name: 'Tail Held High',
      rarity: 1,
      icon: 'utx_ico_skill_20011.png',
      baseCost: 160,
      gradeValue: 217
    }
  ],
  [
    201651,
    {
      skill_id: 201651,
      name: 'Slipstream',
      rarity: 1,
      icon: 'utx_ico_skill_20011.png',
      baseCost: 160,
      gradeValue: 217
    }
  ],
  [
    201661,
    {
      skill_id: 201661,
      name: "Playtime's Over!",
      rarity: 1,
      icon: 'utx_ico_skill_20011.png',
      baseCost: 160,
      gradeValue: 217
    }
  ],
  [
    201322,
    {
      skill_id: 201322,
      name: 'Pace Chaser Corners ○',
      rarity: 1,
      icon: 'utx_ico_skill_20011.png',
      baseCost: 130,
      gradeValue: 217
    }
  ],
  [
    201321,
    {
      skill_id: 201321,
      name: 'Pace Chaser Corners ◎',
      rarity: 1,
      icon: 'utx_ico_skill_20011.png',
      baseCost: 110,
      gradeValue: 262
    }
  ],
  [
    201312,
    {
      skill_id: 201312,
      name: 'Pace Chaser Straightaways ○',
      rarity: 1,
      icon: 'utx_ico_skill_20011.png',
      baseCost: 130,
      gradeValue: 217
    }
  ],
  [
    201042,
    {
      skill_id: 201042,
      name: 'Mile Corners ○',
      rarity: 1,
      icon: 'utx_ico_skill_20011.png',
      baseCost: 130,
      gradeValue: 217
    }
  ],
  [
    201041,
    {
      skill_id: 201041,
      name: 'Mile Corners ◎',
      rarity: 1,
      icon: 'utx_ico_skill_20011.png',
      baseCost: 110,
      gradeValue: 262
    }
  ],
  [
    200512,
    {
      skill_id: 200512,
      name: 'Homestretch Haste',
      rarity: 1,
      icon: 'utx_ico_skill_20011.png',
      baseCost: 180,
      gradeValue: 217
    }
  ],
  [
    200642,
    {
      skill_id: 200642,
      name: 'Straightaway Spurt',
      rarity: 1,
      icon: 'utx_ico_skill_20041.png',
      baseCost: 170,
      gradeValue: 217
    }
  ],
  [
    201902,
    {
      skill_id: 201902,
      name: 'Head-On',
      rarity: 1,
      icon: 'utx_ico_skill_20041.png',
      baseCost: 160,
      gradeValue: 217
    }
  ],
  [
    210101,
    {
      skill_id: 210101,
      name: 'Racing Spirit: Stamina',
      rarity: 1,
      icon: 'utx_ico_skill_20021.png',
      baseCost: 160,
      gradeValue: 217
    }
  ],
  [
    200012,
    {
      skill_id: 200012,
      name: 'Right-Handed ○',
      rarity: 1,
      icon: 'utx_ico_skill_10011.png',
      baseCost: 90,
      gradeValue: 129
    }
  ],
  [
    200011,
    {
      skill_id: 200011,
      name: 'Right-Handed ◎',
      rarity: 1,
      icon: 'utx_ico_skill_10011.png',
      baseCost: 110,
      gradeValue: 174
    }
  ],
  [
    200132,
    {
      skill_id: 200132,
      name: 'Standard Distance ○',
      rarity: 1,
      icon: 'utx_ico_skill_10021.png',
      baseCost: 90,
      gradeValue: 129
    }
  ],
  [
    200462,
    {
      skill_id: 200462,
      name: 'Ramp Up',
      rarity: 1,
      icon: 'utx_ico_skill_20011.png',
      baseCost: 170,
      gradeValue: 217
    }
  ]
]);

export const DEMO_FINISH_CAREER_TURN: LiveTrainingTurnPayload = {
  capture_id: 'demo-finish-turn-78',
  turn: 78,
  month: 12,
  card_id: 100601,
  scenario_id: 5,
  energy: 72,
  max_energy: 100,
  mood: 5,
  skill_points: 1240,
  fans: 342800,
  evaluation_value: 20480,
  total_races: 18,
  win_count: 17,
  star: 4,
  stats: [1185, 760, 1140, 495, 880],
  stat_caps: [1600, 1200, 1400, 1200, 1300],
  conditions: [7, 8],
  aptitudes: {
    distance: [3, 7, 7, 6],
    style: [3, 7, 7, 4],
    ground: [7, 6]
  },
  scenario: null,
  facilities: [],
  bond_pressures: [0, 0, 0, 0, 0],
  evaluations: [],
  deck: [
    { slot: 1, support_card_id: 30028 },
    { slot: 2, support_card_id: 30025 },
    { slot: 3, support_card_id: 30016 },
    { slot: 4, support_card_id: 30005 },
    { slot: 5, support_card_id: 30010 },
    { slot: 6, support_card_id: 30054 }
  ],
  skills: [
    { skill_id: 100061, level: 4 },
    { skill_id: 200332, level: 1 },
    { skill_id: 200352, level: 1 },
    { skill_id: 200492, level: 1 },
    { skill_id: 201322, level: 1 }
  ],
  reserved_races: []
};

export const DEMO_FINISH_CAREER_PACKET: LiveCareerPacketPayload = {
  capture_id: 'demo-finish-turn-78',
  turn: 78,
  card_id: 100601,
  scenario_id: 5,
  fans: 342800,
  deck_ids: [30028, 30025, 30016, 30005, 30010, 30054],
  kind: 'home',
  career_static: {
    schema: 'cygames.single_mode.static.v1',
    chara_info: {
      succession_chara_array: [
        {
          position_id: 10,
          card_id: 100201,
          factor_id_array: [2004902, 2015901, 2016102, 2013201, 2101001, 2003302]
        },
        { position_id: 11, card_id: 100401, factor_id_array: [2004903, 2015901, 2101002, 2003502] },
        { position_id: 12, card_id: 100501, factor_id_array: [2016101, 2016601, 2101002, 2000101] },
        {
          position_id: 20,
          card_id: 101301,
          factor_id_array: [2004901, 2016503, 2013202, 2101002, 2010402]
        },
        {
          position_id: 21,
          card_id: 101001,
          factor_id_array: [2004901, 2015902, 2016501, 2101001, 2000101]
        },
        { position_id: 22, card_id: 100301, factor_id_array: [2016102, 2003302, 2010401, 2000102] }
      ],
      support_card_array: [
        { position: 1, support_card_id: 30028, limit_break_count: 4 },
        { position: 2, support_card_id: 30025, limit_break_count: 4 },
        { position: 3, support_card_id: 30016, limit_break_count: 3 },
        { position: 4, support_card_id: 30005, limit_break_count: 4 },
        { position: 5, support_card_id: 30010, limit_break_count: 4 },
        { position: 6, support_card_id: 30054, limit_break_count: 2 }
      ]
    }
  },
  data: {
    chara_info: {
      win_saddle_id_array: [10, 11, 14, 15, 20, 27],
      skill_tips_array: [
        { skill_id: 201591, level: 3 },
        { skill_id: 210101, level: 2 },
        { skill_id: 200491, level: 2 },
        { skill_id: 201321, level: 4 },
        { skill_id: 201651, level: 3 },
        { skill_id: 201611, level: 2 },
        { skill_id: 201661, level: 3 },
        { skill_id: 201902, level: 1 },
        { skill_id: 201312, level: 2 },
        { skill_id: 200331, level: 3 },
        { skill_id: 200351, level: 2 },
        { skill_id: 201042, level: 4 },
        { skill_id: 201041, level: 4 },
        { skill_id: 200512, level: 2 },
        { skill_id: 200012, level: 3 },
        { skill_id: 200011, level: 3 },
        { skill_id: 200462, level: 2 }
      ]
    }
  }
};

export const DEMO_FINISH_LINEAGE_COUNTS = extractParentLineageCountsFromPacket(
  DEMO_FINISH_CAREER_PACKET,
  undefined,
  DEMO_FINISH_SKILL_CATALOG
);

export const DEMO_SPARK_FACTORS_CATALOG: ReadonlyMap<number, MasterFactorEntry> = new Map([
  [101, { id: 101, name: 'Speed', factorType: 1, rarity: 1 }],
  [102, { id: 102, name: 'Speed', factorType: 1, rarity: 2 }],
  [103, { id: 103, name: 'Speed', factorType: 1, rarity: 3 }],
  [302, { id: 302, name: 'Power', factorType: 1, rarity: 2 }],
  [401, { id: 401, name: 'Guts', factorType: 1, rarity: 1 }],
  [1102, { id: 1102, name: 'Turf', factorType: 2, rarity: 2 }],
  [2201, { id: 2201, name: 'Pace Chaser', factorType: 2, rarity: 1 }],
  [3202, { id: 3202, name: 'Mile', factorType: 2, rarity: 2 }],
  [10060102, { id: 10060102, name: 'Triumphant Pulse', factorType: 3, rarity: 2 }],
  [2003302, { id: 2003302, name: 'Corner Adept ○', factorType: 4, rarity: 2 }],
  [2004902, { id: 2004902, name: 'Nimble Navigator', factorType: 4, rarity: 2 }],
  [2015902, { id: 2015902, name: 'Uma Stan', factorType: 4, rarity: 2 }],
  [2016502, { id: 2016502, name: 'Slipstream', factorType: 4, rarity: 2 }],
  [2016102, { id: 2016102, name: 'Tail Held High', factorType: 4, rarity: 2 }],
  [2013202, { id: 2013202, name: 'Pace Chaser Corners ○', factorType: 4, rarity: 2 }],
  [2003502, { id: 2003502, name: 'Corner Recovery ○', factorType: 4, rarity: 2 }],
  [1000101, { id: 1000101, name: 'February S.', factorType: 5, rarity: 1 }],
  [1000201, { id: 1000201, name: 'Takarazuka Kinen', factorType: 5, rarity: 1 }],
  [1000202, { id: 1000202, name: 'Takarazuka Kinen', factorType: 5, rarity: 2 }],
  [3000101, { id: 3000101, name: 'URA Finale', factorType: 6, rarity: 1 }],
  [3000102, { id: 3000102, name: 'URA Finale', factorType: 6, rarity: 2 }]
]);

export const DEMO_SPARK_FACTORS_BASE: LiveCareerFactorsPayload = {
  capture_id: 'demo-sparks-roll0',
  lineage: careerPacketLineage(DEMO_FINISH_CAREER_PACKET),
  trained_chara_id: 99002,
  card_id: 100601,
  scenario_id: 1,
  rank_score: 21840,
  rarity: 4,
  stats: [1185, 760, 1140, 495, 880],
  aptitudes: {
    distance: [3, 7, 7, 6],
    style: [3, 7, 7, 4],
    ground: [7, 6]
  },
  factors: [401, 2201, 10060102, 2003302, 1000101],
  candidate_factors: [],
  reroll_count: 0,
  max_reroll_count: 3,
  skill_ids: [
    100061, 200331, 200352, 200492, 201591, 201651, 201611, 201322, 201661, 200512, 200132, 200462
  ],
  win_saddle_ids: [10, 11, 14, 15, 20, 27],
  stage: 'finish'
};

export const DEMO_SPARK_FACTORS_REROLL1: readonly number[] = [
  302, 1102, 10060102, 3000101, 2004902, 2016502, 1000201
];

export const DEMO_SPARK_FACTORS_REROLL2: readonly number[] = [
  103, 3202, 10060102, 3000102, 2004902, 2015902, 2016502, 2016102, 2013202, 1000202
];

export interface SampleAceOptimizerSkillGain {
  skillId: number;
  name: string;
  icon?: string;
  cost: number;
  picked: boolean;
  locked: boolean;
  gain: number;
  fireRatePct: number;
  note: string;
}

export interface SampleAceOptimizerOutput {
  mode: OptimizeMode;
  targetLabel: string;
  unitLabel: 'L' | 'TT pts' | 'own pts' | 'rating';
  totalGain: number;
  spentSp: number;
  remainingSp: number;
  pickedSkills: SampleAceOptimizerSkillGain[];
  unpickedSkills: SampleAceOptimizerSkillGain[];
  inertNames: string[];
  isSamplePreview: boolean;
}

const SAMPLE_SKILL_VALUE_WEIGHTS: Readonly<
  Record<number, { cm: number; tt: number; fire: number }>
> = {
  200331: { cm: 0.72, tt: 520, fire: 96 },
  200351: { cm: 0.64, tt: 480, fire: 94 },
  200491: { cm: 0.58, tt: 410, fire: 72 },
  201321: { cm: 0.44, tt: 340, fire: 92 },
  201042: { cm: 0.36, tt: 290, fire: 90 },
  201041: { cm: 0.49, tt: 390, fire: 90 },
  201651: { cm: 0.38, tt: 320, fire: 84 },
  201611: { cm: 0.35, tt: 300, fire: 78 },
  201591: { cm: 0.31, tt: 260, fire: 74 },
  201661: { cm: 0.28, tt: 245, fire: 70 },
  201312: { cm: 0.3, tt: 255, fire: 88 },
  200512: { cm: 0.27, tt: 230, fire: 81 },
  200012: { cm: 0.24, tt: 215, fire: 100 },
  200011: { cm: 0.33, tt: 295, fire: 100 },
  210101: { cm: 0.19, tt: 195, fire: 68 },
  201902: { cm: 0.22, tt: 185, fire: 56 },
  200462: { cm: 0.25, tt: 210, fire: 76 }
};

export function buildSampleAceOptimizerPreview(params: {
  mode: OptimizeMode;
  ttGoal?: 'points' | 'procs' | 'rating';
  targetLabel: string;
  spBudget: number;
  offers: ReadonlyArray<{
    skillId: number;
    name: string;
    icon?: string;
    cost: number;
    locked: boolean;
    skipped: boolean;
  }>;
}): SampleAceOptimizerOutput {
  const { mode, ttGoal = 'points', targetLabel, spBudget, offers } = params;
  const isTt = mode !== 'cm';
  const unitLabel: 'L' | 'TT pts' | 'own pts' | 'rating' = !isTt
    ? 'L'
    : ttGoal === 'procs'
      ? 'own pts'
      : ttGoal === 'rating'
        ? 'rating'
        : 'TT pts';
  const goalScale = !isTt ? 1 : ttGoal === 'procs' ? 0.68 : ttGoal === 'rating' ? 0.56 : 1;
  const scored = offers
    .filter((o) => !o.skipped)
    .map((o) => {
      const ref = SAMPLE_SKILL_VALUE_WEIGHTS[o.skillId] ?? { cm: 0.21, tt: 190, fire: 72 };
      const rawGain = isTt ? ref.tt * goalScale : ref.cm;
      const gain = isTt ? Math.round(rawGain) : Math.round(rawGain * 100) / 100;
      const ratio = o.cost > 0 ? gain / o.cost : gain;
      return {
        ...o,
        gain,
        fireRatePct: ref.fire,
        ratio,
        note: `Fires in ${ref.fire}% of simulated races`
      };
    });

  const pickedIds = new Set<number>();
  let spentSp = 0;

  for (const item of scored) {
    if (item.locked && spentSp + item.cost <= spBudget) {
      pickedIds.add(item.skillId);
      spentSp += item.cost;
    }
  }

  for (const item of [...scored].sort((a, b) => b.ratio - a.ratio)) {
    if (pickedIds.has(item.skillId)) continue;
    if (spentSp + item.cost <= spBudget) {
      pickedIds.add(item.skillId);
      spentSp += item.cost;
    }
  }

  const pickedSkills: SampleAceOptimizerSkillGain[] = [];
  const unpickedSkills: SampleAceOptimizerSkillGain[] = [];
  let totalGain = 0;

  for (const item of scored.sort((a, b) => b.gain - a.gain)) {
    const picked = pickedIds.has(item.skillId);
    const row: SampleAceOptimizerSkillGain = {
      skillId: item.skillId,
      name: item.name,
      icon: item.icon,
      cost: item.cost,
      picked,
      locked: item.locked,
      gain: item.gain,
      fireRatePct: item.fireRatePct,
      note: item.note
    };
    if (picked) {
      pickedSkills.push(row);
      totalGain += item.gain;
    } else {
      unpickedSkills.push(row);
    }
  }

  return {
    mode,
    targetLabel,
    unitLabel,
    totalGain: isTt ? Math.round(totalGain) : Math.round(totalGain * 100) / 100,
    spentSp,
    remainingSp: Math.max(0, spBudget - spentSp),
    pickedSkills,
    unpickedSkills,
    inertNames: mode === 'tt_dirt' ? ['Mile Corners ○'] : [],
    isSamplePreview: true
  };
}
