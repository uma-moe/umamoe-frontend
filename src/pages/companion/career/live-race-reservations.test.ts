import { describe, expect, it } from 'vitest';
import type { LiveCareerPhasePayload } from '../companion-live-state';
import { SAMPLE_CAREER_PACKET, SAMPLE_CAREER_TURN } from './career-helper';
import {
  careerRaceReservations,
  liveRaceReservations,
  liveRaceSchedules
} from './live-race-reservations';

const activeRace = { year: 2, program_id: 163 };
const packetRace = { year: 3, program_id: 81 };
const turn = { ...SAMPLE_CAREER_TURN, reserved_races: [activeRace] };
const packet = { ...SAMPLE_CAREER_PACKET, data: { reserved_race_array: [packetRace] } };
const connected = {
  active: true,
  connectionState: 'connected',
  livePhase: null,
  liveTurn: turn,
  livePacket: packet,
  liveTurnAt: '2026-10-10T12:00:00Z',
  livePacketAt: '2026-10-10T12:00:01Z'
} as const;

describe('in-game race reservations', () => {
  it('keeps numbered lists separate from the current schedule and sorts by in-game number', () => {
    const data = {
      single_mode_load_common: {
        reserved_race_array: [
          { deck_num: 4, race_array: [{ year: 2, program_id: 166 }] },
          { deck_num: 0, race_array: [packetRace] },
          { deck_num: 2, race_array: [packetRace] }
        ]
      }
    };
    const livePacket = { ...packet, data };
    const lists = liveRaceSchedules({ ...connected, livePacket }, 'global');

    expect(lists).toEqual([
      { deck: 0, races: [activeRace] },
      { deck: 2, races: [packetRace] },
      { deck: 4, races: [{ year: 2, program_id: 166 }] }
    ]);
    expect(careerRaceReservations(turn, livePacket)).toEqual([activeRace]);
  });

  it('does not promote a saved game list to the active schedule', () => {
    const data = {
      reserved_race_array: [
        { deck_num: 'bad', race_array: [activeRace] },
        { deck_num: -1, race_array: [packetRace] },
        { deck_num: 2, race_array: [] },
        { deck_num: 3, race_array: [packetRace] },
        { deck_num: 4, ...activeRace }
      ]
    };
    const livePacket = { ...packet, data };
    const session = { ...connected, liveTurn: null, livePacket };

    expect(liveRaceSchedules(session, 'global')).toEqual([{ deck: 3, races: [packetRace] }]);
    expect(careerRaceReservations(null, livePacket)).toEqual([]);
    expect(liveRaceReservations(session, 'global')).toEqual([]);
  });

  it('drops the numbered lists when a packet is behind the live turn', () => {
    const data = { reserved_race_array: [{ deck_num: 3, race_array: [packetRace] }] };
    const livePacket = { ...packet, data, turn: turn.turn - 1 };
    const lists = liveRaceSchedules({ ...connected, livePacket }, 'global');

    expect(lists).toEqual([{ deck: 0, races: [activeRace] }]);
  });

  it('uses the active turn without merging a second schedule from the same turn', () => {
    expect(liveRaceReservations(connected, 'global')).toEqual([activeRace]);
  });

  it('reads the active deck from the common packet when the turn has no reservations', () => {
    const data = {
      single_mode_load_common: {
        reserved_race_array: [
          { deck_num: 1, race_array: [activeRace] },
          { deck_num: 0, race_array: [packetRace] }
        ]
      }
    };
    const session = {
      ...connected,
      liveTurn: { ...turn, reserved_races: [] },
      livePacket: { ...packet, data }
    };

    expect(liveRaceReservations(session, 'global')).toEqual([packetRace]);
  });

  it('supports flat and unnumbered packet entries and skips invalid race identifiers', () => {
    const data = {
      reserved_race_array: [
        activeRace,
        null,
        { race_array: [packetRace, { year: 0, program_id: 81 }] },
        { year: 2, program_id: -1 },
        { year: 3, program_id: '81' }
      ]
    };
    const session = { ...connected, liveTurn: null, livePacket: { ...packet, data } };

    expect(liveRaceReservations(session, 'global')).toEqual([activeRace, packetRace]);
  });

  it('uses the newer packet when the current turn has not caught up yet', () => {
    const session = { ...connected, livePacket: { ...packet, turn: turn.turn + 1 } };

    expect(liveRaceReservations(session, 'global')).toEqual([packetRace]);
  });

  it('ignores a previous career packet with a high turn number when a new run starts', () => {
    const session = {
      ...connected,
      liveTurn: { ...turn, turn: 1, reserved_races: [] },
      liveTurnAt: '2026-10-10T12:05:00Z'
    };

    expect(liveRaceReservations(session, 'global')).toEqual([]);
  });

  it.each([
    { turn: turn.turn - 1 },
    { card_id: turn.card_id + 1 },
    { scenario_id: turn.scenario_id + 1 },
    { region: 'jp' }
  ])('does not fill an empty turn from an unrelated packet %o', (changes) => {
    const session = {
      ...connected,
      liveTurn: { ...turn, reserved_races: [] },
      livePacket: { ...packet, ...changes }
    };

    expect(liveRaceReservations(session, 'global')).toEqual([]);
  });

  it('only imports reservations from the current region', () => {
    const jp = { ...connected, liveTurn: { ...turn, region: 'JP' } };

    expect(liveRaceReservations(jp, 'jp')).toEqual([activeRace]);
    expect(liveRaceReservations(connected, 'jp')).toEqual([]);
  });

  it('ignores the last turn of a completed career', () => {
    const livePhase: LiveCareerPhasePayload = {
      capture_id: turn.capture_id,
      phase: 'complete',
      view_id: 0,
      turn: turn.turn,
      card_id: turn.card_id,
      scenario_id: turn.scenario_id,
      single_mode_chara_id: null,
      talent_level: null,
      skill_points: null,
      stats: null,
      aptitudes: null,
      skills: [],
      skill_tips: []
    };

    expect(liveRaceReservations({ ...connected, livePhase }, 'global')).toEqual([]);
  });

  it('does not reuse cached races for a closed session or an offline bridge', () => {
    expect(liveRaceReservations({ ...connected, active: false }, 'global')).toEqual([]);
    expect(
      liveRaceReservations({ ...connected, connectionState: 'reconnecting' }, 'global')
    ).toEqual([]);
    expect(liveRaceReservations(null, 'global')).toEqual([]);
  });
});
