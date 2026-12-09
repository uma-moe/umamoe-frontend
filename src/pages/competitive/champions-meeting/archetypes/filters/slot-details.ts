import { skillIcon, supportCardHalf } from '@/lib/game-assets/art-links';
import {
  resolveEncodedSkill,
  skillSearchKeywords,
  type SkillData
} from '@/lib/game-data/skills/skills';
import {
  releasedSupportCards,
  supportCardDisplay,
  supportTypeName,
  type SupportCardData
} from '@/lib/game-data/support-cards/support-card-details';
import type { ComboboxOption } from '@/components/controls/Combobox.svelte';
import type {
  AptitudeDetailFilter,
  DetailAptitudeField,
  DetailAptitudeMode,
  DetailFilter,
  DetailStatField,
  NumberDetailFilter,
  Requirement,
  SkillDetailFilter,
  SupportDetailFilter,
  TeamMatcher
} from '../../../hakuraku-types';

/** Server validation limits in umamoe-simdata-api (`parseRequirements`). */
export const MAX_SLOT_DETAILS = 24;
export const MAX_STAT_VALUE = 100_000;
export const MAX_TOTAL_SLOTS = 12;

export const STAT_FILTER_FIELDS: readonly {
  field: DetailStatField;
  label: string;
}[] = [
  { field: 'speed', label: 'Speed' },
  { field: 'stamina', label: 'Stamina' },
  { field: 'power', label: 'Power' },
  { field: 'guts', label: 'Guts' },
  { field: 'wit', label: 'Wit' },
  { field: 'skillPoints', label: 'Effective SP' }
];

export const APTITUDE_FILTER_FIELDS: readonly {
  field: DetailAptitudeField;
  label: string;
  shortLabel: string;
}[] = [
  { field: 'surface', label: 'Surface aptitude', shortLabel: 'Surface' },
  { field: 'distance', label: 'Distance aptitude', shortLabel: 'Distance' },
  { field: 'style', label: 'Style aptitude', shortLabel: 'Style' }
];

export const APTITUDE_MODE_OPTIONS: { value: DetailAptitudeMode; label: string }[] = [
  { value: 'atLeast', label: 'At least' },
  { value: 'exact', label: 'Exactly' },
  { value: 'atMost', label: 'At most' },
  { value: 'not', label: 'Not' }
];

export const APTITUDE_GRADE_LETTERS: Record<number, string> = {
  1: 'G',
  2: 'F',
  3: 'E',
  4: 'D',
  5: 'C',
  6: 'B',
  7: 'A',
  8: 'S'
};

export const APTITUDE_GRADE_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'Any' },
  { value: '8', label: 'S' },
  { value: '7', label: 'A' },
  { value: '6', label: 'B' },
  { value: '5', label: 'C' },
  { value: '4', label: 'D' },
  { value: '3', label: 'E' },
  { value: '2', label: 'F' },
  { value: '1', label: 'G' }
];

export const SUPPORT_LB_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'Any LB' },
  { value: '0', label: '0LB' },
  { value: '1', label: '1LB' },
  { value: '2', label: '2LB' },
  { value: '3', label: '3LB' },
  { value: '4', label: 'MLB' }
];

export interface StatRangeDraft {
  min: string;
  max: string;
}

export interface AptitudeDraft {
  mode: DetailAptitudeMode;
  grade: string;
}

export interface SkillDraftEntry {
  id: number;
  exclude: boolean;
}

export interface SupportDraftEntry {
  id: number;
  exclude: boolean;
  lb: string;
}

export interface SlotDetailsDraft {
  stats: Record<DetailStatField, StatRangeDraft>;
  aptitudes: Record<DetailAptitudeField, AptitudeDraft>;
  skills: SkillDraftEntry[];
  supports: SupportDraftEntry[];
}

export type SlotDetailsErrors = Partial<Record<DetailStatField | 'limit', string>>;
export type StatErrorTarget = 'min' | 'max' | 'both';
export type SlotDetailsErrorTargets = Partial<Record<DetailStatField, StatErrorTarget>>;

export type SlotDetailsTuple = [DetailFilter[], DetailFilter[], DetailFilter[]];

export interface DetailLookups {
  skills?: ReadonlyMap<number, SkillData>;
  supports?: ReadonlyMap<string, SupportCardData>;
}

const VALID_STAT_FIELDS = new Set<string>([
  'speed',
  'stamina',
  'power',
  'guts',
  'wit',
  'skillPoints'
]);
const VALID_APTITUDE_FIELDS = new Set<string>(['surface', 'distance', 'style']);
const VALID_APTITUDE_MODES = new Set<string>(['exact', 'not', 'atLeast', 'atMost']);

export function emptySlotDetails(): SlotDetailsTuple {
  return [[], [], []];
}

export function emptySlotDraft(): SlotDetailsDraft {
  return {
    stats: {
      speed: { min: '', max: '' },
      stamina: { min: '', max: '' },
      power: { min: '', max: '' },
      guts: { min: '', max: '' },
      wit: { min: '', max: '' },
      skillPoints: { min: '', max: '' }
    },
    aptitudes: {
      surface: { mode: 'atLeast', grade: '' },
      distance: { mode: 'atLeast', grade: '' },
      style: { mode: 'atLeast', grade: '' }
    },
    skills: [],
    supports: []
  };
}

export function detailsToDraft(details: readonly DetailFilter[] | undefined): SlotDetailsDraft {
  const draft = emptySlotDraft();
  if (!details?.length) return draft;

  for (const filter of details) {
    if (filter.kind === 'number') {
      draft.stats[filter.field] = {
        min: filter.min !== undefined ? String(filter.min) : '',
        max: filter.max !== undefined ? String(filter.max) : ''
      };
    } else if (filter.kind === 'aptitude') {
      draft.aptitudes[filter.field] = {
        mode: filter.mode,
        grade: String(filter.grade)
      };
    } else if (filter.kind === 'skill') {
      if (!draft.skills.some((entry) => entry.id === filter.id)) {
        draft.skills.push({ id: filter.id, exclude: Boolean(filter.exclude) });
      }
    } else if (filter.kind === 'support') {
      if (!draft.supports.some((entry) => entry.id === filter.id)) {
        draft.supports.push({
          id: filter.id,
          exclude: Boolean(filter.exclude),
          lb: filter.lb !== undefined ? String(filter.lb) : ''
        });
      }
    }
  }

  return draft;
}

function parseWholeStat(raw: string): { value?: number; error?: string } {
  const cleaned = raw.trim().replaceAll(',', '').replaceAll(' ', '');
  if (!cleaned) return { value: undefined };

  if (!/^\d+$/.test(cleaned)) {
    return { error: 'Use a whole number.' };
  }

  const value = Number(cleaned);
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_STAT_VALUE) {
    return { error: `Use 0 to ${MAX_STAT_VALUE.toLocaleString('en-US')}.` };
  }

  return { value };
}

export function draftToDetails(draft: SlotDetailsDraft): {
  details: DetailFilter[];
  errors: SlotDetailsErrors;
  errorTargets: SlotDetailsErrorTargets;
} {
  const details: DetailFilter[] = [];
  const errors: SlotDetailsErrors = {};
  const errorTargets: SlotDetailsErrorTargets = {};

  for (const { field } of STAT_FILTER_FIELDS) {
    const entry = draft.stats[field];
    const min = parseWholeStat(entry.min);
    const max = parseWholeStat(entry.max);

    if (min.error) {
      errors[field] = min.error;
      errorTargets[field] = max.error ? 'both' : 'min';
      continue;
    }

    if (max.error) {
      errors[field] = max.error;
      errorTargets[field] = 'max';
      continue;
    }

    if (min.value !== undefined && max.value !== undefined && min.value > max.value) {
      errors[field] = 'Min cannot exceed Max.';
      errorTargets[field] = 'both';
      continue;
    }

    if (min.value !== undefined || max.value !== undefined) {
      const filter: NumberDetailFilter = { kind: 'number', field };
      if (min.value !== undefined) filter.min = min.value;
      if (max.value !== undefined) filter.max = max.value;
      details.push(filter);
    }
  }

  for (const { field } of APTITUDE_FILTER_FIELDS) {
    const entry = draft.aptitudes[field];
    if (!entry.grade) continue;

    const grade = Number(entry.grade);
    if (Number.isInteger(grade) && grade >= 1 && grade <= 8) {
      const filter: AptitudeDetailFilter = {
        kind: 'aptitude',
        field,
        mode: entry.mode,
        grade
      };
      details.push(filter);
    }
  }

  for (const skill of draft.skills) {
    if (!Number.isInteger(skill.id) || skill.id <= 0) continue;
    const filter: SkillDetailFilter = { kind: 'skill', id: skill.id };
    if (skill.exclude) filter.exclude = true;
    details.push(filter);
  }

  for (const support of draft.supports) {
    if (!Number.isInteger(support.id) || support.id <= 0) continue;
    const filter: SupportDetailFilter = { kind: 'support', id: support.id };
    if (support.exclude) filter.exclude = true;
    if (support.lb !== '') {
      const lb = Number(support.lb);
      if (Number.isInteger(lb) && lb >= 0 && lb <= 4) filter.lb = lb;
    }

    details.push(filter);
  }

  if (details.length > MAX_SLOT_DETAILS) {
    errors.limit = `Use up to ${MAX_SLOT_DETAILS} detail filters per runner.`;
  }

  return { details, errors, errorTargets };
}

function detailFilterSignature(filter: DetailFilter): string {
  if (filter.kind === 'number') {
    return `number:${filter.field}:${filter.min ?? ''}:${filter.max ?? ''}`;
  }

  if (filter.kind === 'aptitude') {
    return `aptitude:${filter.field}:${filter.mode}:${filter.grade}`;
  }

  if (filter.kind === 'skill') {
    return `skill:${filter.id}:${filter.exclude ? '1' : '0'}`;
  }

  return `support:${filter.id}:${filter.exclude ? '1' : '0'}:${filter.lb ?? ''}`;
}

export function sameDetailList(
  left: readonly DetailFilter[],
  right: readonly DetailFilter[]
): boolean {
  if (left.length !== right.length) return false;
  const a = left.map(detailFilterSignature).sort();
  const b = right.map(detailFilterSignature).sort();
  return a.every((item, index) => item === b[index]);
}

export function draftFilterCount(draft: SlotDetailsDraft): number {
  let count = 0;

  for (const { field } of STAT_FILTER_FIELDS) {
    if (draft.stats[field].min.trim() || draft.stats[field].max.trim()) count++;
  }

  for (const { field } of APTITUDE_FILTER_FIELDS) {
    if (draft.aptitudes[field].grade) count++;
  }

  count += draft.skills.length;
  count += draft.supports.length;

  return count;
}

export function draftHasAnyInput(draft: SlotDetailsDraft): boolean {
  if (draftFilterCount(draft) > 0) return true;

  return APTITUDE_FILTER_FIELDS.some(({ field }) => draft.aptitudes[field].mode !== 'atLeast');
}

export function sanitizeDetailFilter(raw: unknown): DetailFilter | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const item = raw as Record<string, unknown>;

  if (item.kind === 'number') {
    const field = String(item.field);
    if (!VALID_STAT_FIELDS.has(field)) return null;

    const min = item.min === undefined ? undefined : Number(item.min);
    const max = item.max === undefined ? undefined : Number(item.max);
    if (min === undefined && max === undefined) return null;
    if (min !== undefined && (!Number.isInteger(min) || min < 0 || min > MAX_STAT_VALUE))
      return null;
    if (max !== undefined && (!Number.isInteger(max) || max < 0 || max > MAX_STAT_VALUE))
      return null;
    if (min !== undefined && max !== undefined && min > max) return null;

    const filter: NumberDetailFilter = { kind: 'number', field: field as DetailStatField };
    if (min !== undefined) filter.min = min;
    if (max !== undefined) filter.max = max;
    return filter;
  }

  if (item.kind === 'aptitude') {
    const field = String(item.field);
    const mode = String(item.mode);
    const grade = Number(item.grade);
    if (
      !VALID_APTITUDE_FIELDS.has(field) ||
      !VALID_APTITUDE_MODES.has(mode) ||
      !Number.isInteger(grade) ||
      grade < 1 ||
      grade > 8
    ) {
      return null;
    }

    return {
      kind: 'aptitude',
      field: field as DetailAptitudeField,
      mode: mode as DetailAptitudeMode,
      grade
    };
  }

  if (item.kind === 'skill') {
    const id = Number(item.id);
    if (!Number.isInteger(id) || id <= 0) return null;
    const filter: SkillDetailFilter = { kind: 'skill', id };
    if (item.exclude === true) filter.exclude = true;
    return filter;
  }

  if (item.kind === 'support') {
    const id = Number(item.id);
    if (!Number.isInteger(id) || id <= 0) return null;
    const lb = item.lb === undefined ? undefined : Number(item.lb);
    if (lb !== undefined && (!Number.isInteger(lb) || lb < 0 || lb > 4)) return null;

    const filter: SupportDetailFilter = { kind: 'support', id };
    if (item.exclude === true) filter.exclude = true;
    if (lb !== undefined) filter.lb = lb;
    return filter;
  }

  return null;
}

function sanitizeMatcher(raw: unknown): TeamMatcher | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const item = raw as Record<string, unknown>;
  const matcher: TeamMatcher = {};

  for (const key of ['card', 'chara', 'style'] as const) {
    const value = item[key];
    if (value === undefined) continue;
    const num = Number(value);
    if (!Number.isInteger(num) || num <= 0 || (key === 'style' && num > 6)) return null;
    matcher[key] = num;
  }

  return matcher;
}

export function sanitizeDetailList(raw: unknown): DetailFilter[] {
  if (!Array.isArray(raw)) return [];

  const result: DetailFilter[] = [];
  for (const item of raw) {
    const valid = sanitizeDetailFilter(item);
    if (valid) result.push(valid);
    if (result.length >= MAX_SLOT_DETAILS) break;
  }

  return result;
}

export function mergeSlotDetails(
  baseSlots: readonly Requirement[],
  slotDetails: readonly (readonly DetailFilter[])[],
  detailExclusions: readonly Requirement[] = []
): Requirement[] {
  const included = baseSlots.filter((slot) => !slot.exclude).slice(0, 3);
  while (included.length < 3) included.push({});

  const mergedIncluded = included.map((slot, index) => {
    const details = slotDetails[index];
    if (!details?.length) {
      const { details: _unused, ...clean } = slot;
      return clean;
    }

    return { ...slot, details: details.slice(0, MAX_SLOT_DETAILS) };
  });

  const baseExclusions = baseSlots.filter((slot) => slot.exclude);
  const availableExclusions = Math.max(0, MAX_TOTAL_SLOTS - mergedIncluded.length);
  const combinedExclusions = [...baseExclusions, ...detailExclusions].slice(0, availableExclusions);

  return [...mergedIncluded, ...combinedExclusions];
}

export function serializeSlotDetailsParam(
  slotDetails: readonly (readonly DetailFilter[])[],
  detailExclusions: readonly Requirement[]
): string {
  const slots: Record<string, DetailFilter[]> = {};
  for (let index = 0; index < 3; index++) {
    const list = slotDetails[index];
    if (list?.length) slots[String(index)] = list.slice(0, MAX_SLOT_DETAILS);
  }

  const exclude = detailExclusions.filter((slot) => slot.exclude && slot.details?.length);
  if (!Object.keys(slots).length && !exclude.length) return '';

  return JSON.stringify({
    ...(Object.keys(slots).length ? { slots } : {}),
    ...(exclude.length ? { exclude } : {})
  });
}

export function parseSlotDetailsParam(raw: string | null): {
  slotDetails: SlotDetailsTuple;
  detailExclusions: Requirement[];
} {
  const slotDetails = emptySlotDetails();
  const detailExclusions: Requirement[] = [];
  if (!raw) return { slotDetails, detailExclusions };

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { slotDetails, detailExclusions };
    }

    const record = parsed as Record<string, unknown>;
    if (record.slots && typeof record.slots === 'object' && !Array.isArray(record.slots)) {
      const slotMap = record.slots as Record<string, unknown>;
      for (const index of [0, 1, 2] as const) {
        slotDetails[index] = sanitizeDetailList(slotMap[String(index)]);
      }
    }

    if (Array.isArray(record.exclude)) {
      for (const item of record.exclude) {
        const matcher = sanitizeMatcher(item);
        const details = sanitizeDetailList((item as Record<string, unknown>)?.details);
        if (!matcher || !details.length) continue;
        detailExclusions.push({ ...matcher, exclude: true, details });
        if (detailExclusions.length >= MAX_TOTAL_SLOTS - 3) break;
      }
    }
  } catch {
    return { slotDetails: emptySlotDetails(), detailExclusions: [] };
  }

  return { slotDetails, detailExclusions };
}

const INHERITED_UNIQUE_FROM = 900_000;
const INHERITED_UNIQUE_TO = 1_000_000;

function isInheritedSkillId(id: number): boolean {
  return id >= INHERITED_UNIQUE_FROM && id < INHERITED_UNIQUE_TO;
}

function formatLabeledSkillName(name: string, inherited: boolean): string {
  if (!inherited || /\(inherited\)\s*$/i.test(name)) return name;
  return `${name} (Inherited)`;
}

export function formatSkillDisplay(
  id: number,
  skills?: ReadonlyMap<number, SkillData>
): { name: string; icon?: string; inherited: boolean } {
  const direct = skills?.get(id);
  if (direct?.name) {
    const inherited = Boolean(direct.inherited) || isInheritedSkillId(id);
    return {
      name: formatLabeledSkillName(direct.name, inherited),
      icon: skillIcon(direct.icon),
      inherited
    };
  }

  if (skills && isInheritedSkillId(id)) {
    const resolved = resolveEncodedSkill(skills, id);
    if (resolved.skill?.name) {
      return {
        name: formatLabeledSkillName(resolved.skill.name, true),
        icon: skillIcon(resolved.skill.icon),
        inherited: true
      };
    }
  }

  return { name: `Skill #${id}`, icon: undefined, inherited: isInheritedSkillId(id) };
}

export function formatDetailFilter(filter: DetailFilter, lookups: DetailLookups = {}): string {
  if (filter.kind === 'number') {
    const label =
      STAT_FILTER_FIELDS.find((entry) => entry.field === filter.field)?.label ?? filter.field;
    if (filter.min !== undefined && filter.max !== undefined) {
      return `${label} ${filter.min.toLocaleString('en-US')}-${filter.max.toLocaleString('en-US')}`;
    }

    if (filter.min !== undefined) {
      return `${label} ${filter.min.toLocaleString('en-US')}+`;
    }

    return `${label} <= ${(filter.max ?? 0).toLocaleString('en-US')}`;
  }

  if (filter.kind === 'aptitude') {
    const label =
      APTITUDE_FILTER_FIELDS.find((entry) => entry.field === filter.field)?.shortLabel ??
      filter.field;
    const grade = APTITUDE_GRADE_LETTERS[filter.grade] ?? String(filter.grade);
    const operator = {
      atLeast: '>=',
      exact: '=',
      atMost: '<=',
      not: '!='
    }[filter.mode];

    return `${label} ${operator} ${grade}`;
  }

  if (filter.kind === 'skill') {
    const baseName = formatSkillDisplay(filter.id, lookups.skills).name;
    return filter.exclude ? `Without ${baseName}` : baseName;
  }

  const card = lookups.supports?.get(String(filter.id));
  const display = card ? supportCardDisplay(card) : undefined;
  const rarityLabel =
    card?.rarity === 3 ? 'SSR' : card?.rarity === 2 ? 'SR' : card?.rarity === 1 ? 'R' : '';
  const typeLabel = card ? supportTypeName(card.type) : '';
  const cardLabel = display
    ? `${display.character}${rarityLabel ? ` (${rarityLabel} ${typeLabel})` : ''}`
    : `Support #${filter.id}`;
  const lbText = filter.lb === undefined ? '' : filter.lb === 4 ? ' MLB' : ` ${filter.lb}LB`;

  return `${filter.exclude ? 'Without ' : ''}${cardLabel}${lbText}`;
}

export function buildSkillPickerOptions(
  skills: ReadonlyMap<number, SkillData> | undefined,
  releasedIds: ReadonlySet<number> | undefined,
  selectedIds: ReadonlySet<number>
): ComboboxOption[] {
  if (!skills?.size) return [];

  const filterReleased = Boolean(releasedIds && releasedIds.size > 0);
  return [...skills.values()]
    .filter(
      (skill) =>
        skill.name.trim().length > 0 &&
        (!filterReleased || releasedIds!.has(skill.skill_id)) &&
        !selectedIds.has(skill.skill_id)
    )
    .sort((a, b) => a.name.localeCompare(b.name) || a.skill_id - b.skill_id)
    .map((skill) => {
      const inherited = Boolean(skill.inherited) || isInheritedSkillId(skill.skill_id);
      return {
        value: String(skill.skill_id),
        label: formatLabeledSkillName(skill.name, inherited),
        keywords: [skillSearchKeywords(skill, skills), inherited ? 'inherited' : '']
          .filter(Boolean)
          .join(' '),
        image: skillIcon(skill.icon)
      };
    });
}

export function buildSupportPickerOptions(
  cards: readonly SupportCardData[] | undefined,
  selectedIds: ReadonlySet<number>
): ComboboxOption[] {
  if (!cards?.length) return [];

  const released = releasedSupportCards(cards);
  const pool = released.length > 0 ? released : [...cards];

  return pool
    .filter((card) => !selectedIds.has(Number(card.id)))
    .map((card) => {
      const display = supportCardDisplay(card);
      const rarityLabel =
        card.rarity === 3 ? 'SSR' : card.rarity === 2 ? 'SR' : card.rarity === 1 ? 'R' : '';
      const typeLabel = supportTypeName(card.type);
      const titleSuffix =
        display.title && display.title !== display.character ? ` ${display.title}` : '';
      const meta = [rarityLabel, typeLabel].filter(Boolean).join(' ');

      return {
        value: card.id,
        label: `${display.character}${titleSuffix}${meta ? ` (${meta})` : ''}`,
        keywords: `${display.searchText} ${rarityLabel} ${typeLabel}`,
        image: supportCardHalf(card.id)
      };
    });
}
