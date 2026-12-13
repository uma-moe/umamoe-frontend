import {
  armUmaSetupForCareerHelper,
  cloneDeckData,
  cloneParentData,
  cloneScheduleData,
  cloneSkillListData,
  loadActiveCareerSetup,
  loadPreCareerPinState,
  loadSetupLibrary,
  loadSkillListLibrary,
  matchesCareerPlanKey,
  resolveSlot,
  saveActiveCareerSetup,
  savePreCareerPinState,
  saveSetupLibrary,
  type ResolvedSetupSlot,
  type SetupSlotRef,
  type SetupUmaRecord
} from '../setup/setup-library';
import type { CareerSelection } from './selection-repository';

// PostgreSQL JSONB can reorder object keys, including those inside deck slots.
function comparable(value: unknown) {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    return Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)));
  });
}

// Preset IDs can be local to one device. The receiving client needs the actual choices.
function portableSlot<T>(
  slot: ResolvedSetupSlot<T> | null,
  copy: (data: T) => T
): SetupSlotRef<T> | null {
  if (!slot?.data) return null;
  return {
    mode: 'override',
    label: slot.label,
    sourceRefId: slot.sourceRefId,
    data: copy(slot.data)
  };
}

export function readSelection(accountId: string): CareerSelection {
  const active = loadActiveCareerSetup(accountId);
  const pins = loadPreCareerPinState(accountId);
  const library = loadSetupLibrary();
  const current = library.umas.find((item) => item.id === active?.umaId);
  if (!current) return { version: 1, plan: null, pins };

  const plan: SetupUmaRecord = {
    id: current.id,
    name: current.name,
    region: current.region,
    cardId: current.cardId,
    scenarioId: current.scenarioId,
    style: current.style,
    runGoal: current.runGoal,
    statTargets: current.statTargets,
    note: current.note,
    updatedAt: current.updatedAt,
    remotePlanId: current.remotePlanId ?? null,
    deck: portableSlot(resolveSlot(current.deck, library.decks), cloneDeckData),
    skills: portableSlot(resolveSlot(current.skills, loadSkillListLibrary()), cloneSkillListData),
    parents: portableSlot(resolveSlot(current.parents, library.parents), cloneParentData),
    schedule: portableSlot(resolveSlot(current.schedule, library.schedules), cloneScheduleData)
  };

  return { version: 1, plan, pins };
}

function restoreSlot<T, R extends T & { id: string; name: string }>(
  slot: SetupSlotRef<T> | null,
  records: R[],
  copy: (data: T) => T
): SetupSlotRef<T> | null {
  if (!slot || slot.mode !== 'override') return null;
  const local = records.find((record) => record.id === slot.sourceRefId);
  if (
    local &&
    local.name === slot.label &&
    comparable(copy(local)) === comparable(copy(slot.data))
  ) {
    return { mode: 'linked', refId: local.id };
  }

  return {
    mode: 'override',
    label: slot.label,
    sourceRefId: slot.sourceRefId,
    data: copy(slot.data)
  };
}

function restorePlan(accountId: string, plan: SetupUmaRecord | null) {
  if (!plan) {
    saveActiveCareerSetup(null, accountId);
    return;
  }

  const library = loadSetupLibrary();
  const skillLists = loadSkillListLibrary();
  const existing =
    library.umas.find((item) => item.id === plan.id) ??
    library.umas.find((item) => {
      if (plan.remotePlanId) return item.remotePlanId === plan.remotePlanId;
      return (
        item.remoteAccountId === accountId &&
        item.remotePlanId != null &&
        matchesCareerPlanKey(item, plan)
      );
    });

  const restored: SetupUmaRecord = {
    ...plan,
    id: existing?.id ?? plan.id,
    remoteAccountId: accountId,
    remotePlanId: plan.remotePlanId ?? existing?.remotePlanId ?? null,
    visibility: existing?.visibility ?? 'private',
    shareId: existing?.shareId ?? null,
    sharePath: existing?.sharePath ?? null,
    deck: restoreSlot(plan.deck, library.decks, cloneDeckData),
    skills: restoreSlot(plan.skills, skillLists, cloneSkillListData),
    parents: restoreSlot(plan.parents, library.parents, cloneParentData),
    schedule: restoreSlot(plan.schedule, library.schedules, cloneScheduleData)
  };
  library.umas = [restored, ...library.umas.filter((item) => item.id !== restored.id)];
  saveSetupLibrary(library);
  armUmaSetupForCareerHelper({
    accountId,
    uma: restored,
    skillLists,
    decks: library.decks,
    parents: library.parents,
    schedules: library.schedules
  });
}

export function applySelection(accountId: string, selection: CareerSelection) {
  const current = readSelection(accountId);
  if (comparable(current.plan) !== comparable(selection.plan)) {
    restorePlan(accountId, selection.plan);
  }

  if (comparable(current.pins) !== comparable(selection.pins)) {
    savePreCareerPinState(selection.pins, accountId);
  }
}
