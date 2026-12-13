import { appHttp } from '@/services/http/app-http';
import {
  SETUP_STYLES,
  SETUP_DISTANCES,
  type PreCareerPinState,
  type SetupUmaRecord
} from '../setup/setup-library';

export interface CareerSelection {
  version: 1;
  plan: SetupUmaRecord | null;
  pins: PreCareerPinState;
}

export interface SelectionRevision {
  revision: number;
  selection: CareerSelection | null;
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function integer(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function nullableId(value: unknown) {
  return value === null || integer(value);
}

function ids(value: unknown) {
  return Array.isArray(value) && value.every(integer);
}

function factorIds(value: unknown) {
  return Array.isArray(value) && value.every((id) => integer(id) && id > 0);
}

function optionalText(value: unknown) {
  return value == null || typeof value === 'string';
}

function style(value: unknown) {
  return value === null || SETUP_STYLES.some((option) => option.planStyle === value);
}

function validDeck(data: Record<string, unknown>) {
  if (!Array.isArray(data.slots) || data.slots.length !== 6 || typeof data.note !== 'string')
    return false;

  return data.slots.every(
    (slot: unknown) =>
      object(slot) &&
      typeof slot.role === 'string' &&
      typeof slot.kind === 'string' &&
      nullableId(slot.supportCardId) &&
      ids(slot.substitutes) &&
      optionalText(slot.why) &&
      (slot.limitBreak == null || integer(slot.limitBreak))
  );
}

function validSkills(data: Record<string, unknown>) {
  if (!ids(data.core) || !ids(data.bonus) || !ids(data.block)) return false;
  const { styles, distances } = data;
  return (
    Array.isArray(styles) &&
    styles.every((style: unknown) => SETUP_STYLES.some((option) => option.id === style)) &&
    Array.isArray(distances) &&
    distances.every((distance: unknown) => SETUP_DISTANCES.some((option) => option.id === distance))
  );
}

function validParents(data: Record<string, unknown>) {
  const priority = data.priority;
  if (
    priority !== 'balanced' &&
    priority !== 'blue' &&
    priority !== 'pink' &&
    priority !== 'whites'
  )
    return false;
  return (
    factorIds(data.blue) &&
    factorIds(data.pink) &&
    factorIds(data.white) &&
    (data.green === undefined || factorIds(data.green)) &&
    typeof data.note === 'string'
  );
}

function validSchedule(data: Record<string, unknown>) {
  if (!nullableId(data.cardId) || !nullableId(data.scenarioId) || !style(data.style)) return false;
  if (!Array.isArray(data.entries) || typeof data.note !== 'string') return false;

  return data.entries.every(
    (entry: unknown) =>
      object(entry) &&
      integer(entry.year) &&
      integer(entry.program_id) &&
      typeof entry.turn === 'string' &&
      typeof entry.name === 'string' &&
      typeof entry.grade === 'string'
  );
}

function validSlot(value: unknown, validate: (data: Record<string, unknown>) => boolean) {
  if (value === null) return true;
  if (!object(value) || value.mode !== 'override' || typeof value.label !== 'string') return false;
  return optionalText(value.sourceRefId) && object(value.data) && validate(value.data);
}

function validPlan(value: unknown): value is SetupUmaRecord | null {
  if (value === null) return true;
  if (!object(value) || typeof value.id !== 'string' || !value.id || typeof value.name !== 'string')
    return false;
  if (value.runGoal !== 'loop' && value.runGoal !== 'run') return false;
  if (value.region !== 'global' && value.region !== 'jp') return false;
  if (!nullableId(value.cardId) || !nullableId(value.scenarioId) || !style(value.style))
    return false;
  if (
    !optionalText(value.remotePlanId) ||
    typeof value.note !== 'string' ||
    typeof value.updatedAt !== 'string'
  )
    return false;

  const stats = value.statTargets;
  const keys = ['min_speed', 'min_stamina', 'min_power', 'min_guts', 'min_wiz'];
  if (stats !== null && (!object(stats) || !keys.every((key) => integer(stats[key])))) return false;

  return (
    validSlot(value.deck, validDeck) &&
    validSlot(value.skills, validSkills) &&
    validSlot(value.parents, validParents) &&
    validSlot(value.schedule, validSchedule)
  );
}

function validGrandparent(value: unknown) {
  if (value == null) return true;
  if (!object(value) || !nullableId(value.cardId) || typeof value.label !== 'string') return false;

  return (
    optionalText(value.blueName) &&
    optionalText(value.pinkName) &&
    ['blueStars', 'pinkStars', 'whiteCount'].every(
      (key) => value[key] == null || integer(value[key])
    )
  );
}

function validPin(value: unknown) {
  if (value === null) return true;
  if (!object(value) || typeof value.pickerId !== 'string' || typeof value.label !== 'string')
    return false;
  if (
    !nullableId(value.cardId) ||
    !nullableId(value.trainedCharaId) ||
    !optionalText(value.viewerId)
  )
    return false;
  if (typeof value.isFriend !== 'boolean' || typeof value.isFollowed !== 'boolean') return false;
  if (!validGrandparent(value.gp1) || !validGrandparent(value.gp2)) return false;

  const text = [
    'trainerName',
    'trainerId',
    'memo',
    'createdAt',
    'ownBlueLabel',
    'ownPinkLabel',
    'ownBlueName',
    'ownPinkName'
  ];
  const numbers = [
    'favoriteIconType',
    'rankScore',
    'ownBlueStars',
    'ownPinkStars',
    'ownWhiteCount',
    'totalBlueStars',
    'totalPinkStars',
    'totalWhiteCount'
  ];
  return (
    text.every((key) => optionalText(value[key])) &&
    numbers.every((key) => value[key] == null || integer(value[key])) &&
    (value.winSaddleIds === undefined || ids(value.winSaddleIds)) &&
    (value.ownGreenFactorIds === undefined || factorIds(value.ownGreenFactorIds)) &&
    (value.ancestorGreenFactorIds === undefined || factorIds(value.ancestorGreenFactorIds)) &&
    (value.ancestorWhiteFactorIds === undefined || factorIds(value.ancestorWhiteFactorIds))
  );
}

function validPins(value: unknown): value is PreCareerPinState {
  if (!object(value) || !optionalText(value.umaId) || !nullableId(value.traineeCardId))
    return false;
  return (
    typeof value.updatedAt === 'string' &&
    typeof value.highlightEnabled === 'boolean' &&
    validPin(value.slot1) &&
    validPin(value.slot2)
  );
}

function validSelection(value: unknown): value is CareerSelection {
  return object(value) && value.version === 1 && validPlan(value.plan) && validPins(value.pins);
}

export function decodeRevision(value: unknown): SelectionRevision {
  if (!object(value) || !integer(value.revision)) throw new Error('Invalid career revision.');
  if (value.revision === 0) {
    if (value.selection !== null) throw new Error('Invalid initial career revision.');
    return { revision: 0, selection: null };
  }
  if (!validSelection(value.selection)) throw new Error('Invalid active career.');

  return { revision: value.revision, selection: value.selection };
}

export function selectionRepository(accountId: string) {
  const path = `/api/v4/career-plans/${encodeURIComponent(accountId)}/helper/active`;
  return {
    async read(signal: AbortSignal) {
      return decodeRevision(await appHttp.request<unknown>(path, { signal, cache: 'no-store' }));
    },
    async save(baseRevision: number, selection: CareerSelection, signal: AbortSignal) {
      if (!validSelection(selection)) throw new Error('Invalid local career.');

      const response = await appHttp.request<unknown>(path, {
        method: 'PUT',
        body: { base_revision: baseRevision, selection },
        signal
      });

      return decodeRevision(response);
    }
  };
}
