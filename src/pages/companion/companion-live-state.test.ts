import { describe, expect, it } from 'vitest';
import type { ClientEnvelope } from '@/services/client/generated/client-envelope';
import {
  parseLiveRaceData,
  parseLiveRaceLifecycle,
  shouldAcceptCareerPacket,
  withEventCharaInfo,
  type LiveCareerPacketPayload
} from './companion-live-state';

const homePacket: LiveCareerPacketPayload = {
  capture_id: 'cap-home',
  turn: 20,
  card_id: 100601,
  scenario_id: 5,
  fans: 0,
  deck_ids: [],
  kind: 'home',
  career_static: {},
  data: {
    chara_info: { vital: 40 },
    home_info: { command_info_array: [{ command_type: 1, command_id: 101 }] }
  }
};

function eventPacket(overrides: Partial<LiveCareerPacketPayload>): LiveCareerPacketPayload {
  return {
    ...homePacket,
    capture_id: 'cap-event',
    kind: 'event',
    data: { chara_info: { vital: 70 } },
    ...overrides
  };
}

describe('same-turn event packets', () => {
  it('adds event chara_info to the home packet when the event has no card_id', () => {
    const event = eventPacket({ card_id: 0 });

    const refreshed = withEventCharaInfo(homePacket, event);

    expect(shouldAcceptCareerPacket(homePacket, event)).toBe(false);
    expect(refreshed?.data).toBe(homePacket.data);
    expect(refreshed?.event_chara_info).toEqual({ vital: 70 });
  });

  it('reads chara_info nested in single_mode_load_common', () => {
    const event = eventPacket({
      data: { single_mode_load_common: { chara_info: { vital: 55 } } }
    });

    expect(withEventCharaInfo(homePacket, event)?.event_chara_info).toEqual({ vital: 55 });
  });

  it('lets an event from another turn replace the packet', () => {
    const nextTurnEvent = eventPacket({ turn: 21 });

    expect(withEventCharaInfo(homePacket, nextTurnEvent)).toBeNull();
    expect(shouldAcceptCareerPacket(homePacket, nextTurnEvent)).toBe(true);
  });

  it('lets an event from another trainee replace the packet', () => {
    const otherTraineeEvent = eventPacket({ card_id: 100701 });

    expect(withEventCharaInfo(homePacket, otherTraineeEvent)).toBeNull();
    expect(shouldAcceptCareerPacket(homePacket, otherTraineeEvent)).toBe(true);
  });
});

function makeEnvelope(
  type: ClientEnvelope['type'],
  payload: ClientEnvelope['payload']
): ClientEnvelope {
  return {
    protocolVersion: 1,
    messageId: 'msg-race-1',
    sequence: 1,
    timestamp: '2026-12-20T12:00:00.000Z',
    type,
    mode: 'event',
    payload
  };
}

describe('parseLiveRaceData', () => {
  it('parses a complete race.data envelope with normalized race kind and optional ids', () => {
    const envelope = makeEnvelope('race.data', {
      capture_id: 'cap-cm-1',
      race_kind: 'cm',
      active: true,
      captured_at_ms: 1766232000123,
      replay_id: 'rep-1',
      race_id: 9001,
      cm_id: 42,
      course_id: 10601,
      summary: { rounds: 1, opponent: 'Rival' },
      payload: { race_scenario: 'abc' }
    });

    const parsed = parseLiveRaceData(envelope);

    expect(parsed).toEqual({
      capture_id: 'cap-cm-1',
      race_kind: 'cm',
      active: true,
      captured_at_ms: 1766232000123,
      replay_id: 'rep-1',
      race_id: 9001,
      cm_id: 42,
      course_id: 10601,
      summary: { rounds: 1, opponent: 'Rival' },
      payload: { race_scenario: 'abc' }
    });
  });

  it('normalizes race kind aliases and falls back to envelope metadata when optional fields are omitted', () => {
    const envelope = makeEnvelope('race.data', {
      race_kind: 'team_trials',
      active: false,
      payload: { frames: [] }
    });

    const parsed = parseLiveRaceData(envelope);

    expect(parsed).toEqual({
      capture_id: 'msg-race-1',
      race_kind: 'tt',
      active: false,
      captured_at_ms: Date.parse('2026-12-20T12:00:00.000Z'),
      replay_id: null,
      race_id: null,
      cm_id: null,
      course_id: null,
      summary: {},
      payload: { frames: [] }
    });
  });

  it('returns null for wrong envelope type or empty non-race payloads', () => {
    expect(parseLiveRaceData(makeEnvelope('race.lifecycle', { state: 'active' }))).toBeNull();
    expect(parseLiveRaceData(makeEnvelope('race.data', []))).toBeNull();
    expect(parseLiveRaceData(makeEnvelope('race.data', {}))).toBeNull();
  });
});

describe('parseLiveRaceLifecycle', () => {
  it('parses active and ended lifecycle states', () => {
    const activeEnvelope = makeEnvelope('race.lifecycle', {
      state: 'active',
      cleared: false,
      capture_id: 'cap-room-1',
      race_kind: 'room_match',
      captured_at_ms: 1766232005000
    });
    const endedEnvelope = makeEnvelope('race.lifecycle', {
      state: 'ended',
      cleared: true,
      capture_id: 'cap-room-1',
      race_kind: 'room_match'
    });

    expect(parseLiveRaceLifecycle(activeEnvelope)).toEqual({
      state: 'active',
      cleared: false,
      capture_id: 'cap-room-1',
      race_kind: 'room_match',
      captured_at_ms: 1766232005000
    });
    expect(parseLiveRaceLifecycle(endedEnvelope)).toEqual({
      state: 'ended',
      cleared: true,
      capture_id: 'cap-room-1',
      race_kind: 'room_match',
      captured_at_ms: null
    });
  });

  it('treats cleared=true as ended and rejects unknown states without cleared', () => {
    const clearedOnly = makeEnvelope('race.lifecycle', { cleared: true });
    const invalidState = makeEnvelope('race.lifecycle', { state: 'paused', cleared: false });

    expect(parseLiveRaceLifecycle(clearedOnly)).toEqual({
      state: 'ended',
      cleared: true,
      capture_id: null,
      race_kind: null,
      captured_at_ms: null
    });
    expect(parseLiveRaceLifecycle(invalidState)).toBeNull();
    expect(parseLiveRaceLifecycle(makeEnvelope('race.data', { state: 'ended' }))).toBeNull();
  });
});
