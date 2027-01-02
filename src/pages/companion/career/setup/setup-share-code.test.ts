import { describe, expect, it } from 'vitest';
import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
import { createEmptyDeckSlots } from './career-setup-state';
import {
  createEmptyUmaRecord,
  type SetupDeckRecord,
  type SetupLibraryState,
  type SetupParentRecord,
  type SetupScheduleRecord,
  type SetupSkillListRecord
} from './setup-library';
import {
  decodeSetupShareCode,
  encodeSetupShareCode,
  SETUP_SHARE_CODE_PREFIX
} from './setup-share-code';
import { SPARK_PRESET_CODE_PREFIX } from '../spark-presets';

const samplePrograms = new Map<number, RaceProgramEntry>([
  [
    100201,
    {
      id: '100201',
      programId: 100201,
      raceInstanceId: 1002,
      name: 'Tokyo Yushun (Japanese Derby)',
      shortName: 'Japanese Derby',
      grade: 'G1',
      distance: 2400,
      ground: 1,
      month: 5,
      half: 2,
      turnLabel: 'Late May',
      years: ['classic'],
      needFanCount: 6000,
      fanCount: 20000,
      hasG1Spark: true
    }
  ]
]);

describe('setup-share-code', () => {
  it('round-trips a support deck with slot positions, substitutes, borrow role, and note', () => {
    const slots = createEmptyDeckSlots();
    slots[0]!.supportCardId = 30028;
    slots[0]!.substitutes = [30010];
    slots[0]!.why = 'Main speed';
    slots[5]!.role = 'friend';
    slots[5]!.kind = 'friend';
    slots[5]!.supportCardId = 30057;

    const deck: SetupDeckRecord = {
      id: 'deck-1',
      name: 'Mile Core',
      region: 'global',
      slots,
      note: 'Borrow MLB friend',
      updatedAt: '2026-01-01T00:00:00.000Z'
    };

    const code = encodeSetupShareCode({ kind: 'decks', record: deck });
    expect(code.startsWith(SETUP_SHARE_CODE_PREFIX)).toBe(true);

    const decoded = decodeSetupShareCode(code);
    expect(decoded.kind).toBe('decks');
    if (decoded.kind !== 'decks') throw new Error('expected deck');
    expect(decoded.record.name).toBe('Mile Core');
    expect(decoded.record.note).toBe('Borrow MLB friend');
    expect(decoded.record.slots[0]).toMatchObject({
      role: 'train',
      kind: 'speed',
      supportCardId: 30028,
      substitutes: [30010],
      why: 'Main speed'
    });
    expect(decoded.record.slots[1]?.supportCardId).toBeNull();
    expect(decoded.record.slots[5]).toMatchObject({
      role: 'friend',
      kind: 'friend',
      supportCardId: 30057
    });
  });

  it('keeps skill lists compatible with UMAMOE1 codes', () => {
    const list: SetupSkillListRecord = {
      id: 'skills-1',
      name: 'Pace Core',
      builtIn: false,
      core: [200332],
      bonus: [200352],
      block: [200452],
      distances: ['mile'],
      styles: ['pace'],
      updatedAt: '2026-01-01T00:00:00.000Z'
    };

    const code = encodeSetupShareCode({ kind: 'skills', record: list });
    expect(code.startsWith(SPARK_PRESET_CODE_PREFIX)).toBe(true);

    const decoded = decodeSetupShareCode(code);
    expect(decoded.kind).toBe('skills');
    if (decoded.kind !== 'skills') throw new Error('expected skills');
    expect(decoded.record.name).toBe('Pace Core');
    expect(decoded.record.core).toEqual([200332]);
    expect(decoded.record.bonus).toEqual([200352]);
    expect(decoded.record.block).toEqual([200452]);
  });

  it('round-trips spark targets and race schedules', () => {
    const parents: SetupParentRecord = {
      id: 'parents-1',
      name: 'Mile Sparks',
      blue: [10, 30],
      pink: [320],
      green: [100110],
      white: [200330],
      priority: 'pink',
      note: 'Prioritize mile pink',
      updatedAt: '2026-01-01T00:00:00.000Z'
    };

    const parentsDecoded = decodeSetupShareCode(
      encodeSetupShareCode({ kind: 'parents', record: parents })
    );
    expect(parentsDecoded.kind).toBe('parents');
    if (parentsDecoded.kind !== 'parents') throw new Error('expected parents');
    expect(parentsDecoded.record).toMatchObject({
      name: 'Mile Sparks',
      blue: [10, 30],
      pink: [320],
      green: [100110],
      white: [200330],
      priority: 'pink',
      note: 'Prioritize mile pink'
    });

    const schedule: SetupScheduleRecord = {
      id: 'sched-1',
      name: 'Classic G1',
      region: 'jp',
      cardId: 100602,
      scenarioId: 4,
      style: 'senko',
      entries: [
        {
          year: 2,
          program_id: 100201,
          turn: '05_02',
          name: 'Tokyo Yushun (Japanese Derby)',
          grade: 'G1'
        }
      ],
      note: 'Triple crown run',
      updatedAt: '2026-01-01T00:00:00.000Z'
    };

    const schedDecoded = decodeSetupShareCode(
      encodeSetupShareCode({ kind: 'schedules', record: schedule }),
      { programs: samplePrograms }
    );
    expect(schedDecoded.kind).toBe('schedules');
    if (schedDecoded.kind !== 'schedules') throw new Error('expected schedules');
    expect(schedDecoded.record).toMatchObject({
      name: 'Classic G1',
      region: 'jp',
      cardId: 100602,
      scenarioId: 4,
      style: 'senko',
      note: 'Triple crown run'
    });
    expect(schedDecoded.record.entries[0]?.name).toBe('Tokyo Yushun (Japanese Derby)');
  });

  it('bundles linked library presets into a standalone career share code', () => {
    const deckSlots = createEmptyDeckSlots();
    deckSlots[0]!.supportCardId = 30028;
    const deck: SetupDeckRecord = {
      id: 'deck-linked',
      name: 'Linked Deck',
      slots: deckSlots,
      note: '',
      updatedAt: '2026-01-01T00:00:00.000Z'
    };
    const skillList: SetupSkillListRecord = {
      id: 'skills-linked',
      name: 'Linked Skills',
      builtIn: false,
      core: [200332],
      bonus: [200352],
      block: [],
      distances: ['medium'],
      styles: ['pace'],
      updatedAt: '2026-01-01T00:00:00.000Z'
    };
    const parents: SetupParentRecord = {
      id: 'parents-linked',
      name: 'Linked Sparks',
      blue: [10],
      pink: [330],
      white: [200330],
      priority: 'balanced',
      note: '',
      updatedAt: '2026-01-01T00:00:00.000Z'
    };
    const schedule: SetupScheduleRecord = {
      id: 'sched-linked',
      name: 'Linked Races',
      region: 'global',
      cardId: 100602,
      scenarioId: 4,
      style: 'senko',
      entries: [
        {
          year: 2,
          program_id: 100201,
          turn: '05_02',
          name: 'Tokyo Yushun (Japanese Derby)',
          grade: 'G1'
        }
      ],
      note: '',
      updatedAt: '2026-01-01T00:00:00.000Z'
    };

    const uma = createEmptyUmaRecord('global', {
      name: 'Oguri CM Ace',
      cardId: 100602,
      scenarioId: 4,
      style: 'senko',
      runGoal: 'loop',
      statTargets: {
        min_speed: 1200,
        min_stamina: 850,
        min_power: 1000,
        min_guts: 500,
        min_wiz: 1050
      },
      deck: { mode: 'linked', refId: deck.id },
      skills: { mode: 'linked', refId: skillList.id },
      parents: { mode: 'linked', refId: parents.id },
      schedule: { mode: 'linked', refId: schedule.id },
      note: 'Medium CM build'
    });

    const library: SetupLibraryState = {
      umas: [uma],
      decks: [deck],
      parents: [parents],
      schedules: [schedule]
    };

    const code = encodeSetupShareCode(
      { kind: 'umas', record: uma },
      { library, lists: [skillList] }
    );
    const decoded = decodeSetupShareCode(code, { programs: samplePrograms });

    expect(decoded.kind).toBe('umas');
    if (decoded.kind !== 'umas') throw new Error('expected uma');
    expect(decoded.record).toMatchObject({
      name: 'Oguri CM Ace',
      cardId: 100602,
      scenarioId: 4,
      style: 'senko',
      runGoal: 'loop',
      note: 'Medium CM build',
      statTargets: {
        min_speed: 1200,
        min_stamina: 850,
        min_power: 1000,
        min_guts: 500,
        min_wiz: 1050
      }
    });
    expect(decoded.record.deck?.mode).toBe('override');
    expect(decoded.record.skills?.mode).toBe('override');
    expect(decoded.record.parents?.mode).toBe('override');
    expect(decoded.record.schedule?.mode).toBe('override');
  });

  it('rejects malformed, empty, or unknown setup codes', () => {
    expect(() => decodeSetupShareCode('')).toThrow();
    expect(() => decodeSetupShareCode('NOTACODE.abc')).toThrow();
    expect(() => decodeSetupShareCode('UMASETUP1.!!!')).toThrow();
    expect(() =>
      decodeSetupShareCode(`UMASETUP1.${btoa(JSON.stringify({ t: 'unknown' }))}`)
    ).toThrow();
    expect(() =>
      decodeSetupShareCode(
        `UMASETUP1.${btoa(JSON.stringify({ t: 'd', n: 'Empty', d: { s: [] } }))}`
      )
    ).toThrow();
    expect(() => decodeSetupShareCode('UMASETUP1.' + 'A'.repeat(20_000))).toThrow();
    expect(() => decodeSetupShareCode('UMAMOE1.e30')).toThrow();
  });

  it('handles Unicode names, line-wrapped codes, and preserves global region', () => {
    const slots = createEmptyDeckSlots();
    slots[0]!.supportCardId = 30028;
    const deck: SetupDeckRecord = {
      id: 'deck-jp-text',
      name: 'マイル編成 🏇',
      region: 'global',
      slots,
      note: '日本語メモ',
      updatedAt: '2026-01-01T00:00:00.000Z'
    };

    const code = encodeSetupShareCode({ kind: 'decks', record: deck });
    const wrapped = code.slice(0, 24) + '\n  ' + code.slice(24, 48) + '\r\n' + code.slice(48);
    const decoded = decodeSetupShareCode(wrapped);
    expect(decoded.kind).toBe('decks');
    if (decoded.kind !== 'decks') throw new Error('expected deck');
    expect(decoded.record.name).toBe('マイル編成 🏇');
    expect(decoded.record.note).toBe('日本語メモ');
    expect(decoded.record.region).toBe('global');
  });

  it('decodes UMASETUP1 skill lists and clamps overlong UMAMOE1 names', () => {
    const skillPayload = btoa(
      JSON.stringify({ t: 's', n: 'Mile Pace', sk: { c: [200332], b: [200352], ds: ['mile'] } })
    );
    const decoded = decodeSetupShareCode(`${SETUP_SHARE_CODE_PREFIX}${skillPayload}`);
    expect(decoded.kind).toBe('skills');
    if (decoded.kind !== 'skills') throw new Error('expected skills');
    expect(decoded.record.core).toEqual([200332]);
    expect(decoded.record.distances).toEqual(['mile']);

    const longName = 'A'.repeat(100);
    const umamoe = `${SPARK_PRESET_CODE_PREFIX}${btoa(
      JSON.stringify({ n: longName, s: [200332], i: [], a: [] })
    )}`;
    const clamped = decodeSetupShareCode(umamoe);
    expect(clamped.kind).toBe('skills');
    if (clamped.kind !== 'skills') throw new Error('expected skills');
    expect(clamped.record.name).toHaveLength(64);
  });
});
