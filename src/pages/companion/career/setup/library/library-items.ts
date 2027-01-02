import { skillTier, skillPrioritySummary } from '@/lib/game-data/skills/skill-priorities';
import type { SupportCardPickerOption } from '@/components/pickers/picker-types';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type { GameRegion } from '../../../companion-live-state';
import { CAREER_PLAN_NAME_MAX_LENGTH } from '../../career-plan-repository';
import { careerStyleLabel, deckTypeSummary } from '../career-setup-state';
import { skillListLabel } from '../run-priorities';
import {
  createEmptyDeckData,
  createEmptyParentData,
  createEmptyScheduleData,
  createEmptySkillListData,
  cloneDeckData,
  cloneParentData,
  cloneScheduleData,
  cloneSkillListData,
  createSetupId,
  countSlotUsage,
  type SetupCategory,
  type SetupLibraryState,
  type SetupUmaRecord,
  type SetupDeckData,
  type SetupDeckRecord,
  type SetupParentRecord,
  type SetupScheduleRecord,
  type SetupSkillListRecord,
  type SetupSlotKind
} from '../setup-library';

export type PresetItem =
  | { kind: 'skills'; record: SetupSkillListRecord }
  | { kind: 'decks'; record: SetupDeckRecord }
  | { kind: 'parents'; record: SetupParentRecord }
  | { kind: 'schedules'; record: SetupScheduleRecord };

export type LibraryItem = { kind: 'umas'; record: SetupUmaRecord } | PresetItem;

export const categories: { id: SetupCategory; label: string; short: string; singular: string }[] = [
  { id: 'umas', label: 'Careers', short: 'Runs', singular: 'career' },
  { id: 'skills', label: 'Skill lists', short: 'Skills', singular: 'skill list' },
  { id: 'decks', label: 'Support decks', short: 'Decks', singular: 'deck' },
  { id: 'parents', label: 'Spark targets', short: 'Sparks', singular: 'spark preset' },
  { id: 'schedules', label: 'Schedules', short: 'Races', singular: 'schedule' }
];

const slots: Record<PresetItem['kind'], SetupSlotKind> = {
  skills: 'skills',
  decks: 'deck',
  parents: 'parents',
  schedules: 'schedule'
};

export function linkedCareers(item: PresetItem, library: SetupLibraryState) {
  return countSlotUsage(library.umas, slots[item.kind], item.record.id);
}

export function usesPreset(plan: SetupUmaRecord, item: PresetItem) {
  const slot = plan[slots[item.kind]];
  return slot?.mode === 'linked' && slot.refId === item.record.id;
}

export function detachPreset(plan: SetupUmaRecord, item: PresetItem): SetupUmaRecord {
  if (!usesPreset(plan, item)) return plan;

  const custom = { mode: 'override', label: itemName(item) } as const;
  switch (item.kind) {
    case 'skills':
      return { ...plan, skills: { ...custom, data: cloneSkillListData(item.record) } };
    case 'decks':
      return { ...plan, deck: { ...custom, data: cloneDeckData(item.record) } };
    case 'parents':
      return { ...plan, parents: { ...custom, data: cloneParentData(item.record) } };
    case 'schedules':
      return { ...plan, schedule: { ...custom, data: cloneScheduleData(item.record) } };
  }
}

export function linkPreset(item: PresetItem): Partial<SetupUmaRecord> {
  const linked = { mode: 'linked', refId: item.record.id } as const;
  switch (item.kind) {
    case 'skills':
      return { skills: linked };
    case 'decks':
      return { deck: linked };
    case 'parents':
      return { parents: linked };
    case 'schedules':
      return { schedule: linked };
  }
}

// Account plans are matched by name, so a copy that reuses one would overwrite that career's plan.
function availableCopyName(name: string, careers: readonly SetupUmaRecord[]): string {
  const base = name.trim().replace(/ \(Copy(?: \d+)?\)$/, '');
  const existing = new Set(careers.map((career) => career.name));
  let suffix = ' (Copy)';
  let candidate = '';
  let index = 2;

  do {
    candidate = base.slice(0, CAREER_PLAN_NAME_MAX_LENGTH - suffix.length).trimEnd() + suffix;
    suffix = ` (Copy ${index++})`;
  } while (existing.has(candidate));

  return candidate;
}

/** Ensures an imported item's name does not collide with an existing saved item of the same kind. */
export function uniqueImportName(name: string, existingNames: Iterable<string>): string {
  const trimmed = name.trim().slice(0, CAREER_PLAN_NAME_MAX_LENGTH) || 'Imported';
  const taken = new Set(existingNames);
  if (!taken.has(trimmed)) return trimmed;

  let index = 2;
  let candidate = '';
  do {
    const suffix = ` (${index++})`;
    candidate = trimmed.slice(0, CAREER_PLAN_NAME_MAX_LENGTH - suffix.length).trimEnd() + suffix;
  } while (taken.has(candidate));
  return candidate;
}

export function duplicateCareer(
  plan: SetupUmaRecord,
  careers: readonly SetupUmaRecord[]
): SetupUmaRecord {
  return {
    ...plan,
    id: createSetupId('uma'),
    name: availableCopyName(plan.name, careers),
    remotePlanId: null,
    remoteAccountId: undefined,
    visibility: 'private',
    shareId: null,
    sharePath: null,
    updatedAt: new Date().toISOString()
  };
}

export function newPreset(kind: PresetItem['kind'], region: GameRegion): PresetItem {
  const base = { id: createSetupId(kind), name: '', updatedAt: new Date().toISOString() };
  switch (kind) {
    case 'skills':
      return { kind, record: { ...base, builtIn: false, ...createEmptySkillListData() } };
    case 'decks':
      return { kind, record: { ...base, region, ...createEmptyDeckData() } };
    case 'parents':
      return { kind, record: { ...base, ...createEmptyParentData() } };
    case 'schedules':
      return { kind, record: { ...base, region, ...createEmptyScheduleData() } };
  }
}

export function listItems(
  kind: SetupCategory,
  library: SetupLibraryState,
  skills: readonly SetupSkillListRecord[]
): LibraryItem[] {
  switch (kind) {
    case 'umas':
      return library.umas.map((record) => ({ kind, record }));
    case 'skills':
      return skills.map((record) => ({ kind, record }));
    case 'decks':
      return library.decks.map((record) => ({ kind, record }));
    case 'parents':
      return library.parents.map((record) => ({ kind, record }));
    case 'schedules':
      return library.schedules.map((record) => ({ kind, record }));
  }
}

export function itemName(item: LibraryItem): string {
  if (item.kind === 'skills') return skillListLabel(item.record);

  return item.record.name.trim() || 'Untitled';
}

export function itemSummary(item: LibraryItem, characterName: (id: number) => string): string {
  switch (item.kind) {
    case 'umas': {
      const { cardId, runGoal, style } = item.record;
      const name = cardId ? characterName(cardId) : '';
      const trainee = item.record.name.toLowerCase().includes(name.toLowerCase()) ? '' : name;
      return [
        trainee,
        runGoal === 'loop' ? 'Parent loop' : 'Ace run',
        style ? careerStyleLabel(style) : ''
      ]
        .filter(Boolean)
        .join(' / ');
    }
    case 'skills': {
      const { core, bonus, block } = item.record;
      return skillPrioritySummary({ core: core.length, good: bonus.length, skip: block.length });
    }
    case 'decks':
      return `${item.record.slots.filter((slot) => slot.supportCardId !== null).length}/6 cards`;
    case 'parents': {
      const { blue, pink, green, white } = item.record;
      const counts = [blue.length + ' blue', pink.length + ' pink', white.length + ' white'];
      if (green?.length) counts.unshift(green.length + ' green');
      return counts.join(' / ');
    }
    case 'schedules': {
      const count = item.record.entries.length;
      return count === 1 ? '1 race' : `${count} races`;
    }
  }
}

export function deckDescription(
  deck: SetupDeckData,
  cardById: ReadonlyMap<number, SupportCardPickerOption>
) {
  const cards = deck.slots.filter((slot) => slot.supportCardId !== null);
  const size = cards.length + '/' + deck.slots.length + ' cards';
  const missingDetails = cards.some(
    (slot) => slot.supportCardId !== null && !cardById.has(slot.supportCardId)
  );

  if (!cards.length || missingDetails) return size;

  const types = deckTypeSummary(cards, cardById);
  const description = types.map(({ label, count }) => count + ' ' + label);
  if (cards.length < deck.slots.length) description.push(size);

  return description.join(' / ');
}

export function coreFrequency(lists: readonly SetupSkillListRecord[]) {
  const count = new Map<number, number>();
  for (const list of lists) {
    for (const id of list.core) count.set(id, (count.get(id) ?? 0) + 1);
  }

  return count;
}

export function matchingSkills(
  list: SetupSkillListRecord,
  catalog: ReadonlyMap<number, SkillData> | null,
  term: string
) {
  if (!catalog?.size) return;

  const tiers = [
    { label: skillTier.core, ids: list.core },
    { label: skillTier.bonus, ids: list.bonus },
    { label: skillTier.block, ids: list.block }
  ];

  for (const tier of tiers) {
    const skills: SkillData[] = [];
    for (const id of tier.ids) {
      const skill = catalog.get(id);
      if (skill?.name && skill.name.toLowerCase().includes(term)) skills.push(skill);
    }
    if (skills.length) return { tier: tier.label, skills };
  }

  return undefined;
}

export function previewNames({
  list,
  catalog,
  frequency,
  term
}: {
  list: SetupSkillListRecord;
  catalog: ReadonlyMap<number, SkillData> | null;
  frequency: ReadonlyMap<number, number>;
  term: string;
}) {
  const match =
    matchingSkills(list, catalog, term) ?? (term ? matchingSkills(list, catalog, '') : undefined);
  if (!match) return [];

  const { tier, skills } = match;
  // Show what distinguishes similar lists without changing the saved skill order.
  if (tier === skillTier.core) {
    skills.sort((a, b) => (frequency.get(a.skill_id) ?? 0) - (frequency.get(b.skill_id) ?? 0));
  }
  const names = [...new Set(skills.map((skill) => skill.name))];
  if (tier !== skillTier.core) names[0] = tier + ' / ' + names[0];

  return names;
}

export function visibleNames(
  names: readonly string[],
  width: number,
  measure: (text: string) => number
) {
  let text = '';
  for (const [index, name] of names.entries()) {
    const candidate = text ? text + ', ' + name : name;
    const remaining = names.length - index - 1;
    const extra = remaining > 0 ? measure('+' + remaining) + 10 : 0;
    if (index > 0 && measure(candidate) + extra > width) {
      return { text, remaining: remaining + 1 };
    }
    text = candidate;
  }

  return { text, remaining: 0 };
}

export function replaceRecord<T extends { id: string }>(records: T[], record: T): T[] {
  return [record, ...records.filter((item) => item.id !== record.id)];
}
