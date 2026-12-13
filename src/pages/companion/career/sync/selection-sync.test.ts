import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/services/http/http-client';
import {
  armUmaSetupForCareerHelper,
  createDefaultStatTargets,
  createEmptyDeckData,
  createEmptyParentData,
  createEmptyScheduleData,
  createEmptySkillListData,
  createEmptyUmaRecord,
  importRemoteCareerPlansIntoLibrary,
  loadActiveCareerSetup,
  loadPreCareerPinState,
  loadSetupLibrary,
  loadSkillListLibrary,
  saveActiveCareerSetup,
  savePreCareerPinState,
  saveSetupLibrary,
  saveUserSkillList,
  umaToCareerPlanUpsert,
  type PreCareerPinState,
  type SetupUmaRecord
} from '../setup/setup-library';
import { applySelection, readSelection } from './active-selection';
import {
  decodeRevision,
  type CareerSelection,
  type SelectionRevision
} from './selection-repository';
import { connectCareerSelection, type SelectionStatus } from './selection-sync';

const account = '900000000001';
const otherAccount = '900000000002';

function pins(label: string): PreCareerPinState {
  return {
    ...loadPreCareerPinState(),
    slot1: {
      pickerId: 'veteran-1',
      label,
      cardId: 101301,
      viewerId: null,
      trainedCharaId: 123,
      isFriend: false,
      isFollowed: false,
      ancestorWhiteFactorIds: [200101]
    }
  };
}

function activate(plan: SetupUmaRecord, accountId = account) {
  const library = loadSetupLibrary();
  library.umas.unshift(plan);
  saveSetupLibrary(library);
  armUmaSetupForCareerHelper({
    ...library,
    accountId,
    uma: plan,
    skillLists: loadSkillListLibrary()
  });
}

function repository(initial: SelectionRevision = { revision: 0, selection: null }) {
  let current = initial;
  return {
    read: vi.fn(async (_signal: AbortSignal) => current),
    save: vi.fn(async (base: number, selection: CareerSelection, _signal: AbortSignal) => {
      if (base !== current.revision) {
        throw new HttpError(409, 'Conflict', '/helper/active', null, new Response());
      }

      current = { revision: base + 1, selection };
      return current;
    }),
    get current() {
      return current;
    },
    replace(selection: CareerSelection) {
      current = { revision: current.revision + 1, selection };
    }
  };
}

function deferredRevision() {
  let resolve: (value: SelectionRevision) => void = () => {
    throw new Error('Pending revision');
  };
  const promise = new Promise<SelectionRevision>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

beforeEach(() => localStorage.clear());

describe('active career on a second device', () => {
  it('restores selected unique sparks separately from the green and white factors in a pin', () => {
    const data = { ...createEmptyParentData(), green: [1013010, 1003020] };
    const plan = createEmptyUmaRecord('global', {
      cardId: 100101,
      parents: { mode: 'override', label: 'Uniques', data }
    });
    const saved = pins('McQueen');
    if (!saved.slot1) throw new Error('Expected a pinned parent.');
    saved.slot1.ownGreenFactorIds = [1013010];
    saved.slot1.ancestorGreenFactorIds = [1013010, 1004010];
    activate(plan);
    savePreCareerPinState(saved, account);

    const revision = decodeRevision({ revision: 1, selection: readSelection(account) });
    if (!revision.selection) throw new Error('Expected a saved career.');
    localStorage.clear();
    applySelection(account, revision.selection);

    expect(loadSetupLibrary().umas[0]?.parents).toMatchObject({ mode: 'override', data });
    expect(loadPreCareerPinState(account).slot1).toMatchObject({
      ownGreenFactorIds: [1013010],
      ancestorGreenFactorIds: [1013010, 1004010],
      ancestorWhiteFactorIds: [200101]
    });
  });

  it.each([-1, 0, 1.5])('rejects green factor ID %s in parent targets', (id) => {
    const selection = readSelection(account);
    const plan = createEmptyUmaRecord('global', {
      parents: {
        mode: 'override',
        label: 'Uniques',
        data: { ...createEmptyParentData(), green: [id] }
      }
    });

    expect(() => decodeRevision({ revision: 1, selection: { ...selection, plan } })).toThrow(
      'Invalid active career'
    );
  });

  it.each(['ownGreenFactorIds', 'ancestorGreenFactorIds', 'ancestorWhiteFactorIds'])(
    'rejects malformed pin values in %s',
    (field) => {
      const saved = pins('McQueen');
      const slot1 = { ...saved.slot1, [field]: ['1013010'] };
      const selection = { ...readSelection(account), pins: { ...saved, slot1 } };

      expect(() => decodeRevision({ revision: 1, selection })).toThrow('Invalid active career');
    }
  );

  it('carries linked choices and the schedule across devices without replacing a different local preset', () => {
    const skills = saveUserSkillList({
      ...createEmptySkillListData(),
      id: 'mile',
      name: 'Mile',
      builtIn: false,
      updatedAt: '',
      core: [200101],
      bonus: [200202],
      block: [200301]
    });
    const deck = { ...createEmptyDeckData(), id: 'deck', name: 'Speed', updatedAt: '' };
    deck.slots = deck.slots.map((slot, index) =>
      index === 0 ? { ...slot, supportCardId: 30028 } : slot
    );
    const schedule = createEmptyScheduleData();
    schedule.entries.push({
      year: 2,
      program_id: 2005,
      turn: '04-1',
      name: 'Oka Sho',
      grade: 'G1'
    });
    saveSetupLibrary({ ...loadSetupLibrary(), decks: [deck] });
    const plan = createEmptyUmaRecord('global', {
      runGoal: 'loop',
      name: 'Turf',
      cardId: 100101,
      statTargets: createDefaultStatTargets(),
      skills: { mode: 'linked', refId: skills.id },
      deck: { mode: 'linked', refId: deck.id },
      parents: {
        mode: 'override',
        label: 'Sparks',
        data: { ...createEmptyParentData(), white: [200101] }
      },
      schedule: { mode: 'override', label: 'Spring', data: schedule }
    });
    activate(plan);
    savePreCareerPinState(pins('McQueen'), account);
    const selection = readSelection(account);
    expect(decodeRevision({ revision: 2, selection }).selection).toEqual(selection);

    localStorage.clear();
    saveUserSkillList({ ...skills, core: [200901] });
    applySelection(account, selection);

    expect(loadActiveCareerSetup(account)).toMatchObject({
      runGoal: 'loop',
      deckCardIds: [30028],
      scheduleEntries: schedule.entries,
      statTargets: plan.statTargets
    });
    expect(loadSkillListLibrary().find((list) => list.id === skills.id)?.core).toEqual([200901]);
    expect(loadSetupLibrary().umas[0]?.skills?.mode).toBe('override');
    expect(readSelection(account)).toEqual(selection);
    expect(loadActiveCareerSetup(otherAccount)).toBeNull();
    expect(loadPreCareerPinState(otherAccount).slot1).toBeNull();
  });

  it.each(['selection', 'library'])(
    'keeps one complete setup when the %s request finishes first',
    (first) => {
      const plan = createEmptyUmaRecord('global', {
        name: 'Spring loop',
        cardId: 100101,
        scenarioId: 1,
        style: 'nige',
        runGoal: 'loop'
      });
      const payload = umaToCareerPlanUpsert({ uma: plan, decks: [], parents: [], skillLists: [] });
      if (!payload) throw new Error('Expected a complete setup.');

      const record = {
        ...payload,
        account_id: account,
        plan_id: 'shared-plan',
        note: null,
        visibility: 'private' as const,
        share_id: null,
        share_path: null,
        created_at: '',
        updated_at: ''
      };
      const selection = { ...readSelection(account), plan };
      const importPlans = () => {
        const imported = importRemoteCareerPlansIntoLibrary(loadSetupLibrary(), [record], String);
        saveSetupLibrary(imported);
      };

      if (first === 'library') importPlans();
      applySelection(account, selection);
      if (first === 'selection') importPlans();

      const library = loadSetupLibrary();
      expect(library.umas).toHaveLength(1);
      expect(library.umas[0]).toMatchObject({
        id: loadActiveCareerSetup(account)?.umaId,
        runGoal: 'loop',
        remotePlanId: 'shared-plan'
      });
    }
  );

  it('rejects broken nested slots, unrecognized versions and malformed pins', () => {
    const selection = readSelection(account);
    const plan = createEmptyUmaRecord('global');
    const invalid = [
      { ...selection, version: 2 },
      {
        ...selection,
        plan: { ...plan, deck: { mode: 'override', label: 'Test', data: { slots: [], note: '' } } }
      },
      { ...selection, plan: { ...plan, skills: { mode: 'linked', refId: 'missing' } } },
      { ...selection, pins: { ...selection.pins, slot2: { label: 'Oguri' } } }
    ];
    for (const data of invalid) {
      expect(() => decodeRevision({ revision: 1, selection: data })).toThrow(
        'Invalid active career'
      );
    }
  });

  it('keeps a local link when its preset matches despite JSONB key ordering', () => {
    const deck = { ...createEmptyDeckData(), id: 'local', name: 'Speed', updatedAt: '' };
    saveSetupLibrary({ ...loadSetupLibrary(), decks: [deck] });
    const reordered = deck.slots.map(({ substitutes, ...rest }) => ({ substitutes, ...rest }));
    const plan = createEmptyUmaRecord('global', {
      deck: {
        mode: 'override',
        label: deck.name,
        sourceRefId: deck.id,
        data: { slots: reordered, note: '' }
      }
    });

    applySelection(account, { ...readSelection(account), plan });

    expect(loadSetupLibrary().umas[0]?.deck).toEqual({ mode: 'linked', refId: deck.id });
  });
});

describe('linked trainer sync', () => {
  let sync: ReturnType<typeof connectCareerSelection>;
  const status = vi.fn<(state: SelectionStatus) => void>();

  beforeEach(() => {
    status.mockClear();
  });
  afterEach(() => sync?.dispose());

  it('offers the old setup only for an empty account and waits for an explicit import', async () => {
    const local = createEmptyUmaRecord('global', { name: 'My loop', runGoal: 'loop' });
    activate(local, '');
    savePreCareerPinState(pins('Oguri'));
    const server = repository();

    sync = connectCareerSelection(account, status, server);
    await vi.waitFor(() =>
      expect(status).toHaveBeenCalledWith({ kind: 'local', name: local.name })
    );
    savePreCareerPinState(pins('Other'), otherAccount);
    expect(server.save).not.toHaveBeenCalled();
    expect(loadActiveCareerSetup(account)).toBeNull();

    sync.useLocal();
    await vi.waitFor(() => expect(server.current.selection?.plan?.name).toBe(local.name));
    expect(server.current.selection?.pins.slot1?.label).toBe('Oguri');
    expect(loadActiveCareerSetup()?.name).toBe(local.name);
  });

  it('merges a change made during the first read with a newer active plan, then handles a conflict', async () => {
    const server = repository();
    const first = deferredRevision();
    server.read.mockReturnValueOnce(first.promise);
    sync = connectCareerSelection(account, status, server);
    savePreCareerPinState(pins('Oguri'), account);
    server.replace({
      ...readSelection(account),
      plan: createEmptyUmaRecord('global', { name: 'First' })
    });
    first.resolve(server.current);
    await vi.waitFor(() => expect(loadActiveCareerSetup(account)?.name).toBe('First'));
    expect(server.current.selection?.pins.slot1?.label).toBe('Oguri');

    const newer = createEmptyUmaRecord('jp', { name: 'Second' });
    server.replace({ ...readSelection(account), plan: newer });
    savePreCareerPinState(loadPreCareerPinState(), account);

    await vi.waitFor(() => expect(loadActiveCareerSetup(account)?.name).toBe('Second'));
    expect(server.current.selection?.pins.slot1).toBeNull();
    expect(server.current.revision).toBe(4);
  });

  it('sends an edit made during a save without restoring the previous pins', async () => {
    const server = repository();
    const first = deferredRevision();
    server.save.mockImplementationOnce((_base, selection) => {
      server.replace(selection);
      return first.promise;
    });
    sync = connectCareerSelection(account, status, server);
    await vi.waitFor(() => expect(status).toHaveBeenCalledWith({ kind: 'ready' }));

    savePreCareerPinState(pins('First'), account);
    savePreCareerPinState(pins('Second'), account);
    first.resolve(server.current);

    await vi.waitFor(() => expect(server.current.selection?.pins.slot1?.label).toBe('Second'));
    expect(loadPreCareerPinState(account).slot1?.label).toBe('Second');
    expect(server.save).toHaveBeenCalledTimes(2);
  });

  it('retries unsaved changes after reopening and propagates an explicit clear', async () => {
    const server = repository();
    server.save.mockRejectedValueOnce(new Error('Offline'));
    sync = connectCareerSelection(account, status, server);
    activate(createEmptyUmaRecord('global', { name: 'Offline' }));
    await vi.waitFor(() => expect(status).toHaveBeenCalledWith({ kind: 'error' }));
    sync.dispose();

    sync = connectCareerSelection(account, status, server);
    await vi.waitFor(() => expect(server.current.selection?.plan?.name).toBe('Offline'));
    saveActiveCareerSetup(null, account);

    await vi.waitFor(() => expect(server.current.selection?.plan).toBeNull());
  });

  it('discards late responses after the trainer changes', async () => {
    const server = repository();
    const first = deferredRevision();
    server.read.mockReturnValueOnce(first.promise);
    sync = connectCareerSelection(account, status, server);
    sync.dispose();

    first.resolve({
      revision: 1,
      selection: { ...readSelection(account), plan: createEmptyUmaRecord('global') }
    });
    await first.promise;

    expect(server.read.mock.calls[0]?.[0].aborted).toBe(true);
    expect(loadActiveCareerSetup(account)).toBeNull();
    expect(status).not.toHaveBeenCalled();
  });
});
