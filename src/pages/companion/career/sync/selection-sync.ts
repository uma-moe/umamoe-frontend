import { HttpError } from '@/services/http/http-client';
import {
  ACTIVE_CAREER_SETUP_UPDATED_EVENT,
  PRE_CAREER_PIN_UPDATED_EVENT,
  SETUP_LIBRARY_UPDATED_EVENT,
  activeCareerKey,
  parentPinsKey
} from '../setup/setup-library';
import { applySelection, readSelection } from './active-selection';
import {
  selectionRepository,
  type CareerSelection,
  type SelectionRevision
} from './selection-repository';

export type SelectionStatus =
  { kind: 'loading' | 'ready' | 'error' } | { kind: 'local'; name: string };

type Change = 'plan' | 'pins' | 'both';

export function connectCareerSelection(
  accountId: string,
  onStatus: (status: SelectionStatus) => void,
  repository = selectionRepository(accountId)
) {
  const controller = new AbortController();
  const { signal } = controller;
  const pendingKey = 'uma:career-selection-pending:' + accountId;
  let remote: SelectionRevision | null = null;
  let busy = false;
  let requested = false;
  let applying = false;
  let pending: Change | null = null;
  let editedDuringSave: Change | null = null;

  // The actual edits are already in the local library. Remember what still needs uploading.
  function remember(change: Change | null) {
    pending = change;
    try {
      if (change) localStorage.setItem(pendingKey, change);
      else localStorage.removeItem(pendingKey);
    } catch {
      onStatus({ kind: 'error' });
    }
  }

  function apply(selection: CareerSelection) {
    applying = true;
    try {
      applySelection(accountId, selection);
    } finally {
      applying = false;
    }
  }

  function combine(first: Change | null, second: Change) {
    return first && first !== second ? 'both' : second;
  }

  function changed(field: Change) {
    if (applying || signal.aborted) return;
    editedDuringSave = combine(editedDuringSave, field);
    remember(combine(pending, field));
    void refresh();
  }

  function localEdit(event: Event) {
    if (!(event instanceof CustomEvent) || event.detail?.accountId !== accountId) return;
    changed(event.type === ACTIVE_CAREER_SETUP_UPDATED_EVENT ? 'plan' : 'pins');
  }

  async function upload(base: SelectionRevision): Promise<SelectionRevision> {
    const local = readSelection(accountId);
    const selection = base.selection ?? local;
    // Editing pins on a second device must not undo a change of active plan.
    const next = {
      ...selection,
      plan: pending === 'pins' ? selection.plan : local.plan,
      pins: pending === 'plan' ? selection.pins : local.pins
    };

    editedDuringSave = null;
    const saved = await repository.save(base.revision, next, signal);
    if (!signal.aborted) remember(editedDuringSave);
    return saved;
  }

  async function refresh() {
    if (signal.aborted) return;
    if (busy) {
      requested = true;
      return;
    }

    busy = true;
    try {
      const previousRevision = remote?.revision;
      let latest = pending && remote ? remote : await repository.read(signal);
      if (signal.aborted) return;

      if (pending) {
        try {
          latest = await upload(latest);
        } catch (error) {
          if (!(error instanceof HttpError) || error.status !== 409 || signal.aborted) throw error;
          latest = await repository.read(signal);
          if (!signal.aborted) latest = await upload(latest);
        }
      }

      if (signal.aborted) return;
      remote = latest;
      if (pending) return;
      if (latest.selection && latest.revision !== previousRevision) apply(latest.selection);

      if (!latest.selection) {
        const { plan, pins } = readSelection('');
        if (plan || pins.slot1 || pins.slot2) {
          onStatus({ kind: 'local', name: plan?.name ?? 'Selected parents' });
          return;
        }
      }

      onStatus({ kind: 'ready' });
    } catch {
      remote = null;
      if (!signal.aborted) onStatus({ kind: 'error' });
    } finally {
      busy = false;
      if (requested) {
        requested = false;
        void refresh();
      }
    }
  }

  function useLocal() {
    if (remote?.selection || signal.aborted) return;
    apply(readSelection(''));
    onStatus({ kind: 'loading' });
    changed('both');
  }

  function refreshVisible() {
    if (document.visibilityState === 'visible') void refresh();
  }

  function otherTab(event: StorageEvent) {
    if (event.key !== activeCareerKey(accountId) && event.key !== parentPinsKey(accountId)) return;
    window.dispatchEvent(new Event(SETUP_LIBRARY_UPDATED_EVENT));
    window.dispatchEvent(new Event(ACTIVE_CAREER_SETUP_UPDATED_EVENT));
    window.dispatchEvent(new Event(PRE_CAREER_PIN_UPDATED_EVENT));
  }

  try {
    const field = localStorage.getItem(pendingKey);
    if (field === 'plan' || field === 'pins' || field === 'both') pending = field;
  } catch {
    onStatus({ kind: 'error' });
  }

  window.addEventListener(ACTIVE_CAREER_SETUP_UPDATED_EVENT, localEdit, { signal });
  window.addEventListener(PRE_CAREER_PIN_UPDATED_EVENT, localEdit, { signal });
  window.addEventListener('focus', refreshVisible, { signal });
  window.addEventListener('online', refreshVisible, { signal });
  window.addEventListener('storage', otherTab, { signal });
  document.addEventListener('visibilitychange', refreshVisible, { signal });
  const timer = window.setInterval(refreshVisible, 15000);
  void refresh();

  return {
    refresh,
    useLocal,
    dispose() {
      controller.abort();
      window.clearInterval(timer);
    }
  };
}
