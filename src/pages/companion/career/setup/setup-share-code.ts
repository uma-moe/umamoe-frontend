import {
  resolveScheduleEntries,
  type RaceScheduleEntry,
  type StoredRaceScheduleEntry
} from '@/lib/game-data/racing/race-schedule-import';
import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
import { normalizeRegion, type GameRegion } from '../../companion-live-state';
import {
  CAREER_PLAN_NAME_MAX_LENGTH,
  CAREER_PLAN_STYLE_OPTIONS,
  type CareerPlanStyle
} from '../career-plan-repository';
import type { SparkPriorityMode } from '../career-sparks';
import { SPARK_PRESET_CODE_PREFIX } from '../spark-presets';
import { createEmptyDeckSlots, type DraftDeckSlot } from './career-setup-state';
import type { LibraryItem } from './library/library-items';
import {
  createSetupId,
  decodeSkillListShareCode,
  exportSkillListShareCode,
  normalizeRunGoal,
  resolveSlot,
  type SetupDeckData,
  type SetupDeckRecord,
  type SetupDistance,
  type SetupLibraryState,
  type SetupParentData,
  type SetupParentRecord,
  type SetupScheduleData,
  type SetupScheduleRecord,
  type SetupSkillListData,
  type SetupSkillListRecord,
  type SetupStatTargets,
  type SetupStyle,
  type SetupUmaRecord
} from './setup-library';

export const SETUP_SHARE_CODE_PREFIX = 'UMASETUP1.';

const MAX_NOTE_LENGTH = 500;
const MAX_SLOT_WHY_LENGTH = 200;
const MAX_IDS_PER_LIST = 100;
const MAX_SCHEDULE_ENTRIES = 80;
const MAX_CODE_LENGTH = 16_384;

const VALID_STYLES = new Set<CareerPlanStyle>(CAREER_PLAN_STYLE_OPTIONS.map((o) => o.id));
const VALID_DISTANCES = new Set<SetupDistance>(['sprint', 'mile', 'medium', 'long']);
const VALID_SETUP_STYLES = new Set<SetupStyle>(['front', 'pace', 'late', 'end']);
const VALID_SLOT_KINDS = new Set(['speed', 'stamina', 'power', 'guts', 'wiz', 'friend', 'group']);
const VALID_PRIORITIES = new Set<SparkPriorityMode>(['balanced', 'blue', 'pink', 'whites']);

interface WireDeckSlot {
  /** Slot index 0..5 */
  i: number;
  /** 'f' for friend/borrow, omitted for train */
  r?: 'f';
  /** Slot kind (speed/stamina/...) */
  k?: string;
  /** Primary support card id followed by substitutes */
  p: number[];
  /** Optional slot note */
  w?: string;
}

interface WireDeck {
  s: WireDeckSlot[];
  m?: string;
}

interface WireSkills {
  c?: number[];
  b?: number[];
  x?: number[];
  ds?: SetupDistance[];
  st?: SetupStyle[];
}

interface WireParents {
  b?: number[];
  k?: number[];
  g?: number[];
  w?: number[];
  o?: SparkPriorityMode;
  m?: string;
}

interface WireSchedule {
  e: [number, number][];
  c?: number;
  sc?: number;
  st?: CareerPlanStyle;
  m?: string;
}

type WirePayload =
  | {
      t: 'c';
      n: string;
      r?: 'jp';
      c?: number;
      sc?: number;
      st?: CareerPlanStyle;
      g?: 'loop';
      t5?: [number, number, number, number, number];
      d?: WireDeck;
      sk?: WireSkills;
      p?: WireParents;
      rc?: WireSchedule;
      m?: string;
    }
  | {
      t: 'd';
      n: string;
      r?: 'jp';
      d: WireDeck;
    }
  | {
      t: 'p';
      n: string;
      p: WireParents;
    }
  | {
      t: 'r';
      n: string;
      r?: 'jp';
      rc: WireSchedule;
    }
  | {
      t: 's';
      n: string;
      sk: WireSkills;
    };

function encodeUtf8ToBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeBase64UrlToUtf8(payload: string): string {
  const cleaned = payload.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (cleaned.length === 0 || cleaned.length % 4 === 1) {
    throw new Error('Invalid setup code payload.');
  }
  const padded =
    cleaned.length % 4 === 0 ? cleaned : cleaned + '='.repeat(4 - (cleaned.length % 4));
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function clampString(raw: unknown, maxLength: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLength);
}

function sanitizePositiveInt(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw <= 0 || raw > 2_147_483_647) {
    return null;
  }
  return raw;
}

function sanitizeIdList(raw: unknown, seen?: Set<number>): number[] {
  if (!Array.isArray(raw)) return [];
  const out: number[] = [];
  const localSeen = seen ?? new Set<number>();
  for (const item of raw) {
    if (out.length >= MAX_IDS_PER_LIST) break;
    const id = sanitizePositiveInt(item);
    if (id !== null && !localSeen.has(id)) {
      localSeen.add(id);
      out.push(id);
    }
  }
  return out;
}

function packDeck(data: SetupDeckData): WireDeck {
  const slots: WireDeckSlot[] = [];
  for (const [index, slot] of data.slots.slice(0, 6).entries()) {
    if (slot.supportCardId === null) continue;
    const picks = [
      slot.supportCardId,
      ...slot.substitutes.filter((id) => id !== slot.supportCardId)
    ];
    const wire: WireDeckSlot = { i: index, p: picks };
    if (slot.role === 'friend') wire.r = 'f';
    if (slot.kind && VALID_SLOT_KINDS.has(slot.kind)) wire.k = slot.kind;
    const why = slot.why?.trim().slice(0, MAX_SLOT_WHY_LENGTH);
    if (why) wire.w = why;
    slots.push(wire);
  }
  const note = data.note.trim().slice(0, MAX_NOTE_LENGTH);
  return { s: slots, ...(note ? { m: note } : {}) };
}

function unpackDeck(raw: unknown): SetupDeckData {
  const slots: DraftDeckSlot[] = createEmptyDeckSlots();
  if (!raw || typeof raw !== 'object') return { slots, note: '' };
  const record = raw as Record<string, unknown>;
  if (Array.isArray(record.s)) {
    for (const entry of record.s) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      const index = typeof obj.i === 'number' && Number.isInteger(obj.i) ? obj.i : -1;
      if (index < 0 || index >= 6) continue;
      const picks = sanitizeIdList(obj.p);
      const primary = picks[0] ?? null;
      if (primary === null) continue;
      const target = slots[index]!;
      target.role = obj.r === 'f' ? 'friend' : 'train';
      if (typeof obj.k === 'string' && VALID_SLOT_KINDS.has(obj.k)) {
        target.kind = obj.k;
      }
      target.supportCardId = primary;
      target.substitutes = picks.slice(1);
      const why = clampString(obj.w, MAX_SLOT_WHY_LENGTH);
      target.why = why || null;
    }
  }
  return {
    slots,
    note: clampString(record.m, MAX_NOTE_LENGTH)
  };
}

function packSkills(data: SetupSkillListData): WireSkills {
  const out: WireSkills = {};
  if (data.core.length) out.c = [...data.core];
  if (data.bonus.length) out.b = [...data.bonus];
  if (data.block.length) out.x = [...data.block];
  if (data.distances.length) out.ds = [...data.distances];
  if (data.styles.length) out.st = [...data.styles];
  return out;
}

function unpackSkills(raw: unknown): SetupSkillListData {
  if (!raw || typeof raw !== 'object') {
    return { core: [], bonus: [], block: [], distances: [], styles: [] };
  }
  const obj = raw as Record<string, unknown>;
  const seen = new Set<number>();
  const core = sanitizeIdList(obj.c, seen);
  const bonus = sanitizeIdList(obj.b, seen);
  const block = sanitizeIdList(obj.x, seen);
  const distances = Array.isArray(obj.ds)
    ? [
        ...new Set(
          obj.ds.filter((v): v is SetupDistance => VALID_DISTANCES.has(v as SetupDistance))
        )
      ]
    : [];
  const styles = Array.isArray(obj.st)
    ? [...new Set(obj.st.filter((v): v is SetupStyle => VALID_SETUP_STYLES.has(v as SetupStyle)))]
    : [];
  return { core, bonus, block, distances, styles };
}

function packParents(data: SetupParentData): WireParents {
  const out: WireParents = {};
  if (data.blue.length) out.b = [...data.blue];
  if (data.pink.length) out.k = [...data.pink];
  if (data.green?.length) out.g = [...data.green];
  if (data.white.length) out.w = [...data.white];
  if (data.priority && data.priority !== 'balanced') out.o = data.priority;
  const note = data.note.trim().slice(0, MAX_NOTE_LENGTH);
  if (note) out.m = note;
  return out;
}

function unpackParents(raw: unknown): SetupParentData {
  if (!raw || typeof raw !== 'object') {
    return { blue: [], pink: [], white: [], priority: 'balanced', note: '' };
  }
  const obj = raw as Record<string, unknown>;
  const green = sanitizeIdList(obj.g);
  const priority =
    typeof obj.o === 'string' && VALID_PRIORITIES.has(obj.o as SparkPriorityMode)
      ? (obj.o as SparkPriorityMode)
      : 'balanced';
  return {
    blue: sanitizeIdList(obj.b),
    pink: sanitizeIdList(obj.k),
    ...(green.length ? { green } : {}),
    white: sanitizeIdList(obj.w),
    priority,
    note: clampString(obj.m, MAX_NOTE_LENGTH)
  };
}

function packSchedule(data: SetupScheduleData): WireSchedule {
  const entries: [number, number][] = data.entries
    .slice(0, MAX_SCHEDULE_ENTRIES)
    .map((entry) => [entry.year, entry.program_id]);
  const out: WireSchedule = { e: entries };
  if (data.cardId) out.c = data.cardId;
  if (data.scenarioId) out.sc = data.scenarioId;
  if (data.style) out.st = data.style;
  const note = data.note.trim().slice(0, MAX_NOTE_LENGTH);
  if (note) out.m = note;
  return out;
}

function unpackSchedule(
  raw: unknown,
  programs?: ReadonlyMap<number, RaceProgramEntry> | null
): SetupScheduleData {
  if (!raw || typeof raw !== 'object') {
    return { entries: [], cardId: null, scenarioId: null, style: null, note: '' };
  }
  const obj = raw as Record<string, unknown>;
  const stored: StoredRaceScheduleEntry[] = [];
  const seen = new Set<string>();
  if (Array.isArray(obj.e)) {
    for (const pair of obj.e) {
      if (stored.length >= MAX_SCHEDULE_ENTRIES) break;
      if (!Array.isArray(pair) || pair.length < 2) continue;
      const year = sanitizePositiveInt(pair[0]);
      const programId = sanitizePositiveInt(pair[1]);
      if (year === null || year > 4 || programId === null) continue;
      const key = `${year}:${programId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      stored.push({ year, program_id: programId });
    }
  }

  const entries: RaceScheduleEntry[] = programs
    ? resolveScheduleEntries(stored, programs)
    : stored.map((entry) => ({
        ...entry,
        turn: '',
        name: `Race ${entry.program_id}`,
        grade: '-'
      }));

  const style =
    typeof obj.st === 'string' && VALID_STYLES.has(obj.st as CareerPlanStyle)
      ? (obj.st as CareerPlanStyle)
      : null;

  return {
    entries,
    cardId: sanitizePositiveInt(obj.c),
    scenarioId: sanitizePositiveInt(obj.sc),
    style,
    note: clampString(obj.m, MAX_NOTE_LENGTH)
  };
}

function unpackStatTargets(raw: unknown): SetupStatTargets | null {
  if (!Array.isArray(raw) || raw.length !== 5) return null;
  const nums = raw.map((value) =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.max(0, Math.min(2500, Math.round(value)))
      : null
  );
  if (nums.some((value) => value === null)) return null;
  return {
    min_speed: nums[0]!,
    min_stamina: nums[1]!,
    min_power: nums[2]!,
    min_guts: nums[3]!,
    min_wiz: nums[4]!
  };
}

function hasDeckCards(deck: SetupDeckData): boolean {
  return deck.slots.some((slot) => slot.supportCardId !== null) || Boolean(deck.note.trim());
}

function hasSkills(skills: SetupSkillListData): boolean {
  return Boolean(skills.core.length || skills.bonus.length || skills.block.length);
}

function hasParents(parents: SetupParentData): boolean {
  return Boolean(
    parents.blue.length ||
    parents.pink.length ||
    parents.green?.length ||
    parents.white.length ||
    parents.note.trim()
  );
}

function encodeWire(wire: WirePayload): string {
  return `${SETUP_SHARE_CODE_PREFIX}${encodeUtf8ToBase64Url(JSON.stringify(wire))}`;
}

/**
 * Encodes any library item into a compact, versioned base64url share code.
 * Skill lists keep using `UMAMOE1.` so they stay compatible with existing skill codes;
 * careers, decks, spark targets, and schedules use `UMASETUP1.`.
 */
export function encodeSetupShareCode(
  item: LibraryItem,
  context?: {
    library: SetupLibraryState;
    lists: readonly SetupSkillListRecord[];
  }
): string {
  switch (item.kind) {
    case 'skills':
      return exportSkillListShareCode(item.record);

    case 'decks': {
      const wire: WirePayload = {
        t: 'd',
        n: clampString(item.record.name, CAREER_PLAN_NAME_MAX_LENGTH) || 'Support Deck',
        ...(item.record.region === 'jp' ? { r: 'jp' } : {}),
        d: packDeck(item.record)
      };
      return encodeWire(wire);
    }

    case 'parents': {
      const wire: WirePayload = {
        t: 'p',
        n: clampString(item.record.name, CAREER_PLAN_NAME_MAX_LENGTH) || 'Spark Targets',
        p: packParents(item.record)
      };
      return encodeWire(wire);
    }

    case 'schedules': {
      const wire: WirePayload = {
        t: 'r',
        n: clampString(item.record.name, CAREER_PLAN_NAME_MAX_LENGTH) || 'Race Schedule',
        ...(item.record.region === 'jp' ? { r: 'jp' } : {}),
        rc: packSchedule(item.record)
      };
      return encodeWire(wire);
    }

    case 'umas': {
      const uma = item.record;
      const decks = context?.library.decks ?? [];
      const lists = context?.lists ?? [];
      const parents = context?.library.parents ?? [];
      const schedules = context?.library.schedules ?? [];

      const deck = resolveSlot(uma.deck, decks)?.data;
      const skills = resolveSlot(uma.skills, lists)?.data;
      const sparkTargets = resolveSlot(uma.parents, parents)?.data;
      const schedule = resolveSlot(uma.schedule, schedules)?.data;

      const wire: Extract<WirePayload, { t: 'c' }> = {
        t: 'c',
        n: clampString(uma.name, CAREER_PLAN_NAME_MAX_LENGTH) || 'Career Setup'
      };
      if (uma.region === 'jp') wire.r = 'jp';
      if (uma.cardId) wire.c = uma.cardId;
      if (uma.scenarioId) wire.sc = uma.scenarioId;
      if (uma.style) wire.st = uma.style;
      if (uma.runGoal === 'loop') wire.g = 'loop';
      if (uma.statTargets) {
        wire.t5 = [
          uma.statTargets.min_speed,
          uma.statTargets.min_stamina,
          uma.statTargets.min_power,
          uma.statTargets.min_guts,
          uma.statTargets.min_wiz
        ];
      }
      if (deck && hasDeckCards(deck)) wire.d = packDeck(deck);
      if (skills && hasSkills(skills)) wire.sk = packSkills(skills);
      if (sparkTargets && hasParents(sparkTargets)) wire.p = packParents(sparkTargets);
      if (schedule && schedule.entries.length > 0) wire.rc = packSchedule(schedule);
      const note = uma.note.trim().slice(0, MAX_NOTE_LENGTH);
      if (note) wire.m = note;
      return encodeWire(wire);
    }
  }
}

/**
 * Decodes either a `UMASETUP1.` or legacy `UMAMOE1.` share code into a fresh library item
 * ready to be added to the user's setup library.
 */
export function decodeSetupShareCode(
  rawCode: string,
  options?: {
    programs?: ReadonlyMap<number, RaceProgramEntry> | null;
  }
): LibraryItem {
  const trimmed = rawCode.trim();
  if (!trimmed) {
    throw new Error('Paste a setup code to import.');
  }
  if (trimmed.length > MAX_CODE_LENGTH) {
    throw new Error('Setup code is too long.');
  }

  if (trimmed.startsWith(SPARK_PRESET_CODE_PREFIX)) {
    const cleaned = `${SPARK_PRESET_CODE_PREFIX}${trimmed
      .slice(SPARK_PRESET_CODE_PREFIX.length)
      .replace(/\s+/g, '')}`;
    const decoded = decodeSkillListShareCode(cleaned);
    const seen = new Set<number>();
    const core = sanitizeIdList(decoded.core, seen);
    const bonus = sanitizeIdList(decoded.bonus, seen);
    const block = sanitizeIdList(decoded.block, seen);
    if (!core.length && !bonus.length && !block.length) {
      throw new Error('Skill list code has no skills.');
    }
    return {
      kind: 'skills',
      record: {
        ...decoded,
        id: createSetupId('skills'),
        name: clampString(decoded.name, CAREER_PLAN_NAME_MAX_LENGTH) || 'Imported Skill List',
        core,
        bonus,
        block
      }
    };
  }

  if (!trimmed.startsWith(SETUP_SHARE_CODE_PREFIX)) {
    throw new Error('Setup code must start with UMASETUP1. or UMAMOE1.');
  }

  const payload = trimmed.slice(SETUP_SHARE_CODE_PREFIX.length);
  let parsed: unknown;
  try {
    parsed = JSON.parse(decodeBase64UrlToUtf8(payload));
  } catch {
    throw new Error('Could not decode UMASETUP1 setup code.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid UMASETUP1 setup format.');
  }

  const obj = parsed as Record<string, unknown>;
  const now = new Date().toISOString();
  // Encoder omits `r` for global and writes `r: 'jp'` for JP.
  const region: GameRegion = obj.r === 'jp' ? normalizeRegion('jp') : 'global';

  switch (obj.t) {
    case 'd': {
      const data = unpackDeck(obj.d);
      if (!data.slots.some((slot) => slot.supportCardId !== null)) {
        throw new Error('Support deck code has no support cards.');
      }
      const record: SetupDeckRecord = {
        id: createSetupId('deck'),
        name: clampString(obj.n, CAREER_PLAN_NAME_MAX_LENGTH) || 'Imported Deck',
        region,
        ...data,
        updatedAt: now
      };
      return { kind: 'decks', record };
    }

    case 'p': {
      const data = unpackParents(obj.p);
      if (!hasParents(data)) {
        throw new Error('Spark targets code has no spark targets.');
      }
      const record: SetupParentRecord = {
        id: createSetupId('parents'),
        name: clampString(obj.n, CAREER_PLAN_NAME_MAX_LENGTH) || 'Imported Sparks',
        ...data,
        updatedAt: now
      };
      return { kind: 'parents', record };
    }

    case 'r': {
      const data = unpackSchedule(obj.rc, options?.programs);
      if (data.entries.length === 0) {
        throw new Error('Schedule code has no races.');
      }
      const record: SetupScheduleRecord = {
        id: createSetupId('schedule'),
        name: clampString(obj.n, CAREER_PLAN_NAME_MAX_LENGTH) || 'Imported Schedule',
        region,
        visibility: 'private',
        ...data,
        updatedAt: now
      };
      return { kind: 'schedules', record };
    }

    case 's': {
      const data = unpackSkills(obj.sk);
      if (!hasSkills(data)) {
        throw new Error('Skill list code has no skills.');
      }
      const record: SetupSkillListRecord = {
        id: createSetupId('skills'),
        name: clampString(obj.n, CAREER_PLAN_NAME_MAX_LENGTH) || 'Imported Skill List',
        builtIn: false,
        ...data,
        updatedAt: now
      };
      return { kind: 'skills', record };
    }

    case 'c': {
      const name = clampString(obj.n, CAREER_PLAN_NAME_MAX_LENGTH) || 'Imported Career';
      const style =
        typeof obj.st === 'string' && VALID_STYLES.has(obj.st as CareerPlanStyle)
          ? (obj.st as CareerPlanStyle)
          : null;
      const deckData = obj.d ? unpackDeck(obj.d) : null;
      const skillsData = obj.sk ? unpackSkills(obj.sk) : null;
      const parentsData = obj.p ? unpackParents(obj.p) : null;
      const scheduleData = obj.rc ? unpackSchedule(obj.rc, options?.programs) : null;

      const record: SetupUmaRecord = {
        id: createSetupId('uma'),
        name,
        cardId: sanitizePositiveInt(obj.c),
        scenarioId: sanitizePositiveInt(obj.sc),
        style,
        runGoal: normalizeRunGoal(obj.g === 'loop' ? 'loop' : 'run'),
        region,
        deck:
          deckData && hasDeckCards(deckData)
            ? { mode: 'override', label: `${name} Deck`, data: deckData }
            : null,
        skills:
          skillsData && hasSkills(skillsData)
            ? { mode: 'override', label: `${name} Skills`, data: skillsData }
            : null,
        parents:
          parentsData && hasParents(parentsData)
            ? { mode: 'override', label: `${name} Sparks`, data: parentsData }
            : null,
        schedule:
          scheduleData && scheduleData.entries.length > 0
            ? { mode: 'override', label: `${name} Schedule`, data: scheduleData }
            : null,
        statTargets: unpackStatTargets(obj.t5),
        note: clampString(obj.m, MAX_NOTE_LENGTH),
        remotePlanId: null,
        visibility: 'private',
        shareId: null,
        sharePath: null,
        updatedAt: now
      };
      return { kind: 'umas', record };
    }

    default:
      throw new Error('Unknown setup type in UMASETUP1 code.');
  }
}
