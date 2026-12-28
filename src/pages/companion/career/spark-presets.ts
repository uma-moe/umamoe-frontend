import { scenarioLogo, skillIcon } from '@/lib/game-assets/art-links';
import type { SkillData } from '@/lib/game-data/skills/skills';
import { normalizeLoopSkillName } from '@/lib/lineage/loop/loop-skills-data';
import {
  sparkSourceSkill,
  stripPlusSuffix,
  type DecodedSparkFactor,
  type DecodedSparkRoll,
  type SparkWhiteCandidate
} from './career-sparks';

export const SPARK_PRESET_CODE_PREFIX = 'UMAMOE1.';
export const SPARK_PRESETS_STORAGE_KEY = 'uma:companion-spark-presets-v1';
export const ACTIVE_SPARK_PRESET_STORAGE_KEY = 'uma:companion-active-spark-preset-v1';
export const COMPARED_SPARK_PRESETS_STORAGE_KEY = 'uma:companion-compared-spark-presets-v1';
export const ACTIVE_SPARK_PRESET_UPDATED_EVENT = 'uma:active-spark-preset-updated';
export const USER_SPARK_PRESETS_UPDATED_EVENT = 'uma:user-spark-presets-updated';

export type SparkPresetGroup = 'general' | 'loop' | 'ladder' | 'imported';
export type LoopPresetSkillBucket = 'core' | 'flex' | 'ban';

export interface PresetSkillLookup {
  match(skillId: number, skillName?: string): LoopPresetSkillBucket | null;
}

export interface PresetMidCareerChecklistItem {
  skillId: number;
  name: string;
  icon?: string;
  bucket: 'core' | 'flex';
  tierTag?: string;
  isKey: boolean;
  status: 'learned' | 'hinted' | 'missing';
  hintLevel?: number;
  procPct: number;
}

export interface SparkSkillPreset {
  id: string;
  name: string;
  shortName?: string;
  group: SparkPresetGroup;
  use_loop: boolean;
  use_sp: boolean;
  spark_bases: number[];
  skill_ids: number[];
  nice_skill_ids: number[];
  avoid_skill_ids: number[];
  key_skill_ids?: number[];
  niche_skill_ids?: number[];
  tiers?: Readonly<Record<number, string>>;
  isDummy?: boolean;
}

export interface SparkPresetProvider {
  readonly kind: 'dummy' | 'live';
  getBuiltInPresets(): readonly SparkSkillPreset[];
  loadUserPresets(): SparkSkillPreset[];
  saveUserPresets(presets: readonly SparkSkillPreset[]): void;
  loadActivePresetId(): string;
  saveActivePresetId(presetId: string): void;
  loadComparedPresetIds?(): string[] | null;
  saveComparedPresetIds?(presetIds: readonly string[]): void;
}

export interface PresetRollFitSummary {
  preset: SparkSkillPreset;
  neededHits: number;
  neededTotal: number;
  niceHits: number;
  niceTotal: number;
  avoidHits: number;
  scenarioHits: number;
  scenarioTotal: number;
  usefulHits: number;
  hitNeededNames: string[];
  hitNiceNames: string[];
  hitAvoidNames: string[];
  fitScore: number;
}

export interface SparkPresetSkillMeta {
  skillId: number;
  sparkBase: number;
  name: string;
  iconId: number;
}

export interface ScenarioSparkBaseMeta {
  sparkBase: number;
  scenarioId: number;
  name: string;
}

export const SCENARIO_SPARK_BASES: readonly ScenarioSparkBaseMeta[] = [
  { sparkBase: 300010, scenarioId: 1, name: 'URA Finale' },
  { sparkBase: 300020, scenarioId: 2, name: 'Unity Cup' },
  { sparkBase: 300030, scenarioId: 4, name: 'TS Climax Scenario' },
  { sparkBase: 300040, scenarioId: 3, name: 'Our Grand Concert' },
  { sparkBase: 300050, scenarioId: 5, name: 'Grandmasters' }
] as const;

export const SCENARIO_SPARK_BASE_BY_ID: ReadonlyMap<number, ScenarioSparkBaseMeta> = new Map(
  SCENARIO_SPARK_BASES.map((entry) => [entry.sparkBase, entry])
);

const RAW_PRESET_SKILL_META: readonly [number, number, string, number][] = [
  [200012, 200010, 'Right-Handed ○', 10011],
  [200022, 200020, 'Left-Handed ○', 10011],
  [200132, 200130, 'Corner Recovery ○', 20021],
  [200152, 200150, 'Standard Distance ○', 10021],
  [200332, 200330, 'Corner Adept ○', 20011],
  [200352, 200350, 'Straightaway Adept', 20011],
  [200452, 200450, 'Prudent Positioning', 20051],
  [200462, 200460, 'Ramp Up', 20011],
  [200492, 200490, 'Nimble Navigator', 20041],
  [200512, 200510, 'Homestretch Haste', 20011],
  [200532, 200530, 'Early Lead', 20041],
  [200542, 200540, 'Fast-Paced', 20011],
  [200592, 200590, 'Position Pilfer', 20011],
  [200602, 200600, 'Slick Surge', 20041],
  [200632, 200630, 'Masterful Gambit', 20041],
  [200642, 200640, 'Straightaway Spurt', 20041],
  [200652, 200650, 'Sprinting Gear', 20041],
  [200962, 200960, 'Sprint Straightaways ○', 20011],
  [200972, 200970, 'Sprint Corners ○', 20011],
  [201032, 201030, 'Mile Straightaways ○', 20011],
  [201042, 201040, 'Mile Corners ○', 20011],
  [201072, 201070, 'Unyielding Spirit', 20011],
  [201082, 201080, 'Speed Eater', 20011],
  [201102, 201100, 'Medium Straightaways ○', 20011],
  [201112, 201110, 'Medium Corners ○', 20011],
  [201172, 201170, 'Long Straightaways ○', 20011],
  [201182, 201180, 'Long Corners ○', 20011],
  [201242, 201240, 'Front Runner Straightaways ○', 20011],
  [201252, 201250, 'Front Runner Corners ○', 20011],
  [201262, 201260, 'Dodging Danger', 20051],
  [201272, 201270, "Leader's Pride", 20011],
  [201312, 201310, 'Pace Chaser Straightaways ○', 20011],
  [201322, 201320, 'Pace Chaser Corners ○', 20011],
  [201382, 201380, 'Late Surger Straightaways ○', 20011],
  [201392, 201390, 'Late Surger Corners ○', 20011],
  [201412, 201410, '1,500,000 CC', 20011],
  [201452, 201450, 'End Closer Straightaways ○', 20011],
  [201462, 201460, 'End Closer Corners ○', 20011],
  [201522, 201520, 'Front Runner Savvy ○', 10051],
  [201591, 201590, 'Uma Stan', 20011],
  [201601, 201600, 'Groundwork', 20041],
  [201611, 201610, 'Tail Held High', 20011],
  [201651, 201650, 'Slipstream', 20011],
  [201661, 201660, "Playtime's Over!", 20011],
  [201902, 201900, 'Head-On', 20041],
  [202032, 202030, 'Risky Business', 20011],
  [202152, 202150, 'Full Throttle', 20011],
  [202161, 202160, 'Restraint', 20011],
  [202172, 202170, 'Downhill Speedster', 20011],
  [202192, 202190, 'All Set', 20011],
  [202372, 202370, 'On the Attack', 20041],
  [202392, 202390, 'Mad Dash', 20011],
  [202402, 202400, 'Leap Forward', 20011],
  [202452, 202450, 'Pedal to the Metal', 20011],
  [202462, 202460, 'Firm Resolve', 20011],
  [202472, 202470, 'Latch On', 20011],
  [202492, 202490, 'Sharp Steps', 20011],
  [202522, 202520, 'Break the Mold', 20011],
  [202552, 202550, 'High Speed', 20011],
  [202602, 202600, 'Ignition', 20011],
  [210052, 210050, 'Ignited Spirit WIT', 20011],
  [210091, 210080, 'Racing Spirit: Speed', 20011],
  [210101, 210090, 'Racing Spirit: Stamina', 20021],
  [210111, 210100, 'Racing Spirit: Power', 20041],
  [210131, 210120, 'Racing Spirit: Wit', 20051],
  [210262, 210260, "Sun's Blessing", 20011],
  [210282, 210280, "Earth's Blessing", 20011]
];

export const PRESET_SKILL_META_BY_ID = new Map<number, SparkPresetSkillMeta>();
export const PRESET_SKILL_META_BY_BASE = new Map<number, SparkPresetSkillMeta>();
export const PRESET_SKILL_META_BY_NAME = new Map<string, SparkPresetSkillMeta>();

for (const [skillId, sparkBase, name, iconId] of RAW_PRESET_SKILL_META) {
  const entry: SparkPresetSkillMeta = { skillId, sparkBase, name, iconId };
  PRESET_SKILL_META_BY_ID.set(skillId, entry);
  PRESET_SKILL_META_BY_ID.set(Math.floor(skillId / 10) * 10 + 1, entry);
  PRESET_SKILL_META_BY_BASE.set(sparkBase, entry);
  PRESET_SKILL_META_BY_NAME.set(normalizeLoopSkillName(stripPlusSuffix(name)), entry);
}

export const GENERAL_SPARK_PRESET: SparkSkillPreset = {
  id: 'general',
  name: 'General / CM',
  group: 'general',
  use_loop: false,
  use_sp: false,
  spark_bases: [],
  skill_ids: [],
  nice_skill_ids: [],
  avoid_skill_ids: [],
  isDummy: true
};

export const DUMMY_SPARK_PRESETS: readonly SparkSkillPreset[] = [
  GENERAL_SPARK_PRESET,
  {
    id: 'loop-front',
    name: 'Front',
    group: 'loop',
    use_loop: true,
    use_sp: true,
    spark_bases: [],
    skill_ids: [210101, 201262, 200452, 210052, 201601],
    nice_skill_ids: [201611, 202462, 202392, 202032, 201242, 201252],
    avoid_skill_ids: [],
    tiers: {
      210101: 'T0',
      201262: 'T0',
      200452: 'T0',
      210052: 'T0',
      201601: 'T0',
      201611: 'T1',
      202462: 'T1',
      202392: 'T1',
      202032: 'T1',
      201242: 'T1.5',
      201252: 'T1.5'
    },
    isDummy: true
  },
  {
    id: 'loop-pace',
    name: 'Pace',
    group: 'loop',
    use_loop: true,
    use_sp: true,
    spark_bases: [],
    skill_ids: [210101, 210111, 201591, 200492],
    nice_skill_ids: [201611, 202032, 201651, 201661, 201322, 201312, 201902],
    avoid_skill_ids: [],
    tiers: {
      210101: 'T0',
      210111: 'T0',
      201591: 'T0',
      200492: 'T0',
      201611: 'T1',
      202032: 'T1',
      201651: 'T1.5',
      201661: 'T1.5',
      201322: 'T1.5',
      201312: 'T1.5',
      201902: 'T1.5'
    },
    isDummy: true
  },
  {
    id: 'loop-late',
    name: 'Late',
    group: 'loop',
    use_loop: true,
    use_sp: true,
    spark_bases: [],
    skill_ids: [210101, 210111, 201591, 200492, 202452],
    nice_skill_ids: [201611, 202032, 202152, 201651, 201661, 200602, 201392, 201382, 201412],
    avoid_skill_ids: [],
    tiers: {
      210101: 'T0',
      210111: 'T0',
      201591: 'T0',
      200492: 'T0',
      202452: 'T0.5',
      201611: 'T1',
      202032: 'T1',
      202152: 'T1',
      201651: 'T1.5',
      201661: 'T1.5',
      200602: 'T1.5',
      201392: 'T1.5',
      201382: 'T1.5',
      201412: 'T1.5'
    },
    isDummy: true
  },
  {
    id: 'loop-end',
    name: 'End',
    group: 'loop',
    use_loop: true,
    use_sp: true,
    spark_bases: [],
    skill_ids: [210101, 210111, 201591, 200492],
    nice_skill_ids: [201611, 202032, 200642, 201651, 201661, 201462, 201452],
    avoid_skill_ids: [],
    tiers: {
      210101: 'T0',
      210111: 'T0',
      201591: 'T0',
      200492: 'T0',
      201611: 'T1',
      202032: 'T1',
      200642: 'T1',
      201651: 'T1.5',
      201661: 'T1.5',
      201462: 'T1.5',
      201452: 'T1.5'
    },
    isDummy: true
  },
  {
    id: 'ladder-front-9',
    name: '[FRONT] 9/9 Generics',
    shortName: 'Front 9/9',
    group: 'ladder',
    use_loop: true,
    use_sp: true,
    spark_bases: [],
    skill_ids: [200452, 201262, 201601, 210052, 201611, 201661, 202392, 210101, 202552],
    nice_skill_ids: [
      202462, 200462, 200532, 200542, 201242, 201252, 201272, 201522, 201651, 202032, 202161,
      202172, 210131, 210091, 201591, 210262, 200012, 200022
    ],
    avoid_skill_ids: [],
    niche_skill_ids: [202602],
    isDummy: true
  },
  {
    id: 'ladder-pace-9',
    name: '[PACE] 9/9 Generics',
    shortName: 'Pace 9/9',
    group: 'ladder',
    use_loop: true,
    use_sp: true,
    spark_bases: [],
    skill_ids: [201591, 210101, 200492, 200462, 201611, 201651, 201661, 202032, 210111],
    key_skill_ids: [201591, 210101, 200492],
    nice_skill_ids: [201322, 201601],
    avoid_skill_ids: [],
    niche_skill_ids: [
      201312, 202372, 201902, 202472, 202192, 201072, 200972, 201042, 201112, 201182, 201172,
      201102, 201032, 200962, 202172, 200652, 200022, 200012, 201082, 202602
    ],
    isDummy: true
  },
  {
    id: 'ladder-late-11',
    name: '[LATE] 11/11 Generics',
    shortName: 'Late 11/11',
    group: 'ladder',
    use_loop: true,
    use_sp: true,
    spark_bases: [],
    skill_ids: [
      200492, 201591, 202452, 210101, 200462, 201611, 201651, 201661, 202032, 202152, 210111
    ],
    key_skill_ids: [200492, 201591, 202452, 210101],
    nice_skill_ids: [200592, 200602, 201382, 201392, 201412, 202472],
    avoid_skill_ids: [],
    isDummy: true
  },
  {
    id: 'ladder-end-11',
    name: '[END] 11/11 Generics',
    shortName: 'End 11/11',
    group: 'ladder',
    use_loop: true,
    use_sp: true,
    spark_bases: [],
    skill_ids: [
      200492, 201591, 210101, 200462, 201611, 201651, 201661, 202032, 210111, 201452, 201462
    ],
    key_skill_ids: [200492, 201591, 210101],
    nice_skill_ids: [
      200642, 202492, 200632, 200512, 202402, 210262, 210282, 202602, 202522, 202552
    ],
    avoid_skill_ids: [],
    isDummy: true
  }
];

interface SparkPresetWire {
  n?: unknown;
  s?: unknown;
  i?: unknown;
  a?: unknown;
  b?: unknown;
  u?: unknown;
  k?: unknown;
  h?: unknown;
}

function sanitizeIdList(raw: unknown, seen?: Set<number>): number[] {
  if (!Array.isArray(raw)) return [];
  const out: number[] = [];
  const localSeen = seen ?? new Set<number>();
  for (const item of raw) {
    const n = typeof item === 'number' ? Math.trunc(item) : Number.NaN;
    if (Number.isFinite(n) && n > 0 && !localSeen.has(n)) {
      localSeen.add(n);
      out.push(n);
    }
  }
  return out;
}

function decodeBase64UrlToUtf8(payload: string): string {
  const cleaned = payload.trim().replace(/-/g, '+').replace(/_/g, '/');
  if (cleaned.length === 0 || cleaned.length % 4 === 1) {
    throw new Error('Invalid preset code payload.');
  }
  const padded =
    cleaned.length % 4 === 0 ? cleaned : cleaned + '='.repeat(4 - (cleaned.length % 4));
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function encodeUtf8ToBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeSparkPresetCode(rawCode: string): SparkSkillPreset {
  const trimmed = rawCode.trim();
  if (!trimmed.startsWith(SPARK_PRESET_CODE_PREFIX)) {
    throw new Error('Preset code must start with UMAMOE1.');
  }
  const payload = trimmed.slice(SPARK_PRESET_CODE_PREFIX.length);
  let parsed: SparkPresetWire;
  try {
    parsed = JSON.parse(decodeBase64UrlToUtf8(payload)) as SparkPresetWire;
  } catch {
    throw new Error('Could not decode UMAMOE1 preset payload.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid UMAMOE1 preset format.');
  }

  const name =
    typeof parsed.n === 'string' && parsed.n.trim().length > 0
      ? parsed.n.trim()
      : 'Imported Preset';
  const seenSkills = new Set<number>();
  const skill_ids = sanitizeIdList(parsed.s, seenSkills);
  const nice_skill_ids = sanitizeIdList(parsed.i, seenSkills);
  const avoid_skill_ids = sanitizeIdList(parsed.a, seenSkills);
  const spark_bases = sanitizeIdList(parsed.b);
  const neededSet = new Set(skill_ids);
  const key_skill_ids = sanitizeIdList(parsed.k).filter((id) => neededSet.has(id));
  const niche_skill_ids = sanitizeIdList(parsed.h, new Set(seenSkills));

  const rawUse = Array.isArray(parsed.u) ? parsed.u : null;
  const use_loop = rawUse && rawUse.length >= 1 ? Boolean(rawUse[0]) : false;
  const use_sp = rawUse && rawUse.length >= 2 ? Boolean(rawUse[1]) : true;

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
  const id = `imported-${slug || 'preset'}-${Date.now().toString(36)}`;

  return {
    id,
    name,
    group: 'imported',
    use_loop,
    use_sp,
    spark_bases,
    skill_ids,
    nice_skill_ids,
    avoid_skill_ids,
    ...(key_skill_ids.length > 0 ? { key_skill_ids } : {}),
    ...(niche_skill_ids.length > 0 ? { niche_skill_ids } : {})
  };
}

export function encodeSparkPresetCode(preset: SparkSkillPreset): string {
  const wire: Record<string, unknown> = {
    n: preset.name,
    s: preset.skill_ids,
    i: preset.nice_skill_ids,
    a: preset.avoid_skill_ids
  };
  if (preset.spark_bases.length > 0) {
    wire.b = preset.spark_bases;
  }
  wire.u = [preset.use_loop ? 1 : 0, preset.use_sp ? 1 : 0];
  if (preset.key_skill_ids && preset.key_skill_ids.length > 0) {
    wire.k = preset.key_skill_ids;
  }
  if (preset.niche_skill_ids && preset.niche_skill_ids.length > 0) {
    wire.h = preset.niche_skill_ids;
  }
  return `${SPARK_PRESET_CODE_PREFIX}${encodeUtf8ToBase64Url(JSON.stringify(wire))}`;
}

function normalizeSkillFamily(name: string): string {
  return normalizeLoopSkillName(
    stripPlusSuffix(name)
      .replace(/[○◎×]+$/u, '')
      .trim()
  );
}

export function createPresetSkillLookup(
  preset: SparkSkillPreset | null | undefined,
  skillsCatalog?: ReadonlyMap<number, SkillData>
): PresetSkillLookup {
  if (!preset || preset.group === 'general') {
    return {
      match: () => null
    };
  }

  const byExactId = new Map<number, LoopPresetSkillBucket>();
  const byGroupBase = new Map<number, LoopPresetSkillBucket>();
  const byName = new Map<string, LoopPresetSkillBucket>();

  const registerList = (ids: readonly number[], bucket: LoopPresetSkillBucket): void => {
    for (const sid of ids) {
      if (!byExactId.has(sid)) byExactId.set(sid, bucket);
      if (sid >= 200000 && sid < 300000) {
        const base = Math.floor(sid / 10);
        if (!byGroupBase.has(base)) byGroupBase.set(base, bucket);
      }
      const meta = resolvePresetSkillMeta(sid, skillsCatalog);
      if (meta.sparkBase && meta.sparkBase >= 200000 && meta.sparkBase < 300000) {
        const sparkGroup = Math.floor(meta.sparkBase / 10);
        if (!byGroupBase.has(sparkGroup)) byGroupBase.set(sparkGroup, bucket);
      }
      if (!meta.name.startsWith('Skill ')) {
        const norm = normalizeSkillFamily(meta.name);
        if (norm && !byName.has(norm)) byName.set(norm, bucket);
      }
    }
  };

  registerList(preset.skill_ids, 'core');
  registerList(preset.nice_skill_ids, 'flex');
  registerList(preset.avoid_skill_ids, 'ban');

  return {
    match(skillId: number, skillName?: string): LoopPresetSkillBucket | null {
      const trimmedName = skillName?.trim() ?? '';
      if (trimmedName.endsWith('×')) return null;

      if (Number.isFinite(skillId) && skillId > 0) {
        const direct = byExactId.get(skillId);
        if (direct) return direct;
        if (skillId >= 200000 && skillId < 300000) {
          const byGroup = byGroupBase.get(Math.floor(skillId / 10));
          if (byGroup) return byGroup;
        }
      }

      const resolvedName = trimmedName || skillsCatalog?.get(skillId)?.name || '';
      if (resolvedName) {
        const norm = normalizeSkillFamily(resolvedName);
        if (norm) {
          const matched = byName.get(norm);
          if (matched) return matched;
        }
      }
      return null;
    }
  };
}

export function buildPresetMidCareerChecklist(params: {
  preset: SparkSkillPreset;
  learnedSkills: ReadonlyArray<{ skillId: number; name: string; rarity?: string }>;
  skillHints: ReadonlyArray<{ skillId: number; name: string; hintLevel: number; rarity?: string }>;
  skillsCatalog?: ReadonlyMap<number, SkillData>;
}): PresetMidCareerChecklistItem[] {
  const { preset, learnedSkills, skillHints, skillsCatalog } = params;
  if (preset.group === 'general') return [];

  const learnedByGroup = new Map<number, { rarity?: string; name: string }>();
  const learnedByName = new Map<string, { rarity?: string; name: string }>();
  for (const learned of learnedSkills) {
    const sk = sparkSourceSkill(learned, skillsCatalog);
    if (sk.name.trim().endsWith('×')) continue;
    const isHigher = (prev?: { rarity?: string; name: string }): boolean => {
      if (!prev) return true;
      const rank = (r?: string, n?: string): number =>
        r === 'gold' || r === 'evolved' ? 3 : n?.trim().endsWith('◎') ? 2 : 1;
      return rank(sk.rarity, sk.name) > rank(prev.rarity, prev.name);
    };
    if (sk.skillId >= 200000 && sk.skillId < 300000) {
      const base = Math.floor(sk.skillId / 10);
      if (isHigher(learnedByGroup.get(base))) {
        learnedByGroup.set(base, { rarity: sk.rarity, name: sk.name });
      }
    }
    const norm = normalizeSkillFamily(sk.name);
    if (norm && isHigher(learnedByName.get(norm))) {
      learnedByName.set(norm, { rarity: sk.rarity, name: sk.name });
    }
  }

  const hintByGroup = new Map<number, number>();
  const hintByName = new Map<string, number>();
  for (const hint of skillHints) {
    if (hint.name.trim().endsWith('×')) continue;
    if (hint.skillId >= 200000 && hint.skillId < 300000) {
      const base = Math.floor(hint.skillId / 10);
      hintByGroup.set(base, Math.max(hintByGroup.get(base) ?? 0, hint.hintLevel));
    }
    const norm = normalizeSkillFamily(hint.name);
    if (norm) {
      hintByName.set(norm, Math.max(hintByName.get(norm) ?? 0, hint.hintLevel));
    }
  }

  const keySet = new Set(preset.key_skill_ids ?? []);
  const items: PresetMidCareerChecklistItem[] = [];
  const seenIds = new Set<number>();

  const pushEntry = (sid: number, bucket: 'core' | 'flex'): void => {
    if (seenIds.has(sid)) return;
    seenIds.add(sid);
    const meta = resolvePresetSkillMeta(sid, skillsCatalog);
    const base = sid >= 200000 && sid < 300000 ? Math.floor(sid / 10) : -1;
    const sparkGroup =
      meta.sparkBase && meta.sparkBase >= 200000 && meta.sparkBase < 300000
        ? Math.floor(meta.sparkBase / 10)
        : -1;
    const norm = meta.name.startsWith('Skill ') ? '' : normalizeSkillFamily(meta.name);

    const learned =
      (base > 0 ? learnedByGroup.get(base) : undefined) ??
      (sparkGroup > 0 ? learnedByGroup.get(sparkGroup) : undefined) ??
      (norm ? learnedByName.get(norm) : undefined);

    if (learned) {
      const procPct =
        learned.rarity === 'gold' || learned.rarity === 'evolved'
          ? 40
          : learned.name.trim().endsWith('◎')
            ? 25
            : 20;
      items.push({
        skillId: sid,
        name: meta.name,
        icon: meta.icon,
        bucket,
        tierTag: preset.tiers?.[sid],
        isKey: keySet.has(sid),
        status: 'learned',
        procPct
      });
      return;
    }

    const hintLevel =
      (base > 0 ? hintByGroup.get(base) : undefined) ??
      (sparkGroup > 0 ? hintByGroup.get(sparkGroup) : undefined) ??
      (norm ? hintByName.get(norm) : undefined);

    if (hintLevel !== undefined) {
      items.push({
        skillId: sid,
        name: meta.name,
        icon: meta.icon,
        bucket,
        tierTag: preset.tiers?.[sid],
        isKey: keySet.has(sid),
        status: 'hinted',
        hintLevel,
        procPct: 20
      });
      return;
    }

    items.push({
      skillId: sid,
      name: meta.name,
      icon: meta.icon,
      bucket,
      tierTag: preset.tiers?.[sid],
      isKey: keySet.has(sid),
      status: 'missing',
      procPct: 20
    });
  };

  for (const sid of preset.skill_ids) pushEntry(sid, 'core');
  for (const sid of preset.nice_skill_ids) pushEntry(sid, 'flex');

  return items;
}

export function resolvePresetSkillMeta(
  skillId: number,
  skillsCatalog?: ReadonlyMap<number, SkillData>
): { name: string; icon?: string; sparkBase?: number } {
  const cat = skillsCatalog?.get(skillId);
  const meta =
    PRESET_SKILL_META_BY_ID.get(skillId) ??
    PRESET_SKILL_META_BY_BASE.get(skillId) ??
    (cat
      ? PRESET_SKILL_META_BY_NAME.get(normalizeLoopSkillName(stripPlusSuffix(cat.name)))
      : undefined);

  const name = cat?.name ?? meta?.name ?? `Skill ${skillId}`;
  const icon =
    skillIcon(cat?.icon) ?? (meta ? skillIcon(`utx_ico_skill_${meta.iconId}`) : undefined);
  return { name, icon, sparkBase: meta?.sparkBase };
}

export function iconForSparkCandidate(
  cand: Pick<SparkWhiteCandidate, 'kind' | 'id' | 'name' | 'icon'>,
  skillsCatalog?: ReadonlyMap<number, SkillData>
): string | undefined {
  if (cand.icon) return cand.icon;
  if (cand.kind === 'scenario') {
    const byBase = SCENARIO_SPARK_BASE_BY_ID.get(cand.id);
    if (byBase) return scenarioLogo(byBase.scenarioId);
    if (cand.id >= 1 && cand.id <= 13) return scenarioLogo(cand.id);
    return undefined;
  }
  if (cand.kind === 'skill') {
    const direct = skillsCatalog?.get(cand.id);
    if (direct?.icon) return skillIcon(direct.icon);
    const byId = PRESET_SKILL_META_BY_ID.get(cand.id);
    if (byId) return skillIcon(`utx_ico_skill_${byId.iconId}`);
    const byName = PRESET_SKILL_META_BY_NAME.get(
      normalizeLoopSkillName(stripPlusSuffix(cand.name))
    );
    if (byName) return skillIcon(`utx_ico_skill_${byName.iconId}`);
  }
  return undefined;
}

export function matchPresetSkillToCandidate(
  skillId: number,
  candidates: readonly SparkWhiteCandidate[],
  skillsCatalog?: ReadonlyMap<number, SkillData>
): SparkWhiteCandidate | null {
  const base = Math.floor(skillId / 10);
  const exactKey = `skill:${base}`;
  const meta = resolvePresetSkillMeta(skillId, skillsCatalog);
  const targetNormName = normalizeLoopSkillName(stripPlusSuffix(meta.name));
  const hasKnownTargetName = Boolean(targetNormName && !targetNormName.startsWith('skill '));

  for (const cand of candidates) {
    if (cand.kind !== 'skill' || cand.isPlusVariant) continue;
    const candNorm = normalizeLoopSkillName(stripPlusSuffix(cand.name));
    const hasKnownCandName = Boolean(
      candNorm && !candNorm.startsWith('skill ') && !candNorm.startsWith('spark #')
    );
    if (cand.key === exactKey || Math.floor(cand.id / 10) === base) {
      if (!hasKnownTargetName || !hasKnownCandName || candNorm === targetNormName) {
        return cand;
      }
    }
  }

  if (hasKnownTargetName) {
    for (const cand of candidates) {
      if (cand.kind !== 'skill' || cand.isPlusVariant) continue;
      if (normalizeLoopSkillName(stripPlusSuffix(cand.name)) === targetNormName) {
        return cand;
      }
    }
  }

  return null;
}

/** Lists every wanted white spark. `goodWhiteKeys` is the part of them that is Good, not Core. */
export function deriveWhiteTargetsFromPreset(params: {
  preset: SparkSkillPreset;
  scenarioId: number;
  candidates: readonly SparkWhiteCandidate[];
  skillsCatalog?: ReadonlyMap<number, SkillData>;
}): { wantedWhiteKeys: Set<string>; goodWhiteKeys: Set<string> } {
  const { preset, scenarioId, candidates, skillsCatalog } = params;

  function targetKeyForSkill(skillId: number): string | null {
    const matched = matchPresetSkillToCandidate(skillId, candidates, skillsCatalog);
    if (matched) return matched.key;

    const meta = resolvePresetSkillMeta(skillId, skillsCatalog);
    if (!meta.name.startsWith('Skill ')) {
      return `skill:${normalizeLoopSkillName(stripPlusSuffix(meta.name))}`;
    }

    const base = Math.floor(skillId / 10);
    return base > 0 ? `skill:${base}` : null;
  }

  const coreKeys = new Set<string>();
  for (const skillId of preset.skill_ids) {
    const key = targetKeyForSkill(skillId);
    if (key) coreKeys.add(key);
  }

  for (const sparkBase of preset.spark_bases) {
    const scen = SCENARIO_SPARK_BASE_BY_ID.get(sparkBase);
    if (scen && scen.scenarioId === scenarioId) {
      coreKeys.add('scenario');
    }
  }

  // A list can hold the same skill as Core and Good. Core wins.
  const goodWhiteKeys = new Set<string>();
  for (const skillId of preset.nice_skill_ids) {
    const key = targetKeyForSkill(skillId);
    if (key && !coreKeys.has(key)) goodWhiteKeys.add(key);
  }

  return { wantedWhiteKeys: new Set([...coreKeys, ...goodWhiteKeys]), goodWhiteKeys };
}

function rollWhiteMatchesSkillId(
  factor: DecodedSparkFactor,
  skillId: number,
  skillsCatalog?: ReadonlyMap<number, SkillData>
): boolean {
  if (factor.whiteKind !== 'skill') return false;
  const meta = resolvePresetSkillMeta(skillId, skillsCatalog);
  const targetNorm = normalizeLoopSkillName(stripPlusSuffix(meta.name));
  const factorNorm = normalizeLoopSkillName(stripPlusSuffix(factor.name));
  const hasKnownTarget = Boolean(targetNorm && !targetNorm.startsWith('skill '));
  const hasKnownFactor = Boolean(
    factorNorm && !factorNorm.startsWith('skill ') && !factorNorm.startsWith('spark #')
  );
  if (hasKnownTarget && hasKnownFactor) {
    return factorNorm === targetNorm;
  }
  const factorBase = Math.floor(factor.id / 100);
  const skillBase = Math.floor(skillId / 10);
  if (factorBase === skillBase || Math.floor(factor.id / 10) === skillId) {
    return true;
  }
  if (meta.sparkBase && Math.floor(factor.id / 10) === meta.sparkBase) {
    return true;
  }
  return false;
}

export function evaluateRollAcrossPresets(params: {
  roll: DecodedSparkRoll;
  scenarioId: number;
  presets: readonly SparkSkillPreset[];
  skillsCatalog?: ReadonlyMap<number, SkillData>;
}): PresetRollFitSummary[] {
  const { roll, scenarioId, presets, skillsCatalog } = params;
  const results: PresetRollFitSummary[] = [];

  for (const preset of presets) {
    if (preset.group === 'general') continue;
    const hitNeededNames: string[] = [];
    const hitNiceNames: string[] = [];
    const hitAvoidNames: string[] = [];
    const matchedFactorIds = new Set<number>();

    for (const sid of preset.skill_ids) {
      const hit = roll.whites.find(
        (w) => !matchedFactorIds.has(w.id) && rollWhiteMatchesSkillId(w, sid, skillsCatalog)
      );
      if (hit) {
        matchedFactorIds.add(hit.id);
        hitNeededNames.push(hit.name);
      }
    }

    let scenarioHits = 0;
    const scenarioTotal = preset.spark_bases.length;
    if (scenarioTotal > 0) {
      const scenWhite = roll.whites.find((w) => w.whiteKind === 'scenario');
      if (scenWhite) {
        const matchesCurrent = preset.spark_bases.some((base) => {
          const meta = SCENARIO_SPARK_BASE_BY_ID.get(base);
          return meta?.scenarioId === scenarioId;
        });
        if (matchesCurrent) {
          scenarioHits = 1;
          hitNeededNames.push(scenWhite.name);
        }
      }
    }

    for (const sid of preset.nice_skill_ids) {
      const hit = roll.whites.find(
        (w) => !matchedFactorIds.has(w.id) && rollWhiteMatchesSkillId(w, sid, skillsCatalog)
      );
      if (hit) {
        matchedFactorIds.add(hit.id);
        hitNiceNames.push(hit.name);
      }
    }

    for (const sid of preset.avoid_skill_ids) {
      const hit = roll.whites.find((w) => rollWhiteMatchesSkillId(w, sid, skillsCatalog));
      if (hit) {
        hitAvoidNames.push(hit.name);
      }
    }

    const neededHits = hitNeededNames.length;
    const neededTotal = preset.skill_ids.length + scenarioTotal;
    const niceHits = hitNiceNames.length;
    const niceTotal = preset.nice_skill_ids.length;
    const avoidHits = hitAvoidNames.length;
    const usefulHits = neededHits + niceHits;
    const neededRatio = neededTotal > 0 ? neededHits / neededTotal : 0;
    const fitScore = neededHits * 10 + niceHits * 3.5 + neededRatio * 4 - avoidHits * 4;

    results.push({
      preset,
      neededHits,
      neededTotal,
      niceHits,
      niceTotal,
      avoidHits,
      scenarioHits,
      scenarioTotal,
      usefulHits,
      hitNeededNames,
      hitNiceNames,
      hitAvoidNames,
      fitScore
    });
  }

  return results.sort(
    (a, b) =>
      b.fitScore - a.fitScore ||
      b.neededHits - a.neededHits ||
      b.usefulHits - a.usefulHits ||
      a.preset.name.localeCompare(b.preset.name)
  );
}

export function mergeSparkPresets(
  builtIn: readonly SparkSkillPreset[],
  user: readonly SparkSkillPreset[]
): SparkSkillPreset[] {
  const userById = new Map(user.map((preset) => [preset.id, preset]));
  const builtInIds = new Set(builtIn.map((preset) => preset.id));
  const mergedBuiltIns = builtIn.map((preset) => {
    const override = userById.get(preset.id);
    if (!override) return preset;
    return {
      ...preset,
      ...override,
      group: preset.group,
      isDummy: preset.isDummy
    };
  });
  const customOnly = user.filter((preset) => !builtInIds.has(preset.id));
  return [...mergedBuiltIns, ...customOnly];
}

export function createDummySparkPresetProvider(): SparkPresetProvider {
  return {
    kind: 'dummy',
    getBuiltInPresets(): readonly SparkSkillPreset[] {
      return DUMMY_SPARK_PRESETS;
    },
    loadUserPresets(): SparkSkillPreset[] {
      if (typeof window === 'undefined') return [];
      try {
        const raw = window.localStorage.getItem(SPARK_PRESETS_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter(
          (item): item is SparkSkillPreset =>
            Boolean(item) &&
            typeof item === 'object' &&
            typeof item.id === 'string' &&
            typeof item.name === 'string' &&
            Array.isArray(item.skill_ids) &&
            Array.isArray(item.nice_skill_ids) &&
            Array.isArray(item.avoid_skill_ids)
        );
      } catch {
        return [];
      }
    },
    saveUserPresets(presets: readonly SparkSkillPreset[]): void {
      if (typeof window === 'undefined') return;
      try {
        window.localStorage.setItem(SPARK_PRESETS_STORAGE_KEY, JSON.stringify(presets));
        window.dispatchEvent(new CustomEvent(USER_SPARK_PRESETS_UPDATED_EVENT));
      } catch {
        return;
      }
    },
    loadActivePresetId(): string {
      if (typeof window === 'undefined') return 'loop-pace';
      try {
        return window.localStorage.getItem(ACTIVE_SPARK_PRESET_STORAGE_KEY) || 'loop-pace';
      } catch {
        return 'loop-pace';
      }
    },
    saveActivePresetId(presetId: string): void {
      if (typeof window === 'undefined') return;
      try {
        window.localStorage.setItem(ACTIVE_SPARK_PRESET_STORAGE_KEY, presetId);
        window.dispatchEvent(
          new CustomEvent(ACTIVE_SPARK_PRESET_UPDATED_EVENT, { detail: presetId })
        );
      } catch {
        return;
      }
    },
    loadComparedPresetIds(): string[] | null {
      if (typeof window === 'undefined') return null;
      try {
        const raw = window.localStorage.getItem(COMPARED_SPARK_PRESETS_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return null;
        return parsed.filter((id): id is string => typeof id === 'string');
      } catch {
        return null;
      }
    },
    saveComparedPresetIds(presetIds: readonly string[]): void {
      if (typeof window === 'undefined') return;
      try {
        window.localStorage.setItem(COMPARED_SPARK_PRESETS_STORAGE_KEY, JSON.stringify(presetIds));
      } catch {
        return;
      }
    }
  };
}
