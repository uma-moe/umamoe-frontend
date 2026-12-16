import { describe, expect, it } from 'vitest';
import {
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
