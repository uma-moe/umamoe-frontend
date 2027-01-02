import type { RaceBadgeData, RaceGrade } from '@/components/game/race-types';
import type { SupportCardPickerOption } from '@/components/pickers/picker-types';
import { scenarioStatCaps } from '@/lib/game-data/scenarios';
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
import {
  createDummySparkPresetProvider,
  mergeSparkPresets,
  type SparkSkillPreset
} from '../spark-presets';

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
  limitBreak?: number | null;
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
  green?: number[];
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
  { value: 'speed', label: 'Speed', image: statIcon('speed') },
  { value: 'stamina', label: 'Stamina', image: statIcon('stamina') },
  { value: 'power', label: 'Power', image: statIcon('power') },
  { value: 'guts', label: 'Guts', image: statIcon('guts') },
  { value: 'wiz', label: 'Wit', image: statIcon('wit') },
  { value: 'friend', label: 'Friend', image: statIcon('friend') },
  { value: 'group', label: 'Group', image: statIcon('group') }
];

export interface StatTargetPreset {
  id: string;
  label: string;
  targets: Record<StatTargetKey, number>;
}

export const STAT_TARGET_PRESETS: readonly StatTargetPreset[] = [
  {
    id: 'sprint',
    label: 'Sprint',
    targets: { min_speed: 1200, min_stamina: 500, min_power: 1100, min_guts: 600, min_wiz: 1100 }
  },
  {
    id: 'mile',
    label: 'Mile',
    targets: { min_speed: 1200, min_stamina: 650, min_power: 1050, min_guts: 550, min_wiz: 1100 }
  },
  {
    id: 'medium',
    label: 'Medium',
    targets: { min_speed: 1200, min_stamina: 900, min_power: 950, min_guts: 500, min_wiz: 1050 }
  },
  {
    id: 'long',
    label: 'Long',
    targets: { min_speed: 1200, min_stamina: 1100, min_power: 850, min_guts: 500, min_wiz: 1000 }
  }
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
    parents: source.parent_targets.map(copyParentTargets),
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
  const slots: DraftDeckSlot[] = Array.from({ length: 6 }, (_, index) => ({
    role: index === 5 ? 'friend' : 'train',
    kind: index === 5 ? 'friend' : (SLOT_KIND_OPTIONS[index]?.value ?? 'speed'),
    supportCardId: null,
    substitutes: [],
    why: null
  }));

  if (source.length === 0) return slots;

  // Preserve exact positions when all 6 slots are present; otherwise keep friend/borrow in slot 5.
  if (source.length >= 6) {
    for (let index = 0; index < 6; index += 1) {
      const stored = source[index];
      if (!stored) continue;
      slots[index] = {
        role: stored.role ?? (index === 5 ? 'friend' : 'train'),
        kind:
          stored.kind ?? (index === 5 ? 'friend' : (SLOT_KIND_OPTIONS[index]?.value ?? 'speed')),
        supportCardId: stored.picks?.[0] ?? null,
        substitutes: stored.picks?.slice(1) ?? [],
        why: stored.why ?? null
      };
    }
    return slots;
  }

  let nextTrainIndex = 0;
  let friendPlaced = false;
  for (const stored of source) {
    const isFriend = stored.role === 'friend' && !friendPlaced;
    const targetIndex = isFriend ? 5 : nextTrainIndex;
    if (isFriend) {
      friendPlaced = true;
    } else {
      if (targetIndex >= 6) break;
      nextTrainIndex += 1;
    }
    slots[targetIndex] = {
      role: stored.role ?? (targetIndex === 5 ? 'friend' : 'train'),
      kind:
        stored.kind ??
        (targetIndex === 5 ? 'friend' : (SLOT_KIND_OPTIONS[targetIndex]?.value ?? 'speed')),
      supportCardId: stored.picks?.[0] ?? null,
      substitutes: stored.picks?.slice(1) ?? [],
      why: stored.why ?? null
    };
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

export function scenarioPresets(scenarioId: number | null): readonly StatTargetPreset[] {
  const caps = scenarioStatCaps(scenarioId);
  if (!caps) return STAT_TARGET_PRESETS;

  return STAT_TARGET_PRESETS.map((preset) => {
    const targets = { ...preset.targets, min_speed: caps.speed };
    for (const { id, key } of STAT_SPECS) {
      targets[key] = Math.min(targets[key], caps[id]);
    }

    return { ...preset, targets };
  });
}

export function matchingStatPreset(
  targets: StatTargetPreset['targets'] | null,
  presets: readonly StatTargetPreset[]
) {
  if (!targets) return undefined;

  return presets.find((preset) =>
    STAT_SPECS.every(({ key }) => preset.targets[key] === targets[key])
  );
}

export function parseStatTarget(raw: string, upperLimit = 2500): number {
  const parsed = Math.round(Number(raw));
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.min(upperLimit, parsed);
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
    parents: (seed?.parents ?? []).map(copyParentTargets),
    note: seed?.note ?? null
  };
}

function copyParentTargets({
  blue,
  pink,
  white,
  green,
  note
}: CareerPlanParentsPayload): CareerPlanParentsPayload {
  const targets: CareerPlanParentsPayload = {
    blue: [...blue],
    pink: [...pink],
    white: [...white],
    note
  };
  if (green?.length) targets.green = [...green];
  return targets;
}

export function normalizeParentsPayload(
  { blue, pink, white, green, note }: CareerPlanParentsPayload,
  extraParents: CareerPlanParentsPayload[] = []
): CareerPlanParentsPayload[] {
  const trimmedNote = note?.trim() || null;
  if (
    blue.length === 0 &&
    pink.length === 0 &&
    white.length === 0 &&
    !green?.length &&
    !trimmedNote &&
    extraParents.length === 0
  ) {
    return [];
  }
  return [copyParentTargets({ blue, pink, white, green, note: trimmedNote }), ...extraParents];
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
    green: updateParents ? [...(primaryParent?.green ?? [])] : current.green,
    parentNote: updateParents ? (primaryParent?.note ?? '') : current.parentNote,
    extraParents: updateParents
      ? seed.parents.slice(1).map(copyParentTargets)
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
  const normalizedTarget = normalizeRaceName(entry.name);
  if (
    direct &&
    (normalizedTarget.length === 0 ||
      normalizeRaceName(direct.name) === normalizedTarget ||
      normalizeRaceName(direct.shortName ?? '') === normalizedTarget)
  ) {
    return direct;
  }
  const yearOption = SCHEDULE_YEARS.find((option) => option.value === entry.year);
  const parsedTurn = parseScheduleTurnCode(entry.turn);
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
  return fallbackBySlot ?? direct ?? null;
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
    const program = resolveScheduleEntryProgram(entry, programs);
    return (
      program !== null &&
      program.month === month &&
      program.half === half &&
      program.raceInstanceId === raceInstanceId
    );
  });

  if (isSelectedAtSlot) {
    return entries.filter((entry) => {
      if (entry.year !== yearOption.value) return true;
      const program = resolveScheduleEntryProgram(entry, programs);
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
  cardById: ReadonlyMap<number, SupportCardPickerOption>
): DeckTypeCount[] {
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

export function resolveDeckSlotLimitBreak(
  slot: Pick<DraftDeckSlot, 'role' | 'supportCardId' | 'limitBreak'>,
  owned: SupportRosterEntry | undefined,
  draftPick?: { support_card_id: number; limit_break: number | null } | null
): number {
  if (typeof slot.limitBreak === 'number' && Number.isFinite(slot.limitBreak)) {
    return Math.max(0, Math.min(4, Math.trunc(slot.limitBreak)));
  }
  if (owned) {
    return Math.max(0, Math.min(4, Math.trunc(owned.limit_break)));
  }
  if (
    draftPick &&
    draftPick.support_card_id === slot.supportCardId &&
    typeof draftPick.limit_break === 'number' &&
    Number.isFinite(draftPick.limit_break)
  ) {
    return Math.max(0, Math.min(4, Math.trunc(draftPick.limit_break)));
  }
  return 4;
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
    const draftPick = params.draft?.slots[index]?.pick ?? null;
    const hasExplicitLb = typeof slot.limitBreak === 'number' && Number.isFinite(slot.limitBreak);
    const limitBreak = resolveDeckSlotLimitBreak(slot, owned, draftPick);
    const exp = !hasExplicitLb && owned ? owned.experience : null;
    return [
      {
        slot: index,
        supportCardId: slot.supportCardId,
        limitBreak,
        exp
      }
    ];
  });
  return computeDeckBonuses({
    deckSlots,
    supportCardEffects: params.supportCardEffects ?? undefined,
    supportCardLevels: params.supportCardLevels ?? undefined
  });
}

/** Maps each skill to the deck cards that list it in `skillsByCard` (hints or event skills). */
export function deckSkillCarriers(
  slots: readonly DraftDeckSlot[],
  skillsByCard: ReadonlyMap<number, number[]> | null
): Map<number, number[]> {
  const result = new Map<number, number[]>();
  if (!skillsByCard || skillsByCard.size === 0) return result;
  for (const slot of slots) {
    if (slot.supportCardId === null) continue;
    const skillIds = skillsByCard.get(slot.supportCardId);
    if (!skillIds) continue;
    for (const skillId of skillIds) {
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
  const carriers = deckSkillCarriers(slots, hintMap);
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
  return mergeSparkPresets(provider.getBuiltInPresets(), provider.loadUserPresets()).filter(
    (preset) => preset.skill_ids.length > 0
  );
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
  },
  {
    id: 'sprint-g1',
    label: 'Sprint G1s',
    targets: [
      { year: 'classic', name: 'Sprinters Stakes' },
      { year: 'senior', name: 'Takamatsunomiya Kinen' },
      { year: 'senior', name: 'Sprinters Stakes' }
    ]
  },
  {
    id: 'dirt-g1',
    label: 'Dirt G1s',
    targets: [
      { year: 'classic', name: 'Japan Dirt Derby' },
      { year: 'classic', name: 'JBC Classic' },
      { year: 'classic', name: 'Champions Cup' },
      { year: 'classic', name: 'Tokyo Daishoten' },
      { year: 'senior', name: 'February Stakes' },
      { year: 'senior', name: 'Teio Sho' }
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
