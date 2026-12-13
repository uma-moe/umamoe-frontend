import type { CompanionBridgeSession } from '../companion-bridge.svelte';
import {
  normalizeRegion,
  type GameRegion,
  type LiveCareerPacketPayload,
  type LiveReservedRacePayload,
  type LiveTrainingTurnPayload
} from '../companion-live-state';

type RaceSession = Pick<
  CompanionBridgeSession,
  | 'active'
  | 'connectionState'
  | 'livePhase'
  | 'liveTurn'
  | 'liveTurnAt'
  | 'livePacket'
  | 'livePacketAt'
>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isReservation(value: unknown): value is LiveReservedRacePayload {
  if (!isRecord(value)) return false;
  const { year, program_id } = value;
  if (year !== 1 && year !== 2 && year !== 3) return false;

  return typeof program_id === 'number' && Number.isSafeInteger(program_id) && program_id > 0;
}

function packetSchedules(data: LiveCareerPacketPayload['data']) {
  const decks = new Map<number, LiveReservedRacePayload[]>();
  const common = data.single_mode_load_common;
  const nested = isRecord(common) ? common.reserved_race_array : undefined;
  const rows = Array.isArray(data.reserved_race_array) ? data.reserved_race_array : nested;
  if (!Array.isArray(rows)) return decks;

  for (const row of rows) {
    if (!isRecord(row)) continue;
    const deck = row.deck_num ?? 0;
    if (typeof deck !== 'number' || !Number.isSafeInteger(deck) || deck < 0) continue;

    const races = decks.get(deck) ?? [];
    if (Array.isArray(row.race_array)) {
      for (const race of row.race_array) {
        if (isReservation(race)) races.push(race);
      }
    } else if (deck === 0 && isReservation(row)) {
      races.push(row);
    }

    if (races.length) decks.set(deck, races);
  }

  return decks;
}

function matchesTurn(turn: LiveTrainingTurnPayload, packet: LiveCareerPacketPayload): boolean {
  if (packet.turn !== turn.turn) return false;
  if (turn.card_id && packet.card_id && packet.card_id !== turn.card_id) return false;
  if (turn.scenario_id && packet.scenario_id && packet.scenario_id !== turn.scenario_id)
    return false;
  return normalizeRegion(packet.region) === normalizeRegion(turn.region);
}

function careerSchedules(
  turn: LiveTrainingTurnPayload | null,
  packet: LiveCareerPacketPayload | null
) {
  const decks =
    packet && (!turn || matchesTurn(turn, packet))
      ? packetSchedules(packet.data)
      : new Map<number, LiveReservedRacePayload[]>();

  // Only deck zero represents the active schedule, which the training turn reports directly.
  const active = turn?.reserved_races.filter(isReservation);
  if (active?.length) decks.set(0, active);

  return decks;
}

export function careerRaceReservations(
  turn: LiveTrainingTurnPayload | null,
  packet: LiveCareerPacketPayload | null
): readonly LiveReservedRacePayload[] {
  return careerSchedules(turn, packet).get(0) ?? [];
}

export interface LiveRaceSchedule {
  deck: number;
  races: readonly LiveReservedRacePayload[];
}

export function liveRaceSchedules(
  session: RaceSession | null | undefined,
  region: GameRegion
): readonly LiveRaceSchedule[] {
  if (!session?.active || session.connectionState !== 'connected') return [];
  if (session.livePhase?.phase === 'complete') return [];

  const { liveTurn: turn, livePacket: packet, livePacketAt, liveTurnAt } = session;
  // An old packet can have a higher turn number just after a fresh run starts.
  const olderPacket =
    livePacketAt !== null &&
    liveTurnAt !== null &&
    Date.parse(livePacketAt) < Date.parse(liveTurnAt);
  const packetAhead = turn && packet && packet.turn > turn.turn && !olderPacket;
  const currentTurn = packetAhead ? null : turn;
  const source = currentTurn ?? packet;
  if (!source || normalizeRegion(source.region) !== region) return [];

  const decks = careerSchedules(currentTurn, packet);
  return Array.from(decks, ([deck, races]) => ({ deck, races })).sort((a, b) => a.deck - b.deck);
}

export function liveRaceReservations(
  session: RaceSession | null | undefined,
  region: GameRegion
): readonly LiveReservedRacePayload[] {
  return liveRaceSchedules(session, region).find((schedule) => schedule.deck === 0)?.races ?? [];
}
