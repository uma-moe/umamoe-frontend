import { type CharacterData } from '@/lib/game-data/characters';
import { aptitudeGrade } from '@/lib/profile/profile-display';
import { fetchCompanionVeterans } from '@/lib/race/capture/companion-team-trials';
import type { VeteranRecord } from '@/lib/veterans/generated/veteran-record';
import { veteranRepository } from '@/lib/veterans/collection/veteran-repository';
import {
  profileRepository,
  type ProfileResponse,
  type ProfileVeteran
} from '@/pages/profile/profile-repository';
import { MAX_TIER_FAN_COUNT } from '@/pages/simulator/requests/race-sim-request';

export type TtCategory = 'sprint' | 'mile' | 'medium' | 'long' | 'dirt';

export const TT_CATEGORIES: readonly TtCategory[] = ['sprint', 'mile', 'medium', 'long', 'dirt'];

export interface TtCategoryMeta {
  id: TtCategory;
  label: string;
  shortLabel: string;
  distanceLabel: string;
  distanceType: number;
  surface: 'Turf' | 'Dirt';
  distanceIndex: 0 | 1 | 2 | 3;
  groundIndex: 0 | 1;
}

export const TT_CATEGORY_META: Readonly<Record<TtCategory, TtCategoryMeta>> = {
  sprint: {
    id: 'sprint',
    label: 'Sprint',
    shortLabel: 'Sprint',
    distanceLabel: '1000-1400m Turf',
    distanceType: 1,
    surface: 'Turf',
    distanceIndex: 0,
    groundIndex: 0
  },
  mile: {
    id: 'mile',
    label: 'Mile',
    shortLabel: 'Mile',
    distanceLabel: '1500-1800m Turf',
    distanceType: 2,
    surface: 'Turf',
    distanceIndex: 1,
    groundIndex: 0
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    shortLabel: 'Med',
    distanceLabel: '2000-2400m Turf',
    distanceType: 3,
    surface: 'Turf',
    distanceIndex: 2,
    groundIndex: 0
  },
  long: {
    id: 'long',
    label: 'Long',
    shortLabel: 'Long',
    distanceLabel: '2500-3600m Turf',
    distanceType: 4,
    surface: 'Turf',
    distanceIndex: 3,
    groundIndex: 0
  },
  dirt: {
    id: 'dirt',
    label: 'Dirt',
    shortLabel: 'Dirt',
    distanceLabel: '1600-1800m Dirt',
    distanceType: 5,
    surface: 'Dirt',
    distanceIndex: 1,
    groundIndex: 1
  }
};

export type RunningStyleCode = 1 | 2 | 3 | 4 | 5;
export type RunningStyleWire = 'Nige' | 'Senko' | 'Sashi' | 'Oikomi' | 'Oonige';

export const TT_RUNNING_STYLE_OPTIONS: ReadonlyArray<{
  code: RunningStyleCode;
  wire: RunningStyleWire;
  label: string;
  shortLabel: string;
}> = [
  { code: 1, wire: 'Nige', label: 'Front Runner', shortLabel: 'Front' },
  { code: 2, wire: 'Senko', label: 'Pace Chaser', shortLabel: 'Pace' },
  { code: 3, wire: 'Sashi', label: 'Late Surger', shortLabel: 'Late' },
  { code: 4, wire: 'Oikomi', label: 'End Closer', shortLabel: 'End' },
  { code: 5, wire: 'Oonige', label: 'Runaway (Oonige)', shortLabel: 'Runaway' }
];

const WIRE_BY_STYLE_CODE: Readonly<Record<RunningStyleCode, RunningStyleWire>> = {
  1: 'Nige',
  2: 'Senko',
  3: 'Sashi',
  4: 'Oikomi',
  5: 'Oonige'
};

export type TtCandidateSource = 'companion' | 'profile' | 'indexeddb' | 'replay' | 'stadium';

export interface TtVeteranStats {
  speed: number;
  stamina: number;
  power: number;
  guts: number;
  wisdom: number;
}

export interface TtVeteranAptitudes {
  distance: [number, number, number, number];
  running_style: [number, number, number, number];
  ground: [number, number];
}

export interface TtVeteranSkill {
  skill_id: number;
  level: number;
}

export interface TtVeteranCandidate {
  id: string;
  source: TtCandidateSource;
  sources: TtCandidateSource[];
  trainedCharaId: number | null;
  cardId: number;
  charaId: number;
  name: string;
  subtitle?: string;
  rankScore: number | null;
  scenarioId: number | null;
  fans: number;
  wins: number;
  runningStyle: RunningStyleCode;
  stats: TtVeteranStats;
  aptitudes: TtVeteranAptitudes;
  skills: TtVeteranSkill[];
  buildSignature: string;
  createdAt?: string | null;
}

export interface TtRunnerWire {
  source_input_index: number;
  team_member_id: number | null;
  has_viewer_id: boolean;
  frame_order: number;
  popularity: number;
  stats: TtVeteranStats;
  running_style: RunningStyleWire;
  motivation: number;
  team_id: number;
  single_mode_team_rank: number;
  single_mode_win_count: number;
  fan_count: number | null;
  aptitudes: TtVeteranAptitudes;
  skills: TtVeteranSkill[];
}

export const TT_ELIGIBLE_MIN_APTITUDE = 6;

const SOURCE_PRIORITY: Readonly<Record<TtCandidateSource, number>> = {
  companion: 5,
  profile: 4,
  indexeddb: 3,
  stadium: 2,
  replay: 1
};

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asInt(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? Math.trunc(num) : null;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = asInt(value);
  if (parsed === null) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function normalizeRunningStyleCode(value: unknown): RunningStyleCode {
  const num = clampInt(value, 1, 5, 1);
  return num as RunningStyleCode;
}

export function runningStyleWire(code: RunningStyleCode): RunningStyleWire {
  return WIRE_BY_STYLE_CODE[code] ?? 'Nige';
}

export function runningStyleLabel(code: RunningStyleCode, short = false): string {
  const option = TT_RUNNING_STYLE_OPTIONS.find((item) => item.code === code);
  if (!option) return short ? 'Front' : 'Front Runner';
  return short ? option.shortLabel : option.label;
}

export function clampAptitudeNumber(value: unknown, fallback = 5): number {
  return clampInt(value, 1, 8, fallback);
}

export function resolveCharaId(
  cardId: number | null | undefined,
  characters?: ReadonlyMap<number, CharacterData>,
  explicitCharaId?: number | null
): number {
  if (explicitCharaId && explicitCharaId > 0) return Math.trunc(explicitCharaId);
  if (cardId && cardId > 0) {
    const entry = characters?.get(cardId) as
      (CharacterData & { chara_id?: unknown; charaId?: unknown }) | undefined;
    if (entry) {
      const explicit = asInt(entry.chara_id ?? entry.charaId);
      if (explicit !== null && explicit > 0) return explicit;
      const numericId = Number(entry.id);
      if (Number.isFinite(numericId) && numericId > 0) {
        return numericId >= 10_000 ? Math.floor(numericId / 100) : Math.trunc(numericId);
      }
    }
    return cardId >= 10_000 ? Math.floor(cardId / 100) : Math.trunc(cardId);
  }
  return 0;
}

export function resolveCharacterName(
  cardId: number | null | undefined,
  characters?: ReadonlyMap<number, CharacterData>,
  fallbackName?: string | null
): { name: string; subtitle?: string } {
  if (cardId && cardId > 0) {
    const entry = characters?.get(cardId);
    if (entry?.name) {
      return { name: entry.name, subtitle: entry.subtitle };
    }
  }
  if (fallbackName && fallbackName.trim()) {
    return { name: fallbackName.trim() };
  }
  return { name: cardId ? `Uma ${cardId}` : 'Unknown Uma' };
}

export function normalizeSkillsForWire(rawSkills: readonly TtVeteranSkill[]): TtVeteranSkill[] {
  const byId = new Map<number, number>();
  for (const item of rawSkills) {
    const skillId = asInt(item.skill_id);
    if (skillId === null || skillId <= 0) continue;
    const level = clampInt(item.level, 1, 6, 1);
    const prev = byId.get(skillId);
    if (prev === undefined || level > prev) {
      byId.set(skillId, level);
    }
  }
  return [...byId.entries()]
    .sort((a, b) => a[0] - b[0])
    .slice(0, 256)
    .map(([skill_id, level]) => ({ skill_id, level }));
}

function parseSkillsFromRecord(raw: JsonRecord): TtVeteranSkill[] {
  const out: TtVeteranSkill[] = [];
  const skillArray = Array.isArray(raw.skill_array)
    ? raw.skill_array
    : Array.isArray(raw.skillArray)
      ? raw.skillArray
      : null;

  if (skillArray) {
    for (const item of skillArray) {
      if (typeof item === 'number') {
        const encoded = Math.trunc(item);
        if (encoded > 0) {
          out.push({ skill_id: Math.floor(encoded / 10), level: clampInt(encoded % 10, 1, 6, 1) });
        }
      } else if (isRecord(item)) {
        const skillId = asInt(item.skill_id ?? item.skillId ?? item.id);
        if (skillId !== null && skillId > 0) {
          out.push({ skill_id: skillId, level: clampInt(item.level, 1, 6, 1) });
        }
      }
    }
    return normalizeSkillsForWire(out);
  }

  const flatSkills = Array.isArray(raw.skills) ? raw.skills : null;
  if (flatSkills) {
    for (const item of flatSkills) {
      if (typeof item === 'number') {
        const encoded = Math.trunc(item);
        if (encoded > 0) {
          out.push({ skill_id: Math.floor(encoded / 10), level: clampInt(encoded % 10, 1, 6, 1) });
        }
      } else if (isRecord(item)) {
        const skillId = asInt(item.skill_id ?? item.skillId ?? item.id);
        if (skillId !== null && skillId > 0) {
          out.push({ skill_id: skillId, level: clampInt(item.level, 1, 6, 1) });
        }
      }
    }
  }

  return normalizeSkillsForWire(out);
}

export function computeBuildSignature(
  candidate: Pick<TtVeteranCandidate, 'cardId' | 'stats' | 'runningStyle' | 'aptitudes' | 'skills'>
): string {
  const skills = normalizeSkillsForWire(candidate.skills).map((s) => `${s.skill_id}:${s.level}`);
  return JSON.stringify([
    candidate.cardId,
    candidate.stats.speed,
    candidate.stats.stamina,
    candidate.stats.power,
    candidate.stats.guts,
    candidate.stats.wisdom,
    candidate.runningStyle,
    candidate.aptitudes.distance,
    candidate.aptitudes.running_style,
    candidate.aptitudes.ground,
    skills
  ]);
}

function parseWinCount(raw: JsonRecord): number {
  const singleModeWins = asInt(raw.single_mode_win_count);
  if (singleModeWins !== null && singleModeWins >= 0) return singleModeWins;
  const wins = asInt(raw.wins);
  if (wins !== null && wins >= 0) return wins;
  if (Array.isArray(raw.race_result_list)) return raw.race_result_list.length;
  if (Array.isArray(raw.race_results)) return raw.race_results.length;
  if (Array.isArray(raw.win_saddle_id_array)) return raw.win_saddle_id_array.length;
  return 0;
}

export function candidateFromRawRecord(
  rawInput: unknown,
  source: TtCandidateSource,
  characters?: ReadonlyMap<number, CharacterData>
): TtVeteranCandidate | null {
  if (!isRecord(rawInput)) return null;
  const rawStats = isRecord(rawInput.stats) ? rawInput.stats : rawInput;
  const speed = asInt(rawStats.speed);
  const stamina = asInt(rawStats.stamina);
  const power = asInt(rawStats.power ?? rawStats.pow);
  const guts = asInt(rawStats.guts);
  const wisdom = asInt(rawStats.wisdom ?? rawStats.wiz ?? rawStats.wit);

  if (
    speed === null ||
    stamina === null ||
    power === null ||
    guts === null ||
    wisdom === null ||
    speed <= 0 ||
    stamina <= 0 ||
    power <= 0 ||
    guts <= 0 ||
    wisdom <= 0
  ) {
    return null;
  }

  const cardId = asInt(rawInput.card_id ?? rawInput.cardId) ?? 0;
  const explicitCharaId = asInt(rawInput.chara_id ?? rawInput.charaId);
  const charaId = resolveCharaId(cardId, characters, explicitCharaId);
  if (cardId <= 0 && charaId <= 0) return null;

  const trainedCharaId = asInt(rawInput.trained_chara_id ?? rawInput.trainedCharaId);
  const runningStyle = normalizeRunningStyleCode(
    rawInput.running_style ?? rawInput.runningStyle ?? 1
  );

  const rawAptitudes = isRecord(rawInput.aptitudes) ? rawInput.aptitudes : null;
  const distArr = Array.isArray(rawAptitudes?.distance) ? rawAptitudes.distance : null;
  const styleArr = Array.isArray(rawAptitudes?.running_style) ? rawAptitudes.running_style : null;
  const groundArr = Array.isArray(rawAptitudes?.ground) ? rawAptitudes.ground : null;

  const aptitudes: TtVeteranAptitudes = {
    distance: [
      clampAptitudeNumber(distArr?.[0] ?? rawInput.proper_distance_short, 5),
      clampAptitudeNumber(distArr?.[1] ?? rawInput.proper_distance_mile, 5),
      clampAptitudeNumber(distArr?.[2] ?? rawInput.proper_distance_middle, 5),
      clampAptitudeNumber(distArr?.[3] ?? rawInput.proper_distance_long, 5)
    ],
    running_style: [
      clampAptitudeNumber(styleArr?.[0] ?? rawInput.proper_running_style_nige, 5),
      clampAptitudeNumber(styleArr?.[1] ?? rawInput.proper_running_style_senko, 5),
      clampAptitudeNumber(styleArr?.[2] ?? rawInput.proper_running_style_sashi, 5),
      clampAptitudeNumber(styleArr?.[3] ?? rawInput.proper_running_style_oikomi, 5)
    ],
    ground: [
      clampAptitudeNumber(groundArr?.[0] ?? rawInput.proper_ground_turf, 5),
      clampAptitudeNumber(groundArr?.[1] ?? rawInput.proper_ground_dirt, 1)
    ]
  };

  const stats: TtVeteranStats = {
    speed: clampInt(speed, 1, 3000, 1),
    stamina: clampInt(stamina, 1, 3000, 1),
    power: clampInt(power, 1, 3000, 1),
    guts: clampInt(guts, 1, 3000, 1),
    wisdom: clampInt(wisdom, 1, 3000, 1)
  };

  const skills = parseSkillsFromRecord(rawInput);
  const buildSignature = computeBuildSignature({
    cardId,
    stats,
    runningStyle,
    aptitudes,
    skills
  });

  const { name, subtitle } = resolveCharacterName(
    cardId,
    characters,
    asString(rawInput.name ?? rawInput.chara_name ?? rawInput.characterName)
  );

  const id =
    trainedCharaId !== null && trainedCharaId > 0
      ? `trained:${trainedCharaId}`
      : `build:${buildSignature}`;

  return {
    id,
    source,
    sources: [source],
    trainedCharaId: trainedCharaId !== null && trainedCharaId > 0 ? trainedCharaId : null,
    cardId,
    charaId,
    name,
    subtitle,
    rankScore: asInt(rawInput.rank_score ?? rawInput.rankScore),
    scenarioId: asInt(rawInput.scenario_id ?? rawInput.scenarioId),
    fans: clampInt(rawInput.fans ?? rawInput.fan_count, 0, Number.MAX_SAFE_INTEGER, 0),
    wins: parseWinCount(rawInput),
    runningStyle,
    stats,
    aptitudes,
    skills,
    buildSignature,
    createdAt: asString(
      rawInput.create_time ?? rawInput.creation_time ?? rawInput.createdAt ?? rawInput.retired_at
    )
  };
}

export function candidateFromProfileVeteran(
  veteran: ProfileVeteran,
  characters?: ReadonlyMap<number, CharacterData>
): TtVeteranCandidate | null {
  return candidateFromRawRecord(veteran, 'profile', characters);
}

export function candidateFromIndexedDbRecord(
  record: VeteranRecord,
  characters?: ReadonlyMap<number, CharacterData>
): TtVeteranCandidate | null {
  const raw = isRecord(record.rawSource) ? record.rawSource : {};
  const merged: JsonRecord = {
    ...raw,
    trained_chara_id: record.trainedCharaId ?? raw.trained_chara_id ?? raw.trainedCharaId,
    card_id: record.cardId || raw.card_id || raw.cardId,
    name: record.name ?? raw.name,
    scenario_id: record.scenarioId ?? raw.scenario_id ?? raw.scenarioId,
    rank_score: record.rankScore ?? raw.rank_score ?? raw.rankScore,
    create_time: record.createdAt ?? raw.create_time ?? raw.creation_time,
    speed: record.stats.speed || raw.speed,
    stamina: record.stats.stamina || raw.stamina,
    power: record.stats.power || raw.power,
    guts: record.stats.guts || raw.guts,
    wiz: record.stats.wisdom || raw.wiz || raw.wisdom,
    skill_array:
      record.skills.length > 0
        ? record.skills.map((s) => ({ skill_id: s.id, level: s.level }))
        : raw.skill_array
  };
  return candidateFromRawRecord(merged, 'indexeddb', characters);
}

function mergeTwoCandidates(
  existing: TtVeteranCandidate,
  incoming: TtVeteranCandidate
): TtVeteranCandidate {
  const sources = [...new Set<TtCandidateSource>([...existing.sources, ...incoming.sources])];
  const incomingPreferred =
    SOURCE_PRIORITY[incoming.source] > SOURCE_PRIORITY[existing.source] ||
    (SOURCE_PRIORITY[incoming.source] === SOURCE_PRIORITY[existing.source] &&
      incoming.skills.length > existing.skills.length);

  const primary = incomingPreferred ? incoming : existing;
  const secondary = incomingPreferred ? existing : incoming;

  return {
    ...primary,
    sources,
    name: primary.name || secondary.name,
    subtitle: primary.subtitle ?? secondary.subtitle,
    rankScore: primary.rankScore ?? secondary.rankScore,
    scenarioId: primary.scenarioId ?? secondary.scenarioId,
    fans: primary.fans > 0 ? primary.fans : secondary.fans,
    wins: Math.max(primary.wins, secondary.wins),
    skills: primary.skills.length >= secondary.skills.length ? primary.skills : secondary.skills,
    createdAt: primary.createdAt ?? secondary.createdAt
  };
}

export function deduplicateVeteranCandidates(
  candidates: readonly TtVeteranCandidate[]
): TtVeteranCandidate[] {
  const byKey = new Map<string, TtVeteranCandidate>();
  const bySignature = new Map<string, string>();

  for (const candidate of candidates) {
    const trainedKey =
      candidate.trainedCharaId !== null && candidate.trainedCharaId > 0
        ? `trained:${candidate.trainedCharaId}`
        : null;
    const matchedKey =
      (trainedKey && byKey.has(trainedKey) ? trainedKey : undefined) ??
      bySignature.get(candidate.buildSignature);

    if (matchedKey) {
      const current = byKey.get(matchedKey)!;
      const merged = mergeTwoCandidates(current, candidate);
      const nextKey =
        merged.trainedCharaId !== null && merged.trainedCharaId > 0
          ? `trained:${merged.trainedCharaId}`
          : matchedKey;
      if (nextKey !== matchedKey) {
        byKey.delete(matchedKey);
      }
      byKey.set(nextKey, merged);
      bySignature.set(merged.buildSignature, nextKey);
    } else {
      const key = trainedKey ?? `build:${candidate.buildSignature}`;
      byKey.set(key, candidate);
      bySignature.set(candidate.buildSignature, key);
    }
  }

  return [...byKey.values()].sort(
    (a, b) =>
      (b.rankScore ?? 0) - (a.rankScore ?? 0) ||
      statTotal(b) - statTotal(a) ||
      a.name.localeCompare(b.name)
  );
}

export function statTotal(candidate: Pick<TtVeteranCandidate, 'stats'>): number {
  return (
    candidate.stats.speed +
    candidate.stats.stamina +
    candidate.stats.power +
    candidate.stats.guts +
    candidate.stats.wisdom
  );
}

export function aptitudeGradeForCategory(
  candidate: Pick<TtVeteranCandidate, 'aptitudes'>,
  category: TtCategory
): {
  distance: number;
  ground: number;
  min: number;
  distanceGrade: string;
  groundGrade: string;
} {
  const meta = TT_CATEGORY_META[category];
  const distance = candidate.aptitudes.distance[meta.distanceIndex] ?? 1;
  const ground = candidate.aptitudes.ground[meta.groundIndex] ?? 1;
  return {
    distance,
    ground,
    min: Math.min(distance, ground),
    distanceGrade: aptitudeGrade(distance),
    groundGrade: aptitudeGrade(ground)
  };
}

export function styleAptitudeForStyle(
  candidate: Pick<TtVeteranCandidate, 'aptitudes'>,
  style: RunningStyleCode
): { value: number; grade: string } {
  const index = style === 5 ? 0 : Math.min(3, Math.max(0, style - 1));
  const value = candidate.aptitudes.running_style[index] ?? 1;
  return { value, grade: aptitudeGrade(value) };
}

export function isEligibleForCategory(
  candidate: Pick<TtVeteranCandidate, 'aptitudes'>,
  category: TtCategory,
  minGrade = TT_ELIGIBLE_MIN_APTITUDE
): boolean {
  return aptitudeGradeForCategory(candidate, category).min >= minGrade;
}

export function veteranToRunnerInput(
  candidate: TtVeteranCandidate,
  sourceInputIndex: number,
  overrides?: { runningStyle?: RunningStyleCode; teamMemberId?: number | null }
): TtRunnerWire {
  const style = overrides?.runningStyle ?? candidate.runningStyle;
  return {
    source_input_index: sourceInputIndex,
    team_member_id: overrides?.teamMemberId ?? null,
    has_viewer_id: false,
    frame_order: 1,
    popularity: 0,
    stats: {
      speed: clampInt(candidate.stats.speed, 1, 3000, 1),
      stamina: clampInt(candidate.stats.stamina, 1, 3000, 1),
      power: clampInt(candidate.stats.power, 1, 3000, 1),
      guts: clampInt(candidate.stats.guts, 1, 3000, 1),
      wisdom: clampInt(candidate.stats.wisdom, 1, 3000, 1)
    },
    running_style: runningStyleWire(style),
    motivation: 3,
    team_id: 1,
    single_mode_team_rank: 0,
    single_mode_win_count: Math.max(0, Math.trunc(candidate.wins)),
    fan_count: candidate.fans > 0 ? candidate.fans : MAX_TIER_FAN_COUNT,
    aptitudes: {
      distance: [...candidate.aptitudes.distance] as [number, number, number, number],
      running_style: [...candidate.aptitudes.running_style] as [number, number, number, number],
      ground: [...candidate.aptitudes.ground] as [number, number]
    },
    skills: normalizeSkillsForWire(candidate.skills)
  };
}

export interface MergeVeteranSourcesOptions {
  accountId?: string | null;
  companionOrigin?: string | null;
  workspaceId?: string;
  characters?: ReadonlyMap<number, CharacterData>;
  profileLoader?: (accountId: string) => Promise<ProfileResponse>;
  companionLoader?: (origin?: string) => Promise<Record<string, unknown>[] | null>;
  localLoader?: (workspaceId: string) => Promise<VeteranRecord[]>;
}

export interface MergeVeteranSourcesResult {
  veterans: TtVeteranCandidate[];
  profile: ProfileResponse | null;
  sourceCounts: {
    profile: number;
    companion: number;
    local: number;
  };
}

export async function mergeVeteranSources(
  options: MergeVeteranSourcesOptions
): Promise<MergeVeteranSourcesResult> {
  const {
    accountId,
    companionOrigin,
    workspaceId = 'local',
    characters,
    profileLoader = (id) => profileRepository.load(id),
    companionLoader = (origin) => fetchCompanionVeterans(origin),
    localLoader = (wsId) => veteranRepository.query(wsId)
  } = options;

  const [profileOutcome, companionOutcome, localOutcome] = await Promise.allSettled([
    accountId ? profileLoader(accountId) : Promise.resolve(null),
    companionLoader(companionOrigin ?? undefined),
    localLoader(workspaceId)
  ]);

  const profile = profileOutcome.status === 'fulfilled' ? profileOutcome.value : null;
  const companionRaw =
    companionOutcome.status === 'fulfilled' && Array.isArray(companionOutcome.value)
      ? companionOutcome.value
      : [];
  const localRaw =
    localOutcome.status === 'fulfilled' && Array.isArray(localOutcome.value)
      ? localOutcome.value
      : [];

  const profileCandidates: TtVeteranCandidate[] = [];
  for (const item of profile?.veterans ?? []) {
    const candidate = candidateFromProfileVeteran(item, characters);
    if (candidate) profileCandidates.push(candidate);
  }

  const companionCandidates: TtVeteranCandidate[] = [];
  for (const item of companionRaw) {
    const candidate = candidateFromRawRecord(item, 'companion', characters);
    if (candidate) companionCandidates.push(candidate);
  }

  const localCandidates: TtVeteranCandidate[] = [];
  for (const item of localRaw) {
    const candidate = candidateFromIndexedDbRecord(item, characters);
    if (candidate) localCandidates.push(candidate);
  }

  const veterans = deduplicateVeteranCandidates([
    ...companionCandidates,
    ...profileCandidates,
    ...localCandidates
  ]);

  return {
    veterans,
    profile,
    sourceCounts: {
      profile: profileCandidates.length,
      companion: companionCandidates.length,
      local: localCandidates.length
    }
  };
}
