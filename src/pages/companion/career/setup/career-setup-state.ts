import type { RaceBadgeData, RaceGrade } from '@/components/game/race-types';
import type { SupportCardPickerOption } from '@/components/pickers/picker-types';
import { statIcon, statIconByName } from '@/lib/game-assets/art-links';
import {
  SCHEDULE_YEARS,
  mergeScheduleEntries,
  scheduleEntryFor,
  type RaceScheduleEntry
} from '@/lib/game-data/racing/race-schedule-import';
import {
  normalizeRaceName,
  type RaceProgramEntry,
  type RaceYear
} from '@/lib/game-data/racing/races';
import { isEvoSkill, type SkillData } from '@/lib/game-data/skills/skills';
import { DEFAULT_CHARA_GOAL_SCHEDULES } from '@/pages/training/trainee-schedules';
import type { GameRegion } from '../../companion-live-state';
import type { SupportRosterEntry } from '../../companion-repository';
import type { CareerDraftRecommendation } from '../career-draft-repository';
import {
  CAREER_PLAN_STYLE_OPTIONS,
  type CareerPlanDeckSlotPayload,
  type CareerPlanParentsPayload,
  type CareerPlanRecord,
  type CareerPlanSkillTargets,
  type CareerPlanStyle,
  type CareerPlanTargetsPayload,
  type CareerPlanUpsertPayload
} from '../career-plan-repository';
import { computeDeckBonuses, type CareerDeckBonuses } from '../career-race';
import type { MasterSupportCardEffects } from '../local-master';
import type { RaceScheduleRecord } from '../race-schedule-repository';
import { createDummySparkPresetProvider, type SparkSkillPreset } from '../spark-presets';

export type SetupTabId = 'overview' | 'deck' | 'skills' | 'parents' | 'schedules';
export type CareerSetupSection = SetupTabId;

export interface CareerSetupDeclaration {
  card_id: number;
  scenario_id: number;
  style: CareerPlanStyle;
}

export interface DraftDeckSlot {
  role: string;
  kind: string;
  supportCardId: number | null;
  substitutes: number[];
  why: string | null;
}

export type StatTargetKey = 'min_speed' | 'min_stamina' | 'min_power' | 'min_guts' | 'min_wiz';

export type SkillFilterCategory = 'all' | 'gold' | 'speed' | 'recovery' | 'accel';

export interface SetupPlanDirty {
  deck: boolean;
  skills: boolean;
  parents: boolean;
}

export interface SetupPlanDraft {
  name: string;
  style: CareerPlanStyle;
  note: string;
  targets: Record<StatTargetKey, string>;
  slots: DraftDeckSlot[];
  skills: CareerPlanSkillTargets;
  blue: number[];
  pink: number[];
  white: number[];
  parentNote: string;
  extraParents: CareerPlanParentsPayload[];
  dirty: SetupPlanDirty;
}

export interface SetupScheduleDraft {
  creatingNew: boolean;
  selectedScheduleId: string | null;
  name: string;
  cardId: number | null;
  scenarioId: number | null;
  style: CareerPlanStyle | null;
  entries: RaceScheduleEntry[];
  note: string | null;
  dirty: boolean;
}

export const DECLARATION_STORAGE_KEY = 'uma:career-draft-declaration';
export const SCHEDULE_STORAGE_KEY_PREFIX = 'uma:career-schedule-id:';

export const STAT_SPECS: ReadonlyArray<{
  key: StatTargetKey;
  id: 'speed' | 'stamina' | 'power' | 'guts' | 'wit';
  label: string;
  shortLabel: string;
  defaultValue: number;
  icon: string;
}> = [
  {
    key: 'min_speed',
    id: 'speed',
    label: 'Min Speed',
    shortLabel: 'Speed',
    defaultValue: 1000,
    icon: statIcon('speed')
  },
  {
    key: 'min_stamina',
    id: 'stamina',
    label: 'Min Stamina',
    shortLabel: 'Stamina',
    defaultValue: 600,
    icon: statIcon('stamina')
  },
  {
    key: 'min_power',
    id: 'power',
    label: 'Min Power',
    shortLabel: 'Power',
    defaultValue: 800,
    icon: statIcon('power')
  },
  {
    key: 'min_guts',
    id: 'guts',
    label: 'Min Guts',
    shortLabel: 'Guts',
    defaultValue: 400,
    icon: statIcon('guts')
  },
  {
    key: 'min_wiz',
    id: 'wit',
    label: 'Min Wit',
    shortLabel: 'Wit',
    defaultValue: 900,
    icon: statIcon('wit')
  }
];

export const SLOT_KIND_OPTIONS = [
  { value: 'speed', label: 'Speed' },
  { value: 'stamina', label: 'Stamina' },
  { value: 'power', label: 'Power' },
  { value: 'guts', label: 'Guts' },
  { value: 'wiz', label: 'Wit' },
  { value: 'friend', label: 'Friend' },
  { value: 'group', label: 'Group' }
];

const KIND_LABELS: Record<string, string> = {
  speed: 'Speed',
  stamina: 'Stamina',
  power: 'Power',
  guts: 'Guts',
  wiz: 'Wit',
  friend: 'Friend',
  group: 'Group',
  train: 'Train'
};

export function validCareerStyle(raw: unknown): CareerPlanStyle {
  return CAREER_PLAN_STYLE_OPTIONS.find((option) => option.id === raw)?.id ?? 'senko';
}

export function careerStyleLabel(style: string): string {
  return CAREER_PLAN_STYLE_OPTIONS.find((option) => option.id === style)?.label ?? style;
}

export function slotKindLabel(kind: string | null, role: string): string {
  const key = (kind ?? role).toLowerCase();
  return KIND_LABELS[key] ?? key;
}

export function inventoryStateLabel(
  state: CareerDraftRecommendation['inventory_state'],
  stale: boolean
): string {
  const base =
    state === 'memory' ? 'Live roster' : state === 'login' ? 'Login roster' : 'No roster uploaded';
  return stale && state !== 'none' ? `${base} (stale)` : base;
}

export function readStoredDeclaration(): CareerSetupDeclaration | null {
  try {
    const raw = localStorage.getItem(DECLARATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CareerSetupDeclaration>;
    if (
      typeof parsed.card_id === 'number' &&
      parsed.card_id > 0 &&
      typeof parsed.scenario_id === 'number' &&
      parsed.scenario_id > 0
    ) {
      return {
        card_id: parsed.card_id,
        scenario_id: parsed.scenario_id,
        style: validCareerStyle(parsed.style)
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function writeStoredDeclaration(next: CareerSetupDeclaration | null): void {
  try {
    if (next) localStorage.setItem(DECLARATION_STORAGE_KEY, JSON.stringify(next));
    else localStorage.removeItem(DECLARATION_STORAGE_KEY);
  } catch {
    return;
  }
}

export function readStoredScheduleId(region: GameRegion): string | null {
  try {
    return localStorage.getItem(`${SCHEDULE_STORAGE_KEY_PREFIX}${region}`);
  } catch {
    return null;
  }
}

export function writeStoredScheduleId(region: GameRegion, scheduleId: string | null): void {
  try {
    const key = `${SCHEDULE_STORAGE_KEY_PREFIX}${region}`;
    if (scheduleId) localStorage.setItem(key, scheduleId);
    else localStorage.removeItem(key);
  } catch {
    return;
  }
}

export function seedRecordFromDraft(
  source: CareerDraftRecommendation,
  accountId: string,
  region: GameRegion,
  forCopy = false
): CareerPlanRecord {
  const deck: CareerPlanDeckSlotPayload[] = source.slots.map((slot) => ({
    role: slot.role,
    kind: slot.kind,
    picks: slot.pick ? [slot.pick.support_card_id] : [],
    why: slot.why
  }));
  const now = new Date().toISOString();
  return {
    plan_id: forCopy ? '' : (source.plan_id ?? ''),
    account_id: accountId,
    region,
    name: forCopy ? 'default' : (source.name ?? 'default'),
    card_id: source.card_id,
    scenario_id: source.scenario_id,
    style: validCareerStyle(source.style),
    targets: {
      min_speed: source.targets.min_speed,
      min_stamina: source.targets.min_stamina,
      min_power: source.targets.min_power,
      min_guts: source.targets.min_guts,
      min_wiz: source.targets.min_wiz,
      skills: {
        needed: [...source.targets.skills.needed],
        nice: [...source.targets.skills.nice],
        avoid: [...source.targets.skills.avoid]
      }
    },
    deck,
    parents: source.parent_targets.map((entry) => ({
      blue: [...entry.blue],
      pink: [...entry.pink],
      white: [...entry.white],
      note: entry.note
    })),
    note: source.note,
    visibility: forCopy ? 'private' : source.share_id ? 'public' : 'private',
    share_id: forCopy ? null : source.share_id,
    share_path: forCopy ? null : source.share_id ? `/career-plans/${source.share_id}` : null,
    created_at: now,
    updated_at: now
  };
}

export function createEmptyDeckSlots(existingDeck?: CareerPlanDeckSlotPayload[]): DraftDeckSlot[] {
  const source = existingDeck ?? [];
  const slots: DraftDeckSlot[] = [];
  for (let index = 0; index < 6; index += 1) {
    const stored = source[index];
    slots.push({
      role: stored?.role ?? (index === 5 ? 'friend' : 'train'),
      kind: stored?.kind ?? (index === 5 ? 'friend' : (SLOT_KIND_OPTIONS[index]?.value ?? 'speed')),
      supportCardId: stored?.picks?.[0] ?? null,
      substitutes: stored?.picks?.slice(1) ?? [],
      why: stored?.why ?? null
    });
  }
  return slots;
}

export function deckSlotsToPayload(slots: DraftDeckSlot[]): CareerPlanDeckSlotPayload[] {
  return slots.flatMap((slot) => {
    const primary = slot.supportCardId;
    if (primary === null) return [];
    const substitutes = slot.substitutes.filter((id) => id !== primary);
    return [
      {
        role: slot.role,
        kind: slot.kind,
        picks: [primary, ...substitutes],
        why: slot.why?.trim() || null
      }
    ];
  });
}

export function parseStatTarget(raw: string): number {
  const parsed = Math.round(Number(raw));
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.min(2000, parsed);
}

export function baseUpsertFromSource(params: {
  plan: CareerPlanRecord | null;
  draft: CareerDraftRecommendation | null;
  accountId: string;
  region: GameRegion;
  cardId: number;
  scenarioId: number;
  style: CareerPlanStyle;
}): CareerPlanUpsertPayload {
  const seed =
    params.plan ??
    (params.draft && params.draft.source !== 'none'
      ? seedRecordFromDraft(params.draft, params.accountId, params.region, false)
      : null);

  return {
    region: params.region,
    name: seed?.name?.trim() || 'default',
    card_id: params.cardId,
    scenario_id: params.scenarioId,
    style: seed?.style ?? params.style,
    targets: {
      min_speed: seed?.targets.min_speed ?? 1000,
      min_stamina: seed?.targets.min_stamina ?? 600,
      min_power: seed?.targets.min_power ?? 800,
      min_guts: seed?.targets.min_guts ?? 400,
      min_wiz: seed?.targets.min_wiz ?? 900,
      skills: {
        needed: [...(seed?.targets.skills.needed ?? [])],
        nice: [...(seed?.targets.skills.nice ?? [])],
        avoid: [...(seed?.targets.skills.avoid ?? [])]
      }
    },
    deck: (seed?.deck ?? []).map((slot) => ({
      role: slot.role,
      kind: slot.kind,
      picks: [...slot.picks],
      why: slot.why
    })),
    parents: (seed?.parents ?? []).map((entry) => ({
      blue: [...entry.blue],
      pink: [...entry.pink],
      white: [...entry.white],
      note: entry.note
    })),
    note: seed?.note ?? null
  };
}

export function normalizeParentsPayload(
  blue: number[],
  pink: number[],
  white: number[],
  note: string,
  extraParents: CareerPlanParentsPayload[] = []
): CareerPlanParentsPayload[] {
  const trimmedNote = note.trim() || null;
  if (
    blue.length === 0 &&
    pink.length === 0 &&
    white.length === 0 &&
    !trimmedNote &&
    extraParents.length === 0
  ) {
    return [];
  }
  return [
    { blue: [...blue], pink: [...pink], white: [...white], note: trimmedNote },
    ...extraParents
  ];
}

export function skillChipRarity(
  skill: SkillData | undefined
): 'normal' | 'gold' | 'evolved' | 'unique-main' | 'unique-inherited' {
  if (!skill) return 'normal';
  if (isEvoSkill(skill)) return 'evolved';
  if (skill.unique) return skill.inherited ? 'unique-inherited' : 'unique-main';
  if (skill.rarity >= 2) return 'gold';
  return 'normal';
}

export function skillMatchesCategory(skill: SkillData, category: SkillFilterCategory): boolean {
  if (category === 'all') return true;
  if (category === 'gold') return skill.rarity >= 2 && !skill.unique;
  const icon = skill.icon ?? '';
  const text = `${skill.name} ${skill.effect ?? ''} ${skill.description ?? ''}`.toLowerCase();
  if (category === 'recovery') {
    return icon.includes('2002') || /\brecover|stamina|endurance\b/.test(text);
  }
  if (category === 'accel') {
    return icon.includes('2004') || /\baccelerat/.test(text);
  }
  if (category === 'speed') {
    return icon.includes('2001') || /\bspeed|velocity\b/.test(text);
  }
  return true;
}

export function skillBucketPointTotal(
  catalog: ReadonlyMap<number, SkillData> | null,
  ids: readonly number[]
): number | null {
  if (!catalog) return null;
  let total = 0;
  for (const id of ids) {
    const cost = catalog.get(id)?.baseCost;
    if (typeof cost === 'number' && Number.isFinite(cost)) total += cost;
  }
  return total;
}

export function sanitizeSkillTargets(skills: CareerPlanSkillTargets): CareerPlanSkillTargets {
  return {
    needed: [...new Set(skills.needed)],
    nice: [...new Set(skills.nice)],
    avoid: [...new Set(skills.avoid)]
  };
}

export function createEmptyPlanDraft(defaultStyle: CareerPlanStyle = 'senko'): SetupPlanDraft {
  return {
    name: 'default',
    style: defaultStyle,
    note: '',
    targets: {
      min_speed: '1000',
      min_stamina: '600',
      min_power: '800',
      min_guts: '400',
      min_wiz: '900'
    },
    slots: createEmptyDeckSlots(),
    skills: {
      needed: [],
      nice: [],
      avoid: []
    },
    blue: [],
    pink: [],
    white: [],
    parentNote: '',
    extraParents: [],
    dirty: {
      deck: false,
      skills: false,
      parents: false
    }
  };
}

export function hydratePlanDraft(
  current: SetupPlanDraft,
  seed: CareerPlanUpsertPayload,
  forceAll = false
): SetupPlanDraft {
  const updateDeck = forceAll || !current.dirty.deck;
  const updateSkills = forceAll || !current.dirty.skills;
  const updateParents = forceAll || !current.dirty.parents;
  const primaryParent = seed.parents[0];

  return {
    name: updateDeck ? seed.name : current.name,
    style: updateDeck ? seed.style : current.style,
    note: updateDeck ? (seed.note ?? '') : current.note,
    targets: updateDeck
      ? {
          min_speed: String(seed.targets.min_speed),
          min_stamina: String(seed.targets.min_stamina),
          min_power: String(seed.targets.min_power),
          min_guts: String(seed.targets.min_guts),
          min_wiz: String(seed.targets.min_wiz)
        }
      : current.targets,
    slots: updateDeck ? createEmptyDeckSlots(seed.deck) : current.slots,
    skills: updateSkills
      ? {
          needed: [...seed.targets.skills.needed],
          nice: [...seed.targets.skills.nice],
          avoid: [...seed.targets.skills.avoid]
        }
      : current.skills,
    blue: updateParents ? [...(primaryParent?.blue ?? [])] : current.blue,
    pink: updateParents ? [...(primaryParent?.pink ?? [])] : current.pink,
    white: updateParents ? [...(primaryParent?.white ?? [])] : current.white,
    parentNote: updateParents ? (primaryParent?.note ?? '') : current.parentNote,
    extraParents: updateParents
      ? seed.parents.slice(1).map((entry) => ({
          blue: [...entry.blue],
          pink: [...entry.pink],
          white: [...entry.white],
          note: entry.note
        }))
      : current.extraParents,
    dirty: {
      deck: forceAll ? false : current.dirty.deck,
      skills: forceAll ? false : current.dirty.skills,
      parents: forceAll ? false : current.dirty.parents
    }
  };
}

export function planDraftToTargetsPayload(planDraft: SetupPlanDraft): CareerPlanTargetsPayload {
  return {
    min_speed: parseStatTarget(planDraft.targets.min_speed),
    min_stamina: parseStatTarget(planDraft.targets.min_stamina),
    min_power: parseStatTarget(planDraft.targets.min_power),
    min_guts: parseStatTarget(planDraft.targets.min_guts),
    min_wiz: parseStatTarget(planDraft.targets.min_wiz),
    skills: sanitizeSkillTargets(planDraft.skills)
  };
}

export function dirtySectionLabels(
  planDraft: SetupPlanDraft,
  scheduleDraft: SetupScheduleDraft
): string[] {
  const labels: string[] = [];
  if (planDraft.dirty.deck) labels.push('Deck & Stats');
  if (planDraft.dirty.skills) labels.push('Skills');
  if (planDraft.dirty.parents) labels.push('Parents');
  if (scheduleDraft.dirty) labels.push('Schedules');
  return labels;
}

export function createEmptyScheduleDraft(defaultCardId: number | null = null): SetupScheduleDraft {
  return {
    creatingNew: false,
    selectedScheduleId: null,
    name: '',
    cardId: defaultCardId,
    scenarioId: null,
    style: null,
    entries: [],
    note: null,
    dirty: false
  };
}

export function hydrateScheduleDraft(
  record: RaceScheduleRecord | null,
  creatingNew: boolean,
  defaultCardId: number | null
): SetupScheduleDraft {
  if (creatingNew) {
    return {
      creatingNew: true,
      selectedScheduleId: null,
      name: '',
      cardId: defaultCardId,
      scenarioId: null,
      style: null,
      entries: [],
      note: null,
      dirty: false
    };
  }
  if (!record) {
    return createEmptyScheduleDraft(defaultCardId);
  }
  return {
    creatingNew: false,
    selectedScheduleId: record.schedule_id,
    name: record.name,
    cardId: record.card_id,
    scenarioId: record.scenario_id,
    style: record.style,
    entries: [...record.entries],
    note: record.note,
    dirty: false
  };
}

export function parseScheduleTurnCode(turn: string): { month: number; half: number } | null {
  const match = /^(\d{1,2})[-_](\d{1,2})$/.exec(turn.trim());
  if (!match) return null;
  const month = Number(match[1]);
  const half = Number(match[2]);
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  if (half !== 1 && half !== 2) return null;
  return { month, half };
}

export function resolveScheduleEntryProgram(
  entry: RaceScheduleEntry,
  programs: ReadonlyMap<number, RaceProgramEntry> | null
): RaceProgramEntry | null {
  if (!programs) return null;
  const direct = programs.get(entry.program_id);
  if (direct) return direct;
  const yearOption = SCHEDULE_YEARS.find((option) => option.value === entry.year);
  const parsedTurn = parseScheduleTurnCode(entry.turn);
  const normalizedTarget = normalizeRaceName(entry.name);
  let fallbackBySlot: RaceProgramEntry | null = null;
  for (const program of programs.values()) {
    if (yearOption && program.years.length > 0 && !program.years.includes(yearOption.id)) {
      continue;
    }
    const nameMatches =
      normalizedTarget.length > 0 &&
      (normalizeRaceName(program.name) === normalizedTarget ||
        normalizeRaceName(program.shortName ?? '') === normalizedTarget);
    const slotMatches =
      !parsedTurn || (program.month === parsedTurn.month && program.half === parsedTurn.half);
    if (nameMatches && slotMatches) return program;
    if (nameMatches && !fallbackBySlot) fallbackBySlot = program;
  }
  return fallbackBySlot;
}

export function scheduleSelectedKeys(
  entries: readonly RaceScheduleEntry[],
  programs: ReadonlyMap<number, RaceProgramEntry> | null
): string[] {
  if (!programs) return [];
  const keys: string[] = [];
  for (const entry of entries) {
    const yearOption = SCHEDULE_YEARS.find((option) => option.value === entry.year);
    const program = resolveScheduleEntryProgram(entry, programs);
    if (!yearOption || !program) continue;
    keys.push(`${yearOption.id}-${program.month}-${program.half}:${program.raceInstanceId}`);
  }
  return keys;
}

export function toggleCalendarScheduleEntry(
  entries: readonly RaceScheduleEntry[],
  race: RaceBadgeData,
  slotId: string,
  yearId: string,
  programs: ReadonlyMap<number, RaceProgramEntry> | null
): RaceScheduleEntry[] {
  if (!programs) return [...entries];
  const yearOption = SCHEDULE_YEARS.find((option) => option.id === yearId);
  if (!yearOption) return [...entries];

  const parts = slotId.split('-');
  const month = Number(parts[1]);
  const half = Number(parts[2]);
  const raceInstanceId = Number(race.id);
  if (
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12 ||
    (half !== 1 && half !== 2) ||
    !Number.isInteger(raceInstanceId) ||
    raceInstanceId <= 0
  ) {
    return [...entries];
  }

  const isSelectedAtSlot = entries.some((entry) => {
    if (entry.year !== yearOption.value) return false;
    const program = programs.get(entry.program_id);
    return (
      program !== undefined &&
      program.month === month &&
      program.half === half &&
      program.raceInstanceId === raceInstanceId
    );
  });

  if (isSelectedAtSlot) {
    return entries.filter((entry) => {
      if (entry.year !== yearOption.value) return true;
      const program = programs.get(entry.program_id);
      if (!program) return true;
      return !(
        program.month === month &&
        program.half === half &&
        program.raceInstanceId === raceInstanceId
      );
    });
  }

  let canonical: RaceProgramEntry | null = null;
  for (const program of programs.values()) {
    if (
      program.raceInstanceId === raceInstanceId &&
      program.years.includes(yearId as RaceYear) &&
      program.month === month &&
      program.half === half
    ) {
      if (!canonical || program.programId < canonical.programId) {
        canonical = program;
      }
    }
  }

  if (!canonical) return [...entries];
  return mergeScheduleEntries(entries, [scheduleEntryFor(canonical, yearId as RaceYear)]);
}

export function normalizeRaceGrade(grade: string): RaceGrade {
  if (grade === 'G1' || grade === 'G2' || grade === 'G3' || grade === 'OP' || grade === 'Pre-OP') {
    return grade;
  }
  return 'G3';
}

export const CANONICAL_BLUE_FACTOR_IDS: Readonly<Record<string, number>> = {
  speed: 10,
  stamina: 20,
  power: 30,
  guts: 40,
  wiz: 50
};

export const CANONICAL_PINK_FACTOR_IDS: Readonly<Record<string, number>> = {
  turf: 110,
  dirt: 120,
  nige: 210,
  senko: 220,
  sashi: 230,
  oikomi: 240,
  short: 310,
  mile: 320,
  middle: 330,
  long: 340
};

export const PINK_FACTOR_GROUPS: ReadonlyArray<{
  id: 'surface' | 'distance' | 'style';
  label: string;
  keys: readonly string[];
}> = [
  { id: 'surface', label: 'Surface', keys: ['turf', 'dirt'] },
  { id: 'distance', label: 'Distance', keys: ['short', 'mile', 'middle', 'long'] },
  { id: 'style', label: 'Style', keys: ['nige', 'senko', 'sashi', 'oikomi'] }
];

export const DECK_TYPE_ORDER = [
  'speed',
  'stamina',
  'power',
  'guts',
  'wiz',
  'friend',
  'group'
] as const;

export function supportTypeToSlotKind(type: string): string {
  const lower = type.trim().toLowerCase();
  if (lower === 'wit' || lower === 'wisdom' || lower === 'intelligence' || lower === 'wiz') {
    return 'wiz';
  }
  if (
    lower === 'speed' ||
    lower === 'stamina' ||
    lower === 'power' ||
    lower === 'guts' ||
    lower === 'friend' ||
    lower === 'group'
  ) {
    return lower;
  }
  return 'speed';
}

export interface DeckTypeCount {
  kind: string;
  label: string;
  icon: string | undefined;
  count: number;
}

export function deckTypeSummary(
  slots: readonly DraftDeckSlot[],
  supportCards: readonly SupportCardPickerOption[]
): DeckTypeCount[] {
  const cardById = new Map(supportCards.map((card) => [Number(card.id), card]));
  const counts = new Map<string, number>();
  for (const slot of slots) {
    if (slot.supportCardId === null) continue;
    const card = cardById.get(slot.supportCardId);
    const kind = card ? supportTypeToSlotKind(card.type) : slot.kind;
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  return DECK_TYPE_ORDER.flatMap((kind) => {
    const count = counts.get(kind) ?? 0;
    if (count === 0) return [];
    return [
      {
        kind,
        label: slotKindLabel(kind, 'train'),
        icon: statIconByName(kind),
        count
      }
    ];
  });
}

export function computeSetupDeckBonuses(params: {
  slots: readonly DraftDeckSlot[];
  roster: readonly SupportRosterEntry[];
  draft: CareerDraftRecommendation | null;
  supportCardEffects?: ReadonlyMap<number, MasterSupportCardEffects> | null;
  supportCardLevels?: ReadonlyMap<number, number[]> | null;
}): CareerDeckBonuses {
  const rosterById = new Map(params.roster.map((entry) => [entry.support_card_id, entry]));
  const deckSlots = params.slots.flatMap((slot, index) => {
    if (slot.supportCardId === null) return [];
    const owned = rosterById.get(slot.supportCardId);
    const draftPick = params.draft?.slots[index]?.pick;
    const limitBreak = owned
      ? owned.limit_break
      : draftPick?.support_card_id === slot.supportCardId
        ? draftPick.limit_break
        : slot.role === 'friend'
          ? 4
          : 0;
    return [
      {
        slot: index,
        supportCardId: slot.supportCardId,
        limitBreak,
        exp: null
      }
    ];
  });
  return computeDeckBonuses({
    deckSlots,
    supportCardEffects: params.supportCardEffects ?? undefined,
    supportCardLevels: params.supportCardLevels ?? undefined
  });
}

export function deckSkillHintCarriers(
  slots: readonly DraftDeckSlot[],
  hintMap: ReadonlyMap<number, number[]> | null
): Map<number, number[]> {
  const result = new Map<number, number[]>();
  if (!hintMap || hintMap.size === 0) return result;
  for (const slot of slots) {
    if (slot.supportCardId === null) continue;
    const hints = hintMap.get(slot.supportCardId);
    if (!hints) continue;
    for (const skillId of hints) {
      const existing = result.get(skillId);
      if (existing) {
        if (!existing.includes(slot.supportCardId)) existing.push(slot.supportCardId);
      } else {
        result.set(skillId, [slot.supportCardId]);
      }
    }
  }
  return result;
}

export interface DeckHintPoolEntry {
  skillId: number;
  name: string;
  carrierIds: number[];
}

export function deckHintPoolSkills(
  slots: readonly DraftDeckSlot[],
  hintMap: ReadonlyMap<number, number[]> | null,
  catalog: ReadonlyMap<number, SkillData> | null,
  pickedIds: ReadonlySet<number>
): DeckHintPoolEntry[] {
  const carriers = deckSkillHintCarriers(slots, hintMap);
  const items: DeckHintPoolEntry[] = [];
  for (const [skillId, carrierIds] of carriers.entries()) {
    if (pickedIds.has(skillId)) continue;
    const skill = catalog?.get(skillId);
    if (!skill?.name) continue;
    items.push({ skillId, name: skill.name, carrierIds });
  }
  return items.sort(
    (left, right) =>
      right.carrierIds.length - left.carrierIds.length || left.name.localeCompare(right.name)
  );
}

export function loadSetupSkillPresets(): SparkSkillPreset[] {
  const provider = createDummySparkPresetProvider();
  const builtIn = provider.getBuiltInPresets().filter((preset) => preset.skill_ids.length > 0);
  const user = provider.loadUserPresets().filter((preset) => preset.skill_ids.length > 0);
  return [...user, ...builtIn];
}

export interface TraineeGoalDisplay {
  turn: number;
  yearLabel: string;
  whenLabel: string;
  raceName: string;
  grade: string;
}

const GOAL_MONTH_LABELS = [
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

export function traineeGoalRaces(cardId: number | null): TraineeGoalDisplay[] {
  if (!cardId || cardId <= 0) return [];
  const charaId = cardId >= 100_000 ? Math.floor(cardId / 100) : cardId;
  const goals =
    DEFAULT_CHARA_GOAL_SCHEDULES.get(cardId) ?? DEFAULT_CHARA_GOAL_SCHEDULES.get(charaId);
  if (!goals) return [];
  return goals.map((goal) => {
    const zeroBased = Math.max(0, goal.turn - 1);
    const yearIdx = Math.min(2, Math.floor(zeroBased / 24));
    const turnInYear = zeroBased % 24;
    const month = Math.floor(turnInYear / 2);
    const half = turnInYear % 2 === 0 ? 'Early' : 'Late';
    const yearLabel = yearIdx === 0 ? 'Junior' : yearIdx === 1 ? 'Classic' : 'Senior';
    const monthLabel = GOAL_MONTH_LABELS[month] ?? 'Jan';
    return {
      turn: goal.turn,
      yearLabel,
      whenLabel: `${yearLabel} ${monthLabel} ${half}`,
      raceName: goal.raceName,
      grade: goal.grade ?? 'Goal'
    };
  });
}

export interface ScheduleRoutePreset {
  id: string;
  label: string;
  targets: ReadonlyArray<{ year: RaceYear; name: string }>;
}

export const SCHEDULE_ROUTE_PRESETS: readonly ScheduleRoutePreset[] = [
  {
    id: 'classic-triple-crown',
    label: 'Triple Crown',
    targets: [
      { year: 'classic', name: 'Satsuki Sho' },
      { year: 'classic', name: 'Tokyo Yushun (Japanese Derby)' },
      { year: 'classic', name: 'Kikuka Sho' }
    ]
  },
  {
    id: 'triple-tiara',
    label: 'Triple Tiara',
    targets: [
      { year: 'classic', name: 'Oka Sho' },
      { year: 'classic', name: 'Japanese Oaks' },
      { year: 'classic', name: 'Shuka Sho' }
    ]
  },
  {
    id: 'senior-autumn',
    label: 'Senior Autumn G1s',
    targets: [
      { year: 'senior', name: 'Tenno Sho (Autumn)' },
      { year: 'senior', name: 'Japan Cup' },
      { year: 'senior', name: 'Arima Kinen' }
    ]
  },
  {
    id: 'mile-g1',
    label: 'Mile G1 Core',
    targets: [
      { year: 'classic', name: 'NHK Mile Cup' },
      { year: 'classic', name: 'Yasuda Kinen' },
      { year: 'classic', name: 'Mile Championship' },
      { year: 'senior', name: 'Victoria Mile' },
      { year: 'senior', name: 'Yasuda Kinen' },
      { year: 'senior', name: 'Mile Championship' }
    ]
  }
];

export function resolveScheduleRoutePreset(
  preset: ScheduleRoutePreset,
  programs: ReadonlyMap<number, RaceProgramEntry> | null
): RaceScheduleEntry[] {
  if (!programs || programs.size === 0) return [];
  const added: RaceScheduleEntry[] = [];
  for (const target of preset.targets) {
    const wanted = normalizeRaceName(target.name);
    let matched: RaceProgramEntry | null = null;
    for (const program of programs.values()) {
      if (!program.years.includes(target.year)) continue;
      const candidateName = normalizeRaceName(program.name);
      const shortName = program.shortName ? normalizeRaceName(program.shortName) : '';
      if (candidateName === wanted || shortName === wanted) {
        if (!matched || program.programId < matched.programId) {
          matched = program;
        }
      }
    }
    if (matched) {
      added.push(scheduleEntryFor(matched, target.year));
    }
  }
  return mergeScheduleEntries([], added);
}
