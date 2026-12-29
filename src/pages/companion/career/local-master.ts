import { raceBanner, skillIcon, umaPortrait } from '@/lib/game-assets/art-links';
import type { RaceGrade } from '@/components/game/race-types';
import type { CharacterData } from '@/lib/game-data/characters';
import type { FactorMetadata } from '@/lib/game-data/factors/factors';
import type { RaceProgramEntry, RaceYear } from '@/lib/game-data/racing/races';
import { skillRarity, type SkillData } from '@/lib/game-data/skills/skills';
import type { SupportCardData } from '@/lib/game-data/support-cards/support-card-details';
import {
  parseChoiceRewardOptions,
  type ChoiceRewardGainPayload,
  type ChoiceRewardOptionPayload
} from '../companion-live-state';

export interface MasterSupportEffectRow {
  effectType: number;
  values: number[];
}

export interface MasterSupportUniqueEffect {
  lv: number;
  type0: number;
  value0: number;
  type1: number;
  value1: number;
}

export interface MasterSupportCardEffects {
  supportCardId: number;
  rarity: number;
  effects: MasterSupportEffectRow[];
  uniqueEffect: MasterSupportUniqueEffect | null;
}

export interface MasterFactorEntry {
  id: number;
  name: string;
  factorType: number;
  rarity: number;
}

export interface MasterStoryMetaEntry {
  cardId: number;
  supportCardId: number;
  charaId: number;
}

export interface MasterChoiceRewardTemplate {
  dispType: number;
  t0: number;
  t1: number;
  t2: number;
  text: string;
}

export interface MasterRouteGoal {
  turn: number;
  scenarioGroupId: number;
  conditionType: number;
  conditionId: number;
  value1: number;
  value2: number;
  raceName: string | null;
  grade: number | null;
  thumbnailId: number | null;
  distance?: number;
  ground?: number;
  needFans?: number;
}

export interface MasterScenarioSchedules {
  aoharu: number[];
  grandLive: number[];
}

export interface LocalAssetIndex {
  chara: Set<number>;
  venus: Set<string>;
}

export interface LocalMasterCatalogData {
  source: 'local_master_mdb';
  region: string;
  characters: Map<number, CharacterData>;
  supportCards: Map<number, SupportCardData>;
  supportCardCharaIds: Map<number, number>;
  supportCardEffects: Map<number, MasterSupportCardEffects>;
  supportCardHintSkills: Map<number, number[]>;
  supportCardLevels: Map<number, number[]>;
  skills: Map<number, SkillData>;
  skillsByGroup: Map<string, number[]>;
  racePrograms: Map<number, RaceProgramEntry>;
  g1SaddleGroups: Map<number, number>;
  factors: Map<number, MasterFactorEntry>;
  uniqueCharas: Map<string, number>;
  charaNames: Map<number, string>;
  eventTitles: Map<number, string>;
  storyMeta: Map<number, MasterStoryMetaEntry>;
  supportChains: Map<number, number[]>;
  choiceRewards: Map<number, MasterChoiceRewardTemplate>;
  conditions: Map<number, string>;
  routes: Map<number, MasterRouteGoal[]>;
  scenarioSchedules: MasterScenarioSchedules;
}

export interface DecodedRewardItem {
  kind: 'skill' | 'param' | 'condition' | 'bond' | 'text';
  label: string;
  tone: 'positive' | 'negative' | 'neutral';
  gmColor?: 'red' | 'blue' | 'yellow';
  skill?: {
    skillId: number;
    name: string;
    icon?: string;
    rarity: 'normal' | 'gold' | 'evolved' | 'special' | 'unique-inherited' | 'unique-main';
    levelLabel?: string;
  };
}

export interface DecodedChoiceBranch {
  branchIndex: number;
  items: DecodedRewardItem[];
}

export interface DecodedChoiceOption {
  choiceNumber: number;
  branches: DecodedChoiceBranch[];
}

interface WireMasterCatalog {
  source?: string;
  region?: string;
  characters?: Array<{
    id: number;
    chara_id: number;
    name: string;
    subtitle: string;
    default_rarity: number;
  }>;
  support_cards?: Array<{
    id: number;
    chara_id: number;
    name: string;
    title: string;
    chara_name: string;
    rarity: number;
    command_id: number;
    support_card_type: number;
    effects?: Array<{
      effect_type: number;
      values: number[];
    }>;
    unique_effect?: {
      lv: number;
      type_0: number;
      value_0: number;
      type_1: number;
      value_1: number;
    } | null;
    hint_skills?: number[];
  }>;
  support_card_levels?: Record<string, number[]>;
  factors?: Record<
    string,
    {
      name: string;
      factor_type: number;
      rarity: number;
    }
  >;
  skills?: Array<{
    id: number;
    name: string;
    description: string;
    rarity: number;
    group_id: number;
    group_rate: number;
    disp_order: number;
    icon_id: number;
    grade_value: number;
    base_cost: number | null;
    // The gold skill of an evolved skill. Older companions never send it.
    evolves_from?: number;
    tag_id: string;
    condition_1?: string;
    condition_2?: string;
  }>;
  races?: Array<{
    id: number;
    base_program_id: number;
    race_instance_id: number;
    race_id: number;
    name: string;
    short_name?: string;
    grade: number;
    thumbnail_id: number;
    month: number;
    half: number;
    race_permission: number;
    need_fan_count: number;
    course_id?: number;
    start_time?: number;
    distance?: number;
    ground?: number;
    fan_count?: number;
    filly_only?: boolean;
    has_g1_spark?: boolean;
    g1_saddle_id?: number;
  }>;
  g1_saddle_groups?: Record<string, number>;
  unique_charas?: Record<string, number>;
  chara_names?: Record<string, string>;
  event_titles?: Record<string, string>;
  story_meta?: Record<string, { card_id: number; support_card_id: number; chara_id: number }>;
  support_chains?: Record<string, number[]>;
  choice_rewards?: Record<
    string,
    { disp_type: number; t0: number; t1: number; t2: number; text: string }
  >;
  conditions?: Record<string, string>;
  routes?: Record<
    string,
    Array<{
      turn: number;
      scenario_group_id: number;
      condition_type: number;
      condition_id: number;
      value_1: number;
      value_2: number;
      race_name: string | null;
      grade: number | null;
      thumbnail_id: number | null;
    }>
  >;
  scenario_schedules?: {
    aoharu?: number[];
    grand_live?: number[];
  };
}

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
] as const;

const PARAM_NAMES: Record<number, string> = {
  1: 'Speed',
  2: 'Stamina',
  3: 'Power',
  4: 'Guts',
  5: 'Wit',
  6: 'Skill Pts',
  10: 'Energy',
  11: 'Max Energy',
  20: 'Mood',
  30: 'Skill Pts',
  51: 'Max Speed',
  52: 'Max Stamina',
  53: 'Max Power',
  54: 'Max Guts',
  55: 'Max Wit'
};

const TRAINING_NAMES: Record<number, string> = {
  101: 'Speed',
  102: 'Power',
  103: 'Guts',
  105: 'Stamina',
  106: 'Wit'
};

const GL_TOKEN_NAMES: Record<number, string> = {
  1: 'Dance',
  2: 'Passion',
  3: 'Vocal',
  4: 'Visual',
  5: 'Mental'
};

const GM_GODDESS_NAMES: Record<number, string> = {
  1: 'Darley (Red)',
  2: 'Godolphin (Blue)',
  3: 'Byerley (Yellow)',
  9040: 'Darley (Red)',
  9041: 'Godolphin (Blue)',
  9042: 'Byerley (Yellow)'
};

const FALLBACK_TEMPLATES: Record<number, MasterChoiceRewardTemplate> = {
  1: { dispType: 0, t0: 2, t1: 1, t2: 0, text: '{0} +{1}' },
  2: { dispType: 0, t0: 2, t1: 1, t2: 0, text: '{0} -{1}' },
  3: { dispType: 0, t0: 1, t1: 0, t2: 0, text: '+{0} Fans' },
  4: { dispType: 0, t0: 3, t1: 1, t2: 0, text: 'Bond ({0}) +{1}' },
  5: { dispType: 0, t0: 3, t1: 1, t2: 0, text: 'Bond ({0}) +{1}' },
  6: { dispType: 1, t0: 4, t1: 1, t2: 0, text: 'Hint Lv+{1}' },
  7: { dispType: 1, t0: 4, t1: 0, t2: 0, text: 'Gain skill' },
  8: { dispType: 0, t0: 0, t1: 0, t2: 0, text: 'Chance to gain random skill' },
  9: { dispType: 0, t0: 5, t1: 0, t2: 0, text: 'Gain {0}' },
  10: { dispType: 0, t0: 5, t1: 0, t2: 0, text: 'Cures {0}' },
  11: { dispType: 0, t0: 3, t1: 0, t2: 0, text: 'Unlock recreation with {0}' },
  12: { dispType: 0, t0: 0, t1: 0, t2: 0, text: 'Ends chain event' },
  13: { dispType: 0, t0: 1, t1: 0, t2: 0, text: 'All stats +{0}' },
  14: { dispType: 0, t0: 1, t1: 1, t2: 0, text: 'Random {0} stat(s) +{1}' },
  15: { dispType: 0, t0: 0, t1: 0, t2: 0, text: 'Cures all bad conditions' },
  16: { dispType: 0, t0: 1, t1: 0, t2: 0, text: 'Cures {0} random bad condition(s)' },
  17: { dispType: 0, t0: 6, t1: 0, t2: 0, text: 'Restrict {0} training' },
  18: { dispType: 0, t0: 7, t1: 0, t2: 0, text: 'Restrict race entry' },
  19: { dispType: 0, t0: 1, t1: 0, t2: 0, text: 'Last trained stat +{0}' },
  20: { dispType: 0, t0: 1, t1: 0, t2: 0, text: 'Last trained stat -{0}' },
  21: { dispType: 0, t0: 0, t1: 0, t2: 0, text: 'Stat gains based on race grade' },
  22: { dispType: 0, t0: 0, t1: 0, t2: 0, text: 'Stat gains based on race grade and result' },
  23: { dispType: 0, t0: 8, t1: 1, t2: 0, text: '{0} +{1}' },
  24: { dispType: 0, t0: 9, t1: 0, t2: 0, text: 'Random {0} fragment' },
  27: { dispType: 0, t0: 3, t1: 1, t2: 1, text: 'Lowest {1} bond(s) +{2} (excl. {0})' },
  28: { dispType: 0, t0: 1, t1: 1, t2: 0, text: 'Lowest {0} bond(s) +{1}' },
  29: { dispType: 0, t0: 3, t1: 1, t2: 0, text: 'Lowest bond +{1} (excl. {0})' },
  30: { dispType: 0, t0: 1, t1: 0, t2: 0, text: 'Lowest bond +{0}' },
  34: { dispType: 0, t0: 1, t1: 1, t2: 0, text: 'Random {0} stat(s) -{1}' },
  35: { dispType: 0, t0: 3, t1: 1, t2: 0, text: 'Bond ({0}) -{1}' },
  36: { dispType: 0, t0: 3, t1: 1, t2: 0, text: 'Bond ({0}) -{1}' },
  37: { dispType: 0, t0: 5, t1: 0, t2: 0, text: 'Gain {0}' },
  38: { dispType: 0, t0: 2, t1: 1, t2: 5, text: '{0} -{1} (prevented by {2})' },
  39: { dispType: 0, t0: 2, t1: 1, t2: 5, text: '{0} +{1} (prevented by {2})' },
  40: { dispType: 0, t0: 5, t1: 5, t2: 0, text: 'Gain {0} (prevented by {1})' },
  55: { dispType: 0, t0: 1, t1: 0, t2: 0, text: 'Skill Pts -{0}' },
  56: { dispType: 0, t0: 1, t1: 0, t2: 0, text: 'Highest stat +{0}' },
  57: { dispType: 0, t0: 1, t1: 0, t2: 0, text: 'Lowest stat +{0}' },
  58: { dispType: 1, t0: 4, t1: 1, t2: 0, text: 'Skill Lv +{1}' }
};

const REMOTE_FACTOR_TYPE_TO_MASTER: Record<number, number> = {
  0: 1,
  1: 2,
  2: 5,
  3: 4,
  4: 6,
  5: 3,
  [-1]: 7
};

export function remoteFactorsToMasterCatalog(
  entries: readonly FactorMetadata[]
): Map<number, MasterFactorEntry> {
  const factors = new Map<number, MasterFactorEntry>();
  for (const entry of entries) {
    const base = Number(entry.id);
    const name = entry.text?.trim();
    if (!Number.isInteger(base) || base <= 0 || !name) continue;
    const factorType = REMOTE_FACTOR_TYPE_TO_MASTER[entry.type] ?? 7;
    for (const rarity of [1, 2, 3] as const) {
      const id = base * 10 + rarity;
      factors.set(id, { id, name, factorType, rarity });
    }
  }
  return factors;
}

const localCatalogCache = new Map<string, Promise<LocalMasterCatalogData | null>>();

function supportTypeFromMaster(commandId: number, supportCardType: number): string {
  if (supportCardType === 2) return 'friend';
  if (supportCardType === 3) return 'group';
  switch (commandId) {
    case 105:
      return 'stamina';
    case 102:
      return 'power';
    case 103:
      return 'guts';
    case 106:
      return 'wisdom';
    default:
      return 'speed';
  }
}

function yearsFromPermission(permission: number): RaceYear[] {
  if (permission === 1) return ['junior'];
  if (permission === 2) return ['classic'];
  if (permission === 3) return ['classic', 'senior'];
  if (permission === 4) return ['senior'];
  return [];
}

function gradeLabel(value: number): RaceGrade {
  if (value === 100) return 'G1';
  if (value === 200) return 'G2';
  if (value === 300) return 'G3';
  if (value === 400) return 'OP';
  return 'Pre-OP';
}

function aptitudeConditionsFromMaster(cond1?: string, cond2?: string): string {
  const raw = `${cond1 ?? ''}&${cond2 ?? ''}`;
  if (!raw || raw === '&') return '';
  const roles = new Set<string>();
  for (const token of raw.split(/[&|@]/)) {
    const eq = token.indexOf('==');
    if (eq <= 0) continue;
    const key = token.slice(0, eq).trim();
    const val = token.slice(eq + 2).trim();
    if (key === 'distance_type') {
      if (val === '1') roles.add('sprint');
      else if (val === '2') roles.add('mile');
      else if (val === '3') roles.add('medium');
      else if (val === '4') roles.add('long');
    } else if (key === 'running_style') {
      if (val === '1') roles.add('front');
      else if (val === '2') roles.add('pace');
      else if (val === '3') roles.add('late');
      else if (val === '4') roles.add('end');
    } else if (key === 'ground_type') {
      if (val === '1') roles.add('turf');
      else if (val === '2') roles.add('dirt');
    }
  }
  return [...roles].join(' ');
}

export function parseLocalMasterCatalog(raw: WireMasterCatalog): LocalMasterCatalogData {
  const characters = new Map<number, CharacterData>();
  for (const ch of raw.characters ?? []) {
    characters.set(ch.id, {
      id: String(ch.id),
      name: ch.name || `Trainee ${ch.id}`,
      image: umaPortrait(ch.id),
      subtitle: ch.subtitle || undefined,
      rarity: ch.default_rarity
    });
  }

  const supportCards = new Map<number, SupportCardData>();
  const supportCardCharaIds = new Map<number, number>();
  const supportCardEffects = new Map<number, MasterSupportCardEffects>();
  const supportCardHintSkills = new Map<number, number[]>();
  for (const sc of raw.support_cards ?? []) {
    const cleanTitle = sc.title.replace(/^\[|\]$/g, '').trim();
    if (sc.chara_id > 0) {
      supportCardCharaIds.set(sc.id, sc.chara_id);
    }
    if (Array.isArray(sc.hint_skills) && sc.hint_skills.length > 0) {
      const cleanHints = Array.from(
        new Set(
          sc.hint_skills
            .map((v) => Math.trunc(Number(v)))
            .filter((v) => Number.isInteger(v) && v > 0)
        )
      );
      if (cleanHints.length > 0) {
        supportCardHintSkills.set(sc.id, cleanHints);
      }
    }
    supportCards.set(sc.id, {
      id: String(sc.id),
      name: sc.chara_name || sc.name || `Support ${sc.id}`,
      rarity: sc.rarity,
      type: supportTypeFromMaster(sc.command_id, sc.support_card_type),
      release_date: '',
      cardTitle: cleanTitle || undefined,
      cardFullName: sc.name || undefined
    });
    if ((sc.effects && sc.effects.length > 0) || sc.unique_effect) {
      supportCardEffects.set(sc.id, {
        supportCardId: sc.id,
        rarity: sc.rarity,
        effects: (sc.effects ?? []).map((ef) => ({
          effectType: ef.effect_type,
          values: Array.isArray(ef.values) ? ef.values.map((v) => Math.trunc(Number(v))) : []
        })),
        uniqueEffect: sc.unique_effect
          ? {
              lv: sc.unique_effect.lv,
              type0: sc.unique_effect.type_0,
              value0: sc.unique_effect.value_0,
              type1: sc.unique_effect.type_1,
              value1: sc.unique_effect.value_1
            }
          : null
      });
    }
  }

  const supportCardLevels = new Map<number, number[]>();
  for (const [k, list] of Object.entries(raw.support_card_levels ?? {})) {
    const rarity = Number(k);
    if (!Number.isInteger(rarity) || !Array.isArray(list)) continue;
    const clean = list.map((v) => Math.trunc(Number(v))).filter((v) => Number.isFinite(v));
    if (clean.length > 0) supportCardLevels.set(rarity, clean);
  }

  const skills = new Map<number, SkillData>();
  const rawSkillsByGroup = new Map<string, Array<{ id: number; groupRate: number }>>();
  for (const sk of raw.skills ?? []) {
    const isInherited = sk.id >= 900000 && sk.id < 1000000;
    const isUnique = sk.rarity === 3 || sk.rarity === 4 || sk.rarity === 5 || isInherited;
    const hasMasterConditions = sk.condition_1 !== undefined || sk.condition_2 !== undefined;
    const conditions = hasMasterConditions
      ? aptitudeConditionsFromMaster(sk.condition_1, sk.condition_2)
      : undefined;
    skills.set(sk.id, {
      skill_id: sk.id,
      name: sk.name || `Skill ${sk.id}`,
      rarity: sk.rarity,
      icon: sk.icon_id > 0 ? `utx_ico_skill_${sk.icon_id}` : '',
      baseCost: sk.base_cost ?? undefined,
      gradeValue: sk.grade_value !== 0 ? sk.grade_value : undefined,
      evolvesFrom:
        sk.evolves_from != null && Number.isInteger(sk.evolves_from) && sk.evolves_from > 0
          ? sk.evolves_from
          : undefined,
      order: sk.disp_order > 0 ? sk.disp_order : undefined,
      groupId: sk.group_id > 0 ? sk.group_id : undefined,
      groupRate: sk.group_rate !== 0 ? sk.group_rate : undefined,
      description: sk.description || '',
      conditions,
      unique: isUnique,
      inherited: isInherited
    });
    if (sk.group_id > 0 && sk.rarity > 0 && sk.group_rate > 0 && sk.grade_value >= 0) {
      const key = `${sk.group_id}:${sk.rarity}`;
      const bucket = rawSkillsByGroup.get(key) ?? [];
      bucket.push({ id: sk.id, groupRate: sk.group_rate });
      rawSkillsByGroup.set(key, bucket);
    }
  }
  const skillsByGroup = new Map<string, number[]>();
  for (const [key, bucket] of rawSkillsByGroup) {
    bucket.sort((a, b) => a.groupRate - b.groupRate || a.id - b.id);
    skillsByGroup.set(
      key,
      bucket.map((entry) => entry.id)
    );
  }

  const g1SaddleGroups = new Map<number, number>();
  for (const [k, v] of Object.entries(raw.g1_saddle_groups ?? {})) {
    const saddleId = Number(k);
    const groupId = Math.trunc(Number(v));
    if (Number.isInteger(saddleId) && saddleId > 0 && Number.isFinite(groupId) && groupId > 0) {
      g1SaddleGroups.set(saddleId, groupId);
    }
  }

  const racePrograms = new Map<number, RaceProgramEntry>();
  for (const race of raw.races ?? []) {
    const mName = MONTH_NAMES[race.month - 1] ?? String(race.month);
    const label = `${mName} ${race.half === 1 ? 'Early' : 'Late'}`;
    const g1SaddleId = race.g1_saddle_id && race.g1_saddle_id > 0 ? race.g1_saddle_id : undefined;
    const g1GroupId = g1SaddleId !== undefined ? g1SaddleGroups.get(g1SaddleId) : undefined;
    racePrograms.set(race.id, {
      id: String(race.race_instance_id),
      name: race.name || `Race ${race.id}`,
      shortName: race.short_name || race.name || `Race ${race.id}`,
      grade: gradeLabel(race.grade),
      image: race.thumbnail_id > 0 ? raceBanner(race.thumbnail_id) : undefined,
      programId: race.id,
      baseProgramId: race.base_program_id > 0 ? race.base_program_id : undefined,
      raceInstanceId: race.race_instance_id,
      month: race.month,
      half: race.half,
      turnLabel: label,
      years: yearsFromPermission(race.race_permission),
      needFanCount: race.need_fan_count > 0 ? race.need_fan_count : undefined,
      courseId: race.course_id && race.course_id > 0 ? race.course_id : undefined,
      startTime: race.start_time && race.start_time > 0 ? race.start_time : undefined,
      distance: race.distance && race.distance > 0 ? race.distance : undefined,
      ground: race.ground && race.ground > 0 ? race.ground : undefined,
      fanCount: race.fan_count && race.fan_count > 0 ? race.fan_count : undefined,
      fillyOnly: race.filly_only ? true : undefined,
      hasG1Spark: race.has_g1_spark || g1SaddleId !== undefined ? true : undefined,
      g1SaddleId,
      g1GroupId
    });
  }

  const factors = new Map<number, MasterFactorEntry>();
  for (const [k, f] of Object.entries(raw.factors ?? {})) {
    const id = Number(k);
    if (Number.isInteger(id) && id > 0 && f) {
      factors.set(id, {
        id,
        name: f.name || `Factor ${id}`,
        factorType: f.factor_type,
        rarity: f.rarity
      });
    }
  }

  const uniqueCharas = new Map<string, number>();
  for (const [k, v] of Object.entries(raw.unique_charas ?? {})) {
    if (Number.isFinite(v)) uniqueCharas.set(k, v);
  }

  const charaNames = new Map<number, string>();
  for (const [k, v] of Object.entries(raw.chara_names ?? {})) {
    const id = Number(k);
    if (Number.isInteger(id) && v) charaNames.set(id, v);
  }

  const eventTitles = new Map<number, string>();
  for (const [k, v] of Object.entries(raw.event_titles ?? {})) {
    const id = Number(k);
    if (Number.isInteger(id) && v) eventTitles.set(id, v);
  }

  const storyMeta = new Map<number, MasterStoryMetaEntry>();
  for (const [k, v] of Object.entries(raw.story_meta ?? {})) {
    const id = Number(k);
    if (Number.isInteger(id) && v) {
      storyMeta.set(id, {
        cardId: v.card_id,
        supportCardId: v.support_card_id,
        charaId: v.chara_id
      });
    }
  }

  const supportChains = new Map<number, number[]>();
  for (const [k, steps] of Object.entries(raw.support_chains ?? {})) {
    const cardId = Number(k);
    if (!Number.isInteger(cardId) || cardId <= 0 || !Array.isArray(steps)) continue;
    const clean = steps.filter((step) => Number.isInteger(step) && step > 0);
    if (clean.length > 0) supportChains.set(cardId, clean);
  }

  const choiceRewards = new Map<number, MasterChoiceRewardTemplate>();
  for (const [k, v] of Object.entries(raw.choice_rewards ?? {})) {
    const id = Number(k);
    if (Number.isInteger(id) && v) {
      choiceRewards.set(id, {
        dispType: v.disp_type,
        t0: v.t0,
        t1: v.t1,
        t2: v.t2,
        text: v.text
      });
    }
  }

  const conditions = new Map<number, string>();
  for (const [k, v] of Object.entries(raw.conditions ?? {})) {
    const id = Number(k);
    if (Number.isInteger(id) && v) conditions.set(id, v);
  }

  const routes = new Map<number, MasterRouteGoal[]>();
  for (const [k, list] of Object.entries(raw.routes ?? {})) {
    const id = Number(k);
    if (!Number.isInteger(id) || !Array.isArray(list)) continue;
    routes.set(
      id,
      list.map((goal) => ({
        turn: goal.turn,
        scenarioGroupId: goal.scenario_group_id,
        conditionType: goal.condition_type,
        conditionId: goal.condition_id,
        value1: goal.value_1,
        value2: goal.value_2,
        raceName: goal.race_name ?? null,
        grade: goal.grade ?? null,
        thumbnailId: goal.thumbnail_id ?? null
      }))
    );
  }

  return {
    source: 'local_master_mdb',
    region: raw.region || 'global',
    characters,
    supportCards,
    supportCardCharaIds,
    supportCardEffects,
    supportCardHintSkills,
    supportCardLevels,
    skills,
    skillsByGroup,
    racePrograms,
    g1SaddleGroups,
    factors,
    uniqueCharas,
    charaNames,
    eventTitles,
    storyMeta,
    supportChains,
    choiceRewards,
    conditions,
    routes,
    scenarioSchedules: {
      aoharu: raw.scenario_schedules?.aoharu ?? [],
      grandLive: raw.scenario_schedules?.grand_live ?? []
    }
  };
}

export function loadLocalMasterCatalog(
  httpOrigin: string,
  region = 'global'
): Promise<LocalMasterCatalogData | null> {
  const cleanOrigin = httpOrigin.replace(/\/+$/, '');
  const key = `${cleanOrigin}|${region}`;
  const existing = localCatalogCache.get(key);
  if (existing) return existing;

  const promise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const url = `${cleanOrigin}/api/master/catalog?region=${encodeURIComponent(region)}`;
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return null;
      const raw = (await res.json()) as WireMasterCatalog;
      return parseLocalMasterCatalog(raw);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  })();

  localCatalogCache.set(key, promise);
  void promise.then((value) => {
    if (!value) localCatalogCache.delete(key);
  });
  return promise;
}

export async function loadLocalAssetIndex(httpOrigin: string): Promise<LocalAssetIndex | null> {
  const cleanOrigin = httpOrigin.replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${cleanOrigin}/api/assets/index`, { signal: controller.signal });
    if (!res.ok) return null;
    const raw = (await res.json()) as { chara?: unknown; venus?: unknown };
    const chara = new Set<number>();
    if (Array.isArray(raw.chara)) {
      for (const entry of raw.chara) {
        const id = Number(entry);
        if (Number.isInteger(id) && id > 0) chara.add(id);
      }
    }
    const venus = new Set<string>();
    if (Array.isArray(raw.venus)) {
      for (const entry of raw.venus) {
        if (typeof entry === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(entry)) {
          venus.add(entry);
        }
      }
    }
    return { chara, venus };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function loadLocalEventEffectsCache(
  httpOrigin: string
): Promise<Map<number, ChoiceRewardOptionPayload[]>> {
  const cleanOrigin = httpOrigin.replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${cleanOrigin}/api/events/effects`, { signal: controller.signal });
    if (!res.ok) return new Map();
    const raw = (await res.json()) as Record<string, unknown>;
    const map = new Map<number, ChoiceRewardOptionPayload[]>();
    for (const [k, v] of Object.entries(raw)) {
      const id = Number(k);
      if (!Number.isInteger(id) || id <= 0) continue;
      const parsed = parseChoiceRewardOptions(v);
      if (parsed.length > 0) map.set(id, parsed);
    }
    return map;
  } catch {
    return new Map();
  } finally {
    clearTimeout(timer);
  }
}

function stripUnityTags(text: string): string {
  return text
    .replace(/<color=[^>]+>/gi, '')
    .replace(/<\/color>/gi, '')
    .replace(/<atlas=[^>]+>/gi, '')
    .replace(/\\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatEffectArg(
  valueType: number,
  rawValue: number,
  ctx: {
    skills: ReadonlyMap<number, SkillData>;
    charaNames?: ReadonlyMap<number, string>;
    conditions?: ReadonlyMap<number, string>;
  }
): string {
  switch (valueType) {
    case 1:
      return String(rawValue);
    case 2:
      return PARAM_NAMES[rawValue] ?? `Stat ${rawValue}`;
    case 3:
      return ctx.charaNames?.get(rawValue) ?? `Partner ${rawValue}`;
    case 4:
      return ctx.skills.get(rawValue)?.name ?? `Skill ${rawValue}`;
    case 5:
      return ctx.conditions?.get(rawValue) ?? `Condition ${rawValue}`;
    case 6:
      return TRAINING_NAMES[rawValue] ?? `Training ${rawValue}`;
    case 8:
      return GL_TOKEN_NAMES[rawValue] ?? `Token ${rawValue}`;
    case 9:
      return GM_GODDESS_NAMES[rawValue] ?? `Goddess ${rawValue}`;
    default:
      return String(rawValue);
  }
}

export function decodeChoiceRewardGain(
  gain: ChoiceRewardGainPayload,
  ctx: {
    skills: ReadonlyMap<number, SkillData>;
    charaNames?: ReadonlyMap<number, string>;
    conditions?: ReadonlyMap<number, string>;
    choiceRewards?: ReadonlyMap<number, MasterChoiceRewardTemplate>;
  }
): DecodedRewardItem[] {
  const tpl = ctx.choiceRewards?.get(gain.display_id) ?? FALLBACK_TEMPLATES[gain.display_id];

  if (gain.display_id === 6 || gain.display_id === 7) {
    const skillId = gain.effect_value_0;
    const sk = ctx.skills.get(skillId);
    const inherited = skillId >= 900000 && skillId < 1000000;
    const hintLvl = gain.display_id === 6 ? Math.max(1, gain.effect_value_1 || 1) : 0;
    return [
      {
        kind: 'skill',
        label: gain.display_id === 6 ? `Hint +${hintLvl}` : 'Gain',
        tone: 'positive',
        skill: {
          skillId,
          name: sk?.name || `Skill ${skillId}`,
          icon: skillIcon(sk?.icon),
          rarity: skillRarity(sk, inherited),
          levelLabel: gain.display_id === 6 ? `Hint +${hintLvl}` : 'Gain'
        }
      }
    ];
  }

  if (gain.display_id === 31 || gain.display_id === 32) {
    const out: DecodedRewardItem[] = [];
    const skillIds = [gain.effect_value_1, gain.display_id === 32 ? gain.effect_value_2 : 0].filter(
      (id) => id > 0
    );
    for (const skillId of skillIds) {
      const sk = ctx.skills.get(skillId);
      const inherited = skillId >= 900000 && skillId < 1000000;
      out.push({
        kind: 'skill',
        label: `Chain #${gain.effect_value_0}`,
        tone: 'positive',
        skill: {
          skillId,
          name: sk?.name || `Skill ${skillId}`,
          icon: skillIcon(sk?.icon),
          rarity: skillRarity(sk, inherited),
          levelLabel: `Chain ${gain.effect_value_0}`
        }
      });
    }
    return out;
  }

  if (!tpl) {
    return [
      {
        kind: 'text',
        label: `Effect #${gain.display_id} (${gain.effect_value_0}, ${gain.effect_value_1})`,
        tone: 'neutral'
      }
    ];
  }

  const v0 = formatEffectArg(tpl.t0, gain.effect_value_0, ctx);
  const v1 = formatEffectArg(tpl.t1, gain.effect_value_1, ctx);
  const v2 = formatEffectArg(tpl.t2, gain.effect_value_2, ctx);

  let text = stripUnityTags(tpl.text);
  text = text.replace(/\{0\}/g, v0).replace(/\{1\}/g, v1).replace(/\{2\}/g, v2);
  text = text
    .replace(/\(Friendship cannot change for Support Cards not in your deck\)/i, '')
    .trim();

  const isNegative =
    gain.display_id === 2 ||
    gain.display_id === 17 ||
    gain.display_id === 18 ||
    gain.display_id === 20 ||
    gain.display_id === 34 ||
    gain.display_id === 35 ||
    gain.display_id === 36 ||
    gain.display_id === 38;
  const isNeutral = gain.display_id === 12 || gain.display_id === 21 || gain.display_id === 22;
  const isBadCondition =
    (gain.display_id === 9 || gain.display_id === 37 || gain.display_id === 40) &&
    [1, 2, 3, 4, 5, 6, 12, 19, 20].includes(gain.effect_value_0);

  const kind: DecodedRewardItem['kind'] =
    gain.display_id === 4 ||
    gain.display_id === 5 ||
    gain.display_id === 27 ||
    gain.display_id === 28 ||
    gain.display_id === 29 ||
    gain.display_id === 30 ||
    gain.display_id === 35 ||
    gain.display_id === 36
      ? 'bond'
      : gain.display_id === 9 ||
          gain.display_id === 10 ||
          gain.display_id === 15 ||
          gain.display_id === 16 ||
          gain.display_id === 37 ||
          gain.display_id === 40
        ? 'condition'
        : gain.display_id === 1 ||
            gain.display_id === 2 ||
            gain.display_id === 3 ||
            gain.display_id === 13 ||
            gain.display_id === 14 ||
            gain.display_id === 19 ||
            gain.display_id === 20 ||
            gain.display_id === 34 ||
            gain.display_id === 38 ||
            gain.display_id === 39
          ? 'param'
          : 'text';

  const gmColor: 'red' | 'blue' | 'yellow' | undefined =
    gain.display_id === 24
      ? gain.effect_value_0 === 1 || gain.effect_value_0 === 9040
        ? 'red'
        : gain.effect_value_0 === 2 || gain.effect_value_0 === 9041
          ? 'blue'
          : gain.effect_value_0 === 3 || gain.effect_value_0 === 9042
            ? 'yellow'
            : undefined
      : undefined;

  return [
    {
      kind,
      label: text,
      tone: isNegative || isBadCondition ? 'negative' : isNeutral ? 'neutral' : 'positive',
      ...(gmColor ? { gmColor } : {})
    }
  ];
}

export function decodeChoiceRewardOptions(
  options: readonly ChoiceRewardOptionPayload[],
  ctx: {
    skills: ReadonlyMap<number, SkillData>;
    charaNames?: ReadonlyMap<number, string>;
    conditions?: ReadonlyMap<number, string>;
    choiceRewards?: ReadonlyMap<number, MasterChoiceRewardTemplate>;
  }
): DecodedChoiceOption[] {
  return options.map((choice) => ({
    choiceNumber: choice.choice_number,
    branches: choice.branches.map((branch) => ({
      branchIndex: branch.branch_index,
      items: branch.gains.flatMap((gain) => decodeChoiceRewardGain(gain, ctx))
    }))
  }));
}
