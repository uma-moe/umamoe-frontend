import type { CareerScheduledRace } from '@/components/game/career-types';
import type { RaceGrade } from '@/components/game/race-types';
import { factorMetadata } from '@/lib/game-data/factors/factors';
import type { RaceScheduleEntry } from '@/lib/game-data/racing/race-schedule-import';
import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
import type { GameRegion } from '../../companion-live-state';
import { computeRaceRewardEstimate, type CareerDeckBonuses } from '../career-race';
import type {
  CareerPlanDeckSlotPayload,
  CareerPlanParentsPayload,
  CareerPlanRecord,
  CareerPlanStyle,
  CareerPlanVisibility
} from '../career-plan-repository';
import {
  defaultStoredSparkTargets,
  loadStoredSparkTargets,
  loopSkillWhiteTargetKey,
  saveStoredSparkTargets,
  type PinkAptitudeKey,
  type SparkPriorityMode,
  type StoredSparkTargets
} from '../career-sparks';
import type { RaceScheduleRecord } from '../race-schedule-repository';
import type { SupportDeckRecord } from '../support-deck-repository';
import {
  createDummySparkPresetProvider,
  decodeSparkPresetCode,
  encodeSparkPresetCode,
  GENERAL_SPARK_PRESET,
  type SparkSkillPreset
} from '../spark-presets';
import {
  CANONICAL_BLUE_FACTOR_IDS,
  CANONICAL_PINK_FACTOR_IDS,
  createEmptyDeckSlots,
  deckSlotsToPayload,
  normalizeParentsPayload,
  parseScheduleTurnCode,
  resolveScheduleEntryProgram,
  type DraftDeckSlot
} from './career-setup-state';

export type SetupCategory = 'umas' | 'decks' | 'skills' | 'parents' | 'schedules';
export type SetupStepId = 'goal' | 'targets' | 'sparks' | 'legacies' | 'deck' | 'schedule';
export type SetupDistance = 'sprint' | 'mile' | 'medium' | 'long';
export type SetupStyle = 'front' | 'pace' | 'late' | 'end';
export type SetupRunGoal = 'run' | 'loop';

export const SETUP_SECTIONS: ReadonlyArray<{
  id: SetupStepId;
  label: string;
  shortLabel: string;
}> = [
  { id: 'goal', label: 'Run plan', shortLabel: 'Plan' },
  { id: 'targets', label: 'Skills', shortLabel: 'Skills' },
  { id: 'sparks', label: 'Sparks', shortLabel: 'Sparks' },
  { id: 'legacies', label: 'Parents', shortLabel: 'Parents' },
  { id: 'deck', label: 'Support deck', shortLabel: 'Deck' },
  { id: 'schedule', label: 'Schedule', shortLabel: 'Races' }
];

export const SETUP_DISTANCES: ReadonlyArray<{
  id: SetupDistance;
  label: string;
  short: string;
  explorerKey: '1' | '2' | '3' | '4';
  cmCourseDistance: 'Sprint' | 'Mile' | 'Medium' | 'Long';
}> = [
  { id: 'sprint', label: 'Sprint', short: 'Sprint', explorerKey: '1', cmCourseDistance: 'Sprint' },
  { id: 'mile', label: 'Mile', short: 'Mile', explorerKey: '2', cmCourseDistance: 'Mile' },
  { id: 'medium', label: 'Medium', short: 'Med', explorerKey: '3', cmCourseDistance: 'Medium' },
  { id: 'long', label: 'Long', short: 'Long', explorerKey: '4', cmCourseDistance: 'Long' }
];

export const SETUP_STYLES: ReadonlyArray<{
  id: SetupStyle;
  label: string;
  short: string;
  planStyle: CareerPlanStyle;
  explorerKey: '1' | '2' | '3' | '4';
  cmStyleId: number;
}> = [
  {
    id: 'front',
    label: 'Front Runner',
    short: 'Front',
    planStyle: 'nige',
    explorerKey: '1',
    cmStyleId: 1
  },
  {
    id: 'pace',
    label: 'Pace Chaser',
    short: 'Pace',
    planStyle: 'senko',
    explorerKey: '2',
    cmStyleId: 2
  },
  {
    id: 'late',
    label: 'Late Surger',
    short: 'Late',
    planStyle: 'sashi',
    explorerKey: '3',
    cmStyleId: 3
  },
  {
    id: 'end',
    label: 'End Closer',
    short: 'End',
    planStyle: 'oikomi',
    explorerKey: '4',
    cmStyleId: 4
  }
];

export function planStyleToSetupStyle(
  style: CareerPlanStyle | null | undefined
): SetupStyle | null {
  if (!style) return null;
  return SETUP_STYLES.find((entry) => entry.planStyle === style)?.id ?? null;
}

export interface SetupDeckData {
  slots: DraftDeckSlot[];
  note: string;
}

export interface SetupDeckRecord extends SetupDeckData {
  id: string;
  name: string;
  region?: GameRegion;
  remoteDeckId?: string | null;
  updatedAt: string;
}

export interface SetupSkillListData {
  core: number[];
  bonus: number[];
  block: number[];
  distances: SetupDistance[];
  styles: SetupStyle[];
}

export interface SetupSkillListRecord extends SetupSkillListData {
  id: string;
  name: string;
  builtIn: boolean;
  customized?: boolean;
  updatedAt: string;
}

export interface SetupParentData {
  blue: number[];
  pink: number[];
  green?: number[];
  white: number[];
  priority: SparkPriorityMode;
  note: string;
}

export interface SetupParentRecord extends SetupParentData {
  id: string;
  name: string;
  updatedAt: string;
}

export interface SetupScheduleData {
  entries: RaceScheduleEntry[];
  cardId: number | null;
  scenarioId: number | null;
  style: CareerPlanStyle | null;
  note: string;
}

export interface SetupScheduleRecord extends SetupScheduleData {
  id: string;
  name: string;
  region: GameRegion;
  remoteScheduleId?: string | null;
  visibility?: CareerPlanVisibility;
  shareId?: string | null;
  sharePath?: string | null;
  updatedAt: string;
}

export interface SetupStatTargets {
  min_speed: number;
  min_stamina: number;
  min_power: number;
  min_guts: number;
  min_wiz: number;
}

export type SetupSlotRef<T> =
  | { mode: 'linked'; refId: string }
  | { mode: 'override'; label: string; sourceRefId?: string | null; data: T };

export type SetupSlotKind = 'deck' | 'skills' | 'parents' | 'schedule';

export interface SetupUmaRecord {
  id: string;
  name: string;
  cardId: number | null;
  scenarioId: number | null;
  style: CareerPlanStyle | null;
  runGoal: SetupRunGoal;
  region: GameRegion;
  deck: SetupSlotRef<SetupDeckData> | null;
  skills: SetupSlotRef<SetupSkillListData> | null;
  parents: SetupSlotRef<SetupParentData> | null;
  schedule: SetupSlotRef<SetupScheduleData> | null;
  statTargets: SetupStatTargets | null;
  note: string;
  remotePlanId?: string | null;
  remoteAccountId?: string;
  visibility?: CareerPlanVisibility;
  shareId?: string | null;
  sharePath?: string | null;
  updatedAt: string;
}

export interface SetupLibraryState {
  umas: SetupUmaRecord[];
  decks: SetupDeckRecord[];
  parents: SetupParentRecord[];
  schedules: SetupScheduleRecord[];
}

export interface ResolvedSetupSlot<T> {
  mode: 'linked' | 'override';
  refId: string | null;
  sourceRefId: string | null;
  label: string;
  data: T | null;
  brokenLink: boolean;
}

export interface ActiveCareerSetupSnapshot {
  umaId: string | null;
  name: string;
  cardId: number | null;
  scenarioId: number | null;
  style: CareerPlanStyle | null;
  /** Distances of the skill list. Empty when the player did not pick any. */
  distances: SetupDistance[];
  runGoal: SetupRunGoal;
  deckId: string | null;
  deckCardIds: number[];
  deckLabel: string | null;
  skillsPresetId: string | null;
  skillsLabel: string | null;
  parentsId: string | null;
  parentsLabel: string | null;
  scheduleId: string | null;
  scheduleLabel: string | null;
  scheduleEntries: RaceScheduleEntry[];
  statTargets: SetupStatTargets | null;
  updatedAt: string;
}

export interface PreCareerPinMember {
  cardId: number | null;
  label: string;
  blueName?: string | null;
  blueStars?: number | null;
  pinkName?: string | null;
  pinkStars?: number | null;
  whiteCount?: number | null;
}

export interface PreCareerPinSlot {
  pickerId: string;
  trainedCharaId: number | null;
  viewerId: string | null;
  cardId: number | null;
  label: string;
  isFriend: boolean;
  isFollowed: boolean;
  trainerName?: string;
  trainerId?: string;
  rankScore?: number | null;
  favoriteIconType?: number | null;
  memo?: string | null;
  createdAt?: string | null;
  ownBlueLabel?: string | null;
  ownPinkLabel?: string | null;
  ownBlueName?: string | null;
  ownBlueStars?: number | null;
  ownPinkName?: string | null;
  ownPinkStars?: number | null;
  ownWhiteCount?: number | null;
  gp1?: PreCareerPinMember | null;
  gp2?: PreCareerPinMember | null;
  totalBlueStars?: number | null;
  totalPinkStars?: number | null;
  totalWhiteCount?: number | null;
  winSaddleIds?: number[];
  ancestorWhiteFactorIds?: number[];
  ownGreenFactorIds?: number[];
  ancestorGreenFactorIds?: number[];
}

export interface PreCareerPinState {
  umaId: string | null;
  traineeCardId: number | null;
  slot1: PreCareerPinSlot | null;
  slot2: PreCareerPinSlot | null;
  highlightEnabled: boolean;
  updatedAt: string;
}

export const SETUP_LIBRARY_STORAGE_KEY = 'uma:companion-setup-library-v2';
export const SETUP_LIBRARY_UPDATED_EVENT = 'uma:companion-setup-library-updated';
export const SETUP_SKILL_META_STORAGE_KEY = 'uma:companion-setup-skill-meta-v2';
export const ACTIVE_CAREER_SETUP_STORAGE_KEY = 'uma:companion-active-setup-v1';
export const ACTIVE_CAREER_SETUP_UPDATED_EVENT = 'uma:active-career-setup-updated';
export const PRE_CAREER_PIN_STORAGE_KEY = 'uma:companion-pre-career-pins-v1';
export const PRE_CAREER_PIN_UPDATED_EVENT = 'uma:companion-pre-career-pins-updated';

interface StoredSkillMeta {
  distances: SetupDistance[];
  styles: SetupStyle[];
  updatedAt: string;
}

export function createSetupId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${random}`;
}

export function createEmptyDeckData(): SetupDeckData {
  return {
    slots: createEmptyDeckSlots(),
    note: ''
  };
}

export function createEmptySkillListData(): SetupSkillListData {
  return {
    core: [],
    bonus: [],
    block: [],
    distances: [],
    styles: []
  };
}

export function createEmptyParentData(): SetupParentData {
  return {
    blue: [],
    pink: [],
    white: [],
    priority: 'balanced',
    note: ''
  };
}

export function createEmptyScheduleData(cardId: number | null = null): SetupScheduleData {
  return {
    entries: [],
    cardId,
    scenarioId: null,
    style: null,
    note: ''
  };
}

export function createDefaultStatTargets(): SetupStatTargets {
  return {
    min_speed: 1200,
    min_stamina: 800,
    min_power: 900,
    min_guts: 500,
    min_wiz: 1000
  };
}

export function normalizeRunGoal(raw: unknown): SetupRunGoal {
  return raw === 'loop' ? 'loop' : 'run';
}

export function createEmptyUmaRecord(
  region: GameRegion,
  overrides: Partial<SetupUmaRecord> = {}
): SetupUmaRecord {
  const now = new Date().toISOString();
  return {
    id: createSetupId('uma'),
    name: 'New Uma Setup',
    cardId: null,
    scenarioId: null,
    style: null,
    runGoal: 'run',
    region,
    deck: null,
    skills: null,
    parents: null,
    schedule: null,
    statTargets: null,
    note: '',
    remotePlanId: null,
    visibility: 'private',
    shareId: null,
    sharePath: null,
    updatedAt: now,
    ...overrides
  };
}

export function cloneDeckData(data: SetupDeckData): SetupDeckData {
  return {
    slots: data.slots.map((slot) => ({
      ...slot,
      substitutes: [...slot.substitutes]
    })),
    note: data.note
  };
}

export function cloneSkillListData(data: SetupSkillListData): SetupSkillListData {
  return {
    core: [...data.core],
    bonus: [...data.bonus],
    block: [...data.block],
    distances: [...data.distances],
    styles: [...data.styles]
  };
}

export function cloneParentData(data: SetupParentData): SetupParentData {
  return {
    blue: [...data.blue],
    pink: [...data.pink],
    ...(data.green?.length ? { green: [...data.green] } : {}),
    white: [...data.white],
    priority: data.priority,
    note: data.note
  };
}

export function cloneScheduleData(data: SetupScheduleData): SetupScheduleData {
  return {
    entries: data.entries.map((entry) => ({ ...entry })),
    cardId: data.cardId,
    scenarioId: data.scenarioId,
    style: data.style,
    note: data.note
  };
}

function sanitizeDistances(raw: unknown): SetupDistance[] {
  if (!Array.isArray(raw)) return [];
  const valid = new Set<SetupDistance>(['sprint', 'mile', 'medium', 'long']);
  return [...new Set(raw.filter((v): v is SetupDistance => valid.has(v as SetupDistance)))];
}

function sanitizeStyles(raw: unknown): SetupStyle[] {
  if (!Array.isArray(raw)) return [];
  const valid = new Set<SetupStyle>(['front', 'pace', 'late', 'end']);
  return [...new Set(raw.filter((v): v is SetupStyle => valid.has(v as SetupStyle)))];
}

function inferStyleFromPresetName(name: string): SetupStyle[] {
  const lower = name.toLowerCase();
  const out: SetupStyle[] = [];
  if (lower.includes('front')) out.push('front');
  if (lower.includes('pace')) out.push('pace');
  if (lower.includes('late')) out.push('late');
  if (lower.includes('end')) out.push('end');
  return out;
}

function loadSkillMetaMap(): Record<string, StoredSkillMeta> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(SETUP_SKILL_META_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, StoredSkillMeta>) : {};
  } catch {
    return {};
  }
}

function saveSkillMetaMap(meta: Record<string, StoredSkillMeta>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETUP_SKILL_META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    return;
  }
}

export function loadSkillListLibrary(): SetupSkillListRecord[] {
  const provider = createDummySparkPresetProvider();
  const metaMap = loadSkillMetaMap();
  const rawUser = provider.loadUserPresets();
  const userById = new Map(rawUser.map((preset) => [preset.id, preset]));
  const builtInSource = provider.getBuiltInPresets().filter((preset) => preset.id !== 'general');
  const builtInIds = new Set(builtInSource.map((preset) => preset.id));

  const builtIns = builtInSource.map((preset): SetupSkillListRecord => {
    const override = userById.get(preset.id);
    const active = override ?? preset;
    const meta = metaMap[preset.id];
    return {
      id: preset.id,
      name: active.name,
      builtIn: true,
      customized: Boolean(override),
      core: [...active.skill_ids],
      bonus: [...active.nice_skill_ids],
      block: [...active.avoid_skill_ids],
      distances: meta ? sanitizeDistances(meta.distances) : [],
      styles: meta ? sanitizeStyles(meta.styles) : inferStyleFromPresetName(active.name),
      updatedAt: meta?.updatedAt ?? '2026-01-01T00:00:00.000Z'
    };
  });

  const userLists = rawUser
    .filter((preset) => !builtInIds.has(preset.id) && !preset.id.startsWith('uma-override-'))
    .map((preset): SetupSkillListRecord => {
      const meta = metaMap[preset.id];
      return {
        id: preset.id,
        name: preset.name,
        builtIn: false,
        customized: false,
        core: [...preset.skill_ids],
        bonus: [...preset.nice_skill_ids],
        block: [...preset.avoid_skill_ids],
        distances: meta ? sanitizeDistances(meta.distances) : [],
        styles: meta ? sanitizeStyles(meta.styles) : inferStyleFromPresetName(preset.name),
        updatedAt: meta?.updatedAt ?? new Date().toISOString()
      };
    });

  return [...userLists, ...builtIns];
}

export function saveUserSkillList(record: SetupSkillListRecord): SetupSkillListRecord {
  const provider = createDummySparkPresetProvider();
  const builtInMatch = provider.getBuiltInPresets().find((preset) => preset.id === record.id);
  const existing = provider.loadUserPresets();
  const nextPreset: SparkSkillPreset = {
    id: record.id,
    name: record.name.trim() || builtInMatch?.name || 'Untitled Skill List',
    group: builtInMatch?.group ?? 'imported',
    use_loop: builtInMatch?.use_loop ?? true,
    use_sp: builtInMatch?.use_sp ?? true,
    spark_bases: builtInMatch ? [...builtInMatch.spark_bases] : [],
    skill_ids: [...new Set(record.core)],
    nice_skill_ids: [...new Set(record.bonus.filter((id) => !record.core.includes(id)))],
    avoid_skill_ids: [
      ...new Set(
        record.block.filter((id) => !record.core.includes(id) && !record.bonus.includes(id))
      )
    ]
  };
  const updated = existing.some((item) => item.id === nextPreset.id)
    ? existing.map((item) => (item.id === nextPreset.id ? nextPreset : item))
    : [nextPreset, ...existing];
  provider.saveUserPresets(updated);

  const meta = loadSkillMetaMap();
  const updatedAt = new Date().toISOString();
  meta[nextPreset.id] = {
    distances: sanitizeDistances(record.distances),
    styles: sanitizeStyles(record.styles),
    updatedAt
  };
  saveSkillMetaMap(meta);

  return {
    ...record,
    id: nextPreset.id,
    name: nextPreset.name,
    builtIn: Boolean(builtInMatch),
    customized: Boolean(builtInMatch),
    core: nextPreset.skill_ids,
    bonus: nextPreset.nice_skill_ids,
    block: nextPreset.avoid_skill_ids,
    distances: meta[nextPreset.id]!.distances,
    styles: meta[nextPreset.id]!.styles,
    updatedAt
  };
}

export function resetBuiltInSkillList(skillListId: string): void {
  const provider = createDummySparkPresetProvider();
  const existing = provider.loadUserPresets();
  provider.saveUserPresets(existing.filter((item) => item.id !== skillListId));
  const meta = loadSkillMetaMap();
  if (skillListId in meta) {
    delete meta[skillListId];
    saveSkillMetaMap(meta);
  }
}

export function deleteUserSkillList(skillListId: string): void {
  const provider = createDummySparkPresetProvider();
  const existing = provider.loadUserPresets();
  provider.saveUserPresets(existing.filter((item) => item.id !== skillListId));
  const meta = loadSkillMetaMap();
  if (skillListId in meta) {
    delete meta[skillListId];
    saveSkillMetaMap(meta);
  }
  if (provider.loadActivePresetId() === skillListId) {
    provider.saveActivePresetId('loop-pace');
  }
}

export function exportSkillListShareCode(record: {
  name: string;
  core: number[];
  bonus: number[];
  block: number[];
}): string {
  return encodeSparkPresetCode({
    id: 'export',
    name: record.name.trim() || 'Skill List',
    group: 'imported',
    use_loop: true,
    use_sp: true,
    spark_bases: [],
    skill_ids: record.core,
    nice_skill_ids: record.bonus,
    avoid_skill_ids: record.block
  });
}

export function decodeSkillListShareCode(rawCode: string): SetupSkillListRecord {
  const decoded = decodeSparkPresetCode(rawCode);
  return {
    id: decoded.id,
    name: decoded.name,
    builtIn: false,
    core: decoded.skill_ids,
    bonus: decoded.nice_skill_ids,
    block: decoded.avoid_skill_ids,
    distances: [],
    styles: inferStyleFromPresetName(decoded.name),
    updatedAt: new Date().toISOString()
  };
}

export function loadSetupLibrary(): SetupLibraryState {
  if (typeof window === 'undefined') {
    return { umas: [], decks: [], parents: [], schedules: [] };
  }
  try {
    const raw = window.localStorage.getItem(SETUP_LIBRARY_STORAGE_KEY);
    if (!raw) return { umas: [], decks: [], parents: [], schedules: [] };
    const parsed = JSON.parse(raw) as Partial<SetupLibraryState>;
    const rawUmas = Array.isArray(parsed.umas) ? parsed.umas : [];
    return {
      umas: rawUmas.map((uma) => ({
        ...uma,
        runGoal: normalizeRunGoal((uma as Partial<SetupUmaRecord>).runGoal)
      })),
      decks: Array.isArray(parsed.decks) ? parsed.decks : [],
      parents: Array.isArray(parsed.parents) ? parsed.parents : [],
      schedules: Array.isArray(parsed.schedules) ? parsed.schedules : []
    };
  } catch {
    return { umas: [], decks: [], parents: [], schedules: [] };
  }
}

export function saveSetupLibrary(state: SetupLibraryState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETUP_LIBRARY_STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(SETUP_LIBRARY_UPDATED_EVENT, { detail: state }));
  } catch {
    return;
  }
}

export function mergeRemoteDecks(
  localDecks: readonly SetupDeckRecord[],
  remoteDecks: readonly SupportDeckRecord[],
  region: GameRegion
): SetupDeckRecord[] {
  const byId = new Map<string, SetupDeckRecord>();
  for (const item of localDecks) {
    byId.set(item.id, item);
  }
  for (const remote of remoteDecks) {
    const remoteRegion = remote.region ?? region;
    const matchedById = [...byId.values()].find(
      (item) => item.remoteDeckId === remote.deck_id || item.id === remote.deck_id
    );
    if (matchedById) {
      // Keep newer local edits (e.g. offline edit or failed sync) while retaining remoteDeckId.
      if (matchedById.updatedAt > remote.updated_at) {
        byId.set(matchedById.id, {
          ...matchedById,
          region: matchedById.region ?? remoteRegion,
          remoteDeckId: remote.deck_id
        });
        continue;
      }
      byId.set(matchedById.id, {
        id: matchedById.id,
        name: remote.name,
        region: remoteRegion,
        slots: createEmptyDeckSlots(remote.slots),
        note: remote.note ?? '',
        remoteDeckId: remote.deck_id,
        updatedAt: remote.updated_at
      });
      continue;
    }

    byId.set(remote.deck_id, {
      id: remote.deck_id,
      name: remote.name,
      region: remoteRegion,
      slots: createEmptyDeckSlots(remote.slots),
      note: remote.note ?? '',
      remoteDeckId: remote.deck_id,
      updatedAt: remote.updated_at
    });
  }
  return [...byId.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function mergeRemoteSchedules(
  localSchedules: readonly SetupScheduleRecord[],
  remoteSchedules: readonly RaceScheduleRecord[],
  region: GameRegion
): SetupScheduleRecord[] {
  const byId = new Map<string, SetupScheduleRecord>();
  for (const item of localSchedules) {
    byId.set(item.id, item);
  }
  for (const remote of remoteSchedules) {
    const existingLocal = [...byId.values()].find(
      (item) => item.remoteScheduleId === remote.schedule_id || item.id === remote.schedule_id
    );
    const id = existingLocal?.id ?? remote.schedule_id;
    byId.set(id, {
      id,
      name: remote.name,
      region: remote.region ?? region,
      entries: remote.entries,
      cardId: remote.card_id,
      scenarioId: remote.scenario_id,
      style: remote.style,
      note: remote.note ?? '',
      remoteScheduleId: remote.schedule_id,
      visibility: remote.visibility,
      shareId: remote.share_id,
      sharePath: remote.share_path,
      updatedAt: remote.updated_at
    });
  }
  return [...byId.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

type CareerPlanKey = Pick<SetupUmaRecord, 'region' | 'cardId' | 'scenarioId' | 'style' | 'name'>;

// Complete plans are upserted by this key before the server assigns a plan ID.
export function matchesCareerPlanKey(item: SetupUmaRecord, key: CareerPlanKey) {
  if (key.cardId == null || key.scenarioId == null || !key.style) return false;
  return (
    item.region === key.region &&
    item.cardId === key.cardId &&
    item.scenarioId === key.scenarioId &&
    item.style === key.style &&
    item.name === key.name
  );
}

export function importRemoteCareerPlansIntoLibrary(
  state: SetupLibraryState,
  remotePlans: readonly CareerPlanRecord[],
  characterName: (cardId: number) => string
): SetupLibraryState {
  if (remotePlans.length === 0) return state;
  const umas = [...state.umas];
  let changed = false;

  for (const plan of remotePlans) {
    if (umas.some((item) => item.remotePlanId === plan.plan_id)) continue;

    const key = {
      region: plan.region,
      cardId: plan.card_id,
      scenarioId: plan.scenario_id,
      style: plan.style,
      name: plan.name
    };
    const syncedIndex = umas.findIndex(
      (item) =>
        item.remotePlanId == null &&
        item.remoteAccountId === plan.account_id &&
        matchesCareerPlanKey(item, key)
    );
    const synced = umas[syncedIndex];
    if (synced) {
      umas[syncedIndex] = {
        ...synced,
        remotePlanId: plan.plan_id,
        visibility: plan.visibility,
        shareId: plan.share_id,
        sharePath: plan.share_path
      };
      changed = true;
      continue;
    }

    const hasDeck = plan.deck.some((slot) => slot.picks.length > 0);
    const hasSkills =
      plan.targets.skills.needed.length > 0 ||
      plan.targets.skills.nice.length > 0 ||
      plan.targets.skills.avoid.length > 0;
    const primaryParent = plan.parents[0];
    const hasParents = Boolean(
      primaryParent &&
      (primaryParent.blue.length > 0 ||
        primaryParent.pink.length > 0 ||
        primaryParent.green?.length ||
        primaryParent.white.length > 0 ||
        primaryParent.note)
    );
    const hasStats =
      plan.targets.min_speed > 0 ||
      plan.targets.min_stamina > 0 ||
      plan.targets.min_power > 0 ||
      plan.targets.min_guts > 0 ||
      plan.targets.min_wiz > 0;

    const displayName =
      plan.name && plan.name !== 'default' ? plan.name : `${characterName(plan.card_id)} Setup`;

    umas.push({
      id: createSetupId('uma'),
      name: displayName,
      cardId: plan.card_id,
      scenarioId: plan.scenario_id,
      style: plan.style,
      runGoal: 'run',
      region: plan.region,
      deck: hasDeck
        ? {
            mode: 'override',
            label: `${displayName} Deck`,
            data: { slots: createEmptyDeckSlots(plan.deck), note: '' }
          }
        : null,
      skills: hasSkills
        ? {
            mode: 'override',
            label: `${displayName} Skills`,
            data: {
              core: [...plan.targets.skills.needed],
              bonus: [...plan.targets.skills.nice],
              block: [...plan.targets.skills.avoid],
              distances: [],
              styles: planStyleToSetupStyle(plan.style) ? [planStyleToSetupStyle(plan.style)!] : []
            }
          }
        : null,
      parents:
        hasParents && primaryParent
          ? {
              mode: 'override',
              label: `${displayName} Parents`,
              data: {
                blue: [...primaryParent.blue],
                pink: [...primaryParent.pink],
                green: [...(primaryParent.green ?? [])],
                white: [...primaryParent.white],
                priority: 'balanced',
                note: primaryParent.note ?? ''
              }
            }
          : null,
      schedule: null,
      statTargets: hasStats
        ? {
            min_speed: plan.targets.min_speed,
            min_stamina: plan.targets.min_stamina,
            min_power: plan.targets.min_power,
            min_guts: plan.targets.min_guts,
            min_wiz: plan.targets.min_wiz
          }
        : null,
      note: plan.note ?? '',
      remotePlanId: plan.plan_id,
      remoteAccountId: plan.account_id,
      visibility: plan.visibility,
      shareId: plan.share_id,
      sharePath: plan.share_path,
      updatedAt: plan.updated_at
    });
    changed = true;
  }

  return changed ? { ...state, umas } : state;
}

export function resolveSlot<T, R extends T & { id: string; name: string }>(
  slot: SetupSlotRef<T> | null,
  library: readonly R[]
): ResolvedSetupSlot<T> | null {
  if (!slot) return null;
  if (slot.mode === 'override') {
    return {
      mode: 'override',
      refId: null,
      sourceRefId: slot.sourceRefId ?? null,
      label: slot.label || 'Custom',
      data: slot.data,
      brokenLink: false
    };
  }
  const found = library.find((item) => item.id === slot.refId);
  if (!found) {
    return {
      mode: 'linked',
      refId: slot.refId,
      sourceRefId: slot.refId,
      label: 'Missing setup',
      data: null,
      brokenLink: true
    };
  }
  return {
    mode: 'linked',
    refId: found.id,
    sourceRefId: found.id,
    label: found.name,
    data: found,
    brokenLink: false
  };
}

export function countSlotUsage(
  umas: readonly SetupUmaRecord[],
  kind: SetupSlotKind,
  refId: string
): number {
  let count = 0;
  for (const uma of umas) {
    const slot = uma[kind];
    if (slot && slot.mode === 'linked' && slot.refId === refId) {
      count += 1;
    }
  }
  return count;
}

export function umasUsingSlot(
  umas: readonly SetupUmaRecord[],
  kind: SetupSlotKind,
  refId: string
): SetupUmaRecord[] {
  return umas.filter((uma) => {
    const slot = uma[kind];
    return Boolean(slot && slot.mode === 'linked' && slot.refId === refId);
  });
}

export function parentDataToSparkTargets(
  parent: SetupParentData,
  existing?: StoredSparkTargets
): StoredSparkTargets {
  const base = existing ?? defaultStoredSparkTargets();

  const blueIdToStatIdx = new Map<number, number>([
    [CANONICAL_BLUE_FACTOR_IDS.speed!, 0],
    [CANONICAL_BLUE_FACTOR_IDS.stamina!, 1],
    [CANONICAL_BLUE_FACTOR_IDS.power!, 2],
    [CANONICAL_BLUE_FACTOR_IDS.guts!, 3],
    [CANONICAL_BLUE_FACTOR_IDS.wiz!, 4]
  ]);
  const wantedBlueStats = [
    ...new Set(
      parent.blue
        .map((id) => {
          const direct = blueIdToStatIdx.get(id);
          if (direct !== undefined) return direct;
          const byBase = Math.floor(id / 10);
          if (byBase >= 1 && byBase <= 5) return byBase - 1;
          return -1;
        })
        .filter((idx) => idx >= 0 && idx <= 4)
    )
  ].sort((a, b) => a - b);

  const pinkIdToKey = new Map<number, PinkAptitudeKey>([
    [CANONICAL_PINK_FACTOR_IDS.turf!, 'turf'],
    [CANONICAL_PINK_FACTOR_IDS.dirt!, 'dirt'],
    [CANONICAL_PINK_FACTOR_IDS.nige!, 'front'],
    [CANONICAL_PINK_FACTOR_IDS.senko!, 'pace'],
    [CANONICAL_PINK_FACTOR_IDS.sashi!, 'late'],
    [CANONICAL_PINK_FACTOR_IDS.oikomi!, 'end'],
    [CANONICAL_PINK_FACTOR_IDS.short!, 'sprint'],
    [CANONICAL_PINK_FACTOR_IDS.mile!, 'mile'],
    [CANONICAL_PINK_FACTOR_IDS.middle!, 'medium'],
    [CANONICAL_PINK_FACTOR_IDS.long!, 'long']
  ]);
  const pinkBaseToKey: Record<number, PinkAptitudeKey> = {
    11: 'turf',
    12: 'dirt',
    21: 'front',
    22: 'pace',
    23: 'late',
    24: 'end',
    31: 'sprint',
    32: 'mile',
    33: 'medium',
    34: 'long'
  };
  const wantedPinkKeys = [
    ...new Set(
      parent.pink
        .map((id) => pinkIdToKey.get(id) ?? pinkBaseToKey[Math.floor(id / 10)])
        .filter((key): key is PinkAptitudeKey => Boolean(key))
    )
  ];

  const wantedWhiteKeys = [
    ...new Set(
      parent.white.map((id) => {
        const meta = factorMetadata(id);
        if (meta?.text) return loopSkillWhiteTargetKey(meta.text);
        return `skill:${Math.floor(id / 10)}`;
      })
    )
  ];

  return {
    ...base,
    loopRole: 'none',
    priority: parent.priority,
    wantedBlueStats,
    wantedPinkKeys,
    wantedWhiteKeys,
    hasExplicitWhiteSelection: wantedWhiteKeys.length > 0
  };
}

export function activeCareerKey(accountId: string): string {
  return accountId
    ? `${ACTIVE_CAREER_SETUP_STORAGE_KEY}:${accountId}`
    : ACTIVE_CAREER_SETUP_STORAGE_KEY;
}

export function parentPinsKey(accountId: string): string {
  return accountId ? `${PRE_CAREER_PIN_STORAGE_KEY}:${accountId}` : PRE_CAREER_PIN_STORAGE_KEY;
}

export function loadActiveCareerSetup(accountId = ''): ActiveCareerSetupSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(activeCareerKey(accountId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveCareerSetupSnapshot>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.name !== 'string') return null;
    return {
      umaId: parsed.umaId ?? null,
      name: parsed.name,
      cardId: typeof parsed.cardId === 'number' ? parsed.cardId : null,
      scenarioId: typeof parsed.scenarioId === 'number' ? parsed.scenarioId : null,
      style: parsed.style ?? null,
      distances: sanitizeDistances(parsed.distances),
      runGoal: normalizeRunGoal(parsed.runGoal),
      deckId: parsed.deckId ?? null,
      deckCardIds: Array.isArray(parsed.deckCardIds) ? parsed.deckCardIds : [],
      deckLabel: parsed.deckLabel ?? null,
      skillsPresetId: parsed.skillsPresetId ?? null,
      skillsLabel: parsed.skillsLabel ?? null,
      parentsId: parsed.parentsId ?? null,
      parentsLabel: parsed.parentsLabel ?? null,
      scheduleId: parsed.scheduleId ?? null,
      scheduleLabel: parsed.scheduleLabel ?? null,
      scheduleEntries: Array.isArray(parsed.scheduleEntries) ? parsed.scheduleEntries : [],
      statTargets: parsed.statTargets ?? null,
      updatedAt: parsed.updatedAt ?? new Date().toISOString()
    };
  } catch {
    return null;
  }
}

export function saveActiveCareerSetup(
  snapshot: ActiveCareerSetupSnapshot | null,
  accountId = ''
): void {
  if (typeof window === 'undefined') return;
  try {
    if (snapshot) {
      window.localStorage.setItem(activeCareerKey(accountId), JSON.stringify(snapshot));
    } else {
      window.localStorage.removeItem(activeCareerKey(accountId));
    }
    window.dispatchEvent(
      new CustomEvent(ACTIVE_CAREER_SETUP_UPDATED_EVENT, { detail: { accountId, snapshot } })
    );
  } catch {
    return;
  }
}

export function loadPreCareerPinState(accountId = ''): PreCareerPinState {
  const empty: PreCareerPinState = {
    umaId: null,
    traineeCardId: null,
    slot1: null,
    slot2: null,
    highlightEnabled: true,
    updatedAt: ''
  };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(parentPinsKey(accountId));
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<PreCareerPinState>;
    if (!parsed || typeof parsed !== 'object') return empty;
    return {
      umaId: typeof parsed.umaId === 'string' ? parsed.umaId : null,
      traineeCardId: typeof parsed.traineeCardId === 'number' ? parsed.traineeCardId : null,
      slot1: parsed.slot1 && typeof parsed.slot1 === 'object' ? parsed.slot1 : null,
      slot2: parsed.slot2 && typeof parsed.slot2 === 'object' ? parsed.slot2 : null,
      highlightEnabled: parsed.highlightEnabled !== false,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : ''
    };
  } catch {
    return empty;
  }
}

export function savePreCareerPinState(state: PreCareerPinState, accountId = ''): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(parentPinsKey(accountId), JSON.stringify(state));
    window.dispatchEvent(
      new CustomEvent(PRE_CAREER_PIN_UPDATED_EVENT, { detail: { accountId, state } })
    );
  } catch {
    return;
  }
}

export function updateActiveRunGoal(runGoal: SetupRunGoal): ActiveCareerSetupSnapshot | null {
  const current = loadActiveCareerSetup();
  if (!current) return null;
  const next: ActiveCareerSetupSnapshot = {
    ...current,
    runGoal,
    updatedAt: new Date().toISOString()
  };
  saveActiveCareerSetup(next);
  return next;
}

export function armUmaSetupForCareerHelper(params: {
  accountId?: string;
  uma: SetupUmaRecord;
  decks: readonly SetupDeckRecord[];
  skillLists: readonly SetupSkillListRecord[];
  parents: readonly SetupParentRecord[];
  schedules: readonly SetupScheduleRecord[];
}): ActiveCareerSetupSnapshot {
  const { uma, decks, skillLists, parents, schedules } = params;
  const resolvedDeck = resolveSlot(uma.deck, decks);
  const resolvedSkills = resolveSlot(uma.skills, skillLists);
  const resolvedParents = resolveSlot(uma.parents, parents);
  const resolvedSchedule = resolveSlot(uma.schedule, schedules);

  const provider = createDummySparkPresetProvider();
  let skillsPresetId = resolvedSkills?.data ? resolvedSkills.refId : null;

  if (resolvedSkills?.mode === 'override' && resolvedSkills.data) {
    const overrideId = `uma-override-${uma.id}`;
    const existingUsers = provider.loadUserPresets();
    const customPreset: SparkSkillPreset = {
      id: overrideId,
      name: `${uma.name} (Skills)`,
      group: 'imported',
      use_loop: true,
      use_sp: true,
      spark_bases: [],
      skill_ids: [...resolvedSkills.data.core],
      nice_skill_ids: [...resolvedSkills.data.bonus],
      avoid_skill_ids: [...resolvedSkills.data.block]
    };
    const nextUsers = existingUsers.some((preset) => preset.id === overrideId)
      ? existingUsers.map((preset) => (preset.id === overrideId ? customPreset : preset))
      : [customPreset, ...existingUsers];

    provider.saveUserPresets(nextUsers);
    skillsPresetId = overrideId;
  }

  // The provider defaults to a Pace loop when no active preset is stored.
  provider.saveActivePresetId(skillsPresetId ?? GENERAL_SPARK_PRESET.id);

  const nextTargets = resolvedParents?.data
    ? parentDataToSparkTargets(resolvedParents.data, loadStoredSparkTargets())
    : defaultStoredSparkTargets();
  saveStoredSparkTargets(nextTargets);

  const deckCardIds = resolvedDeck?.data
    ? resolvedDeck.data.slots
        .map((slot) => slot.supportCardId)
        .filter((id): id is number => id !== null && id > 0)
    : [];

  const snapshot: ActiveCareerSetupSnapshot = {
    umaId: uma.id,
    name: uma.name,
    cardId: uma.cardId,
    scenarioId: uma.scenarioId,
    style: uma.style,
    distances: [...(resolvedSkills?.data?.distances ?? [])],
    runGoal: normalizeRunGoal(uma.runGoal),
    deckId: resolvedDeck?.refId ?? null,
    deckCardIds,
    deckLabel: resolvedDeck?.data ? resolvedDeck.label : null,
    skillsPresetId,
    skillsLabel: resolvedSkills?.data ? resolvedSkills.label : null,
    parentsId: resolvedParents?.data ? resolvedParents.refId : null,
    parentsLabel: resolvedParents?.data ? resolvedParents.label : null,
    scheduleId: resolvedSchedule?.refId ?? null,
    scheduleLabel: resolvedSchedule?.data ? resolvedSchedule.label : null,
    scheduleEntries: resolvedSchedule?.data ? resolvedSchedule.data.entries : [],
    statTargets: uma.statTargets ? { ...uma.statTargets } : null,
    updatedAt: new Date().toISOString()
  };

  saveActiveCareerSetup(snapshot, params.accountId);
  return snapshot;
}

export function armStandaloneSkillList(record: SetupSkillListRecord): ActiveCareerSetupSnapshot {
  const provider = createDummySparkPresetProvider();
  provider.saveActivePresetId(record.id);
  const current = loadActiveCareerSetup();
  const next: ActiveCareerSetupSnapshot = {
    umaId: current?.umaId ?? null,
    name: current?.name ?? record.name,
    cardId: current?.cardId ?? null,
    scenarioId: current?.scenarioId ?? null,
    style: current?.style ?? null,
    distances: [...record.distances],
    runGoal: current?.runGoal ?? 'run',
    deckId: current?.deckId ?? null,
    deckCardIds: current?.deckCardIds ?? [],
    deckLabel: current?.deckLabel ?? null,
    skillsPresetId: record.id,
    skillsLabel: record.name,
    parentsId: current?.parentsId ?? null,
    parentsLabel: current?.parentsLabel ?? null,
    scheduleId: current?.scheduleId ?? null,
    scheduleLabel: current?.scheduleLabel ?? null,
    scheduleEntries: current?.scheduleEntries ?? [],
    statTargets: current?.statTargets ?? null,
    updatedAt: new Date().toISOString()
  };
  saveActiveCareerSetup(next);
  return next;
}

export function armStandaloneParents(record: SetupParentRecord): ActiveCareerSetupSnapshot {
  const nextTargets = parentDataToSparkTargets(record, loadStoredSparkTargets());
  saveStoredSparkTargets(nextTargets);
  const current = loadActiveCareerSetup();
  const next: ActiveCareerSetupSnapshot = {
    umaId: current?.umaId ?? null,
    name: current?.name ?? record.name,
    cardId: current?.cardId ?? null,
    scenarioId: current?.scenarioId ?? null,
    style: current?.style ?? null,
    distances: current?.distances ?? [],
    runGoal: current?.runGoal ?? 'run',
    deckId: current?.deckId ?? null,
    deckCardIds: current?.deckCardIds ?? [],
    deckLabel: current?.deckLabel ?? null,
    skillsPresetId: current?.skillsPresetId ?? null,
    skillsLabel: current?.skillsLabel ?? null,
    parentsId: record.id,
    parentsLabel: record.name,
    scheduleId: current?.scheduleId ?? null,
    scheduleLabel: current?.scheduleLabel ?? null,
    scheduleEntries: current?.scheduleEntries ?? [],
    statTargets: current?.statTargets ?? null,
    updatedAt: new Date().toISOString()
  };
  saveActiveCareerSetup(next);
  return next;
}

export function armStandaloneSchedule(record: SetupScheduleRecord): ActiveCareerSetupSnapshot {
  const current = loadActiveCareerSetup();
  const next: ActiveCareerSetupSnapshot = {
    umaId: current?.umaId ?? null,
    name: current?.name ?? record.name,
    cardId: current?.cardId ?? null,
    scenarioId: current?.scenarioId ?? null,
    style: current?.style ?? null,
    distances: current?.distances ?? [],
    runGoal: current?.runGoal ?? 'run',
    deckId: current?.deckId ?? null,
    deckCardIds: current?.deckCardIds ?? [],
    deckLabel: current?.deckLabel ?? null,
    skillsPresetId: current?.skillsPresetId ?? null,
    skillsLabel: current?.skillsLabel ?? null,
    parentsId: current?.parentsId ?? null,
    parentsLabel: current?.parentsLabel ?? null,
    scheduleId: record.id,
    scheduleLabel: record.name,
    scheduleEntries: [...record.entries],
    statTargets: current?.statTargets ?? null,
    updatedAt: new Date().toISOString()
  };
  saveActiveCareerSetup(next);
  return next;
}

export function armStandaloneDeck(record: SetupDeckRecord): ActiveCareerSetupSnapshot {
  const deckCardIds = record.slots
    .map((slot) => slot.supportCardId)
    .filter((id): id is number => id !== null && id > 0);
  const current = loadActiveCareerSetup();
  const next: ActiveCareerSetupSnapshot = {
    umaId: current?.umaId ?? null,
    name: current?.name ?? record.name,
    cardId: current?.cardId ?? null,
    scenarioId: current?.scenarioId ?? null,
    style: current?.style ?? null,
    distances: current?.distances ?? [],
    runGoal: current?.runGoal ?? 'run',
    deckId: record.id,
    deckCardIds,
    deckLabel: record.name,
    skillsPresetId: current?.skillsPresetId ?? null,
    skillsLabel: current?.skillsLabel ?? null,
    parentsId: current?.parentsId ?? null,
    parentsLabel: current?.parentsLabel ?? null,
    scheduleId: current?.scheduleId ?? null,
    scheduleLabel: current?.scheduleLabel ?? null,
    scheduleEntries: current?.scheduleEntries ?? [],
    statTargets: current?.statTargets ?? null,
    updatedAt: new Date().toISOString()
  };
  saveActiveCareerSetup(next);
  return next;
}

export function umaToCareerPlanUpsert(params: {
  uma: SetupUmaRecord;
  decks: readonly SetupDeckRecord[];
  skillLists: readonly SetupSkillListRecord[];
  parents: readonly SetupParentRecord[];
}): {
  region: GameRegion;
  name: string;
  card_id: number;
  scenario_id: number;
  style: CareerPlanStyle;
  targets: {
    min_speed: number;
    min_stamina: number;
    min_power: number;
    min_guts: number;
    min_wiz: number;
    skills: { needed: number[]; nice: number[]; avoid: number[] };
  };
  deck: CareerPlanDeckSlotPayload[];
  parents: CareerPlanParentsPayload[];
  note: string | null;
} | null {
  const { uma, decks, skillLists, parents } = params;
  if (!uma.cardId || !uma.scenarioId || !uma.style) return null;
  const resolvedDeck = resolveSlot(uma.deck, decks);
  const resolvedSkills = resolveSlot(uma.skills, skillLists);
  const resolvedParents = resolveSlot(uma.parents, parents);
  return {
    region: uma.region,
    name: uma.name.trim() || 'default',
    card_id: uma.cardId,
    scenario_id: uma.scenarioId,
    style: uma.style,
    targets: {
      min_speed: uma.statTargets?.min_speed ?? 0,
      min_stamina: uma.statTargets?.min_stamina ?? 0,
      min_power: uma.statTargets?.min_power ?? 0,
      min_guts: uma.statTargets?.min_guts ?? 0,
      min_wiz: uma.statTargets?.min_wiz ?? 0,
      skills: {
        needed: [...(resolvedSkills?.data?.core ?? [])],
        nice: [...(resolvedSkills?.data?.bonus ?? [])],
        avoid: [...(resolvedSkills?.data?.block ?? [])]
      }
    },
    deck: resolvedDeck?.data ? deckSlotsToPayload(resolvedDeck.data.slots) : [],
    parents: resolvedParents?.data ? normalizeParentsPayload(resolvedParents.data) : [],
    note: uma.note.trim() || null
  };
}

const PLANNED_MONTH_SHORT = [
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

function normalizePlannedRaceGrade(raw: string | undefined): RaceGrade {
  const upper = (raw ?? '').trim().toUpperCase().replace('-', '');
  if (upper === 'G1' || upper === 'GI') return 'G1';
  if (upper === 'G2' || upper === 'GII') return 'G2';
  if (upper === 'G3' || upper === 'GIII') return 'G3';
  if (upper === 'OP') return 'OP';
  if (upper === 'PREOP') return 'Pre-OP';
  return 'G1';
}

function parsePlannedTurnParts(turn: string): { month: number; half: number } | null {
  return parseScheduleTurnCode(turn);
}

export function mergePlannedScheduleRaces(params: {
  baseRaces: readonly CareerScheduledRace[];
  plannedEntries: readonly RaceScheduleEntry[];
  currentTurn: number;
  currentFans: number;
  racePrograms: ReadonlyMap<number, RaceProgramEntry>;
  deckBonuses?: CareerDeckBonuses | null;
}): CareerScheduledRace[] {
  const { baseRaces, plannedEntries, currentTurn, currentFans, racePrograms, deckBonuses } = params;
  if (plannedEntries.length === 0) return [...baseRaces];

  const existingKeys = new Set<string>();
  const existingProgramTurns = new Set<string>();
  for (const race of baseRaces) {
    existingKeys.add(`${race.programId}:${race.turn ?? 'x'}`);
    if (race.programId > 0) {
      existingProgramTurns.add(`${race.programId}:${race.yearLabel}`);
    }
  }

  const extras: CareerScheduledRace[] = [];
  for (const entry of plannedEntries) {
    const program = resolveScheduleEntryProgram(entry, racePrograms);
    const resolvedProgramId = program?.programId ?? entry.program_id;
    const yearIndex = Math.max(1, Math.min(3, entry.year || 1)) - 1;
    const yearLabel =
      yearIndex === 0 ? 'Junior Year' : yearIndex === 1 ? 'Classic Year' : 'Senior Year';
    const parsedTurn = parsePlannedTurnParts(entry.turn);
    const month = program?.month ?? parsedTurn?.month ?? null;
    const half = program?.half ?? parsedTurn?.half ?? null;
    const raceTurn =
      month !== null && half !== null ? yearIndex * 24 + (month - 1) * 2 + half : null;
    const turnsUntil = raceTurn !== null ? raceTurn - currentTurn : null;
    if (turnsUntil !== null && turnsUntil < 0) continue;

    const exactKey = `${resolvedProgramId}:${raceTurn ?? 'x'}`;
    const yearKey = `${resolvedProgramId}:${yearLabel}`;
    if (existingKeys.has(exactKey) || existingProgramTurns.has(yearKey)) continue;
    existingKeys.add(exactKey);
    existingProgramTurns.add(yearKey);

    const grade = program?.grade ?? normalizePlannedRaceGrade(entry.grade);
    const needFanCount = program?.needFanCount ?? null;
    const fanDeficit = needFanCount !== null ? Math.max(0, needFanCount - currentFans) : 0;
    const scheduleLabel =
      program?.turnLabel ??
      (month !== null && half !== null
        ? `${half === 1 ? 'Early' : 'Late'} ${PLANNED_MONTH_SHORT[month - 1]}`
        : entry.turn);

    const rewardEstimate = deckBonuses
      ? computeRaceRewardEstimate({
          grade,
          isGoal: false,
          baseFans: program?.fanCount ?? null,
          raceBonusPct: deckBonuses.raceBonusPct,
          fanBonusPct: deckBonuses.fanBonusPct,
          ground: program?.ground ?? null,
          hasG1Spark: Boolean(program?.hasG1Spark)
        })
      : null;

    extras.push({
      programId: resolvedProgramId,
      turn: raceTurn,
      turnsUntil,
      yearLabel,
      scheduleLabel,
      badge: program ?? {
        id: String(entry.program_id),
        name: entry.name,
        shortName: entry.name,
        grade
      },
      needFanCount,
      fanDeficit,
      isGoal: false,
      isPlanned: true,
      goalRequirement: 'Planned',
      rewardEstimate,
      distanceMeters: program?.distance ?? null,
      groundLabel: program?.ground === 1 ? 'Turf' : program?.ground === 2 ? 'Dirt' : null
    });
  }

  if (extras.length === 0) return [...baseRaces];

  return [...baseRaces, ...extras].sort((left, right) => {
    const leftUntil = left.turnsUntil ?? 9999;
    const rightUntil = right.turnsUntil ?? 9999;
    if (leftUntil !== rightUntil) return leftUntil - rightUntil;
    if (Boolean(left.isGoal) !== Boolean(right.isGoal)) return left.isGoal ? -1 : 1;
    return left.programId - right.programId;
  });
}

export interface ActiveSetupStatTargetProgress {
  key: 'speed' | 'stamina' | 'power' | 'guts' | 'wiz';
  label: string;
  current: number;
  target: number;
  met: boolean;
}

export function summarizeActiveSetupTargets(
  snapshot: ActiveCareerSetupSnapshot | null,
  stats: readonly [number, number, number, number, number]
): {
  items: ActiveSetupStatTargetProgress[];
  completed: number;
  total: number;
} | null {
  const targets = snapshot?.statTargets;
  if (!targets) return null;
  const entries: Array<{
    key: ActiveSetupStatTargetProgress['key'];
    label: string;
    current: number;
    target: number;
  }> = [
    { key: 'speed', label: 'SPD', current: stats[0], target: targets.min_speed },
    { key: 'stamina', label: 'STA', current: stats[1], target: targets.min_stamina },
    { key: 'power', label: 'PWR', current: stats[2], target: targets.min_power },
    { key: 'guts', label: 'GUT', current: stats[3], target: targets.min_guts },
    { key: 'wiz', label: 'WIT', current: stats[4], target: targets.min_wiz }
  ];
  const items: ActiveSetupStatTargetProgress[] = entries
    .filter((entry) => entry.target > 0)
    .map((entry) => ({
      ...entry,
      met: entry.current >= entry.target
    }));
  if (items.length === 0) return null;
  return {
    items,
    completed: items.filter((item) => item.met).length,
    total: items.length
  };
}
